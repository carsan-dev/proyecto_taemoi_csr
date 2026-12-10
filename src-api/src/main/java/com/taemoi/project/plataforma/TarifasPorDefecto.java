package com.taemoi.project.plataforma;

import java.util.ArrayList;
import java.util.List;

import com.taemoi.project.entities.Deporte;

/**
 * d593: el juego FIJO de tarifas por defecto que el alta crea para cada deporte elegido, en código (no se copia de la
 * escuela plantilla). Nacen desactivadas y sin precio (importes NULL, V32_18): la escuela les pone precio y las activa
 * antes de asignarlas (el servidor rechaza asignar una desactivada o sin precio). Activar un deporte después no crea
 * tarifas (d581).
 *
 * <p>Códigos y nombres: los que usa hoy el sistema para Moiskimdo (V24, V32_13), para que la lógica que va por código
 * los reconozca ({@code HERMANOS} exige grupo familiar; {@code PADRES_HIJOS} cobra por rol cuando tenga importes de
 * progenitor e hijo). Orden: el de crear-alumno en Moiskimdo (V30).
 * <ul>
 * <li>TAEKWONDO: {@code ADULTO}, {@code ADULTO_GRUPO}, {@code INFANTIL}, {@code INFANTIL_GRUPO} y las familiares
 * {@code FAMILIAR}, {@code HERMANOS}, {@code PADRES_HIJOS} (solo con taekwondo).</li>
 * <li>ACONDICIONAMIENTO: {@code ACONDICIONAMIENTO_1_DIA}, {@code _2_DIAS}, {@code _1_DIA_OTRO}, {@code _2_DIAS_OTRO}.
 * </li>
 * <li>Cualquier otro deporte (KICKBOXING, PILATES, DEFENSA_PERSONAL_FEMENINA, GIMNASIA_ACROBATICA y los nuevos): una,
 * con el código del deporte.</li>
 * </ul>
 */
final class TarifasPorDefecto {

	static final String TAEKWONDO = "TAEKWONDO";
	static final String ACONDICIONAMIENTO = "ACONDICIONAMIENTO";

	/** Una tarifa por defecto: de la disciplina del deporte {@code deporte}. */
	record Tarifa(String deporte, String codigo, String nombre) {
	}

	private TarifasPorDefecto() {
	}

	/** Las tarifas por defecto de los deportes elegidos, en su orden (el del catálogo). */
	static List<Tarifa> para(List<Deporte> deportes) {
		List<Tarifa> todas = new ArrayList<>();
		for (Deporte deporte : deportes) {
			todas.addAll(de(deporte.getCodigo(), deporte.getNombre()));
		}
		return todas;
	}

	static List<Tarifa> de(String codigo, String nombre) {
		return switch (codigo) {
		case TAEKWONDO -> List.of(
				new Tarifa(codigo, "ADULTO", "Adulto"),
				new Tarifa(codigo, "ADULTO_GRUPO", "Adulto Grupo"),
				new Tarifa(codigo, "FAMILIAR", "Familiar"),
				new Tarifa(codigo, "INFANTIL", "Infantil"),
				new Tarifa(codigo, "INFANTIL_GRUPO", "Infantil Grupo"),
				new Tarifa(codigo, "HERMANOS", "Hermanos"),
				new Tarifa(codigo, "PADRES_HIJOS", "Padres e Hijos"));
		case ACONDICIONAMIENTO -> List.of(
				new Tarifa(codigo, "ACONDICIONAMIENTO_1_DIA", "Acondicionamiento físico · 1 día"),
				new Tarifa(codigo, "ACONDICIONAMIENTO_2_DIAS", "Acondicionamiento físico · 2 días"),
				new Tarifa(codigo, "ACONDICIONAMIENTO_1_DIA_OTRO", "Acondicionamiento físico · 1 día con otro deporte"),
				new Tarifa(codigo, "ACONDICIONAMIENTO_2_DIAS_OTRO", "Acondicionamiento físico · 2 días con otro deporte"));
		case "KICKBOXING" -> List.of(new Tarifa(codigo, codigo, "Kickboxing"));
		case "PILATES" -> List.of(new Tarifa(codigo, codigo, "Pilates"));
		case "DEFENSA_PERSONAL_FEMENINA" -> List.of(new Tarifa(codigo, codigo, "Defensa Personal Femenina"));
		default -> List.of(new Tarifa(codigo, codigo, nombre));
		};
	}
}
