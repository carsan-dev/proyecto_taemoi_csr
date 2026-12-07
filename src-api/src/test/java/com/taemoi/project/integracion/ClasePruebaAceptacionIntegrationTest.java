package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

import javax.sql.DataSource;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.core.task.TaskRejectedException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.jobs.AceptacionClasePruebaPurgaJob;
import com.taemoi.project.organizacion.EjecutorPorOrganizacion;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.AceptacionClasePruebaRepository;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.AceptacionClasePruebaService;
import com.taemoi.project.services.AceptacionClasePruebaService.Aceptacion;
import com.taemoi.project.services.AceptacionClasePruebaService.NuevaAceptacion;
import com.taemoi.project.services.EmailService;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.JwtService;

import jakarta.servlet.http.Cookie;

/**
 * Asunción de responsabilidad de la clase de prueba gratis contra MySQL real ({@code POST /api/mail/clase-prueba}):
 * <ul>
 * <li>se guarda en la escuela de la petición (visitante: la por defecto; con sesión: la de la sesión), nunca en otra,
 * y la respuesta da su id y la hora guardada;</li>
 * <li>el correo a la escuela sale solo tras el commit: no sale si la transacción se deshace, y si falla la aceptación
 * queda y la respuesta es 200 con su número;</li>
 * <li>la hora de la respuesta lleva su desfase real, también en la hora repetida de octubre;</li>
 * <li>sin buzón, con el campo trampa o con un 400, no queda nada guardado;</li>
 * <li>el borrado a los cinco años: solo por fecha (estrictamente anteriores), solo en la escuela activa, y la tarea
 * recorre TODAS las escuelas (también las desactivadas) sin escribir datos personales en el log.</li>
 * </ul>
 * Datos inventados.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@ExtendWith(OutputCaptureExtension.class)
class ClasePruebaAceptacionIntegrationTest extends MySqlIntegrationTest {

	private static final String RUTA = "/api/mail/clase-prueba";
	private static final String BUZON_OTRA = "buzon-clase-prueba-it@example.test";
	private static final ZoneId MADRID = ZoneId.of("Europe/Madrid");
	private static final NuevaAceptacion DATOS = new NuevaAceptacion("Ana Prueba", "612345678", "peque", "Leo Prueba", 7,
			"tkd-inf", 1);

	@Autowired MockMvc mvc;
	@Autowired ObjectMapper json;
	@Autowired JdbcTemplate jdbc;
	@Autowired JwtService jwtService;
	@Autowired UsuarioRepository usuarios;
	@Autowired GrupoService grupoService;
	@Autowired AceptacionClasePruebaService servicio;
	@Autowired AceptacionClasePruebaRepository repositorio;
	@Autowired PlatformTransactionManager txManager;
	@Autowired DataSource dataSource;
	@Autowired AceptacionClasePruebaPurgaJob purga;

	@MockitoBean EmailService email;

	EscuelaConSedesDePrueba e;
	String tokenOtra;
	String buzonMoiskimdo;

	@BeforeAll
	void preparar() {
		e = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-clase-prueba");
		tokenOtra = e.token(jwtService, usuarios, e.gestor);
		buzonMoiskimdo = jdbc.queryForObject("SELECT email_contacto FROM organizacion WHERE id = 1", String.class);
	}

	@BeforeEach
	void limpiar() {
		Mockito.reset(email);
		jdbc.update("DELETE FROM aceptacion_clase_prueba WHERE organizacion_id IN (1, ?)", e.org);
		jdbc.update("UPDATE organizacion SET email_contacto = ? WHERE id = ?", BUZON_OTRA, e.org);
	}

	@AfterEach
	void sinFugas() {
		assertNull(TenantContext.get(), "El test dejó una organización fijada en el hilo");
	}

	// ------------------------------------------------------------------ guardar

	@Test
	void visitante_seGuardaEnLaEscuelaPorDefecto_conLoPedidoYLaHoraDelServidor() throws Exception {
		LocalDateTime antes = LocalDateTime.now(MADRID).withNano(0);
		MvcResult r = solicitar(peque(), null);
		LocalDateTime despues = LocalDateTime.now(MADRID);

		assertEquals(200, r.getResponse().getStatus(), contenido(r));
		JsonNode respuesta = json.readTree(contenido(r));
		long numero = respuesta.path("numero").asLong();
		OffsetDateTime aceptadaEn = OffsetDateTime.parse(respuesta.path("aceptadaEn").asText());
		assertEquals(MADRID.getRules().getOffset(aceptadaEn.toLocalDateTime()), aceptadaEn.getOffset());

		Map<String, Object> fila = jdbc.queryForMap("SELECT * FROM aceptacion_clase_prueba WHERE id = ?", numero);
		assertEquals(1L, ((Number) fila.get("organizacion_id")).longValue());
		assertEquals("Ana Prueba", fila.get("nombre"));
		assertEquals("612345678", fila.get("contacto"));
		assertEquals("peque", fila.get("quien"));
		assertEquals("Leo Prueba", fila.get("participante"));
		assertEquals(7, ((Number) fila.get("edad")).intValue());
		assertEquals("tkd-inf", fila.get("clase"));
		assertEquals(1, ((Number) fila.get("version_texto")).intValue());
		LocalDateTime guardada = jdbc.queryForObject("SELECT aceptada_en FROM aceptacion_clase_prueba WHERE id = ?",
				LocalDateTime.class, numero);
		assertEquals(aceptadaEn.toLocalDateTime(), guardada, "la respuesta da la hora guardada");
		assertFalse(guardada.isBefore(antes) || guardada.isAfter(despues), guardada + " fuera de [" + antes + ", "
				+ despues + "]");

		ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
		verify(email).sendEmail(eq(buzonMoiskimdo), eq("Solicitud de clase de prueba: Ana Prueba"), html.capture());
		assertTrue(html.getValue().contains(" · N.º " + String.format("%04d", numero) + "</div>"), html.getValue());
		assertTrue(html.getValue().contains("<label>Participante:</label> <div>Leo Prueba</div>"), html.getValue());
	}

	@Test
	void conSesionDeOtraEscuela_seGuardaEnEsa_yNoEnLaPorDefecto() throws Exception {
		MvcResult r = solicitar(adulto(), tokenOtra);

		assertEquals(200, r.getResponse().getStatus(), contenido(r));
		long numero = json.readTree(contenido(r)).path("numero").asLong();
		Map<String, Object> fila = jdbc.queryForMap("SELECT * FROM aceptacion_clase_prueba WHERE id = ?", numero);
		assertEquals(e.org, ((Number) fila.get("organizacion_id")).longValue());
		assertEquals("yo", fila.get("quien"));
		assertNull(fila.get("participante"), "para quien escribe no se guarda participante");
		assertNull(fila.get("edad"));
		assertEquals(0, contar(1L));
		verify(email).sendEmail(eq(BUZON_OTRA), anyString(), anyString(), any());
	}

	// ------------------------------------------------------------------ correo tras el commit

	/** El correo sale con la aceptación ya confirmada: otra conexión la ve en el momento del envío. */
	@Test
	void elCorreoSaleTrasElCommit_conLaFilaYaConfirmada() throws Exception {
		List<Integer> vistasAlEnviar = new ArrayList<>();
		doAnswer(invocacion -> {
			vistasAlEnviar.add(contarConOtraConexion(1L));
			return null;
		}).when(email).sendEmail(anyString(), anyString(), anyString());

		MvcResult r = solicitar(peque(), null);

		assertEquals(200, r.getResponse().getStatus(), contenido(r));
		assertEquals(List.of(1), vistasAlEnviar, "al enviar, la aceptación ya está confirmada");
	}

	/** Si la transacción se deshace (aquí, una exterior marcada para deshacer), no queda nada y el correo no sale. */
	@Test
	void transaccionDeshecha_elCorreoNoSale_yNoQuedaNada() {
		List<Aceptacion> avisos = new ArrayList<>();
		TransactionTemplate tx = new TransactionTemplate(txManager);

		TenantContext.ejecutarCon(e.org, () -> tx.executeWithoutResult(s -> {
			servicio.registrarYAvisar(DATOS, avisos::add);
			s.setRollbackOnly();
		}));

		assertTrue(avisos.isEmpty(), "sin commit no hay aviso");
		assertEquals(0, contar(e.org));
	}

	/**
	 * Correo fallido tras el commit (error del envío o cola del ejecutor llena): la aceptación queda guardada y la persona
	 * recibe su número (200), como hoy el formulario de contacto, que no informa de un fallo del envío asíncrono.
	 */
	@Test
	void correoFallido_laFilaQueda_y200ConSuNumero(CapturedOutput salida) throws Exception {
		doThrow(new IllegalStateException("No se pudo enviar el correo")).when(email).sendEmail(anyString(),
				anyString(), anyString());
		doThrow(new TaskRejectedException("cola llena")).when(email).sendEmail(anyString(), anyString(), anyString(),
				any());

		MvcResult r = solicitar(peque(), null);
		assertEquals(200, r.getResponse().getStatus(), contenido(r));
		long numero = json.readTree(contenido(r)).path("numero").asLong();
		assertEquals(List.of(numero), ids(1L));

		r = solicitar(adulto(), tokenOtra);
		assertEquals(200, r.getResponse().getStatus(), contenido(r));
		numero = json.readTree(contenido(r)).path("numero").asLong();
		assertEquals(List.of(numero), ids(e.org));
		assertFalse(salida.getAll().contains("Ana Prueba") || salida.getAll().contains("612345678"),
				"ningún dato personal en el log del fallo");
	}

	/** Segunda pasada de la hora repetida de octubre: la fila guarda 02:30 local y la respuesta lleva +01:00. */
	@Test
	void horaRepetidaDeOctubre_laFilaLocalYElDesfaseReal() {
		AceptacionClasePruebaService conRelojFijo = new AceptacionClasePruebaService(repositorio,
				Clock.fixed(Instant.parse("2026-10-25T01:30:00Z"), MADRID));
		TransactionTemplate tx = new TransactionTemplate(txManager);
		List<Aceptacion> avisos = new ArrayList<>();

		Aceptacion aceptacion = TenantContext.calcularCon(e.org,
				() -> tx.execute(s -> conRelojFijo.registrarYAvisar(DATOS, avisos::add)));

		assertEquals(OffsetDateTime.parse("2026-10-25T02:30:00+01:00"), aceptacion.aceptadaEn());
		assertEquals(List.of(aceptacion), avisos);
		assertEquals(LocalDateTime.of(2026, 10, 25, 2, 30, 0), jdbc.queryForObject(
				"SELECT aceptada_en FROM aceptacion_clase_prueba WHERE id = ?", LocalDateTime.class, aceptacion.numero()));
	}

	// ------------------------------------------------------------------ nada guardado

	@Test
	void sinBuzon_409_sinGuardar() throws Exception {
		jdbc.update("UPDATE organizacion SET email_contacto = NULL WHERE id = ?", e.org);

		MvcResult r = solicitar(adulto(), tokenOtra);
		assertEquals(409, r.getResponse().getStatus(), contenido(r));
		assertEquals(0, contar(e.org));
		Mockito.verifyNoInteractions(email);
	}

	@Test
	void campoTrampa_200VacioSinGuardar() throws Exception {
		Map<String, Object> cuerpo = peque();
		cuerpo.put("web", "https://spam.example");

		MvcResult r = solicitar(cuerpo, null);
		assertEquals(200, r.getResponse().getStatus());
		assertEquals("", contenido(r));
		assertEquals(0, contar(1L));
		Mockito.verifyNoInteractions(email);
	}

	@Test
	void sinCasilla_400SinGuardar() throws Exception {
		Map<String, Object> cuerpo = peque();
		cuerpo.put("aceptaResponsabilidad", false);

		MvcResult r = solicitar(cuerpo, null);
		assertEquals(400, r.getResponse().getStatus());
		assertEquals(0, contar(1L));
		Mockito.verifyNoInteractions(email);
	}

	// ------------------------------------------------------------------ borrado a los cinco años

	/** Con el reloj de la aplicación: más de cinco años se borra, menos se queda; la otra escuela no se toca. */
	@Test
	void borrarCaducadas_soloLasDeMasDeCincoAnos_yDeLaEscuelaActiva() {
		LocalDateTime ahora = LocalDateTime.now(MADRID).withNano(0);
		long vieja = fila(e.org, ahora.minusYears(5).minusDays(1));
		long casi = fila(e.org, ahora.minusYears(5).plusDays(1));
		long reciente = fila(e.org, ahora.minusDays(1));
		long viejaDeOtra = fila(1L, ahora.minusYears(6));

		int borradas = TenantContext.calcularCon(e.org, () -> servicio.borrarCaducadas());

		assertEquals(1, borradas);
		assertEquals(List.of(casi, reciente), ids(e.org));
		assertFalse(ids(e.org).contains(vieja));
		assertEquals(List.of(viejaDeOtra), ids(1L), "otra escuela no se toca");
	}

	/** El límite exacto (ahora − 5 años) se conserva; un segundo antes, se borra. Reloj fijo. */
	@Test
	void borrarCaducadas_limiteExacto() {
		LocalDateTime ahora = LocalDateTime.of(2026, 12, 7, 3, 45, 0);
		LocalDateTime limite = LocalDateTime.of(2021, 12, 7, 3, 45, 0);
		long unSegundoAntes = fila(e.org, limite.minusSeconds(1));
		long justo = fila(e.org, limite);
		long unSegundoDespues = fila(e.org, limite.plusSeconds(1));
		AceptacionClasePruebaService conRelojFijo = new AceptacionClasePruebaService(repositorio,
				Clock.fixed(ahora.atZone(MADRID).toInstant(), MADRID));
		TransactionTemplate tx = new TransactionTemplate(txManager);

		Integer borradas = TenantContext.calcularCon(e.org, () -> tx.execute(s -> conRelojFijo.borrarCaducadas()));

		assertEquals(1, borradas);
		assertEquals(List.of(justo, unSegundoDespues), ids(e.org));
		assertFalse(ids(e.org).contains(unSegundoAntes));
	}

	/** La tarea recorre todas las escuelas que da el ejecutor, cada una con la suya fijada; en el log, solo recuentos. */
	@Test
	void laTarea_recorreLasEscuelasDelEjecutor_yNoEscribeDatosPersonales(CapturedOutput salida) {
		LocalDateTime ahora = LocalDateTime.now(MADRID).withNano(0);
		fila(e.org, ahora.minusYears(7));
		fila(e.org, ahora.minusYears(5).minusDays(2));
		long recienteOtra = fila(e.org, ahora.minusYears(1));
		long viejaDeFuera = fila(1L, ahora.minusYears(9));
		List<Long> vistas = new ArrayList<>();
		EjecutorPorOrganizacion soloDelTest = new EjecutorPorOrganizacion(null, null) {
			@Override
			public int paraCadaOrganizacion(String tarea, Consumer<Long> accion) {
				TenantContext.ejecutarCon(e.org, () -> {
					vistas.add(TenantContext.get());
					accion.accept(e.org);
				});
				return 1;
			}
		};

		new AceptacionClasePruebaPurgaJob(servicio, soloDelTest).ejecutarPurga();

		assertEquals(List.of(e.org), vistas);
		assertEquals(List.of(recienteOtra), ids(e.org));
		assertEquals(List.of(viejaDeFuera), ids(1L), "una escuela que el ejecutor no da no se toca");
		assertTrue(salida.getAll().contains("Organizacion: " + e.org + ". Borradas: 2"), "recuento en el log");
		assertFalse(salida.getAll().contains("Purgazqx"), "ningún dato personal en el log");
	}

	/**
	 * Con la tarea real: una escuela desactivada (puede seguir recibiendo solicitudes por su dominio) también se purga; la
	 * reciente se queda.
	 */
	@Test
	void laTareaReal_purgaTambienUnaEscuelaDesactivada() {
		LocalDateTime ahora = LocalDateTime.now(MADRID).withNano(0);
		fila(e.org, ahora.minusYears(6));
		long reciente = fila(e.org, ahora.minusYears(1));
		jdbc.update("UPDATE organizacion SET activa = FALSE WHERE id = ?", e.org);
		try {
			purga.ejecutarPurga();
		} finally {
			jdbc.update("UPDATE organizacion SET activa = TRUE WHERE id = ?", e.org);
		}

		assertEquals(List.of(reciente), ids(e.org));
	}

	// ------------------------------------------------------------------ utilidades

	/** Cuenta con una conexión propia del pool: solo ve lo ya confirmado. */
	private int contarConOtraConexion(long organizacion) throws Exception {
		try (Connection conexion = dataSource.getConnection();
				PreparedStatement consulta = conexion
						.prepareStatement("SELECT COUNT(*) FROM aceptacion_clase_prueba WHERE organizacion_id = ?")) {
			consulta.setLong(1, organizacion);
			try (ResultSet fila = consulta.executeQuery()) {
				fila.next();
				return fila.getInt(1);
			}
		}
	}

	private MvcResult solicitar(Map<String, Object> cuerpo, String token) throws Exception {
		MockHttpServletRequestBuilder peticion = post(RUTA).contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(cuerpo));
		return mvc.perform(token == null ? peticion : peticion.cookie(new Cookie("jwt", token))).andReturn();
	}

	private static Map<String, Object> peque() {
		Map<String, Object> cuerpo = new LinkedHashMap<>();
		cuerpo.put("nombre", "Ana Prueba");
		cuerpo.put("contacto", "612345678");
		cuerpo.put("quien", "peque");
		cuerpo.put("participante", "Leo Prueba");
		cuerpo.put("edad", 7);
		cuerpo.put("clase", "tkd-inf");
		cuerpo.put("aceptaResponsabilidad", true);
		cuerpo.put("versionTexto", 1);
		return cuerpo;
	}

	private static Map<String, Object> adulto() {
		Map<String, Object> cuerpo = new LinkedHashMap<>();
		cuerpo.put("nombre", "Eva Prueba");
		cuerpo.put("contacto", "eva-prueba@example.test");
		cuerpo.put("quien", "yo");
		cuerpo.put("participante", "No se guarda");
		cuerpo.put("clase", "pilates");
		cuerpo.put("aceptaResponsabilidad", true);
		cuerpo.put("versionTexto", 1);
		return cuerpo;
	}

	private static String contenido(MvcResult r) throws Exception {
		return r.getResponse().getContentAsString(StandardCharsets.UTF_8);
	}

	/** Una aceptación insertada a mano con esa hora (datos inventados con la marca «Purgazqx»). */
	private long fila(long organizacion, LocalDateTime aceptadaEn) {
		jdbc.update("""
				INSERT INTO aceptacion_clase_prueba (organizacion_id, nombre, contacto, quien, participante, edad, clase,
				  version_texto, aceptada_en)
				VALUES (?, 'Purgazqx', 'purgazqx@example.test', 'peque', 'Purgazqx hijo', 9, 'tkd-inf', 1, ?)""",
				organizacion, aceptadaEn);
		return jdbc.queryForObject("SELECT MAX(id) FROM aceptacion_clase_prueba WHERE organizacion_id = ?", Long.class,
				organizacion);
	}

	private List<Long> ids(long organizacion) {
		return jdbc.queryForList("SELECT id FROM aceptacion_clase_prueba WHERE organizacion_id = ? ORDER BY id",
				Long.class, organizacion);
	}

	private int contar(long organizacion) {
		return jdbc.queryForObject("SELECT COUNT(*) FROM aceptacion_clase_prueba WHERE organizacion_id = ?",
				Integer.class, organizacion);
	}
}
