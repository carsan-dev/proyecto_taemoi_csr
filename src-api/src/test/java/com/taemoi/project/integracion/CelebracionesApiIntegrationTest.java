package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import javax.sql.DataSource;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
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
import com.taemoi.project.config.ValidacionRelojConfig;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.JwtService;

import jakarta.servlet.http.Cookie;

/**
 * {@code GET /api/auth/user/alumnos/{alumnoId}/celebraciones} y {@code POST …/celebraciones/vistas} contra MySQL: el
 * cumpleaños de hoy y la última subida de cinturón de cada deporte activo, cada cosa una vez por cuenta. Datos inventados.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class CelebracionesApiIntegrationTest extends MySqlIntegrationTest {

	private static final String NADA = "{\"cumpleanos\":null,\"ascensos\":[]}";
	/** Más de 7 días antes de cualquier «hoy» de los tests. */
	private static final String ANTIGUA = "2026-11-01 12:00:00";

	@Autowired MockMvc mvc;
	@Autowired ObjectMapper json;
	@Autowired JdbcTemplate jdbc;
	@Autowired DataSource dataSource;
	@Autowired JwtService jwtService;
	@Autowired UsuarioRepository usuarios;
	@Autowired GrupoService grupoService;

	@MockitoBean JavaMailSender mailSender;
	@MockitoBean Clock reloj;

	EscuelaConSedesDePrueba e;
	EscuelaConSedesDePrueba otra;
	final Map<String, Long> grados = new HashMap<>();
	long kickboxing;
	/** Madre (TUTOR) y Lucía (PROPIO), dos cuentas de la misma ficha; y otra familia de la misma escuela. */
	long madre, lucia, otraFamilia;
	String tMadre, tLucia, tOtraFamilia, tFamiliaDeOtraEscuela, tGestor, tResponsable;
	/** La ficha de cada test, nueva. */
	long alumno;
	private int numero;

	@BeforeAll
	void preparar() {
		relojReal();
		e = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-celebra");
		e.crearResponsablesSolos(usuarios);
		otra = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-celebra-otra");
		jdbc.update("INSERT INTO sistema_grados (organizacion_id, nombre) VALUES (?, 'Sistema IT')", e.org);
		long sistema = jdbc.queryForObject("SELECT MAX(id) FROM sistema_grados WHERE organizacion_id = ?", Long.class, e.org);
		int orden = 0;
		for (String codigo : List.of("BLANCO", "AMARILLO", "NARANJA", "VERDE")) {
			jdbc.update("""
					INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden, color_1, aplica_a,
					  deporte_grado_id) VALUES (?, ?, ?, ?, ?, '#FFFFFF', 'TODOS', (SELECT dg.id FROM deporte_grado dg
					  JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = ?))""", e.org, sistema,
					codigo, codigo, ++orden, codigo);
			grados.put(codigo, jdbc.queryForObject("SELECT id FROM grado WHERE sistema_grados_id = ? AND codigo = ?",
					Long.class, sistema, codigo));
		}
		jdbc.update("UPDATE disciplina SET sistema_grados_id = ? WHERE id = ?", sistema, e.disciplina);
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden, deporte_id)
				VALUES (?, 'KICKBOXING', 'Kickboxing IT', ?, 14, 2, (SELECT id FROM deporte WHERE codigo = 'KICKBOXING'))""",
				e.org, sistema);
		kickboxing = jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ? AND codigo = 'KICKBOXING'",
				Long.class, e.org);

		madre = e.cuentaFamilia(usuarios, "madre");
		lucia = e.cuentaFamilia(usuarios, "lucia");
		otraFamilia = e.cuentaFamilia(usuarios, "ajena");
		tMadre = e.token(jwtService, usuarios, madre);
		tLucia = e.token(jwtService, usuarios, lucia);
		tOtraFamilia = e.token(jwtService, usuarios, otraFamilia);
		tFamiliaDeOtraEscuela = otra.token(jwtService, usuarios, otra.cuentaFamilia(usuarios, "deotra"));
		tGestor = e.token(jwtService, usuarios, e.gestor);
		tResponsable = e.token(jwtService, usuarios, e.respSoloA);
	}

	@BeforeEach
	void unaFicha() {
		hoy("2026-12-14T10:00:00");
		alumno = ficha("2015-05-05");
	}

	@AfterEach
	void sinFugaDeOrganizacion() {
		assertNull(TenantContext.get(), "El test dejó una organización fijada en el hilo");
	}

	// ------------------------------------------------------------------ cumpleaños

	@Test
	void nadaQueCelebrar_devuelveLosDosCamposVacios() throws Exception {
		assertEquals(json.readTree(NADA), ver(alumno, tMadre));
	}

	@Test
	void hoyCumple_conElAnioYSinFechaNiEdad_yCadaCuentaLoVeUnaVez() throws Exception {
		alumno = ficha("2015-12-14");
		assertEquals(json.readTree("{\"cumpleanos\":{\"anio\":2026,\"vista\":false},\"ascensos\":[]}"), ver(alumno, tMadre));

		assertEquals(204, marcar(alumno, "CUMPLEANOS", 2026, tMadre));

		// Todo el día sigue siendo su cumpleaños: solo cambia «vista», y solo para esa cuenta.
		assertEquals(json.readTree("{\"cumpleanos\":{\"anio\":2026,\"vista\":true},\"ascensos\":[]}"), ver(alumno, tMadre));
		assertEquals(false, ver(alumno, tLucia).at("/cumpleanos/vista").asBoolean(true));

		hoy("2026-12-15T00:00:00");
		assertEquals(json.readTree(NADA), ver(alumno, tMadre));
		hoy("2027-12-14T09:00:00");
		assertEquals(json.readTree("{\"cumpleanos\":{\"anio\":2027,\"vista\":false},\"ascensos\":[]}"), ver(alumno, tMadre));
	}

	/** El día es el de Madrid, no el del servidor (UTC). */
	@Test
	void elDiaCambiaALaMedianocheDeMadrid() throws Exception {
		alumno = ficha("2015-07-10");
		when(reloj.instant()).thenReturn(Instant.parse("2026-07-09T21:59:59Z"));
		assertTrue(ver(alumno, tMadre).get("cumpleanos").isNull());
		when(reloj.instant()).thenReturn(Instant.parse("2026-07-09T22:00:00Z"));
		assertEquals(2026, ver(alumno, tMadre).at("/cumpleanos/anio").asInt());
		when(reloj.instant()).thenReturn(Instant.parse("2026-07-10T21:59:59Z"));
		assertEquals(2026, ver(alumno, tMadre).at("/cumpleanos/anio").asInt());
		when(reloj.instant()).thenReturn(Instant.parse("2026-07-10T22:00:00Z"));
		assertTrue(ver(alumno, tMadre).get("cumpleanos").isNull());
	}

	@Test
	void nacidoEl29DeFebrero_loCelebraEl28EnLosAniosQueNoSonBisiestos() throws Exception {
		alumno = ficha("2016-02-29");
		hoy("2027-02-28T10:00:00");
		assertEquals(2027, ver(alumno, tMadre).at("/cumpleanos/anio").asInt());
		assertEquals(204, marcar(alumno, "CUMPLEANOS", 2027, tMadre));
		hoy("2027-03-01T10:00:00");
		assertTrue(ver(alumno, tMadre).get("cumpleanos").isNull());
		hoy("2028-02-28T10:00:00");
		assertTrue(ver(alumno, tMadre).get("cumpleanos").isNull());
		hoy("2028-02-29T10:00:00");
		assertEquals(false, ver(alumno, tMadre).at("/cumpleanos/vista").asBoolean(true));
	}

	@Test
	void marcarElCumpleanos_soloElDeHoyYElDeEsteAnio() throws Exception {
		assertEquals(400, marcar(alumno, "CUMPLEANOS", 2026, tMadre), "hoy no es su cumpleaños");
		alumno = ficha("2015-12-14");
		assertEquals(400, marcar(alumno, "CUMPLEANOS", 2025, tMadre));
		assertEquals(400, marcar(alumno, "CUMPLEANOS", 2027, tMadre));
		assertEquals(0, vistas(alumno));
	}

	// ------------------------------------------------------------------ cinturones

	@Test
	void subida_saleHastaQueEsaCuentaLaVe() throws Exception {
		long inscripcion = inscripcion(alumno, e.disciplina, "VERDE");
		long subida = subida(inscripcion, "NARANJA", "VERDE");
		JsonNode esperado = json.readTree("{\"cumpleanos\":null,\"ascensos\":[{\"id\":" + subida
				+ ",\"deporte\":\"TAEKWONDO\",\"gradoAnterior\":\"NARANJA\",\"gradoNuevo\":\"VERDE\",\"vista\":false}]}");
		assertEquals(esperado, ver(alumno, tMadre));

		assertEquals(204, marcar(alumno, "CINTURON", subida, tMadre));

		assertEquals(json.readTree(NADA), ver(alumno, tMadre));
		assertEquals(esperado, ver(alumno, tLucia), "Lucía todavía no la ha visto");
		assertEquals(204, marcar(alumno, "CINTURON", subida, tLucia));
		assertEquals(json.readTree(NADA), ver(alumno, tLucia));
	}

	@Test
	void sinGradoAnteriorConocido_vaNulo() throws Exception {
		subida(inscripcion(alumno, e.disciplina, "VERDE"), null, "VERDE");
		JsonNode subida = ver(alumno, tMadre).at("/ascensos/0");
		assertTrue(subida.get("gradoAnterior").isNull());
		assertEquals("VERDE", subida.get("gradoNuevo").asText());
	}

	/** Solo la última de cada deporte, y solo si el alumno sigue en ese grado. */
	@Test
	void dosSubidasDelMismoDeporte_soloLaUltima_yUnaPorDeporte() throws Exception {
		long taekwondo = inscripcion(alumno, e.disciplina, "VERDE");
		subida(taekwondo, "AMARILLO", "NARANJA");
		long ultima = subida(taekwondo, "NARANJA", "VERDE");
		long kick = subida(inscripcion(alumno, kickboxing, "AMARILLO"), "BLANCO", "AMARILLO");
		JsonNode ascensos = ver(alumno, tMadre).get("ascensos");
		assertEquals(List.of(ultima, kick), ids(ascensos));
		assertEquals("KICKBOXING", ascensos.at("/1/deporte").asText());

		assertEquals(204, marcar(alumno, "CINTURON", ultima, tMadre));
		assertEquals(List.of(kick), ids(ver(alumno, tMadre).get("ascensos")), "la anterior no vuelve a salir");
	}

	@Test
	void siBajoDeGrado_laSubidaYaNoSale_ySiVolvioASubirSoloSaleLaNueva() throws Exception {
		long inscripcion = inscripcion(alumno, e.disciplina, "AMARILLO");
		long primera = subida(inscripcion, "NARANJA", "VERDE");
		assertEquals(json.readTree(NADA), ver(alumno, tMadre));
		long segunda = subida(inscripcion, "AMARILLO", "VERDE");
		jdbc.update("UPDATE alumno_deporte SET grado_id = ? WHERE id = ?", grados.get("VERDE"), inscripcion);
		assertEquals(List.of(segunda), ids(ver(alumno, tMadre).get("ascensos")));
		assertEquals(204, marcar(alumno, "CINTURON", segunda, tMadre));
		assertEquals(json.readTree(NADA), ver(alumno, tMadre), "la " + primera + " no se celebra después");
	}

	@Test
	void disciplinaDeBaja_noCelebra() throws Exception {
		long inscripcion = inscripcion(alumno, e.disciplina, "VERDE");
		subida(inscripcion, "NARANJA", "VERDE");
		jdbc.update("UPDATE alumno_deporte SET activo = 0 WHERE id = ?", inscripcion);
		assertEquals(json.readTree(NADA), ver(alumno, tMadre));
	}

	@Test
	void marcarUnaSubidaQueNoEsDeEseAlumno_404_yNadaSeGuarda() throws Exception {
		long hermano = ficha("2017-01-01");
		long delHermano = subida(inscripcion(hermano, e.disciplina, "VERDE"), "NARANJA", "VERDE");
		assertEquals(404, marcar(alumno, "CINTURON", delHermano, tMadre));
		assertEquals(404, marcar(alumno, "CINTURON", 999_999_999L, tMadre));
		assertEquals(0, vistas(alumno));
	}

	// ------------------------------------------------------------------ ver otra vez: 7 días desde la subida

	/** Una subida vista sigue saliendo, con {@code vista: true}, el día de la subida y los 6 siguientes. */
	@Test
	void vistaDentroDeLaVentana_saleConVistaTrue_ySoloParaLaCuentaQueLaVio() throws Exception {
		long subida = subida(inscripcion(alumno, e.disciplina, "VERDE"), "NARANJA", "VERDE", "2026-12-10 12:00:00");
		assertEquals(204, marcar(alumno, "CINTURON", subida, tMadre));

		JsonNode esperado = json.readTree("{\"cumpleanos\":null,\"ascensos\":[{\"id\":" + subida
				+ ",\"deporte\":\"TAEKWONDO\",\"gradoAnterior\":\"NARANJA\",\"gradoNuevo\":\"VERDE\",\"vista\":true}]}");
		assertEquals(esperado, ver(alumno, tMadre));
		JsonNode deLucia = ver(alumno, tLucia).at("/ascensos/0");
		assertEquals(subida, deLucia.get("id").asLong());
		assertEquals(false, deLucia.get("vista").asBoolean(true), "Lucía todavía no la ha visto");

		assertEquals(204, marcar(alumno, "CINTURON", subida, tLucia));
		assertEquals(true, ver(alumno, tLucia).at("/ascensos/0/vista").asBoolean(false));
	}

	@Test
	void vistaFueraDeLaVentana_noSale() throws Exception {
		long subida = subida(inscripcion(alumno, e.disciplina, "VERDE"), "NARANJA", "VERDE", "2026-12-01 12:00:00");
		assertEquals(204, marcar(alumno, "CINTURON", subida, tMadre));
		assertEquals(json.readTree(NADA), ver(alumno, tMadre));
	}

	/**
	 * El día de la subida cuenta en Madrid aunque la JVM vaya en otra zona (UTC en la CI): 00:30 de Madrid del día 8 (primer
	 * día de la ventana) sale; 23:30 de Madrid del día 7 no. Los momentos se calculan desde el instante de Madrid y se
	 * guardan en la zona de la JVM, como los escribe la aplicación.
	 */
	@Test
	void vistaALaMedianocheDeMadrid_cuentaElDiaDeMadrid_seaCualSeaLaZonaDeLaJvm() throws Exception {
		java.time.format.DateTimeFormatter formato = java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
		java.time.ZoneId madrid = java.time.ZoneId.of("Europe/Madrid");
		String primerDia = java.time.ZonedDateTime.of(2026, 12, 8, 0, 30, 0, 0, madrid)
				.withZoneSameInstant(java.time.ZoneId.systemDefault()).toLocalDateTime().format(formato);
		String vispera = java.time.ZonedDateTime.of(2026, 12, 7, 23, 30, 0, 0, madrid)
				.withZoneSameInstant(java.time.ZoneId.systemDefault()).toLocalDateTime().format(formato);

		long dentro = subida(inscripcion(alumno, e.disciplina, "VERDE"), "NARANJA", "VERDE", primerDia);
		assertEquals(204, marcar(alumno, "CINTURON", dentro, tMadre));
		assertEquals(List.of(dentro), ids(ver(alumno, tMadre).get("ascensos")), "00:30 de Madrid del día 8");

		jdbc.update("DELETE FROM celebracion_vista WHERE alumno_id = ?", alumno);
		jdbc.update("UPDATE ascenso_grado SET momento = ? WHERE id = ?", vispera, dentro);
		assertEquals(204, marcar(alumno, "CINTURON", dentro, tMadre));
		assertEquals(json.readTree(NADA), ver(alumno, tMadre), "23:30 de Madrid del día 7");
	}

	/** Sin ver, sale aunque sea antigua, como antes. */
	@Test
	void noVistaAntigua_sigueSaliendoConVistaFalse() throws Exception {
		long subida = subida(inscripcion(alumno, e.disciplina, "VERDE"), "NARANJA", "VERDE", "2025-03-01 12:00:00");
		JsonNode ascensos = ver(alumno, tMadre).get("ascensos");
		assertEquals(List.of(subida), ids(ascensos));
		assertEquals(false, ascensos.at("/0/vista").asBoolean(true));
	}

	/**
	 * Subida el 8 de diciembre: día 1 el 8, día 7 el 14 (hasta las 23:59:59 de Madrid), y el 15 ya no sale. Es por días de
	 * Madrid, no por horas: la hora de la subida no cuenta.
	 */
	@Test
	void limiteDeLaVentana_elDia7SaleYElDia8No() throws Exception {
		long subida = subida(inscripcion(alumno, e.disciplina, "VERDE"), "NARANJA", "VERDE", "2026-12-08 12:00:00");
		assertEquals(204, marcar(alumno, "CINTURON", subida, tMadre));

		hoy("2026-12-08T13:00:00");
		assertEquals(true, ver(alumno, tMadre).at("/ascensos/0/vista").asBoolean(false), "día 1");
		hoy("2026-12-14T00:00:00");
		assertEquals(List.of(subida), ids(ver(alumno, tMadre).get("ascensos")), "día 7, a primera hora");
		hoy("2026-12-14T23:59:59");
		assertEquals(List.of(subida), ids(ver(alumno, tMadre).get("ascensos")), "día 7, a última hora");
		hoy("2026-12-15T00:00:00");
		assertEquals(json.readTree(NADA), ver(alumno, tMadre), "día 8");
		assertEquals(List.of(subida), ids(ver(alumno, tLucia).get("ascensos")), "sin ver sigue saliendo el día 8");
	}

	/** El día cambia a la medianoche de Madrid (el servidor va en UTC). */
	@Test
	void limiteDeLaVentana_conLaMedianocheDeMadrid() throws Exception {
		long subida = subida(inscripcion(alumno, e.disciplina, "VERDE"), "NARANJA", "VERDE", "2026-07-03 12:00:00");
		assertEquals(204, marcar(alumno, "CINTURON", subida, tMadre));
		when(reloj.instant()).thenReturn(Instant.parse("2026-07-09T21:59:59Z"));
		assertEquals(List.of(subida), ids(ver(alumno, tMadre).get("ascensos")));
		when(reloj.instant()).thenReturn(Instant.parse("2026-07-09T22:00:00Z"));
		assertEquals(json.readTree(NADA), ver(alumno, tMadre));
	}

	/** Una vieja vista y una nueva vista del mismo deporte: solo la nueva; al salir de la ventana no vuelve la vieja. */
	@Test
	void unaPorDeporte_conUnaViejaVistaYUnaNueva() throws Exception {
		long taekwondo = inscripcion(alumno, e.disciplina, "VERDE");
		long vieja = subida(taekwondo, "AMARILLO", "VERDE", ANTIGUA);
		assertEquals(204, marcar(alumno, "CINTURON", vieja, tMadre));
		jdbc.update("UPDATE alumno_deporte SET grado_id = ? WHERE id = ?", grados.get("NARANJA"), taekwondo);
		long nueva = subida(taekwondo, "NARANJA", "VERDE", "2026-12-12 12:00:00");
		jdbc.update("UPDATE alumno_deporte SET grado_id = ? WHERE id = ?", grados.get("VERDE"), taekwondo);
		long kick = subida(inscripcion(alumno, kickboxing, "AMARILLO"), "BLANCO", "AMARILLO", "2026-12-11 12:00:00");

		JsonNode ascensos = ver(alumno, tMadre).get("ascensos");
		assertEquals(List.of(nueva, kick), ids(ascensos), "del más antiguo al más nuevo, uno por deporte");
		assertEquals(false, ascensos.at("/0/vista").asBoolean(true));

		assertEquals(204, marcar(alumno, "CINTURON", nueva, tMadre));
		assertEquals(204, marcar(alumno, "CINTURON", kick, tMadre));
		ascensos = ver(alumno, tMadre).get("ascensos");
		assertEquals(List.of(nueva, kick), ids(ascensos), "vistas, pero dentro de la ventana");
		assertEquals(true, ascensos.at("/0/vista").asBoolean(false));
		assertEquals(true, ascensos.at("/1/vista").asBoolean(false));

		hoy("2026-12-18T10:00:00");
		assertEquals(List.of(nueva), ids(ver(alumno, tMadre).get("ascensos")), "la de kickboxing ya salió de la ventana");
		hoy("2026-12-25T10:00:00");
		assertEquals(json.readTree(NADA), ver(alumno, tMadre), "la " + vieja + " no vuelve a salir");
	}

	/** Una anterior sin ver no sale porque la última del deporte esté vista y dentro de la ventana. */
	@Test
	void anteriorSinVer_noSaleNiAlAcabarLaVentanaDeLaUltima() throws Exception {
		long taekwondo = inscripcion(alumno, e.disciplina, "VERDE");
		subida(taekwondo, "AMARILLO", "VERDE", ANTIGUA);
		long ultima = subida(taekwondo, "NARANJA", "VERDE", "2026-12-13 12:00:00");
		assertEquals(204, marcar(alumno, "CINTURON", ultima, tMadre));
		assertEquals(List.of(ultima), ids(ver(alumno, tMadre).get("ascensos")));
		hoy("2026-12-20T10:00:00");
		assertEquals(json.readTree(NADA), ver(alumno, tMadre));
	}

	// ------------------------------------------------------------------ petición mal hecha, repetida y simultánea

	@Test
	void cuerpoIncompletoOTipoDesconocido_400() throws Exception {
		for (String cuerpo : List.of("{}", "{\"tipo\":\"CUMPLEANOS\"}", "{\"clave\":2026}",
				"{\"tipo\":\"SANTO\",\"clave\":2026}", "{\"tipo\":\"CINTURON\",\"clave\":\"x\"}", "")) {
			assertEquals(400, estado(post(ruta(alumno) + "/vistas").contentType(MediaType.APPLICATION_JSON).content(cuerpo),
					tMadre), cuerpo);
		}
	}

	@Test
	void repetirla_204_yUnaSolaFila() throws Exception {
		alumno = ficha("2015-12-14");
		long subida = subida(inscripcion(alumno, e.disciplina, "VERDE"), "NARANJA", "VERDE");
		for (int i = 0; i < 2; i++) {
			assertEquals(204, marcar(alumno, "CUMPLEANOS", 2026, tMadre));
			assertEquals(204, marcar(alumno, "CINTURON", subida, tMadre));
		}
		assertEquals(2, vistas(alumno));
		Map<String, Object> fila = jdbc.queryForMap("SELECT * FROM celebracion_vista WHERE alumno_id = ? AND tipo = 'CINTURON'",
				alumno);
		assertEquals(e.org, fila.get("organizacion_id"));
		assertEquals(madre, fila.get("usuario_id"));
		assertEquals(subida, fila.get("ascenso_id"));
	}

	/** Dos dispositivos a la vez, la misma cuenta y las dos cuentas: ningún 500 y una fila por cuenta. */
	@Test
	void marcarlaALaVez_204_yUnaFilaPorCuenta() throws Exception {
		for (int vuelta = 0; vuelta < Integer.getInteger("cruces.vueltas.a-la-vez", 5); vuelta++) {
			long ficha = ficha("2015-12-14");
			long subida = subida(inscripcion(ficha, e.disciplina, "VERDE"), "NARANJA", "VERDE");
			assertEquals(List.of(204, 204, 204, 204, 204, 204), aLaVez(List.of(vista(ficha, "CINTURON", subida, tMadre),
					vista(ficha, "CINTURON", subida, tMadre), vista(ficha, "CINTURON", subida, tLucia),
					vista(ficha, "CUMPLEANOS", 2026, tMadre), vista(ficha, "CUMPLEANOS", 2026, tMadre),
					vista(ficha, "CUMPLEANOS", 2026, tLucia))));
			assertEquals(4, vistas(ficha));
		}
	}

	/** Si al alumno lo anonimizan mientras la cuenta marca, no queda nada suyo: la petición espera y responde 409. */
	@Test
	void anonimizadoMientrasSeMarca_409_yNoQuedaNada() throws Exception {
		alumno = ficha("2015-12-14");
		ExecutorService hilo = Executors.newSingleThreadExecutor();
		try (Connection otraConexion = dataSource.getConnection(); Statement s = otraConexion.createStatement()) {
			otraConexion.setAutoCommit(false);
			s.executeUpdate("UPDATE alumno SET anonimizado_en = NOW() WHERE id = " + alumno);
			Future<Integer> marca = hilo.submit(() -> marcar(alumno, "CUMPLEANOS", 2026, tMadre));
			EsperaDeBloqueo.deTransacciones(1, marca);
			otraConexion.commit();
			otraConexion.setAutoCommit(true);
			assertEquals(409, marca.get(30, TimeUnit.SECONDS));
		} finally {
			hilo.shutdownNow();
		}
		assertEquals(0, vistas(alumno));
	}

	// ------------------------------------------------------------------ quién

	/** Como marcar el reto: solo una cuenta vinculada a la ficha. La gestión sin vínculo, 403. */
	@Test
	void sinVinculo_403_enLasDosRutas() throws Exception {
		alumno = ficha("2015-12-14");
		Map<String, String> sinVinculo = Map.of("otra familia", tOtraFamilia, "familia de otra escuela",
				tFamiliaDeOtraEscuela, "gestor", tGestor, "responsable de sede", tResponsable);
		for (Map.Entry<String, String> caso : sinVinculo.entrySet()) {
			MvcResult r = peticion(get(ruta(alumno)), caso.getValue());
			assertEquals(403, r.getResponse().getStatus(), caso.getKey());
			assertTrue(cuerpo(r).contains("Acceso denegado"), caso.getKey());
			assertEquals(403, marcar(alumno, "CUMPLEANOS", 2026, caso.getValue()), caso.getKey());
		}
		assertEquals(403, estado(get(ruta(999_999_999L)), tMadre), "una ficha que no existe");
		assertEquals(0, vistas(alumno));
	}

	@Test
	void sinSesion_noEntra() throws Exception {
		int sinSesion = mvc.perform(get("/api/auth/user/alumnos")).andReturn().getResponse().getStatus();
		assertEquals(sinSesion, mvc.perform(get(ruta(alumno))).andReturn().getResponse().getStatus());
		assertEquals(sinSesion, mvc.perform(vista(alumno, "CUMPLEANOS", 2026, null)).andReturn().getResponse().getStatus());
	}

	/** Un gestor que además es padre celebra lo de su hijo. */
	@Test
	void gestorVinculado_siEntra() throws Exception {
		vincular(e.gestor, alumno, "TUTOR");
		assertEquals(json.readTree(NADA), ver(alumno, tGestor));
	}

	/** A un alumno de baja su familia no entra por ninguna ruta de su ficha; tampoco por esta. */
	@Test
	void alumnoDeBaja_403_comoElRestoDeRutas() throws Exception {
		alumno = ficha("2015-12-14");
		jdbc.update("UPDATE alumno SET activo = 0 WHERE id = ?", alumno);
		assertEquals(403, estado(get("/api/alumnos/" + alumno + "/reto-diario"), tMadre));
		assertEquals(403, estado(get(ruta(alumno)), tMadre));
		assertEquals(403, marcar(alumno, "CUMPLEANOS", 2026, tMadre));
	}

	/** Anonimizar quita los vínculos: la familia deja de entrar. Al escribir responde antes el aviso común, 409. */
	@Test
	void alumnoAnonimizado_403_yAlMarcar409() throws Exception {
		alumno = ficha("2015-12-14");
		jdbc.update("DELETE FROM usuario_alumno WHERE alumno_id = ?", alumno);
		jdbc.update("UPDATE alumno SET anonimizado_en = NOW(), activo = 0 WHERE id = ?", alumno);
		assertEquals(403, estado(get(ruta(alumno)), tMadre));
		assertEquals(409, marcar(alumno, "CUMPLEANOS", 2026, tMadre));
		assertEquals(0, vistas(alumno));
	}

	// ------------------------------------------------------------------ utilidades

	private void relojReal() {
		when(reloj.instant()).thenAnswer(i -> Instant.now());
		when(reloj.getZone()).thenReturn(ValidacionRelojConfig.ZONA);
	}

	/** Hora de Madrid. */
	private void hoy(String ahora) {
		when(reloj.instant()).thenReturn(LocalDateTime.parse(ahora).atZone(ValidacionRelojConfig.ZONA).toInstant());
		when(reloj.getZone()).thenReturn(ValidacionRelojConfig.ZONA);
	}

	/** Un alumno sin deportes, con su madre y su propia cuenta. */
	private long ficha(String nacimiento) {
		long id = e.alumno("CELEBRA" + (++numero) + e.marca, e.sA, true);
		jdbc.update("UPDATE alumno SET fecha_nacimiento = ? WHERE id = ?", nacimiento, id);
		vincular(madre, id, "TUTOR");
		vincular(lucia, id, "PROPIO");
		return id;
	}

	private void vincular(long usuario, long ficha, String relacion) {
		jdbc.update("""
				INSERT INTO usuario_alumno (usuario_id, alumno_id, organizacion_id, relacion, origen)
				VALUES (?, ?, ?, ?, 'MANUAL')""", usuario, ficha, e.org, relacion);
	}

	private long inscripcion(long ficha, long disciplina, String grado) {
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, alumno_id, competidor, principal, tiene_licencia,
				  organizacion_id, fecha_alta, fecha_alta_inicial, disciplina_id, grado_id, fecha_grado)
				VALUES (TRUE, 0, ?, 0, 1, 0, ?, '2023-09-01', '2023-09-01', ?, ?, '2026-12-01')""", ficha, e.org, disciplina,
				grados.get(grado));
		return jdbc.queryForObject("SELECT MAX(id) FROM alumno_deporte WHERE alumno_id = ?", Long.class, ficha);
	}

	/** Una subida antigua, fuera de la ventana de «ver otra vez»: solo sale mientras esa cuenta no la vea. */
	private long subida(long inscripcion, String anterior, String nuevo) {
		return subida(inscripcion, anterior, nuevo, ANTIGUA);
	}

	/** {@code momento} a mediodía: así la zona de la JVM (Madrid en local, UTC en la CI) no cambia el día. */
	private long subida(long inscripcion, String anterior, String nuevo, String momento) {
		jdbc.update("""
				INSERT INTO ascenso_grado (organizacion_id, alumno_deporte_id, grado_anterior_id, grado_nuevo_id, momento)
				VALUES (?, ?, ?, ?, ?)""", e.org, inscripcion, anterior == null ? null : grados.get(anterior),
				grados.get(nuevo), momento);
		return jdbc.queryForObject("SELECT MAX(id) FROM ascenso_grado WHERE alumno_deporte_id = ?", Long.class, inscripcion);
	}

	private int vistas(long ficha) {
		return jdbc.queryForObject("SELECT COUNT(*) FROM celebracion_vista WHERE alumno_id = ?", Integer.class, ficha);
	}

	private static String ruta(long ficha) {
		return "/api/auth/user/alumnos/" + ficha + "/celebraciones";
	}

	private JsonNode ver(long ficha, String token) throws Exception {
		MvcResult r = peticion(get(ruta(ficha)), token);
		assertEquals(200, r.getResponse().getStatus(), cuerpo(r));
		return json.readTree(cuerpo(r));
	}

	private static MockHttpServletRequestBuilder vista(long ficha, String tipo, long clave, String token) {
		MockHttpServletRequestBuilder p = post(ruta(ficha) + "/vistas").contentType(MediaType.APPLICATION_JSON)
				.content("{\"tipo\":\"" + tipo + "\",\"clave\":" + clave + "}");
		return token == null ? p : p.cookie(new Cookie("jwt", token));
	}

	private int marcar(long ficha, String tipo, long clave, String token) throws Exception {
		MvcResult r = mvc.perform(vista(ficha, tipo, clave, token)).andReturn();
		if (r.getResponse().getStatus() == 204) {
			assertEquals("", cuerpo(r));
		}
		return r.getResponse().getStatus();
	}

	private int estado(MockHttpServletRequestBuilder req, String token) throws Exception {
		return peticion(req, token).getResponse().getStatus();
	}

	private MvcResult peticion(MockHttpServletRequestBuilder req, String token) throws Exception {
		return mvc.perform(req.cookie(new Cookie("jwt", token))).andReturn();
	}

	private static String cuerpo(MvcResult r) throws Exception {
		return r.getResponse().getContentAsString(StandardCharsets.UTF_8);
	}

	private static List<Long> ids(JsonNode ascensos) {
		List<Long> ids = new ArrayList<>();
		ascensos.forEach(a -> ids.add(a.get("id").asLong()));
		return ids;
	}

	private List<Integer> aLaVez(List<MockHttpServletRequestBuilder> peticiones) throws Exception {
		ExecutorService hilos = Executors.newFixedThreadPool(peticiones.size());
		CyclicBarrier salida = new CyclicBarrier(peticiones.size());
		try {
			List<Future<Integer>> futuros = new ArrayList<>();
			for (MockHttpServletRequestBuilder p : peticiones) {
				futuros.add(hilos.submit(() -> {
					salida.await(10, TimeUnit.SECONDS);
					return mvc.perform(p).andReturn().getResponse().getStatus();
				}));
			}
			List<Integer> estados = new ArrayList<>();
			for (Future<Integer> f : futuros) {
				estados.add(f.get(60, TimeUnit.SECONDS));
			}
			return estados;
		} finally {
			hilos.shutdownNow();
		}
	}
}
