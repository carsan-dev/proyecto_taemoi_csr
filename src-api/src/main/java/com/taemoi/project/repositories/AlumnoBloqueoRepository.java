package com.taemoi.project.repositories;

import java.util.Optional;

import com.taemoi.project.entities.Alumno;

/** Fragmento de {@link AlumnoRepository}: la ficha de un alumno cuya fila ya está bloqueada. */
public interface AlumnoBloqueoRepository {

	/**
	 * Dentro de una transacción y con la fila ya bloqueada por {@link AlumnoRepository#bloquearEstadoDeSede}: la ficha del
	 * alumno de la escuela activa con lo confirmado en la base, aunque la sesión ya la tuviera cargada (una consulta con
	 * bloqueo no refresca la instancia gestionada, y open-in-view puede haberla cargado antes de la transacción). Sin
	 * releerla, escribir en ella reescribiría todas las columnas con lo que había entonces ({@code Alumno} no tiene
	 * versión). Vacío si no es de la escuela activa.
	 *
	 * <p>Lee lo último confirmado si la transacción es READ COMMITTED o si el bloqueo fue su primera lectura.
	 *
	 * <p>La instancia de {@code Alumno} es la que la sesión ya tuviera. Su foto, sus documentos, sus disciplinas y las
	 * inscripciones de estas se cargan de nuevo: las instancias anteriores quedan fuera de la sesión y guardarlas no tiene
	 * efecto. Los cambios pendientes de la transacción se guardan antes de releer.
	 *
	 * <p>Antes de llamarlo, la sesión no puede tener cargada {@code Convocatoria.alumnosConvocatoria}: esa lista guarda en
	 * cascada y seguiría apuntando a inscripciones que aquí salen de la sesión, así que el guardado fallaría.
	 */
	Optional<Alumno> releerBloqueado(Long id);

	/**
	 * Dentro de una transacción y ANTES de bloquear al alumno: bloquea sus disciplinas, activas o no, por id ascendente, sin
	 * cargarlas. Las relee después {@link #releerBloqueado}.
	 */
	void bloquearDisciplinas(Long alumnoId);
}
