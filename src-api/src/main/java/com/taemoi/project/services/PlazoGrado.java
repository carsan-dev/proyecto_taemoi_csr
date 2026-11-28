package com.taemoi.project.services;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Date;

/**
 * Plazo mínimo en el grado antes de poder examinarse: la parte común de {@code AlumnoDeporteServiceImpl
 * #esAptoParaExamen} y de la tarea nocturna «apto por tiempo» ({@link AptoExamenPorTiempoService}), para que las dos
 * apliquen exactamente la misma regla.
 */
public final class PlazoGrado {

	private PlazoGrado() {
	}

	/** Fecha de grado como {@link LocalDate} ({@code java.sql.Date} no admite {@code toInstant()}). */
	public static LocalDate comoLocalDate(Date fechaGrado) {
		if (fechaGrado instanceof java.sql.Date fechaSql) {
			return fechaSql.toLocalDate();
		}
		return fechaGrado.toInstant().atZone(ZoneId.systemDefault()).toLocalDate();
	}

	/**
	 * Si {@code hoy} ya se han cumplido {@code mesesRequeridos} desde {@code fechaGrado} (el mismo día en que se cumplen
	 * cuenta). {@link Long#MAX_VALUE}: el grado no tiene plazo definido, nunca.
	 */
	public static boolean cumplido(LocalDate fechaGrado, long mesesRequeridos, LocalDate hoy) {
		if (mesesRequeridos == Long.MAX_VALUE) {
			return false;
		}
		return !hoy.isBefore(fechaGrado.plusMonths(mesesRequeridos));
	}
}
