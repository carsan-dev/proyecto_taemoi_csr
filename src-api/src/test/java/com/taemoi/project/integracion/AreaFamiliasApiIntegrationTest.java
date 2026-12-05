package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import java.time.LocalDate;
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
 * <li><b>H5</b>: {@code GET /api/alumnos/{id}/deportes} leído como familia trae {@code cumpleTiempo} y
 * {@code mesesParaCumplirTiempo} de cada inscripción activa donde se puede medir (misma regla que el filtro «cumple
 * tiempo» y los PDF); el panel, sin cambios.</li>
 * <li><b>H2</b>: {@code GET /api/auth/user} trae {@code nombreCorto} de la cuenta de la sesión
 * ({@code nombre_preferido} y, si no, {@code nombre}).</li>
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

	String tFamilia, tFamiliaEnOtra, tOtraFamilia, tFamiliaLegado, tGestor, tRespA;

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
		tRespA = e.token(jwtService, usuarios, e.respA);

		// H5: grados con meses (AMARILLO: menor 4, adulto 6; ROJO, sin meses) en taekwondo y kickboxing. Las fichas
		// nacen en 2010 y la edad adulta es 14: adultas por año natural (6 meses).
		jdbc.update("INSERT INTO sistema_grados (organizacion_id, nombre, plantilla_origen) VALUES (?, 'Sistema IT area', NULL)",
				e.org);
		long sistema = jdbc.queryForObject("SELECT MAX(id) FROM sistema_grados WHERE organizacion_id = ?", Long.class,
				e.org);
		jdbc.update("""
				INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden, color_1, color_2, aplica_a,
				  meses_minimos_menor, meses_minimos_adulto)
				VALUES (?, ?, 'AMARILLO', 'Amarillo IT', 1, '#FFFF00', NULL, 'TODOS', 4, 6),
				       (?, ?, 'ROJO', 'Rojo IT', 2, '#FF0000', NULL, 'TODOS', NULL, NULL)""",
				e.org, sistema, e.org, sistema);
		jdbc.update("UPDATE disciplina SET sistema_grados_id = ? WHERE id = ?", sistema, e.disciplina);
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden)
				VALUES (?, 'KICKBOXING', 'Kickboxing IT', ?, 14, 2)""", e.org, sistema);
		long kickboxing = jdbc.queryForObject(
				"SELECT id FROM disciplina WHERE organizacion_id = ? AND codigo = 'KICKBOXING'", Long.class, e.org);
		long amarillo = jdbc.queryForObject("SELECT id FROM grado WHERE sistema_grados_id = ? AND codigo = 'AMARILLO'",
				Long.class, sistema);
		long rojo = jdbc.queryForObject("SELECT id FROM grado WHERE sistema_grados_id = ? AND codigo = 'ROJO'",
				Long.class, sistema);
		LocalDate hoy = LocalDate.now();
		// Con márgenes de días para que un desfase de zona no cambie los meses esperados.
		inscribir(hijo, e.disciplina, amarillo, hoy.minusMonths(2).minusDays(10), true); // faltan 4
		inscribir(hijo, kickboxing, amarillo, hoy.minusYears(3), false); // de baja: sin tiempo
		inscribir(fichaPropia, e.disciplina, amarillo, hoy.minusMonths(7), true); // cumplido
		inscribir(fichaAlta, e.disciplina, rojo, hoy.minusYears(3), true); // grado sin meses
		inscribir(fichaOtraFamilia, e.disciplina, null, null, true); // sin grado
		inscribir(e.propioA, e.disciplina, amarillo, hoy.minusMonths(2).minusDays(10), true); // faltan 4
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

	// ------------------------------------------------------------------ H5: tiempo en el grado

	@Test
	void deportesComoFamilia_traenElTiempoEnElGrado() throws Exception {
		JsonNode taekwondo = deporte(leer(get("/api/alumnos/" + hijo + "/deportes"), tFamilia, 200), "TAEKWONDO");
		assertFalse(taekwondo.get("cumpleTiempo").asBoolean(), taekwondo.toString());
		assertEquals(4, taekwondo.get("mesesParaCumplirTiempo").asInt(), taekwondo.toString());

		JsonNode cumplido = deporte(leer(get("/api/alumnos/" + fichaPropia + "/deportes"), tFamilia, 200), "TAEKWONDO");
		assertTrue(cumplido.get("cumpleTiempo").asBoolean(), cumplido.toString());
		assertEquals(0, cumplido.get("mesesParaCumplirTiempo").asInt());

		// Cuenta familia + responsable de sede con su alumno propio fuera de sus sedes: lo lee como familia.
		JsonNode propioResp = deporte(leer(get("/api/alumnos/" + e.propioA + "/deportes"), tRespA, 200), "TAEKWONDO");
		assertFalse(propioResp.get("cumpleTiempo").asBoolean());
		assertEquals(4, propioResp.get("mesesParaCumplirTiempo").asInt());
	}

	@Test
	void deportesComoFamilia_sinPoderMedir_noSaleElTiempo() throws Exception {
		JsonNode deBaja = deporte(leer(get("/api/alumnos/" + hijo + "/deportes"), tFamilia, 200), "KICKBOXING");
		JsonNode sinMeses = deporte(leer(get("/api/alumnos/" + fichaAlta + "/deportes"), tFamilia, 200), "TAEKWONDO");
		JsonNode sinGrado = deporte(leer(get("/api/alumnos/" + fichaOtraFamilia + "/deportes"), tOtraFamilia, 200),
				"TAEKWONDO");
		for (JsonNode d : new JsonNode[] { deBaja, sinMeses, sinGrado }) {
			assertFalse(d.has("cumpleTiempo"), d.toString());
			assertFalse(d.has("mesesParaCumplirTiempo"), d.toString());
		}
	}

	@Test
	void deportes_elPanelSigueIgual_yNadaAjeno() throws Exception {
		JsonNode panel = leer(get("/api/alumnos/" + hijo + "/deportes"), tGestor, 200);
		for (JsonNode d : panel) {
			assertFalse(d.has("cumpleTiempo"), d.toString());
			assertFalse(d.has("mesesParaCumplirTiempo"), d.toString());
		}
		// Otra familia de la escuela: 403, como siempre. La misma cuenta con la sesión de otra escuela: tampoco.
		assertEquals(403, estado(get("/api/alumnos/" + hijo + "/deportes"), tOtraFamilia));
		assertEquals(403, estado(get("/api/alumnos/" + hijo + "/deportes"), tFamiliaEnOtra));
		assertEquals(403, estado(get("/api/alumnos/" + hijo + "/deportes"), tFamiliaLegado));
	}

	// ------------------------------------------------------------------ H2: nombre corto de la cuenta

	@Test
	void user_traeElNombreCortoDeLaPropiaCuenta() throws Exception {
		jdbc.update("UPDATE usuario SET nombre = 'Marta Luisa', nombre_preferido = 'Marta' WHERE id = ?", familia);
		jdbc.update("UPDATE usuario SET nombre = '  Rocío ', nombre_preferido = NULL WHERE id = ?", otraFamilia);

		JsonNode propia = leer(get("/api/auth/user"), tFamilia, 200);
		assertEquals(Set.of("id", "email", "alumnoDTO", "nombreCorto"), campos(propia));
		assertEquals("Marta", propia.get("nombreCorto").asText(), "el preferido primero");
		assertEquals(familia, propia.get("id").asLong());

		JsonNode otraCuenta = leer(get("/api/auth/user"), tOtraFamilia, 200);
		assertEquals("Rocío", otraCuenta.get("nombreCorto").asText(), "sin preferido, el nombre");
		assertEquals(otraFamilia, otraCuenta.get("id").asLong());

		// La misma cuenta con la sesión de otra escuela: el suyo (la cuenta es una).
		assertEquals("Marta", leer(get("/api/auth/user"), tFamiliaEnOtra, 200).get("nombreCorto").asText());
	}

	// ------------------------------------------------------------------ utilidades

	private void inscribir(long alumno, long disciplina, Long grado, LocalDate fechaGrado, boolean activo) {
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, alumno_id, competidor, principal, tiene_licencia,
				  organizacion_id, fecha_alta, fecha_alta_inicial, disciplina_id, grado_id, fecha_grado)
				VALUES (?, FALSE, ?, 0, 0, 0, ?, '2023-09-01', '2023-09-01', ?, ?, ?)""", activo, alumno, e.org,
				disciplina, grado, fechaGrado == null ? null : java.sql.Date.valueOf(fechaGrado));
	}

	private static JsonNode deporte(JsonNode deportes, String codigo) {
		for (JsonNode d : deportes) {
			if (codigo.equals(d.get("deporte").asText())) {
				return d;
			}
		}
		throw new AssertionError("Sin " + codigo + " en " + deportes);
	}

	private int estado(MockHttpServletRequestBuilder peticion, String token) throws Exception {
		return peticion(peticion, token).getResponse().getStatus();
	}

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
