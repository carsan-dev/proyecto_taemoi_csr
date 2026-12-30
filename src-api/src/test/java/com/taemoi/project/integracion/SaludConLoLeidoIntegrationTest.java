package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Future;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Ediciones simultáneas, pieza 4: la salud se guarda enviando también lo que la pantalla leyó ({@code antes}). Cada
 * respuesta va con su texto. Peticiones HTTP contra MySQL. Datos inventados.
 */
class SaludConLoLeidoIntegrationTest extends CrucesDeFicha {

	private static final List<String> CAMPOS = List.of("tieneDiscapacidad", "discapacidadTipos", "discapacidadOtra",
			"lesionEnfermedad", "descripcion", "impideActividad", "impideDetalle", "alergias");
	private static final String COLETILLA = " de este alumno mientras lo tenías abierto. No se ha guardado nada: copia lo que "
			+ "hayas escrito y recarga la página.";

	@Autowired ObjectMapper json;

	// ------------------------------------------------------------------ caso C

	/** Ana y Berta leen la salud sin alergias. Berta añade una y Ana responde otra pregunta. */
	@Test
	void laAlergiaDeOtraPersonaNoDesaparece() throws Exception {
		Alumno a = alumno();
		Map<String, Object> leido = pantalla(a);
		ok(guardar(a, leido, con(leido, "alergias", "Alergia ficticia")));

		JsonNode respuesta = ok(guardar(a, leido, con(leido, "lesionEnfermedad", true)));

		assertEquals("Alergia ficticia", respuesta.path("alergias").asText(), "la pantalla enseña lo que hay guardado");
		assertEquals(con(con(leido, "alergias", "Alergia ficticia"), "lesionEnfermedad", true), pantalla(a));
	}

	/** Devolver lo que escribió otra persona es leerlo: queda registrado. Devolver solo lo suyo, no. */
	@Test
	void soloQuedaComoLecturaSiEnsenaAlgoQueLaPersonaNoHabiaVisto() throws Exception {
		Alumno a = alumno();
		Map<String, Object> leido = pantalla(a);
		int lecturas = lecturas(a);

		ok(guardar(a, leido, con(leido, "alergias", "Alergia ficticia")));
		assertEquals(lecturas, lecturas(a));

		ok(guardar(a, leido, con(leido, "lesionEnfermedad", true)));
		assertEquals(lecturas + 1, lecturas(a));
	}

	// ------------------------------------------------------------------ bloques

	/** Cada respuesta y su texto son un bloque: dos personas en el mismo, 409; en otro, se guardan los dos. */
	@Test
	void cadaBloque_mismoDato409_yOtroDatoSeConserva() throws Exception {
		Map<String, List<Map<String, Object>>> bloques = new LinkedHashMap<>();
		bloques.put("la respuesta a «¿Tiene discapacidad?»", List.of(
				Map.of("tieneDiscapacidad", true, "discapacidadTipos", List.of("FISICA")),
				Map.of("tieneDiscapacidad", true, "discapacidadTipos", List.of("FISICA"), "discapacidadOtra", "Detalle")));
		bloques.put("la respuesta a «Lesión o enfermedad»",
				List.of(Map.of("lesionEnfermedad", true), Map.of("lesionEnfermedad", true, "descripcion", "Rodilla")));
		bloques.put("la respuesta a «¿Le impide alguna actividad?»",
				List.of(Map.of("impideActividad", true), Map.of("impideActividad", true, "impideDetalle", "Saltar")));
		bloques.put("las alergias", List.of(Map.of("alergias", "Una"), Map.of("alergias", "Otra")));
		Map<String, List<String>> campos = Map.of(
				"la respuesta a «¿Tiene discapacidad?»", List.of("tieneDiscapacidad", "discapacidadTipos", "discapacidadOtra"),
				"la respuesta a «Lesión o enfermedad»", List.of("lesionEnfermedad", "descripcion"),
				"la respuesta a «¿Le impide alguna actividad?»", List.of("impideActividad", "impideDetalle"),
				"las alergias", List.of("alergias"));
		for (Map.Entry<String, List<Map<String, Object>>> bloque : bloques.entrySet()) {
			Alumno a = alumno();
			Map<String, Object> leido = pantalla(a);
			Map<String, Object> primera = con(leido, bloque.getValue().get(0));
			ok(guardar(a, leido, primera));
			ok(guardar(a, leido, primera), "repetirlo no es un conflicto");
			Object guardado = salud(a);

			MvcResult r = peticion(guardar(a, leido, con(leido, bloque.getValue().get(1))));

			assertEquals(409, r.getResponse().getStatus(), bloque.getKey());
			JsonNode cuerpo = json.readTree(cuerpo(r));
			assertEquals("EDICION_SIMULTANEA", cuerpo.path("codigo").asText());
			assertEquals("Otra persona ha cambiado " + bloque.getKey() + COLETILLA, cuerpo.path("mensaje").asText());
			assertEquals(campos.get(bloque.getKey()), json.convertValue(cuerpo.path("campos"), List.class));
			assertEquals(guardado, salud(a));

			for (Map.Entry<String, List<Map<String, Object>>> otro : bloques.entrySet()) {
				if (!otro.getKey().equals(bloque.getKey())) {
					ok(guardar(a, leido, con(leido, otro.getValue().get(1))));
				}
			}
			Map<String, Object> todo = primera;
			for (Map.Entry<String, List<Map<String, Object>>> otro : bloques.entrySet()) {
				todo = otro.getKey().equals(bloque.getKey()) ? todo : con(todo, otro.getValue().get(1));
			}
			assertEquals(todo, pantalla(a));
		}
	}

	/** Un conflicto en un bloque no guarda tampoco los demás, y el mensaje no dice ningún contenido. */
	@Test
	void conUnConflictoNoSeGuardaNada_niSeDiceElContenido() throws Exception {
		Alumno a = alumno();
		Map<String, Object> leido = pantalla(a);
		ok(guardar(a, leido, con(con(leido, "alergias", "Polen secreto"), Map.of("tieneDiscapacidad", false))));
		Object guardado = salud(a);

		MvcResult r = peticion(guardar(a, leido, con(con(con(leido, "alergias", "Otra cosa"), "descripcion", "Rodilla"),
				Map.of("tieneDiscapacidad", true))));

		assertEquals(409, r.getResponse().getStatus());
		assertEquals("Otra persona ha cambiado la respuesta a «¿Tiene discapacidad?» y las alergias" + COLETILLA,
				json.readTree(cuerpo(r)).path("mensaje").asText());
		assertFalse(cuerpo(r).contains("secreto") || cuerpo(r).contains("Otra cosa"), "sin contenido");
		assertEquals(guardado, salud(a));
	}

	/** Quitar la discapacidad mientras otra persona cambia los tipos: son lo mismo. */
	@Test
	void laDiscapacidadYSusTiposVanJuntos() throws Exception {
		Alumno a = alumno();
		Map<String, Object> vacio = pantalla(a);
		ok(guardar(a, vacio, con(vacio, Map.of("tieneDiscapacidad", true, "discapacidadTipos", List.of("FISICA")))));
		Map<String, Object> leido = pantalla(a);
		ok(guardar(a, leido, con(leido, Map.of("discapacidadTipos", List.of("FISICA", "VISUAL")))));

		assertEquals(409, estado(guardar(a, leido, con(leido,
				Map.of("tieneDiscapacidad", false, "discapacidadTipos", List.of())))));

		Map<String, Object> alDia = pantalla(a);
		ok(guardar(a, alDia, con(alDia, Map.of("tieneDiscapacidad", false, "discapacidadTipos", List.of()))));
		assertEquals(List.of(), pantalla(a).get("discapacidadTipos"));
		assertEquals(false, fila("alumno", a.id()).get("tiene_discapacidad"));
	}

	/** Cambiar la discapacidad desde la ficha también cuenta como cambio de otra persona. */
	@Test
	void laDiscapacidadCambiadaDesdeLaFicha_noSeDeshace() throws Exception {
		Alumno a = alumno();
		Map<String, Object> vacio = pantalla(a);
		ok(guardar(a, vacio, con(vacio, Map.of("tieneDiscapacidad", true, "discapacidadTipos", List.of("FISICA")))));
		Map<String, Object> leido = pantalla(a);
		jdbc.update("UPDATE alumno SET tiene_discapacidad = 0 WHERE id = ?", a.id());
		jdbc.update("UPDATE alumno_salud SET discapacidad_tipos = NULL WHERE alumno_id = ?", a.id());

		ok(guardar(a, leido, con(leido, "alergias", "Polen")));

		assertEquals(false, fila("alumno", a.id()).get("tiene_discapacidad"));
	}

	// ------------------------------------------------------------------ vacíos y formatos

	@Test
	void vaciarUnDato_loBorra() throws Exception {
		Alumno a = alumno();
		Map<String, Object> vacio = pantalla(a);
		ok(guardar(a, vacio, con(vacio, Map.of("alergias", "Polen", "lesionEnfermedad", true, "descripcion", "Rodilla"))));
		Map<String, Object> leido = pantalla(a);

		ok(guardar(a, leido, con(con(leido, "alergias", null), "descripcion", null)));

		assertEquals(Arrays.asList(null, null, true),
				Arrays.asList(pantalla(a).get("alergias"), pantalla(a).get("descripcion"), pantalla(a).get("lesionEnfermedad")));
	}

	/** Espacios, saltos de línea, vacío o nulo y los tipos en otro orden no son cambios, ni escriben nada. */
	@Test
	void elMismoValorConOtroFormato_noEsUnCambio() throws Exception {
		Alumno a = alumno();
		Map<String, Object> vacio = pantalla(a);
		ok(guardar(a, vacio, con(vacio, Map.of("tieneDiscapacidad", true, "discapacidadTipos", List.of("FISICA", "VISUAL"),
				"descripcion", "Una\nDos"))));
		Map<String, Object> leido = pantalla(a);
		Map<String, Object> otraForma = con(leido, Map.of("discapacidadTipos", List.of("VISUAL", "FISICA", "VISUAL"),
				"discapacidadOtra", " ", "descripcion", " Una\r\nDos ", "impideDetalle", "", "alergias", ""));
		Object guardado = salud(a);

		ok(guardar(a, leido, otraForma));
		ok(guardar(a, otraForma, leido));

		assertEquals(guardado, salud(a), "ni la fecha de la última actualización");
	}

	/** Sin nada guardado y sin cambiar nada, no se crea un registro vacío. */
	@Test
	void sinCambios_noCreaElRegistro() throws Exception {
		Alumno a = alumno();
		Map<String, Object> leido = pantalla(a);

		assertFalse(ok(guardar(a, leido, leido)).path("registrado").asBoolean());

		assertEquals(0, cuenta("SELECT COUNT(*) FROM alumno_salud WHERE alumno_id = ?", a.id()));
	}

	// ------------------------------------------------------------------ rechazos y pantallas viejas

	@Test
	void sinAntes_comoHoy() throws Exception {
		Alumno a = alumno();
		Map<String, Object> leido = pantalla(a);
		ok(guardar(a, leido, con(leido, "alergias", "Polen")));

		for (String antes : List.of("", ",\"antes\":null")) {
			JsonNode r = ok(cuerpoJson(put(ruta(a)), "{\"lesionEnfermedad\":true" + antes + "}"));
			assertTrue(r.path("alergias").isNull(), "sustituye todo");
			assertEquals(Arrays.asList(null, true),
					Arrays.asList(pantalla(a).get("alergias"), pantalla(a).get("lesionEnfermedad")));
		}
	}

	@Test
	void antesMalFormado_400_sinRepetirElContenido() throws Exception {
		Alumno a = alumno();
		Map<String, Object> leido = pantalla(a);
		ok(guardar(a, leido, con(leido, "alergias", "Polen")));
		Object guardado = salud(a);

		for (String malo : List.of("\"asma\"", "[]", "{\"lesionEnfermedad\":\"asma\"}", "{\"discapacidadTipos\":[\"asma\"]}")) {
			MvcResult r = peticion(cuerpoJson(put(ruta(a)), "{\"alergias\":\"Otra\",\"antes\":" + malo + "}"));
			assertEquals(400, r.getResponse().getStatus(), malo);
			assertFalse(cuerpo(r).contains("asma"), malo);
		}
		assertEquals(guardado, salud(a));
	}

	@Test
	void loCambiadoSeValidaComoSiempre_yAnonimizado409() throws Exception {
		Alumno a = persona();
		Map<String, Object> leido = pantalla(a);
		assertEquals(400, estado(guardar(a, leido, con(leido, "alergias", "x".repeat(4001)))));
		assertEquals(400, estado(guardar(a, leido,
				con(leido, Map.of("tieneDiscapacidad", true, "discapacidadTipos", List.of("OTRA"))))));

		assertEquals(200, estado(anonimizar(a)));
		MvcResult r = peticion(guardar(a, leido, con(leido, "alergias", "Polen")));
		assertEquals(409, r.getResponse().getStatus());
		assertTrue(json.readTree(cuerpo(r)).path("codigo").isMissingNode());
		assertEquals(0, cuenta("SELECT COUNT(*) FROM alumno_salud WHERE alumno_id = ?", a.id()));
	}

	// ------------------------------------------------------------------ a la vez

	@Test
	void dosPersonasEnLaMismaSalud() throws Exception {
		sinInterbloqueos("dos saludes con datos distintos, en orden", () -> enOrden("lesionEnfermedad", true, 200));
		sinInterbloqueos("dos saludes con el mismo dato, en orden", () -> enOrden("alergias", "Otra", 409));
		sinInterbloqueos("dos saludes con datos distintos, a la vez", () -> {
			Alumno a = alumno();
			Map<String, Object> leido = pantalla(a);
			List<Integer> estados = aLaVez(guardar(a, leido, con(leido, "alergias", "Polen")),
					guardar(a, leido, con(leido, "lesionEnfermedad", true)));
			return veredicto(estados.equals(List.of(200, 200))
					&& pantalla(a).equals(con(con(leido, "alergias", "Polen"), "lesionEnfermedad", true)), estados);
		});
		sinInterbloqueos("dos saludes con el mismo dato, a la vez", () -> {
			Alumno a = alumno();
			Map<String, Object> leido = pantalla(a);
			List<Integer> estados = aLaVez(guardar(a, leido, con(leido, "alergias", "Polen")),
					guardar(a, leido, con(leido, "alergias", "Otra"))).stream().sorted().toList();
			return veredicto(estados.equals(List.of(200, 409)), estados);
		});
		sinInterbloqueos("guardar la salud y anonimizar, a la vez", () -> {
			Alumno a = persona();
			Map<String, Object> leido = pantalla(a);
			List<Integer> estados = aLaVez(guardar(a, leido, con(leido, "alergias", "Polen")), anonimizar(a));
			return veredicto(estados.get(1) == 200 && sinErrores(estados) && estadoDe(a).equals("anonimizado")
					&& cuenta("SELECT COUNT(*) FROM alumno_salud WHERE alumno_id = ?", a.id()) == 0, estados, estadoDe(a));
		});
	}

	/** La primera añade una alergia; la segunda, que leyó lo mismo, cambia el campo indicado. */
	private String enOrden(String campo, Object valor, int esperado) throws Exception {
		Alumno a = alumno();
		Map<String, Object> leido = pantalla(a);
		try (Cruce cruce = new Cruce("alumno", a.id())) {
			Future<Integer> primera = cruce.lanzar(guardar(a, leido, con(leido, "alergias", "Polen")));
			Future<Integer> segunda = cruce.lanzar(guardar(a, leido, con(leido, campo, valor)));
			cruce.soltar();
			List<Integer> estados = List.of(resultado(primera), resultado(segunda));
			Map<String, Object> esperada = con(leido, "alergias", "Polen");
			return cruce.resultado(estados.equals(List.of(200, esperado))
					&& pantalla(a).equals(esperado == 200 ? con(esperada, campo, valor) : esperada), estados);
		}
	}

	// ------------------------------------------------------------------ apoyo

	private static String ruta(Alumno a) {
		return "/api/alumnos/" + a.id() + "/salud";
	}

	/** Lo que lee la pantalla, con los campos que después envía. */
	private Map<String, Object> pantalla(Alumno a) throws Exception {
		JsonNode salud = json.readTree(cuerpo(peticion(get(ruta(a)))));
		Map<String, Object> campos = new LinkedHashMap<>();
		for (String campo : CAMPOS) {
			campos.put(campo, json.convertValue(salud.get(campo), Object.class));
		}
		return campos;
	}

	private static Map<String, Object> con(Map<String, Object> campos, String campo, Object valor) {
		Map<String, Object> copia = new LinkedHashMap<>(campos);
		copia.put(campo, valor);
		return copia;
	}

	private static Map<String, Object> con(Map<String, Object> campos, Map<String, Object> cambios) {
		Map<String, Object> copia = new LinkedHashMap<>(campos);
		copia.putAll(cambios);
		return copia;
	}

	private MockHttpServletRequestBuilder guardar(Alumno a, Map<String, Object> leido, Map<String, Object> nuevo)
			throws Exception {
		return cuerpoJson(put(ruta(a)), json.writeValueAsString(con(nuevo, "antes", leido)));
	}

	private JsonNode ok(MockHttpServletRequestBuilder peticion, String... motivo) throws Exception {
		MvcResult r = peticion(peticion);
		assertEquals(200, r.getResponse().getStatus(), new ArrayList<>(List.of(motivo)) + cuerpo(r));
		return json.readTree(cuerpo(r));
	}

	/** Lo guardado, sin descifrar: cambia si se vuelve a escribir. */
	private Object salud(Alumno a) {
		return List.of(jdbc.queryForList("SELECT * FROM alumno_salud WHERE alumno_id = ?", a.id()).stream()
				.map(fila -> json.valueToTree(fila).toString()).toList(),
				String.valueOf(fila("alumno", a.id()).get("tiene_discapacidad")));
	}

	private int lecturas(Alumno a) {
		return cuenta("SELECT COUNT(*) FROM auditoria_evento WHERE modulo = 'salud' AND accion = 'READ' AND recurso_id = ?",
				a.id());
	}
}
