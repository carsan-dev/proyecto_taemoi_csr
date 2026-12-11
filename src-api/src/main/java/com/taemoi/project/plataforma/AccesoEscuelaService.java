package com.taemoi.project.plataforma;

import java.util.List;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import com.taemoi.project.entities.AuditoriaAccion;
import com.taemoi.project.entities.Membresia;
import com.taemoi.project.entities.Organizacion;
import com.taemoi.project.entities.RolMembresia;
import com.taemoi.project.entities.Usuario;
import com.taemoi.project.organizacion.TransaccionEnEscuela;
import com.taemoi.project.repositories.MembresiaRepository;
import com.taemoi.project.repositories.OrganizacionRepository;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.AuditoriaService;

/**
 * Fase 4, pieza «Darme acceso»: el superadmin de plataforma se da una membresía PROPIETARIO activa en una escuela para
 * poder entrar en ella ({@code POST /api/auth/organizacion}). Es la misma membresía que crea el alta de la escuela
 * ({@link AltaEscuelaService}) o la gestión de miembros, con una marca ({@link Membresia#isAccesoPlataforma()}, V32_21):
 * sale en Miembros, es propietario a todos los efectos de permisos y otro propietario se la puede quitar (D8-8,
 * {@code GestionMiembrosService#quitarRol}), pero no cuenta como propietario en la regla de no dejar la escuela sin
 * propietario y se puede quitar siempre. La marca se pone al crearla y al reactivarla; una membresía PROPIETARIO ya
 * activa (real o de plataforma) no cambia. PROPIETARIO no lleva más filas ({@code membresia_sede} es solo de
 * RESPONSABLE_SEDE; las asignaciones, de PROFESOR).
 *
 * <p>Se escribe en la escuela DESTINO con {@link TransaccionEnEscuela#escribir} (no en la escuela activa de la sesión),
 * y en la misma transacción se registra en el registro de acciones de esa escuela, con el superadmin como actor (todo
 * 2xx, también el que no cambia nada). El filtro de auditoría no apunta el 2xx de esta ruta
 * ({@code AuditoriaRequestFilter.EscrituraConRegistroPropio#ACCESO_PLATAFORMA}): lo pondría en la escuela activa.
 */
@Service
public class AccesoEscuelaService {

	static final String MODULO_AUDITORIA = "plataforma";
	static final String ESCUELA_NO_ENCONTRADA = "Escuela no encontrada.";
	static final String SIN_CUENTA = "Acceso denegado.";
	static final String ESCUELA_DESACTIVADA = "La escuela está desactivada.";

	private final TransaccionEnEscuela enEscuela;
	private final OrganizacionRepository organizaciones;
	private final UsuarioRepository usuarios;
	private final MembresiaRepository membresias;
	private final AuditoriaService auditoria;
	private final ErroresPlataformaService escuelas;

	public AccesoEscuelaService(TransaccionEnEscuela enEscuela, OrganizacionRepository organizaciones,
			UsuarioRepository usuarios, MembresiaRepository membresias, AuditoriaService auditoria,
			ErroresPlataformaService escuelas) {
		this.enEscuela = enEscuela;
		this.organizaciones = organizaciones;
		this.usuarios = usuarios;
		this.membresias = membresias;
		this.auditoria = auditoria;
		this.escuelas = escuelas;
	}

	/**
	 * Da a la cuenta de la sesión una membresía PROPIETARIO activa en la escuela: la crea si no la tiene y la reactiva si
	 * la tiene inactiva, las dos con la marca de acceso de plataforma; si ya está activa (real o de plataforma), no
	 * cambia nada. Sus otras membresías no se tocan. Idempotente.
	 *
	 * @throws NoSuchElementException (404) la escuela no existe
	 * @throws IllegalStateException  (409) la escuela está desactivada: con ella no se podría entrar
	 * @throws SecurityException      (403) sin una cuenta en la sesión
	 */
	public AccesoEscuelaDTO darAcceso(Long organizacionId) {
		Usuario cuenta = cuentaDeLaSesion();
		if (organizacionId == null || organizacionId <= 0) {
			throw new NoSuchElementException(ESCUELA_NO_ENCONTRADA);
		}
		try {
			return enEscuela.escribir(organizacionId, () -> darAccesoEn(organizacionId, cuenta));
		} catch (DataIntegrityViolationException carrera) {
			// Otra petición igual confirmó la fila entretanto (índice único usuario + escuela + rol): ya deshecha, se
			// repite UNA vez y esta vez la encuentra.
			return enEscuela.escribir(organizacionId, () -> darAccesoEn(organizacionId, cuenta));
		}
	}

	/**
	 * Todas las escuelas de {@link ErroresPlataformaService#escuelas()}, cada una con {@code soyPropietario}: si la
	 * cuenta de la sesión tiene en ella una membresía PROPIETARIO activa.
	 */
	public List<EscuelaListadoPlataformaDTO> escuelasDeLaSesion() {
		Usuario cuenta = cuentaDeLaSesion();
		Set<Long> propias = membresias.findByUsuarioId(cuenta.getId()).stream()
				.filter(m -> m.getRol() == RolMembresia.PROPIETARIO && m.isActiva())
				.map(Membresia::getOrganizacionId)
				.collect(Collectors.toSet());
		return escuelas.escuelas().stream()
				.map(e -> EscuelaListadoPlataformaDTO.de(e, propias.contains(e.id())))
				.toList();
	}

	/** Dentro de la transacción, con la escuela {@code organizacionId} fijada. */
	private AccesoEscuelaDTO darAccesoEn(Long organizacionId, Usuario cuenta) {
		// Primero el bloqueo de la cuenta (como GestionMiembrosService): dos peticiones a la vez se ponen en fila y la
		// segunda lee ya la membresía de la primera.
		usuarios.bloquearPorId(cuenta.getId()).orElseThrow(() -> new SecurityException(SIN_CUENTA));
		Organizacion escuela = organizaciones.findById(organizacionId)
				.orElseThrow(() -> new NoSuchElementException(ESCUELA_NO_ENCONTRADA));
		if (!Boolean.TRUE.equals(escuela.getActiva())) {
			// Antes de escribir nada: una membresía en una escuela desactivada no sirve para entrar.
			throw new IllegalStateException(ESCUELA_DESACTIVADA);
		}

		Membresia membresia = membresias.findByUsuarioIdAndOrganizacionId(cuenta.getId(), organizacionId).stream()
				.filter(m -> m.getRol() == RolMembresia.PROPIETARIO)
				.findFirst()
				.orElse(null);
		AuditoriaAccion accion;
		String resumen;
		if (membresia == null) {
			Membresia nueva = new Membresia(cuenta.getId(), organizacionId, RolMembresia.PROPIETARIO);
			nueva.setAccesoPlataforma(true);
			membresias.saveAndFlush(nueva);
			accion = AuditoriaAccion.CREATE;
			resumen = "PLATAFORMA ACCESO_DADO usuario=#" + cuenta.getId();
		} else if (!membresia.isActiva()) {
			membresia.setActiva(true);
			membresia.setAccesoPlataforma(true);
			membresias.saveAndFlush(membresia);
			accion = AuditoriaAccion.UPDATE;
			resumen = "PLATAFORMA ACCESO_REACTIVADO usuario=#" + cuenta.getId();
		} else {
			accion = AuditoriaAccion.UPDATE;
			resumen = "PLATAFORMA ACCESO_DADO usuario=#" + cuenta.getId() + " sinCambios=SI";
		}
		// En la escuela fijada (la destino) y con la cuenta de la sesión como actor; recurso, la cuenta. El resumen solo
		// lleva ids (como RegistroAccionesMiembros): el nombre y el email del actor ya van en su fila.
		auditoria.registrarAccesoSensible(accion, "POST", MODULO_AUDITORIA, ruta(organizacionId), cuenta.getId(),
				resumen);
		return new AccesoEscuelaDTO(organizacionId, escuela.getNombre(), RolMembresia.PROPIETARIO);
	}

	static String ruta(Long organizacionId) {
		return "/api/plataforma/escuelas/" + organizacionId + "/acceso";
	}

	/** La cuenta ya cargada al verificar el JWT de esta petición. */
	private static Usuario cuentaDeLaSesion() {
		Authentication autenticacion = SecurityContextHolder.getContext().getAuthentication();
		if (autenticacion != null && autenticacion.getPrincipal() instanceof Usuario usuario && usuario.getId() != null) {
			return usuario;
		}
		throw new SecurityException(SIN_CUENTA);
	}
}
