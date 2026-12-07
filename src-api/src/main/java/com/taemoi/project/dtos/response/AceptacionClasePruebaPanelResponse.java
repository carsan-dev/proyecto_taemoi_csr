package com.taemoi.project.dtos.response;

/**
 * Una aceptación de la clase gratis en el panel ({@code GET /api/clase-prueba/aceptaciones}). El detalle sale de aquí:
 * no hay lectura por número.
 *
 * @param numero       el «N.º» (id de la fila)
 * @param aceptadaEn   hora guardada, ISO-8601 con el desfase de Europe/Madrid ({@code 2027-03-15T10:30:00+01:00})
 * @param contacto     teléfono o correo, tal como se guardó
 * @param quien        {@code yo} o {@code peque}
 * @param participante nombre del hijo o hija; null con {@code yo}
 * @param edad         edad del hijo o hija si la indicó; null si no
 * @param clase        valor de la clase tal como lo manda la web; puede ser null
 */
public record AceptacionClasePruebaPanelResponse(long numero, String aceptadaEn, String nombre, String contacto,
		String quien, String participante, Integer edad, String clase, int versionTexto) {
}
