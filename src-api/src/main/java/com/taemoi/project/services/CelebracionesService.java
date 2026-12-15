package com.taemoi.project.services;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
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
 *
 * <p><b>Ver otra vez</b>: una subida ya vista sigue saliendo, con {@code vista: true}, el día de la subida y los
 * {@value #DIAS_PARA_VER_OTRA_VEZ} - 1 siguientes, en días de Madrid (subida el 8, sale hasta el 14 a las 23:59:59). Se
 * cuenta por días, como el cumpleaños, y no por horas: la ventana no depende de la hora a la que se subió.
 */
@Service
public class CelebracionesService {

	public static final String ALUMNO_NO_EXISTE = "El alumno no existe.";
	public static final String FALTAN_DATOS = "Indica qué celebración se ha visto.";
	public static final String HOY_NO_CUMPLE = "Hoy no es su cumpleaños.";
	public static final String SUBIDA_NO_EXISTE = "La subida de grado no existe.";
	/** Días, contando el de la subida, en los que una subida vista se puede ver otra vez. */
	static final int DIAS_PARA_VER_OTRA_VEZ = 7;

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

		Set<Long> yaVistas = new HashSet<>(vistas.clavesVistas(usuarioId, alumnoId, TipoCelebracion.CINTURON));
		LocalDate primerDia = hoy.minusDays(DIAS_PARA_VER_OTRA_VEZ - 1L);
		// Primero la última de cada inscripción y después si está vista: una anterior al mismo grado no vuelve a salir.
		Set<Long> inscripciones = new HashSet<>();
		List<CelebracionesDTO.Ascenso> subidas = ascensos.hastaElGradoActual(alumnoId).stream()
				.filter(a -> inscripciones.add(a.getAlumnoDeporteId()))
				.filter(a -> !yaVistas.contains(a.getId()) || !diaEnMadrid(a.getMomento()).isBefore(primerDia))
				.sorted(Comparator.comparing(AscensoParaCelebrar::getId))
				.map(a -> new CelebracionesDTO.Ascenso(a.getId(), a.getDeporte(), a.getGradoAnterior(), a.getGradoNuevo(),
						yaVistas.contains(a.getId())))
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

	/**
	 * El día de Madrid de una subida. {@code momento} se escribe con la hora de la JVM ({@code LocalDateTime.now()}), que en
	 * producción puede ir en UTC: se pasa a la zona del reloj para que una subida a las 00:30 de Madrid cuente ese día.
	 */
	private LocalDate diaEnMadrid(LocalDateTime momento) {
		return momento.atZone(ZoneId.systemDefault()).withZoneSameInstant(reloj.getZone()).toLocalDate();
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
