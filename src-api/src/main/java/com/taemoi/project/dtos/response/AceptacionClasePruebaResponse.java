package com.taemoi.project.dtos.response;

/**
 * Respuesta de {@code POST /api/mail/clase-prueba}: la asunción de responsabilidad guardada.
 *
 * @param numero     número de la aceptación (id de la fila)
 * @param aceptadaEn hora del servidor al aceptarla, ISO-8601 con el desfase de Europe/Madrid
 *                   ({@code 2026-03-14T18:05:09+01:00})
 */
public record AceptacionClasePruebaResponse(long numero, String aceptadaEn) {
}
