package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.sql.Date;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.stream.Collectors;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.AuthProvider;
import com.taemoi.project.entities.Membresia;
import com.taemoi.project.entities.RolMembresia;
import com.taemoi.project.entities.Usuario;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.MembresiaRepository;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.ContadorService;
import com.taemoi.project.services.FiltroCumpleTiempo;

/**
 * Filtro «Cumple tiempo» del listado de alumnos ({@code GET /api/alumnos?cumpleTiempo=true}): alumnos con alguna
 * inscripción activa que ya lleva en su grado los meses mínimos, sean aptos o no. Misma regla que
 * {@code AlumnoDeporteServiceImpl#esAptoParaExamen}, en SQL para que pagine en la base.
 *
 * <p>La regla se prueba con un «hoy» fijo sobre dos escuelas sintéticas (A y B) con el sistema de grados de la
 * organización 1 en lo que importa (NARANJA 4/6, NARANJA_VERDE 4/—, ROJO 12/12, un grado sin meses) y TAEKWONDO y
 * KICKBOXING con grados (edad adulta 14) y PILATES sin grados. El endpoint, con el día real sobre la organización 1.
 * Datos inventados.
 *
 * <p>Contador de sentencias con las mismas propiedades que {@link FiltroDeporteAlumnosEquivalenciaIntegrationTest}:
 * comparten contexto.
 */
@SpringBootTest(properties = {
		"spring.jpa.properties.hibernate.session_factory.statement_inspector=com.taemoi.project.integracion.ContadorSentencias" })
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class FiltroCumpleTiempoIntegrationTest extends MySqlIntegrationTest {

	private static final long ORG1 = 1L;
	private static final String CLAVE = "Clave-Segura-123";
	/** «Hoy» de la regla: a mitad de mes, para que los plazos no recorten a fin de mes salvo donde se busca. */
	private static final LocalDate HOY = LocalDate.of(2027, 3, 15);
	/** 2019 + 14 > 2027: menor. */
	private static final LocalDate NACIDO_MENOR = LocalDate.of(2019, 6, 1);
	private static final LocalDate NACIDO_ADULTO = LocalDate.of(1990, 6, 1);

	@Autowired MockMvc mvc;
	@Autowired ObjectMapper json;
	@Autowired JdbcTemplate jdbc;
	@Autowired PasswordEncoder encoder;
	@Autowired UsuarioRepository usuarios;
	@Autowired MembresiaRepository membresias;
	@Autowired AlumnoRepository alumnos;
	@Autowired ContadorService contadores;

	@MockitoBean JavaMailSender mailSender;

	Escuela a;
	Escuela b;

	// Endpoint, organización 1.
	final String sufijo = UUID.randomUUID().toString().substring(0, 8);
	final List<Long> cuentas = new ArrayList<>();
	final List<Long> fichas = new ArrayList<>();
	long cumpleNoApto;
	long noCumpleApto;
	long cumpleApto;
	long noCumpleNoApto;
	long inactivoCumple;
	long cumpleSoloEnKickboxing;
	String tokenAdministrador;

	@BeforeAll
	void preparar() throws Exception {
		a = escuela("it-cumple-a");
		b = escuela("it-cumple-b");
		prepararOrganizacion1();
	}

	@AfterAll
	void retirar() {
		for (Long cuenta : cuentas) {
			jdbc.update("UPDATE membresia SET activa = FALSE WHERE usuario_id = ?", cuenta);
		}
		for (Long ficha : fichas) {
			jdbc.update("UPDATE alumno SET activo = FALSE WHERE id = ?", ficha);
		}
	}

	@AfterEach
	void sinFugaDeOrganizacion() {
		assertNull(TenantContext.get(), "El test dejó una organización fijada en el hilo");
	}

	// ------------------------------------------------------------------ regla de meses (hoy fijo)

	@Test
	void menorEnNaranjaVerde_conCuatroMesesJustosEntra_conUnDiaMenosOTresMesesNo() {
		long justo = alumno(a, NACIDO_MENOR, a.taekwondo, a.naranjaVerde, HOY.minusMonths(4));
		long faltaUnDia = alumno(a, NACIDO_MENOR, a.taekwondo, a.naranjaVerde, HOY.minusMonths(4).plusDays(1));
		long tres = alumno(a, NACIDO_MENOR, a.taekwondo, a.naranjaVerde, HOY.minusMonths(3));
		Set<Long> salen = cumplen(a, HOY, null);
		assertTrue(salen.contains(justo));
		assertFalse(salen.contains(faltaUnDia));
		assertFalse(salen.contains(tres));
	}

	@Test
	void adultoEnNaranja_conCincoMesesNo_conSeisSi() {
		long cinco = alumno(a, NACIDO_ADULTO, a.taekwondo, a.naranja, HOY.minusMonths(5));
		long seis = alumno(a, NACIDO_ADULTO, a.taekwondo, a.naranja, HOY.minusMonths(6));
		Set<Long> salen = cumplen(a, HOY, null);
		assertFalse(salen.contains(cinco));
		assertTrue(salen.contains(seis));
	}

	@Test
	void menorEnNaranja_usaLosMesesDeMenores() {
		long cinco = alumno(a, NACIDO_MENOR, a.taekwondo, a.naranja, HOY.minusMonths(5));
		assertTrue(cumplen(a, HOY, null).contains(cinco), "NARANJA en menores pide 4 meses, no los 6 de adultos");
	}

	@Test
	void menorOAdultoPorAnioNatural() {
		// 2013 + 14 = 2027, no > 2027: adulto todo 2027 aunque cumpla los 14 en diciembre. NARANJA_VERDE de adulto no
		// tiene meses: nunca.
		long catorceEnDiciembre = alumno(a, LocalDate.of(2013, 12, 31), a.taekwondo, a.naranjaVerde,
				HOY.minusYears(1));
		// 2014 + 14 = 2028 > 2027: menor todo 2027.
		long trece = alumno(a, LocalDate.of(2014, 1, 1), a.taekwondo, a.naranjaVerde, HOY.minusYears(1));
		Set<Long> salen = cumplen(a, HOY, null);
		assertFalse(salen.contains(catorceEnDiciembre));
		assertTrue(salen.contains(trece));
	}

	@Test
	void rojoAdultoConOnceMeses_gradoSinMeses_oAdultoEnNaranjaVerde_noEntran() {
		long rojo = alumno(a, NACIDO_ADULTO, a.taekwondo, a.rojo, HOY.minusMonths(11));
		long rojoDoce = alumno(a, NACIDO_ADULTO, a.taekwondo, a.rojo, HOY.minusMonths(12));
		long sinMeses = alumno(a, NACIDO_MENOR, a.taekwondo, a.sinMeses, HOY.minusYears(5));
		long adultoNaranjaVerde = alumno(a, NACIDO_ADULTO, a.taekwondo, a.naranjaVerde, HOY.minusYears(5));
		Set<Long> salen = cumplen(a, HOY, null);
		assertFalse(salen.contains(rojo));
		assertTrue(salen.contains(rojoDoce));
		assertFalse(salen.contains(sinMeses));
		assertFalse(salen.contains(adultoNaranjaVerde), "NARANJA_VERDE no tiene meses de adulto: nunca");
	}

	@Test
	void inscripcionInactiva_sinFechaDeGrado_oDisciplinaSinGrados_noEntran() {
		long inactiva = alumno(a, NACIDO_MENOR, a.taekwondo, a.naranjaVerde, HOY.minusYears(1));
		jdbc.update("UPDATE alumno_deporte SET activo = FALSE WHERE alumno_id = ?", inactiva);
		long sinFecha = alumno(a, NACIDO_MENOR, a.taekwondo, a.naranjaVerde, null);
		// Dato incoherente a propósito: grado con meses en una disciplina sin sistema de grados.
		long sinGrados = alumno(a, NACIDO_MENOR, a.pilates, a.naranjaVerde, HOY.minusYears(1));
		long sinGrado = alumno(a, NACIDO_MENOR, a.taekwondo, null, HOY.minusYears(1));
		Set<Long> salen = cumplen(a, HOY, null);
		assertFalse(salen.contains(inactiva));
		assertFalse(salen.contains(sinFecha));
		assertFalse(salen.contains(sinGrados));
		assertFalse(salen.contains(sinGrado));
	}

	@Test
	void elApto_noCuenta_soloElTiempo() {
		long noAptoConTiempo = alumno(a, NACIDO_MENOR, a.taekwondo, a.naranjaVerde, HOY.minusMonths(6));
		long aptoSinTiempo = alumno(a, NACIDO_MENOR, a.taekwondo, a.naranjaVerde, HOY.minusMonths(1));
		jdbc.update("UPDATE alumno_deporte SET apto_para_examen = TRUE WHERE alumno_id = ?", aptoSinTiempo);
		Set<Long> salen = cumplen(a, HOY, null);
		assertTrue(salen.contains(noAptoConTiempo));
		assertFalse(salen.contains(aptoSinTiempo));
	}

	@Test
	void conDisciplina_soloCuentaLaInscripcionDeEsaDisciplina() {
		long tkdCumple = alumno(a, NACIDO_ADULTO, a.taekwondo, a.naranja, HOY.minusMonths(7));
		inscripcion(a, tkdCumple, a.kickboxing, a.naranja, HOY.minusMonths(1));
		long kbCumple = alumno(a, NACIDO_ADULTO, a.taekwondo, a.naranja, HOY.minusMonths(1));
		inscripcion(a, kbCumple, a.kickboxing, a.naranja, HOY.minusMonths(7));
		Set<Long> todas = cumplen(a, HOY, null);
		Set<Long> tkd = cumplen(a, HOY, "TAEKWONDO");
		Set<Long> kb = cumplen(a, HOY, "KICKBOXING");
		assertTrue(todas.contains(tkdCumple));
		assertTrue(todas.contains(kbCumple));
		assertTrue(tkd.contains(tkdCumple));
		assertFalse(tkd.contains(kbCumple));
		assertTrue(kb.contains(kbCumple));
		assertFalse(kb.contains(tkdCumple));
	}

	@Test
	void finDeMes_recortaComoPlusMonths() {
		// 31/08/2026 + 6 meses = 28/02/2027 (plusMonths recorta al último día; DATE_ADD de MySQL, igual).
		LocalDate fecha = LocalDate.of(2026, 8, 31);
		LocalDate plazo = fecha.plusMonths(6);
		assertEquals(LocalDate.of(2027, 2, 28), plazo);
		long ad = alumno(a, NACIDO_ADULTO, a.taekwondo, a.naranja, fecha);
		assertTrue(cumplen(a, plazo, null).contains(ad), "El día del plazo recortado ya cumple");
		assertFalse(cumplen(a, plazo.minusDays(1), null).contains(ad), "El día anterior, no");
		// Bisiesto: 31/08/2027 + 6 = 29/02/2028.
		LocalDate fechaBisiesto = LocalDate.of(2027, 8, 31);
		long bis = alumno(a, NACIDO_ADULTO, a.taekwondo, a.naranja, fechaBisiesto);
		assertEquals(LocalDate.of(2028, 2, 29), fechaBisiesto.plusMonths(6));
		assertTrue(cumplen(a, LocalDate.of(2028, 2, 29), null).contains(bis));
		assertFalse(cumplen(a, LocalDate.of(2028, 2, 28), null).contains(bis));
	}

	@Test
	void mismoResultadoQueLaReglaJava_enUnaRejillaDeFechas() {
		// Cada combinación de grado, edad y fecha de grado (incluidos los días 29, 30 y 31) contra la regla de Java.
		Map<String, Integer[]> meses = Map.of("NARANJA", new Integer[] { 4, 6 }, "NARANJA_VERDE",
				new Integer[] { 4, null }, "ROJO", new Integer[] { 12, 12 }, "SIN_MESES", new Integer[] { null, null });
		Map<String, Long> grados = Map.of("NARANJA", b.naranja, "NARANJA_VERDE", b.naranjaVerde, "ROJO", b.rojo,
				"SIN_MESES", b.sinMeses);
		LocalDate hoy = LocalDate.of(2027, 2, 28);
		Map<Long, Boolean> esperado = new java.util.HashMap<>();
		for (String grado : meses.keySet()) {
			for (boolean menor : new boolean[] { true, false }) {
				for (LocalDate fecha : List.of(LocalDate.of(2026, 8, 28), LocalDate.of(2026, 8, 29),
						LocalDate.of(2026, 8, 31), LocalDate.of(2026, 10, 31), LocalDate.of(2026, 10, 30),
						LocalDate.of(2026, 2, 28), LocalDate.of(2026, 3, 1), LocalDate.of(2027, 2, 28))) {
					Integer m = meses.get(grado)[menor ? 0 : 1];
					boolean cumple = m != null && !hoy.isBefore(fecha.plusMonths(m));
					long id = alumno(b, menor ? NACIDO_MENOR : NACIDO_ADULTO, b.taekwondo, grados.get(grado), fecha);
					esperado.put(id, cumple);
				}
			}
		}
		Set<Long> salen = cumplen(b, hoy, null);
		for (Map.Entry<Long, Boolean> caso : esperado.entrySet()) {
			assertEquals(caso.getValue(), salen.contains(caso.getKey()), "alumno " + caso.getKey());
		}
	}

	@Test
	void cadaOrganizacionSoloLaSuya() {
		long deA = alumno(a, NACIDO_MENOR, a.taekwondo, a.naranjaVerde, HOY.minusMonths(5));
		long deB = alumno(b, NACIDO_MENOR, b.taekwondo, b.naranjaVerde, HOY.minusMonths(5));
		Set<Long> enA = cumplen(a, HOY, null);
		Set<Long> enB = cumplen(b, HOY, null);
		assertTrue(enA.contains(deA));
		assertFalse(enA.contains(deB));
		assertTrue(enB.contains(deB));
		assertFalse(enB.contains(deA));
		Set<Long> deOrganizacionA = Set.copyOf(jdbc.queryForList("SELECT id FROM alumno WHERE organizacion_id = ?",
				Long.class, a.org));
		assertTrue(deOrganizacionA.containsAll(enA), "Solo alumnos de la escuela activa");
	}

	// ------------------------------------------------------------------ endpoint (organización 1, día real)

	@Test
	void endpoint_cumpleTiempoSolo() throws Exception {
		assertEquals(Set.of(cumpleNoApto, cumpleApto, cumpleSoloEnKickboxing), ids("&cumpleTiempo=true"));
		assertEquals(Set.of(noCumpleApto, cumpleApto), ids("&aptoParaExamen=true"));
		assertEquals(ids(""), ids("&cumpleTiempo=false"));
	}

	@Test
	void endpoint_conSoloAptos_esY() throws Exception {
		assertEquals(Set.of(cumpleApto), ids("&cumpleTiempo=true&aptoParaExamen=true"));
		assertEquals(1, total("&cumpleTiempo=true&aptoParaExamen=true", 20));
	}

	@Test
	void endpoint_conEstadoYDisciplina() throws Exception {
		assertEquals(Set.of(inactivoCumple), ids("&cumpleTiempo=true&estado=inactivos"));
		assertEquals(Set.of(cumpleNoApto, cumpleApto, cumpleSoloEnKickboxing, inactivoCumple),
				ids("&cumpleTiempo=true&estado=todos"));
		assertEquals(Set.of(cumpleNoApto, cumpleApto), ids("&cumpleTiempo=true&deporte=TAEKWONDO"));
		assertEquals(Set.of(cumpleSoloEnKickboxing), ids("&cumpleTiempo=true&deporte=KICKBOXING"));
		assertEquals(Set.of(cumpleApto), ids("&cumpleTiempo=true&aptoParaExamen=true&deporte=TAEKWONDO"));
	}

	@Test
	void endpoint_paginaEnLaBase() throws Exception {
		assertEquals(3, total("&cumpleTiempo=true", 1));
		MvcResult r = mvc.perform(get("/api/alumnos?page=2&size=1&cumpleTiempo=true&nombre=" + sufijo)
				.cookie(new jakarta.servlet.http.Cookie("jwt", tokenAdministrador))).andExpect(status().isOk())
				.andReturn();
		JsonNode cuerpo = json.readTree(r.getResponse().getContentAsString());
		assertEquals(1, cuerpo.get("content").size());
		assertEquals(3, cuerpo.get("totalPages").asInt());
	}

	// ------------------------------------------------------------------ cumpleTiempo por disciplina en el listado

	@Test
	void listado_cadaDisciplinaDiceSiCumpleTiempo() throws Exception {
		Map<Long, Map<String, JsonNode>> pagina = disciplinasPorAlumno("&estado=todos");
		assertTrue(pagina.get(cumpleNoApto).get("TAEKWONDO").asBoolean());
		assertTrue(pagina.get(cumpleApto).get("TAEKWONDO").asBoolean());
		assertFalse(pagina.get(noCumpleApto).get("TAEKWONDO").asBoolean(), "El apto no cuenta, solo el tiempo");
		assertFalse(pagina.get(noCumpleNoApto).get("TAEKWONDO").asBoolean());
		assertFalse(pagina.get(cumpleSoloEnKickboxing).get("TAEKWONDO").asBoolean());
		assertTrue(pagina.get(cumpleSoloEnKickboxing).get("KICKBOXING").asBoolean());
		// Siempre booleano (nunca nulo) en cada disciplina de la página.
		pagina.values().forEach(porDisciplina -> porDisciplina.values()
				.forEach(valor -> assertTrue(valor.isBoolean(), "cumpleTiempo: " + valor)));
	}

	@Test
	void listado_mismoResultadoQueElFiltro() throws Exception {
		Map<Long, Map<String, JsonNode>> todos = disciplinasPorAlumno("&estado=todos");
		Set<Long> filtro = ids("&cumpleTiempo=true&estado=todos");
		for (Map.Entry<Long, Map<String, JsonNode>> alumno : todos.entrySet()) {
			boolean alguna = alumno.getValue().values().stream().anyMatch(JsonNode::asBoolean);
			assertEquals(filtro.contains(alumno.getKey()), alguna, "alumno " + alumno.getKey());
		}
		// Con disciplina (otra rama del listado), la de esa disciplina.
		Map<Long, Map<String, JsonNode>> kb = disciplinasPorAlumno("&deporte=KICKBOXING");
		assertTrue(kb.get(cumpleSoloEnKickboxing).get("KICKBOXING").asBoolean());
		Map<Long, Map<String, JsonNode>> soloCumplen = disciplinasPorAlumno("&cumpleTiempo=true&deporte=TAEKWONDO");
		assertEquals(Set.of(cumpleNoApto, cumpleApto), soloCumplen.keySet());
		soloCumplen.values().forEach(d -> assertTrue(d.get("TAEKWONDO").asBoolean()));
	}

	@Test
	void listado_losMesesDelGradoSeConsultanUnaVezPorCombinacion_noPorFila() throws Exception {
		// Seis fichas y siete inscripciones, todas de menores en el mismo grado de TAEKWONDO o de KICKBOXING: dos
		// combinaciones (disciplina, grado, grupo de edad), luego como mucho dos lecturas del grado en su sistema.
		ContadorSentencias.Conteo<Map<Long, Map<String, JsonNode>>> conteo = ContadorSentencias
				.contar(() -> disciplinasPorAlumno("&estado=todos"));
		assertEquals(6, conteo.resultado().size());
		List<String> grados = conteo.sentencias().stream()
				.filter(sql -> sql.toLowerCase().matches("(?s).*\\bfrom grado \\w+ .*\\bwhere .*\\.codigo\\s*=\\s*\\?.*"))
				.toList();
		assertFalse(grados.isEmpty(), "el filtro de sentencias ya no reconoce la lectura del grado");
		assertTrue(grados.size() <= 2, "una lectura del grado por fila (N+1): " + grados.size());
	}

	@Test
	void ficha_noLlevaCumpleTiempo() throws Exception {
		MvcResult r = mvc.perform(get("/api/alumnos/" + cumpleNoApto)
				.cookie(new jakarta.servlet.http.Cookie("jwt", tokenAdministrador))).andExpect(status().isOk())
				.andReturn();
		JsonNode deportes = json.readTree(r.getResponse().getContentAsString()).get("deportes");
		assertTrue(deportes.size() > 0);
		deportes.forEach(d -> assertFalse(d.has("cumpleTiempo"), "la ficha no cambia de contrato: " + d));
	}

	// ------------------------------------------------------------------ utilidades

	/** Por alumno de la página, el {@code cumpleTiempo} de cada disciplina (null si no viene). */
	private Map<Long, Map<String, JsonNode>> disciplinasPorAlumno(String filtros) throws Exception {
		MvcResult r = mvc.perform(get("/api/alumnos?page=1&size=20&nombre=" + sufijo + filtros)
				.cookie(new jakarta.servlet.http.Cookie("jwt", tokenAdministrador))).andExpect(status().isOk())
				.andReturn();
		Map<Long, Map<String, JsonNode>> resultado = new java.util.HashMap<>();
		json.readTree(r.getResponse().getContentAsString()).get("content").forEach(n -> {
			Map<String, JsonNode> porDisciplina = new java.util.HashMap<>();
			n.get("deportes").forEach(d -> porDisciplina.put(d.get("deporte").asText(), d.get("cumpleTiempo")));
			resultado.put(n.get("id").asLong(), porDisciplina);
		});
		return resultado;
	}

	private Set<Long> cumplen(Escuela x, LocalDate hoy, String deporte) {
		return TenantContext.calcularCon(x.org, () -> alumnos.findAll(FiltroCumpleTiempo.de(hoy, deporte)).stream()
				.map(Alumno::getId).collect(Collectors.toCollection(TreeSet::new)));
	}

	private Set<Long> ids(String filtros) throws Exception {
		MvcResult r = mvc.perform(get("/api/alumnos?page=1&size=20&nombre=" + sufijo + filtros)
				.cookie(new jakarta.servlet.http.Cookie("jwt", tokenAdministrador))).andExpect(status().isOk())
				.andReturn();
		JsonNode contenido = json.readTree(r.getResponse().getContentAsString()).get("content");
		Set<Long> ids = new TreeSet<>();
		contenido.forEach(n -> ids.add(n.get("id").asLong()));
		return ids;
	}

	private long total(String filtros, int size) throws Exception {
		MvcResult r = mvc.perform(get("/api/alumnos?page=1&size=" + size + "&nombre=" + sufijo + filtros)
				.cookie(new jakarta.servlet.http.Cookie("jwt", tokenAdministrador))).andExpect(status().isOk())
				.andReturn();
		return json.readTree(r.getResponse().getContentAsString()).get("totalElements").asLong();
	}

	/** Organización 1 con el día real: un grado de menores con meses en taekwondo y en kickboxing. */
	private void prepararOrganizacion1() throws Exception {
		LocalDate hoy = LocalDate.now();
		LocalDate menor = LocalDate.of(hoy.getYear() - 8, 1, 1);
		LocalDate hace5Anios = hoy.minusYears(5);
		long tkd = jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = 1 AND codigo = 'TAEKWONDO'",
				Long.class);
		long kb = jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = 1 AND codigo = 'KICKBOXING'",
				Long.class);
		long gradoTkd = gradoConMesesDeMenores(tkd);
		long gradoKb = gradoConMesesDeMenores(kb);

		cumpleNoApto = alumnoOrg1("CUMPLE A", menor);
		noCumpleApto = alumnoOrg1("CUMPLE B", menor);
		cumpleApto = alumnoOrg1("CUMPLE C", menor);
		noCumpleNoApto = alumnoOrg1("CUMPLE D", menor);
		inactivoCumple = alumnoOrg1("CUMPLE E", menor);
		cumpleSoloEnKickboxing = alumnoOrg1("CUMPLE F", menor);
		inscripcionOrg1(cumpleNoApto, tkd, gradoTkd, hace5Anios, false);
		inscripcionOrg1(noCumpleApto, tkd, gradoTkd, hoy, true);
		inscripcionOrg1(cumpleApto, tkd, gradoTkd, hace5Anios, true);
		inscripcionOrg1(noCumpleNoApto, tkd, gradoTkd, hoy, false);
		inscripcionOrg1(inactivoCumple, tkd, gradoTkd, hace5Anios, false);
		inscripcionOrg1(cumpleSoloEnKickboxing, tkd, gradoTkd, hoy, false);
		inscripcionOrg1(cumpleSoloEnKickboxing, kb, gradoKb, hace5Anios, false);
		jdbc.update("UPDATE alumno SET activo = FALSE WHERE id = ?", inactivoCumple);

		Usuario administrador = cuenta("cumple-administrador");
		TenantContext.calcularCon(ORG1,
				() -> membresias.save(new Membresia(administrador.getId(), ORG1, RolMembresia.ADMINISTRADOR)));
		tokenAdministrador = login(administrador.getEmail());
	}

	private long gradoConMesesDeMenores(long disciplina) {
		return jdbc.queryForObject("""
				SELECT g.id FROM grado g JOIN disciplina d ON d.sistema_grados_id = g.sistema_grados_id
				WHERE d.id = ? AND g.meses_minimos_menor IS NOT NULL AND g.meses_minimos_menor <= 24
				ORDER BY g.id LIMIT 1""", Long.class, disciplina);
	}

	private void inscripcionOrg1(long alumno, long disciplina, long grado, LocalDate fechaGrado, boolean apto) {
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, alumno_id, competidor, principal, tiene_licencia,
				  organizacion_id, fecha_alta, fecha_alta_inicial, fecha_grado, disciplina_id, grado_id)
				VALUES (TRUE, ?, ?, 0, 0, 0, 1, '2020-09-01', '2020-09-01', ?, ?, ?)""",
				apto, alumno, Date.valueOf(fechaGrado), disciplina, grado);
	}

	private long alumnoOrg1(String nombre, LocalDate nacimiento) {
		long id = TenantContext.calcularCon(ORG1, () -> {
			Alumno alumno = new Alumno();
			alumno.setNombre(nombre + " " + sufijo);
			alumno.setApellidos("PRUEBA CUMPLE TIEMPO");
			alumno.setNumeroExpediente(contadores.siguienteNumeroExpediente());
			alumno.setFechaNacimiento(Date.valueOf(nacimiento));
			alumno.setDireccion("Calle Prueba 9");
			alumno.setTelefono("600000009");
			alumno.setActivo(true);
			alumno.setAutorizacionWeb(true);
			alumno.setEmail("cumple-" + nombre.substring(7).toLowerCase() + "-" + sufijo + "@example.test");
			return alumnos.save(alumno).getId();
		});
		fichas.add(id);
		return id;
	}

	private String login(String email) throws Exception {
		MvcResult resultado = mvc.perform(post("/api/auth/signin").contentType(MediaType.APPLICATION_JSON)
				.content("{\"email\":\"" + email + "\",\"contrasena\":\"" + CLAVE + "\"}"))
				.andExpect(status().isOk())
				.andReturn();
		return json.readTree(resultado.getResponse().getContentAsString()).get("token").asText();
	}

	private Usuario cuenta(String nombre) {
		Usuario creada = TenantContext.calcularCon(ORG1, () -> {
			Usuario usuario = new Usuario();
			usuario.setNombre("Usuario");
			usuario.setApellidos("Cumple tiempo");
			usuario.setEmail(nombre + "-" + sufijo + "@example.test");
			usuario.setContrasena(encoder.encode(CLAVE));
			usuario.setAuthProvider(AuthProvider.LOCAL);
			return usuarios.save(usuario);
		});
		cuentas.add(creada.getId());
		return creada;
	}

	/** Alumno activo nuevo de la escuela con una inscripción activa, no apta, en esa disciplina y grado. */
	private long alumno(Escuela x, LocalDate nacimiento, long disciplina, Long grado, LocalDate fechaGrado) {
		long expediente = jdbc.queryForObject("SELECT COALESCE(MAX(numero_expediente), 80000) + 1 FROM alumno",
				Long.class);
		jdbc.update("""
				INSERT INTO alumno (activo, apellidos, autorizacion_web, direccion, fecha_nacimiento, nombre,
				  numero_expediente, telefono, tiene_derecho_examen, organizacion_id, sede_principal_id)
				VALUES (TRUE, 'PRUEBA', 1, 'Calle 1', ?, 'CUMPLE TIEMPO', ?, '600000000', 0, ?, NULL)""",
				Date.valueOf(nacimiento), expediente, x.org);
		long alumno = jdbc.queryForObject("SELECT id FROM alumno WHERE numero_expediente = ? AND organizacion_id = ?",
				Long.class, expediente, x.org);
		inscripcion(x, alumno, disciplina, grado, fechaGrado);
		return alumno;
	}

	private void inscripcion(Escuela x, long alumno, long disciplina, Long grado, LocalDate fechaGrado) {
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, alumno_id, competidor, principal, tiene_licencia,
				  organizacion_id, fecha_alta, fecha_alta_inicial, disciplina_id, grado_id, fecha_grado)
				VALUES (TRUE, FALSE, ?, 0, 0, 0, ?, '2023-09-01', '2023-09-01', ?, ?, ?)""", alumno, x.org, disciplina,
				grado, fechaGrado == null ? null : Date.valueOf(fechaGrado));
	}

	/** Escuela con TAEKWONDO y KICKBOXING (edad adulta 14) sobre el mismo sistema de grados, y PILATES sin grados. */
	private Escuela escuela(String prefijo) {
		Escuela x = new Escuela();
		String slug = prefijo + "-" + UUID.randomUUID().toString().substring(0, 8);
		jdbc.update("INSERT INTO organizacion (slug, nombre) VALUES (?, 'Escuela IT cumple tiempo')", slug);
		x.org = jdbc.queryForObject("SELECT id FROM organizacion WHERE slug = ?", Long.class, slug);
		jdbc.update(
				"INSERT INTO sistema_grados (organizacion_id, nombre, plantilla_origen) VALUES (?, 'Sistema IT cumple', NULL)",
				x.org);
		long sistema = jdbc.queryForObject("SELECT MAX(id) FROM sistema_grados WHERE organizacion_id = ?", Long.class,
				x.org);
		// Vínculo con el molde (NOT NULL desde V32_20): SIN_MESES no están en el molde y se
		// enlazan a grados de taekwondo que este sistema no usa.
		jdbc.update("""
				INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden, aplica_a,
				  meses_minimos_menor, meses_minimos_adulto, deporte_grado_id)
				VALUES (?, ?, 'NARANJA', 'Naranja IT', 1, 'TODOS', 4, 6,
				         (SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'NARANJA')),
				       (?, ?, 'NARANJA_VERDE', 'Naranja-verde IT', 2, 'MENORES', 4, NULL,
				         (SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'NARANJA_VERDE')),
				       (?, ?, 'ROJO', 'Rojo IT', 3, 'TODOS', 12, 12,
				         (SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'ROJO')),
				       (?, ?, 'SIN_MESES', 'Sin meses IT', 4, 'TODOS', NULL, NULL,
				         (SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'VERDE'))""",
				x.org, sistema, x.org, sistema, x.org, sistema, x.org, sistema);
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden, deporte_id)
				VALUES (?, 'TAEKWONDO', 'Taekwondo IT', ?, 14, 1, (SELECT id FROM deporte WHERE codigo = 'TAEKWONDO')), (?, 'KICKBOXING', 'Kickboxing IT', ?, 14, 2, (SELECT id FROM deporte WHERE codigo = 'KICKBOXING')),
				       (?, 'PILATES', 'Pilates IT', NULL, 14, 3, (SELECT id FROM deporte WHERE codigo = 'PILATES'))""",
				x.org, sistema, x.org, sistema, x.org);
		x.taekwondo = disciplina(x.org, "TAEKWONDO");
		x.kickboxing = disciplina(x.org, "KICKBOXING");
		x.pilates = disciplina(x.org, "PILATES");
		x.naranja = grado(sistema, "NARANJA");
		x.naranjaVerde = grado(sistema, "NARANJA_VERDE");
		x.rojo = grado(sistema, "ROJO");
		x.sinMeses = grado(sistema, "SIN_MESES");
		return x;
	}

	private long disciplina(long org, String codigo) {
		return jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ? AND codigo = ?", Long.class, org,
				codigo);
	}

	private long grado(long sistema, String codigo) {
		return jdbc.queryForObject("SELECT id FROM grado WHERE sistema_grados_id = ? AND codigo = ?", Long.class, sistema,
				codigo);
	}

	static final class Escuela {
		long org, taekwondo, kickboxing, pilates, naranja, naranjaVerde, rojo, sinMeses;
	}
}
