package com.taemoi.project.services.impl;

import java.util.EnumSet;
import java.util.Set;

import com.taemoi.project.entities.EstadoPreinscripcion;
import com.taemoi.project.repositories.AlumnoRepository.RecuentoAlumnos;

/** Por qué no se borra un turno o un grupo en uso: los mismos textos para los dos (409). */
final class MotivosDeNoBorrar {

	/** Todas las que no son activas, también un estado que se añada más adelante. */
	static final Set<EstadoPreinscripcion> ANTIGUAS = EnumSet.complementOf(
			EnumSet.of(EstadoPreinscripcion.PENDIENTE, EstadoPreinscripcion.EN_LISTA_ESPERA));

	private MotivosDeNoBorrar() {
	}

	/** {@code que}: «el grupo» o «el turno». */
	static void exigirSinAntiguas(String que, long antiguas) {
		if (antiguas > 0) {
			throw new IllegalStateException("No se puede eliminar " + que + " porque aparece en " + antiguas
					+ (antiguas == 1 ? " preinscripción antigua" : " preinscripciones antiguas")
					+ ". Se conserva para no perder ese historial.");
		}
	}

	/** {@code donde}: lo que sigue al número de alumnos, si hace falta decir dónde están. */
	static void exigirSinAlumnos(String que, RecuentoAlumnos alumnos, String donde) {
		long total = alumnos.getTotal();
		if (total > 0) {
			throw new IllegalStateException("No se puede eliminar " + que + " porque tiene " + total
					+ (total == 1 ? " alumno" : " alumnos") + deBaja(total, total - alumnos.getActivos()) + donde
					+ (total == 1 ? ". Quítalo" : ". Quítalos") + " antes de eliminarlo.");
		}
	}

	/** Borrar el grupo borra sus listas de asistencia: quien borra tiene que haber confirmado cuántas son. */
	static void exigirListasConfirmadas(long total, Long confirmadas) {
		if (total > 0 && (confirmadas == null || confirmadas != total)) {
			throw new IllegalStateException("El grupo tiene " + total
					+ (total == 1 ? " lista de asistencia que se borraría" : " listas de asistencia que se borrarían")
					+ " con él. Vuelve a eliminarlo para confirmarlo; si no te lo pregunta, recarga la página.");
		}
	}

	/** El panel no enseña en el grupo a los alumnos de baja: sin este dato, el número no cuadra con lo que se ve. */
	private static String deBaja(long total, long bajas) {
		if (bajas == 0) {
			return "";
		}
		if (bajas < total) {
			return " (" + bajas + " de baja)";
		}
		return total == 1 ? " (de baja)" : " (todos de baja)";
	}
}
