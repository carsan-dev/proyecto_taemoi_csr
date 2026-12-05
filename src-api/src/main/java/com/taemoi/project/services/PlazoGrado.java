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

	/**
	 * Meses naturales que faltan {@code hoy} para cumplir el plazo, redondeados hacia arriba: {@code 0} exactamente
	 * cuando {@link #cumplido} es cierto; si falta un día, 1.
	 *
	 * @throws IllegalArgumentException con {@link Long#MAX_VALUE} (grado sin plazo definido: no hay fecha que contar).
	 */
	public static int mesesQueFaltan(LocalDate fechaGrado, long mesesRequeridos, LocalDate hoy) {
		if (mesesRequeridos == Long.MAX_VALUE) {
			throw new IllegalArgumentException("El grado no tiene plazo definido");
		}
		LocalDate cumple = fechaGrado.plusMonths(mesesRequeridos);
		if (!hoy.isBefore(cumple)) {
			return 0;
		}
		long meses = java.time.temporal.ChronoUnit.MONTHS.between(hoy, cumple);
		if (hoy.plusMonths(meses).isBefore(cumple)) {
			meses++;
		}
		return Math.toIntExact(meses);
	}
}
