package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.JwtService;

import jakarta.servlet.http.Cookie;

/**
 * API del área de familias de la web de Moiskimdo (fase 3, pieza A1) contra MySQL: lo que la cuenta familia recibe de
 * más para pintar el área y que nunca vea nada ajeno (otra familia de la escuela u otra escuela).
 *
 * <ul>
 * <li><b>H3 + H1</b>: {@code GET /api/auth/user/alumnos} trae {@code genero} y {@code relacion} (PROPIO/TUTOR, de la
 * fila de {@code usuario_alumno} de la cuenta en la escuela activa) de cada ficha que la cuenta ya ve; sin dato, la
 * clave no sale.</li>
 * </ul>
 *
 * Escuelas sintéticas ({@link EscuelaConSedesDePrueba}): {@code e}, {@code otra} y {@code legado} (con
 * {@code comportamiento_legado_taemoi}, donde la familia también ve por el email de la ficha). Datos inventados.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AreaFamiliasApiIntegrationTest extends MySqlIntegrationTest {

	@Autowired MockMvc mvc;
	@Autowired ObjectMapper json;
	@Autowired JdbcTemplate jdbc;
	@Autowired JwtService jwtService;
	@Autowired UsuarioRepository usuarios;
	@Autowired GrupoService grupoService;

	@MockitoBean JavaMailSender mailSender;

	EscuelaConSedesDePrueba e;
	EscuelaConSedesDePrueba otra;
	EscuelaConSedesDePrueba legado;

	/** Cuenta familia de {@code e}: su ficha de alta (TUTOR, sin género), una PROPIO y un hijo TUTOR. */
	long familia, fichaAlta, fichaPropia, hijo;
	/** Otra cuenta familia de {@code e}, con su ficha de alta. */
	long otraFamilia, fichaOtraFamilia;
	/** Ficha de {@code otra} que la cuenta {@code familia} ve allí como TUTOR (cuenta en dos escuelas). */
	long fichaEnOtra;
	/** Cuenta familia de {@code legado} y una ficha que ve solo por el email (sin fila en usuario_alumno). */
	long familiaLegado, fichaPorEmail;

	String tFamilia, tFamiliaEnOtra, tOtraFamilia, tFamiliaLegado, tGestor;

	@BeforeAll
	void preparar() {
		e = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-area-fam");
		otra = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-area-fam-otra");
		legado = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-area-fam-leg");
		jdbc.update("UPDATE organizacion SET comportamiento_legado_taemoi = TRUE WHERE id = ?", legado.org);

		familia = e.cuentaFamilia(usuarios, "familia");
		fichaAlta = ultimaFicha(familia);
		fichaPropia = e.alumno("AREAPROPIA" + e.marca, e.sA, true);
		jdbc.update("UPDATE alumno SET genero = 'FEMENINO' WHERE id = ?", fichaPropia);
		vincular(e, familia, fichaPropia, "PROPIO");
		hijo = e.alumno("AREAHIJO" + e.marca, e.sA, true);
		jdbc.update("UPDATE alumno SET genero = 'MASCULINO' WHERE id = ?", hijo);
		vincular(e, familia, hijo, "TUTOR");

		otraFamilia = e.cuentaFamilia(usuarios, "otrafamilia");
		fichaOtraFamilia = ultimaFicha(otraFamilia);

		// La misma cuenta, familia también en otra escuela.
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, 'FAMILIA')", familia,
				otra.org);
		fichaEnOtra = otra.alumno("AREAENOTRA" + otra.marca, otra.sA, true);
		vincular(otra, familia, fichaEnOtra, "TUTOR");

		familiaLegado = legado.cuentaFamilia(usuarios, "familialeg");
		fichaPorEmail = legado.alumno("AREAEMAIL" + legado.marca, legado.sA, true);
		jdbc.update("UPDATE alumno SET email = (SELECT email FROM usuario WHERE id = ?) WHERE id = ?", familiaLegado,
				fichaPorEmail);

		tFamilia = e.token(jwtService, usuarios, familia);
		tFamiliaEnOtra = otra.token(jwtService, usuarios, familia);
		tOtraFamilia = e.token(jwtService, usuarios, otraFamilia);
		tFamiliaLegado = legado.token(jwtService, usuarios, familiaLegado);
		tGestor = e.token(jwtService, usuarios, e.gestor);
	}

	@AfterEach
	void sinFugas() {
		assertNull(TenantContext.get(), "El test dejó una organización fijada en el hilo");
	}

	// ------------------------------------------------------------------ H3 + H1: género y relación

	@Test
	void listaDeLaCuenta_traeGeneroYRelacion_deCadaFichaQueVe() throws Exception {
		Map<Long, JsonNode> lista = porId(leer(get("/api/auth/user/alumnos"), tFamilia, 200));
		assertEquals(Set.of(fichaAlta, fichaPropia, hijo), lista.keySet());

		JsonNode propia = lista.get(fichaPropia);
		assertEquals(Set.of("id", "nombre", "apellidos", "genero", "relacion"), campos(propia));
		assertEquals("FEMENINO", propia.get("genero").asText());
		assertEquals("PROPIO", propia.get("relacion").asText());

		assertEquals("MASCULINO", lista.get(hijo).get("genero").asText());
		assertEquals("TUTOR", lista.get(hijo).get("relacion").asText());

		// Sin género en la ficha: la clave no sale.
		assertEquals(Set.of("id", "nombre", "apellidos", "relacion"), campos(lista.get(fichaAlta)));
		assertEquals("TUTOR", lista.get(fichaAlta).get("relacion").asText());
	}

	@Test
	void listaDeLaCuenta_nadaAjeno_niDeOtraFamiliaNiDeOtraEscuela() throws Exception {
		Map<Long, JsonNode> deOtraFamilia = porId(leer(get("/api/auth/user/alumnos"), tOtraFamilia, 200));
		assertEquals(Set.of(fichaOtraFamilia), deOtraFamilia.keySet());
		assertEquals("TUTOR", deOtraFamilia.get(fichaOtraFamilia).get("relacion").asText());

		// La misma cuenta en la otra escuela: solo la ficha de allí, con la relación de allí.
		Map<Long, JsonNode> enOtra = porId(leer(get("/api/auth/user/alumnos"), tFamiliaEnOtra, 200));
		assertEquals(Set.of(fichaEnOtra), enOtra.keySet());
		assertEquals("TUTOR", enOtra.get(fichaEnOtra).get("relacion").asText());
	}

	@Test
	void listaDeLaCuenta_fichaVistaSoloPorEmail_sinRelacion() throws Exception {
		Map<Long, JsonNode> lista = porId(leer(get("/api/auth/user/alumnos"), tFamiliaLegado, 200));
		assertTrue(lista.containsKey(fichaPorEmail), lista.toString());
		assertFalse(lista.get(fichaPorEmail).has("relacion"), "sin fila en usuario_alumno no hay relación que dar");
		assertFalse(lista.get(fichaPorEmail).has("genero"));
	}

	@Test
	void fichaDeLaSesion_enUser_sigueIgual() throws Exception {
		JsonNode alumno = leer(get("/api/auth/user"), tFamilia, 200).get("alumnoDTO");
		assertEquals(fichaPropia, alumno.get("id").asLong(), "la PROPIO, como siempre (decisión 431)");
		assertEquals(Set.of("id", "nombre", "apellidos"), campos(alumno));
	}

	// ------------------------------------------------------------------ utilidades

	private void vincular(EscuelaConSedesDePrueba x, long cuenta, long alumno, String relacion) {
		jdbc.update("""
				INSERT INTO usuario_alumno (usuario_id, alumno_id, organizacion_id, relacion, origen)
				VALUES (?, ?, ?, ?, 'MANUAL')""", cuenta, alumno, x.org, relacion);
	}

	private long ultimaFicha(long cuenta) {
		return jdbc.queryForObject("SELECT MAX(alumno_id) FROM usuario_alumno WHERE usuario_id = ?", Long.class, cuenta);
	}

	private static Map<Long, JsonNode> porId(JsonNode lista) {
		Map<Long, JsonNode> porId = new HashMap<>();
		lista.forEach(n -> porId.put(n.get("id").asLong(), n));
		return porId;
	}

	private static Set<String> campos(JsonNode nodo) {
		Set<String> campos = new TreeSet<>();
		Iterator<String> it = nodo.fieldNames();
		it.forEachRemaining(campos::add);
		return campos;
	}

	private JsonNode leer(MockHttpServletRequestBuilder peticion, String token, int esperado) throws Exception {
		MvcResult r = peticion(peticion, token);
		assertEquals(esperado, r.getResponse().getStatus(), r.getResponse().getContentAsString());
		return json.readTree(r.getResponse().getContentAsString());
	}

	private MvcResult peticion(MockHttpServletRequestBuilder peticion, String token) throws Exception {
		return mvc.perform(peticion.cookie(new Cookie("jwt", token))).andReturn();
	}
}
