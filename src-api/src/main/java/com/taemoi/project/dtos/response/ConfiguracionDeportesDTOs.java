package com.taemoi.project.dtos.response;

import java.util.List;

import com.taemoi.project.entities.AplicaGrado;

/**
 * Configuración de los deportes de la escuela (catálogo común de deportes, d576, estado 11 del boceto): lo que la
 * escuela ve y cambia de cada disciplina que imparte. Los grados, su orden y sus colores son de la plataforma y aquí
 * solo se leen; la escuela cambia el nombre visible, las rayas y los meses mínimos.
 */
public final class ConfiguracionDeportesDTOs {

	private ConfiguracionDeportesDTOs() {
	}

	/**
	 * Una disciplina activa de la escuela.
	 *
	 * @param codigo        código de la disciplina (el del deporte del catálogo)
	 * @param deporte       nombre del deporte en el catálogo de la plataforma ({@code null} si no está enlazada)
	 * @param nombreVisible el nombre que ven el equipo y las familias ({@code disciplina.nombre})
	 * @param tieneGrados   si tiene sistema de grados (sin grados no hay rayas ni meses)
	 * @param rallasActivas el interruptor de rayas hacia el examen
	 * @param grados        sus grados por orden (vacío sin grados)
	 */
	public record Deporte(String codigo, String deporte, String nombreVisible, boolean tieneGrados,
			boolean rallasActivas, List<Grado> grados) {
	}

	/**
	 * Un grado de la disciplina: lo de la plataforma (solo lectura) y los meses de la escuela, con los de la federación
	 * (los del catálogo; {@code null} si el grado no está enlazado o el catálogo no los tiene).
	 */
	public record Grado(Long id, String codigo, String nombre, Integer orden, String color1, String color2,
			AplicaGrado aplicaA, Integer mesesMinimosMenor, Integer mesesMinimosAdulto, Integer federacionMenor,
			Integer federacionAdulto) {
	}

	/**
	 * Lo que se guarda de una disciplina. {@code rallasActivas} nulo: no cambia. {@code grados} nulo o sin un grado: sus
	 * meses no cambian.
	 */
	public record DeporteRequest(String codigo, String nombreVisible, Boolean rallasActivas,
			List<MesesRequest> grados) {
	}

	/** Los meses de un grado: los dos se guardan tal cual (nulo: sin plazo definido, nunca cumple, como hoy). */
	public record MesesRequest(Long id, Integer mesesMinimosMenor, Integer mesesMinimosAdulto) {
	}
}
