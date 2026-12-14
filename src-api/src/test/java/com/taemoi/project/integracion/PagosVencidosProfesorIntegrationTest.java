package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.config.ValidacionRelojConfig;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.PendienteVencidoRepository;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.JwtService;

import jakarta.servlet.http.Cookie;

/**
 * {@code pagosVencidos} por alumno, contra MySQL, en lo que leen «Mis grupos» y Pasar lista: lista de un grupo, ficha del
 * profesor y lista de una clase (por la ruta del profesor y por la de gestión). Misma regla que «Pendiente de cobro ·
 * vencido» (decisiones 242 y 267): {@code "MENSUALIDAD"} y {@code "EXAMEN"}, en ese orden; {@code []} al día; {@code null}
 * si no se sabe (alumno de baja o que ya no es del grupo). Nunca importes, conceptos ni ids de cargo. Hoy fijado con un {@code Clock} simulado:
 * viernes 06/03/2026, primer día en que la mensualidad de marzo está vencida (día límite 5).
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PagosVencidosProfesorIntegrationTest extends MySqlIntegrationTest {

	private static final String HOY = "2026-03-06T10:00";
	private static final String LUNES = "2026-03-02";
	private static final String IMPORTE = "37.41";
	private static final String MARCA_CONCEPTO = "CONCEPTOPAGOSIT";

	@Autowired MockMvc mvc;
	@Autowired ObjectMapper json;
	@Autowired JdbcTemplate jdbc;
	@Autowired JwtService jwtService;
	@Autowired UsuarioRepository usuarios;
	@Autowired GrupoService grupoService;
	@MockitoSpyBean PendienteVencidoRepository pendientes;
	@MockitoBean Clock reloj;
	@MockitoBean JavaMailSender mailSender;

	EscuelaConSedesDePrueba e;
	EscuelaConSedesDePrueba otra;
	String tProf, tGestor, tResponsable;

	long alDia, sinCargos, mesAnterior, mesEnCurso, examenFuturo, examenPasado, ambas, pagado, cancelado, porInscripcion,
			deOtraEscuela, deBaja, exalumno, sinTurno;

	@BeforeAll
	void preparar() {
		e = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-pagos-prof");
		otra = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-pagos-prof-otra");
		e.crearResponsablesSolos(usuarios);
		long prof = e.cuenta(usuarios, "profpagos");
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, 'PROFESOR')", prof, e.org);
		jdbc.update("INSERT INTO asignacion_profesor (organizacion_id, usuario_id, grupo_id, rol) VALUES (?, ?, ?, 'TITULAR')",
				e.org, prof, e.gA);
		jdbc.update("INSERT INTO asignacion_profesor (organizacion_id, usuario_id, grupo_id, rol) VALUES (?, ?, ?, 'TITULAR')",
				e.org, prof, e.gSin);

		sinCargos = enClase("SINCARGOS");
		alDia = enClase("ALDIA");
		mensualidad(e, alDia, "ABRIL");
		mesAnterior = enClase("MESANTERIOR");
		mensualidad(e, mesAnterior, "FEBRERO");
		mesEnCurso = enClase("MESENCURSO");
		mensualidad(e, mesEnCurso, "MARZO");
		examenFuturo = enClase("EXFUTURO");
		examen(examenFuturo, "2026-06-15");
		examenPasado = enClase("EXPASADO");
		examen(examenPasado, "2026-02-20");
		// El examen se apunta antes y venció antes: el orden de la lista no depende de eso.
		ambas = enClase("AMBAS");
		examen(ambas, "2026-01-20");
		mensualidad(e, ambas, "FEBRERO");
		mensualidad(e, ambas, "ENERO");
		pagado = enClase("PAGADO");
		jdbc.update("UPDATE producto_alumno SET pagado = 1, fecha_pago = '2026-02-03' WHERE id = ?",
				mensualidad(e, pagado, "FEBRERO"));
		cancelado = enClase("CANCELADO");
		jdbc.update("""
				UPDATE producto_alumno SET cancelado_en = '2026-02-02 10:00:00', motivo_cancelacion = 'IT'
				WHERE id = ?""", mensualidad(e, cancelado, "FEBRERO"));
		porInscripcion = enClase("INSCRIPCION");
		jdbc.update("""
				UPDATE producto_alumno SET alumno_deporte_id = (SELECT id FROM alumno_deporte WHERE alumno_id = ?),
				  alumno_id = NULL WHERE id = ?""", porInscripcion, mensualidad(e, porInscripcion, "ENERO"));
		// Un cargo de otra escuela, colgado a propósito de este alumno: no es suyo.
		deOtraEscuela = enClase("OTRAESCUELA");
		mensualidad(otra, deOtraEscuela, "ENERO");

		// De baja, con deuda, en la lista ya guardada del lunes.
		deBaja = enClase("DEBAJA");
		mensualidad(e, deBaja, "ENERO");
		jdbc.update("UPDATE alumno SET activo = FALSE WHERE id = ?", deBaja);
		jdbc.update("""
				INSERT INTO clase_asistencia (organizacion_id, grupo_id, turno_id, fecha, hora_inicio, hora_fin, registrado_en)
				VALUES (?, ?, ?, ?, '18:00', '19:00', NOW())""", e.org, e.gA, e.tA, LUNES);
		conFila(deBaja);
		// Activo y con deuda, pero hoy solo en otro grupo: queda su fila en la lista del lunes.
		exalumno = e.alumno("PAGOSEXALUMNO", e.sA, true);
		miembro(e.gB, exalumno);
		e.taekwondo(exalumno, false);
		mensualidad(e, exalumno, "ENERO");
		conFila(exalumno);
		// Sigue en el grupo, con deuda, pero ya no en ese turno: sale por su fila y sí se sabe lo que debe.
		sinTurno = e.alumno("PAGOSSINTURNO", e.sA, true);
		miembro(e.gA, sinTurno);
		e.taekwondo(sinTurno, false);
		mensualidad(e, sinTurno, "ENERO");
		conFila(sinTurno);

		tProf = e.token(jwtService, usuarios, prof);
		tGestor = e.token(jwtService, usuarios, e.gestor);
		tResponsable = e.token(jwtService, usuarios, e.respSoloA);
	}

	@BeforeEach
	void hoy() {
		ahora(HOY);
	}

	@AfterEach
	void sinFugas() {
		assertFalse(TenantContext.get() != null, "El test dejó una organización fijada en el hilo");
		SecurityContextHolder.clearContext();
	}

	@Test
	void listaDelGrupo_tiposVencidosDeCadaAlumno() throws Exception {
		JsonNode alumnos = leer("/api/profesor/grupos/" + e.gA + "/alumnos", tProf);
		assertPagos(alumnos);
		assertSinCobros(alumnos);
	}

	@Test
	void ficha_tiposVencidosDelAlumno() throws Exception {
		for (long id : List.of(sinCargos, alDia, mesAnterior, mesEnCurso, examenFuturo, examenPasado, ambas, pagado,
				cancelado, porInscripcion, deOtraEscuela)) {
			JsonNode ficha = leer("/api/profesor/alumnos/" + id, tProf);
			assertEquals(esperado(id), tipos(ficha), "ficha de " + ficha.get("nombre"));
			assertSinCobros(ficha);
		}
	}

	@Test
	void listaDeClase_delProfesor() throws Exception {
		assertListaDeClase(leer("/api/profesor/grupos/" + e.gA + "/clases/" + e.tA + "/" + LUNES, tProf));
	}

	@Test
	void listaDeClase_deGestionYResponsableDeSede() throws Exception {
		String ruta = "/api/grupos/" + e.gA + "/clases/" + e.tA + "/" + LUNES;
		assertListaDeClase(leer(ruta, tGestor));
		assertListaDeClase(leer(ruta, tResponsable));
	}

	/** Los pagos de quien ya no es del grupo no salen en sus listas antiguas, como su ficha; los de un miembro, sí. */
	@Test
	void listaDeFechaPasada_exalumnoSinPagos_yMiembroActualConLosSuyos() throws Exception {
		assertEquals(403, mvc.perform(get("/api/profesor/alumnos/" + exalumno).cookie(new Cookie("jwt", tProf))).andReturn()
				.getResponse().getStatus(), "su ficha");
		String clase = "/grupos/" + e.gA + "/clases/" + e.tA + "/" + LUNES;
		for (JsonNode lista : List.of(leer("/api/profesor" + clase, tProf), leer("/api" + clase, tGestor),
				leer("/api" + clase, tResponsable))) {
			JsonNode ex = buscar(lista.get("alumnos"), exalumno);
			assertTrue(ex.has("pagosVencidos") && ex.get("pagosVencidos").isNull(), "ya no es del grupo: " + ex);
			assertEquals(List.of("MENSUALIDAD"), tipos(buscar(lista.get("alumnos"), sinTurno)), "del grupo, sin ese turno");
			assertEquals(List.of("MENSUALIDAD"), tipos(buscar(lista.get("alumnos"), mesAnterior)), "del grupo y del turno");
		}
	}

	/** El último día del plazo, marzo aún no está vencido en ninguna de las rutas; el siguiente, sí (los demás tests). */
	@Test
	void mensualidadDelMes_hastaElDiaLimiteNoCuenta() throws Exception {
		ahora("2026-03-05T23:30");
		assertEquals(List.of(), tipos(buscar(leer("/api/profesor/grupos/" + e.gA + "/alumnos", tProf), mesEnCurso)));
		assertEquals(List.of(), tipos(leer("/api/profesor/alumnos/" + mesEnCurso, tProf)));
		assertEquals(List.of(), tipos(buscar(leer("/api/profesor/grupos/" + e.gA + "/clases/" + e.tA + "/" + LUNES, tProf)
				.get("alumnos"), mesEnCurso)));
		assertEquals(List.of("MENSUALIDAD"), tipos(leer("/api/profesor/alumnos/" + mesAnterior, tProf)),
				"febrero ya lo estaba");
	}

	/** Una consulta de cargos por petición, con doce alumnos o con uno; con la lista vacía, ninguna. */
	@Test
	void unaSolaConsultaPorPeticion_yNingunaSinAlumnos() throws Exception {
		for (String ruta : List.of("/api/profesor/grupos/" + e.gA + "/alumnos", "/api/profesor/alumnos/" + ambas,
				"/api/grupos/" + e.gA + "/clases/" + e.tA + "/" + LUNES)) {
			clearInvocations(pendientes);
			leer(ruta, ruta.startsWith("/api/grupos") ? tGestor : tProf);
			verify(pendientes, times(1)).candidatosDeAlumnos(any(), anyBoolean(), any(), any());
			verify(pendientes, never()).candidatos(any(), anyBoolean(), any());
		}
		clearInvocations(pendientes);
		assertEquals(0, leer("/api/profesor/grupos/" + e.gSin + "/alumnos", tProf).size());
		verify(pendientes, never()).candidatosDeAlumnos(any(), anyBoolean(), any(), any());
	}

	// ------------------------------------------------------------------ ayudantes

	private void assertListaDeClase(JsonNode lista) {
		JsonNode alumnos = lista.get("alumnos");
		assertPagos(alumnos);
		JsonNode baja = buscar(alumnos, deBaja);
		assertTrue(baja.has("pagosVencidos") && baja.get("pagosVencidos").isNull(), "de baja no se sabe: " + baja);
		assertSinCobros(lista);
	}

	private void assertPagos(JsonNode alumnos) {
		for (long id : List.of(sinCargos, alDia, mesAnterior, mesEnCurso, examenFuturo, examenPasado, ambas, pagado,
				cancelado, porInscripcion, deOtraEscuela)) {
			JsonNode alumno = buscar(alumnos, id);
			assertEquals(esperado(id), tipos(alumno), alumno.toString());
		}
	}

	private List<String> esperado(long id) {
		if (id == ambas) {
			return List.of("MENSUALIDAD", "EXAMEN");
		}
		if (id == examenPasado) {
			return List.of("EXAMEN");
		}
		return id == mesAnterior || id == mesEnCurso || id == porInscripcion ? List.of("MENSUALIDAD") : List.of();
	}

	/** Solo los tipos: ni importes, ni conceptos, ni meses, ni ids de cargo, en todo el cuerpo. */
	private static void assertSinCobros(JsonNode cuerpo) {
		String texto = cuerpo.toString();
		for (String prohibido : List.of(IMPORTE, MARCA_CONCEPTO, "FEBRERO", "importe", "concepto", "precio", "cargo",
				"productoAlumno")) {
			assertFalse(texto.contains(prohibido), "'" + prohibido + "' en " + texto);
		}
	}

	private static List<String> tipos(JsonNode alumno) {
		JsonNode valor = alumno.get("pagosVencidos");
		assertTrue(valor != null && valor.isArray(), "pagosVencidos: " + alumno);
		List<String> tipos = new ArrayList<>();
		valor.forEach(t -> tipos.add(t.asText()));
		return tipos;
	}

	private static JsonNode buscar(JsonNode alumnos, long id) {
		for (JsonNode alumno : alumnos) {
			if (alumno.get("id").asLong() == id) {
				return alumno;
			}
		}
		throw new AssertionError("Sin el alumno " + id + " en " + alumnos);
	}

	private void ahora(String momento) {
		when(reloj.instant()).thenReturn(LocalDateTime.parse(momento).atZone(ValidacionRelojConfig.ZONA).toInstant());
		when(reloj.getZone()).thenReturn(ValidacionRelojConfig.ZONA);
	}

	/** Alumno activo de gA, en su turno del lunes y con taekwondo. */
	private long enClase(String nombre) {
		long id = e.alumno("PAGOS" + nombre, e.sA, true);
		miembro(e.gA, id);
		e.enTurno(e.tA, id);
		e.taekwondo(id, false);
		return id;
	}

	private void miembro(long grupo, long alumno) {
		jdbc.update("INSERT INTO alumno_grupo (grupo_id, alumno_id) VALUES (?, ?)", grupo, alumno);
	}

	/** Su fila en la lista ya guardada del lunes. */
	private void conFila(long alumno) {
		jdbc.update("INSERT INTO asistencia_alumno (organizacion_id, clase_id, alumno_id, presente) VALUES (?, "
				+ "(SELECT id FROM clase_asistencia WHERE turno_id = ? AND fecha = ?), ?, TRUE)", e.org, e.tA, LUNES, alumno);
	}

	private long mensualidad(EscuelaConSedesDePrueba escuela, long alumno, String mes) {
		return cargo(escuela, alumno, "MENSUALIDAD " + mes + " 2026 - " + MARCA_CONCEPTO);
	}

	private void examen(long alumno, String fechaConvocatoria) {
		long cargo = cargo(e, alumno, "DERECHO A EXAMEN " + MARCA_CONCEPTO);
		jdbc.update("INSERT INTO convocatoria (fecha_convocatoria, organizacion_id, disciplina_id) VALUES (?, ?, ?)",
				fechaConvocatoria, e.org, e.disciplina);
		long convocatoria = jdbc.queryForObject("SELECT MAX(id) FROM convocatoria WHERE organizacion_id = ?", Long.class,
				e.org);
		jdbc.update("""
				INSERT INTO alumno_convocatoria (cuantia_examen, pagado, alumno_id, convocatoria_id, grado_actual,
				  grado_siguiente, organizacion_id, producto_alumno_id) VALUES (20, 0, ?, ?, NULL, NULL, ?, ?)""",
				alumno, convocatoria, e.org, cargo);
	}

	private long cargo(EscuelaConSedesDePrueba escuela, long alumno, String concepto) {
		jdbc.update("""
				INSERT INTO producto_alumno (alumno_id, concepto, precio, cantidad, pagado, fecha_asignacion,
				  organizacion_id, sede_id)
				VALUES (?, ?, ?, 1, 0, '2026-01-02 12:00:00', ?, ?)""", alumno, concepto,
				new java.math.BigDecimal(IMPORTE), escuela.org, escuela.sA);
		return jdbc.queryForObject("SELECT MAX(id) FROM producto_alumno WHERE organizacion_id = ?", Long.class, escuela.org);
	}

	private JsonNode leer(String ruta, String token) throws Exception {
		MvcResult r = mvc.perform(get(ruta).cookie(new Cookie("jwt", token))).andReturn();
		assertEquals(200, r.getResponse().getStatus(), ruta + ": " + r.getResponse().getContentAsString());
		return json.readTree(r.getResponse().getContentAsString());
	}
}
