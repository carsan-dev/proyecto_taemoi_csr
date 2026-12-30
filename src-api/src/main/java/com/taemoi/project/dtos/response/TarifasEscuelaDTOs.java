package com.taemoi.project.dtos.response;

import java.math.BigDecimal;
import java.util.List;

/**
 * Escuela › Tarifas (catálogo común de deportes, PR-C; d595, estados 12-15 del boceto): el precio y el interruptor de
 * cada tarifa, agrupadas por deporte que imparte la escuela.
 */
public final class TarifasEscuelaDTOs {

	private TarifasEscuelaDTOs() {
	}

	/**
	 * Un deporte que imparte la escuela (disciplina activa), con sus tarifas en el orden del catálogo.
	 *
	 * @param deporteCodigo código de la disciplina
	 * @param deporteNombre nombre visible de la disciplina en la escuela
	 */
	public record Deporte(String deporteCodigo, String deporteNombre, List<Tarifa> tarifas) {
	}

	/**
	 * Una tarifa. Un importe {@code null} es «sin precio».
	 *
	 * @param importe      precio al mes (el general; en las tarifas por rol es el de quien no tiene rol familiar y aquí
	 *                     solo se lee)
	 * @param importePadre precio del padre o la madre ({@code tarifa.importe_adulto}); solo en las tarifas por rol
	 * @param importeHijo  precio del hijo o la hija ({@code tarifa.importe_menor}); solo en las tarifas por rol
	 * @param porRol       si el precio depende del rol familiar ({@code PADRES_HIJOS}): la pantalla pide los dos precios
	 * @param alumnos      inscripciones activas (de alumnos activos) que la tienen
	 */
	public record Tarifa(Long id, String codigo, String nombre, BigDecimal importe, BigDecimal importePadre,
			BigDecimal importeHijo, boolean porRol, boolean activa, long alumnos) {
	}

	/**
	 * Lo que se guarda de una tarifa: su estado completo (la pantalla manda solo las que cambian). Un importe nulo es
	 * «sin precio». En las tarifas por rol se guardan {@code importePadre} e {@code importeHijo} y {@code importe} se
	 * ignora (el general no se toca); en las demás, {@code importe}, y los de rol tienen que venir nulos.
	 *
	 * @param antes (opcional) lo que la pantalla leyó. Con él solo se guarda lo que la persona cambió y, si otra persona
	 *              cambió lo mismo mientras tanto, 409. Sin él (pantallas viejas), se guarda todo lo enviado
	 */
	public record TarifaRequest(Long id, BigDecimal importe, BigDecimal importePadre, BigDecimal importeHijo,
			Boolean activa, TarifaLeida antes) {
	}

	/** Una tarifa como la leyó la pantalla. Un importe nulo o ausente es «sin precio». */
	public record TarifaLeida(BigDecimal importe, BigDecimal importePadre, BigDecimal importeHijo, Boolean activa) {
	}
}
