package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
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
import java.util.stream.Collectors;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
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

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.config.ValidacionRelojConfig;
import com.taemoi.project.dtos.response.GrupoConAlumnosDTO;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.JwtService;

import jakarta.persistence.EntityManagerFactory;
import jakarta.servlet.http.Cookie;

/**
 * Pasar lista (decisión 324, fase3-pasar-lista.md) contra MySQL, por los dos prefijos: acceso (grupo ajeno, otra escuela,
 * responsable de sede, sesión solo-profesor), validaciones del PUT, lista de un turno (y no del grupo), que coincide con
 * el PDF, resumen y detalle mensual, y los flujos de borrado y anonimización. «Hoy» es el {@code Clock} simulado: el
 * lunes 26/10/2026 a las 20:30 salvo que el test lo cambie.
 *
 * <p>Escuela sintética ({@link EscuelaConSedesDePrueba}) y otra para el aislamiento; cada test crea su propio grupo, así
 * que el orden no importa. Datos inventados.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AsistenciaIntegrationTest extends MySqlIntegrationTest {

	private static final String LUNES = "2026-10-26";
	private static final Set<String> CLAVES_CLASE = Set.of("turnoId", "fecha", "horaInicio", "horaFin", "pasada",
			"presentes", "total", "alumnos", "festivo", "festivoConLista");
	/** Rallas (decisiones 510-513): {@code genero} y {@code puedeCambiarRallas}; ninguno es salud ni contacto. */
	private static final Set<String> CLAVES_ALUMNO = Set.of("id", "nombre", "apellidos", "presente", "deportes",
			"motivo", "genero", "puedeCambiarRallas", "pagosVencidos");

	@Autowired MockMvc mvc;
	@Autowired ObjectMapper json;
	@Autowired JdbcTemplate jdbc;
	@Autowired JwtService jwtService;
	@Autowired UsuarioRepository usuarios;
	@Autowired GrupoService grupoService;
	@Autowired EntityManagerFactory emf;

	@MockitoBean JavaMailSender mailSender;
	@MockitoBean Clock reloj;

	EscuelaConSedesDePrueba e;
	EscuelaConSedesDePrueba otra;
	long profA, profB, profMixto, propietario, propietarioProfesor, profOtra;
	String tProfA, tProfB, tProfMixto, tGestor, tPropietario, tPropietarioProfesor, tResp, tProfOtra, tGestorOtra;

	@BeforeAll
	void preparar() {
		e = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-lista");
		otra = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-lista-otra");

		profA = soloProfesor(e, "profa");
		asignar(e, profA, e.gA);
		profB = soloProfesor(e, "profb");
		asignar(e, profB, e.gB);
		// Familia + responsable de la sede A + profesor de gB (sede B): la sesión pasa la URL de gestión.
		profMixto = e.cuentaFamilia(usuarios, "mixto");
		membresia(e, profMixto, "PROFESOR");
		responsableDeSede(e, profMixto, e.sA);
		asignar(e, profMixto, e.gB);
		propietario = e.cuenta(usuarios, "propietario");
		membresia(e, propietario, "PROPIETARIO");
		propietarioProfesor = e.cuenta(usuarios, "propietarioprofesor");
		membresia(e, propietarioProfesor, "PROPIETARIO");
		membresia(e, propietarioProfesor, "PROFESOR");
		profOtra = soloProfesor(otra, "profotra");
		asignar(otra, profOtra, otra.gA);

		tProfA = e.token(jwtService, usuarios, profA);
		tProfB = e.token(jwtService, usuarios, profB);
		tProfMixto = e.token(jwtService, usuarios, profMixto);
		tGestor = e.token(jwtService, usuarios, e.gestor);
		tPropietario = e.token(jwtService, usuarios, propietario);
		tPropietarioProfesor = e.token(jwtService, usuarios, propietarioProfesor);
		tResp = e.token(jwtService, usuarios, e.respA);
		tProfOtra = otra.token(jwtService, usuarios, profOtra);
		tGestorOtra = otra.token(jwtService, usuarios, otra.gestor);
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

	// ------------------------------------------------------------------ acceso

	@Test
	void grupoAjeno_403_enLasCincoRutas() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sB, profB);
		String base = "/api/profesor/grupos/" + f.grupo;
		assertEquals(403, estado(get(base + "/clases"), tProfA));
		assertEquals(403, estado(head(base + "/clases"), tProfA));
		assertEquals(403, estado(get(base + "/clases/" + f.turno + "/" + LUNES), tProfA));
		assertEquals(403, estado(guardar(base, f.turno, LUNES, f.a), tProfA));
		assertEquals(403, estado(get(base + "/asistencia/resumen?year=2026&month=10"), tProfA));
		assertEquals(403, estado(get(base + "/alumnos/" + f.a + "/asistencia?year=2026&month=10"), tProfA));
		assertEquals(403, estado(get("/api/profesor/grupos/999999999/clases"), tProfA), "inexistente, sin revelarlo");
		assertEquals(0, clasesDe(f.grupo));
	}

	@Test
	void gestionSinPROFESOR_noEntraPorLaRutaDelProfesor() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		assertEquals(403, estado(get("/api/profesor/grupos/" + f.grupo + "/clases"), tGestor));
		assertEquals(403, estado(guardar("/api/profesor/grupos/" + f.grupo, f.turno, LUNES, f.a), tPropietario));
	}

	/** Por la ruta del profesor solo cuentan sus grupos asignados, también con el alcance total del propietario. */
	@Test
	void propietarioConProfesor_grupoNoAsignado_403_enLasCincoRutas_yElPutNoEscribe() throws Exception {
		Fijo suyo = grupoConDosAlumnos(e.sA, propietarioProfesor);
		Fijo ajeno = grupoConDosAlumnos(e.sB, profB);
		String base = "/api/profesor/grupos/" + ajeno.grupo;
		assertEquals(403, estado(get(base + "/clases"), tPropietarioProfesor));
		assertEquals(403, estado(get(base + "/clases/" + ajeno.turno + "/" + LUNES), tPropietarioProfesor));
		assertEquals(403, estado(guardar(base, ajeno.turno, LUNES, ajeno.a), tPropietarioProfesor));
		assertEquals(403, estado(get(base + "/asistencia/resumen?year=2026&month=10"), tPropietarioProfesor));
		assertEquals(403, estado(get(base + "/alumnos/" + ajeno.a + "/asistencia?year=2026&month=10"),
				tPropietarioProfesor));
		assertEquals(0, clasesDe(ajeno.grupo));
		assertEquals(0, filas(ajeno.grupo));

		assertEquals(200, estado(get("/api/profesor/grupos/" + suyo.grupo + "/clases"), tPropietarioProfesor), "el suyo, sí");
		assertEquals(200, estado(get("/api/grupos/" + ajeno.grupo + "/clases"), tPropietarioProfesor), "por gestión, sí");
	}

	@Test
	void otraEscuela_sinAccesoNiFiltracion() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		String gestion = "/api/grupos/" + f.grupo;
		guardarOk("/api/profesor/grupos/" + f.grupo, f.turno, LUNES, tProfA, f.a);

		// Profesor de otra escuela: 403, como cualquier grupo que no es suyo.
		assertEquals(403, estado(get("/api/profesor/grupos/" + f.grupo + "/clases"), tProfOtra));
		assertEquals(403, estado(get("/api/profesor/grupos/" + f.grupo + "/asistencia/resumen?year=2026&month=10"),
				tProfOtra));
		// Gestor de otra escuela: su alcance total pasa @acceso, pero el grupo no existe en su escuela: 404.
		assertEquals(404, estado(get(gestion + "/clases"), tGestorOtra));
		assertEquals(404, estado(get(gestion + "/clases/" + f.turno + "/" + LUNES), tGestorOtra));
		assertEquals(404, estado(guardar(gestion, f.turno, LUNES), tGestorOtra));
		assertEquals(404, estado(get(gestion + "/asistencia/resumen?year=2026&month=10"), tGestorOtra));
		assertEquals(404, estado(get(gestion + "/alumnos/" + f.a + "/asistencia?year=2026&month=10"), tGestorOtra));
		assertEquals(1, filasPresentes(f.grupo), "no ha cambiado nada");

		// Un turno de otra escuela bajo un grupo propio tampoco existe.
		assertEquals(404, estado(guardar(gestion, otra.tA, LUNES), tGestor));
		assertEquals(404, estado(get(gestion + "/clases/" + otra.tA + "/" + LUNES), tGestor));
		assertEquals(404, estado(get("/api/grupos/" + otra.gA + "/clases"), tGestor));
	}

	@Test
	void turnoDeOtroGrupo_404_sinRevelarNada() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		Fijo ajeno = grupoConDosAlumnos(e.sB, profB);
		for (String base : List.of("/api/profesor/grupos/" + f.grupo, "/api/grupos/" + f.grupo)) {
			String token = base.contains("profesor") ? tProfA : tGestor;
			MvcResult lectura = peticion(get(base + "/clases/" + ajeno.turno + "/" + LUNES), token);
			assertEquals(404, lectura.getResponse().getStatus());
			MvcResult escritura = peticion(guardar(base, ajeno.turno, LUNES, ajeno.a), token);
			assertEquals(404, escritura.getResponse().getStatus());
			assertEquals("La clase no existe.", mensaje(escritura));
			assertEquals(404, estado(guardar(base, 999999999L, LUNES), token));
		}
		assertEquals(0, clasesDe(ajeno.grupo));
	}

	@Test
	void responsableFueraDeSusSedes_403_yEnLaSuya200() throws Exception {
		Fijo suya = grupoConDosAlumnos(e.sA, profA);
		Fijo ajena = grupoConDosAlumnos(e.sB, profB);
		String fuera = "/api/grupos/" + ajena.grupo;
		assertEquals(403, estado(get(fuera + "/clases"), tResp));
		assertEquals(403, estado(get(fuera + "/clases/" + ajena.turno + "/" + LUNES), tResp));
		assertEquals(403, estado(guardar(fuera, ajena.turno, LUNES, ajena.a), tResp));
		assertEquals(403, estado(get(fuera + "/asistencia/resumen?year=2026&month=10"), tResp));
		assertEquals(403, estado(get(fuera + "/alumnos/" + ajena.a + "/asistencia?year=2026&month=10"), tResp));
		assertEquals(0, clasesDe(ajena.grupo));

		String dentro = "/api/grupos/" + suya.grupo;
		assertEquals(200, estado(get(dentro + "/clases"), tResp));
		assertEquals(200, estado(guardar(dentro, suya.turno, LUNES, suya.a), tResp));
		assertEquals(200, estado(get(dentro + "/asistencia/resumen?year=2026&month=10"), tResp));
		assertEquals(200, estado(get(dentro + "/alumnos/" + suya.a + "/asistencia?year=2026&month=10"), tResp));
	}

	/** Da clase en gB (sede B) y es responsable de la sede A: por gestión solo entra en su sede. */
	@Test
	void responsableQueEsProfesorDeOtraSede_noEntraPorGestion() throws Exception {
		assertEquals(200, estado(get("/api/profesor/grupos/" + e.gB + "/clases"), tProfMixto), "como profesor, sí");
		assertEquals(403, estado(get("/api/grupos/" + e.gB + "/clases"), tProfMixto));
		assertEquals(403, estado(get("/api/grupos/" + e.gB + "/asistencia/resumen?year=2026&month=10"), tProfMixto));
		assertEquals(200, estado(get("/api/grupos/" + e.gA + "/clases"), tProfMixto), "su sede");
	}

	@Test
	void sesionSoloProfesor_noEntraPorGestion_niEnSuGrupo() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		String base = "/api/grupos/" + f.grupo;
		assertEquals(403, estado(get(base + "/clases"), tProfA));
		assertEquals(403, estado(get(base + "/clases/" + f.turno + "/" + LUNES), tProfA));
		assertEquals(403, estado(guardar(base, f.turno, LUNES, f.a), tProfA));
		assertEquals(403, estado(get(base + "/asistencia/resumen?year=2026&month=10"), tProfA));
		assertEquals(403, estado(get(base + "/alumnos/" + f.a + "/asistencia?year=2026&month=10"), tProfA));
	}

	@Test
	void gestion_grupoInexistente_404() throws Exception {
		assertEquals(404, estado(get("/api/grupos/999999999/clases"), tGestor));
	}

	// ------------------------------------------------------------------ validaciones del PUT

	@Test
	void idFueraDeLaLista_400_sinEscribirNada() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		long deOtroTurno = alumno("FUERA", f.grupo);
		MvcResult r = peticion(guardar("/api/profesor/grupos/" + f.grupo, f.turno, LUNES, f.a, deOtroTurno), tProfA);
		assertEquals(400, r.getResponse().getStatus());
		assertEquals("Hay alumnos que no están en esta lista.", mensaje(r));
		assertEquals(400, estado(guardar("/api/profesor/grupos/" + f.grupo, f.turno, LUNES, e.aB), tProfA));
		assertEquals(400, estado(guardar("/api/profesor/grupos/" + f.grupo, f.turno, LUNES, otra.aA), tProfA));
		assertEquals(0, clasesDe(f.grupo));
	}

	@Test
	void diaDeLaSemanaEquivocado_400() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		for (String fecha : List.of("2026-10-25", "2026-10-20")) {
			MvcResult r = peticion(guardar("/api/profesor/grupos/" + f.grupo, f.turno, fecha, f.a), tProfA);
			assertEquals(400, r.getResponse().getStatus(), fecha);
			assertEquals("Ese día no hay clase de este turno.", mensaje(r));
			assertEquals(400, estado(guardar("/api/grupos/" + f.grupo, f.turno, fecha, f.a), tGestor), "gestión, igual");
		}
		assertEquals(400, estado(get("/api/grupos/" + f.grupo + "/clases/" + f.turno + "/2026-10-20"), tGestor));
		assertEquals(0, clasesDe(f.grupo));
	}

	@Test
	void fechaFutura_400_paraTodos() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		MvcResult r = peticion(guardar("/api/profesor/grupos/" + f.grupo, f.turno, "2026-11-02", f.a), tProfA);
		assertEquals(400, r.getResponse().getStatus());
		assertEquals("No se puede pasar lista de una fecha futura.", mensaje(r));
		assertEquals(400, estado(guardar("/api/grupos/" + f.grupo, f.turno, "2026-11-02", f.a), tGestor));
		assertEquals(0, clasesDe(f.grupo));
	}

	/** «Hoy» es el de Madrid: a las 00:30 del lunes, en UTC aún es domingo, y el lunes ya se puede pasar. */
	@Test
	void hoyEsEuropeMadrid_noUtc() throws Exception {
		ahora("2026-10-26T00:30:00");
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		assertEquals(200, estado(guardar("/api/profesor/grupos/" + f.grupo, f.turno, LUNES, f.a), tProfA));
	}

	@Test
	void fechaNoValida_400_yPresentesObligatorios() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		String base = "/api/profesor/grupos/" + f.grupo;
		for (String fecha : List.of("no-es-fecha", "2026-02-30", "26-10-2026", "1800-01-06")) {
			assertEquals(400, estado(get(base + "/clases/" + f.turno + "/" + fecha), tProfA), fecha);
			assertEquals(400, estado(guardar(base, f.turno, fecha, f.a), tProfA), fecha);
		}
		String ruta = base + "/clases/" + f.turno + "/" + LUNES;
		for (String cuerpo : List.of("{}", "{\"presentes\":null}", "{\"presentes\":[null]}")) {
			MvcResult r = peticion(put(ruta).contentType(MediaType.APPLICATION_JSON).content(cuerpo), tProfA);
			assertEquals(400, r.getResponse().getStatus(), cuerpo);
			assertEquals("Falta la lista de presentes.", mensaje(r), cuerpo);
		}
		assertEquals(0, clasesDe(f.grupo));
	}

	@Test
	void turnoSinAlumnos_400_sinCrearLaClase() throws Exception {
		long grupo = grupoNuevo(e.sA, profA);
		long turno = turno(grupo, "Lunes", "18:00", "19:00");
		MvcResult r = peticion(guardar("/api/profesor/grupos/" + grupo, turno, LUNES), tProfA);
		assertEquals(400, r.getResponse().getStatus());
		assertEquals("Este turno no tiene alumnos.", mensaje(r));
		assertEquals(0, clasesDe(grupo));
	}

	@Test
	void turnoConHoraDeMasDeCincoCaracteres_400_no500() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		jdbc.update("UPDATE turno SET hora_fin = '19:00:00' WHERE id = ?", f.turno);
		MvcResult r = peticion(guardar("/api/profesor/grupos/" + f.grupo, f.turno, LUNES, f.a), tProfA);
		assertEquals(400, r.getResponse().getStatus());
		assertEquals("Este turno no tiene un horario válido.", mensaje(r));
	}

	/** Lunes 26: el lunes 12 (14 días) entra; el domingo 11 (15) y el lunes 5 (21), no. Gestión, sin límite. */
	@Test
	void limiteDe14Dias_paraProfesor_ySinLimiteParaGestion() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		long domingo = turno(f.grupo, "Domingo", "10:00", "11:00");
		e.enTurno(domingo, f.a);
		String profesor = "/api/profesor/grupos/" + f.grupo;
		String gestion = "/api/grupos/" + f.grupo;

		assertEquals(200, estado(guardar(profesor, f.turno, "2026-10-12", f.a), tProfA), "14 días, incluido");
		MvcResult quince = peticion(guardar(profesor, domingo, "2026-10-11", f.a), tProfA);
		assertEquals(400, quince.getResponse().getStatus(), "15 días");
		assertEquals("Solo puedes pasar lista de los últimos 14 días.", mensaje(quince));
		assertEquals(400, estado(guardar(profesor, f.turno, "2026-10-05", f.a), tProfA), "21 días");

		assertEquals(200, estado(guardar(gestion, domingo, "2026-10-11", f.a), tGestor));
		assertEquals(200, estado(guardar(gestion, f.turno, "2026-10-05", f.a), tGestor));
		assertEquals(200, estado(guardar(gestion, f.turno, "2025-09-01", f.a), tGestor), "un año atrás");
		assertEquals(200, estado(guardar(gestion, f.turno, "2026-10-05", f.a), tResp), "el responsable también");
	}

	// ------------------------------------------------------------------ guardar

	@Test
	void putIdempotente_yCorreccion_unaFilaPorAlumno_yMarcas() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		String base = "/api/profesor/grupos/" + f.grupo;
		ahora("2026-10-26T18:30:00");

		JsonNode primera = leer(guardar(base, f.turno, LUNES, f.a), tProfA, 200);
		assertEquals(CLAVES_CLASE, campos(primera));
		assertEquals(f.turno, primera.get("turnoId").asLong());
		assertEquals(LUNES, primera.get("fecha").asText());
		assertEquals("18:00", primera.get("horaInicio").asText());
		assertEquals("19:00", primera.get("horaFin").asText());
		assertFalse(primera.get("pasada").asBoolean(), "aún no ha terminado");
		assertEquals(1, primera.get("presentes").asInt());
		assertEquals(2, primera.get("total").asInt());
		assertEquals(2, primera.get("alumnos").asInt());
		var creada = jdbc.queryForMap("SELECT * FROM clase_asistencia WHERE grupo_id = ?", f.grupo);
		assertEquals(profA, ((Number) creada.get("registrado_por_usuario_id")).longValue());
		assertEquals(e.org, ((Number) creada.get("organizacion_id")).longValue());
		assertNull(creada.get("modificado_en"), "la primera vez no hay modificación");
		assertNull(creada.get("modificado_por_usuario_id"));
		assertEquals(2, filas(f.grupo), "una fila por cada alumno, presente o no");
		assertEquals(1, filasPresentes(f.grupo));

		// Lo mismo otra vez: nada cambia salvo la marca.
		ahora("2026-10-26T18:40:00");
		JsonNode repetida = leer(guardar(base, f.turno, LUNES, f.a), tProfA, 200);
		assertEquals(primera, repetida);
		assertEquals(1, clasesDe(f.grupo));
		assertEquals(2, filas(f.grupo));
		assertEquals(1, filasPresentes(f.grupo));

		// Corrige gestión: gana la última escritura, con su marca.
		ahora("2026-10-27T09:00:00");
		JsonNode corregida = leer(guardar("/api/grupos/" + f.grupo, f.turno, LUNES, f.b), tGestor, 200);
		assertEquals(1, corregida.get("presentes").asInt());
		assertTrue(corregida.get("pasada").asBoolean());
		assertEquals(1, clasesDe(f.grupo));
		var modificada = jdbc.queryForMap("SELECT * FROM clase_asistencia WHERE grupo_id = ?", f.grupo);
		assertEquals(e.gestor, ((Number) modificada.get("modificado_por_usuario_id")).longValue());
		assertEquals(profA, ((Number) modificada.get("registrado_por_usuario_id")).longValue(), "quien la registró sigue");
		assertEquals(creada.get("registrado_en"), modificada.get("registrado_en"));
		assertEquals(LocalDateTime.parse("2026-10-27T09:00:00"), modificada.get("modificado_en"));
		assertFalse(presenteEnLista(leer(get("/api/grupos/" + f.grupo + "/clases/" + f.turno + "/" + LUNES), tGestor, 200),
				f.a));
		assertTrue(presenteEnLista(leer(get(base + "/clases/" + f.turno + "/" + LUNES), tProfA, 200), f.b));

		// Vacía: todos faltan, y siguen contando.
		assertEquals(0, leer(guardar(base, f.turno, LUNES), tProfA, 200).get("presentes").asInt());
		assertEquals(2, filas(f.grupo));
		assertEquals(0, filasPresentes(f.grupo));
	}

	@Test
	void idsRepetidosEnElCuerpo_cuentanUnaVez() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		JsonNode clase = leer(guardar("/api/profesor/grupos/" + f.grupo, f.turno, LUNES, f.a, f.a), tProfA, 200);
		assertEquals(1, clase.get("presentes").asInt());
		assertEquals(1, filasPresentes(f.grupo));
	}

	@Test
	void unaFilaDeAuditoriaPorPut_yUltimaCorreccion() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		String base = "/api/profesor/grupos/" + f.grupo;
		String ruta = base + "/clases/" + f.turno + "/" + LUNES;
		leer(guardar(base, f.turno, LUNES, f.a), tProfA, 200);
		leer(guardar(base, f.turno, LUNES, f.a), tProfA, 200);
		List<String> resumenes = jdbc.queryForList(
				"SELECT resumen FROM auditoria_evento WHERE endpoint = ? ORDER BY id", String.class, ruta);
		assertEquals(2, resumenes.size(), resumenes.toString());
		long clase = jdbc.queryForObject("SELECT id FROM clase_asistencia WHERE grupo_id = ?", Long.class, f.grupo);
		String cuerpo = "clase=#" + clase + " grupo=#" + f.grupo + " turno=#" + f.turno;
		assertEquals("PROFESOR ASISTENCIA_REGISTRADA " + cuerpo, resumenes.get(0));
		assertEquals("PROFESOR ASISTENCIA_CORREGIDA " + cuerpo, resumenes.get(1));
		String detalle = jdbc.queryForObject(
				"SELECT COALESCE(payload_json, '') FROM auditoria_evento WHERE endpoint = ? ORDER BY id LIMIT 1", String.class,
				ruta);
		assertFalse(detalle.contains(String.valueOf(f.a)), "el 2xx no guarda el cuerpo");
	}

	/** Un 4xx pasa por el filtro genérico, que guarda el cuerpo: esa fila sobreviviría a la anonimización del alumno. */
	@Test
	void put400_laAuditoriaNoGuardaLosIds_enNingunPrefijo() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		for (String base : List.of("/api/profesor/grupos/" + f.grupo, "/api/grupos/" + f.grupo)) {
			String token = base.contains("profesor") ? tProfA : tGestor;
			String domingo = "2026-10-25";
			assertEquals(400, estado(guardar(base, f.turno, domingo, f.a, f.b), token));
			assertEquals("{\"presentes\":\"[redactado]\"}", cuerpoAuditado(base + "/clases/" + f.turno + "/" + domingo));

			String sabado = "2026-10-24";
			assertEquals(400, estado(put(base + "/clases/" + f.turno + "/" + sabado).contentType(MediaType.APPLICATION_JSON)
					.content("{\"presentes\":[" + f.a + "," + f.b), token), "JSON roto");
			assertEquals("[redactado]", cuerpoAuditado(base + "/clases/" + f.turno + "/" + sabado));
		}
	}

	/** Varios PUT simultáneos de la primera lista: todos 200, una clase, una fila por alumno. Nunca 500. */
	@Test
	void carreraSobreLaUnique_sin500() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		String base = "/api/profesor/grupos/" + f.grupo;
		int hilos = 6;
		ExecutorService pool = Executors.newFixedThreadPool(hilos);
		CountDownLatch salida = new CountDownLatch(1);
		try {
			List<Future<Integer>> resultados = new ArrayList<>();
			for (int i = 0; i < hilos; i++) {
				long presente = i % 2 == 0 ? f.a : f.b;
				Callable<Integer> tarea = () -> {
					salida.await();
					return estado(guardar(base, f.turno, LUNES, presente), tProfA);
				};
				resultados.add(pool.submit(tarea));
			}
			salida.countDown();
			for (Future<Integer> resultado : resultados) {
				assertEquals(200, resultado.get());
			}
		} finally {
			pool.shutdownNow();
		}
		assertEquals(1, clasesDe(f.grupo));
		assertEquals(2, filas(f.grupo));
		assertEquals(1, filasPresentes(f.grupo), "gana una escritura entera, sin mezclas");
	}

	// ------------------------------------------------------------------ lista

	/** Mismo fixture para la lista y el PDF por turnos: salen los mismos alumnos y en el mismo orden. */
	@Test
	void laListaCoincideConElPdf() throws Exception {
		long grupo = grupoNuevo(e.sA, profA);
		long turno = turno(grupo, "Lunes", "18:00", "19:00");
		String marca = "L" + System.nanoTime();
		long zeta = alumnoEnTurno("ZZZ" + marca, grupo, turno);
		long alfa = alumnoEnTurno("AAA" + marca, grupo, turno);
		long media = alumnoEnTurno("MMM" + marca, grupo, turno);

		long baja = alumnoEnTurno("BAJA" + marca, grupo, turno);
		jdbc.update("UPDATE alumno SET activo = FALSE WHERE id = ?", baja);
		long deporteInactivo = alumnoEnTurno("DEPINACTIVO" + marca, grupo, turno);
		jdbc.update("UPDATE alumno_deporte SET activo = FALSE WHERE alumno_id = ?", deporteInactivo);
		long sinDeporte = e.alumno("SINDEPORTE" + marca + e.marca, e.sA, true);
		jdbc.update("INSERT INTO alumno_grupo (grupo_id, alumno_id) VALUES (?, ?)", grupo, sinDeporte);
		e.enTurno(turno, sinDeporte);
		long soloTurno = e.alumno("SOLOTURNO" + marca + e.marca, e.sA, true);
		e.taekwondo(soloTurno, false);
		e.enTurno(turno, soloTurno);
		long soloGrupo = alumno("SOLOGRUPO" + marca, grupo);

		// alumno() añade la marca de la escuela al nombre.
		String sufijo = marca + e.marca;
		List<String> enApi = new ArrayList<>();
		leer(get("/api/profesor/grupos/" + grupo + "/clases/" + turno + "/" + LUNES), tProfA, 200).get("alumnos")
				.forEach(a -> enApi.add(a.get("nombre").asText()));
		assertEquals(List.of("AAA" + sufijo, "MMM" + sufijo, "ZZZ" + sufijo), enApi, "nombre, apellidos");

		MvcResult pdf = peticion(get("/api/profesor/grupos/" + grupo + "/asistencia?year=2026&month=10"), tProfA);
		assertEquals(200, pdf.getResponse().getStatus());
		String texto = texto(pdf.getResponse().getContentAsByteArray());
		List<String> candidatos = List.of("ZZZ", "AAA", "MMM", "BAJA", "DEPINACTIVO", "SINDEPORTE", "SOLOTURNO", "SOLOGRUPO");
		List<String> enPdf = candidatos.stream().map(c -> c + sufijo).filter(texto::contains)
				.sorted(Comparator.comparingInt(texto::indexOf)).toList();
		assertEquals(enPdf, enApi, "los mismos y en el mismo orden que el PDF");

		leer(guardar("/api/profesor/grupos/" + grupo, turno, LUNES, alfa), tProfA, 200);
		assertEquals(3, filas(grupo));
		assertEquals(0, jdbc.queryForObject(
				"SELECT COUNT(*) FROM asistencia_alumno WHERE alumno_id IN (?, ?, ?, ?, ?)", Long.class, baja,
				deporteInactivo, sinDeporte, soloTurno, soloGrupo));
		assertTrue(zeta != media);
	}

	@Test
	void lista_formaJson_sinSaludNiContacto_yDeportesComoElListado() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		JsonNode lista = leer(get("/api/profesor/grupos/" + f.grupo + "/clases/" + f.turno + "/" + LUNES), tProfA, 200);
		assertEquals(Set.of("clase", "sede", "alumnos", "puedeCambiarRallas"), campos(lista));
		assertEquals(Set.of("id", "nombre"), campos(lista.get("sede")));
		assertEquals(e.sA, lista.get("sede").get("id").asLong(), "la sede del grupo");
		assertEquals(jdbc.queryForObject("SELECT nombre FROM sede WHERE id = ?", String.class, e.sA),
				lista.get("sede").get("nombre").asText());
		assertEquals(CLAVES_CLASE, campos(lista.get("clase")));
		assertNull(jsonNulo(lista.get("clase").get("festivo")), "sin festivo, null");
		assertNull(jsonNulo(lista.get("clase").get("presentes")), "sin lista, presentes null");
		assertNull(jsonNulo(lista.get("clase").get("total")), "sin lista, total null");
		assertEquals(2, lista.get("clase").get("alumnos").asInt());
		assertEquals(2, lista.get("alumnos").size());

		JsonNode alumno = lista.get("alumnos").get(0);
		assertEquals(CLAVES_ALUMNO, campos(alumno));
		assertFalse(alumno.get("presente").asBoolean(), "sin fila, false");
		assertNull(jsonNulo(alumno.get("motivo")), "sin fila, sin motivo");
		JsonNode listado = leer(get("/api/profesor/grupos/" + f.grupo + "/alumnos"), tProfA, 200);
		for (JsonNode delListado : listado) {
			JsonNode enLista = buscar(lista.get("alumnos"), delListado.get("id").asLong());
			for (JsonNode d : delListado.get("deportes")) {
				assertTrue(d.get("cumpleTiempo").isBoolean(), d.toString());
			}
			assertEquals(delListado.get("deportes"), enLista.get("deportes"), "misma forma y datos que el listado");
		}
		assertEquals(1, alumno.get("deportes").size());
		assertTrue(alumno.get("deportes").get(0).get("delGrupo").asBoolean());
	}

	/**
	 * «Tiempo» de la hoja de rayas: {@code cumpleTiempo} en las dos rutas, con la regla del listado de Alumnos (meses del
	 * grado según la edad; el día justo ya cuenta) y medido hoy, también en una clase pasada. Quien ya no está en el
	 * grupo lo lleva igual; sin inscripción activa no hay disciplina que medir. Ninguna fecha de nacimiento sale.
	 */
	@Test
	void lista_cumpleTiempo_profesorYGestion_tambienEnClasePasada() throws Exception {
		LocalDate hoy = LocalDate.now();
		conGradoDeMeses(grado -> {
			Fijo f = grupoConDosAlumnos(e.sA, profA);
			long menor = alumnoEnTurno("LISTAMENOR", f.grupo, f.turno);
			long sinGrado = alumnoEnTurno("LISTASINGRADO", f.grupo, f.turno);
			long fuera = alumnoEnTurno("LISTAFUERA", f.grupo, f.turno);
			long sinActiva = alumnoEnTurno("LISTASINACTIVA", f.grupo, f.turno);
			enGrado(f.a, hoy.minusYears(30), grado, hoy.minusMonths(4));
			enGrado(f.b, hoy.minusYears(30), grado, hoy.minusMonths(4).plusDays(1));
			enGrado(menor, hoy.minusYears(8), grado, hoy.minusMonths(2));
			enGrado(fuera, hoy.minusYears(30), grado, hoy.minusMonths(5));
			enGrado(sinActiva, hoy.minusYears(30), grado, hoy.minusMonths(5));
			guardarOk("/api/profesor/grupos/" + f.grupo, f.turno, LUNES, tProfA, fuera, sinActiva);
			jdbc.update("DELETE FROM alumno_turno WHERE alumno_id = ?", fuera);
			jdbc.update("DELETE FROM alumno_grupo WHERE alumno_id = ?", fuera);
			jdbc.update("UPDATE alumno_deporte SET activo = FALSE WHERE alumno_id = ?", sinActiva);

			ahora("2026-11-02T20:30:00");
			JsonNode delProfesor = leer(get("/api/profesor/grupos/" + f.grupo + "/clases/" + f.turno + "/" + LUNES), tProfA, 200);
			JsonNode deGestion = leer(get("/api/grupos/" + f.grupo + "/clases/" + f.turno + "/" + LUNES), tGestor, 200);
			assertEquals(delProfesor.get("alumnos").size(), deGestion.get("alumnos").size());
			for (JsonNode lista : List.of(delProfesor, deGestion)) {
				JsonNode alumnos = lista.get("alumnos");
				assertTrue(cumpleTiempo(alumnos, f.a), "4 meses justos");
				assertFalse(cumpleTiempo(alumnos, f.b), "le falta un día");
				assertTrue(cumpleTiempo(alumnos, menor), "menor: 2 meses, no los 4 de adultos");
				assertFalse(cumpleTiempo(alumnos, sinGrado), "sin grado no se puede medir");
				assertTrue(cumpleTiempo(alumnos, fuera), "ya no está en el grupo, sigue en la lista guardada");
				assertEquals(0, buscar(alumnos, sinActiva).get("deportes").size(), "sin inscripción activa");
				assertFalse(lista.toString().contains("acimiento"), "la fecha de nacimiento no sale");
				assertFalse(lista.toString().contains(hoy.minusYears(8).toString()), "la fecha de nacimiento no sale");
			}
		});
	}

	/** Sin N+1: con 2 alumnos o con 22 (mismos grados y edades), las mismas sentencias en las dos rutas. */
	@Test
	void lista_cumpleTiempo_noAnadeConsultasPorAlumno() throws Exception {
		LocalDate hoy = LocalDate.now();
		conGradoDeMeses(grado -> {
			Fijo f = grupoConDosAlumnos(e.sA, profA);
			enGrado(f.a, hoy.minusYears(30), grado, hoy.minusMonths(5));
			enGrado(f.b, hoy.minusYears(8), grado, hoy.minusDays(1));
			String profesor = "/api/profesor/grupos/" + f.grupo + "/clases/" + f.turno + "/" + LUNES;
			String gestion = "/api/grupos/" + f.grupo + "/clases/" + f.turno + "/" + LUNES;
			long profesorConDos = sentencias(profesor, tProfA);
			long gestionConDos = sentencias(gestion, tGestor);
			for (int i = 2; i < 22; i++) {
				enGrado(alumnoEnTurno("LISTAN" + i, f.grupo, f.turno), hoy.minusYears(i % 2 == 0 ? 30 : 8), grado, hoy.minusDays(i));
			}
			assertEquals(22, leer(get(profesor), tProfA, 200).get("alumnos").size());
			long profesorConVeintidos = sentencias(profesor, tProfA);
			long gestionConVeintidos = sentencias(gestion, tGestor);
			assertEquals(profesorConDos, profesorConVeintidos, "veinte alumnos más no añaden consultas (profesor)");
			assertEquals(gestionConDos, gestionConVeintidos, "veinte alumnos más no añaden consultas (gestión)");
		});
	}

	@Test
	void elAlumnoQueCausaBaja_sigueEnLaListaGuardada_ySaleDeLaNueva() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		String base = "/api/profesor/grupos/" + f.grupo;
		ahora("2026-10-26T20:30:00");
		leer(guardar(base, f.turno, LUNES, f.a), tProfA, 200);

		assertEquals(200, estado(put("/api/alumnos/" + f.a + "/baja"), tGestor));

		JsonNode guardada = leer(get(base + "/clases/" + f.turno + "/" + LUNES), tProfA, 200);
		assertEquals(2, guardada.get("alumnos").size(), "lista actual ∪ filas guardadas");
		assertTrue(presenteEnLista(guardada, f.a));
		assertEquals(1, guardada.get("clase").get("alumnos").asInt(), "la lista actual ya no lo tiene");
		assertEquals(2, guardada.get("clase").get("total").asInt());
		// Corregir la lista guardada no le quita la fila.
		assertEquals(200, estado(guardar(base, f.turno, LUNES, f.a, f.b), tProfA));
		assertEquals(2, filasPresentes(f.grupo));

		ahora("2026-11-02T20:30:00");
		JsonNode nueva = leer(get(base + "/clases/" + f.turno + "/2026-11-02"), tProfA, 200);
		assertEquals(1, nueva.get("alumnos").size());
		assertEquals(f.b, nueva.get("alumnos").get(0).get("id").asLong());
		assertEquals(400, estado(guardar(base, f.turno, "2026-11-02", f.a), tProfA), "en una clase nueva no está");
	}

	/** Cambia de turno dentro del grupo: su fila del turno antiguo sigue contando y el turno antiguo ya no le sale. */
	@Test
	void quitarAlAlumnoDeUnTurno_sigueEnLaListaGuardada() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		String base = "/api/profesor/grupos/" + f.grupo;
		long martes = turno(f.grupo, "Martes", "18:00", "19:00");
		e.enTurno(martes, f.a);
		leer(guardar(base, f.turno, LUNES, f.a), tProfA, 200);
		assertEquals(200, estado(delete("/api/alumnos/" + f.a + "/turnos/" + f.turno), tGestor));

		JsonNode lista = leer(get(base + "/clases/" + f.turno + "/" + LUNES), tProfA, 200);
		assertEquals(2, lista.get("alumnos").size());
		assertEquals(1, lista.get("clase").get("alumnos").asInt());
		JsonNode detalle = leer(get(base + "/alumnos/" + f.a + "/asistencia?year=2026&month=10"), tProfA, 200);
		assertEquals(1, detalle.get("presentes").asInt());
		assertEquals(1, detalle.get("clases").asInt());
		assertEquals(List.of("2026-10-06 18:00 SIN_LISTA", "2026-10-13 18:00 SIN_LISTA", "2026-10-20 18:00 SIN_LISTA",
				LUNES + " 18:00 PRESENTE"), dias(detalle));
	}

	/**
	 * Fuera del grupo (quitarlo de su único turno también lo saca del grupo): su fila sigue en la lista guardada, en el
	 * resumen (con nombre y apellidos) y en el detalle, que solo trae sus filas.
	 */
	@Test
	void quitarAlAlumnoDelGrupo_sigueEnLaListaElResumenYElDetalle() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		String base = "/api/profesor/grupos/" + f.grupo;
		leer(guardar(base, f.turno, LUNES, f.a), tProfA, 200);
		assertEquals(200, estado(delete("/api/alumnos/" + f.a + "/turnos/" + f.turno), tGestor));

		JsonNode lista = leer(get(base + "/clases/" + f.turno + "/" + LUNES), tProfA, 200);
		assertEquals(Set.of(f.a, f.b), ids(lista));
		assertEquals(1, lista.get("clase").get("alumnos").asInt());
		JsonNode resumen = leer(get(base + "/asistencia/resumen?year=2026&month=10"), tProfA, 200);
		assertEquals(1, delAlumno(resumen, f.a).get("clases").asInt());
		assertEquals("LISTAA" + e.marca, delAlumno(resumen, f.a).get("nombre").asText());
		assertEquals("PRUEBA", delAlumno(resumen, f.a).get("apellidos").asText());
		assertFalse(delAlumno(resumen, f.a).get("delGrupo").asBoolean(), "ya no es del grupo");
		assertEquals(resumen, leer(get("/api/grupos/" + f.grupo + "/asistencia/resumen?year=2026&month=10"), tGestor, 200));
		JsonNode detalle = leer(get(base + "/alumnos/" + f.a + "/asistencia?year=2026&month=10"), tProfA, 200);
		assertEquals(List.of(LUNES + " 18:00 PRESENTE"), dias(detalle), "sin los lunes sin lista de un turno que ya no es suyo");
		assertEquals(1, detalle.get("presentes").asInt());
		assertEquals(1, detalle.get("clases").asInt());
	}

	/** Quien sigue en {@code alumno_grupo} con listas, aunque esté de baja o sin inscripción activa, sigue siendo del grupo. */
	@Test
	void resumen_delGrupoVerdaderoParaBajasYSinInscripcionActivaQueSiguenEnElGrupo() throws Exception {
		long grupo = grupoNuevo(e.sA, profA);
		long turno = turno(grupo, "Lunes", "18:00", "19:00");
		long baja = alumnoEnTurno("BAJA", grupo, turno);
		long sinInscripcion = alumnoEnTurno("SININSC", grupo, turno);
		long activo = alumnoEnTurno("ACTIVO", grupo, turno);
		String base = "/api/profesor/grupos/" + grupo;
		guardarOk(base, turno, LUNES, tProfA, baja, sinInscripcion, activo);
		jdbc.update("UPDATE alumno SET activo = FALSE WHERE id = ?", baja);
		jdbc.update("UPDATE alumno_deporte SET activo = FALSE WHERE alumno_id = ?", sinInscripcion);

		for (String ruta : List.of(base, "/api/grupos/" + grupo)) {
			JsonNode resumen = leer(get(ruta + "/asistencia/resumen?year=2026&month=10"), ruta.contains("profesor") ? tProfA : tGestor, 200);
			assertEquals(3, resumen.size(), ruta);
			for (long id : new long[] { baja, sinInscripcion, activo }) {
				assertTrue(delAlumno(resumen, id).get("delGrupo").asBoolean(), ruta + " " + id);
			}
		}
	}

	/**
	 * Cambio de grupo a mitad de mes: el detalle del grupo antiguo trae solo sus filas de ese grupo (ni los días sin lista
	 * ni los festivos de sus turnos de antes, ni las filas del grupo nuevo), con las cifras del resumen, por los dos
	 * prefijos y en cualquier mes (un mes sin filas sale vacío, no 404).
	 */
	@Test
	void exAlumnoConFilas_200_soloSusFilasDeEseGrupo_porLosDosPrefijos() throws Exception {
		long grupo = grupoNuevo(e.sA, profA);
		long lunes = turno(grupo, "Lunes", "18:00", "19:00");
		long miercoles = turno(grupo, "Miércoles", "18:00", "19:00");
		long sale = alumnoEnTurno("SALE", grupo, lunes);
		e.enTurno(miercoles, sale);
		long queda = alumnoEnTurno("QUEDA", grupo, lunes);
		String base = "/api/profesor/grupos/" + grupo;
		guardarOk(base, lunes, "2026-10-12", tProfA, sale, queda);
		guardarOk(base, miercoles, "2026-10-14", tProfA);

		// Pasa a otro grupo: sale de este y de sus turnos; en el nuevo tiene su propia lista.
		jdbc.update("DELETE FROM alumno_turno WHERE alumno_id = ? AND turno_id IN (?, ?)", sale, lunes, miercoles);
		jdbc.update("DELETE FROM alumno_grupo WHERE alumno_id = ? AND grupo_id = ?", sale, grupo);
		long nuevo = grupoNuevo(e.sA, profA);
		long turnoNuevo = turno(nuevo, "Lunes", "20:00", "21:00");
		jdbc.update("INSERT INTO alumno_grupo (grupo_id, alumno_id) VALUES (?, ?)", nuevo, sale);
		e.enTurno(turnoNuevo, sale);
		guardarOk("/api/profesor/grupos/" + nuevo, turnoNuevo, LUNES, tProfA, sale);
		guardarOk(base, lunes, "2026-10-19", tProfA, queda);
		guardarOk(base, lunes, LUNES, tProfA, queda);

		List<String> esperado = List.of("2026-10-12 18:00 PRESENTE", "2026-10-14 18:00 FALTA");
		JsonNode resumen = leer(get(base + "/asistencia/resumen?year=2026&month=10"), tProfA, 200);
		JsonNode suyo = delAlumno(resumen, sale);
		assertEquals(Set.of("alumnoId", "nombre", "apellidos", "presentes", "clases", "delGrupo"), campos(suyo));
		assertFalse(suyo.get("delGrupo").asBoolean(), "ya no está en el grupo");
		assertTrue(delAlumno(resumen, queda).get("delGrupo").asBoolean(), "sigue en el grupo");
		assertEquals("SALE" + e.marca, suyo.get("nombre").asText());
		assertEquals(1, suyo.get("presentes").asInt());
		assertEquals(2, suyo.get("clases").asInt());

		for (String prefijo : List.of(base, "/api/grupos/" + grupo)) {
			String token = prefijo.contains("profesor") ? tProfA : tGestor;
			JsonNode detalle = leer(get(prefijo + "/alumnos/" + sale + "/asistencia?year=2026&month=10"), token, 200);
			assertEquals(Set.of("presentes", "clases", "dias"), campos(detalle));
			assertEquals(esperado, dias(detalle), prefijo);
			assertEquals(suyo.get("presentes").asInt(), detalle.get("presentes").asInt(), "las cifras del resumen");
			assertEquals(suyo.get("clases").asInt(), detalle.get("clases").asInt(), "las cifras del resumen");
			assertEquals("FALTA", diaDe(detalle, "2026-10-14").get("estado").asText());

			JsonNode otroMes = leer(get(prefijo + "/alumnos/" + sale + "/asistencia?year=2026&month=9"), token, 200);
			assertEquals(0, otroMes.get("clases").asInt());
			assertEquals(List.of(), dias(otroMes));
		}

		// Aunque siguiera colgado de un turno del grupo (dato a medias), no le salen días sin lista de ese turno.
		e.enTurno(lunes, sale);
		JsonNode colgado = leer(get(base + "/alumnos/" + sale + "/asistencia?year=2026&month=10"), tProfA, 200);
		assertEquals(esperado, dias(colgado));
	}

	/** Sin filas en clases de ESE grupo, quien no es del grupo sigue dando 404, aunque las tenga en otro grupo. */
	@Test
	void exAlumnoSinFilasEnEseGrupo_404_yAlumnoDeOtroGrupoConFilasAlli_404() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		Fijo otro = grupoConDosAlumnos(e.sA, profA);
		guardarOk("/api/profesor/grupos/" + otro.grupo, otro.turno, LUNES, tProfA, otro.a);
		// f.a sale del grupo antes de que se pase lista con él: la lista del 26 no lo lleva.
		assertEquals(200, estado(delete("/api/alumnos/" + f.a + "/turnos/" + f.turno), tGestor));
		guardarOk("/api/profesor/grupos/" + f.grupo, f.turno, LUNES, tProfA, f.b);
		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM asistencia_alumno WHERE alumno_id = ?", Long.class, f.a));

		for (String base : List.of("/api/profesor/grupos/" + f.grupo, "/api/grupos/" + f.grupo)) {
			String token = base.contains("profesor") ? tProfA : tGestor;
			MvcResult sinFilas = peticion(get(base + "/alumnos/" + f.a + "/asistencia?year=2026&month=10"), token);
			assertEquals(404, sinFilas.getResponse().getStatus(), base);
			assertEquals("El alumno no está en este grupo.", mensaje(sinFilas));
			assertEquals(404, estado(get(base + "/alumnos/" + otro.a + "/asistencia?year=2026&month=10"), token),
					"sus filas son de otro grupo");
		}
	}

	/** El detalle de un ex-alumno no abre el grupo a quien no lo ve: profesor ajeno, responsable de otra sede, otra escuela. */
	@Test
	void exAlumnoConFilas_accesoComoHoy() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sB, profB);
		guardarOk("/api/profesor/grupos/" + f.grupo, f.turno, LUNES, tProfB, f.a);
		assertEquals(200, estado(delete("/api/alumnos/" + f.a + "/turnos/" + f.turno), tGestor));
		String ruta = "/alumnos/" + f.a + "/asistencia?year=2026&month=10";

		assertEquals(200, estado(get("/api/profesor/grupos/" + f.grupo + ruta), tProfB), "su profesor, sí");
		assertEquals(403, estado(get("/api/profesor/grupos/" + f.grupo + ruta), tProfA), "profesor de otro grupo");
		assertEquals(403, estado(get("/api/profesor/grupos/" + f.grupo + ruta), tPropietarioProfesor),
				"por la ruta del profesor solo sus grupos");
		assertEquals(403, estado(get("/api/grupos/" + f.grupo + ruta), tResp), "responsable de otra sede");
		assertEquals(403, estado(get("/api/grupos/" + f.grupo + ruta), tProfB), "sesión solo-profesor por gestión");
		assertEquals(404, estado(get("/api/grupos/" + f.grupo + ruta), tGestorOtra), "otra escuela");
		assertEquals(403, estado(get("/api/profesor/grupos/" + f.grupo + ruta), tProfOtra), "profesor de otra escuela");
		assertEquals(200, estado(get("/api/grupos/" + f.grupo + ruta), tGestor), "gestión de la escuela, sí");
	}

	/** Un ex-alumno anonimizado no sale, aunque una carrera le haya dejado una fila en el grupo. */
	@Test
	void exAlumnoAnonimizado_404_aunqueQuedeUnaFila() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		guardarOk("/api/profesor/grupos/" + f.grupo, f.turno, LUNES, tProfA, f.a, f.b);
		assertEquals(200, estado(post("/api/alumnos/" + f.a + "/anonimizar"), tPropietario));
		insertarFilaPresente(f.grupo, f.a);
		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM alumno_grupo WHERE alumno_id = ?", Long.class, f.a));

		for (String base : List.of("/api/profesor/grupos/" + f.grupo, "/api/grupos/" + f.grupo)) {
			String token = base.contains("profesor") ? tProfA : tGestor;
			assertEquals(404, estado(get(base + "/alumnos/" + f.a + "/asistencia?year=2026&month=10"), token), base);
		}
	}

	/** Una lista guardada con otro grupo (turno movido) no se mezcla: 409, no 500. */
	@Test
	void turnoMovidoAOtroGrupo_laListaAntiguaNoSeMezcla_409() throws Exception {
		Fijo origen = grupoConDosAlumnos(e.sA, profA);
		Fijo destino = grupoConDosAlumnos(e.sA, profA);
		leer(guardar("/api/profesor/grupos/" + origen.grupo, origen.turno, LUNES, origen.a), tProfA, 200);
		jdbc.update("UPDATE turno SET grupo_id = ? WHERE id = ?", destino.grupo, origen.turno);
		e.enTurno(origen.turno, destino.a);

		assertEquals(409, estado(guardar("/api/profesor/grupos/" + destino.grupo, origen.turno, LUNES, destino.a), tProfA));
		assertEquals(1, clasesDe(origen.grupo));
		assertEquals(0, clasesDe(destino.grupo));
		assertEquals(200, estado(get("/api/profesor/grupos/" + destino.grupo + "/clases/" + origen.turno + "/" + LUNES),
				tProfA));
	}

	// ------------------------------------------------------------------ una lista por turno, no por grupo

	/**
	 * Grupo con turnos de lunes y miércoles; un alumno solo en el del lunes. Solo le cuentan sus lunes: el miércoles no le
	 * suma falta ni le sale en el detalle, y {@code Clase.alumnos} y {@code Clase.total} son los de cada lista.
	 */
	@Test
	void alumnoDeUnSoloTurno_soloCuentanSusLunes() throws Exception {
		ahora("2026-10-29T20:30:00"); // Jueves: el lunes 26 y el miércoles 28 ya han pasado.
		long grupo = grupoNuevo(e.sA, profA);
		long lunes = turno(grupo, "Lunes", "18:00", "19:00");
		long miercoles = turno(grupo, "Miércoles", "18:00", "19:00");
		long soloLunes = alumnoEnTurno("SOLOLUNES", grupo, lunes);
		long enLosDos = alumnoEnTurno("ENLOSDOS", grupo, lunes);
		e.enTurno(miercoles, enLosDos);
		alumno("SINTURNO", grupo); // Del grupo, en ningún turno: el grupo tiene 3 alumnos.
		String base = "/api/profesor/grupos/" + grupo;

		// 1. Sale en la lista del lunes y no en la del miércoles.
		assertEquals(Set.of(soloLunes, enLosDos), ids(leer(get(base + "/clases/" + lunes + "/" + LUNES), tProfA, 200)));
		assertEquals(Set.of(enLosDos), ids(leer(get(base + "/clases/" + miercoles + "/2026-10-28"), tProfA, 200)));
		assertEquals(400, estado(guardar(base, miercoles, "2026-10-28", soloLunes), tProfA), "no está en esa lista");

		leer(guardar(base, lunes, "2026-10-19", new long[0]), tProfA, 200);
		leer(guardar(base, lunes, LUNES, soloLunes), tProfA, 200);
		JsonNode deMiercoles = leer(guardar(base, miercoles, "2026-10-28", enLosDos), tProfA, 200);

		// 4. Clase.alumnos y Clase.total son los de esa lista, no los del grupo.
		assertEquals(1, deMiercoles.get("alumnos").asInt());
		assertEquals(1, deMiercoles.get("total").asInt());
		JsonNode clases = leer(get(base + "/clases"), tProfA, 200);
		JsonNode claseLunes = claseDe(clases.get("recientes"), lunes, LUNES);
		assertEquals(2, claseLunes.get("alumnos").asInt());
		assertEquals(2, claseLunes.get("total").asInt());
		assertEquals(1, claseLunes.get("presentes").asInt());
		JsonNode claseMiercoles = claseDe(clases.get("recientes"), miercoles, "2026-10-28");
		assertEquals(1, claseMiercoles.get("alumnos").asInt());
		assertEquals(1, claseMiercoles.get("total").asInt());
		assertEquals(1, claseMiercoles.get("presentes").asInt());
		JsonNode miercolesSinLista = claseDe(clases.get("recientes"), miercoles, "2026-10-21");
		assertEquals(1, miercolesSinLista.get("alumnos").asInt());
		assertNull(jsonNulo(miercolesSinLista.get("total")));

		// 2. Resumen: clases solo cuenta sus lunes; el miércoles pasado no le suma falta.
		JsonNode resumen = leer(get(base + "/asistencia/resumen?year=2026&month=10"), tProfA, 200);
		assertEquals(2, resumen.size());
		JsonNode suyo = delAlumno(resumen, soloLunes);
		assertEquals(2, suyo.get("clases").asInt(), "lunes 19 y 26");
		assertEquals(1, suyo.get("presentes").asInt());
		JsonNode delOtro = delAlumno(resumen, enLosDos);
		assertEquals(3, delOtro.get("clases").asInt(), "sus dos lunes y su miércoles");
		assertEquals(1, delOtro.get("presentes").asInt());

		// 3. Detalle: dias solo trae sus lunes.
		JsonNode detalle = leer(get(base + "/alumnos/" + soloLunes + "/asistencia?year=2026&month=10"), tProfA, 200);
		assertEquals(List.of("2026-10-05 18:00 SIN_LISTA", "2026-10-12 18:00 SIN_LISTA", "2026-10-19 18:00 FALTA",
				"2026-10-26 18:00 PRESENTE"), dias(detalle));
		assertEquals(1, detalle.get("presentes").asInt());
		assertEquals(2, detalle.get("clases").asInt());
		JsonNode detalleDelOtro = leer(get(base + "/alumnos/" + enLosDos + "/asistencia?year=2026&month=10"), tProfA, 200);
		assertEquals(8, detalleDelOtro.get("dias").size(), "sus 4 lunes y sus 4 miércoles hasta hoy");
		assertEquals(3, detalleDelOtro.get("clases").asInt());
	}

	// ------------------------------------------------------------------ resumen y detalle

	@Test
	void resumenYDetalle_lasClasesSinListaNoCuentan() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		String base = "/api/profesor/grupos/" + f.grupo;
		leer(guardar(base, f.turno, "2026-10-19", f.a), tProfA, 200);
		leer(guardar(base, f.turno, "2026-10-26", f.b), tProfA, 200);
		// Otro mes: no suma.
		leer(guardar("/api/grupos/" + f.grupo, f.turno, "2026-09-28", f.a), tGestor, 200);
		// Otro grupo con el mismo alumno: no suma.
		long otroGrupo = grupoNuevo(e.sA, profA);
		long otroTurno = turno(otroGrupo, "Lunes", "20:00", "21:00");
		jdbc.update("INSERT INTO alumno_grupo (grupo_id, alumno_id) VALUES (?, ?)", otroGrupo, f.a);
		e.enTurno(otroTurno, f.a);
		leer(guardar("/api/profesor/grupos/" + otroGrupo, otroTurno, LUNES, f.a), tProfA, 200);

		JsonNode resumen = leer(get(base + "/asistencia/resumen?year=2026&month=10"), tProfA, 200);
		assertEquals(2, resumen.size());
		assertEquals(Set.of("alumnoId", "nombre", "apellidos", "presentes", "clases", "delGrupo"), campos(resumen.get(0)));
		assertEquals("PRUEBA", delAlumno(resumen, f.a).get("apellidos").asText());
		assertEquals(1, delAlumno(resumen, f.a).get("presentes").asInt());
		assertEquals(2, delAlumno(resumen, f.a).get("clases").asInt(), "dos con lista; 5 y 12 de octubre, sin lista");

		JsonNode detalle = leer(get(base + "/alumnos/" + f.a + "/asistencia?year=2026&month=10"), tProfA, 200);
		assertEquals(Set.of("presentes", "clases", "dias"), campos(detalle));
		assertEquals(1, detalle.get("presentes").asInt());
		assertEquals(2, detalle.get("clases").asInt(), "las mismas cifras que el resumen");
		assertEquals(List.of("2026-10-05 18:00 SIN_LISTA", "2026-10-12 18:00 SIN_LISTA", "2026-10-19 18:00 PRESENTE",
				"2026-10-26 18:00 FALTA"), dias(detalle));

		// Hasta hoy: el lunes 2 de noviembre aún no sale. Mes sin clases ni filas: vacío.
		assertEquals(List.of(), dias(leer(get(base + "/alumnos/" + f.a + "/asistencia?year=2026&month=11"), tProfA, 200)));
		assertEquals(0, leer(get(base + "/asistencia/resumen?year=2026&month=11"), tProfA, 200).size());

		// Mismas respuestas por gestión.
		assertEquals(resumen, leer(get("/api/grupos/" + f.grupo + "/asistencia/resumen?year=2026&month=10"), tGestor, 200));
		assertEquals(detalle, leer(get("/api/grupos/" + f.grupo + "/alumnos/" + f.a + "/asistencia?year=2026&month=10"),
				tGestor, 200));
	}

	@Test
	void alumnoDeFueraDelGrupo_404() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		String ruta = "/alumnos/" + e.aB + "/asistencia?year=2026&month=10";
		assertEquals(404, estado(get("/api/profesor/grupos/" + f.grupo + ruta), tProfA));
		assertEquals(404, estado(get("/api/grupos/" + f.grupo + ruta), tGestor));
		assertEquals(404, estado(get("/api/grupos/" + f.grupo + "/alumnos/" + otra.aA + "/asistencia?year=2026&month=10"),
				tGestor), "de otra escuela");
	}

	@Test
	void anioOMesNoValidos_400() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		for (String base : List.of("/api/profesor/grupos/" + f.grupo, "/api/grupos/" + f.grupo)) {
			String token = base.contains("profesor") ? tProfA : tGestor;
			for (String consulta : List.of("?year=2026&month=13", "?year=2026&month=0", "?year=0&month=9",
					"?year=99999&month=9", "?year=2026", "?month=9", "?year=abc&month=9")) {
				assertEquals(400, estado(get(base + "/asistencia/resumen" + consulta), token), consulta);
				assertEquals(400, estado(get(base + "/alumnos/" + f.a + "/asistencia" + consulta), token), consulta);
			}
		}
		assertEquals("El año o el mes no son válidos.",
				mensaje(peticion(get("/api/grupos/" + f.grupo + "/asistencia/resumen?year=2026&month=13"), tGestor)));
	}

	// ------------------------------------------------------------------ GET /clases

	@Test
	void clases_hoyRecientesYProxima() throws Exception {
		ahora("2026-10-26T18:30:00"); // Lunes, durante la clase de las 18:00.
		long grupo = grupoNuevo(e.sA, profA);
		long temprano = turno(grupo, "Lunes", "10:00", "11:00");
		long enCurso = turno(grupo, "lunes", "18:00", "19:00");
		long tarde = turno(grupo, "Lunes", "20:00", "21:00");
		long martes = turno(grupo, "Martes", "17:00", "18:00");
		turno(grupo, "Festivo", "09:00", "10:00"); // Día desconocido: se descarta, como en el PDF.
		long conAlumno = alumnoEnTurno("CLASES", grupo, enCurso);
		String base = "/api/profesor/grupos/" + grupo;
		leer(guardar(base, enCurso, LUNES, conAlumno), tProfA, 200);

		JsonNode r = leer(get(base + "/clases"), tProfA, 200);
		assertEquals(Set.of("hoy", "recientes", "proxima"), campos(r));

		List<Long> deHoy = new ArrayList<>();
		r.get("hoy").forEach(c -> deHoy.add(c.get("turnoId").asLong()));
		assertEquals(List.of(temprano, enCurso, tarde), deHoy, "por hora");
		assertTrue(r.get("hoy").get(0).get("pasada").asBoolean(), "la de las 10 ya terminó");
		assertFalse(r.get("hoy").get(1).get("pasada").asBoolean(), "la de las 18 sigue");
		assertFalse(r.get("hoy").get(2).get("pasada").asBoolean());
		assertEquals(1, r.get("hoy").get(1).get("presentes").asInt());
		assertEquals(1, r.get("hoy").get(1).get("total").asInt());
		assertEquals(1, r.get("hoy").get(1).get("alumnos").asInt());
		assertNull(jsonNulo(r.get("hoy").get(0).get("presentes")));
		assertEquals(0, r.get("hoy").get(0).get("alumnos").asInt(), "turno sin alumnos");

		// Lunes 12, 19 y 26 (3 × 3 turnos) y martes 13 y 20; de más nueva a más antigua y por hora dentro del día.
		List<String> recientes = new ArrayList<>();
		r.get("recientes").forEach(c -> recientes.add(c.get("fecha").asText() + " " + c.get("horaInicio").asText()));
		assertEquals(List.of("2026-10-26 10:00", "2026-10-26 18:00", "2026-10-26 20:00", "2026-10-20 17:00",
				"2026-10-19 10:00", "2026-10-19 18:00", "2026-10-19 20:00", "2026-10-13 17:00", "2026-10-12 10:00",
				"2026-10-12 18:00", "2026-10-12 20:00"), recientes);
		assertEquals(martes, r.get("recientes").get(3).get("turnoId").asLong());
		assertTrue(r.get("recientes").get(3).get("pasada").asBoolean());

		assertEquals("2026-10-26", r.get("proxima").get("fecha").asText());
		assertEquals("20:00", r.get("proxima").get("horaInicio").asText(), "la primera que no ha empezado");
		assertEquals(Set.of("fecha", "horaInicio"), campos(r.get("proxima")));

		// Gestión ve lo mismo.
		assertEquals(r, leer(get("/api/grupos/" + grupo + "/clases"), tGestor, 200));

		// Ya acabadas las de hoy: la próxima es la del martes.
		ahora("2026-10-26T21:30:00");
		JsonNode noche = leer(get(base + "/clases"), tProfA, 200);
		assertEquals("2026-10-27", noche.get("proxima").get("fecha").asText());
		assertEquals("17:00", noche.get("proxima").get("horaInicio").asText());
		assertTrue(noche.get("hoy").get(2).get("pasada").asBoolean());
	}

	/**
	 * La próxima salta los festivos de la sede del grupo: de un día, de varias sedes a la vez, un periodo y encadenados.
	 * Un festivo de otra sede no la mueve. Sin festivos, la fecha no cambia.
	 */
	@Test
	void clases_proximaSaltaLosFestivosDeLaSede() throws Exception {
		ahora("2026-10-26T21:30:00"); // Lunes, ya acabadas las de hoy.
		long sede = nuevaSede();
		long otraSede = nuevaSede();
		long grupo = grupoNuevo(sede, profA);
		turno(grupo, "Martes", "17:00", "18:00");
		turno(grupo, "Jueves", "17:00", "18:00");
		String ruta = "/api/profesor/grupos/" + grupo + "/clases";
		assertEquals("2026-10-27", proximaDe(ruta), "sin festivos");

		crearFestivo("{\"tipo\":\"DIA\",\"fechaDesde\":\"2026-10-27\",\"sedeIds\":[" + otraSede + "]}");
		assertEquals("2026-10-27", proximaDe(ruta), "el festivo de otra sede no cuenta");

		long variasSedes = crearFestivo("{\"tipo\":\"DIA\",\"fechaDesde\":\"2026-10-27\",\"sedeIds\":[" + sede + ","
				+ otraSede + "]}");
		assertEquals("2026-10-29", proximaDe(ruta), "salta el martes festivo y va al jueves");
		assertEquals("2026-10-29", leer(get("/api/grupos/" + grupo + "/clases"), tGestor, 200).get("proxima").get("fecha")
				.asText());

		assertEquals(204, estado(delete("/api/festivos/" + variasSedes), tGestor));
		crearFestivo("{\"tipo\":\"RANGO\",\"fechaDesde\":\"2026-10-27\",\"fechaHasta\":\"2026-11-03\","
				+ "\"sedeIds\":[" + sede + "]}");
		assertEquals("2026-11-05", proximaDe(ruta), "un periodo seguido salta ambos turnos hasta el jueves libre");
	}

	/** Un festivo anual, uno de hoy con la clase sin empezar y un periodo ya en curso también se saltan. */
	@Test
	void clases_proximaSaltaAnualHoyYPeriodoEnCurso() throws Exception {
		long sede = nuevaSede();
		long grupo = grupoNuevo(sede, profA);
		turno(grupo, "Lunes", "17:00", "18:00");
		turno(grupo, "Martes", "17:00", "18:00");
		turno(grupo, "Jueves", "17:00", "18:00");
		String ruta = "/api/profesor/grupos/" + grupo + "/clases";

		// Anual: el martes 27 es 27 de octubre.
		ahora("2026-10-26T21:30:00");
		long anual = crearFestivo("{\"tipo\":\"ANUAL\",\"mes\":10,\"dia\":27,\"sedeIds\":[" + sede + "]}");
		assertEquals("2026-10-29", proximaDe(ruta), "el anual del martes salta al jueves");
		assertEquals(204, estado(delete("/api/festivos/" + anual), tGestor));

		// Hoy festivo y la clase de las 17:00 aún sin empezar: no cuenta hoy.
		ahora("2026-10-26T09:00:00");
		assertEquals("2026-10-26", proximaDe(ruta), "sin festivo, la de hoy");
		long hoy = crearFestivo("{\"tipo\":\"DIA\",\"fechaDesde\":\"2026-10-26\",\"sedeIds\":[" + sede + "]}");
		assertEquals("2026-10-27", proximaDe(ruta), "hoy festivo: la siguiente es el martes");
		assertEquals(204, estado(delete("/api/festivos/" + hoy), tGestor));

		// Periodo empezado antes de hoy que cubre la siguiente sesión.
		ahora("2026-10-26T21:30:00");
		crearFestivo("{\"tipo\":\"RANGO\",\"fechaDesde\":\"2026-10-20\",\"fechaHasta\":\"2026-10-28\",\"sedeIds\":["
				+ sede + "]}");
		assertEquals("2026-10-29", proximaDe(ruta), "el periodo en curso cubre el martes");
	}

	private String proximaDe(String ruta) throws Exception {
		return leer(get(ruta), tProfA, 200).get("proxima").get("fecha").asText();
	}

	@Test
	void clases_grupoSinTurnos_proximaNull_yListasVacias() throws Exception {
		long grupo = grupoNuevo(e.sA, profA);
		JsonNode r = leer(get("/api/profesor/grupos/" + grupo + "/clases"), tProfA, 200);
		assertEquals(0, r.get("hoy").size());
		assertEquals(0, r.get("recientes").size());
		assertNull(jsonNulo(r.get("proxima")));
	}

	/** La hora de una lista guardada es la de entonces, y sigue en recientes aunque el turno cambie de día. */
	@Test
	void clases_cambiarElTurnoNoCambiaLaListaGuardada() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		String base = "/api/profesor/grupos/" + f.grupo;
		leer(guardar(base, f.turno, "2026-10-19", f.a), tProfA, 200);
		jdbc.update("UPDATE turno SET dia_semana = 'Martes', hora_inicio = '09:00', hora_fin = '10:00' WHERE id = ?",
				f.turno);

		JsonNode guardada = claseDe(leer(get(base + "/clases"), tProfA, 200).get("recientes"), f.turno, "2026-10-19");
		assertEquals("18:00", guardada.get("horaInicio").asText());
		assertEquals("19:00", guardada.get("horaFin").asText());
		assertEquals(1, guardada.get("presentes").asInt());
		assertEquals("18:00",
				leer(get(base + "/clases/" + f.turno + "/2026-10-19"), tProfA, 200).get("clase").get("horaInicio").asText());
	}

	// ------------------------------------------------------------------ borrados y anonimización

	@Test
	void borrarTurno_conservaElHistorico() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		String base = "/api/profesor/grupos/" + f.grupo;
		leer(guardar(base, f.turno, LUNES, f.a), tProfA, 200);
		jdbc.update("DELETE FROM alumno_turno WHERE turno_id = ?", f.turno);

		assertEquals(204, estado(delete("/api/turnos/" + f.turno), tGestor));

		assertEquals(1, clasesDe(f.grupo));
		assertEquals(0, jdbc.queryForObject(
				"SELECT COUNT(*) FROM clase_asistencia WHERE grupo_id = ? AND turno_id IS NOT NULL", Long.class, f.grupo));
		assertEquals(2, filas(f.grupo));
		JsonNode resumen = leer(get(base + "/asistencia/resumen?year=2026&month=10"), tProfA, 200);
		assertEquals(1, delAlumno(resumen, f.a).get("presentes").asInt());
		assertEquals(1, delAlumno(resumen, f.b).get("clases").asInt());
		assertEquals(List.of(LUNES + " 18:00 PRESENTE"),
				dias(leer(get(base + "/alumnos/" + f.a + "/asistencia?year=2026&month=10"), tProfA, 200)));
		assertEquals(0, leer(get(base + "/clases"), tProfA, 200).get("recientes").size(), "sin turno no se abre");
		assertEquals(404, estado(guardar(base, f.turno, LUNES, f.a), tProfA));

		// Al rehacerlo a la misma hora, el día con fila no sale además como sin lista.
		long rehecho = turno(f.grupo, "Lunes", "18:00", "19:00");
		e.enTurno(rehecho, f.a);
		assertEquals(List.of("2026-10-05 18:00 SIN_LISTA", "2026-10-12 18:00 SIN_LISTA", "2026-10-19 18:00 SIN_LISTA",
				LUNES + " 18:00 PRESENTE"),
				dias(leer(get(base + "/alumnos/" + f.a + "/asistencia?year=2026&month=10"), tProfA, 200)));
		// Y se puede pasar lista otra vez sobre el turno nuevo: varias filas sin turno no chocan.
		assertEquals(200, estado(guardar(base, rehecho, LUNES, f.a), tProfA));
	}

	@Test
	void borrarGrupo_seLlevaSusListas_ySigueFuncionando() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		leer(guardar("/api/profesor/grupos/" + f.grupo, f.turno, LUNES, f.a), tProfA, 200);
		jdbc.update("DELETE FROM alumno_turno WHERE turno_id = ?", f.turno);
		jdbc.update("DELETE FROM alumno_grupo WHERE grupo_id = ?", f.grupo);
		jdbc.update("DELETE FROM asignacion_profesor WHERE grupo_id = ?", f.grupo);

		String listas = "/api/grupos/" + f.grupo + "/listas-asistencia";
		assertEquals("{\"total\":1}", leer(get(listas), tGestor, 200).toString());
		assertEquals("{\"total\":0}", leer(get(listas), tGestorOtra, 200).toString(), "otra escuela no ve las de esta");
		assertEquals(403, estado(get(listas), tProfA));
		assertEquals(409, estado(delete("/api/grupos/" + f.grupo), tGestor));
		assertEquals(1, clasesDe(f.grupo));
		assertEquals(2, filas(f.grupo));

		assertEquals(204, estado(delete("/api/grupos/" + f.grupo + "?listas=1"), tGestor));

		assertEquals(0, clasesDe(f.grupo));
		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM asistencia_alumno WHERE alumno_id IN (?, ?)", Long.class,
				f.a, f.b));
		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM grupo WHERE id = ?", Long.class, f.grupo));
	}

	@Test
	void borrarAlumno_seLlevaSusFilas_yLaListaSigue() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		String base = "/api/profesor/grupos/" + f.grupo;
		leer(guardar(base, f.turno, LUNES, f.a), tProfA, 200);

		assertEquals(200, estado(delete("/api/alumnos/" + f.a), tPropietario));

		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM alumno WHERE id = ?", Long.class, f.a));
		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM asistencia_alumno WHERE alumno_id = ?", Long.class, f.a));
		assertEquals(1, clasesDe(f.grupo));
		JsonNode lista = leer(get(base + "/clases/" + f.turno + "/" + LUNES), tProfA, 200);
		assertEquals(Set.of(f.b), ids(lista));
		assertEquals(1, lista.get("clase").get("total").asInt());
	}

	@Test
	void anonimizar_quitaSuAsistencia_yNoSaleEnNingunaLista() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		String base = "/api/profesor/grupos/" + f.grupo;
		leer(guardar(base, f.turno, LUNES, f.a, f.b), tProfA, 200);

		assertEquals(200, estado(post("/api/alumnos/" + f.a + "/anonimizar"), tPropietario));

		assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM alumno WHERE id = ? AND anonimizado_en IS NOT NULL",
				Long.class, f.a), "sigue la ficha, anonimizada");
		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM asistencia_alumno WHERE alumno_id = ?", Long.class, f.a));
		JsonNode guardada = leer(get(base + "/clases/" + f.turno + "/" + LUNES), tProfA, 200);
		assertEquals(Set.of(f.b), ids(guardada));
		assertEquals(1, guardada.get("clase").get("total").asInt());
		assertEquals(1, guardada.get("clase").get("alumnos").asInt());
		assertFalse(leer(get(base + "/asistencia/resumen?year=2026&month=10"), tProfA, 200).toString()
				.contains("\"alumnoId\":" + f.a + ","));
		assertEquals(Set.of(f.b), ids(leer(get(base + "/clases/" + f.turno + "/2026-10-19"), tProfA, 200)));
		assertEquals(400, estado(guardar(base, f.turno, LUNES, f.a, f.b), tProfA), "ya no está en la lista");
		assertEquals(404, estado(get(base + "/alumnos/" + f.a + "/asistencia?year=2026&month=10"), tProfA),
				"ya no es del grupo");
		assertEquals(200, estado(post("/api/alumnos/" + f.a + "/anonimizar"), tPropietario), "repetirlo no hace nada");
	}

	/** Una lista cuyo único alumno se anonimiza sigue existiendo, vacía: sus cifras son 0, no «sin lista». */
	@Test
	void anonimizarAlUnicoAlumno_laClaseQuedaVacia_yUnPutDa400() throws Exception {
		long grupo = grupoNuevo(e.sA, profA);
		long turno = turno(grupo, "Lunes", "18:00", "19:00");
		long unico = alumnoEnTurno("UNICO", grupo, turno);
		String base = "/api/profesor/grupos/" + grupo;
		leer(guardar(base, turno, LUNES, unico), tProfA, 200);

		assertEquals(200, estado(post("/api/alumnos/" + unico + "/anonimizar"), tPropietario));

		JsonNode lista = leer(get(base + "/clases/" + turno + "/" + LUNES), tProfA, 200);
		assertEquals(0, lista.get("alumnos").size());
		assertEquals(0, lista.get("clase").get("total").asInt());
		assertEquals(0, lista.get("clase").get("presentes").asInt());
		assertEquals(400, estado(guardar(base, turno, LUNES), tProfA));
	}

	/** Un PUT en curso al anonimizar puede recrear su fila: cuentas, resumen y lista la ignoran por igual, en los dos prefijos. */
	@Test
	void filaDeUnAnonimizado_noSaleEnElResumenNiCuentaEnLaClase() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		guardarOk("/api/profesor/grupos/" + f.grupo, f.turno, LUNES, tProfA, f.a, f.b);
		assertEquals(200, estado(post("/api/alumnos/" + f.a + "/anonimizar"), tPropietario));
		insertarFilaPresente(f.grupo, f.a);

		for (String base : List.of("/api/profesor/grupos/" + f.grupo, "/api/grupos/" + f.grupo)) {
			String token = base.contains("profesor") ? tProfA : tGestor;
			JsonNode resumen = leer(get(base + "/asistencia/resumen?year=2026&month=10"), token, 200);
			assertEquals(1, resumen.size(), resumen.toString());
			assertEquals(1, delAlumno(resumen, f.b).get("clases").asInt());

			JsonNode clase = claseDe(leer(get(base + "/clases"), token, 200).get("hoy"), f.turno, LUNES);
			assertEquals(1, clase.get("presentes").asInt());
			assertEquals(1, clase.get("total").asInt());

			JsonNode lista = leer(get(base + "/clases/" + f.turno + "/" + LUNES), token, 200);
			assertEquals(Set.of(f.b), ids(lista));
			assertEquals(1, lista.get("clase").get("presentes").asInt());
			assertEquals(1, lista.get("clase").get("total").asInt());
		}
	}

	/** Con solo la fila del anonimizado, la lista sigue guardada: 0 de 0, no «sin lista». */
	@Test
	void filaDelUnicoAlumnoAnonimizado_laClaseCuentaCero() throws Exception {
		long grupo = grupoNuevo(e.sA, profA);
		long turno = turno(grupo, "Lunes", "18:00", "19:00");
		long unico = alumnoEnTurno("UNICOFILA", grupo, turno);
		String base = "/api/profesor/grupos/" + grupo;
		guardarOk(base, turno, LUNES, tProfA, unico);
		assertEquals(200, estado(post("/api/alumnos/" + unico + "/anonimizar"), tPropietario));
		insertarFilaPresente(grupo, unico);

		JsonNode clase = claseDe(leer(get(base + "/clases"), tProfA, 200).get("hoy"), turno, LUNES);
		assertFalse(clase.get("total").isNull());
		assertEquals(0, clase.get("presentes").asInt());
		assertEquals(0, clase.get("total").asInt());
		assertEquals(0, leer(get(base + "/asistencia/resumen?year=2026&month=10"), tProfA, 200).size());
	}

	// ------------------------------------------------------------------ motivos y festivos (decisiones 455-463)

	@Test
	void motivos_seGuardanSeLeenYSeCorrigen_porLosDosPrefijos() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		String base = "/api/profesor/grupos/" + f.grupo;
		String gestion = "/api/grupos/" + f.grupo;
		JsonNode clase = leer(conMotivos(base, f.turno, LUNES, "{\"" + f.b + "\":\"MEDICA\"}", f.a), tProfA, 200);
		assertEquals(CLAVES_CLASE, campos(clase));
		assertNull(jsonNulo(clase.get("festivo")));
		assertEquals("MEDICA", motivoEnBase(f.grupo, f.b));
		assertNull(motivoEnBase(f.grupo, f.a));

		for (String ruta : List.of(base, gestion)) {
			String token = ruta.contains("profesor") ? tProfA : tGestor;
			JsonNode lista = leer(get(ruta + "/clases/" + f.turno + "/" + LUNES), token, 200);
			assertEquals("MEDICA", buscar(lista.get("alumnos"), f.b).get("motivo").asText());
			assertNull(jsonNulo(buscar(lista.get("alumnos"), f.a).get("motivo")), "presente, sin motivo");
			JsonNode detalle = leer(get(ruta + "/alumnos/" + f.b + "/asistencia?year=2026&month=10"), token, 200);
			JsonNode lunes = diaDe(detalle, LUNES);
			assertEquals(Set.of("fecha", "horaInicio", "estado", "motivo"), campos(lunes));
			assertEquals("FALTA", lunes.get("estado").asText());
			assertEquals("MEDICA", lunes.get("motivo").asText());
			assertNull(jsonNulo(diaDe(detalle, "2026-10-19").get("motivo")), "sin lista, sin motivo");
		}

		// Presente: el motivo se borra.
		leer(guardar(base, f.turno, LUNES, f.a, f.b), tProfA, 200);
		assertNull(motivoEnBase(f.grupo, f.b));
		// Gestión corrige: falta familiar de a; b falta sin motivo (null explícito).
		leer(conMotivos(gestion, f.turno, LUNES, "{\"" + f.a + "\":\"FAMILIAR\",\"" + f.b + "\":null}"), tGestor, 200);
		assertEquals("FAMILIAR", motivoEnBase(f.grupo, f.a));
		assertNull(motivoEnBase(f.grupo, f.b));
		leer(conMotivos(base, f.turno, LUNES, "{\"" + f.a + "\":\"OTRA_JUSTIFICADA\",\"" + f.b + "\":\"INJUSTIFICADA\"}"),
				tProfA, 200);
		assertEquals("OTRA_JUSTIFICADA", motivoEnBase(f.grupo, f.a));
		assertEquals("INJUSTIFICADA", motivoEnBase(f.grupo, f.b));
		// Sin motivos: el PUT reemplaza la lista y las faltas quedan sin motivo, como antes.
		leer(guardar(base, f.turno, LUNES), tProfA, 200);
		assertEquals(0L, jdbc.queryForObject("""
				SELECT COUNT(*) FROM asistencia_alumno f JOIN clase_asistencia c ON c.id = f.clase_id
				WHERE c.grupo_id = ? AND f.motivo_falta IS NOT NULL""", Long.class, f.grupo));
		assertEquals(2, filas(f.grupo));
		// La auditoría del 2xx sigue sin ids de alumnos ni motivos.
		String ruta = base + "/clases/" + f.turno + "/" + LUNES;
		for (String cuerpo : jdbc.queryForList("SELECT COALESCE(payload_json, '') FROM auditoria_evento WHERE endpoint = ?",
				String.class, ruta)) {
			assertFalse(cuerpo.contains(String.valueOf(f.a)) || cuerpo.contains(String.valueOf(f.b))
					|| cuerpo.contains("MEDICA"), cuerpo);
		}
	}

	@Test
	void motivos_400_conSuMensaje_sinEscribirNada_yLaAuditoriaLosRedacta() throws Exception {
		Fijo f = grupoConDosAlumnos(e.sA, profA);
		String base = "/api/profesor/grupos/" + f.grupo;
		Map<String, String> casos = new java.util.LinkedHashMap<>();
		casos.put("{\"" + f.b + "\":\"GRIPE\"}", "El motivo de la falta no es válido.");
		casos.put("{\"" + f.b + "\":\"medica\"}", "El motivo de la falta no es válido.");
		casos.put("{\"" + f.b + "\":\"\"}", "El motivo de la falta no es válido.");
		casos.put("{\"" + f.a + "\":\"MEDICA\"}", "Un alumno presente no lleva motivo de falta.");
		casos.put("{\"" + e.aB + "\":\"MEDICA\"}", "Hay alumnos que no están en esta lista.");
		casos.put("{\"" + e.aB + "\":null}", "Hay alumnos que no están en esta lista.");
		for (Map.Entry<String, String> caso : casos.entrySet()) {
			for (String ruta : List.of(base, "/api/grupos/" + f.grupo)) {
				String token = ruta.contains("profesor") ? tProfA : tGestor;
				MvcResult r = peticion(conMotivos(ruta, f.turno, LUNES, caso.getKey(), f.a), token);
				assertEquals(400, r.getResponse().getStatus(), caso.getKey());
				assertEquals(caso.getValue(), mensaje(r), caso.getKey());
			}
		}
		assertEquals(0, clasesDe(f.grupo));

		String domingo = "2026-10-25";
		assertEquals(400, estado(conMotivos(base, f.turno, domingo, "{\"" + f.b + "\":\"MEDICA\"}", f.a), tProfA));
		assertEquals("{\"presentes\":\"[redactado]\",\"motivos\":\"[redactado]\"}",
				cuerpoAuditado(base + "/clases/" + f.turno + "/" + domingo));
	}

	/** Precedencia en una misma sede: DIA, luego RANGO, luego ANUAL y, a igualdad, el de id menor. */
	@Test
	void variosFestivosElMismoDia_ganaElMasConcreto_yAIgualdadElDeIdMenor() throws Exception {
		long sede = nuevaSede();
		Fijo f = grupoConDosAlumnos(sede, profA);
		String ruta = "/api/profesor/grupos/" + f.grupo + "/clases";
		String sedes = "\"sedeIds\":[" + sede + "]";
		long rango = crearFestivo("{\"tipo\":\"RANGO\",\"fechaDesde\":\"2026-10-19\",\"fechaHasta\":\"2026-10-26\","
				+ "\"nombre\":\"Semana\"," + sedes + "}");
		crearFestivo("{\"tipo\":\"ANUAL\",\"mes\":10,\"dia\":26,\"nombre\":\"Anual\"," + sedes + "}");
		assertEquals(rango, festivoDeLaClase(ruta, f.turno), "RANGO gana al ANUAL");
		long dia = crearFestivo("{\"tipo\":\"DIA\",\"fechaDesde\":\"" + LUNES + "\",\"nombre\":\"Dia\"," + sedes + "}");
		assertEquals(dia, festivoDeLaClase(ruta, f.turno), "DIA gana al RANGO y al ANUAL");
		assertEquals(204, estado(delete("/api/festivos/" + dia), tGestor));
		assertEquals(rango, festivoDeLaClase(ruta, f.turno), "sin el DIA, el RANGO");
		long primero = crearFestivo("{\"tipo\":\"DIA\",\"fechaDesde\":\"" + LUNES + "\",\"nombre\":\"Uno\"," + sedes + "}");
		long segundo = crearFestivo("{\"tipo\":\"DIA\",\"fechaDesde\":\"" + LUNES + "\",\"nombre\":\"Dos\"," + sedes + "}");
		assertTrue(primero < segundo);
		assertEquals(primero, festivoDeLaClase(ruta, f.turno), "dos DIA: el de id menor");
	}

	private long festivoDeLaClase(String ruta, long turno) throws Exception {
		JsonNode clases = leer(get(ruta), tProfA, 200);
		return claseDe(clases.get("hoy"), turno, LUNES).get("festivo").get("id").asLong();
	}

	/**
	 * Festivo de un día en la sede del grupo, el lunes 26 sin lista: sale en hoy y recientes con {@code festivo}, la lista
	 * se lee, el PUT da 409 (después de las validaciones de fecha y de motivos) y en el detalle del alumno es FESTIVO.
	 */
	@Test
	void claseFestivaSinLista_saleConFestivo_elPutDa409_yElDetalleDiceFestivo() throws Exception {
		long sede = nuevaSede();
		Fijo f = grupoConDosAlumnos(sede, profA);
		String base = "/api/profesor/grupos/" + f.grupo;
		String nombreSede = jdbc.queryForObject("SELECT nombre FROM sede WHERE id = ?", String.class, sede);
		long festivo = crearFestivo("{\"tipo\":\"DIA\",\"fechaDesde\":\"" + LUNES + "\",\"nombre\":\"Fiesta local\","
				+ "\"sedeIds\":[" + sede + "]}");

		for (String ruta : List.of(base, "/api/grupos/" + f.grupo)) {
			String token = ruta.contains("profesor") ? tProfA : tGestor;
			JsonNode clases = leer(get(ruta + "/clases"), token, 200);
			JsonNode hoy = claseDe(clases.get("hoy"), f.turno, LUNES);
			JsonNode deFestivo = hoy.get("festivo");
			assertEquals(Set.of("id", "nombre", "tipo", "fechaDesde", "fechaHasta", "sedes", "deUnDiaYUnaSede"),
					campos(deFestivo));
			assertEquals(festivo, deFestivo.get("id").asLong());
			assertEquals("Fiesta local", deFestivo.get("nombre").asText());
			assertEquals("DIA", deFestivo.get("tipo").asText());
			assertEquals(LUNES, deFestivo.get("fechaDesde").asText());
			assertEquals(LUNES, deFestivo.get("fechaHasta").asText());
			assertEquals(1, deFestivo.get("sedes").asInt());
			assertTrue(deFestivo.get("deUnDiaYUnaSede").asBoolean());
			assertNull(jsonNulo(hoy.get("presentes")));
			assertEquals(hoy, claseDe(clases.get("recientes"), f.turno, LUNES), "también en recientes");
			assertNull(jsonNulo(claseDe(clases.get("recientes"), f.turno, "2026-10-19").get("festivo")));

			JsonNode lista = leer(get(ruta + "/clases/" + f.turno + "/" + LUNES), token, 200);
			assertEquals(festivo, lista.get("clase").get("festivo").get("id").asLong());
			assertEquals(sede, lista.get("sede").get("id").asLong());
			assertEquals(2, lista.get("alumnos").size(), "la lista se lee igual");

			MvcResult r = peticion(guardar(ruta, f.turno, LUNES, f.a), token);
			assertEquals(409, r.getResponse().getStatus());
			assertEquals("Ese día es festivo en " + nombreSede + ".", mensaje(r));
			// Antes, las validaciones de siempre: otro día de la semana y motivos.
			assertEquals(400, estado(guardar(ruta, f.turno, "2026-10-25", f.a), token));
			assertEquals(400, estado(conMotivos(ruta, f.turno, LUNES, "{\"" + f.a + "\":\"MEDICA\"}", f.a), token));
		}
		assertEquals(0, clasesDe(f.grupo), "nada escrito");

		JsonNode detalle = leer(get(base + "/alumnos/" + f.a + "/asistencia?year=2026&month=10"), tProfA, 200);
		assertEquals(List.of("2026-10-05 18:00 SIN_LISTA", "2026-10-12 18:00 SIN_LISTA", "2026-10-19 18:00 SIN_LISTA",
				LUNES + " 18:00 FESTIVO"), dias(detalle));
		assertEquals(0, detalle.get("clases").asInt(), "FESTIVO no cuenta");

		// Un festivo de varias sedes no es «de un día y una sede».
		long otraSede = nuevaSede();
		assertEquals(200, estado(put("/api/festivos/" + festivo).contentType(MediaType.APPLICATION_JSON).content(
				"{\"tipo\":\"DIA\",\"fechaDesde\":\"" + LUNES + "\",\"sedeIds\":[" + sede + "," + otraSede + "]}"), tGestor));
		JsonNode deDosSedes = claseDe(leer(get(base + "/clases"), tProfA, 200).get("hoy"), f.turno, LUNES).get("festivo");
		assertFalse(deDosSedes.get("deUnDiaYUnaSede").asBoolean());
		assertEquals(2, deDosSedes.get("sedes").asInt());
		// Quitado el festivo, se pasa lista como siempre.
		assertEquals(204, estado(delete("/api/festivos/" + festivo), tGestor));
		assertEquals(200, estado(guardar(base, f.turno, LUNES, f.a), tProfA));
	}

	/** Con lista guardada, manda la lista: la clase sigue normal, se corrige y sale con sus marcas en el PDF. */
	@Test
	void claseFestivaConListaGuardada_mandaLaLista_tambienEnElPdf() throws Exception {
		long sede = nuevaSede();
		Fijo f = grupoConDosAlumnos(sede, profA);
		String base = "/api/profesor/grupos/" + f.grupo;
		leer(guardar(base, f.turno, LUNES, f.a), tProfA, 200);
		crearFestivo("{\"tipo\":\"RANGO\",\"fechaDesde\":\"2026-10-19\",\"fechaHasta\":\"" + LUNES + "\",\"sedeIds\":["
				+ sede + "]}");

		JsonNode clases = leer(get(base + "/clases"), tProfA, 200);
		JsonNode conLista = claseDe(clases.get("hoy"), f.turno, LUNES);
		assertNull(jsonNulo(conLista.get("festivo")), "con lista, sin festivo");
		assertEquals(1, conLista.get("presentes").asInt());
		JsonNode sinLista = claseDe(clases.get("recientes"), f.turno, "2026-10-19");
		assertEquals("RANGO", sinLista.get("festivo").get("tipo").asText());
		assertEquals("2026-10-19", sinLista.get("festivo").get("fechaDesde").asText());
		assertEquals(LUNES, sinLista.get("festivo").get("fechaHasta").asText());
		assertFalse(sinLista.get("festivo").get("deUnDiaYUnaSede").asBoolean());

		assertEquals(1, leer(conMotivos(base, f.turno, LUNES, "{\"" + f.b + "\":\"FAMILIAR\"}", f.a), tProfA, 200)
				.get("presentes").asInt(), "la corrección se permite");
		assertEquals(409, estado(guardar(base, f.turno, "2026-10-19", f.a), tProfA), "la del 19, sin lista, no");

		JsonNode detalle = leer(get(base + "/alumnos/" + f.b + "/asistencia?year=2026&month=10"), tProfA, 200);
		assertEquals(List.of("2026-10-05 18:00 SIN_LISTA", "2026-10-12 18:00 SIN_LISTA", "2026-10-19 18:00 FESTIVO",
				LUNES + " 18:00 FALTA"), dias(detalle));
		assertEquals(1, detalle.get("clases").asInt());

		MvcResult pdf = peticion(get(base + "/asistencia?year=2026&month=10&marcada=true"), tProfA);
		assertEquals(200, pdf.getResponse().getStatus());
		String texto = texto(pdf.getResponse().getContentAsByteArray());
		assertTrue(texto.contains("Festivo"), "la columna del 19, gris con «Festivo»");
		assertTrue(texto.contains("Gris:festivo"), "leyenda");
	}

	// ------------------------------------------------------------------ PDF marcado y cambio de turno

	/**
	 * Un alumno con marcas en el turno A que pasa al B a mitad de mes: en el PDF marcado sale en las dos páginas, cada
	 * una con sus marcas (en A, la casilla posterior al cambio vacía). El PDF sin marcar es la hoja de los alumnos
	 * actuales: en A ya no sale.
	 */
	@Test
	void pdfMarcado_alumnoQueCambiaDeTurno_saleEnElAntiguoConSusMarcasYEnElNuevo() throws Exception {
		long grupo = grupoNuevo(nuevaSede(), profA);
		long tA = turno(grupo, "Lunes", "17:00", "18:00");
		long tB = turno(grupo, "Lunes", "18:00", "19:00");
		long y = alumnoEnTurno("CAMBIOA", grupo, tB);
		long x = alumnoEnTurno("CAMBIOB", grupo, tA);
		long z = alumnoEnTurno("CAMBIOC", grupo, tA);
		String gestion = "/api/grupos/" + grupo;
		guardarOk(gestion, tA, "2026-10-05", tGestor, x);
		guardarOk(gestion, tA, "2026-10-12", tGestor, x, z);
		guardarOk(gestion, tA, "2026-10-19", tGestor, x);
		jdbc.update("DELETE FROM alumno_turno WHERE turno_id = ? AND alumno_id = ?", tA, x);
		e.enTurno(tB, x);
		guardarOk(gestion, tA, LUNES, tGestor, z);
		guardarOk(gestion, tB, LUNES, tGestor, x);
		String nx = "CAMBIOB" + e.marca;
		String ny = "CAMBIOA" + e.marca;
		String nz = "CAMBIOC" + e.marca;

		List<String> marcado = paginas(pdfDelProfesor(grupo, true));
		assertEquals(2, marcado.size(), marcado.toString());
		String a = marcado.get(0);
		assertTrue(a.contains("Turnode17:00a18:00") && a.contains("Total:2alumnos"), a);
		assertTrue(a.contains(nx) && a.contains(nz), a);
		assertTrue(a.indexOf(nx) < a.indexOf(nz), "mismo orden que el resto: por nombre");
		assertTrue(a.contains("5121926XXX–X–X5121926"), "x: X X X y el 26 vacío; z: – X – X (el 19 faltó en la lista de x): " + a);
		String b = marcado.get(1);
		assertTrue(b.contains("Turnode18:00a19:00") && b.contains("Total:2alumnos"), b);
		assertTrue(b.contains(ny) && b.contains(nx), b);
		assertTrue(b.contains("5121926–X5121926"), "y: – el 26; x: X el 26: " + b);

		List<String> sinMarcar = paginas(pdfDelProfesor(grupo, false));
		assertEquals(2, sinMarcar.size(), sinMarcar.toString());
		assertTrue(sinMarcar.get(0).contains("Total:1alumnos") && sinMarcar.get(0).contains(nz), sinMarcar.get(0));
		assertFalse(sinMarcar.get(0).contains(nx), "la hoja en blanco, solo con los alumnos actuales del turno");
		assertTrue(sinMarcar.get(1).contains(nx) && sinMarcar.get(1).contains(ny), sinMarcar.get(1));
	}

	/**
	 * Un turno sin alumnos actuales sale en el PDF marcado si tiene filas guardadas ese mes, solo con quien las tiene;
	 * las filas de otro mes no hacen aparecer a nadie. Sin marcar, ese turno no sale.
	 */
	@Test
	void pdfMarcado_turnoSinAlumnosActualesConFilasDelMes_sale_yLasDeOtroMesNo() throws Exception {
		long grupo = grupoNuevo(nuevaSede(), profA);
		long tA = turno(grupo, "Lunes", "17:00", "18:00");
		long tB = turno(grupo, "Lunes", "18:00", "19:00");
		String gestion = "/api/grupos/" + grupo;
		long v = alumnoEnTurno("SEPTIEMBRE", grupo, tA);
		guardarOk(gestion, tA, "2026-09-28", tGestor, v);
		jdbc.update("DELETE FROM alumno_turno WHERE turno_id = ? AND alumno_id = ?", tA, v);
		e.enTurno(tB, v);
		long w = alumnoEnTurno("OCTUBRE", grupo, tA);
		guardarOk(gestion, tA, "2026-10-05", tGestor, w);
		jdbc.update("DELETE FROM alumno_turno WHERE turno_id = ? AND alumno_id = ?", tA, w);
		e.enTurno(tB, w);
		String nv = "SEPTIEMBRE" + e.marca;
		String nw = "OCTUBRE" + e.marca;

		List<String> marcado = paginas(pdfDelProfesor(grupo, true));
		assertEquals(2, marcado.size(), marcado.toString());
		String a = marcado.get(0);
		assertTrue(a.contains("Turnode17:00a18:00") && a.contains("Total:1alumnos"), a);
		assertTrue(a.contains(nw), a);
		assertFalse(a.contains(nv), "sus filas de septiembre no lo traen a octubre");
		assertTrue(a.contains("5121926X5121926"), a);
		assertTrue(marcado.get(1).contains("Turnode18:00a19:00") && marcado.get(1).contains("Total:2alumnos"));

		List<String> sinMarcar = paginas(pdfDelProfesor(grupo, false));
		assertEquals(1, sinMarcar.size(), "sin marcar, el turno vacío no sale");
		assertTrue(sinMarcar.get(0).contains("Turnode18:00a19:00"), sinMarcar.get(0));
	}

	/**
	 * Gestión (Herramientas → asistencia, por día, disciplina y sede): el mismo criterio que el profesor. El alumno que
	 * pasa del turno A al B a mitad de mes sale en A con sus marcas y en B; las filas de otro mes no traen a nadie. Sin
	 * marcar, A es la hoja de los alumnos actuales.
	 */
	@Test
	void pdfMarcadoDeGestion_alumnoQueCambiaDeTurno_saleEnElAntiguoConSusMarcas_yLasDeOtroMesNo() throws Exception {
		long sede = nuevaSede();
		long grupo = grupoNuevo(sede, profA);
		long tA = turno(grupo, "Lunes", "17:00", "18:00");
		long tB = turno(grupo, "Lunes", "18:00", "19:00");
		long y = alumnoEnTurno("GESTIONA", grupo, tB);
		long x = alumnoEnTurno("GESTIONB", grupo, tA);
		long z = alumnoEnTurno("GESTIONC", grupo, tA);
		long v = alumnoEnTurno("GESTIOND", grupo, tA);
		String gestion = "/api/grupos/" + grupo;
		guardarOk(gestion, tA, "2026-09-28", tGestor, v);
		jdbc.update("DELETE FROM alumno_turno WHERE turno_id = ? AND alumno_id = ?", tA, v);
		e.enTurno(tB, v);
		guardarOk(gestion, tA, "2026-10-05", tGestor, x);
		guardarOk(gestion, tA, "2026-10-12", tGestor, x, z);
		guardarOk(gestion, tA, "2026-10-19", tGestor, x);
		jdbc.update("DELETE FROM alumno_turno WHERE turno_id = ? AND alumno_id = ?", tA, x);
		e.enTurno(tB, x);
		guardarOk(gestion, tA, LUNES, tGestor, z);
		guardarOk(gestion, tB, LUNES, tGestor, x, v);
		String nx = "GESTIONB" + e.marca;
		String ny = "GESTIONA" + e.marca;
		String nz = "GESTIONC" + e.marca;
		String nv = "GESTIOND" + e.marca;

		List<String> marcado = paginas(pdfDeGestion(sede, true));
		assertEquals(2, marcado.size(), marcado.toString());
		String a = marcado.get(0);
		assertTrue(a.contains("Turnode17:00a18:00") && a.contains("Total:2alumnos"), a);
		assertTrue(a.contains(nx) && a.contains(nz), a);
		assertFalse(a.contains(nv), "sus filas de septiembre no lo traen a octubre");
		assertTrue(a.indexOf(nx) < a.indexOf(nz), "mismo orden que el resto: por nombre");
		assertTrue(a.contains("5121926XXX–X–X5121926"), "x: X X X y el 26 vacío; z: – X – X (el 19 faltó en la lista de x): " + a);
		String b = marcado.get(1);
		assertTrue(b.contains("Turnode18:00a19:00") && b.contains("Total:3alumnos"), b);
		assertTrue(b.contains(ny) && b.contains(nx) && b.contains(nv), b);

		List<String> sinMarcar = paginas(pdfDeGestion(sede, false));
		assertEquals(2, sinMarcar.size(), sinMarcar.toString());
		assertTrue(sinMarcar.get(0).contains("Total:1alumnos") && sinMarcar.get(0).contains(nz), sinMarcar.get(0));
		assertFalse(sinMarcar.get(0).contains(nx), "la hoja en blanco, solo con los alumnos actuales del turno");
		assertTrue(sinMarcar.get(1).contains(nx) && sinMarcar.get(1).contains(ny), sinMarcar.get(1));
	}

	private byte[] pdfDeGestion(long sede, boolean marcada) throws Exception {
		MvcResult r = peticion(get("/api/informes/asistencia?year=2026&month=10&grupo=Lunes&deporte=TAEKWONDO&sedeId="
				+ sede + "&marcada=" + marcada), tGestor);
		assertEquals(200, r.getResponse().getStatus());
		return r.getResponse().getContentAsByteArray();
	}

	private byte[] pdfDelProfesor(long grupo, boolean marcada) throws Exception {
		MvcResult r = peticion(get(base(grupo) + "/asistencia?year=2026&month=10&marcada=" + marcada), tProfA);
		assertEquals(200, r.getResponse().getStatus());
		return r.getResponse().getContentAsByteArray();
	}

	/** El texto de cada página, sin espacios. */
	private static List<String> paginas(byte[] pdf) {
		try (PDDocument documento = PDDocument.load(pdf)) {
			List<String> paginas = new ArrayList<>();
			PDFTextStripper lector = new PDFTextStripper();
			for (int i = 1; i <= documento.getNumberOfPages(); i++) {
				lector.setStartPage(i);
				lector.setEndPage(i);
				paginas.add(lector.getText(documento).replaceAll("\\s+", ""));
			}
			return paginas;
		} catch (Exception ex) {
			throw new IllegalStateException(ex);
		}
	}

	/** ANUAL: en la clase, fechaDesde y fechaHasta son la fecha de esa clase. */
	@Test
	void festivoAnual_enLaClaseLlevaLaFechaDeEsaClase() throws Exception {
		long sede = nuevaSede();
		Fijo f = grupoConDosAlumnos(sede, profA);
		crearFestivo("{\"tipo\":\"ANUAL\",\"mes\":10,\"dia\":19,\"sedeIds\":[" + sede + "]}");
		JsonNode festivo = claseDe(leer(get("/api/profesor/grupos/" + f.grupo + "/clases"), tProfA, 200).get("recientes"),
				f.turno, "2026-10-19").get("festivo");
		assertEquals("ANUAL", festivo.get("tipo").asText());
		assertEquals("2026-10-19", festivo.get("fechaDesde").asText());
		assertEquals("2026-10-19", festivo.get("fechaHasta").asText());
		assertEquals(1, festivo.get("sedes").asInt());
		assertFalse(festivo.get("deUnDiaYUnaSede").asBoolean(), "no es de un día");
	}

	/** Un festivo de otra sede no toca al grupo. */
	@Test
	void festivoDeOtraSede_noAfectaAlGrupo() throws Exception {
		long sede = nuevaSede();
		long ajena = nuevaSede();
		Fijo f = grupoConDosAlumnos(sede, profA);
		crearFestivo("{\"tipo\":\"DIA\",\"fechaDesde\":\"" + LUNES + "\",\"sedeIds\":[" + ajena + "]}");
		assertNull(jsonNulo(claseDe(leer(get("/api/profesor/grupos/" + f.grupo + "/clases"), tProfA, 200).get("hoy"),
				f.turno, LUNES).get("festivo")));
		assertEquals(200, estado(guardar("/api/profesor/grupos/" + f.grupo, f.turno, LUNES, f.a), tProfA));
	}

	// ------------------------------------------------------------------ festivo sobre una lista (decisiones 495-496)

	/**
	 * {@code festivoConLista}: el festivo que cubre una clase CON lista guardada (el más concreto, como {@code festivo});
	 * {@code festivo} sigue a {@code null} con lista. Sin festivo, los dos a {@code null}; festivo sin lista, como antes.
	 * Igual por los dos prefijos, en {@code /clases} y en la lista.
	 */
	@Test
	void festivoConLista_soloConListaYFestivo_porLasDosVias() throws Exception {
		long sede = nuevaSede();
		Fijo f = grupoConDosAlumnos(sede, profA);
		String base = "/api/profesor/grupos/" + f.grupo;
		guardarOk(base, f.turno, LUNES, tProfA, f.a);
		guardarOk(base, f.turno, "2026-10-19", tProfA, f.b);
		String sedes = "\"sedeIds\":[" + sede + "]";
		crearFestivo("{\"tipo\":\"ANUAL\",\"mes\":10,\"dia\":26,\"nombre\":\"Anual\"," + sedes + "}");
		long dia = crearFestivo("{\"tipo\":\"DIA\",\"fechaDesde\":\"" + LUNES + "\",\"nombre\":\"Fiesta\"," + sedes + "}");
		long sinLista = crearFestivo("{\"tipo\":\"DIA\",\"fechaDesde\":\"2026-10-12\",\"nombre\":\"Otra\"," + sedes + "}");

		for (String ruta : List.of(base, "/api/grupos/" + f.grupo)) {
			String token = ruta.contains("profesor") ? tProfA : tGestor;
			JsonNode clases = leer(get(ruta + "/clases"), token, 200);
			JsonNode conLista = claseDe(clases.get("hoy"), f.turno, LUNES);
			assertNull(jsonNulo(conLista.get("festivo")), ruta);
			JsonNode cubre = conLista.get("festivoConLista");
			assertEquals(Set.of("id", "nombre", "tipo", "fechaDesde", "fechaHasta", "sedes", "deUnDiaYUnaSede"),
					campos(cubre));
			assertEquals(dia, cubre.get("id").asLong(), "el más concreto: DIA gana al ANUAL");
			assertEquals("Fiesta", cubre.get("nombre").asText());
			assertEquals("DIA", cubre.get("tipo").asText());
			assertEquals(LUNES, cubre.get("fechaDesde").asText());
			assertTrue(cubre.get("deUnDiaYUnaSede").asBoolean());
			assertEquals(1, conLista.get("presentes").asInt());

			JsonNode laborable = claseDe(clases.get("recientes"), f.turno, "2026-10-19");
			assertNull(jsonNulo(laborable.get("festivo")));
			assertNull(jsonNulo(laborable.get("festivoConLista")), "con lista y sin festivo, nada");
			JsonNode festiva = claseDe(clases.get("recientes"), f.turno, "2026-10-12");
			assertEquals(sinLista, festiva.get("festivo").get("id").asLong());
			assertNull(jsonNulo(festiva.get("festivoConLista")), "sin lista, como antes");

			JsonNode lista = leer(get(ruta + "/clases/" + f.turno + "/" + LUNES), token, 200).get("clase");
			assertNull(jsonNulo(lista.get("festivo")));
			assertEquals(dia, lista.get("festivoConLista").get("id").asLong());
			JsonNode listaLaborable = leer(get(ruta + "/clases/" + f.turno + "/2026-10-19"), token, 200).get("clase");
			assertNull(jsonNulo(listaLaborable.get("festivo")));
			assertNull(jsonNulo(listaLaborable.get("festivoConLista")));
			JsonNode listaFestiva = leer(get(ruta + "/clases/" + f.turno + "/2026-10-12"), token, 200).get("clase");
			assertEquals(sinLista, listaFestiva.get("festivo").get("id").asLong());
			assertNull(jsonNulo(listaFestiva.get("festivoConLista")));

			// La respuesta del PUT (corrección de una clase festiva con lista) lo lleva igual.
			JsonNode corregida = leer(guardar(ruta, f.turno, LUNES, f.a), token, 200);
			assertNull(jsonNulo(corregida.get("festivo")));
			assertEquals(dia, corregida.get("festivoConLista").get("id").asLong());
			assertNull(jsonNulo(leer(guardar(ruta, f.turno, "2026-10-19", f.b), token, 200).get("festivoConLista")));
		}
	}

	/**
	 * Borrar la lista de una clase festiva: 204; la clase queda festiva (lista, detalle del alumno, resumen y PDF), solo
	 * esa clase (la otra del mismo día conserva su lista), con su fila de auditoría y sin la genérica del filtro.
	 */
	@Test
	void borrarLista_enFestivo_204_laClaseQuedaFestiva_yLaOtraDelDiaSigue() throws Exception {
		long sede = nuevaSede();
		Fijo f = grupoConDosAlumnos(sede, profA);
		long otroTurno = turno(f.grupo, "Lunes", "19:00", "20:00");
		long c = alumnoEnTurno("LISTAC", f.grupo, otroTurno);
		String base = "/api/profesor/grupos/" + f.grupo;
		String gestion = "/api/grupos/" + f.grupo;
		guardarOk(gestion, f.turno, LUNES, tGestor, f.a);
		guardarOk(gestion, otroTurno, LUNES, tGestor, c);
		long festivo = crearFestivo("{\"tipo\":\"DIA\",\"fechaDesde\":\"" + LUNES + "\",\"nombre\":\"Fiesta\","
				+ "\"sedeIds\":[" + sede + "]}");
		long clase = jdbc.queryForObject("SELECT id FROM clase_asistencia WHERE turno_id = ? AND fecha = ?", Long.class,
				f.turno, LUNES);
		String pdfAntes = texto(peticion(get(base + "/asistencia?year=2026&month=10&marcada=true"), tProfA).getResponse()
				.getContentAsByteArray());
		assertFalse(pdfAntes.contains("Festivo"), "con lista, la columna no es festiva");

		String ruta = gestion + "/clases/" + f.turno + "/" + LUNES + "/lista";
		MvcResult r = peticion(delete(ruta), tGestor);
		assertEquals(204, r.getResponse().getStatus(), r.getResponse().getContentAsString());
		assertEquals("", r.getResponse().getContentAsString());

		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM clase_asistencia WHERE id = ?", Long.class, clase));
		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM asistencia_alumno WHERE clase_id = ?", Long.class, clase));
		assertEquals(1, clasesDe(f.grupo), "la otra clase del día conserva su lista");
		assertEquals(1, filas(f.grupo));
		assertEquals(1, filasPresentes(f.grupo));

		for (String via : List.of(base, gestion)) {
			String token = via.contains("profesor") ? tProfA : tGestor;
			JsonNode lista = leer(get(via + "/clases/" + f.turno + "/" + LUNES), token, 200);
			assertEquals(festivo, lista.get("clase").get("festivo").get("id").asLong(), via);
			assertNull(jsonNulo(lista.get("clase").get("festivoConLista")));
			assertNull(jsonNulo(lista.get("clase").get("presentes")), "sin lista");
			assertFalse(presenteEnLista(lista, f.a));
			JsonNode otra = claseDe(leer(get(via + "/clases"), token, 200).get("hoy"), otroTurno, LUNES);
			assertNull(jsonNulo(otra.get("festivo")));
			assertEquals(festivo, otra.get("festivoConLista").get("id").asLong());
			assertEquals(1, otra.get("presentes").asInt());
		}

		JsonNode detalle = leer(get(gestion + "/alumnos/" + f.a + "/asistencia?year=2026&month=10"), tGestor, 200);
		assertEquals(LUNES + " 18:00 FESTIVO", dias(detalle).get(dias(detalle).size() - 1));
		assertEquals(0, detalle.get("clases").asInt());
		JsonNode resumen = leer(get(gestion + "/asistencia/resumen?year=2026&month=10"), tGestor, 200);
		for (JsonNode fila : resumen) {
			assertTrue(fila.get("alumnoId").asLong() == c, "solo queda el alumno de la otra clase: " + resumen);
		}
		String pdf = texto(peticion(get(base + "/asistencia?year=2026&month=10&marcada=true"), tProfA).getResponse()
				.getContentAsByteArray());
		assertTrue(pdf.contains("Festivo"), "la columna del 26 pasa a festiva");

		List<Map<String, Object>> auditoria = jdbc.queryForList(
				"SELECT accion, modulo, resumen FROM auditoria_evento WHERE endpoint = ?", ruta);
		assertEquals(1, auditoria.size(), "solo el registro propio, sin la fila genérica: " + auditoria);
		assertEquals("DELETE", auditoria.get(0).get("accion"));
		assertEquals("profesor", auditoria.get(0).get("modulo"));
		assertEquals("PROFESOR ASISTENCIA_BORRADA clase=#" + clase + " grupo=#" + f.grupo + " turno=#" + f.turno
				+ " marcas=#2", auditoria.get(0).get("resumen"));

		assertEquals(404, estado(delete(ruta), tGestor), "ya sin lista");
		assertEquals(409, estado(guardar(gestion, f.turno, LUNES, f.a), tGestor), "y ahora es festivo: no se guarda");
	}

	@Test
	void borrarLista_sinFestivo_409_yLaListaSigue() throws Exception {
		long sede = nuevaSede();
		long ajena = nuevaSede();
		Fijo f = grupoConDosAlumnos(sede, profA);
		String gestion = "/api/grupos/" + f.grupo;
		guardarOk(gestion, f.turno, LUNES, tGestor, f.a);
		crearFestivo("{\"tipo\":\"DIA\",\"fechaDesde\":\"" + LUNES + "\",\"sedeIds\":[" + ajena + "]}");
		crearFestivo("{\"tipo\":\"DIA\",\"fechaDesde\":\"2026-10-19\",\"sedeIds\":[" + sede + "]}");

		MvcResult r = peticion(delete(gestion + "/clases/" + f.turno + "/" + LUNES + "/lista"), tGestor);
		assertEquals(409, r.getResponse().getStatus());
		assertEquals("Solo se puede borrar la lista de un día festivo.", mensaje(r));
		assertEquals(1, clasesDe(f.grupo));
		assertEquals(2, filas(f.grupo));
		assertEquals(1, filasPresentes(f.grupo));
	}

	@Test
	void borrarLista_404_sinLista_turnoDeOtroGrupo_fechaMala_yOtraEscuela() throws Exception {
		long sede = nuevaSede();
		Fijo f = grupoConDosAlumnos(sede, profA);
		Fijo ajeno = grupoConDosAlumnos(sede, profA);
		String gestion = "/api/grupos/" + f.grupo;
		guardarOk("/api/grupos/" + ajeno.grupo, ajeno.turno, LUNES, tGestor, ajeno.a);
		guardarOk("/api/grupos/" + ajeno.grupo, ajeno.turno, "2026-10-19", tGestor, ajeno.a);
		crearFestivo("{\"tipo\":\"RANGO\",\"fechaDesde\":\"2026-10-19\",\"fechaHasta\":\"" + LUNES + "\",\"sedeIds\":["
				+ sede + "]}");

		assertEquals(404, estado(delete(gestion + "/clases/" + f.turno + "/" + LUNES + "/lista"), tGestor), "sin lista");
		assertEquals(404, estado(delete(gestion + "/clases/" + ajeno.turno + "/" + LUNES + "/lista"), tGestor),
				"turno de otro grupo");
		assertEquals(404, estado(delete(gestion + "/clases/999999999/" + LUNES + "/lista"), tGestor));
		assertEquals(404, estado(delete(gestion + "/clases/" + f.turno + "/2026-13-40/lista"), tGestor), "fecha mala");
		assertEquals(404, estado(delete(gestion + "/clases/" + f.turno + "/hoy/lista"), tGestor));
		assertEquals(2, clasesDe(ajeno.grupo), "nada borrado");

		// Otra escuela: su gestor no llega a esta lista, ni este gestor a una lista de la otra.
		assertEquals(404, estado(delete("/api/grupos/" + ajeno.grupo + "/clases/" + ajeno.turno + "/" + LUNES + "/lista"),
				tGestorOtra));
		jdbc.update("""
				INSERT INTO clase_asistencia (organizacion_id, grupo_id, turno_id, fecha, hora_inicio, hora_fin, registrado_en)
				VALUES (?, ?, ?, '2026-09-28', '18:00', '19:00', NOW())""", otra.org, otra.gA, otra.tA);
		assertEquals(404, estado(delete("/api/grupos/" + otra.gA + "/clases/" + otra.tA + "/2026-09-28/lista"), tGestor));
		assertEquals(1, jdbc.queryForObject(
				"SELECT COUNT(*) FROM clase_asistencia WHERE turno_id = ? AND fecha = '2026-09-28'", Long.class, otra.tA));
		assertEquals(2, clasesDe(ajeno.grupo));
	}

	/** Igual que el PUT de gestión: propietario, gestor y responsable de la sede del grupo; nadie más. */
	@Test
	void borrarLista_acceso() throws Exception {
		long sede = nuevaSede();
		Fijo f = grupoConDosAlumnos(sede, profA);
		Fijo ajena = grupoConDosAlumnos(e.sB, profB);
		String gestion = "/api/grupos/" + f.grupo;
		guardarOk(gestion, f.turno, LUNES, tGestor, f.a);
		guardarOk(gestion, f.turno, "2026-10-19", tGestor, f.a);
		guardarOk(gestion, f.turno, "2026-10-12", tGestor, f.a);
		guardarOk("/api/grupos/" + ajena.grupo, ajena.turno, "2026-09-28", tGestor, ajena.a);
		crearFestivo("{\"tipo\":\"RANGO\",\"fechaDesde\":\"2026-10-12\",\"fechaHasta\":\"" + LUNES + "\",\"sedeIds\":["
				+ sede + "]}");
		crearFestivo("{\"tipo\":\"DIA\",\"fechaDesde\":\"2026-09-28\",\"sedeIds\":[" + e.sB + "]}");
		long responsable = e.cuenta(usuarios, "respfest" + System.nanoTime() % 100000);
		responsableDeSede(e, responsable, sede);
		String tResponsable = e.token(jwtService, usuarios, responsable);
		String lunes = gestion + "/clases/" + f.turno + "/" + LUNES + "/lista";

		MvcResult anonimo = mvc.perform(delete(lunes)).andReturn();
		assertEquals(401, anonimo.getResponse().getStatus());
		assertEquals(403, estado(delete(lunes), tProfA), "sesión solo-profesor, aunque el grupo sea suyo");
		assertTrue(estado(delete(base(f.grupo) + "/clases/" + f.turno + "/" + LUNES + "/lista"), tProfA) >= 400,
				"no hay ruta del profesor");
		assertEquals(403, estado(delete(lunes), tResp), "responsable de otra sede");
		assertEquals(403, estado(delete("/api/grupos/" + ajena.grupo + "/clases/" + ajena.turno + "/2026-09-28/lista"),
				tResponsable), "el nuevo responsable, fuera de su sede");
		assertEquals(3, clasesDe(f.grupo), "nada borrado");
		assertEquals(1, clasesDe(ajena.grupo));

		assertEquals(204, estado(delete(lunes), tResponsable), "responsable de la sede del grupo");
		assertEquals(204, estado(delete(gestion + "/clases/" + f.turno + "/2026-10-19/lista"), tPropietario));
		assertEquals(204, estado(delete(gestion + "/clases/" + f.turno + "/2026-10-12/lista"), tGestor));
		assertEquals(0, clasesDe(f.grupo));
	}

	private static String base(long grupo) {
		return "/api/profesor/grupos/" + grupo;
	}

	// ------------------------------------------------------------------ utilidades

	/** Un grupo del profesor con un turno de lunes (18:00-19:00) y dos alumnos en él. */
	private record Fijo(long grupo, long turno, long a, long b) {
	}

	private Fijo grupoConDosAlumnos(long sede, long profesor) {
		long grupo = grupoNuevo(sede, profesor);
		long turno = turno(grupo, "Lunes", "18:00", "19:00");
		return new Fijo(grupo, turno, alumnoEnTurno("LISTAA", grupo, turno), alumnoEnTurno("LISTAB", grupo, turno));
	}

	private long grupoNuevo(long sede, long profesor) {
		long grupo = TenantContext.calcularCon(e.org, () -> {
			GrupoConAlumnosDTO dto = new GrupoConAlumnosDTO();
			dto.setNombre("IT lista " + System.nanoTime());
			dto.setDeporte("TAEKWONDO");
			dto.setSedeId(sede);
			return grupoService.crearGrupo(dto).getId();
		});
		asignar(e, profesor, grupo);
		return grupo;
	}

	private long turno(long grupo, String dia, String inicio, String fin) {
		jdbc.update("""
				INSERT INTO turno (dia_semana, hora_inicio, hora_fin, tipo, grupo_id, organizacion_id)
				VALUES (?, ?, ?, NULL, ?, ?)""", dia, inicio, fin, grupo, e.org);
		return jdbc.queryForObject("SELECT MAX(id) FROM turno WHERE organizacion_id = ?", Long.class, e.org);
	}

	@FunctionalInterface
	private interface ConGrado {
		void hacer(long grado) throws Exception;
	}

	/** El taekwondo de la escuela, mientras dura {@code prueba}, con un grado de 2 meses (menores) y 4 (adultos). */
	private void conGradoDeMeses(ConGrado prueba) throws Exception {
		Long anterior = jdbc.queryForObject("SELECT sistema_grados_id FROM disciplina WHERE id = ?", Long.class, e.disciplina);
		String nombre = "IT tiempo " + System.nanoTime();
		jdbc.update("INSERT INTO sistema_grados (organizacion_id, nombre, plantilla_origen) VALUES (?, ?, NULL)", e.org, nombre);
		long sistema = jdbc.queryForObject("SELECT id FROM sistema_grados WHERE organizacion_id = ? AND nombre = ?", Long.class,
				e.org, nombre);
		jdbc.update("""
				INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden, aplica_a, meses_minimos_menor,
				  meses_minimos_adulto, deporte_grado_id)
				VALUES (?, ?, 'AMARILLO', 'Amarillo IT', 1, 'TODOS', 2, 4, (SELECT dg.id FROM deporte_grado dg
				  JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'AMARILLO'))""",
				e.org, sistema);
		long grado = jdbc.queryForObject("SELECT id FROM grado WHERE sistema_grados_id = ?", Long.class, sistema);
		jdbc.update("UPDATE disciplina SET sistema_grados_id = ? WHERE id = ?", sistema, e.disciplina);
		try {
			prueba.hacer(grado);
		} finally {
			jdbc.update("UPDATE alumno_deporte SET grado_id = NULL WHERE grado_id = ?", grado);
			jdbc.update("UPDATE disciplina SET sistema_grados_id = ? WHERE id = ?", anterior, e.disciplina);
			jdbc.update("DELETE FROM grado WHERE id = ?", grado);
			jdbc.update("DELETE FROM sistema_grados WHERE id = ?", sistema);
		}
	}

	private void enGrado(long alumno, LocalDate nacimiento, long grado, LocalDate desde) {
		jdbc.update("UPDATE alumno SET fecha_nacimiento = ? WHERE id = ?", nacimiento, alumno);
		jdbc.update("UPDATE alumno_deporte SET grado_id = ?, fecha_grado = ? WHERE alumno_id = ?", grado, desde, alumno);
	}

	private static boolean cumpleTiempo(JsonNode alumnos, long alumno) {
		JsonNode valor = buscar(alumnos, alumno).get("deportes").get(0).get("cumpleTiempo");
		assertTrue(valor != null && valor.isBoolean(), "cumpleTiempo: " + valor);
		return valor.asBoolean();
	}

	/** Sentencias preparadas por Hibernate en un GET (la menor de tres, por si salta un job). */
	private long sentencias(String ruta, String token) throws Exception {
		Statistics estadisticas = emf.unwrap(SessionFactory.class).getStatistics();
		boolean antes = estadisticas.isStatisticsEnabled();
		estadisticas.setStatisticsEnabled(true);
		try {
			long menor = Long.MAX_VALUE;
			for (int i = 0; i < 3; i++) {
				estadisticas.clear();
				leer(get(ruta), token, 200);
				menor = Math.min(menor, estadisticas.getPrepareStatementCount());
			}
			return menor;
		} finally {
			estadisticas.setStatisticsEnabled(antes);
		}
	}

	/** Activo, con taekwondo activo, en el grupo y en ningún turno. */
	private long alumno(String nombre, long grupo) {
		long id = e.alumno(nombre + e.marca, e.sA, true);
		jdbc.update("INSERT INTO alumno_grupo (grupo_id, alumno_id) VALUES (?, ?)", grupo, id);
		e.taekwondo(id, false);
		return id;
	}

	private long alumnoEnTurno(String nombre, long grupo, long turno) {
		long id = alumno(nombre, grupo);
		e.enTurno(turno, id);
		return id;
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

	private void responsableDeSede(EscuelaConSedesDePrueba x, long usuario, long sede) {
		membresia(x, usuario, "RESPONSABLE_SEDE");
		long membresia = jdbc.queryForObject("""
				SELECT id FROM membresia WHERE usuario_id = ? AND organizacion_id = ? AND rol = 'RESPONSABLE_SEDE'""",
				Long.class, usuario, x.org);
		jdbc.update("INSERT INTO membresia_sede (membresia_id, sede_id) VALUES (?, ?)", membresia, sede);
	}

	private void asignar(EscuelaConSedesDePrueba x, long profesor, long grupo) {
		jdbc.update("INSERT INTO asignacion_profesor (organizacion_id, usuario_id, grupo_id, rol) VALUES (?, ?, ?, 'TITULAR')",
				x.org, profesor, grupo);
	}

	private static MockHttpServletRequestBuilder guardar(String base, long turno, String fecha, long... presentes) {
		String ids = java.util.Arrays.stream(presentes).mapToObj(String::valueOf).collect(Collectors.joining(","));
		return put(base + "/clases/" + turno + "/" + fecha).contentType(MediaType.APPLICATION_JSON)
				.content("{\"presentes\":[" + ids + "]}");
	}

	private static MockHttpServletRequestBuilder conMotivos(String base, long turno, String fecha, String motivos,
			long... presentes) {
		String ids = java.util.Arrays.stream(presentes).mapToObj(String::valueOf).collect(Collectors.joining(","));
		return put(base + "/clases/" + turno + "/" + fecha).contentType(MediaType.APPLICATION_JSON)
				.content("{\"presentes\":[" + ids + "],\"motivos\":" + motivos + "}");
	}

	/** Motivo guardado del alumno en la única clase del grupo. */
	private String motivoEnBase(long grupo, long alumno) {
		return jdbc.queryForObject("""
				SELECT f.motivo_falta FROM asistencia_alumno f JOIN clase_asistencia c ON c.id = f.clase_id
				WHERE c.grupo_id = ? AND f.alumno_id = ?""", String.class, grupo, alumno);
	}

	/** Una sede nueva y activa de la escuela, para que sus festivos no toquen a los demás tests. */
	private long nuevaSede() {
		String nombre = "IT lista sede " + System.nanoTime();
		jdbc.update("INSERT INTO sede (organizacion_id, nombre, activa) VALUES (?, ?, TRUE)", e.org, nombre);
		return jdbc.queryForObject("SELECT id FROM sede WHERE organizacion_id = ? AND nombre = ?", Long.class, e.org,
				nombre);
	}

	private long crearFestivo(String cuerpo) throws Exception {
		return leer(post("/api/festivos").contentType(MediaType.APPLICATION_JSON).content(cuerpo), tGestor, 201).get("id")
				.asLong();
	}

	private static JsonNode diaDe(JsonNode detalle, String fecha) {
		for (JsonNode dia : detalle.get("dias")) {
			if (fecha.equals(dia.get("fecha").asText())) {
				return dia;
			}
		}
		throw new AssertionError("Sin el día " + fecha + " en " + detalle);
	}

	private void guardarOk(String base, long turno, String fecha, String token, long... presentes) throws Exception {
		leer(guardar(base, turno, fecha, presentes), token, 200);
	}

	/** La fila que deja un PUT en curso al anonimizar. La clase es la única del grupo. */
	private void insertarFilaPresente(long grupo, long alumno) {
		long clase = jdbc.queryForObject("SELECT id FROM clase_asistencia WHERE grupo_id = ?", Long.class, grupo);
		jdbc.update("INSERT INTO asistencia_alumno (organizacion_id, clase_id, alumno_id, presente) VALUES (?, ?, ?, TRUE)",
				e.org, clase, alumno);
	}

	/** El cuerpo guardado en la única fila de auditoría de esa ruta. */
	private String cuerpoAuditado(String ruta) {
		List<String> cuerpos = jdbc.queryForList("SELECT COALESCE(payload_json, '') FROM auditoria_evento WHERE endpoint = ?",
				String.class, ruta);
		assertEquals(1, cuerpos.size(), ruta);
		return cuerpos.get(0);
	}

	private long clasesDe(long grupo) {
		return jdbc.queryForObject("SELECT COUNT(*) FROM clase_asistencia WHERE grupo_id = ?", Long.class, grupo);
	}

	private long filas(long grupo) {
		return jdbc.queryForObject("""
				SELECT COUNT(*) FROM asistencia_alumno f JOIN clase_asistencia c ON c.id = f.clase_id
				WHERE c.grupo_id = ?""", Long.class, grupo);
	}

	private long filasPresentes(long grupo) {
		return jdbc.queryForObject("""
				SELECT COUNT(*) FROM asistencia_alumno f JOIN clase_asistencia c ON c.id = f.clase_id
				WHERE c.grupo_id = ? AND f.presente = TRUE""", Long.class, grupo);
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

	private static JsonNode jsonNulo(JsonNode nodo) {
		assertNotNull(nodo, "la clave debe estar en el JSON");
		return nodo.isNull() ? null : nodo;
	}

	private static Set<Long> ids(JsonNode lista) {
		Set<Long> ids = new TreeSet<>();
		lista.get("alumnos").forEach(a -> ids.add(a.get("id").asLong()));
		return ids;
	}

	private static boolean presenteEnLista(JsonNode lista, long alumno) {
		return buscar(lista.get("alumnos"), alumno).get("presente").asBoolean();
	}

	private static JsonNode buscar(JsonNode alumnos, long id) {
		for (JsonNode alumno : alumnos) {
			if (alumno.get("id").asLong() == id) {
				return alumno;
			}
		}
		throw new AssertionError("Sin el alumno " + id + " en " + alumnos);
	}

	private static JsonNode delAlumno(JsonNode resumen, long id) {
		for (JsonNode fila : resumen) {
			if (fila.get("alumnoId").asLong() == id) {
				return fila;
			}
		}
		throw new AssertionError("Sin el alumno " + id + " en " + resumen);
	}

	private static JsonNode claseDe(JsonNode clases, long turno, String fecha) {
		for (JsonNode clase : clases) {
			if (clase.get("turnoId").asLong() == turno && fecha.equals(clase.get("fecha").asText())) {
				return clase;
			}
		}
		throw new AssertionError("Sin la clase " + turno + " " + fecha + " en " + clases);
	}

	private static List<String> dias(JsonNode detalle) {
		List<String> dias = new ArrayList<>();
		detalle.get("dias").forEach(d -> dias.add(d.get("fecha").asText() + " " + d.get("horaInicio").asText() + " "
				+ d.get("estado").asText()));
		return dias;
	}

	private static Set<String> campos(JsonNode nodo) {
		Set<String> campos = new java.util.HashSet<>();
		for (Iterator<String> it = nodo.fieldNames(); it.hasNext();) {
			campos.add(it.next());
		}
		return campos;
	}

	private static String texto(byte[] pdf) {
		try (PDDocument documento = PDDocument.load(pdf)) {
			return new PDFTextStripper().getText(documento).replaceAll("\\s+", "");
		} catch (Exception ex) {
			throw new IllegalStateException(ex);
		}
	}
}
