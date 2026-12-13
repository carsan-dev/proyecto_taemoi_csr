package com.taemoi.project.exceptions.alumno;

import java.io.Serial;

/**
 * Escritura sobre un alumno que otra persona acaba de eliminar anonimizando: 409 con {@code {"mensaje"}}, como cualquier
 * {@link IllegalStateException}. Con clase propia, los controladores que convierten los fallos en otro código la dejan pasar.
 */
public class AlumnoAnonimizadoException extends IllegalStateException {
	@Serial
	private static final long serialVersionUID = 1L;

	public AlumnoAnonimizadoException(String mensaje) {
		super(mensaje);
	}
}
