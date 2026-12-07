package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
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
 * Aceptaciones de la clase gratis en el panel ({@code GET /api/clase-prueba/aceptaciones}) contra MySQL real:
 * <ul>
 * <li>solo las filas de la escuela activa de la sesión (dos escuelas con filas; también buscando por el N.º de una
 * fila de la otra), y solo para propietario y administrador;</li>
 * <li>orden: {@code aceptada_en} descendente y, a igualdad, {@code id} descendente; {@code page} desde 1 y
 * {@code size} acotado como el registro de acciones;</li>
 * <li>búsqueda en el servidor sin tildes ni mayúsculas (la collation de la tabla): de 1 a 4 cifras, con o sin «N.º»,
 * solo el N.º; si no, nombre, participante o contacto; con 5 cifras o más, también el contacto sin espacios. Los
 * comodines {@code %} y {@code _} se buscan tal cual;</li>
 * <li>{@code desde} y {@code hasta}: días de Madrid, los dos incluidos, también el día del cambio de hora;</li>
 * <li>la búsqueda no queda en la auditoría ni en el log.</li>
 * </ul>
 * Datos inventados.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@ExtendWith(OutputCaptureExtension.class)
class AceptacionesClasePruebaPanelIntegrationTest extends MySqlIntegrationTest {

	private static final String RUTA = "/api/clase-prueba/aceptaciones";

	@Autowired MockMvc mvc;
	@Autowired ObjectMapper json;
	@Autowired JdbcTemplate jdbc;
	@Autowired JwtService jwtService;
	@Autowired UsuarioRepository usuarios;
	@Autowired GrupoService grupoService;

	@MockitoBean JavaMailSender mailSender;

	EscuelaConSedesDePrueba e;
	EscuelaConSedesDePrueba otra;
	String tokenGestor;
	String tokenPropietario;
	String tokenGestorOtra;
	String tokenResponsable;
	String tokenProfesor;
	String tokenFamilia;

	@BeforeAll
	void preparar() {
		e = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-acept-panel");
		otra = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-acept-panel-otra");
		e.crearResponsablesSolos(usuarios);
		long propietario = e.cuenta(usuarios, "propietario-acept");
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, 'PROPIETARIO')",
				propietario, e.org);
		long profesor = e.cuenta(usuarios, "profesor-acept");
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, 'PROFESOR')", profesor,
				e.org);
		tokenGestor = e.token(jwtService, usuarios, e.gestor);
		tokenPropietario = e.token(jwtService, usuarios, propietario);
		tokenGestorOtra = otra.token(jwtService, usuarios, otra.gestor);
		tokenResponsable = e.token(jwtService, usuarios, e.respSoloA);
		tokenProfesor = e.token(jwtService, usuarios, profesor);
		tokenFamilia = e.token(jwtService, usuarios, e.respA);
	}

	@BeforeEach
	void limpiar() {
		jdbc.update("DELETE FROM aceptacion_clase_prueba WHERE organizacion_id IN (?, ?)", e.org, otra.org);
	}

	@AfterEach
	void sinFugas() {
		assertNull(TenantContext.get(), "El test dejó una organización fijada en el hilo");
	}

	// ------------------------------------------------------------------ permisos y aislamiento

	@Test
	void soloLasDeLaEscuelaActiva() throws Exception {
		long a1 = fila(e.org, "Ana Uno", "611111111", LocalDateTime.of(2027, 3, 1, 10, 0));
		long a2 = fila(e.org, "Ana Dos", "611111112", LocalDateTime.of(2027, 3, 2, 10, 0));
		long b1 = fila(otra.org, "Berta Otra", "622222221", LocalDateTime.of(2027, 3, 3, 10, 0));

		assertEquals(List.of(a2, a1), numeros(listar(tokenGestor, Map.of())));
		assertEquals(List.of(a2, a1), numeros(listar(tokenPropietario, Map.of())));
		assertEquals(List.of(b1), numeros(listar(tokenGestorOtra, Map.of())));
		assertEquals(2, listar(tokenGestor, Map.of()).path("totalElements").asLong());

		// Ni por su N.º ni por su nombre o teléfono sale la fila de la otra escuela.
		assertEquals(List.of(), numeros(listar(tokenGestor, Map.of("texto", String.valueOf(b1)))));
		assertEquals(List.of(), numeros(listar(tokenGestor, Map.of("texto", "Berta"))));
		assertEquals(List.of(), numeros(listar(tokenGestor, Map.of("texto", "622222221"))));
		assertEquals(List.of(b1), numeros(listar(tokenGestorOtra, Map.of("texto", String.valueOf(b1)))));
	}

	@Test
	void sinGestion_403_yAnonimo_401() throws Exception {
		fila(e.org, "Ana Uno", "611111111", LocalDateTime.of(2027, 3, 1, 10, 0));

		assertEquals(401, peticion(null, Map.of()).getResponse().getStatus());
		for (String token : List.of(tokenResponsable, tokenProfesor, tokenFamilia)) {
			MvcResult r = peticion(token, Map.of());
			assertEquals(403, r.getResponse().getStatus(), contenido(r));
			assertFalse(contenido(r).contains("Ana Uno"));
		}
	}

	@Test
	void administradorDeLaEscuelaA_conLaEscuelaActivaB_nuncaRecibeLasFilasDeB() throws Exception {
		fila(e.org, "Ana Uno", "611111111", LocalDateTime.of(2027, 3, 1, 10, 0));
		fila(otra.org, "Berta Otra", "622222221", LocalDateTime.of(2027, 3, 3, 10, 0));
		// Un administrador de A sin membresía en B, con la escuela activa B en su sesión.
		String tokenGestorAEnB = otra.token(jwtService, usuarios, e.gestor);

		MvcResult r = peticion(tokenGestorAEnB, Map.of());

		int estado = r.getResponse().getStatus();
		assertTrue(estado == 401 || estado == 403, "Esperaba 401 o 403 y salió " + estado + ": " + contenido(r));
		assertFalse(contenido(r).contains("Berta Otra"));
	}

	// ------------------------------------------------------------------ orden y página

	@Test
	void ordenPorFechaYLuegoPorNumero_descendente() throws Exception {
		LocalDateTime misma = LocalDateTime.of(2027, 4, 10, 18, 0);
		long vieja = fila(e.org, "Vieja", "611000001", misma.minusDays(3));
		long x = fila(e.org, "Igual X", "611000002", misma);
		long y = fila(e.org, "Igual Y", "611000003", misma);
		long nueva = fila(e.org, "Nueva", "611000004", misma.plusSeconds(1));

		assertEquals(List.of(nueva, y, x, vieja), numeros(listar(tokenGestor, Map.of())));
	}

	@Test
	void pagina_desdeUno_ySizeAcotadoComoElRegistro() throws Exception {
		List<Long> ids = new ArrayList<>();
		for (int i = 0; i < 3; i++) {
			ids.add(fila(e.org, "Pag " + i, "61100000" + i, LocalDateTime.of(2027, 5, 1, 10, i)));
		}

		JsonNode segunda = listar(tokenGestor, Map.of("page", "2", "size", "2"));
		assertEquals(List.of(ids.get(0)), numeros(segunda));
		assertEquals(1, segunda.path("number").asInt());
		assertEquals(2, segunda.path("size").asInt());
		assertEquals(3, segunda.path("totalElements").asLong());
		assertEquals(2, segunda.path("totalPages").asInt());

		JsonNode cero = listar(tokenGestor, Map.of("page", "0", "size", "0"));
		assertEquals(0, cero.path("number").asInt(), "page < 1 es la primera");
		assertEquals(1, cero.path("size").asInt(), "size < 1 es 1");
		assertEquals(200, listar(tokenGestor, Map.of("size", "5000")).path("size").asInt(), "size máximo 200");
		assertEquals(25, listar(tokenGestor, Map.of()).path("size").asInt());
	}

	// ------------------------------------------------------------------ forma

	@Test
	void elemento_conLaFormaDelContrato_yLaHoraConElDesfaseDeMadrid() throws Exception {
		long invierno = fila(e.org, "Ana Pérez Ruiz", "688000898", "peque", "Lucía Pérez", 8, "tkd-inf",
				LocalDateTime.of(2027, 3, 15, 10, 30));
		long verano = fila(e.org, "Luis Gómez", "luis@example.test", "yo", null, null, null,
				LocalDateTime.of(2027, 7, 1, 9, 5, 7));

		JsonNode pagina = listar(tokenGestor, Map.of());
		assertEquals(json.readTree("""
				[
				  {"numero":%d,"aceptadaEn":"2027-07-01T09:05:07+02:00","nombre":"Luis Gómez",
				   "contacto":"luis@example.test","quien":"yo","participante":null,"edad":null,"clase":null,
				   "versionTexto":1},
				  {"numero":%d,"aceptadaEn":"2027-03-15T10:30:00+01:00","nombre":"Ana Pérez Ruiz",
				   "contacto":"688000898","quien":"peque","participante":"Lucía Pérez","edad":8,"clase":"tkd-inf",
				   "versionTexto":1}
				]""".formatted(verano, invierno)), pagina.path("content"));
	}

	// ------------------------------------------------------------------ búsqueda

	@Test
	void numero_conOSinPrefijo_soloPorNumero() throws Exception {
		long objetivo = fila(e.org, "Objetivo", "611222333", LocalDateTime.of(2027, 3, 1, 10, 0));
		assertTrue(objetivo <= 9999, "el N.º de prueba debe tener 4 cifras como mucho: " + objetivo);
		String n = String.valueOf(objetivo);
		String cuatro = String.format("%04d", objetivo);
		// Otra fila cuyo teléfono y nombre contienen esas cifras: con 1-4 cifras no sale.
		long telefono = fila(e.org, "Señuelo " + cuatro, "6" + cuatro + "0000", LocalDateTime.of(2027, 3, 2, 10, 0));

		for (String texto : List.of(n, cuatro, "N.º " + cuatro, "N.º" + n, "Nº " + n, "nº" + cuatro, "n.º " + n,
				"N." + n, "N " + cuatro, "n" + n, " " + n + " ", "N . º " + cuatro)) {
			assertEquals(List.of(objetivo), numeros(listar(tokenGestor, Map.of("texto", texto))), texto);
		}
		// Con cinco cifras o más ya no es un N.º: el teléfono.
		assertEquals(List.of(telefono), numeros(listar(tokenGestor, Map.of("texto", "6" + cuatro))));
	}

	@Test
	void nombreYParticipante_sinTildesNiMayusculas() throws Exception {
		long ana = fila(e.org, "Ana Pérez Ruiz", "611000001", "yo", null, null, "tkd", LocalDateTime.of(2027, 3, 1, 10, 0));
		long peque = fila(e.org, "Marta Gil", "611000002", "peque", "Lucía Gómez", 6, "tkd-inf",
				LocalDateTime.of(2027, 3, 2, 10, 0));
		fila(e.org, "Otro Nombre", "611000003", LocalDateTime.of(2027, 3, 3, 10, 0));

		for (String texto : List.of("perez", "PÉREZ", "Pérez", "ana pérez", "ANA PEREZ RUIZ", "rUiZ")) {
			assertEquals(List.of(ana), numeros(listar(tokenGestor, Map.of("texto", texto))), texto);
		}
		for (String texto : List.of("lucia", "LUCÍA", "lucía gómez", "gomez")) {
			assertEquals(List.of(peque), numeros(listar(tokenGestor, Map.of("texto", texto))), texto);
		}
		assertEquals(List.of(), numeros(listar(tokenGestor, Map.of("texto", "inexistente"))));
	}

	@Test
	void contacto_correoYTelefonoConEspacios() throws Exception {
		long telefono = fila(e.org, "Tel", "688000898", LocalDateTime.of(2027, 3, 1, 10, 0));
		long correo = fila(e.org, "Mail", "Familia.Prueba@Example.test", LocalDateTime.of(2027, 3, 2, 10, 0));
		// Un contacto guardado con espacios también se encuentra escribiéndolo sin ellos.
		long conEspacios = fila(e.org, "Esp", "677 111 222", LocalDateTime.of(2027, 3, 3, 10, 0));

		for (String texto : List.of("688000898", "688 000 898", "688 00 08 98", "00089", "000 89", "68800")) {
			assertEquals(List.of(telefono), numeros(listar(tokenGestor, Map.of("texto", texto))), texto);
		}
		for (String texto : List.of("familia.prueba", "EXAMPLE.TEST", "prueba@example")) {
			assertEquals(List.of(correo), numeros(listar(tokenGestor, Map.of("texto", texto))), texto);
		}
		for (String texto : List.of("677111222", "677 111 222", "11122")) {
			assertEquals(List.of(conEspacios), numeros(listar(tokenGestor, Map.of("texto", texto))), texto);
		}
		// Cuatro cifras de un teléfono no lo buscan: son un N.º.
		assertFalse(numeros(listar(tokenGestor, Map.of("texto", "0898"))).contains(telefono));
	}

	@Test
	void comodines_seBuscanTalCual() throws Exception {
		long porciento = fila(e.org, "Ana 100% Prueba", "611000001", LocalDateTime.of(2027, 3, 1, 10, 0));
		long guion = fila(e.org, "Ana_Bajo", "611000002", LocalDateTime.of(2027, 3, 2, 10, 0));
		long barra = fila(e.org, "Ana \\ Barra", "611000003", LocalDateTime.of(2027, 3, 3, 10, 0));
		long exclamacion = fila(e.org, "¡Ana!", "611000004", LocalDateTime.of(2027, 3, 4, 10, 0));
		fila(e.org, "Ana Normal", "611000005", LocalDateTime.of(2027, 3, 5, 10, 0));

		assertEquals(List.of(porciento), numeros(listar(tokenGestor, Map.of("texto", "%"))));
		assertEquals(List.of(guion), numeros(listar(tokenGestor, Map.of("texto", "_"))));
		assertEquals(List.of(guion), numeros(listar(tokenGestor, Map.of("texto", "a_b"))));
		assertEquals(List.of(barra), numeros(listar(tokenGestor, Map.of("texto", "\\"))));
		assertEquals(List.of(exclamacion), numeros(listar(tokenGestor, Map.of("texto", "!"))));
		assertEquals(5, numeros(listar(tokenGestor, Map.of("texto", "ana"))).size());
	}

	@Test
	void textoEnBlanco_sinBusqueda() throws Exception {
		fila(e.org, "Uno", "611000001", LocalDateTime.of(2027, 3, 1, 10, 0));
		fila(e.org, "Dos", "611000002", LocalDateTime.of(2027, 3, 2, 10, 0));

		assertEquals(2, numeros(listar(tokenGestor, Map.of("texto", "   "))).size());
	}

	// ------------------------------------------------------------------ fechas

	/** 28/03/2027: en Madrid se pasa de 02:00 a 03:00. Los días son locales e inclusivos. */
	@Test
	void desdeHasta_diasDeMadrid_inclusivos_conCambioDeHora() throws Exception {
		long antes = fila(e.org, "Antes", "611000001", LocalDateTime.of(2027, 3, 27, 23, 59, 59));
		long primera = fila(e.org, "Primera", "611000002", LocalDateTime.of(2027, 3, 28, 0, 0, 0));
		long trasElCambio = fila(e.org, "Tras", "611000003", LocalDateTime.of(2027, 3, 28, 3, 30, 0));
		long ultima = fila(e.org, "Ultima", "611000004", LocalDateTime.of(2027, 3, 28, 23, 59, 59));
		long despues = fila(e.org, "Despues", "611000005", LocalDateTime.of(2027, 3, 29, 0, 0, 0));

		assertEquals(List.of(ultima, trasElCambio, primera),
				numeros(listar(tokenGestor, Map.of("desde", "2027-03-28", "hasta", "2027-03-28"))));
		assertEquals(List.of(despues, ultima, trasElCambio, primera),
				numeros(listar(tokenGestor, Map.of("desde", "2027-03-28"))));
		assertEquals(List.of(antes), numeros(listar(tokenGestor, Map.of("hasta", "2027-03-27"))));
		assertEquals(List.of(ultima, trasElCambio, primera, antes),
				numeros(listar(tokenGestor, Map.of("desde", "2027-03-27", "hasta", "2027-03-28"))));
		// El desfase de cada una, el suyo.
		JsonNode dia = listar(tokenGestor, Map.of("desde", "2027-03-27", "hasta", "2027-03-28"));
		assertEquals("2027-03-28T03:30:00+02:00", dia.path("content").get(1).path("aceptadaEn").asText());
		assertEquals("2027-03-28T00:00:00+01:00", dia.path("content").get(2).path("aceptadaEn").asText());
		// Fechas y búsqueda a la vez.
		assertEquals(List.of(trasElCambio), numeros(listar(tokenGestor,
				Map.of("desde", "2027-03-28", "hasta", "2027-03-28", "texto", "tras"))));
	}

	@Test
	void rangoCruzado_400() throws Exception {
		MvcResult r = peticion(tokenGestor, Map.of("desde", "2027-03-29", "hasta", "2027-03-28"));
		assertEquals(400, r.getResponse().getStatus(), contenido(r));
	}

	// ------------------------------------------------------------------ sin datos personales

	@Test
	void laBusqueda_noQuedaEnLaAuditoriaNiEnElLog(CapturedOutput salida) throws Exception {
		fila(e.org, "Ana Pérez Ruiz", "688000898", "peque", "Lucía Pérez", 8, "tkd-inf",
				LocalDateTime.of(2027, 3, 15, 10, 30));
		long antes = jdbc.queryForObject("SELECT COALESCE(MAX(id), 0) FROM auditoria_evento", Long.class);

		listar(tokenGestor, Map.of("texto", "Lucía Pérez", "desde", "2027-03-01"));
		listar(tokenGestor, Map.of("texto", "688 000 898"));
		assertEquals(403, peticion(tokenResponsable, Map.of("texto", "Lucía Pérez")).getResponse().getStatus());

		List<Map<String, Object>> filas = jdbc.queryForList("""
				SELECT endpoint, query_params_json, payload_json FROM auditoria_evento
				WHERE id > ? AND endpoint LIKE '/api/clase-prueba/%' ORDER BY id""", antes);
		assertEquals(3, filas.size(), filas.toString());
		for (Map<String, Object> fila : filas) {
			String parametros = String.valueOf(fila.get("query_params_json"));
			assertFalse(parametros.contains("Luc") || parametros.contains("688") || parametros.contains("rez"),
					parametros);
			assertTrue(parametros.contains("[redactado]"), parametros);
		}
		assertTrue(String.valueOf(filas.get(0).get("query_params_json")).contains("2027-03-01"),
				"las fechas sí se guardan");
		assertFalse(salida.getAll().contains("Lucía"), "nombre en el log");
		assertFalse(salida.getAll().contains("688 000 898"), "teléfono en el log");
		assertFalse(salida.getAll().contains("688000898"), "teléfono en el log");
	}

	// ------------------------------------------------------------------ utilidades

	private long fila(long organizacion, String nombre, String contacto, LocalDateTime aceptadaEn) {
		return fila(organizacion, nombre, contacto, "yo", null, null, "tkd", aceptadaEn);
	}

	private long fila(long organizacion, String nombre, String contacto, String quien, String participante,
			Integer edad, String clase, LocalDateTime aceptadaEn) {
		jdbc.update("""
				INSERT INTO aceptacion_clase_prueba (organizacion_id, nombre, contacto, quien, participante, edad, clase,
				  version_texto, aceptada_en)
				VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)""", organizacion, nombre, contacto, quien, participante, edad, clase,
				aceptadaEn);
		return jdbc.queryForObject("SELECT MAX(id) FROM aceptacion_clase_prueba WHERE organizacion_id = ?", Long.class,
				organizacion);
	}

	private JsonNode listar(String token, Map<String, String> parametros) throws Exception {
		MvcResult r = peticion(token, parametros);
		assertEquals(200, r.getResponse().getStatus(), contenido(r));
		return json.readTree(contenido(r));
	}

	private MvcResult peticion(String token, Map<String, String> parametros) throws Exception {
		MockHttpServletRequestBuilder peticion = get(RUTA);
		for (Map.Entry<String, String> p : new LinkedHashMap<>(parametros).entrySet()) {
			peticion = peticion.param(p.getKey(), p.getValue());
		}
		return mvc.perform(token == null ? peticion : peticion.cookie(new Cookie("jwt", token))).andReturn();
	}

	private static List<Long> numeros(JsonNode pagina) {
		List<Long> numeros = new ArrayList<>();
		pagina.path("content").forEach(n -> numeros.add(n.path("numero").asLong()));
		return numeros;
	}

	private static String contenido(MvcResult r) throws Exception {
		return r.getResponse().getContentAsString(StandardCharsets.UTF_8);
	}
}
