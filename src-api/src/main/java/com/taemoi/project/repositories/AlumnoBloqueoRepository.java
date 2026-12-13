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
	 * <p>El refresco va en cascada a la foto, a los documentos y a las disciplinas cargados, y falla si la fila de alguno ya
	 * no existe: los que otra persona borró mientras tanto se sueltan antes.
	 */
	Optional<Alumno> releerBloqueado(Long id);

	/**
	 * Dentro de una transacción y ANTES de bloquear al alumno: bloquea sus disciplinas, activas o no, por id ascendente, y
	 * relee las que la sesión ya tuviera.
	 */
	void bloquearYReleerDisciplinas(Long alumnoId);
}
