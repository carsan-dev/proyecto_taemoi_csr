package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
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
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.support.TransactionTemplate;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.config.ValidacionRelojConfig;
import com.taemoi.project.dtos.response.GrupoConAlumnosDTO;
import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.AlumnoDeporteRepository;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.JwtService;
import com.taemoi.project.services.RallasService;

import jakarta.servlet.http.Cookie;

/**
 * Rallas hacia el examen (decisiones 510, 511 y 513) contra MySQL: pasos y límites, apto desde la hoja, reglas de quién
 * las cambia (titular, ayudante, responsable de sede, gestión, otra escuela), cuándo no se usan (disciplina apagada,
 * sin grado, PUM y DAN), cambio de grado, registro de acciones, concurrencia, configuración y lectura en pasar lista,
 * Mis grupos, el listado de gestión y alumnos por tipo. «Hoy» es el lunes 26/10/2026 a las 20:30 ({@code Clock}
 * simulado, como {@code AsistenciaIntegrationTest}, para compartir contexto).
 *
 * <p>Escuela sintética ({@link EscuelaConSedesDePrueba}) con un sistema de grados propio y otra para el aislamiento;
 * cada test crea sus alumnos. Datos inventados.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class RallasIntegrationTest extends MySqlIntegrationTest {

	private static final String LUNES = "2026-10-26";

	@Autowired MockMvc mvc;
	@Autowired ObjectMapper json;
	@Autowired JdbcTemplate jdbc;
	@Autowired JwtService jwtService;
	@Autowired UsuarioRepository usuarios;
	@Autowired GrupoService grupoService;
	@Autowired AlumnoDeporteRepository inscripciones;
	@Autowired TransactionTemplate tx;
	@Autowired DataSource dataSource;

	@MockitoBean JavaMailSender mailSender;
	@MockitoBean Clock reloj;

	EscuelaConSedesDePrueba e;
	EscuelaConSedesDePrueba otra;
	long gBlanco, gAmarillo, gRojo, gPum, gDan, kickboxing, grupoKb;
	long pExamenRojo, pMensualidad;
	long titular, ayudante, titularB, propietario, propietarioOtra, titularOtra, familia;
	String tTitular, tAyudante, tTitularB, tGestor, tPropietario, tResp, tPropietarioOtra, tGestorOtra, tTitularOtra,
			tFamilia, tRespA;

	@BeforeAll
	void preparar() throws Exception {
		e = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-rallas");
		otra = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-rallas-otra");
		e.crearResponsablesSolos(usuarios);
		long sistema = sistemaDeGrados(e);
		sistemaDeGrados(otra);
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden, deporte_id)
				VALUES (?, 'KICKBOXING', 'Kickboxing IT', ?, 14, 2, (SELECT id FROM deporte WHERE codigo = 'KICKBOXING'))""", e.org, sistema);
		kickboxing = jdbc.queryForObject(
				"SELECT id FROM disciplina WHERE organizacion_id = ? AND codigo = 'KICKBOXING'", Long.class, e.org);
		grupoKb = grupo(e, "IT rayas KB " + e.marca, "KICKBOXING", e.sA);
		// Examen que concede ROJO (el pase de AMARILLO) y una mensualidad, que no concede grado.
		jdbc.update("""
				INSERT INTO producto (concepto, precio, codigo, tipo, grado_id, organizacion_id)
				VALUES ('EXAMEN ROJO RAYAS', 25.0, 'EXAMEN_ROJO', 'EXAMEN', ?, ?)""", gRojo, e.org);
		pExamenRojo = jdbc.queryForObject("SELECT id FROM producto WHERE organizacion_id = ? AND codigo = 'EXAMEN_ROJO'",
				Long.class, e.org);
		jdbc.update("INSERT INTO producto (concepto, precio, organizacion_id) VALUES ('MENSUALIDAD RAYAS', 30.0, ?)",
				e.org);
		pMensualidad = jdbc.queryForObject("SELECT MAX(id) FROM producto WHERE organizacion_id = ?", Long.class, e.org);

		titular = soloProfesor(e, "titular");
		asignar(e, titular, e.gA, "TITULAR");
		asignar(e, titular, grupoKb, "TITULAR");
		ayudante = soloProfesor(e, "ayudante");
		asignar(e, ayudante, e.gA, "AYUDANTE");
		titularB = soloProfesor(e, "titularb");
		asignar(e, titularB, e.gB, "TITULAR");
		propietario = e.cuenta(usuarios, "propietario");
		membresia(e, propietario, "PROPIETARIO");
		propietarioOtra = otra.cuenta(usuarios, "propietario");
		membresia(otra, propietarioOtra, "PROPIETARIO");
		titularOtra = soloProfesor(otra, "titular");
		asignar(otra, titularOtra, otra.gA, "TITULAR");
		familia = e.cuentaFamilia(usuarios, "familia");

		tTitular = e.token(jwtService, usuarios, titular);
		tAyudante = e.token(jwtService, usuarios, ayudante);
		tTitularB = e.token(jwtService, usuarios, titularB);
		tGestor = e.token(jwtService, usuarios, e.gestor);
		tPropietario = e.token(jwtService, usuarios, propietario);
		tResp = e.token(jwtService, usuarios, e.respSoloA);
		tPropietarioOtra = otra.token(jwtService, usuarios, propietarioOtra);
		tGestorOtra = otra.token(jwtService, usuarios, otra.gestor);
		tTitularOtra = otra.token(jwtService, usuarios, titularOtra);
		tFamilia = e.token(jwtService, usuarios, familia);
		tRespA = e.token(jwtService, usuarios, e.respA);

		// Taekwondo con rallas en las dos escuelas (por la ruta del propietario); kickboxing, apagado.
		leer(configurar("{\"TAEKWONDO\":true}"), tPropietario, 200);
		leer(configurar("{\"TAEKWONDO\":true}"), tPropietarioOtra, 200);
	}

	@BeforeEach
	void lunesPorLaNoche() {
		ahora("2026-10-26T20:30:00");
		when(reloj.getZone()).thenReturn(ValidacionRelojConfig.ZONA);
	}

	@AfterEach
	void sinFugas() {
		assertFalse(TenantContext.get() != null, "El test dejó una organización fijada en el hilo");
		SecurityContextHolder.clearContext();
	}

	// ------------------------------------------------------------------ pasos y límites

	@Test
	void titular_daYQuitaPasos_yDevuelveElValorNuevo() throws Exception {
		long a = alumno("PASOS", e.gA, gAmarillo);
		JsonNode r = leer(paso(prof(e.gA, a), 1), tTitular, 200);
		assertEquals(Set.of("alumnoId", "deporte", "mediasRallas", "aptoParaExamen", "pasesBorrados",
				"convocatoriasSalidas"), campos(r));
		assertEquals(0, r.get("pasesBorrados").size());
		assertEquals(0, r.get("convocatoriasSalidas").size());
		assertEquals(a, r.get("alumnoId").asLong());
		assertEquals("TAEKWONDO", r.get("deporte").asText());
		assertEquals(1, r.get("mediasRallas").asInt());
		assertFalse(r.get("aptoParaExamen").asBoolean());
		assertEquals(3, leer(paso(prof(e.gA, a), 2), tTitular, 200).get("mediasRallas").asInt());
		assertEquals(2, leer(paso(prof(e.gA, a), -1), tTitular, 200).get("mediasRallas").asInt());
		assertEquals(0, leer(paso(prof(e.gA, a), -2), tTitular, 200).get("mediasRallas").asInt());
		assertEquals(0, medias(a));
	}

	@Test
	void limites_seRechazan_nuncaSeRecortan() throws Exception {
		long a = alumno("LIMITES", e.gA, gAmarillo);
		MvcResult r = peticion(paso(prof(e.gA, a), -1), tTitular);
		assertEquals(409, r.getResponse().getStatus());
		assertEquals(RallasService.NO_HAY_TANTAS, mensaje(r));
		assertEquals(0, medias(a));

		fijar(a, 1);
		assertEquals(409, estado(paso(prof(e.gA, a), -2), tTitular), "−2 con 1");
		assertEquals(1, medias(a));
		assertEquals(0, leer(paso(prof(e.gA, a), -1), tTitular, 200).get("mediasRallas").asInt());

		fijar(a, 9);
		r = peticion(paso(prof(e.gA, a), 2), tTitular);
		assertEquals(409, r.getResponse().getStatus(), "+2 con 9");
		assertEquals(RallasService.NO_CABEN, mensaje(r));
		assertEquals(9, medias(a));
		assertEquals(10, leer(paso(prof(e.gA, a), 1), tTitular, 200).get("mediasRallas").asInt());
		assertEquals(409, estado(paso(prof(e.gA, a), 1), tTitular), "+1 con 10");
		assertEquals(409, estado(paso(prof(e.gA, a), 2), tTitular), "+2 con 10");
		assertEquals(10, medias(a));
		assertEquals(8, leer(paso(prof(e.gA, a), -2), tTitular, 200).get("mediasRallas").asInt(),
				"desde 10 sin apto ni pendientes: sin confirmar");
		assertTrue(registroDe(a).stream().noneMatch(s -> s.startsWith("RALLAS APTO_QUITADO")));
	}

	@Test
	void pasoNoValido_400_sinCambiarNada() throws Exception {
		long a = alumno("PASONOVALIDO", e.gA, gAmarillo);
		fijar(a, 4);
		for (String cuerpo : List.of("{\"paso\":0}", "{\"paso\":3}", "{\"paso\":-3}", "{\"paso\":10}", "{}",
				"{\"paso\":null}")) {
			MvcResult r = peticion(post(prof(e.gA, a)).contentType(MediaType.APPLICATION_JSON).content(cuerpo), tTitular);
			assertEquals(400, r.getResponse().getStatus(), cuerpo);
			assertEquals(RallasService.PASO_NO_VALIDO, mensaje(r), cuerpo);
		}
		assertEquals(400, estado(post(prof(e.gA, a)), tTitular), "sin cuerpo");
		assertEquals(4, medias(a));
		assertTrue(registroDe(a).isEmpty());
	}

	@Test
	void blancoLleva_sinGradoPumYDanNo_yConservanLoGuardado() throws Exception {
		long blanco = alumno("BLANCO", e.gA, gBlanco);
		assertEquals(1, leer(paso(prof(e.gA, blanco), 1), tTitular, 200).get("mediasRallas").asInt());

		long sinGrado = alumno("SINGRADO", e.gA, null);
		MvcResult r = peticion(paso(prof(e.gA, sinGrado), 1), tTitular);
		assertEquals(409, r.getResponse().getStatus());
		assertEquals(RallasService.SIN_GRADO, mensaje(r));
		assertEquals(0, medias(sinGrado));

		for (long grado : List.of(gPum, gDan)) {
			long a = alumno("PUMDAN" + grado, e.gA, grado);
			fijar(a, 4);
			r = peticion(paso(prof(e.gA, a), 1), tTitular);
			assertEquals(409, r.getResponse().getStatus());
			assertEquals(RallasService.GRADO_SIN_RALLAS, mensaje(r));
			assertEquals(409, estado(post(prof(e.gA, a) + "/apto"), tTitular));
			assertEquals(4, medias(a), "se conservan, ocultas");
			assertFalse(apto(a));
		}
	}

	@Test
	void alumnoFueraDelGrupoODeBaja_404() throws Exception {
		long deB = alumno("DEB", e.gB, gAmarillo);
		MvcResult r = peticion(paso(gest(e.gA, deB), 1), tGestor);
		assertEquals(404, r.getResponse().getStatus());
		assertEquals(RallasService.ALUMNO_NO_ES_DEL_GRUPO, mensaje(r));
		long deBaja = alumno("DEBAJA", e.gA, gAmarillo);
		jdbc.update("UPDATE alumno SET activo = FALSE WHERE id = ?", deBaja);
		assertEquals(404, estado(paso(prof(e.gA, deBaja), 1), tTitular));
		assertEquals(404, estado(paso(gest(e.gA, 999999999L), 1), tGestor));
		assertEquals(0, medias(deB));
		assertEquals(0, medias(deBaja));
	}

	// ------------------------------------------------------------------ permisos

	@Test
	void ayudante_soloVe_403_sinCambiarNada() throws Exception {
		long a = alumno("AYUDANTE", e.gA, gAmarillo);
		fijar(a, 10);
		MvcResult r = peticion(paso(prof(e.gA, a), 1), tAyudante);
		assertEquals(403, r.getResponse().getStatus());
		assertEquals(RallasService.SOLO_TITULAR, mensaje(r));
		assertEquals(403, estado(paso(prof(e.gA, a), -1), tAyudante));
		r = peticion(post(prof(e.gA, a) + "/apto"), tAyudante);
		assertEquals(403, r.getResponse().getStatus());
		assertEquals(RallasService.SOLO_TITULAR, mensaje(r));
		assertEquals(10, medias(a));
		assertFalse(apto(a));
		assertTrue(registroDe(a).isEmpty());
	}

	@Test
	void cadaRol_porSuRuta() throws Exception {
		long a = alumno("ROLES", e.gA, gAmarillo);
		assertEquals(1, leer(paso(gest(e.gA, a), 1), tPropietario, 200).get("mediasRallas").asInt(), "propietario");
		assertEquals(2, leer(paso(gest(e.gA, a), 1), tGestor, 200).get("mediasRallas").asInt(), "gestor");
		assertEquals(3, leer(paso(gest(e.gA, a), 1), tResp, 200).get("mediasRallas").asInt(), "responsable de su sede");
		assertEquals(4, leer(paso(prof(e.gA, a), 1), tTitular, 200).get("mediasRallas").asInt(), "titular");

		// Responsable de otra sede, titular de otro grupo, sesión solo-profesor por gestión, gestión por la del profesor.
		long deB = alumno("ROLESB", e.gB, gAmarillo);
		assertEquals(403, estado(paso(gest(e.gB, deB), 1), tResp), "otra sede");
		assertEquals(403, estado(paso(prof(e.gA, a), 1), tTitularB), "no es su grupo");
		assertEquals(403, estado(paso(gest(e.gA, a), 1), tTitular), "solo-profesor por gestión");
		assertEquals(403, estado(paso(prof(e.gA, a), 1), tPropietario), "sin PROFESOR por la del profesor");
		assertEquals(403, estado(paso(prof(e.gB, deB), 1), tTitular), "titular de gA en gB");
		assertEquals(1, leer(paso(prof(e.gB, deB), 1), tTitularB, 200).get("mediasRallas").asInt(), "el titular de gB");
		assertEquals(4, medias(a));
	}

	@Test
	void otraEscuela_niLeeNiCambia() throws Exception {
		long a = alumno("OTRAESC", e.gA, gAmarillo);
		fijar(a, 5);
		assertEquals(404, estado(paso(gest(e.gA, a), 1), tGestorOtra), "gestor de otra: el grupo no existe en su escuela");
		assertEquals(404, estado(post(gest(e.gA, a) + "/apto"), tGestorOtra));
		assertEquals(403, estado(paso(prof(e.gA, a), 1), tTitularOtra), "profesor de otra: no es su grupo");
		// Un alumno de otra escuela bajo un grupo propio tampoco existe.
		assertEquals(404, estado(paso(gest(e.gA, otra.aA), 1), tGestor));
		assertEquals(5, medias(a));
		assertEquals(404, estado(get("/api/grupos/" + e.gA + "/clases/" + e.tA + "/" + LUNES), tGestorOtra));

		// Configuración: cada propietario ve y cambia solo la suya.
		JsonNode suya = leer(get("/api/admin/configuracion/rallas"), tPropietarioOtra, 200);
		assertFalse(suya.toString().contains("Kickboxing IT"), "no ve las disciplinas de la otra escuela");
		assertEquals(400, estado(configurar("{\"KICKBOXING\":true}"), tPropietarioOtra), "su escuela no tiene KICKBOXING");
		assertFalse(activa(kickboxing));
		leer(configurar("{\"TAEKWONDO\":false}"), tPropietarioOtra, 200);
		assertTrue(activa(e.disciplina), "la de la escuela e no cambia");
		leer(configurar("{\"TAEKWONDO\":true}"), tPropietarioOtra, 200);
	}

	// ------------------------------------------------------------------ disciplina apagada y configuración

	@Test
	void disciplinaDesactivada_rechazaYConserva_yVuelveAlReactivar() throws Exception {
		long a = alumno("KB", grupoKb, gAmarillo, kickboxing);
		fijar(a, kickboxing, 6);
		MvcResult r = peticion(paso(prof(grupoKb, a), 1), tTitular);
		assertEquals(409, r.getResponse().getStatus());
		assertEquals(RallasService.DESACTIVADAS, mensaje(r));
		JsonNode kb = deporteDe(leer(get("/api/profesor/grupos/" + grupoKb + "/alumnos"), tTitular, 200), a, "KICKBOXING");
		assertTrue(kb.get("mediasRallas").isNull(), "oculta");
		assertFalse(kb.get("aplicaRallas").asBoolean());

		try {
			JsonNode lista = leer(configurar("{\"KICKBOXING\":true}"), tPropietario, 200);
			assertTrue(disciplina(lista, "KICKBOXING").get("activas").asBoolean());
			kb = deporteDe(leer(get("/api/profesor/grupos/" + grupoKb + "/alumnos"), tTitular, 200), a, "KICKBOXING");
			assertEquals(6, kb.get("mediasRallas").asInt(), "vuelve tal cual");
			assertEquals(7, leer(paso(prof(grupoKb, a), 1), tTitular, 200).get("mediasRallas").asInt());

			lista = leer(configurar("{\"KICKBOXING\":false}"), tPropietario, 200);
			assertFalse(disciplina(lista, "KICKBOXING").get("activas").asBoolean());
			assertEquals(409, estado(paso(prof(grupoKb, a), 1), tTitular));
			assertEquals(7, medias(a, kickboxing), "desactivar no borra");
		} finally {
			jdbc.update("UPDATE disciplina SET rallas_activas = FALSE WHERE id = ?", kickboxing);
		}
		List<String> resumenes = jdbc.queryForList("""
				SELECT resumen FROM auditoria_evento WHERE modulo = 'rallas' AND recurso_id = ? ORDER BY id""",
				String.class, kickboxing);
		assertEquals(List.of("RALLAS ACTIVADAS disciplina=#" + kickboxing, "RALLAS DESACTIVADAS disciplina=#" + kickboxing),
				resumenes);
	}

	@Test
	void configuracion_soloElPropietario_yValidaTodoONada() throws Exception {
		JsonNode lista = leer(get("/api/admin/configuracion/rallas"), tPropietario, 200);
		assertEquals(Set.of("deporte", "nombre", "activas"), campos(lista.get(0)));
		assertTrue(disciplina(lista, "TAEKWONDO").get("activas").asBoolean());
		assertFalse(disciplina(lista, "KICKBOXING").get("activas").asBoolean());
		for (String token : List.of(tGestor, tResp, tTitular)) {
			assertEquals(403, estado(get("/api/admin/configuracion/rallas"), token));
			assertEquals(403, estado(configurar("{\"KICKBOXING\":true}"), token));
		}
		for (String cuerpo : List.of("{}", "{\"NO_EXISTE\":true}", "{\"KICKBOXING\":true,\"NO_EXISTE\":true}",
				"{\"KICKBOXING\":null}")) {
			assertEquals(400, estado(configurar(cuerpo), tPropietario), cuerpo);
		}
		assertFalse(activa(kickboxing), "todo o nada");
		// Sin cambios reales: sin registro.
		long antes = registroConfiguracion();
		leer(configurar("{\"TAEKWONDO\":true}"), tPropietario, 200);
		assertEquals(antes, registroConfiguracion());
	}

	@Test
	void porDefecto_unaDisciplinaNuevaNoLasTiene() throws Exception {
		assertFalse(activa(kickboxing));
		assertTrue(jdbc.queryForList("SELECT rallas_activas FROM disciplina WHERE organizacion_id = ? AND codigo <> 'TAEKWONDO'",
				Boolean.class, e.org).stream().noneMatch(Boolean.TRUE::equals));
	}

	// ------------------------------------------------------------------ apto desde la hoja

	@Test
	void marcarApto_soloCon10_yAtomico() throws Exception {
		long a = alumno("APTO", e.gA, gAmarillo);
		fijar(a, 9);
		MvcResult r = peticion(post(prof(e.gA, a) + "/apto"), tTitular);
		assertEquals(409, r.getResponse().getStatus());
		assertEquals(RallasService.SOLO_CON_CINCO, mensaje(r));
		assertEquals(9, medias(a));
		assertFalse(apto(a));

		fijar(a, 10);
		JsonNode ok = leer(post(prof(e.gA, a) + "/apto"), tTitular, 200);
		assertEquals(10, ok.get("mediasRallas").asInt(), "las rayas se quedan en 10");
		assertTrue(ok.get("aptoParaExamen").asBoolean());
		assertEquals(10, medias(a));
		assertTrue(apto(a));
		assertEquals(1, registroDe(a).stream().filter(s -> s.startsWith("RALLAS APTO_DESDE_HOJA alumno=#" + a)).count());

		// Otra vez: 200 idempotente, sin cambiar nada ni registrar.
		JsonNode otraVez = leer(post(prof(e.gA, a) + "/apto"), tTitular, 200);
		assertEquals(10, otraVez.get("mediasRallas").asInt());
		assertTrue(otraVez.get("aptoParaExamen").asBoolean());
		assertEquals(10, medias(a));
		assertEquals(1, registroDe(a).stream().filter(s -> s.startsWith("RALLAS APTO_DESDE_HOJA")).count());

		long porGestion = alumno("APTOGEST", e.gA, gAmarillo);
		fijar(porGestion, 10);
		assertTrue(leer(post(gest(e.gA, porGestion) + "/apto"), tResp, 200).get("aptoParaExamen").asBoolean());
		assertEquals(10, medias(porGestion));
	}

	@Test
	void aptoPorOtraVia_noTocaLasRallas() throws Exception {
		long a = alumno("APTOOTRA", e.gA, gAmarillo);
		fijar(a, 6);
		assertEquals(200, estado(put("/api/profesor/alumnos/" + a + "/deportes/TAEKWONDO/apto")
				.contentType(MediaType.APPLICATION_JSON).content("{\"aptoParaExamen\":true}"), tTitular));
		assertTrue(apto(a));
		assertEquals(6, medias(a));
	}

	/**
	 * Otra ruta carga la inscripción, a la vez cambia un paso (aquí por jdbc) y luego guarda la entidad que tenía
	 * cargada, incluso con otras medias en memoria: queda el valor de la sentencia, porque la columna no se escribe
	 * desde la entidad ({@code updatable = false}).
	 */
	@Test
	void guardarLaInscripcionCargadaAntes_noPisaUnPasoDadoALaVez() {
		long a = alumno("PASOALAVEZ", e.gA, gAmarillo);
		fijar(a, 6);
		long ad = alumnoDeporte(a, e.disciplina);
		TenantContext.ejecutarCon(e.org, () -> tx.executeWithoutResult(s -> {
			AlumnoDeporte cargada = inscripciones.findById(ad).orElseThrow();
			assertEquals(6, cargada.getMediasRallas());
			jdbc.update("UPDATE alumno_deporte SET medias_rallas = 3 WHERE id = ?", ad);
			cargada.reflejarMediasRallas(0);
			cargada.setCuantiaTarifa(41.5);
			inscripciones.saveAndFlush(cargada);
		}));
		assertEquals(3, medias(a));
		assertEquals(41.5, cuantia(ad), "la otra ruta sí guarda lo suyo");
	}

	/**
	 * «Apto desde la hoja» mientras otra ruta tiene la inscripción cargada (apto = false) y después la guarda por otro
	 * campo: el apto de la hoja no se pierde (la entidad solo escribe las columnas que cambió, {@code @DynamicUpdate}).
	 */
	@Test
	void aptoDesdeLaHoja_noLoPisaGuardarLaInscripcionCargadaAntes() {
		long a = alumno("APTOALAVEZ", e.gA, gAmarillo);
		fijar(a, 10);
		long ad = alumnoDeporte(a, e.disciplina);
		TenantContext.ejecutarCon(e.org, () -> tx.executeWithoutResult(s -> {
			AlumnoDeporte cargada = inscripciones.findById(ad).orElseThrow();
			assertFalse(cargada.getAptoParaExamen());
			// La misma sentencia que POST .../rallas/apto.
			assertEquals(1, inscripciones.marcarAptoConRallasCompletas(ad, e.org, gAmarillo));
			cargada.setCuantiaTarifa(42.5);
			inscripciones.saveAndFlush(cargada);
		}));
		assertTrue(apto(a), "el apto de la hoja sigue");
		assertEquals(10, medias(a));
		assertEquals(42.5, cuantia(ad), "la otra ruta sí guarda lo suyo");
	}

	/**
	 * Fase 3 de la web de Moiskimdo (05/12/2026, revierte la decisión 513 j): la familia ve las rallas de sus propios
	 * alumnos en {@code GET /api/alumnos/{id}/deportes}, igual que el panel: {@code mediasRallas} y {@code aplicaRallas}
	 * con valor cuando se usan y a {@code null} / {@code false} donde ya lo estaban (disciplina apagada, PUM, DAN, sin
	 * grado). Una cuenta familia + responsable de sede con un alumno propio fuera de sus sedes, igual. Ninguna cuenta
	 * familia ve las de un alumno ajeno ni las de otra escuela (403, como siempre).
	 */
	@Test
	void familia_recibeLasRallasDeSusAlumnos_comoElPanel() throws Exception {
		long a = alumno("FAMILIA", e.gA, gAmarillo);
		fijar(a, 3);
		vincular(familia, a);

		JsonNode comoFamilia = leer(get("/api/alumnos/" + a + "/deportes"), tFamilia, 200);
		assertEquals(1, comoFamilia.size());
		assertEquals(3, comoFamilia.get(0).get("mediasRallas").asInt(), comoFamilia.toString());
		assertTrue(comoFamilia.get(0).get("aplicaRallas").asBoolean(), comoFamilia.toString());
		assertEquals("TAEKWONDO", comoFamilia.get(0).get("deporte").asText(), "el resto sigue igual");
		assertEquals("AMARILLO", comoFamilia.get(0).get("grado").asText());

		// Cuenta mixta familia + responsable de sede: su alumno propio (sin sede) lo ve como familia, también con rallas.
		inscribir(e.propioA, gAmarillo, e.disciplina);
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 4 WHERE alumno_id = ?", e.propioA);
		JsonNode propio = leer(get("/api/alumnos/" + e.propioA + "/deportes"), tRespA, 200);
		assertEquals(4, propio.get(0).get("mediasRallas").asInt(), propio.toString());
		assertTrue(propio.get(0).get("aplicaRallas").asBoolean(), propio.toString());

		for (String token : List.of(tGestor, tPropietario, tResp, tRespA)) {
			JsonNode panel = leer(get("/api/alumnos/" + a + "/deportes"), token, 200);
			assertEquals(3, panel.get(0).get("mediasRallas").asInt());
			assertTrue(panel.get(0).get("aplicaRallas").asBoolean());
		}

		// Donde no se usan, a null (la clave sale) en la familia igual que en el panel: DAN, PUM, sin grado y
		// disciplina apagada.
		long dan = alumno("FAMILIADAN", e.gA, gDan);
		long pum = alumno("FAMILIAPUM", e.gA, gPum);
		long sinGrado = alumno("FAMILIASINGRADO", e.gA, null);
		long kb = alumno("FAMILIAKB", grupoKb, gAmarillo, kickboxing);
		fijar(dan, 4);
		fijar(pum, 4);
		fijar(kb, kickboxing, 4);
		for (long sinRallas : List.of(dan, pum, sinGrado, kb)) {
			vincular(familia, sinRallas);
			for (String token : List.of(tFamilia, tGestor)) {
				JsonNode d = leer(get("/api/alumnos/" + sinRallas + "/deportes"), token, 200).get(0);
				assertTrue(d.has("mediasRallas"), d.toString());
				assertTrue(d.get("mediasRallas").isNull(), d.toString());
				assertFalse(d.get("aplicaRallas").asBoolean(), d.toString());
			}
		}

		// Nada ajeno: un alumno no vinculado de la misma escuela, 403; desde otra escuela, la gestión no lo encuentra
		// (lista vacía, como siempre: la carga va filtrada por la organización) y un profesor, 403.
		long ajeno = alumno("FAMILIAAJENO", e.gA, gAmarillo);
		fijar(ajeno, 5);
		assertEquals(403, estado(get("/api/alumnos/" + ajeno + "/deportes"), tFamilia));
		assertEquals(0, leer(get("/api/alumnos/" + a + "/deportes"), tPropietarioOtra, 200).size());
		assertEquals(403, estado(get("/api/alumnos/" + a + "/deportes"), tTitularOtra));
	}

	private void vincular(long cuenta, long alumno) {
		jdbc.update("""
				INSERT INTO usuario_alumno (usuario_id, alumno_id, organizacion_id, relacion, origen)
				VALUES (?, ?, ?, 'TUTOR', 'MANUAL')""", cuenta, alumno, e.org);
	}

	// ------------------------------------------------------------------ cambio de grado

	@Test
	void cambioDeGrado_ponLasRallasACero_yQuedaEnElRegistro() throws Exception {
		long a = alumno("GRADO", e.gA, gAmarillo);
		fijar(a, 7);
		assertEquals(200, estado(cambiarGrado(a, "AMARILLO"), tGestor), "mismo grado");
		assertEquals(7, medias(a), "con el mismo grado no cambian");

		JsonNode dto = leer(cambiarGrado(a, "ROJO"), tGestor, 200);
		assertEquals(0, medias(a));
		assertEquals(0, dto.get("mediasRallas").asInt(), "la respuesta ya sale con 0");
		long ad = alumnoDeporte(a, e.disciplina);
		assertTrue(registroDe(a).contains("RALLAS A_CERO_POR_GRADO alumno=#" + a + " alumnoDeporte=#" + ad
				+ " gradoAnterior=#" + gAmarillo + " gradoNuevo=#" + gRojo), registroDe(a).toString());

		// Ya en 0: otro cambio no deja registro.
		int antes = registroDe(a).size();
		assertEquals(200, estado(cambiarGrado(a, "AMARILLO"), tGestor));
		assertEquals(antes, registroDe(a).size());
	}

	@Test
	void cambioDeGrado_conDisciplinaApagada_tambienLasPoneACero() throws Exception {
		long a = alumno("GRADOKB", grupoKb, gAmarillo, kickboxing);
		fijar(a, kickboxing, 5);
		assertEquals(200, estado(put("/api/alumnos/" + a + "/deportes/KICKBOXING/grado")
				.contentType(MediaType.APPLICATION_JSON).content("{\"nuevoGrado\":\"ROJO\"}"), tGestor));
		assertEquals(0, medias(a, kickboxing));
	}

	// ------------------------------------------------------------------ registro

	@Test
	void cadaPasoQuedaEnElRegistro() throws Exception {
		long a = alumno("REGISTRO", e.gA, gAmarillo);
		long ad = alumnoDeporte(a, e.disciplina);
		leer(paso(prof(e.gA, a), 2), tTitular, 200);
		leer(paso(gest(e.gA, a), -1), tGestor, 200);
		List<Map<String, Object>> filas = jdbc.queryForList("""
				SELECT accion, endpoint, usuario_id, organizacion_id, resumen FROM auditoria_evento
				WHERE modulo = 'rallas' AND recurso_id = ? AND resumen LIKE 'RALLAS PASO%' ORDER BY id""", a);
		assertEquals(2, filas.size());
		assertEquals("RALLAS PASO alumno=#" + a + " grupo=#" + e.gA + " alumnoDeporte=#" + ad + " paso=2 medias=2",
				filas.get(0).get("resumen"));
		assertEquals("/api/profesor/grupos/" + e.gA + "/alumnos/" + a + "/rallas", filas.get(0).get("endpoint"));
		assertEquals(titular, ((Number) filas.get(0).get("usuario_id")).longValue());
		assertEquals(e.org, ((Number) filas.get(0).get("organizacion_id")).longValue());
		assertEquals("RALLAS PASO alumno=#" + a + " grupo=#" + e.gA + " alumnoDeporte=#" + ad + " paso=-1 medias=1",
				filas.get(1).get("resumen"));
		assertEquals("/api/grupos/" + e.gA + "/alumnos/" + a + "/rallas", filas.get(1).get("endpoint"));
		assertEquals("UPDATE", filas.get(1).get("accion"));
	}

	// ------------------------------------------------------------------ concurrencia

	@Test
	void dosProfesoresALaVez_noPierdenPasos() throws Exception {
		long a = alumno("CONCURRENCIA", e.gA, gAmarillo);
		for (int vuelta = 0; vuelta < 3; vuelta++) {
			List<Integer> estados = enParalelo(() -> estado(paso(prof(e.gA, a), 1), tTitular),
					() -> estado(paso(gest(e.gA, a), 1), tGestor));
			assertEquals(List.of(200, 200), estados);
		}
		assertEquals(6, medias(a), "los seis pasos");

		fijar(a, 9);
		List<Integer> estados = enParalelo(() -> estado(paso(prof(e.gA, a), 1), tTitular),
				() -> estado(paso(gest(e.gA, a), 1), tGestor));
		assertEquals(List.of(200, 409), estados, "solo cabe uno");
		assertEquals(10, medias(a));
	}

	// ------------------------------------------------------------------ quitar rallas desde las 10

	@Test
	void quitarDesde10_conApto_pideConfirmacion_yLuegoQuitaElApto() throws Exception {
		long a = alumno("QUITAPTO", e.gA, gAmarillo);
		long ad = alumnoDeporte(a, e.disciplina);
		fijar(a, 10);
		ponerApto(a);

		JsonNode aviso = leer(get(prof(e.gA, a) + "/al-quitar"), tTitular, 200);
		assertEquals(Set.of("alumnoId", "deporte", "mediasRallas", "aptoParaExamen", "pases", "convocatorias"),
				campos(aviso));
		assertEquals(a, aviso.get("alumnoId").asLong());
		assertEquals("TAEKWONDO", aviso.get("deporte").asText());
		assertEquals(10, aviso.get("mediasRallas").asInt());
		assertTrue(aviso.get("aptoParaExamen").asBoolean());
		assertEquals(0, aviso.get("pases").size());
		assertEquals(0, aviso.get("convocatorias").size());

		MvcResult r = peticion(paso(prof(e.gA, a), -1), tTitular);
		assertEquals(409, r.getResponse().getStatus());
		assertEquals(RallasService.CONFIRMAR_QUITAR_APTO, mensaje(r));
		r = peticion(quitar(prof(e.gA, a), -1, false, List.of(), List.of()), tTitular);
		assertEquals(RallasService.CONFIRMAR_QUITAR_APTO, mensaje(r), "confirmar=false");
		assertEquals(10, medias(a));
		assertTrue(apto(a));
		assertTrue(registroDe(a).isEmpty());

		JsonNode ok = leer(quitar(prof(e.gA, a), -1, true, null, null), tTitular, 200);
		assertEquals(9, ok.get("mediasRallas").asInt());
		assertFalse(ok.get("aptoParaExamen").asBoolean());
		assertEquals(0, ok.get("pasesBorrados").size());
		assertEquals(0, ok.get("convocatoriasSalidas").size());
		assertEquals(9, medias(a));
		assertFalse(apto(a));
		assertEquals(List.of("RALLAS PASO alumno=#" + a + " grupo=#" + e.gA + " alumnoDeporte=#" + ad + " paso=-1 medias=9",
				"RALLAS APTO_QUITADO alumno=#" + a + " grupo=#" + e.gA + " alumnoDeporte=#" + ad
						+ " aptoAntes=SI pasesBorrados=0 convocatoriasSalidas=0"),
				registroDe(a));

		// Ya con 9: el aviso sale vacío y otro paso no pide nada.
		JsonNode con9 = leer(get(prof(e.gA, a) + "/al-quitar"), tTitular, 200);
		assertEquals(9, con9.get("mediasRallas").asInt());
		assertFalse(con9.get("aptoParaExamen").asBoolean());

		// Por gestión, con −2: 8 y sin apto.
		long g = alumno("QUITAPTOGEST", e.gA, gAmarillo);
		fijar(g, 10);
		ponerApto(g);
		assertTrue(leer(get(gest(e.gA, g) + "/al-quitar"), tResp, 200).get("aptoParaExamen").asBoolean());
		assertEquals(409, estado(paso(gest(e.gA, g), -2), tResp));
		JsonNode porGestion = leer(quitar(gest(e.gA, g), -2, true, List.of(), List.of()), tResp, 200);
		assertEquals(8, porGestion.get("mediasRallas").asInt());
		assertFalse(apto(g));
	}

	@Test
	void quitarDesdeMenosDe10_noTocaElApto_niLosPendientes() throws Exception {
		long a = alumno("QUITAMENOS", e.gA, gAmarillo);
		long ad = alumnoDeporte(a, e.disciplina);
		fijar(a, 6);
		ponerApto(a);
		long pase = cargo(a, pExamenRojo, ad, false);
		JsonNode aviso = leer(get(prof(e.gA, a) + "/al-quitar"), tTitular, 200);
		assertEquals(6, aviso.get("mediasRallas").asInt());
		assertTrue(aviso.get("aptoParaExamen").asBoolean());
		assertEquals(0, aviso.get("pases").size(), "solo con 10");
		JsonNode ok = leer(paso(prof(e.gA, a), -1), tTitular, 200);
		assertEquals(5, ok.get("mediasRallas").asInt());
		assertTrue(ok.get("aptoParaExamen").asBoolean());
		assertTrue(apto(a));
		assertTrue(existeCargo(pase));
		assertFalse(quitado(a), "bajar desde menos de 10 no quita el apto: no marca el indicador");
	}

	/**
	 * «Apto quitado a mano» (V32_11): lo marcan bajar desde las 10 medias y el interruptor de la ficha a no; lo limpian
	 * marcar apto desde la hoja, el interruptor a sí y el cambio de grado. Nunca sale en el JSON.
	 */
	@Test
	void aptoQuitadoAMano_loMarcanYLoLimpianLasRutasDeLasPersonas_yNoSaleEnElJson() throws Exception {
		long a = alumno("QUITADO", e.gA, gAmarillo);
		fijar(a, 10);
		ponerApto(a);
		assertFalse(quitado(a));

		leer(quitar(prof(e.gA, a), -1, true, null, null), tTitular, 200);
		assertEquals(9, medias(a));
		assertFalse(apto(a));
		assertTrue(quitado(a), "bajar desde las 10 lo marca");

		fijar(a, 10);
		assertTrue(leer(post(prof(e.gA, a) + "/apto"), tTitular, 200).get("aptoParaExamen").asBoolean());
		assertFalse(quitado(a), "marcar apto desde la hoja lo limpia");

		JsonNode ficha = leer(put("/api/alumnos/" + a + "/deportes/TAEKWONDO/apto-examen")
				.contentType(MediaType.APPLICATION_JSON).content("{\"aptoParaExamen\":false}"), tGestor, 200);
		assertFalse(ficha.has("aptoQuitadoAMano"), ficha.toString());
		assertFalse(apto(a));
		assertTrue(quitado(a), "el interruptor a no lo marca");

		JsonNode deportes = leer(get("/api/alumnos/" + a + "/deportes"), tGestor, 200);
		assertTrue(deportes.size() > 0);
		for (JsonNode d : deportes) {
			assertFalse(d.has("aptoQuitadoAMano"), d.toString());
		}

		assertEquals(200, estado(put("/api/profesor/alumnos/" + a + "/deportes/TAEKWONDO/apto")
				.contentType(MediaType.APPLICATION_JSON).content("{\"aptoParaExamen\":true}"), tTitular));
		assertTrue(apto(a));
		assertFalse(quitado(a), "el interruptor a sí lo limpia");

		assertEquals(200, estado(put("/api/alumnos/" + a + "/deportes/TAEKWONDO/apto-examen")
				.contentType(MediaType.APPLICATION_JSON).content("{\"aptoParaExamen\":false}"), tGestor));
		assertTrue(quitado(a));
		assertFalse(leer(cambiarGrado(a, "ROJO"), tGestor, 200).has("aptoQuitadoAMano"));
		assertFalse(quitado(a), "el cambio de grado lo limpia");
	}

	@Test
	void paseDelProfesor_seBorraAlQuitar_sinTocarElDerechoAExamen() throws Exception {
		long a = alumno("QUITAPASE", e.gA, gAmarillo);
		long ad = alumnoDeporte(a, e.disciplina);
		fijar(a, 10);
		ponerApto(a);
		jdbc.update("UPDATE alumno SET tiene_derecho_examen = TRUE WHERE id = ?", a);
		JsonNode creado = leer(post("/api/profesor/alumnos/" + a + "/deportes/TAEKWONDO/pase-examen")
				.contentType(MediaType.APPLICATION_JSON).content("{\"rojoBordado\":false}"), tTitular, 200);
		long cargo = creado.get("cargo").get("id").asLong();
		String concepto = creado.get("cargo").get("concepto").asText();

		JsonNode aviso = leer(get(prof(e.gA, a) + "/al-quitar"), tTitular, 200);
		assertEquals(1, aviso.get("pases").size());
		JsonNode pase = aviso.get("pases").get(0);
		assertEquals(Set.of("id", "concepto", "importe"), campos(pase));
		assertEquals(cargo, pase.get("id").asLong());
		assertEquals(concepto, pase.get("concepto").asText());
		assertEquals(25.0, pase.get("importe").asDouble(), 0.001);

		assertEquals(RallasService.CONFIRMAR_QUITAR_APTO, mensaje(peticion(paso(prof(e.gA, a), -1), tTitular)));
		assertTrue(existeCargo(cargo));

		JsonNode ok = leer(quitar(prof(e.gA, a), -1, true, List.of(cargo), List.of()), tTitular, 200);
		assertEquals(9, ok.get("mediasRallas").asInt());
		assertFalse(ok.get("aptoParaExamen").asBoolean());
		assertEquals(1, ok.get("pasesBorrados").size());
		assertEquals(cargo, ok.get("pasesBorrados").get(0).get("id").asLong());
		assertEquals(concepto, ok.get("pasesBorrados").get(0).get("concepto").asText());
		assertEquals(25.0, ok.get("pasesBorrados").get(0).get("importe").asDouble(), 0.001);
		assertFalse(existeCargo(cargo));
		assertFalse(apto(a));
		assertEquals(9, medias(a));
		assertTrue(jdbc.queryForObject("SELECT tiene_derecho_examen FROM alumno WHERE id = ?", Boolean.class, a),
				"el derecho a examen no se toca");
		List<Map<String, Object>> borrado = jdbc.queryForList("""
				SELECT resumen, endpoint, accion FROM auditoria_evento
				WHERE modulo = 'productos-alumno' AND recurso_id = ? AND resumen LIKE 'CARGO CARGO_BORRADO%'""", cargo);
		assertEquals(1, borrado.size());
		assertEquals("CARGO CARGO_BORRADO sede=#" + e.sA + " cargo=#" + cargo, borrado.get(0).get("resumen"));
		assertEquals(prof(e.gA, a), borrado.get(0).get("endpoint"));
		assertTrue(registroDe(a).contains("RALLAS APTO_QUITADO alumno=#" + a + " grupo=#" + e.gA + " alumnoDeporte=#" + ad
				+ " aptoAntes=SI pasesBorrados=1 convocatoriasSalidas=0"), registroDe(a).toString());
	}

	@Test
	void idsQueNoCoinciden_oPaseCobradoEntreMedias_409_sinCambiarNada() throws Exception {
		long a = alumno("QUITAIDS", e.gA, gAmarillo);
		long ad = alumnoDeporte(a, e.disciplina);
		fijar(a, 10);
		ponerApto(a);
		long pase = cargo(a, pExamenRojo, ad, false);
		long conv = convocatoria("2026-11-14", e.disciplina);
		apuntar(a, conv, null, ad, "ROJO");

		for (MockHttpServletRequestBuilder peticion : List.of(
				quitar(prof(e.gA, a), -1, true, List.of(), List.of(conv)),
				quitar(prof(e.gA, a), -1, true, List.of(pase, 999999999L), List.of(conv)),
				quitar(prof(e.gA, a), -1, true, List.of(pase), List.of()),
				quitar(prof(e.gA, a), -1, true, List.of(pase), List.of(conv, 999999999L)),
				quitar(prof(e.gA, a), -1, true, null, null))) {
			MvcResult r = peticion(peticion, tTitular);
			assertEquals(409, r.getResponse().getStatus());
			assertEquals(RallasService.PASES_CAMBIARON, mensaje(r));
		}
		assertEquals(10, medias(a));
		assertTrue(apto(a));
		assertTrue(existeCargo(pase));
		assertTrue(apuntado(a, conv));

		// Se cobra entre el aviso y la confirmación: ya no es pendiente → 409 y nada cambia.
		assertEquals(1, leer(get(prof(e.gA, a) + "/al-quitar"), tTitular, 200).get("pases").size());
		jdbc.update("UPDATE producto_alumno SET pagado = TRUE, fecha_pago = '2026-10-26' WHERE id = ?", pase);
		MvcResult r = peticion(quitar(prof(e.gA, a), -1, true, List.of(pase), List.of(conv)), tTitular);
		assertEquals(409, r.getResponse().getStatus());
		assertEquals(RallasService.PASES_CAMBIARON, mensaje(r));
		assertEquals(10, medias(a));
		assertTrue(apto(a));
		assertTrue(existeCargo(pase));
		assertTrue(apuntado(a, conv));
		assertTrue(registroDe(a).isEmpty());
	}

	@Test
	void paseConCobroAnulado_409_sinCambiarNada() throws Exception {
		long a = alumno("QUITACOBRO", e.gA, gAmarillo);
		long ad = alumnoDeporte(a, e.disciplina);
		fijar(a, 10);
		ponerApto(a);
		long pase = cargo(a, pExamenRojo, ad, false);
		cobro(a, pase, "ANULADO");

		MvcResult r = peticion(get(prof(e.gA, a) + "/al-quitar"), tTitular);
		assertEquals(409, r.getResponse().getStatus());
		assertEquals(RallasService.PASE_NO_SE_BORRA, mensaje(r));
		r = peticion(quitar(prof(e.gA, a), -1, true, List.of(pase), List.of()), tTitular);
		assertEquals(409, r.getResponse().getStatus());
		assertEquals(RallasService.PASE_NO_SE_BORRA, mensaje(r));
		assertEquals(10, medias(a));
		assertTrue(apto(a));
		assertTrue(existeCargo(pase));
		assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM cobro WHERE producto_alumno_id = ?", Integer.class, pase));
	}

	@Test
	void noSonPasesDeEsaInscripcion_noSeBorran() throws Exception {
		long a = alumno("QUITAOTROS", e.gA, gAmarillo);
		long ad = alumnoDeporte(a, e.disciplina);
		inscribir(a, gAmarillo, kickboxing);
		long adKb = alumnoDeporte(a, kickboxing);
		long otro = alumno("QUITAOTROSB", e.gA, gAmarillo);
		long adOtro = alumnoDeporte(otro, e.disciplina);
		fijar(a, 10);
		ponerApto(a);
		List<Long> ajenos = List.of(
				cargo(a, pMensualidad, ad, false), // mensualidad pendiente: no concede grado
				cargo(a, pExamenRojo, null, false), // examen asignado a mano (sin inscripción)
				cargo(a, pExamenRojo, adKb, false), // pase de otra disciplina del mismo alumno
				cargo(otro, pExamenRojo, adOtro, false), // pase de otro alumno
				cargo(otro, pExamenRojo, ad, false), // incoherente: otro alumno con esta inscripción (defensa)
				cargo(a, pExamenRojo, ad, true)); // pase ya pagado
		jdbc.update("UPDATE producto_alumno SET pagado = FALSE, fecha_pago = NULL, cancelado_en = NOW(6) WHERE id = ?",
				cargo(a, pExamenRojo, ad, false)); // pase cancelado
		JsonNode aviso = leer(get(prof(e.gA, a) + "/al-quitar"), tTitular, 200);
		assertEquals(0, aviso.get("pases").size(), aviso.toString());
		JsonNode ok = leer(quitar(prof(e.gA, a), -2, true, List.of(), List.of()), tTitular, 200);
		assertEquals(8, ok.get("mediasRallas").asInt());
		for (long cargo : ajenos) {
			assertTrue(existeCargo(cargo), "cargo " + cargo);
		}
	}

	@Test
	void convocatoriaPendiente_sinCobro_saleYSeBorraSuCargo() throws Exception {
		long a = alumno("QUITACONV", e.gA, gAmarillo);
		long ad = alumnoDeporte(a, e.disciplina);
		fijar(a, 10);
		ponerApto(a);
		long conCargo = convocatoria("2026-11-14", e.disciplina);
		long cargo = cargo(a, pExamenRojo, null, false);
		apuntar(a, conCargo, cargo, ad, "ROJO");
		long sinCargo = convocatoria("2026-10-26", e.disciplina); // hoy: aún pendiente
		apuntar(a, sinCargo, null, ad, "ROJO");

		JsonNode aviso = leer(get(gest(e.gA, a) + "/al-quitar"), tGestor, 200);
		JsonNode convs = aviso.get("convocatorias");
		assertEquals(2, convs.size(), aviso.toString());
		JsonNode primera = buscarConvocatoria(convs, conCargo);
		assertEquals(Set.of("convocatoriaId", "fecha", "cargoId", "concepto", "importe"), campos(primera));
		assertEquals("2026-11-14", primera.get("fecha").asText());
		assertEquals(cargo, primera.get("cargoId").asLong());
		assertEquals("EXAMEN ROJO RAYAS", primera.get("concepto").asText());
		assertEquals(25.0, primera.get("importe").asDouble(), 0.001);
		JsonNode segunda = buscarConvocatoria(convs, sinCargo);
		assertEquals("2026-10-26", segunda.get("fecha").asText());
		assertTrue(segunda.get("cargoId").isNull());
		assertTrue(segunda.get("concepto").isNull());
		assertTrue(segunda.get("importe").isNull());

		assertEquals(RallasService.CONFIRMAR_QUITAR_APTO, mensaje(peticion(paso(gest(e.gA, a), -1), tGestor)));
		JsonNode ok = leer(quitar(gest(e.gA, a), -1, true, List.of(), List.of(sinCargo, conCargo)), tGestor, 200);
		assertEquals(2, ok.get("convocatoriasSalidas").size());
		assertEquals(cargo, buscarConvocatoria(ok.get("convocatoriasSalidas"), conCargo).get("cargoId").asLong());
		assertFalse(apuntado(a, conCargo));
		assertFalse(apuntado(a, sinCargo));
		assertFalse(existeCargo(cargo));
		assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM convocatoria WHERE id IN (?, ?)", Integer.class,
				conCargo, sinCargo), "las convocatorias siguen");
		assertEquals(1, jdbc.queryForObject("""
				SELECT COUNT(*) FROM auditoria_evento WHERE modulo = 'productos-alumno' AND recurso_id = ?
				AND resumen LIKE 'CARGO CARGO_BORRADO%'""", Integer.class, cargo));
		assertFalse(apto(a));
		assertEquals(9, medias(a));
		assertTrue(registroDe(a).contains("RALLAS APTO_QUITADO alumno=#" + a + " grupo=#" + e.gA + " alumnoDeporte=#" + ad
				+ " aptoAntes=SI pasesBorrados=0 convocatoriasSalidas=2"), registroDe(a).toString());
	}

	@Test
	void paseYDosConvocatoriasConCargo_todoEnUnaVez() throws Exception {
		long a = alumno("QUITATODO", e.gA, gAmarillo);
		long ad = alumnoDeporte(a, e.disciplina);
		fijar(a, 10);
		long pase = cargo(a, pExamenRojo, ad, false);
		long c1 = convocatoria("2026-11-07", e.disciplina);
		long cargo1 = cargo(a, pExamenRojo, null, false);
		apuntar(a, c1, cargo1, ad, "ROJO");
		long c2 = convocatoria("2026-12-05", e.disciplina);
		long cargo2 = cargo(a, pExamenRojo, null, false);
		apuntar(a, c2, cargo2, ad, "ROJO");

		JsonNode ok = leer(quitar(prof(e.gA, a), -2, true, List.of(pase), List.of(c2, c1)), tTitular, 200);
		assertEquals(8, ok.get("mediasRallas").asInt());
		assertEquals(1, ok.get("pasesBorrados").size());
		assertEquals(2, ok.get("convocatoriasSalidas").size());
		for (long cargo : List.of(pase, cargo1, cargo2)) {
			assertFalse(existeCargo(cargo), "cargo " + cargo);
		}
		assertFalse(apuntado(a, c1));
		assertFalse(apuntado(a, c2));
		assertTrue(registroDe(a).contains("RALLAS APTO_QUITADO alumno=#" + a + " grupo=#" + e.gA + " alumnoDeporte=#" + ad
				+ " aptoAntes=NO pasesBorrados=1 convocatoriasSalidas=2"), registroDe(a).toString());
	}

	@Test
	void convocatoriaConCobroOPagada_409_sinCambiarNada() throws Exception {
		long a = alumno("QUITACONVCOBRO", e.gA, gAmarillo);
		long ad = alumnoDeporte(a, e.disciplina);
		fijar(a, 10);
		ponerApto(a);
		long conv = convocatoria("2026-11-21", e.disciplina);
		long cargo = cargo(a, pExamenRojo, null, false);
		apuntar(a, conv, cargo, ad, "ROJO");
		long pase = cargo(a, pExamenRojo, ad, false);
		cobro(a, cargo, "ANULADO");

		MvcResult r = peticion(get(prof(e.gA, a) + "/al-quitar"), tTitular);
		assertEquals(409, r.getResponse().getStatus());
		assertEquals(RallasService.CONVOCATORIA_NO_SE_QUITA, mensaje(r));
		r = peticion(quitar(prof(e.gA, a), -1, true, List.of(pase), List.of(conv)), tTitular);
		assertEquals(409, r.getResponse().getStatus());
		assertEquals(RallasService.CONVOCATORIA_NO_SE_QUITA, mensaje(r));
		assertEquals(10, medias(a));
		assertTrue(apto(a));
		assertTrue(existeCargo(cargo));
		assertTrue(existeCargo(pase), "el pase tampoco se borra");
		assertTrue(apuntado(a, conv));

		// Pagada sin cobro (legado): igual.
		long b = alumno("QUITACONVPAGADA", e.gA, gAmarillo);
		long adB = alumnoDeporte(b, e.disciplina);
		fijar(b, 10);
		long convB = convocatoria("2026-11-21", e.disciplina);
		long cargoB = cargo(b, pExamenRojo, null, true);
		apuntar(b, convB, cargoB, adB, "ROJO");
		r = peticion(quitar(prof(e.gA, b), -1, true, List.of(), List.of(convB)), tTitular);
		assertEquals(409, r.getResponse().getStatus());
		assertEquals(RallasService.CONVOCATORIA_NO_SE_QUITA, mensaje(r));
		assertEquals(10, medias(b));
		assertTrue(apuntado(b, convB));
		assertTrue(existeCargo(cargoB));
	}

	@Test
	void convocatoriaDeOtraDisciplina_celebrada_oYaProcesada_noSeToca() throws Exception {
		long a = alumno("QUITACONVNO", e.gA, gAmarillo);
		long ad = alumnoDeporte(a, e.disciplina);
		inscribir(a, gAmarillo, kickboxing);
		long adKb = alumnoDeporte(a, kickboxing);
		fijar(a, 10);
		ponerApto(a);
		long deKb = convocatoria("2026-11-14", kickboxing);
		long cargoKb = cargo(a, pExamenRojo, null, false);
		apuntar(a, deKb, cargoKb, adKb, "ROJO");
		long celebrada = convocatoria("2026-10-25", e.disciplina); // ayer
		long cargoCelebrada = cargo(a, pExamenRojo, null, false);
		apuntar(a, celebrada, cargoCelebrada, ad, "ROJO");
		long procesada = convocatoria("2026-11-14", e.disciplina); // ya tiene el grado al que se presentaba
		apuntar(a, procesada, null, ad, "AMARILLO");

		JsonNode aviso = leer(get(prof(e.gA, a) + "/al-quitar"), tTitular, 200);
		assertEquals(0, aviso.get("convocatorias").size(), aviso.toString());
		leer(quitar(prof(e.gA, a), -1, true, List.of(), List.of()), tTitular, 200);
		assertTrue(apuntado(a, deKb));
		assertTrue(apuntado(a, celebrada));
		assertTrue(apuntado(a, procesada));
		assertTrue(existeCargo(cargoKb));
		assertTrue(existeCargo(cargoCelebrada));
	}

	@Test
	void paseConEncargoEnCurso_oConCobroActivo_409_sinCambiarNada() throws Exception {
		long a = alumno("QUITAENCARGO", e.gA, gAmarillo);
		long ad = alumnoDeporte(a, e.disciplina);
		fijar(a, 10);
		ponerApto(a);
		long pase = cargo(a, pExamenRojo, ad, false);
		encargoEnCurso(pase);
		exigir409SinCambios(a, RallasService.PASE_NO_SE_BORRA, List.of(pase), List.of());
		assertTrue(existeCargo(pase));

		long b = alumno("QUITACOBROACTIVO", e.gA, gAmarillo);
		long adB = alumnoDeporte(b, e.disciplina);
		fijar(b, 10);
		ponerApto(b);
		long paseB = cargo(b, pExamenRojo, adB, false);
		cobro(b, paseB, "ACTIVO");
		exigir409SinCambios(b, RallasService.PASE_NO_SE_BORRA, List.of(paseB), List.of());
		assertTrue(existeCargo(paseB));
		assertEquals("ACTIVO",
				jdbc.queryForObject("SELECT estado FROM cobro WHERE producto_alumno_id = ?", String.class, paseB));
	}

	@Test
	void cargoDeConvocatoriaConEncargoEnCurso_oCancelado_409_sinCambiarNada() throws Exception {
		long a = alumno("QUITACONVENCARGO", e.gA, gAmarillo);
		long ad = alumnoDeporte(a, e.disciplina);
		fijar(a, 10);
		ponerApto(a);
		long conv = convocatoria("2026-11-28", e.disciplina);
		long cargo = cargo(a, pExamenRojo, null, false);
		apuntar(a, conv, cargo, ad, "ROJO");
		encargoEnCurso(cargo);
		exigir409SinCambios(a, RallasService.CONVOCATORIA_NO_SE_QUITA, List.of(), List.of(conv));
		assertTrue(apuntado(a, conv));
		assertTrue(existeCargo(cargo));

		// Cargo del examen cancelado (sin pagar): tampoco se toca; 409 y se resuelve desde gestión.
		long b = alumno("QUITACONVCANCELADO", e.gA, gAmarillo);
		long adB = alumnoDeporte(b, e.disciplina);
		fijar(b, 10);
		ponerApto(b);
		long convB = convocatoria("2026-11-28", e.disciplina);
		long cargoB = cargo(b, pExamenRojo, null, false);
		jdbc.update("UPDATE producto_alumno SET cancelado_en = NOW(6) WHERE id = ?", cargoB);
		apuntar(b, convB, cargoB, adB, "ROJO");
		exigir409SinCambios(b, RallasService.CONVOCATORIA_NO_SE_QUITA, List.of(), List.of(convB));
		assertTrue(apuntado(b, convB));
		assertTrue(existeCargo(cargoB));
	}

	@Test
	void paseDeOtraEscuela_niSeVeNiSeBorra_yMatriculaPendienteTampoco() throws Exception {
		long a = alumno("QUITAOTRAESC", e.gA, gAmarillo);
		long ad = alumnoDeporte(a, e.disciplina);
		fijar(a, 10);
		ponerApto(a);
		// Defensa: un cargo de examen de la otra escuela apuntando a esta inscripción (incoherente) no se ve.
		long rojoOtra = jdbc.queryForObject("""
				SELECT g.id FROM grado g JOIN disciplina d ON d.sistema_grados_id = g.sistema_grados_id
				WHERE d.id = ? AND g.codigo = 'ROJO'""", Long.class, otra.disciplina);
		jdbc.update("""
				INSERT INTO producto (concepto, precio, codigo, tipo, grado_id, organizacion_id)
				VALUES ('EXAMEN ROJO RAYAS OTRA', 25.0, 'EXAMEN_ROJO', 'EXAMEN', ?, ?)""", rojoOtra, otra.org);
		long productoOtra = jdbc.queryForObject(
				"SELECT id FROM producto WHERE organizacion_id = ? AND codigo = 'EXAMEN_ROJO'", Long.class, otra.org);
		jdbc.update("""
				INSERT INTO producto_alumno (alumno_id, producto_id, concepto, precio, cantidad, pagado, fecha_asignacion,
				  organizacion_id, sede_id, alumno_deporte_id)
				VALUES (?, ?, 'EXAMEN ROJO RAYAS OTRA', 25.0, 1, FALSE, '2026-10-20', ?, ?, ?)""", a, productoOtra, otra.org,
				otra.sA, ad);
		long deOtra = jdbc.queryForObject("SELECT MAX(id) FROM producto_alumno WHERE organizacion_id = ?", Long.class,
				otra.org);
		// Matrícula pendiente de esta inscripción: no concede grado, no es un pase.
		jdbc.update("INSERT INTO producto (concepto, precio, organizacion_id) VALUES ('MATRICULA RAYAS', 40.0, ?)", e.org);
		long pMatricula = jdbc.queryForObject("SELECT MAX(id) FROM producto WHERE organizacion_id = ?", Long.class, e.org);
		long matricula = cargo(a, pMatricula, ad, false);

		JsonNode aviso = leer(get(prof(e.gA, a) + "/al-quitar"), tTitular, 200);
		assertEquals(0, aviso.get("pases").size(), aviso.toString());
		MvcResult r = peticion(quitar(prof(e.gA, a), -1, true, List.of(deOtra), List.of()), tTitular);
		assertEquals(409, r.getResponse().getStatus());
		assertEquals(RallasService.PASES_CAMBIARON, mensaje(r), "el id de la otra escuela no es de sus pases");
		assertEquals(10, medias(a));

		JsonNode ok = leer(quitar(prof(e.gA, a), -1, true, List.of(), List.of()), tTitular, 200);
		assertEquals(0, ok.get("pasesBorrados").size());
		assertFalse(apto(a));
		assertTrue(existeCargo(deOtra), "el cargo de la otra escuela sigue");
		assertTrue(existeCargo(matricula), "la matrícula pendiente sigue");
	}

	@Test
	void yaNoApto_niPaseNiConvocatoria_porNingunaVia() throws Exception {
		long a = alumno("NOAPTOPASE", e.gA, gAmarillo);
		fijar(a, 10);
		ponerApto(a);
		leer(quitar(prof(e.gA, a), -1, true, List.of(), List.of()), tTitular, 200);
		assertFalse(apto(a));
		long conv = convocatoria("2026-11-28", e.disciplina);

		assertEquals(400, estado(post("/api/profesor/alumnos/" + a + "/deportes/TAEKWONDO/pase-examen")
				.contentType(MediaType.APPLICATION_JSON).content("{\"rojoBordado\":false}"), tTitular));
		MvcResult r = peticion(post("/api/alumnos/" + a + "/deportes/TAEKWONDO/pase-examen")
				.contentType(MediaType.APPLICATION_JSON).content("{\"rojoBordado\":false}"), tGestor);
		assertEquals(400, r.getResponse().getStatus());
		assertTrue(r.getResponse().getContentAsString().contains("no está apto"), r.getResponse().getContentAsString());
		r = peticion(post("/api/alumnos/" + conv + "/alumno/" + a).contentType(MediaType.APPLICATION_JSON)
				.content("{\"porRecompensa\":false}"), tGestor);
		assertEquals(400, r.getResponse().getStatus());
		assertTrue(r.getResponse().getContentAsString().contains("no está apto"), r.getResponse().getContentAsString());
		assertEquals(0, cargosDe(a));
		assertFalse(apuntado(a, conv));
	}

	@Test
	void paseDeGestion_esperaAlBloqueoDeLaInscripcion_yVeQueYaNoEsApto() throws Exception {
		long a = alumno("CARRERAPASE", e.gA, gAmarillo);
		long ad = alumnoDeporte(a, e.disciplina);
		fijar(a, 10);
		ponerApto(a);
		MvcResult r = conFilaBloqueada("SELECT id FROM alumno_deporte WHERE id = ? FOR UPDATE",
				"UPDATE alumno_deporte SET apto_para_examen = FALSE, medias_rallas = 9 WHERE id = ?", ad,
				() -> peticion(post("/api/alumnos/" + a + "/deportes/TAEKWONDO/pase-examen")
						.contentType(MediaType.APPLICATION_JSON).content("{\"rojoBordado\":false}"), tGestor));
		assertEquals(400, r.getResponse().getStatus(), r.getResponse().getContentAsString());
		assertTrue(r.getResponse().getContentAsString().contains("no está apto"), r.getResponse().getContentAsString());
		assertEquals(0, cargosDe(a), "ningún pase vivo sin apto");
	}

	@Test
	void apuntarAConvocatoria_esperaAlBloqueoDeLaInscripcion_yVeQueYaNoEsApto() throws Exception {
		long a = alumno("CARRERACONV", e.gA, gAmarillo);
		long ad = alumnoDeporte(a, e.disciplina);
		fijar(a, 10);
		ponerApto(a);
		long conv = convocatoria("2026-11-28", e.disciplina);
		MvcResult r = conFilaBloqueada("SELECT id FROM alumno_deporte WHERE id = ? FOR UPDATE",
				"UPDATE alumno_deporte SET apto_para_examen = FALSE, medias_rallas = 9 WHERE id = ?", ad,
				() -> peticion(post("/api/alumnos/" + conv + "/alumno/" + a).contentType(MediaType.APPLICATION_JSON)
						.content("{\"porRecompensa\":false}"), tGestor));
		assertEquals(400, r.getResponse().getStatus(), r.getResponse().getContentAsString());
		assertTrue(r.getResponse().getContentAsString().contains("no está apto"), r.getResponse().getContentAsString());
		assertFalse(apuntado(a, conv), "ninguna convocatoria viva sin apto");
		assertEquals(0, cargosDe(a));
	}

	@Test
	void convocatoriaSinCargo_pagadaALaVez_409_yNoSeBorra() throws Exception {
		long a = alumno("CARRERALEGADO", e.gA, gAmarillo);
		long ad = alumnoDeporte(a, e.disciplina);
		fijar(a, 10);
		ponerApto(a);
		long conv = convocatoria("2026-11-28", e.disciplina);
		apuntar(a, conv, null, ad, "ROJO");
		long inscripcion = jdbc.queryForObject(
				"SELECT id FROM alumno_convocatoria WHERE alumno_id = ? AND convocatoria_id = ?", Long.class, a, conv);
		MvcResult r = conFilaBloqueada("SELECT id FROM alumno_convocatoria WHERE id = ? FOR UPDATE",
				"UPDATE alumno_convocatoria SET pagado = TRUE, fecha_pago = '2026-10-26' WHERE id = ?", inscripcion,
				() -> peticion(quitar(prof(e.gA, a), -1, true, List.of(), List.of(conv)), tTitular));
		assertEquals(409, r.getResponse().getStatus(), r.getResponse().getContentAsString());
		assertEquals(RallasService.CONVOCATORIA_NO_SE_QUITA, mensaje(r));
		assertTrue(apuntado(a, conv), "la inscripción pagada sigue");
		assertEquals(10, medias(a));
		assertTrue(apto(a));
		assertTrue(registroDe(a).isEmpty());
	}

	@Test
	void alQuitar_porRolYRuta() throws Exception {
		long a = alumno("QUITAROLES", e.gA, gAmarillo);
		fijar(a, 10);
		ponerApto(a);
		MvcResult r = peticion(get(prof(e.gA, a) + "/al-quitar"), tAyudante);
		assertEquals(403, r.getResponse().getStatus());
		assertEquals(RallasService.SOLO_TITULAR, mensaje(r));
		assertEquals(403, estado(quitar(prof(e.gA, a), -1, true, List.of(), List.of()), tAyudante));
		assertEquals(403, estado(get(prof(e.gA, a) + "/al-quitar"), tTitularB), "no es su grupo");
		assertEquals(403, estado(get(gest(e.gA, a) + "/al-quitar"), tTitular), "solo-profesor por gestión");
		assertEquals(404, estado(get(gest(e.gA, a) + "/al-quitar"), tGestorOtra), "otra escuela");
		for (String token : List.of(tPropietario, tGestor, tResp)) {
			assertEquals(200, estado(get(gest(e.gA, a) + "/al-quitar"), token));
		}
		assertEquals(200, estado(get(prof(e.gA, a) + "/al-quitar"), tTitular));
		long deB = alumno("QUITAROLESB", e.gB, gAmarillo);
		assertEquals(403, estado(get(gest(e.gB, deB) + "/al-quitar"), tResp), "responsable de otra sede");
		assertEquals(10, medias(a));
		assertTrue(apto(a));
	}

	// ------------------------------------------------------------------ lectura

	@Test
	void pasarLista_llevaRallasPermisoGeneroYColores() throws Exception {
		long turno = turnoLunes(e.gA);
		long a = alumno("LISTA", e.gA, gAmarillo);
		long dan = alumno("LISTADAN", e.gA, gDan);
		e.enTurno(turno, a);
		e.enTurno(turno, dan);
		jdbc.update("UPDATE alumno SET genero = 'FEMENINO' WHERE id = ?", a);
		fijar(a, 5);
		fijar(dan, 3);

		JsonNode lista = leer(get("/api/profesor/grupos/" + e.gA + "/clases/" + turno + "/" + LUNES), tTitular, 200);
		assertTrue(lista.get("puedeCambiarRallas").asBoolean());
		JsonNode alumna = buscar(lista.get("alumnos"), a);
		assertEquals(Set.of("id", "nombre", "apellidos", "presente", "deportes", "motivo", "genero", "puedeCambiarRallas",
				"pagosVencidos"), campos(alumna));
		assertEquals("FEMENINO", alumna.get("genero").asText());
		assertTrue(alumna.get("puedeCambiarRallas").asBoolean());
		JsonNode tkd = deporte(alumna, "TAEKWONDO");
		assertTrue(tkd.get("delGrupo").asBoolean());
		assertEquals(5, tkd.get("mediasRallas").asInt());
		assertTrue(tkd.get("aplicaRallas").asBoolean());
		assertEquals(Set.of("codigo", "nombre", "color1", "color2"), campos(tkd.get("grado")));
		assertEquals("AMARILLO", tkd.get("grado").get("codigo").asText());
		assertEquals("#FFFF00", tkd.get("grado").get("color1").asText());
		assertTrue(tkd.get("grado").get("color2").isNull());

		JsonNode delDan = buscar(lista.get("alumnos"), dan);
		assertTrue(delDan.get("genero").isNull());
		assertFalse(delDan.get("puedeCambiarRallas").asBoolean(), "DAN no lleva");
		assertTrue(deporte(delDan, "TAEKWONDO").get("mediasRallas").isNull(), "DAN: oculta");
		assertEquals("#000000", deporte(delDan, "TAEKWONDO").get("grado").get("color1").asText());

		// Ayudante: ve las rallas, no puede cambiarlas.
		JsonNode suya = leer(get("/api/profesor/grupos/" + e.gA + "/clases/" + turno + "/" + LUNES), tAyudante, 200);
		assertFalse(suya.get("puedeCambiarRallas").asBoolean());
		assertFalse(buscar(suya.get("alumnos"), a).get("puedeCambiarRallas").asBoolean());
		assertEquals(5, deporte(buscar(suya.get("alumnos"), a), "TAEKWONDO").get("mediasRallas").asInt());

		// Gestión y responsable de la sede, sí; responsable de otra sede no entra (403, como pasar lista).
		for (String token : List.of(tGestor, tResp, tPropietario)) {
			JsonNode g = leer(get("/api/grupos/" + e.gA + "/clases/" + turno + "/" + LUNES), token, 200);
			assertTrue(g.get("puedeCambiarRallas").asBoolean());
			assertTrue(buscar(g.get("alumnos"), a).get("puedeCambiarRallas").asBoolean());
		}
	}

	@Test
	void misGruposFichaYListados_llevanLasRallasEnLectura() throws Exception {
		long a = alumno("LECTURA", e.gA, gAmarillo);
		fijar(a, 3);
		jdbc.update("UPDATE alumno SET genero = 'FEMENINO' WHERE id = ?", a);
		JsonNode grupo = leer(get("/api/profesor/grupos/" + e.gA + "/alumnos"), tAyudante, 200);
		JsonNode enGrupo = deporteDe(grupo, a, "TAEKWONDO");
		assertEquals(3, enGrupo.get("mediasRallas").asInt());
		assertTrue(enGrupo.get("aplicaRallas").asBoolean());
		assertEquals("FEMENINO", buscar(grupo, a).get("genero").asText(), "listo/lista (decisión 513 d)");

		JsonNode ficha = leer(get("/api/profesor/alumnos/" + a), tTitular, 200);
		assertEquals("FEMENINO", ficha.get("genero").asText());
		JsonNode enFicha = deporte(ficha, "TAEKWONDO");
		assertEquals(3, enFicha.get("mediasRallas").asInt());
		assertTrue(enFicha.get("aplicaRallas").asBoolean());

		JsonNode deportes = leer(get("/api/alumnos/" + a + "/deportes"), tGestor, 200);
		assertEquals(3, deportes.get(0).get("mediasRallas").asInt());
		assertTrue(deportes.get(0).get("aplicaRallas").asBoolean());

		// Decisión P-6: el tipo es la disciplina de la escuela de la prueba («Taekwondo IT»), sin distinguir mayúsculas.
		JsonNode porTipo = leer(get("/api/grupos/tipo/{tipo}/alumnos", "taekwondo it"), tGestor, 200);
		JsonNode corto = null;
		for (JsonNode fila : porTipo) {
			if (fila.get("id").asLong() == a) {
				corto = fila;
			}
		}
		assertTrue(corto != null, "sale en alumnos por tipo");
		assertEquals("AMARILLO", corto.get("codigoGrado").asText());
		assertEquals("TAEKWONDO", corto.get("deporte").asText());
		assertEquals(3, corto.get("mediasRallas").asInt());
		assertTrue(corto.get("aplicaRallas").asBoolean());
		assertEquals("FEMENINO", corto.get("genero").asText());

		long sinGrado = alumno("LECTURASIN", e.gA, null);
		JsonNode sin = deporteDe(leer(get("/api/profesor/grupos/" + e.gA + "/alumnos"), tTitular, 200), sinGrado,
				"TAEKWONDO");
		assertTrue(sin.get("mediasRallas").isNull());
		assertFalse(sin.get("aplicaRallas").asBoolean());
		assertNull(jsonNulo(sin.get("grado")));
		JsonNode sinGenero = buscar(leer(get("/api/profesor/grupos/" + e.gA + "/alumnos"), tTitular, 200), sinGrado);
		assertTrue(sinGenero.has("genero") && sinGenero.get("genero").isNull(), "sin género: null");
	}

	@Test
	void misGrupos_ordenaLosAlumnosComoPasarLista_porNombreYApellidos() throws Exception {
		long g = grupo(e, "IT orden " + e.marca, "TAEKWONDO", e.sA);
		long profesor = soloProfesor(e, "orden");
		asignar(e, profesor, g, "TITULAR");
		String token = e.token(jwtService, usuarios, profesor);
		long turno = turnoLunes(g);
		List<Long> esperado = new ArrayList<>();
		// Por nombre y luego apellidos: «Nuria Calvo» antes de «Nuria Santos»; «Alma» antes que «Candela».
		for (String[] n : new String[][] { { "Alma", "Diez" }, { "Candela", "Calvo" }, { "Nuria", "Calvo" },
				{ "Nuria", "Santos" } }) {
			long id = alumno("ORDEN" + n[0] + n[1], g, gAmarillo);
			jdbc.update("UPDATE alumno SET nombre = ?, apellidos = ? WHERE id = ?", n[0], n[1], id);
			esperado.add(id);
		}
		// Se dan de alta en otro orden que el esperado.
		List<Long> alta = List.of(esperado.get(3), esperado.get(1), esperado.get(0), esperado.get(2));
		for (long id : alta) {
			e.enTurno(turno, id);
		}

		List<Long> enGrupo = new ArrayList<>();
		leer(get("/api/profesor/grupos/" + g + "/alumnos"), token, 200).forEach(a -> enGrupo.add(a.get("id").asLong()));
		assertEquals(esperado, enGrupo, "Mis grupos: por nombre y apellidos");

		List<Long> enLista = new ArrayList<>();
		leer(get("/api/profesor/grupos/" + g + "/clases/" + turno + "/" + LUNES), token, 200).get("alumnos")
				.forEach(a -> enLista.add(a.get("id").asLong()));
		assertEquals(enLista, enGrupo, "el mismo orden que Pasar lista");
	}

	@Test
	void fichaDeMisGrupos_diceSiPuedeCambiarLasRallasEnCadaGrupo() throws Exception {
		long a = alumno("FICHAHOJA", e.gA, gAmarillo);
		fijar(a, 4);

		// Titular: puede en su grupo; el grupo trae su disciplina para saber qué cinturón abre la hoja.
		JsonNode delTitular = buscar(leer(get("/api/profesor/alumnos/" + a), tTitular, 200).get("grupos"), e.gA);
		assertTrue(delTitular.get("puedeCambiarRallas").asBoolean());
		assertEquals("TAEKWONDO", delTitular.get("deporte").asText());
		assertTrue(delTitular.has("id") && delTitular.has("nombre") && delTitular.has("sede"), "los campos de siempre siguen");

		// Ayudante: ve la ficha, pero no puede cambiarlas.
		JsonNode delAyudante = buscar(leer(get("/api/profesor/alumnos/" + a), tAyudante, 200).get("grupos"), e.gA);
		assertFalse(delAyudante.get("puedeCambiarRallas").asBoolean());
		assertEquals("TAEKWONDO", delAyudante.get("deporte").asText());

		// Otro grupo u otra escuela: sin acceso a la ficha, como hoy.
		assertEquals(403, estado(get("/api/profesor/alumnos/" + a), tTitularB));
		assertEquals(403, estado(get("/api/profesor/alumnos/" + a), tTitularOtra));
	}

	// ------------------------------------------------------------------ utilidades

	private long sistemaDeGrados(EscuelaConSedesDePrueba x) {
		jdbc.update("INSERT INTO sistema_grados (organizacion_id, nombre, plantilla_origen) VALUES (?, 'Sistema IT rayas', NULL)",
				x.org);
		long sistema = jdbc.queryForObject("SELECT MAX(id) FROM sistema_grados WHERE organizacion_id = ?", Long.class,
				x.org);
		jdbc.update("""
				INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden, color_1, color_2, aplica_a, deporte_grado_id)
				VALUES (?, ?, 'BLANCO', 'Blanco IT', 1, '#FFFFFF', NULL, 'TODOS',
				         (SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'BLANCO')),
				       (?, ?, 'AMARILLO', 'Amarillo IT', 2, '#FFFF00', NULL, 'TODOS',
				         (SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'AMARILLO')),
				       (?, ?, 'ROJO', 'Rojo IT', 3, '#FF0000', NULL, 'TODOS',
				         (SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'ROJO')),
				       (?, ?, 'ROJO_NEGRO_1_PUM', 'Rojo-negro IT', 4, '#FF0000', '#000000', 'TODOS',
				         (SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'ROJO_NEGRO_1_PUM')),
				       (?, ?, 'NEGRO_1_DAN', 'Negro IT', 5, '#000000', NULL, 'TODOS',
				         (SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'NEGRO_1_DAN'))""",
				x.org, sistema, x.org, sistema, x.org, sistema, x.org, sistema, x.org, sistema);
		jdbc.update("UPDATE disciplina SET sistema_grados_id = ? WHERE id = ?", sistema, x.disciplina);
		if (x == e) {
			gBlanco = grado(sistema, "BLANCO");
			gAmarillo = grado(sistema, "AMARILLO");
			gRojo = grado(sistema, "ROJO");
			gPum = grado(sistema, "ROJO_NEGRO_1_PUM");
			gDan = grado(sistema, "NEGRO_1_DAN");
		}
		return sistema;
	}

	private long grado(long sistema, String codigo) {
		return jdbc.queryForObject("SELECT id FROM grado WHERE sistema_grados_id = ? AND codigo = ?", Long.class, sistema,
				codigo);
	}

	private long grupo(EscuelaConSedesDePrueba x, String nombre, String deporte, long sede) {
		GrupoConAlumnosDTO dto = new GrupoConAlumnosDTO();
		dto.setNombre(nombre);
		dto.setDeporte(deporte);
		dto.setSedeId(sede);
		return TenantContext.calcularCon(x.org, () -> grupoService.crearGrupo(dto).getId());
	}

	private long alumno(String prefijo, long grupo, Long grado) {
		return alumno(prefijo, grupo, grado, e.disciplina);
	}

	/** Alumno activo de la escuela e, en ese grupo, con esa disciplina en ese grado (o sin grado). */
	private long alumno(String prefijo, long grupo, Long grado, long disciplina) {
		long id = e.alumno("RALLAS" + prefijo + e.marca, e.sA, true);
		jdbc.update("INSERT INTO alumno_grupo (grupo_id, alumno_id) VALUES (?, ?)", grupo, id);
		inscribir(id, grado, disciplina);
		return id;
	}

	private long turnoLunes(long grupo) {
		jdbc.update("""
				INSERT INTO turno (dia_semana, hora_inicio, hora_fin, tipo, grupo_id, organizacion_id)
				VALUES ('Lunes', '17:00', '18:00', NULL, ?, ?)""", grupo, e.org);
		return jdbc.queryForObject("SELECT MAX(id) FROM turno WHERE organizacion_id = ?", Long.class, e.org);
	}

	private void fijar(long alumno, int medias) {
		fijar(alumno, e.disciplina, medias);
	}

	private void fijar(long alumno, long disciplina, int medias) {
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = ? WHERE alumno_id = ? AND disciplina_id = ?", medias,
				alumno, disciplina);
	}

	private void ponerApto(long alumno) {
		jdbc.update("UPDATE alumno_deporte SET apto_para_examen = TRUE WHERE alumno_id = ? AND disciplina_id = ?", alumno,
				e.disciplina);
	}

	/** Cargo de un producto, con su concepto, en la sede A; {@code alumnoDeporte} null como los manuales. */
	private long cargo(long alumno, long producto, Long alumnoDeporte, boolean pagado) {
		jdbc.update("""
				INSERT INTO producto_alumno (alumno_id, producto_id, concepto, precio, cantidad, pagado, fecha_asignacion,
				  fecha_pago, organizacion_id, sede_id, alumno_deporte_id)
				SELECT ?, p.id, p.concepto, p.precio, 1, ?, '2026-10-20', ?, ?, ?, ? FROM producto p WHERE p.id = ?""",
				alumno, pagado, pagado ? "2026-10-20" : null, e.org, e.sA, alumnoDeporte, producto);
		return jdbc.queryForObject("SELECT MAX(id) FROM producto_alumno WHERE alumno_id = ?", Long.class, alumno);
	}

	private void cobro(long alumno, long cargo, String estado) {
		jdbc.update("""
				INSERT INTO cobro (organizacion_id, producto_alumno_id, sede_id, alumno_id, concepto, importe, metodo,
				  fecha_cobro, origen, estado, anulado_en) VALUES (?, ?, ?, ?, 'CARGO IT RAYAS', 25.00, 'EFECTIVO',
				  '2026-10-21 12:00:00', 'TESORERIA', ?, ?)""", e.org, cargo, e.sA, alumno, estado,
				"ANULADO".equals(estado) ? "2026-10-22 12:00:00" : null);
	}

	private long convocatoria(String fecha, long disciplina) {
		jdbc.update("INSERT INTO convocatoria (fecha_convocatoria, organizacion_id, disciplina_id) VALUES (?, ?, ?)", fecha,
				e.org, disciplina);
		return jdbc.queryForObject("SELECT MAX(id) FROM convocatoria WHERE organizacion_id = ?", Long.class, e.org);
	}

	private void apuntar(long alumno, long convocatoria, Long cargo, long alumnoDeporte, String gradoSiguiente) {
		Boolean pagado = cargo == null ? Boolean.FALSE
				: jdbc.queryForObject("SELECT pagado FROM producto_alumno WHERE id = ?", Boolean.class, cargo);
		jdbc.update("""
				INSERT INTO alumno_convocatoria (cuantia_examen, pagado, alumno_id, convocatoria_id, grado_actual,
				  grado_siguiente, organizacion_id, producto_alumno_id, alumno_deporte_id)
				VALUES (25, ?, ?, ?, 'AMARILLO', ?, ?, ?, ?)""", pagado, alumno, convocatoria, gradoSiguiente, e.org, cargo,
				alumnoDeporte);
	}

	private boolean existeCargo(long cargo) {
		return jdbc.queryForObject("SELECT COUNT(*) FROM producto_alumno WHERE id = ?", Integer.class, cargo) == 1;
	}

	private boolean apuntado(long alumno, long convocatoria) {
		return jdbc.queryForObject("SELECT COUNT(*) FROM alumno_convocatoria WHERE alumno_id = ? AND convocatoria_id = ?",
				Integer.class, alumno, convocatoria) == 1;
	}

	private int cargosDe(long alumno) {
		return jdbc.queryForObject("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ?", Integer.class, alumno);
	}

	/** Encargo en curso (PEDIDO) de ese cargo. */
	private void encargoEnCurso(long cargo) {
		jdbc.update("""
				INSERT INTO solicitud (organizacion_id, sede_id, tipo, estado, solicitado_por_usuario_id, solicitado_en,
				  motivo, producto_id, producto_alumno_id, alumno_id, concepto, importe)
				SELECT organizacion_id, sede_id, 'ENCARGO', 'PEDIDO', ?, NOW(6), 'IT rayas', producto_id, id, alumno_id,
				  concepto, 25.00 FROM producto_alumno WHERE id = ?""", titular, cargo);
	}

	/** El aviso y el paso confirmado dan 409 con ese mensaje y no cambia nada (medias, apto ni registro). */
	private void exigir409SinCambios(long alumno, String esperado, List<Long> pases, List<Long> convocatorias)
			throws Exception {
		MvcResult r = peticion(get(prof(e.gA, alumno) + "/al-quitar"), tTitular);
		assertEquals(409, r.getResponse().getStatus());
		assertEquals(esperado, mensaje(r));
		r = peticion(quitar(prof(e.gA, alumno), -1, true, pases, convocatorias), tTitular);
		assertEquals(409, r.getResponse().getStatus());
		assertEquals(esperado, mensaje(r));
		assertEquals(10, medias(alumno));
		assertTrue(apto(alumno));
		assertTrue(registroDe(alumno).isEmpty());
	}

	/**
	 * Otra transacción (conexión aparte) bloquea una fila ({@code bloquear}) y la cambia ({@code cambiar}) sin confirmar;
	 * la petición, en otro hilo, tiene que esperar a ese bloqueo. Al verla esperando se confirma el cambio y se devuelve
	 * la respuesta de la petición.
	 */
	private MvcResult conFilaBloqueada(String bloquear, String cambiar, long id, Callable<MvcResult> accion)
			throws Exception {
		ExecutorService hilo = Executors.newSingleThreadExecutor();
		try (Connection bloqueo = dataSource.getConnection()) {
			bloqueo.setAutoCommit(false);
			boolean confirmado = false;
			try {
				try (PreparedStatement sentencia = bloqueo.prepareStatement(bloquear)) {
					sentencia.setLong(1, id);
					sentencia.executeQuery().close();
				}
				try (PreparedStatement sentencia = bloqueo.prepareStatement(cambiar)) {
					sentencia.setLong(1, id);
					assertEquals(1, sentencia.executeUpdate());
				}
				Future<MvcResult> peticion = hilo.submit(accion);
				esperarBloqueado(peticion);
				bloqueo.commit();
				confirmado = true;
				return peticion.get(60, TimeUnit.SECONDS);
			} finally {
				if (!confirmado) {
					bloqueo.rollback();
				}
				bloqueo.setAutoCommit(true);
			}
		} finally {
			hilo.shutdownNow();
		}
	}

	/**
	 * Espera a que MySQL tenga una espera de bloqueo de InnoDB, sin dormir un tiempo fijo. Se mira
	 * {@code performance_schema.data_lock_waits} con root (en una conexión aparte): {@code information_schema.innodb_trx}
	 * es una caché que no se refresca si se lee cada menos de 0,1 s, y con este bucle nunca llegaba a verla.
	 */
	private void esperarBloqueado(Future<?> tarea) throws Exception {
		long limite = System.nanoTime() + TimeUnit.SECONDS.toNanos(30);
		try (Connection root = DriverManager.getConnection(MYSQL.getJdbcUrl(), "root", MYSQL.getPassword());
				Statement consulta = root.createStatement()) {
			while (System.nanoTime() < limite) {
				try (ResultSet fila = consulta
						.executeQuery("SELECT COUNT(*) FROM performance_schema.data_lock_waits")) {
					fila.next();
					if (fila.getInt(1) > 0) {
						return;
					}
				}
				if (tarea.isDone()) {
					fail("Terminó sin esperar el bloqueo de la fila.");
				}
			}
		}
		fail("Nadie llegó a esperar el bloqueo de la fila.");
	}

	private static MockHttpServletRequestBuilder quitar(String ruta, int paso, boolean confirmar, List<Long> pases,
			List<Long> convocatorias) {
		StringBuilder cuerpo = new StringBuilder("{\"paso\":").append(paso).append(",\"confirmarQuitarApto\":")
				.append(confirmar);
		if (pases != null) {
			cuerpo.append(",\"pasesABorrar\":").append(pases);
		}
		if (convocatorias != null) {
			cuerpo.append(",\"convocatoriasASalir\":").append(convocatorias);
		}
		return post(ruta).contentType(MediaType.APPLICATION_JSON).content(cuerpo.append('}').toString());
	}

	private static JsonNode buscarConvocatoria(JsonNode lista, long convocatoria) {
		for (JsonNode c : lista) {
			if (c.get("convocatoriaId").asLong() == convocatoria) {
				return c;
			}
		}
		throw new AssertionError("Sin la convocatoria " + convocatoria + " en " + lista);
	}

	private double cuantia(long alumnoDeporte) {
		return jdbc.queryForObject("SELECT cuantia_tarifa FROM alumno_deporte WHERE id = ?", Double.class, alumnoDeporte);
	}

	/** Inscripción activa del alumno en esa disciplina y ese grado (como {@link #alumno}, para un alumno ya creado). */
	private void inscribir(long alumno, Long grado, long disciplina) {
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, alumno_id, competidor, principal, tiene_licencia,
				  organizacion_id, fecha_alta, fecha_alta_inicial, disciplina_id, grado_id, fecha_grado)
				VALUES (TRUE, FALSE, ?, 0, 1, 0, ?, '2023-09-01', '2023-09-01', ?, ?, '2025-01-10')""", alumno, e.org,
				disciplina, grado);
	}

	private int medias(long alumno) {
		return medias(alumno, e.disciplina);
	}

	private int medias(long alumno, long disciplina) {
		return jdbc.queryForObject("SELECT medias_rallas FROM alumno_deporte WHERE alumno_id = ? AND disciplina_id = ?",
				Integer.class, alumno, disciplina);
	}

	private boolean apto(long alumno) {
		return Boolean.TRUE.equals(jdbc.queryForObject(
				"SELECT apto_para_examen FROM alumno_deporte WHERE alumno_id = ? AND disciplina_id = ?", Boolean.class,
				alumno, e.disciplina));
	}

	private boolean quitado(long alumno) {
		return Boolean.TRUE.equals(jdbc.queryForObject(
				"SELECT apto_quitado_a_mano FROM alumno_deporte WHERE alumno_id = ? AND disciplina_id = ?", Boolean.class,
				alumno, e.disciplina));
	}

	private boolean activa(long disciplina) {
		return Boolean.TRUE.equals(
				jdbc.queryForObject("SELECT rallas_activas FROM disciplina WHERE id = ?", Boolean.class, disciplina));
	}

	private long alumnoDeporte(long alumno, long disciplina) {
		return jdbc.queryForObject("SELECT id FROM alumno_deporte WHERE alumno_id = ? AND disciplina_id = ?", Long.class,
				alumno, disciplina);
	}

	/** Resúmenes del registro de rallas de ese alumno, en orden. */
	private List<String> registroDe(long alumno) {
		return jdbc.queryForList("""
				SELECT resumen FROM auditoria_evento WHERE modulo = 'rallas' AND recurso_id = ? AND resumen LIKE 'RALLAS %'
				ORDER BY id""", String.class, alumno);
	}

	private long registroConfiguracion() {
		return jdbc.queryForObject("""
				SELECT COUNT(*) FROM auditoria_evento WHERE modulo = 'rallas'
				AND (resumen LIKE 'RALLAS ACTIVADAS%' OR resumen LIKE 'RALLAS DESACTIVADAS%')""", Long.class);
	}

	private static String prof(long grupo, long alumno) {
		return "/api/profesor/grupos/" + grupo + "/alumnos/" + alumno + "/rallas";
	}

	private static String gest(long grupo, long alumno) {
		return "/api/grupos/" + grupo + "/alumnos/" + alumno + "/rallas";
	}

	private static MockHttpServletRequestBuilder paso(String ruta, int paso) {
		return post(ruta).contentType(MediaType.APPLICATION_JSON).content("{\"paso\":" + paso + "}");
	}

	private static MockHttpServletRequestBuilder configurar(String cuerpo) {
		return put("/api/admin/configuracion/rallas").contentType(MediaType.APPLICATION_JSON).content(cuerpo);
	}

	private static MockHttpServletRequestBuilder cambiarGrado(long alumno, String grado) {
		return put("/api/alumnos/" + alumno + "/deportes/TAEKWONDO/grado").contentType(MediaType.APPLICATION_JSON)
				.content("{\"nuevoGrado\":\"" + grado + "\"}");
	}

	private void ahora(String fechaHora) {
		when(reloj.instant()).thenReturn(LocalDateTime.parse(fechaHora).atZone(ValidacionRelojConfig.ZONA).toInstant());
	}

	private long soloProfesor(EscuelaConSedesDePrueba x, String nombre) {
		long id = x.cuenta(usuarios, nombre);
		membresia(x, id, "PROFESOR");
		return id;
	}

	private void membresia(EscuelaConSedesDePrueba x, long usuario, String rol) {
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, ?)", usuario, x.org, rol);
	}

	private void asignar(EscuelaConSedesDePrueba x, long profesor, long grupo, String rol) {
		jdbc.update("INSERT INTO asignacion_profesor (organizacion_id, usuario_id, grupo_id, rol) VALUES (?, ?, ?, ?)",
				x.org, profesor, grupo, rol);
	}

	private static JsonNode disciplina(JsonNode lista, String codigo) {
		for (JsonNode d : lista) {
			if (codigo.equals(d.get("deporte").asText())) {
				return d;
			}
		}
		throw new AssertionError("Sin " + codigo + " en " + lista);
	}

	private static JsonNode deporteDe(JsonNode alumnos, long alumno, String deporte) {
		return deporte(buscar(alumnos, alumno), deporte);
	}

	private static JsonNode deporte(JsonNode alumno, String codigo) {
		for (JsonNode d : alumno.get("deportes")) {
			if (codigo.equals(d.get("deporte").asText())) {
				return d;
			}
		}
		throw new AssertionError("Sin " + codigo + " en " + alumno);
	}

	private static JsonNode buscar(JsonNode alumnos, long id) {
		for (JsonNode alumno : alumnos) {
			if (alumno.get("id").asLong() == id) {
				return alumno;
			}
		}
		throw new AssertionError("Sin el alumno " + id + " en " + alumnos);
	}

	private static JsonNode jsonNulo(JsonNode nodo) {
		return nodo == null || nodo.isNull() ? null : nodo;
	}

	private static Set<String> campos(JsonNode nodo) {
		Set<String> campos = new TreeSet<>();
		for (Iterator<String> it = nodo.fieldNames(); it.hasNext();) {
			campos.add(it.next());
		}
		return campos;
	}

	private static List<Integer> enParalelo(Callable<Integer> primera, Callable<Integer> segunda) throws Exception {
		ExecutorService executor = Executors.newFixedThreadPool(2);
		CountDownLatch preparados = new CountDownLatch(2);
		CountDownLatch salida = new CountDownLatch(1);
		try {
			List<Future<Integer>> futuros = new ArrayList<>();
			for (Callable<Integer> accion : List.of(primera, segunda)) {
				futuros.add(executor.submit(() -> {
					preparados.countDown();
					if (!salida.await(10, TimeUnit.SECONDS)) {
						throw new IllegalStateException("No arrancaron ambas peticiones.");
					}
					return accion.call();
				}));
			}
			assertTrue(preparados.await(10, TimeUnit.SECONDS));
			salida.countDown();
			List<Integer> estados = new ArrayList<>();
			for (Future<Integer> futuro : futuros) {
				estados.add(futuro.get(60, TimeUnit.SECONDS));
			}
			estados.sort(Integer::compareTo);
			return estados;
		} finally {
			salida.countDown();
			executor.shutdownNow();
		}
	}

	private JsonNode leer(MockHttpServletRequestBuilder peticion, String token, int esperado) throws Exception {
		MvcResult r = peticion(peticion, token);
		assertEquals(esperado, r.getResponse().getStatus(), r.getResponse().getContentAsString());
		return json.readTree(r.getResponse().getContentAsString());
	}

	private int estado(MockHttpServletRequestBuilder peticion, String token) throws Exception {
		return peticion(peticion, token).getResponse().getStatus();
	}

	private MvcResult peticion(MockHttpServletRequestBuilder peticion, String token) throws Exception {
		return mvc.perform(peticion.cookie(new Cookie("jwt", token))).andReturn();
	}

	private String mensaje(MvcResult r) throws Exception {
		return json.readTree(r.getResponse().getContentAsString()).get("mensaje").asText();
	}
}
