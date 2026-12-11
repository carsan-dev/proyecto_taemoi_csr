package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.entities.AuthProvider;
import com.taemoi.project.entities.Usuario;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.JwtService;

import jakarta.servlet.http.Cookie;

/**
 * Decisión P-6 contra MySQL: el tipo de grupo sale de las disciplinas activas de cada escuela ({@code GET
 * /api/grupos/tipos}), el conteo y la lista por tipo sirven para cualquiera de ellas, el alta de turno con grupo valida
 * el tipo y el resumen de grupos trae el nombre de la sede.
 *
 * <p>En Moi's Kim Do (organización 1) las cifras de Taekwondo, Taekwondo Competición y Kickboxing son las de la fórmula
 * de siempre (inscripción activa en la disciplina; con «Competición», solo competidores; {@code active}, además alumno
 * activo), antes y después de sembrar alumnos propios de esta clase, que se borran al terminar.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class TiposGrupoIntegrationTest extends MySqlIntegrationTest {

	@Autowired MockMvc mvc;
	@Autowired ObjectMapper json;
	@Autowired JdbcTemplate jdbc;
	@Autowired JwtService jwtService;
	@Autowired UsuarioRepository usuarios;
	@Autowired GrupoService grupoService;

	@MockitoBean JavaMailSender mailSender;

	EscuelaConSedesDePrueba e;
	String tGestor;
	String tMoiskimdo;
	final List<Long> alumnosOrg1 = new ArrayList<>();

	@BeforeAll
	void preparar() {
		e = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-tipos-grupo");
		tGestor = e.token(jwtService, usuarios, e.gestor);
		jdbc.update("UPDATE disciplina SET permite_competicion = TRUE WHERE id = ?", e.disciplina);
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden, deporte_id)
				VALUES (?, 'PILATES', 'Pilates IT', NULL, 14, 2, (SELECT id FROM deporte WHERE codigo = 'PILATES'))""", e.org);
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden, activa,
				  permite_competicion, deporte_id)
				VALUES (?, 'KICKBOXING', 'Kickboxing IT', NULL, 15, 3, FALSE, TRUE,
				  (SELECT id FROM deporte WHERE codigo = 'KICKBOXING'))""", e.org);
		jdbc.update("UPDATE alumno_deporte SET competidor = 1 WHERE alumno_id = ?", e.aB);
		tMoiskimdo = tokenMoiskimdo();
	}

	@AfterAll
	void retirar() {
		for (Long alumno : alumnosOrg1) {
			jdbc.update("DELETE FROM alumno_deporte WHERE alumno_id = ?", alumno);
			jdbc.update("DELETE FROM alumno WHERE id = ?", alumno);
		}
	}

	@Test
	void tipos_lasDisciplinasActivas_enSuOrden_conCompeticionDetras() throws Exception {
		JsonNode tipos = leer(get("/api/grupos/tipos"), tGestor);

		assertEquals("[{\"nombre\":\"Taekwondo IT\",\"disciplina\":\"TAEKWONDO\",\"competicion\":false},"
				+ "{\"nombre\":\"Taekwondo IT Competición\",\"disciplina\":\"TAEKWONDO\",\"competicion\":true},"
				+ "{\"nombre\":\"Pilates IT\",\"disciplina\":\"PILATES\",\"competicion\":false}]", tipos.toString());
	}

	@Test
	void conteoYLista_conLasDisciplinasDeLaEscuela() throws Exception {
		JsonNode conteo = leer(get("/api/grupos/conteo-alumnos"), tGestor);

		assertEquals(List.of("Taekwondo IT", "Taekwondo IT Competición", "Pilates IT"), claves(conteo));
		assertEquals(3, conteo.get("Taekwondo IT").get("active").asInt());
		assertEquals(1, conteo.get("Taekwondo IT Competición").get("active").asInt());
		assertEquals(0, conteo.get("Pilates IT").get("total").asInt());
		JsonNode competidores = leer(get("/api/grupos/tipo/{tipo}/alumnos", "Taekwondo IT Competición"), tGestor);
		assertEquals(1, competidores.size());
		assertEquals(e.aB, competidores.get(0).get("id").asLong());
		assertEquals(3, leer(get("/api/grupos/tipo/{tipo}/alumnos", "taekwondo it"), tGestor).size());
		assertEquals(0, leer(get("/api/grupos/tipo/{tipo}/alumnos", "Pilates IT"), tGestor).size());
		assertEquals(404, estado(get("/api/grupos/tipo/{tipo}/alumnos", "Kickboxing IT"), tGestor), "inactiva");
	}

	@Test
	void resumen_traeElNombreDeLaSedeDeCadaGrupo() throws Exception {
		Map<Long, String> sedes = new LinkedHashMap<>();
		leer(get("/api/grupos/resumen"), tGestor).forEach(g -> sedes.put(g.get("id").asLong(), g.get("sedeNombre").asText()));

		assertEquals("IT E6 A " + e.marca, sedes.get(e.gA));
		assertEquals("IT E6 B " + e.marca, sedes.get(e.gB));
		assertEquals("IT E6 C " + e.marca, sedes.get(e.gC), "también la de una sede inactiva");
	}

	@Test
	void altaDeTurnoConGrupo_validaElTipo_ySinTipoUsaLaDisciplina() throws Exception {
		MvcResult ajeno = peticion(post("/api/turnos/crear-asignando-grupo").contentType(MediaType.APPLICATION_JSON)
				.content(turno("Kickboxing IT")), tGestor);
		assertEquals(400, ajeno.getResponse().getStatus());
		assertTrue(ajeno.getResponse().getContentAsString(StandardCharsets.UTF_8)
				.contains("El tipo de grupo «Kickboxing IT» no es de esta escuela"));

		assertEquals(201, estado(post("/api/turnos/crear-asignando-grupo").contentType(MediaType.APPLICATION_JSON)
				.content(turno(null)), tGestor));
		assertEquals(201, estado(post("/api/turnos/crear-asignando-grupo").contentType(MediaType.APPLICATION_JSON)
				.content(turno("taekwondo it competición")), tGestor));

		assertEquals(List.of("Taekwondo IT", "Taekwondo IT Competición"), jdbc.queryForList(
				"SELECT tipo FROM turno WHERE grupo_id = ? AND dia_semana = 'Sábado' ORDER BY id", String.class, e.gA2));
	}

	/** Moi's Kim Do: las cifras de Taekwondo, Taekwondo Competición y Kickboxing no cambian. */
	@Test
	void moiskimdo_lasCifrasDeSiempre() throws Exception {
		JsonNode antes = leer(get("/api/grupos/conteo-alumnos"), tMoiskimdo);
		assertEquals(formula("TAEKWONDO", false, false), antes.get("Taekwondo").get("total").asLong());
		assertEquals(formula("TAEKWONDO", true, true), antes.get("Taekwondo Competición").get("active").asLong());
		assertEquals(formula("KICKBOXING", false, true), antes.get("Kickboxing").get("active").asLong());
		long tkd = disciplinaOrg1("TAEKWONDO");
		long kb = disciplinaOrg1("KICKBOXING");
		inscribir(alumnoOrg1(true), tkd, false);
		inscribir(alumnoOrg1(true), tkd, true);
		inscribir(alumnoOrg1(false), tkd, true);
		inscribir(alumnoOrg1(true), kb, false);

		JsonNode despues = leer(get("/api/grupos/conteo-alumnos"), tMoiskimdo);

		List<String> tipos = new ArrayList<>();
		leer(get("/api/grupos/tipos"), tMoiskimdo).forEach(t -> tipos.add(t.get("nombre").asText()));
		assertEquals(tipos, claves(despues), "el conteo lleva las mismas opciones, en el mismo orden");
		assertTrue(tipos.containsAll(List.of("Taekwondo", "Taekwondo Competición", "Kickboxing")), tipos.toString());
		assertEquals(List.of(3, 2, 2, 1, 1, 1), List.of(
				delta(antes, despues, "Taekwondo", "total"), delta(antes, despues, "Taekwondo", "active"),
				delta(antes, despues, "Taekwondo Competición", "total"),
				delta(antes, despues, "Taekwondo Competición", "active"),
				delta(antes, despues, "Kickboxing", "total"), delta(antes, despues, "Kickboxing", "active")));
		assertEquals(formula("TAEKWONDO", false, false), despues.get("Taekwondo").get("total").asLong());
		assertEquals(formula("TAEKWONDO", false, true), despues.get("Taekwondo").get("active").asLong());
		assertEquals(formula("TAEKWONDO", true, false), despues.get("Taekwondo Competición").get("total").asLong());
		assertEquals(formula("TAEKWONDO", true, true), despues.get("Taekwondo Competición").get("active").asLong());
		assertEquals(formula("KICKBOXING", false, false), despues.get("Kickboxing").get("total").asLong());
		assertEquals(formula("KICKBOXING", false, true), despues.get("Kickboxing").get("active").asLong());
		assertEquals(formula("TAEKWONDO", true, false),
				(long) leer(get("/api/grupos/tipo/{tipo}/alumnos", "Taekwondo Competición"), tMoiskimdo).size());
	}

	// ------------------------------------------------------------------ datos y peticiones

	/** La fórmula de siempre (AlumnoDeporteRepository): inscripciones activas; competidores; alumno activo. */
	private long formula(String codigo, boolean competidores, boolean alumnoActivo) {
		return jdbc.queryForObject("""
				SELECT COUNT(*) FROM alumno_deporte ad
				JOIN disciplina d ON d.id = ad.disciplina_id
				JOIN alumno a ON a.id = ad.alumno_id
				WHERE ad.organizacion_id = 1 AND d.organizacion_id = 1 AND d.codigo = ? AND ad.activo = TRUE
				  AND (? = FALSE OR ad.competidor = TRUE) AND (? = FALSE OR a.activo = TRUE)""", Long.class, codigo,
				competidores, alumnoActivo);
	}

	private static int delta(JsonNode antes, JsonNode despues, String tipo, String campo) {
		return despues.get(tipo).get(campo).asInt() - antes.get(tipo).get(campo).asInt();
	}

	private static List<String> claves(JsonNode objeto) {
		List<String> claves = new ArrayList<>();
		objeto.fieldNames().forEachRemaining(claves::add);
		return claves;
	}

	private long disciplinaOrg1(String codigo) {
		return jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = 1 AND codigo = ?", Long.class,
				codigo);
	}

	private long alumnoOrg1(boolean activo) {
		long expediente = jdbc.queryForObject("SELECT COALESCE(MAX(numero_expediente), 70000) + 1 FROM alumno",
				Long.class);
		jdbc.update("""
				INSERT INTO alumno (activo, apellidos, autorizacion_web, direccion, fecha_nacimiento, nombre,
				  numero_expediente, telefono, tiene_derecho_examen, organizacion_id)
				VALUES (?, 'PRUEBA', 1, 'Calle 1', '2010-01-01', 'TIPOS IT', ?, '600000000', 0, 1)""", activo,
				expediente);
		long id = jdbc.queryForObject("SELECT id FROM alumno WHERE numero_expediente = ? AND organizacion_id = 1",
				Long.class, expediente);
		alumnosOrg1.add(id);
		return id;
	}

	private void inscribir(long alumno, long disciplina, boolean competidor) {
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, alumno_id, competidor, principal, tiene_licencia,
				  organizacion_id, fecha_alta, fecha_alta_inicial, disciplina_id)
				VALUES (TRUE, 0, ?, ?, 1, 0, 1, '2023-09-01', '2023-09-01', ?)""", alumno, competidor, disciplina);
	}

	private String tokenMoiskimdo() {
		Usuario usuario = TenantContext.calcularCon(1L, () -> {
			Usuario u = new Usuario();
			u.setNombre("Gestor");
			u.setApellidos("Tipos IT");
			u.setEmail("it-tipos-grupo-" + e.marca + "@example.test");
			u.setContrasena("fake-Password-123");
			u.setAuthProvider(AuthProvider.LOCAL);
			return usuarios.save(u);
		});
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, 1, 'PROPIETARIO')",
				usuario.getId());
		return jwtService.generateToken(usuario, 600_000, 1L);
	}

	private String turno(String tipo) {
		return "{\"diaSemana\":\"Sábado\",\"horaInicio\":\"10:00\",\"horaFin\":\"11:00\""
				+ (tipo == null ? "" : ",\"tipoGrupo\":\"" + tipo + "\"") + ",\"grupoId\":" + e.gA2 + "}";
	}

	private JsonNode leer(MockHttpServletRequestBuilder peticion, String token) throws Exception {
		MvcResult r = peticion(peticion, token);
		assertEquals(200, r.getResponse().getStatus(), r.getResponse().getContentAsString());
		return json.readTree(r.getResponse().getContentAsString(StandardCharsets.UTF_8));
	}

	private int estado(MockHttpServletRequestBuilder peticion, String token) throws Exception {
		return peticion(peticion, token).getResponse().getStatus();
	}

	private MvcResult peticion(MockHttpServletRequestBuilder peticion, String token) throws Exception {
		return mvc.perform(peticion.cookie(new Cookie("jwt", token))).andReturn();
	}
}
