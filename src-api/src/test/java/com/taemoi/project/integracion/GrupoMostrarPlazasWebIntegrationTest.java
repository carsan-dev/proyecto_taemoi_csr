package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.EmailService;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.JwtService;

import jakarta.servlet.http.Cookie;

/**
 * V32_14 contra MySQL: «Mostrar plazas en la web» por grupo ({@code grupo.mostrar_plazas_web}, encendida por defecto).
 *
 * <ul>
 * <li>Los dos PUT que hace hoy el panel («Editar grupo» y «Rango de edad»), sin el campo, conservan el valor.</li>
 * <li>Un PUT con {@code mostrarPlazasWeb: false} la apaga y con {@code true} la vuelve a encender.</li>
 * <li>Un alta sin el campo la deja encendida; con {@code false}, apagada.</li>
 * <li>Las lecturas del panel ({@code GET /api/grupos/{id}} y {@code /resumen}) la devuelven.</li>
 * <li>{@code GET /api/turnos/dto}: apagada, el turno no lleva ocupación ni aforo pero sí {@code completo}; el aforo de
 * la preinscripción no cambia.</li>
 * </ul>
 * Escuela sintética ({@link EscuelaConSedesDePrueba}); la escuela sale del token. Datos inventados.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class GrupoMostrarPlazasWebIntegrationTest extends MySqlIntegrationTest {

	@Autowired MockMvc mvc;
	@Autowired ObjectMapper json;
	@Autowired JdbcTemplate jdbc;
	@Autowired JwtService jwtService;
	@Autowired UsuarioRepository usuarios;
	@Autowired GrupoService grupoService;

	@MockitoBean EmailService email;

	EscuelaConSedesDePrueba e;
	String token;

	@BeforeEach
	void preparar() {
		e = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-plazas-web");
		token = e.token(jwtService, usuarios, e.gestor);
		// Aforo 1 en la sede A: el turno tA (un alumno que cuenta) está completo; tB (sede B, aforo 3) no.
		jdbc.update("UPDATE sede SET aforo_turno = 1 WHERE id = ?", e.sA);
		jdbc.update("UPDATE sede SET aforo_turno = 3 WHERE id = ?", e.sB);
	}

	@Test
	void losGruposExistentesYLosNuevosDelServicio_salenEncendidos() {
		assertTrue(columna(e.gA));
		assertTrue(columna(e.gB));
	}

	@Test
	void putDeEditarGrupo_sinElCampo_conservaElValor() throws Exception {
		apagarEnBase(e.gA);
		Map<String, Object> cuerpo = new LinkedHashMap<>();
		cuerpo.put("nombre", "IT plazas editado " + e.marca);
		cuerpo.put("rangoEdadMin", null);
		cuerpo.put("rangoEdadMax", null);
		cuerpo.put("sedeId", e.sA);

		JsonNode respuesta = leer(put("/api/grupos/" + e.gA).contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(cuerpo)), 200);

		assertFalse(columna(e.gA), "el PUT sin el campo no lo pisa");
		assertFalse(respuesta.get("mostrarPlazasWeb").asBoolean());
	}

	@Test
	void putDeRangoDeEdad_sinElCampo_conservaElValor() throws Exception {
		apagarEnBase(e.gB);
		Map<String, Object> cuerpo = new LinkedHashMap<>();
		cuerpo.put("id", e.gB);
		cuerpo.put("nombre", nombre(e.gB));
		cuerpo.put("deporte", "TAEKWONDO");
		cuerpo.put("rangoEdadMin", 6);
		cuerpo.put("rangoEdadMax", 12);

		leer(put("/api/grupos/" + e.gB).contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(cuerpo)), 200);

		assertFalse(columna(e.gB));
		assertEquals(6, jdbc.queryForObject("SELECT rango_edad_min FROM grupo WHERE id = ?", Integer.class, e.gB));
	}

	@Test
	void putConElCampo_loApagaYLoEnciende() throws Exception {
		Map<String, Object> cuerpo = new LinkedHashMap<>();
		cuerpo.put("nombre", nombre(e.gA));
		cuerpo.put("mostrarPlazasWeb", false);

		JsonNode apagado = leer(put("/api/grupos/" + e.gA).contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(cuerpo)), 200);
		assertFalse(columna(e.gA));
		assertFalse(apagado.get("mostrarPlazasWeb").asBoolean());

		cuerpo.put("mostrarPlazasWeb", true);
		leer(put("/api/grupos/" + e.gA).contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(cuerpo)), 200);
		assertTrue(columna(e.gA));
	}

	@Test
	void alta_sinElCampoEncendida_conFalseApagada() throws Exception {
		Map<String, Object> cuerpo = new LinkedHashMap<>();
		cuerpo.put("nombre", "IT plazas alta " + e.marca);
		cuerpo.put("deporte", "TAEKWONDO");
		cuerpo.put("sedeId", e.sA);
		JsonNode creado = leer(post("/api/grupos").contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(cuerpo)), 201);
		assertTrue(creado.get("mostrarPlazasWeb").asBoolean());
		assertTrue(columna(creado.get("id").asLong()));

		cuerpo.put("nombre", "IT plazas alta apagada " + e.marca);
		cuerpo.put("mostrarPlazasWeb", false);
		JsonNode apagado = leer(post("/api/grupos").contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(cuerpo)), 201);
		assertFalse(apagado.get("mostrarPlazasWeb").asBoolean());
		assertFalse(columna(apagado.get("id").asLong()));
	}

	@Test
	void lecturasDelPanel_devuelvenElCampo() throws Exception {
		apagarEnBase(e.gA);
		assertFalse(leer(get("/api/grupos/" + e.gA), 200).get("mostrarPlazasWeb").asBoolean());
		assertTrue(leer(get("/api/grupos/" + e.gB), 200).get("mostrarPlazasWeb").asBoolean());

		JsonNode resumen = leer(get("/api/grupos/resumen"), 200);
		assertFalse(porId(resumen, e.gA).get("mostrarPlazasWeb").asBoolean());
		assertTrue(porId(resumen, e.gB).get("mostrarPlazasWeb").asBoolean());
	}

	@Test
	void horariosPublicos_apagada_sinOcupacionNiAforo_peroConCompleto() throws Exception {
		JsonNode antes = porId(leer(get("/api/turnos/dto"), 200), e.tA);
		assertTrue(antes.get("mostrarPlazas").asBoolean());
		assertEquals(1, antes.get("aforoEfectivo").asInt());
		assertEquals(1, antes.get("ocupacionEfectiva").asInt());
		assertTrue(antes.get("completo").asBoolean());

		apagarEnBase(e.gA);
		JsonNode dto = leer(get("/api/turnos/dto"), 200);
		JsonNode a = porId(dto, e.tA);
		assertFalse(a.get("mostrarPlazas").asBoolean());
		assertTrue(a.get("aforoEfectivo").isNull(), "el aforo no sale por la API");
		assertTrue(a.get("ocupacionEfectiva").isNull(), "la ocupación no sale por la API");
		assertTrue(a.get("completo").asBoolean(), "«Completo» se sigue viendo");

		JsonNode b = porId(dto, e.tB);
		assertTrue(b.get("mostrarPlazas").asBoolean(), "los demás grupos no cambian");
		assertEquals(3, b.get("aforoEfectivo").asInt());
		assertFalse(b.get("completo").asBoolean());

		assertTrue(porId(dto, e.tSin).get("mostrarPlazas").asBoolean(), "un turno sin grupo, como siempre");

		// La preinscripción sigue con el aforo de siempre: tA, completo; tB, con plaza.
		JsonNode publicos = leer(get("/api/preinscripciones/public/turnos/TAEKWONDO"), 200);
		assertTrue(porId(publicos, e.tA).get("completo").asBoolean());
		assertFalse(porId(publicos, e.tB).get("completo").asBoolean());
	}

	// ------------------------------------------------------------------ utilidades

	private void apagarEnBase(long grupo) {
		jdbc.update("UPDATE grupo SET mostrar_plazas_web = FALSE WHERE id = ?", grupo);
	}

	private boolean columna(long grupo) {
		return jdbc.queryForObject("SELECT mostrar_plazas_web FROM grupo WHERE id = ?", Boolean.class, grupo);
	}

	private String nombre(long grupo) {
		return jdbc.queryForObject("SELECT nombre FROM grupo WHERE id = ?", String.class, grupo);
	}

	private static JsonNode porId(JsonNode lista, long id) {
		for (JsonNode nodo : lista) {
			if (nodo.get("id").asLong() == id) {
				return nodo;
			}
		}
		throw new AssertionError("Falta el id " + id + " en " + lista);
	}

	private JsonNode leer(MockHttpServletRequestBuilder peticion, int esperado) throws Exception {
		peticion.cookie(new Cookie("jwt", token));
		MvcResult r = mvc.perform(peticion).andReturn();
		String contenido = r.getResponse().getContentAsString(StandardCharsets.UTF_8);
		assertEquals(esperado, r.getResponse().getStatus(), contenido);
		return json.readTree(contenido);
	}
}
