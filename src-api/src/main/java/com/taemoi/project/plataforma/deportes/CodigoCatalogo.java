package com.taemoi.project.plataforma.deportes;

import java.text.Normalizer;
import java.util.Locale;
import java.util.function.Predicate;

/**
 * Código de un deporte o de un grado nuevo del molde (plan §3.3): se deriva del nombre (mayúsculas, sin tildes, lo que no
 * es letra o número pasa a {@code _}) y queda fijo una vez creado. Si ya existe, sufijo {@code _2}, {@code _3}… Cabe
 * en las columnas {@code codigo} (40).
 */
final class CodigoCatalogo {

	static final int MAXIMO = 40;

	private CodigoCatalogo() {
	}

	/** «NEGRO 6º DAN» → {@code NEGRO_6_DAN}; «Gimnasia acrobática» → {@code GIMNASIA_ACROBATICA}. */
	static String base(String nombre) {
		String sinTildes = Normalizer.normalize(nombre == null ? "" : nombre, Normalizer.Form.NFD)
				.replaceAll("\\p{M}+", "");
		String codigo = sinTildes.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]+", "_").replaceAll("^_+|_+$", "");
		if (codigo.isEmpty()) {
			codigo = "GRADO";
		}
		return codigo.length() > MAXIMO ? codigo.substring(0, MAXIMO).replaceAll("_+$", "") : codigo;
	}

	/** El código derivado de {@code nombre} que no está ocupado (comparación exacta). */
	static String libre(String nombre, Predicate<String> ocupado) {
		String base = base(nombre);
		if (!ocupado.test(base)) {
			return base;
		}
		for (int n = 2;; n++) {
			String sufijo = "_" + n;
			String raiz = base.length() + sufijo.length() > MAXIMO ? base.substring(0, MAXIMO - sufijo.length()) : base;
			String candidato = raiz + sufijo;
			if (!ocupado.test(candidato)) {
				return candidato;
			}
		}
	}
}
