package com.taemoi.project.plataforma.importacion;

import java.time.LocalDate;

import com.taemoi.project.entities.ParentescoTutor;

/**
 * Lo que se escribe de una fila sin errores, ya normalizado y resuelto contra la escuela. Solo vive en memoria durante la
 * petición.
 *
 * <p>Los datos personales (de {@code nombre} a {@code usoImagen}, sin {@code grupoId}, {@code grado}, {@code tarifa} ni
 * {@code fechaLicencia}) son los de la persona: los de su primera fila, iguales en todas sus filas. El resto es de la
 * inscripción de esta fila.
 *
 * @param numeroLicencia el número de federación, o {@code null} si no lleva (d582: sin licencia, nunca inventado)
 * @param disciplina     código de la disciplina de la fila
 * @param menor          menor de edad legal (18 años): tutor responsable y quién firma el uso de imagen
 * @param grado          código del grado, o {@code null} en una disciplina sin grados
 */
record DatosAlumno(Integer numeroLicencia, String disciplina, String nombre, String apellidos,
		LocalDate fechaNacimiento, boolean menor, String nif, String telefono, String telefono2, String email,
		String direccion, String localidad, String codigoPostal, String observaciones, Long sedeId, Long grupoId,
		String grado, String tarifa, LocalDate fechaLicencia, String tutorNombre, ParentescoTutor tutorParentesco,
		String tutorNif, UsoImagen usoImagen) {

	/** La autorización de uso de imagen de la ficha de papel. */
	enum UsoImagen {
		SI, NO, SIN_REGISTRAR
	}
}
