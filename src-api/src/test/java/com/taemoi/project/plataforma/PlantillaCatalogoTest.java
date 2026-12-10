package com.taemoi.project.plataforma;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.math.BigDecimal;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.taemoi.project.entities.TipoProducto;

/**
 * Fase 4, pieza F4-2, con el catálogo común de deportes (d581, d588): de la plantilla solo se copia lo que no es de un
 * deporte. Plantilla como la de Moiskimdo (datos inventados): taekwondo, kickboxing y pilates; productos comunes,
 * propios y de examen; tarifas propias y comunes; categorías de taekwondo, de kickboxing y sin disciplina.
 */
class PlantillaCatalogoTest {

	private static final long TKD = 1, KB = 2, PIL = 3;

	private final PlantillaCatalogo plantilla = new PlantillaCatalogo(
			List.of(new PlantillaCatalogo.Disciplina(TKD, "TAEKWONDO"), new PlantillaCatalogo.Disciplina(KB, "KICKBOXING"),
					new PlantillaCatalogo.Disciplina(PIL, "PILATES")),
			List.of(categoria(300, TKD), categoria(301, null), categoria(302, KB)),
			List.of(tarifa(400, TKD), tarifa(401, TKD), tarifa(402, KB), tarifa(403, PIL), tarifa(404, null),
					tarifa(405, null)),
			List.of(producto(500, TipoProducto.MENSUALIDAD, null, null),
					producto(501, TipoProducto.LICENCIA, TKD, null),
					producto(502, TipoProducto.COMPETIDOR, KB, null),
					producto(503, TipoProducto.EXAMEN, null, 101L),
					producto(504, TipoProducto.RECOMPENSA, null, 102L),
					producto(505, TipoProducto.OTRO, PIL, null),
					producto(506, TipoProducto.RESERVA_PLAZA, null, null)));

	@Test
	void taekwondo_susCategoriasYLasComunes_tarifasYProductosSinDeporte() {
		PlantillaCatalogo.Seleccion s = plantilla.seleccionar(List.of("TAEKWONDO"));
		assertEquals(List.of(300L, 301L), s.categorias().stream().map(PlantillaCatalogo.Categoria::id).toList());
		assertEquals(List.of(404L, 405L), s.tarifas().stream().map(PlantillaCatalogo.Tarifa::id).toList());
		assertEquals(List.of(500L, 506L), s.productos().stream().map(PlantillaCatalogo.Producto::id).toList());
	}

	@Test
	void kickboxingYPilates_susCategorias_ningunaTarifaNiProductoDeDeporte() {
		PlantillaCatalogo.Seleccion s = plantilla.seleccionar(List.of("PILATES", "KICKBOXING"));
		assertEquals(List.of(301L, 302L), s.categorias().stream().map(PlantillaCatalogo.Categoria::id).toList());
		assertEquals(List.of(404L, 405L), s.tarifas().stream().map(PlantillaCatalogo.Tarifa::id).toList());
		assertEquals(List.of(500L, 506L), s.productos().stream().map(PlantillaCatalogo.Producto::id).toList());
	}

	@Test
	void unDeporteQueLaPlantillaNoTiene_soloLoComun() {
		PlantillaCatalogo.Seleccion s = plantilla.seleccionar(List.of("GIMNASIA_ACROBATICA"));
		assertEquals(List.of(301L), s.categorias().stream().map(PlantillaCatalogo.Categoria::id).toList());
		assertEquals(List.of(404L, 405L), s.tarifas().stream().map(PlantillaCatalogo.Tarifa::id).toList());
	}

	@Test
	void codigoDeDisciplina() {
		assertEquals("KICKBOXING", plantilla.codigoDeDisciplina(KB));
		assertNull(plantilla.codigoDeDisciplina(99L));
		assertNull(plantilla.codigoDeDisciplina(null));
	}

	// ------------------------------------------------------------------ datos

	private static PlantillaCatalogo.Categoria categoria(long id, Long disciplina) {
		return new PlantillaCatalogo.Categoria(id, "C" + id, "Categoría " + id, disciplina, null, null, 0);
	}

	private static PlantillaCatalogo.Tarifa tarifa(long id, Long disciplina) {
		return new PlantillaCatalogo.Tarifa(id, disciplina, "T" + id, "Tarifa " + id, new BigDecimal("30.00"), null, null,
				0);
	}

	private static PlantillaCatalogo.Producto producto(long id, TipoProducto tipo, Long disciplina, Long grado) {
		return new PlantillaCatalogo.Producto(id, "P" + id, 10.0, "P" + id, tipo, disciplina, grado, false);
	}
}
