package com.taemoi.project.entities;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Regla única de las rallas hacia el examen (decisiones 510-513): cuándo se usan y su rango. Una inscripción
 * ({@link AlumnoDeporte}) lleva rallas solo si su disciplina las tiene activas ({@link Disciplina#getRallasActivas()}),
 * tiene grado y ese grado no es PUM ni DAN. El blanco SÍ lleva.
 *
 * <p>PUM y DAN se reconocen por el CÓDIGO del grado, nunca por su nombre visible: la convención del catálogo (V30) es
 * {@code <colores>_<n>_PUM} y {@code <colores>_<n>_DAN} ({@code ROJO_NEGRO_1_PUM}, {@code NEGRO_3_DAN}), la misma que
 * dibuja sus franjas. Se admite también el sufijo sin ordinal ({@code NEGRO_DAN}) o el código solo ({@code DAN}).
 */
public final class ReglaRallas {

	/** Sin rallas. */
	public static final int MINIMO = 0;
	/** Las 5 rallas del examen, en medias. */
	public static final int MAXIMO = 10;

	private static final Pattern PUM_O_DAN = Pattern.compile("^(.*_)?(PUM|DAN)$");

	private ReglaRallas() {
	}

	/** El grado con ese código es PUM o DAN (por el código, sin distinguir mayúsculas ni espacios de los extremos). */
	public static boolean esPumODan(String codigoGrado) {
		if (codigoGrado == null || codigoGrado.isBlank()) {
			return false;
		}
		return PUM_O_DAN.matcher(codigoGrado.strip().toUpperCase(Locale.ROOT)).matches();
	}

	/** El grado con ese código lleva rallas: tiene código y no es PUM ni DAN. */
	public static boolean gradoLlevaRallas(String codigoGrado) {
		if (codigoGrado == null || codigoGrado.isBlank()) {
			return false;
		}
		return !esPumODan(codigoGrado);
	}

	/** Se usan: disciplina con rallas activas y grado que las lleva ({@link #gradoLlevaRallas}). */
	public static boolean aplica(Boolean disciplinaConRallas, String codigoGrado) {
		return Boolean.TRUE.equals(disciplinaConRallas) && gradoLlevaRallas(codigoGrado);
	}

	/**
	 * Regla del apto AUTOMÁTICO, el que se pone sin una persona (tarea nocturna, alta, cambio de grado o de fecha;
	 * decisión del propietario del 29/11), además de cumplir el tiempo del grado: en PUM y DAN, nunca (ahí el apto lo
	 * pone siempre una persona), tenga la disciplina rallas o no; si las rallas se usan ({@link #aplica}), solo con las
	 * 10 medias ({@link #MAXIMO}); si no, nada más. El apto que pone una persona no pasa por aquí. La misma regla está
	 * escrita en SQL en la guarda de {@code AlumnoDeporteRepository#marcarAptoPorTiempo}: si cambia, cambian las dos.
	 */
	public static boolean permiteAptoAutomatico(Boolean disciplinaConRallas, String codigoGrado, Integer mediasRallas) {
		if (esPumODan(codigoGrado)) {
			return false;
		}
		return !aplica(disciplinaConRallas, codigoGrado) || (mediasRallas != null && mediasRallas == MAXIMO);
	}
}
