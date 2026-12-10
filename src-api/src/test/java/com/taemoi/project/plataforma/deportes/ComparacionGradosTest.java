package com.taemoi.project.plataforma.deportes;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.taemoi.project.entities.AplicaGrado;
import com.taemoi.project.plataforma.deportes.ComparacionGrados.Copia;
import com.taemoi.project.plataforma.deportes.ComparacionGrados.Molde;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.CambioGrado;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.CampoCambiado;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.ResumenCambios;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.TipoCambio;

/** Regla de «Revisar y aplicar» (d575, d583, d585): comparación en vivo molde ↔ copia de la escuela. */
class ComparacionGradosTest {

	private static Molde molde(long id, String codigo, int orden, String color1) {
		return new Molde(id, codigo, codigo, orden, color1, null, AplicaGrado.TODOS, true, false);
	}

	private static Copia copia(long id, Molde m) {
		return new Copia(id, m.id(), m.codigo(), m.nombre(), m.orden(), m.color1(), m.color2(), m.aplicaA(),
				m.requiereExamen(), 0, false);
	}

	@Test
	void copiaIgualAlMolde_sinCambios() {
		List<Molde> molde = List.of(molde(1, "BLANCO", 1, "#FFFFFF"), molde(2, "AMARILLO", 2, "#FFFF00"));
		List<Copia> copias = List.of(copia(10, molde.get(0)), copia(11, molde.get(1)));
		assertEquals(List.of(), ComparacionGrados.comparar(molde, copias));
		assertEquals(ResumenCambios.NINGUNO, ComparacionGrados.resumir(List.of()));
	}

	@Test
	void gradoNuevo_conElQueLoPrecede_yColorCambiado_yAplicaACambiado() {
		Molde blanco = molde(1, "BLANCO", 1, "#FFFFFF");
		Molde amarillo = molde(2, "AMARILLO", 2, "#FFFF00");
		Molde nuevo = new Molde(3L, "NEGRO_6_DAN", "NEGRO 6º DAN", 3, "#000000", null, AplicaGrado.ADULTOS, true, false);
		Copia blancoViejo = new Copia(10L, 1L, "BLANCO", "BLANCO", 1, "#FF0000", null, AplicaGrado.TODOS, true, 0, false);
		Copia amarilloViejo = new Copia(11L, 2L, "AMARILLO", "AMARILLO", 2, "#FFFF00", null, AplicaGrado.MENORES, true,
				4, true);

		List<CambioGrado> cambios = ComparacionGrados.comparar(List.of(nuevo, amarillo, blanco),
				List.of(blancoViejo, amarilloViejo));

		assertEquals(3, cambios.size(), cambios.toString());
		CambioGrado c0 = cambios.get(0);
		assertEquals(TipoCambio.CAMBIADO, c0.tipo());
		assertEquals(10L, c0.gradoId());
		assertEquals(List.of(new CampoCambiado("color1", "#FF0000", "#FFFFFF")), c0.campos());
		assertTrue(c0.seAplica());
		CambioGrado c1 = cambios.get(1);
		assertEquals(List.of(new CampoCambiado("aplicaA", "MENORES", "TODOS")), c1.campos());
		assertTrue(c1.seAplica(), "un cambio de valores se aplica aunque tenga alumnos o productos");
		CambioGrado c2 = cambios.get(2);
		assertEquals(TipoCambio.NUEVO, c2.tipo());
		assertEquals(3L, c2.deporteGradoId());
		assertNull(c2.gradoId());
		assertEquals("AMARILLO", c2.despuesDe());
		assertTrue(c2.seAplica());

		ResumenCambios resumen = ComparacionGrados.resumir(cambios);
		assertEquals(new ResumenCambios(1, 0, 0, 1, 1, 0, 0, 0), resumen);
		assertEquals(3, resumen.total());
	}

	@Test
	void nombreOrdenYExamen_seComparanPorBytes() {
		Molde m = new Molde(1L, "ROJO", "MARRÓN", 11, "#7B3F00", null, AplicaGrado.TODOS, false, false);
		Copia c = new Copia(10L, 1L, "ROJO", "MARRON", 10, "#7B3F00", null, AplicaGrado.TODOS, true, 0, false);
		CambioGrado cambio = ComparacionGrados.comparar(List.of(m), List.of(c)).get(0);
		assertEquals(List.of(new CampoCambiado("nombre", "MARRON", "MARRÓN"), new CampoCambiado("orden", "10", "11"),
				new CampoCambiado("requiereExamen", "true", "false")), cambio.campos());
		ResumenCambios r = ComparacionGrados.resumir(List.of(cambio));
		assertEquals(new ResumenCambios(0, 1, 1, 0, 0, 1, 0, 0), r);
	}

	@Test
	void gradoQuitado_sinAlumnosNiProductos_seAplica() {
		Molde retirado = new Molde(5L, "AMARILLO_NARANJA", "AMARILLO-NARANJA", 4, "#FFA500", null, AplicaGrado.MENORES,
				true, true);
		Copia c = new Copia(20L, 5L, "AMARILLO_NARANJA", "AMARILLO-NARANJA", 4, "#FFA500", null, AplicaGrado.MENORES,
				true, 0, false);
		CambioGrado cambio = ComparacionGrados.comparar(List.of(retirado), List.of(c)).get(0);
		assertEquals(TipoCambio.QUITADO, cambio.tipo());
		assertEquals(20L, cambio.gradoId());
		assertTrue(cambio.seAplica());
		assertNull(cambio.motivo());
	}

	@Test
	void gradoQuitado_conAlumnos_noSeAplica_d583() {
		Molde retirado = new Molde(5L, "X", "X", 4, null, null, AplicaGrado.TODOS, true, true);
		Copia c = new Copia(20L, 5L, "X", "X", 4, null, null, AplicaGrado.TODOS, true, 6, false);
		CambioGrado cambio = ComparacionGrados.comparar(List.of(retirado), List.of(c)).get(0);
		assertFalse(cambio.seAplica());
		assertEquals(6, cambio.alumnos());
		assertEquals(ComparacionGrados.CON_ALUMNOS, cambio.motivo());
		assertEquals(new ResumenCambios(0, 0, 0, 0, 0, 0, 1, 1), ComparacionGrados.resumir(List.of(cambio)));
	}

	@Test
	void gradoQuitado_conProductosSinAlumnos_noSeAplica_d585() {
		Molde retirado = new Molde(5L, "X", "X", 4, null, null, AplicaGrado.TODOS, true, true);
		Copia c = new Copia(20L, 5L, "X", "X", 4, null, null, AplicaGrado.TODOS, true, 0, true);
		CambioGrado cambio = ComparacionGrados.comparar(List.of(retirado), List.of(c)).get(0);
		assertFalse(cambio.seAplica());
		assertTrue(cambio.conProductos());
		assertEquals(ComparacionGrados.CON_PRODUCTOS, cambio.motivo());
	}

	@Test
	void aplicaACambiado_conMesesDeLaEscuelaQueYaNoAplican_noSeAplica_d591() {
		Molde soloAdultos = new Molde(1L, "BLANCO", "BLANCO", 1, "#FFFFFF", null, AplicaGrado.ADULTOS, true, false);
		Copia conMenores = new Copia(10L, 1L, "BLANCO", "BLANCO", 1, "#FFFFFF", null, AplicaGrado.TODOS, true, 0, false,
				3, 6);
		CambioGrado cambio = ComparacionGrados.comparar(List.of(soloAdultos), List.of(conMenores)).get(0);
		assertEquals(TipoCambio.CAMBIADO, cambio.tipo());
		assertFalse(cambio.seAplica());
		assertEquals(ComparacionGrados.MESES_NO_APLICABLES, cambio.motivo());
		assertEquals(new ResumenCambios(0, 0, 0, 0, 1, 0, 0, 1), ComparacionGrados.resumir(List.of(cambio)));

		Molde paraNadie = new Molde(1L, "BLANCO", "BLANCO", 1, "#FFFFFF", null, AplicaGrado.NINGUNO, true, false);
		Copia conAdultos = new Copia(10L, 1L, "BLANCO", "BLANCO", 1, "#FFFFFF", null, AplicaGrado.TODOS, true, 0, false,
				null, 6);
		assertEquals(ComparacionGrados.MESES_NO_APLICABLES,
				ComparacionGrados.comparar(List.of(paraNadie), List.of(conAdultos)).get(0).motivo());
		Molde soloMenores = new Molde(1L, "BLANCO", "BLANCO", 1, "#FFFFFF", null, AplicaGrado.MENORES, true, false);
		assertFalse(ComparacionGrados.comparar(List.of(soloMenores), List.of(conAdultos)).get(0).seAplica());
	}

	@Test
	void aplicaACambiado_conMesesQueSiguenAplicando_seAplica() {
		Molde soloAdultos = new Molde(1L, "BLANCO", "BLANCO", 1, "#FFFFFF", null, AplicaGrado.ADULTOS, true, false);
		Copia sinMenores = new Copia(10L, 1L, "BLANCO", "BLANCO", 1, "#FFFFFF", null, AplicaGrado.TODOS, true, 0, false,
				null, 6);
		CambioGrado cambio = ComparacionGrados.comparar(List.of(soloAdultos), List.of(sinMenores)).get(0);
		assertTrue(cambio.seAplica());
		assertNull(cambio.motivo());
		// A TODOS, cualquier mes vale.
		Molde todos = new Molde(1L, "BLANCO", "BLANCO", 1, "#FFFFFF", null, AplicaGrado.TODOS, true, false);
		Copia ninguno = new Copia(10L, 1L, "BLANCO", "BLANCO", 1, "#FFFFFF", null, AplicaGrado.NINGUNO, true, 0, false,
				2, 3);
		assertTrue(ComparacionGrados.comparar(List.of(todos), List.of(ninguno)).get(0).seAplica());
	}

	@Test
	void sinCambioDeAplicaA_losMesesHeredadosNoBloquean() {
		// Kickboxing de Moiskimdo: grados NINGUNO con meses de menores desde V23. Un cambio de color se aplica igual.
		Molde ninguno = new Molde(1L, "BLANCO_AMARILLO", "B-A", 2, "#FFFFFF", null, AplicaGrado.NINGUNO, true, false);
		Copia heredada = new Copia(10L, 1L, "BLANCO_AMARILLO", "B-A", 2, "#FFFFFE", null, AplicaGrado.NINGUNO, true, 4,
				false, 2, null);
		CambioGrado cambio = ComparacionGrados.comparar(List.of(ninguno), List.of(heredada)).get(0);
		assertTrue(cambio.seAplica());
	}

	@Test
	void retiradoSinCopia_niCopiaSinVinculo_noSonCambios() {
		Molde retirado = new Molde(5L, "X", "X", 4, null, null, AplicaGrado.TODOS, true, true);
		Copia suelta = new Copia(30L, null, "PROPIO", "Propio", 9, null, null, AplicaGrado.TODOS, true, 3, false);
		assertEquals(List.of(), ComparacionGrados.comparar(List.of(retirado), List.of(suelta)));
	}

	@Test
	void gradoNuevo_conElCodigoDeUnGradoSinVinculo_noSeAplica() {
		Molde nuevo = molde(1, "DORADO", 1, "#FFD700");
		Copia suelta = new Copia(30L, null, "dorado", "Dorado", 1, null, null, AplicaGrado.TODOS, true, 0, false);
		CambioGrado cambio = ComparacionGrados.comparar(List.of(nuevo), List.of(suelta)).get(0);
		assertEquals(TipoCambio.NUEVO, cambio.tipo());
		assertFalse(cambio.seAplica());
		assertEquals(ComparacionGrados.CODIGO_OCUPADO, cambio.motivo());
	}

	@Test
	void unGradoNuevoAlPrincipio_noTienePrecedente() {
		Molde primero = molde(9, "INICIAL", 0, null);
		Molde blanco = molde(1, "BLANCO", 1, null);
		List<Copia> copias = new ArrayList<>(List.of(copia(10, blanco)));
		CambioGrado cambio = ComparacionGrados.comparar(List.of(blanco, primero), copias).get(0);
		assertEquals(TipoCambio.NUEVO, cambio.tipo());
		assertNull(cambio.despuesDe());
	}

	@Test
	void codigoDerivadoDelNombre() {
		assertEquals("NEGRO_6_DAN", CodigoCatalogo.base("NEGRO 6º DAN"));
		assertEquals("GIMNASIA_ACROBATICA", CodigoCatalogo.base(" Gimnasia acrobática "));
		assertEquals("AMARILLO_NARANJA", CodigoCatalogo.base("Amarillo-Naranja"));
		assertEquals("ESPANA", CodigoCatalogo.base("España"));
		assertEquals("X_2", CodigoCatalogo.libre("x", c -> c.equals("X")));
		assertEquals("X_3", CodigoCatalogo.libre("x", c -> c.equals("X") || c.equals("X_2")));
		String largo = CodigoCatalogo.libre("a".repeat(60), c -> c.length() == 40 && !c.contains("_"));
		assertEquals(40, largo.length());
		assertTrue(largo.endsWith("_2"));
	}
}
