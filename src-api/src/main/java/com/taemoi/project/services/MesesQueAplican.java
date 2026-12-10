package com.taemoi.project.services;

import java.util.Objects;

import com.taemoi.project.entities.AplicaGrado;

/**
 * Catálogo común de deportes, d591: los meses mínimos de un grado solo valen para quien el grado aplica. Un grado que no
 * es de menores ({@code ADULTOS} o {@code NINGUNO}) no lleva meses de menores; uno que no es de adultos ({@code MENORES}
 * o {@code NINGUNO}), meses de adultos (las celdas «—» del boceto). Vacío siempre vale.
 *
 * <p>La regla se aplica a lo que se pide guardar, en el molde de la plataforma y en la configuración de cada escuela:
 * un valor que ya estaba guardado igual, con el mismo {@code aplica_a}, se acepta. Así se conservan los datos heredados
 * (el kickboxing de Moiskimdo tiene desde V23 grados {@code NINGUNO} con meses de menores, y el molde los copió en
 * V32_16) y guardar la ficha o la configuración tal cual sigue funcionando. Cambiar {@code aplica_a} dejando meses que
 * ya no aplican no se acepta.
 */
public final class MesesQueAplican {

	public static final String MENOR_NO_APLICA = "Un grado que no es de menores no lleva meses de menores.";
	public static final String ADULTO_NO_APLICA = "Un grado que no es de adultos no lleva meses de adultos.";

	private MesesQueAplican() {
	}

	public static boolean admiteMenores(AplicaGrado aplicaA) {
		return aplicaA == AplicaGrado.TODOS || aplicaA == AplicaGrado.MENORES;
	}

	public static boolean admiteAdultos(AplicaGrado aplicaA) {
		return aplicaA == AplicaGrado.TODOS || aplicaA == AplicaGrado.ADULTOS;
	}

	/** Si esos meses aplican a un grado con ese {@code aplica_a} (vacíos, siempre). */
	public static boolean aplican(AplicaGrado aplicaA, Integer menor, Integer adulto) {
		return (menor == null || admiteMenores(aplicaA)) && (adulto == null || admiteAdultos(aplicaA));
	}

	/**
	 * Exige que los meses pedidos apliquen al grado, salvo el valor que ya estaba guardado igual con el mismo
	 * {@code aplica_a}. Para un grado nuevo, {@code aplicaAGuardado} es {@code null}.
	 *
	 * @throws IllegalArgumentException (400 con {@link #MENOR_NO_APLICA} o {@link #ADULTO_NO_APLICA})
	 */
	public static void exigir(AplicaGrado aplicaA, Integer menor, Integer adulto, AplicaGrado aplicaAGuardado,
			Integer menorGuardado, Integer adultoGuardado) {
		boolean mismoAplicaA = aplicaAGuardado != null && aplicaAGuardado == aplicaA;
		if (menor != null && !admiteMenores(aplicaA) && !(mismoAplicaA && Objects.equals(menor, menorGuardado))) {
			throw new IllegalArgumentException(MENOR_NO_APLICA);
		}
		if (adulto != null && !admiteAdultos(aplicaA) && !(mismoAplicaA && Objects.equals(adulto, adultoGuardado))) {
			throw new IllegalArgumentException(ADULTO_NO_APLICA);
		}
	}
}
