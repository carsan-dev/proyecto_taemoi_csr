package com.taemoi.project.services.impl;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.Objects;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.OrigenUsuarioAlumno;
import com.taemoi.project.entities.RelacionUsuarioAlumno;
import com.taemoi.project.entities.Usuario;
import com.taemoi.project.entities.UsuarioAlumno;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.UsuarioAlumnoRepository;
import com.taemoi.project.services.FichaBloqueada;
import com.taemoi.project.services.VinculoFamiliaService;
import com.taemoi.project.utils.EmailUtils;

@Service
public class VinculoFamiliaServiceImpl implements VinculoFamiliaService {

	/** Zona de «hoy» para la edad (la de los servicios, p. ej. {@code ConsentimientoService.ZONA}). */
	private static final ZoneId ZONA = ZoneId.of("Europe/Madrid");

	private final UsuarioAlumnoRepository vinculos;
	private final AlumnoRepository alumnos;

	public VinculoFamiliaServiceImpl(UsuarioAlumnoRepository vinculos, AlumnoRepository alumnos) {
		this.vinculos = vinculos;
		this.alumnos = alumnos;
	}

	@Override
	@Transactional
	public boolean vincularAlta(Usuario usuario, Alumno alumno) {
		if (usuario == null || usuario.getId() == null || alumno == null || alumno.getId() == null) {
			throw new IllegalArgumentException("La cuenta y el alumno deben existir para vincularlos.");
		}
		// usuario_alumno no es @TenantId: la organización de la fila es la del alumno y tiene que ser la de la
		// sesión (los alumnos de las altas se cargan filtrados por ella).
		Long organizacionId = alumno.getOrganizacionId();
		Long sesion = TenantContext.get();
		if (organizacionId == null || !Objects.equals(organizacionId, sesion)) {
			throw new IllegalStateException("El alumno " + alumno.getId() + " no es de la escuela de la sesión ("
					+ sesion + "): no se vincula.");
		}
		FichaBloqueada.bloquearSinReleer(alumnos, alumno.getId());
		if (vinculos.existsById(new UsuarioAlumno.Clave(usuario.getId(), alumno.getId()))) {
			return false;
		}
		RelacionUsuarioAlumno relacion = RelacionUsuarioAlumno.porEdad(aFecha(alumno.getFechaNacimiento()),
				LocalDate.now(ZONA));
		vinculos.save(new UsuarioAlumno(usuario.getId(), alumno.getId(), organizacionId, relacion,
				OrigenUsuarioAlumno.REGISTRO));
		return true;
	}

	@Override
	public List<UsuarioAlumno> cuentasDeLaFicha(Long alumnoId, Long organizacionId) {
		if (alumnoId == null || organizacionId == null) {
			return List.of();
		}
		return vinculos.findByAlumnoIdAndOrganizacionId(alumnoId, organizacionId).stream()
				.sorted(Comparator.comparing(UsuarioAlumno::getUsuarioId))
				.toList();
	}

	@Override
	public List<UsuarioAlumno> cuentasQueAccedenALaFicha(Alumno ficha) {
		if (ficha == null || ficha.getId() == null || ficha.getOrganizacionId() == null) {
			return List.of();
		}
		String email = ficha.getEmail();
		return vinculos.filasQueDanAccesoALaFicha(ficha.getId(), ficha.getOrganizacionId(),
				EmailUtils.puedeVincularAlumnos(email) ? email : "", OrigenUsuarioAlumno.MANUAL);
	}

	@Override
	public List<Long> fichasPropiasDeLaCuenta(Long usuarioId, Long organizacionId) {
		if (usuarioId == null || organizacionId == null) {
			return List.of();
		}
		return vinculos.findByUsuarioIdAndOrganizacionIdAndRelacion(usuarioId, organizacionId,
				RelacionUsuarioAlumno.PROPIO).stream()
				.map(UsuarioAlumno::getAlumnoId)
				.sorted()
				.toList();
	}

	@Override
	public java.util.Map<Long, RelacionUsuarioAlumno> relacionesDeLaCuenta(Long usuarioId, Long organizacionId) {
		if (usuarioId == null || organizacionId == null) {
			return java.util.Map.of();
		}
		java.util.Map<Long, RelacionUsuarioAlumno> relaciones = new java.util.HashMap<>();
		for (UsuarioAlumno fila : vinculos.findByUsuarioIdAndOrganizacionId(usuarioId, organizacionId)) {
			if (fila.getRelacion() != null) {
				relaciones.put(fila.getAlumnoId(), fila.getRelacion());
			}
		}
		return relaciones;
	}

	@Override
	public RelacionUsuarioAlumno relacionPorEdad(Alumno alumno) {
		return RelacionUsuarioAlumno.porEdad(alumno == null ? null : aFecha(alumno.getFechaNacimiento()),
				LocalDate.now(ZONA));
	}

	private static LocalDate aFecha(Date fecha) {
		if (fecha == null) {
			return null;
		}
		if (fecha instanceof java.sql.Date sql) {
			return sql.toLocalDate();
		}
		return fecha.toInstant().atZone(ZoneId.systemDefault()).toLocalDate();
	}
}
