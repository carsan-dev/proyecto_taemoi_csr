package com.taemoi.project.dtos.request;

/**
 * Editar un producto ({@code PUT /api/productos/{id}}). Los campos que no están aquí se ignoran. Un nombre o un precio
 * ausentes son nulos; sin {@code vendibleProfesor}, la marca no se toca.
 *
 * @param antes (opcional) lo que la pantalla leyó. Con él solo se guarda lo que la persona cambió y, si otra persona cambió
 *              lo mismo mientras tanto, 409. Sin él (pantallas viejas), se guarda todo lo enviado
 */
public record ProductoRequest(String concepto, Double precio, Boolean vendibleProfesor, Leido antes) {

	/** Un campo nulo o ausente es «se leyó vacío». */
	public record Leido(String concepto, Double precio, Boolean vendibleProfesor) {
	}
}
