package com.taemoi.project.services;

import java.time.Clock;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import com.taemoi.project.dtos.request.CelebracionVistaRequest;
import com.taemoi.project.dtos.response.CelebracionesDTO;
import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.TipoCelebracion;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.AlumnoDeporteRepository;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.AscensoGradoRepository;
import com.taemoi.project.repositories.AscensoGradoRepository.AscensoParaCelebrar;
import com.taemoi.project.repositories.CelebracionVistaRepository;

/**
 * Celebraciones del área de familias (V32_22): el cumpleaños del alumno, todo el día, y cada subida de grado. Lo visto se
 * guarda por cuenta, así que cada una las ve una vez en cualquier dispositivo. El acceso al alumno lo comprueba el
 * controlador; aquí todo es de la escuela activa. El día es el del reloj de la aplicación (Europe/Madrid).
 */
@Service
public class CelebracionesService {

	public static final String ALUMNO_NO_EXISTE = "El alumno no existe.";
	public static final String FALTAN_DATOS = "Indica qué celebración se ha visto.";
	public static final String HOY_NO_CUMPLE = "Hoy no es su cumpleaños.";
	public static final String SUBIDA_NO_EXISTE = "La subida de grado no existe.";

	private final AlumnoRepository alumnos;
	private final AlumnoDeporteRepository alumnoDeportes;
	private final AscensoGradoRepository ascensos;
	private final CelebracionVistaRepository vistas;
	private final Clock reloj;

	public CelebracionesService(AlumnoRepository alumnos, AlumnoDeporteRepository alumnoDeportes,
			AscensoGradoRepository ascensos, CelebracionVistaRepository vistas, Clock reloj) {
		this.alumnos = alumnos;
		this.alumnoDeportes = alumnoDeportes;
		this.ascensos = ascensos;
		this.vistas = vistas;
		this.reloj = reloj;
	}

	/** Las subidas, de la más antigua a la más nueva. */
	@Transactional(readOnly = true)
	public CelebracionesDTO deLaCuenta(Long usuarioId, Long alumnoId) {
		LocalDate hoy = LocalDate.now(reloj);
		CelebracionesDTO.Cumpleanos cumpleanos = cumple(alumnoId, hoy) ? new CelebracionesDTO.Cumpleanos(hoy.getYear(),
				vistas.clavesVistas(usuarioId, alumnoId, TipoCelebracion.CUMPLEANOS).contains((long) hoy.getYear())) : null;

		List<Long> yaVistas = vistas.clavesVistas(usuarioId, alumnoId, TipoCelebracion.CINTURON);
		// Primero la última de cada inscripción y después si está vista: una anterior al mismo grado no vuelve a salir.
		Set<Long> inscripciones = new HashSet<>();
		List<CelebracionesDTO.Ascenso> subidas = ascensos.hastaElGradoActual(alumnoId).stream()
				.filter(a -> inscripciones.add(a.getAlumnoDeporteId()))
				.filter(a -> !yaVistas.contains(a.getId()))
				.sorted(Comparator.comparing(AscensoParaCelebrar::getId))
				.map(a -> new CelebracionesDTO.Ascenso(a.getId(), a.getDeporte(), a.getGradoAnterior(), a.getGradoNuevo()))
				.toList();
		return new CelebracionesDTO(cumpleanos, subidas);
	}

	/**
	 * Da por vista una celebración; repetirla no cambia nada. Bloquea primero la ficha y después la subida: si el alumno se
	 * anonimiza o pierde el deporte a la vez, no queda nada suyo.
	 *
	 * @throws IllegalArgumentException (400) si faltan datos, o si hoy no es su cumpleaños o el año no es el actual
	 * @throws NoSuchElementException   (404) si la subida no es de ese alumno
	 */
	@Transactional(isolation = Isolation.READ_COMMITTED)
	public void marcarVista(Long usuarioId, Long alumnoId, CelebracionVistaRequest vista) {
		if (vista == null || vista.tipo() == null || vista.clave() == null) {
			throw new IllegalArgumentException(FALTAN_DATOS);
		}
		if (!FichaBloqueada.bloquearSinReleer(alumnos, alumnoId)) {
			throw new NoSuchElementException(ALUMNO_NO_EXISTE);
		}
		switch (vista.tipo()) {
		case CUMPLEANOS -> {
			LocalDate hoy = LocalDate.now(reloj);
			if (vista.clave() != hoy.getYear() || !cumple(alumnoId, hoy)) {
				throw new IllegalArgumentException(HOY_NO_CUMPLE);
			}
		}
		case CINTURON -> {
			Long inscripcion = ascensos.bloquearYLeerInscripcion(vista.clave()).orElse(null);
			if (inscripcion == null || !alumnoDeportes.idsDelAlumno(alumnoId).contains(inscripcion)) {
				throw new NoSuchElementException(SUBIDA_NO_EXISTE);
			}
		}
		}
		vistas.marcar(TenantContext.get(), usuarioId, alumnoId, vista.tipo().name(), vista.clave());
	}

	private boolean cumple(Long alumnoId, LocalDate hoy) {
		Alumno alumno = alumnos.buscarPorIdEnOrganizacionActiva(alumnoId)
				.orElseThrow(() -> new NoSuchElementException(ALUMNO_NO_EXISTE));
		if (alumno.estaAnonimizado() || alumno.getFechaNacimiento() == null) {
			return false;
		}
		LocalDate nacimiento = new java.sql.Date(alumno.getFechaNacimiento().getTime()).toLocalDate();
		return PermisosSesionService.esCumpleanos(nacimiento.getMonthValue(), nacimiento.getDayOfMonth(), hoy);
	}
}
