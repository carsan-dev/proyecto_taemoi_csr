package com.taemoi.project.dtos.response;

/**
 * Opción de «tipo de grupo» de la escuela activa ({@code GET /api/grupos/tipos}, decisión P-6): una por disciplina
 * activa y, en las que permiten competición, otra «X Competición» justo detrás.
 *
 * @param nombre      texto del tipo: el nombre de la disciplina, con « Competición» en la de competidores. Es el que se
 *                    guarda en el turno y la clave de {@code GET /api/grupos/conteo-alumnos}.
 * @param disciplina  código de la disciplina (el {@code deporte} del grupo).
 * @param competicion la opción cuenta solo a los competidores de la disciplina.
 */
public record TipoGrupoDTO(String nombre, String disciplina, boolean competicion) {
}
