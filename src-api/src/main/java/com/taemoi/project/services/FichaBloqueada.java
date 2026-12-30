package com.taemoi.project.services;

import java.util.Optional;

import com.taemoi.project.entities.Alumno;
import com.taemoi.project.exceptions.alumno.AlumnoAnonimizadoException;
import com.taemoi.project.repositories.AlumnoRepository;

/**
 * La ficha de un alumno lista para escribir en ella: con la fila bloqueada, releída y sin anonimizar. Va LO PRIMERO en cada
 * operación que cambia la ficha o lo que cuelga de ella (documentos, tutores, disciplinas, turnos, grupos): releer cambia
 * sus documentos y disciplinas por instancias nuevas. Si quien llama ya la bloqueó o la acaba de crear, pasa su
 * {@code Alumno} y no se relee.
 *
 * <p>Sin esto, quien leyó la ficha antes de que otra persona eliminara al alumno anonimizando volvía a escribir sus datos
 * personales. «Eliminar anonimizando» bloquea la misma fila, así que las dos operaciones van una detrás de otra.
 *
 * <p>Solo en transacción, y en READ COMMITTED: después de esperar el bloqueo se lee lo último confirmado. Orden con otros
 * bloqueos: cargos → inscripción → cobro → disciplinas → alumno. Después de esto no se bloquea ningún cargo.
 */
public final class FichaBloqueada {

	private FichaBloqueada() {
	}

	/** Vacío si no es de la escuela activa; si está anonimizado, 409 con el mensaje de siempre. */
	public static Optional<Alumno> paraEditar(AlumnoRepository alumnos, Long alumnoId) {
		return paraEditar(alumnos, alumnoId, Alumno.ALUMNO_ANONIMIZADO_NO_SE_MODIFICA);
	}

	/** {@link #paraEditar(AlumnoRepository, Long)} para las operaciones que además cambian sus disciplinas. */
	public static Optional<Alumno> paraEditarConDisciplinas(AlumnoRepository alumnos, Long alumnoId) {
		return paraEditarConDisciplinas(alumnos, alumnoId, Alumno.ALUMNO_ANONIMIZADO_NO_SE_MODIFICA);
	}

	public static Optional<Alumno> paraEditarConDisciplinas(AlumnoRepository alumnos, Long alumnoId,
			String mensajeSiAnonimizado) {
		alumnos.bloquearDisciplinas(alumnoId);
		return paraEditar(alumnos, alumnoId, mensajeSiAnonimizado);
	}

	/**
	 * Bloquea la ficha y comprueba que no esté anonimizada, sin releerla: para quien solo apunta a ella desde otra tabla.
	 * Falso si no es de la escuela activa; si está anonimizada, 409 con el mensaje de siempre.
	 */
	public static boolean bloquearSinReleer(AlumnoRepository alumnos, Long alumnoId) {
		return bloquearParaCargo(alumnos, alumnoId).isPresent();
	}

	/**
	 * Lo mismo, antes de crearle un cargo: devuelve además su sede ya confirmada, la del cargo nuevo. La de la ficha que
	 * tuviera la sesión puede ser la de antes de un cambio de sede. Vacío si no es de la escuela activa.
	 */
	public static Optional<AlumnoRepository.EstadoSedeAlumno> bloquearParaCargo(AlumnoRepository alumnos, Long alumnoId) {
		return bloquear(alumnos, alumnoId, Alumno.ALUMNO_ANONIMIZADO_NO_SE_MODIFICA);
	}

	/**
	 * Como {@link #bloquearParaCargo}, para las generaciones masivas: si está anonimizado, vacío en vez de 409, porque se
	 * salta a ese alumno y se sigue con los demás.
	 */
	public static Optional<AlumnoRepository.EstadoSedeAlumno> bloquearSiNoAnonimizado(AlumnoRepository alumnos,
			Long alumnoId) {
		return alumnos.bloquearEstadoDeSede(alumnoId).filter(estado -> estado.getAnonimizadoEn() == null);
	}

	private static Optional<Alumno> paraEditar(AlumnoRepository alumnos, Long alumnoId, String mensajeSiAnonimizado) {
		return bloquear(alumnos, alumnoId, mensajeSiAnonimizado).isPresent() ? alumnos.releerBloqueado(alumnoId)
				: Optional.empty();
	}

	private static Optional<AlumnoRepository.EstadoSedeAlumno> bloquear(AlumnoRepository alumnos, Long alumnoId,
			String mensajeSiAnonimizado) {
		Optional<AlumnoRepository.EstadoSedeAlumno> estado = alumnos.bloquearEstadoDeSede(alumnoId);
		if (estado.isPresent() && estado.get().getAnonimizadoEn() != null) {
			throw new AlumnoAnonimizadoException(mensajeSiAnonimizado);
		}
		return estado;
	}
}
