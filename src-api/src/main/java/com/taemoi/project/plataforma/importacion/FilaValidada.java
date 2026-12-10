package com.taemoi.project.plataforma.importacion;

import java.util.List;

/**
 * Una fila tras validarla.
 *
 * @param fila             número de fila de Excel
 * @param numeroFederacion el número leído, o {@code null}
 * @param disciplina       código de la disciplina de la fila, o {@code null} si no se pudo saber
 * @param persona          a qué persona de la hoja pertenece (índice, desde 0, en el orden de su primera fila)
 * @param alumnoExistente  el alumno de la escuela que ya es esta persona, o {@code null} si es nueva
 * @param yaCargada        esa persona ya tiene esa disciplina en la escuela: se salta, sin errores ni avisos (salvo los
 *                         de los datos de su persona, si los tiene)
 * @param errores          lo que impide cargarla
 * @param avisos           lo que no lo impide
 * @param datos            lo que se escribiría; {@code null} si tiene errores o ya está cargada
 */
record FilaValidada(int fila, Integer numeroFederacion, String disciplina, int persona, Long alumnoExistente,
		boolean yaCargada, List<Incidencia> errores, List<Incidencia> avisos, DatosAlumno datos) {

	FilaValidada {
		errores = List.copyOf(errores);
		avisos = List.copyOf(avisos);
	}

	boolean lista() {
		return !yaCargada && errores.isEmpty();
	}
}
