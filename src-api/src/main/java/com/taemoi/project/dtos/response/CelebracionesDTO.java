package com.taemoi.project.dtos.response;

import java.util.List;

/**
 * Lo que una cuenta puede celebrar de un alumno ({@code GET /api/auth/user/alumnos/{alumnoId}/celebraciones}). Ni la
 * fecha de nacimiento ni la edad: solo si hoy es su cumpleaños.
 *
 * @param cumpleanos {@code null} si hoy no es su cumpleaños
 * @param ascensos   las subidas de grado que esta cuenta aún no ha visto y las que vio en los 7 días desde la subida (para
 *                   verlas otra vez), como mucho una por deporte
 */
public record CelebracionesDTO(Cumpleanos cumpleanos, List<Ascenso> ascensos) {

	/**
	 * @param anio  el de hoy; es la clave para darlo por visto
	 * @param vista si esta cuenta ya vio el cartel de este año
	 */
	public record Cumpleanos(int anio, boolean vista) {
	}

	/**
	 * @param id            la clave para darla por vista
	 * @param gradoAnterior {@code null} si no consta: solo en las subidas de la carga inicial
	 * @param vista         si esta cuenta ya la vio
	 */
	public record Ascenso(Long id, String deporte, String gradoAnterior, String gradoNuevo, boolean vista) {
	}
}
