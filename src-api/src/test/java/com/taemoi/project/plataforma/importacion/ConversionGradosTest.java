package com.taemoi.project.plataforma.importacion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** Importador de alumnos (fase 4): conversión de los grados de la hoja maestra a los códigos del sistema. */
class ConversionGradosTest {

	@ParameterizedTest
	@CsvSource({
			"BLANCO, BLANCO",
			"blanco, BLANCO",
			"BLANCO/AMARILLO, BLANCO_AMARILLO",
			"Blanco / Amarillo, BLANCO_AMARILLO",
			"AMARILLO, AMARILLO",
			"AMARILLO/NARANJA, AMARILLO_NARANJA",
			"NARANJA, NARANJA",
			"NARANJA/VERDE, NARANJA_VERDE",
			"VERDE, VERDE",
			"VERDE/AZUL, VERDE_AZUL",
			"AZUL, AZUL",
			"AZUL/ROJO, AZUL_ROJO",
			"ROJO, ROJO",
			"1 PUM, ROJO_NEGRO_1_PUM",
			"2 PUM, ROJO_NEGRO_2_PUM",
			"3 pum, ROJO_NEGRO_3_PUM",
			"1 DAN, NEGRO_1_DAN",
			"2DAN, NEGRO_2_DAN",
			"3 DAN, NEGRO_3_DAN",
			"4 DAN, NEGRO_4_DAN",
			"5 DAN, NEGRO_5_DAN" })
	void adulto_codigoDirecto_sinAviso(String texto, String codigo) {
		ConversionGrados.Resultado r = ConversionGrados.convertir(texto, false);
		assertEquals(codigo, r.codigo());
		assertNull(r.aviso());
		assertNull(r.error());
	}

	@Test
	void sinGrado_blancoConAviso() {
		for (String texto : new String[] { "SIN GRADO", "sin  grado", "" }) {
			ConversionGrados.Resultado r = ConversionGrados.convertir(texto, true);
			assertEquals("BLANCO", r.codigo(), texto);
			assertEquals("Sin grado: entrará como BLANCO.", r.aviso(), texto);
			assertNull(r.error());
		}
	}

	@Test
	void menorConDan_pumDelMismoNumeroConAviso() {
		for (int n = 1; n <= 3; n++) {
			ConversionGrados.Resultado r = ConversionGrados.convertir(n + " DAN", true);
			assertEquals("ROJO_NEGRO_" + n + "_PUM", r.codigo());
			assertEquals("Menor con " + n + " DAN: entrará como " + n + " PUM.", r.aviso());
			assertNull(r.error());
		}
	}

	@Test
	void menorCon4o5Dan_error() {
		for (int n = 4; n <= 5; n++) {
			ConversionGrados.Resultado r = ConversionGrados.convertir(n + " DAN", true);
			assertNull(r.codigo());
			assertEquals("Menor con " + n + " DAN: no hay PUM equivalente; revisa el grado o la fecha de nacimiento.",
					r.error());
		}
	}

	@Test
	void menorConColorOPum_sinCambio() {
		assertEquals("VERDE_AZUL", ConversionGrados.convertir("VERDE/AZUL", true).codigo());
		ConversionGrados.Resultado pum = ConversionGrados.convertir("2 PUM", true);
		assertEquals("ROJO_NEGRO_2_PUM", pum.codigo());
		assertNull(pum.aviso());
	}

	@ParameterizedTest
	@CsvSource({ "NEGRO", "4 PUM", "6 DAN", "0 DAN", "ROJO/NEGRO", "MARRÓN", "BLANCO_AMARILLO", "AMARILLO/VERDE" })
	void noReconocido_error(String texto) {
		ConversionGrados.Resultado r = ConversionGrados.convertir(texto, false);
		assertNull(r.codigo());
		assertEquals("«" + texto + "» no es un grado válido.", r.error());
	}

	// ------------------------------------------------------------------ d584: menor en la disciplina, no por los 18

	/** Año natural, como la app: adulto si año de nacimiento + edad adulta de la disciplina <= año de la carga. */
	@ParameterizedTest
	@CsvSource({
			"2012-01-01, 14, 2026, false",
			"2012-12-31, 14, 2026, false",
			"2013-01-01, 14, 2026, true",
			"2012-06-15, 15, 2026, true",
			"2011-06-15, 15, 2026, false",
			"2009-06-15, 18, 2026, true",
			"2008-12-31, 18, 2026, false" })
	void menorEnLaDisciplina_porAnioNatural(String nacimiento, int edadAdulto, int anio, boolean menor) {
		assertEquals(menor, ConversionGrados.menorEnLaDisciplina(java.time.LocalDate.parse(nacimiento), edadAdulto,
				anio));
	}

	@Test
	void menorEnLaDisciplina_sinFecha_esMenor() {
		assertTrue(ConversionGrados.menorEnLaDisciplina(null, 14, 2026));
	}

	/** Un alumno de 14 años con 1 DAN: adulto en taekwondo (edad adulta 14), menor en kickboxing (15). */
	@Test
	void danDeUnAlumnoDe14_dependeDeLaEdadAdultaDeLaDisciplina() {
		java.time.LocalDate catorce = java.time.LocalDate.of(2012, 9, 1);
		ConversionGrados.Resultado taekwondo = ConversionGrados.convertir("1 DAN",
				ConversionGrados.menorEnLaDisciplina(catorce, 14, 2026));
		assertEquals("NEGRO_1_DAN", taekwondo.codigo());
		assertNull(taekwondo.aviso());
		ConversionGrados.Resultado kickboxing = ConversionGrados.convertir("1 DAN",
				ConversionGrados.menorEnLaDisciplina(catorce, 15, 2026));
		assertEquals("ROJO_NEGRO_1_PUM", kickboxing.codigo());
		assertEquals("Menor con 1 DAN: entrará como 1 PUM.", kickboxing.aviso());
	}

	/** Los 18 años ya no cuentan para el grado: con 17 años, adulto en una disciplina con edad adulta 14. */
	@Test
	void diecisieteAnios_enUnaDisciplinaConEdadAdulta14_esDan() {
		assertEquals("NEGRO_2_DAN", ConversionGrados.convertir("2 DAN",
				ConversionGrados.menorEnLaDisciplina(java.time.LocalDate.of(2009, 12, 31), 14, 2026)).codigo());
	}

	@ParameterizedTest
	@CsvSource({ "ROJO_NEGRO_1_PUM, true", "ROJO_NEGRO_2_PUM, true", "ROJO_NEGRO_3_PUM, true", "NEGRO_1_DAN, false",
			"ROJO, false", "BLANCO, false" })
	void esPum(String codigo, boolean pum) {
		assertEquals(pum, ConversionGrados.esPum(codigo));
	}

	@Test
	void esPum_nulo_no() {
		assertFalse(ConversionGrados.esPum(null));
	}
}
