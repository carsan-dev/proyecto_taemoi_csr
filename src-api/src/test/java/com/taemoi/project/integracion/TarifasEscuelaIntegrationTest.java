package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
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
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.taemoi.project.entities.AuthProvider;
import com.taemoi.project.entities.Usuario;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.EmailService;
import com.taemoi.project.services.JwtService;
import com.taemoi.project.services.TarifasEscuelaService;

import jakarta.servlet.http.Cookie;

/**
 * Escuela › Tarifas (catálogo común de deportes, PR-C; d595, estados 12-15 del boceto): {@code GET/PUT /api/admin/tarifas}
 * por HTTP real contra MySQL. Lista por deporte que imparte la escuela; poner precio y activar; activar sin precio
 * rechazado; Padres e hijos con dos precios; 0 vale; cambiar el precio o desactivar NO toca la cuota guardada de ningún
 * alumno; nada cambia en otra escuela; solo el propietario; Moiskimdo, sin cambios al reenviar lo que lee.
 *
 * <p>Cada prueba usa deportes propios del molde (creados por la API de plataforma y activados en dos escuelas
 * sintéticas) y tarifas insertadas a mano (activar un deporte no crea tarifas, d581). Datos inventados.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class TarifasEscuelaIntegrationTest extends MySqlIntegrationTest {

	private static final long ORG1 = 1L;
	private static final String CLAVE = "Clave-Segura-123";
	private static final String RUTA = TarifasEscuelaService.RUTA;

	@Autowired MockMvc mvc;
	@Autowired ObjectMapper json;
	@Autowired JdbcTemplate jdbc;
	@Autowired JwtService jwtService;
	@Autowired UsuarioRepository usuarios;
	@Autowired PasswordEncoder encoder;

	@MockitoBean EmailService email;

	final String marca = UUID.randomUUID().toString().substring(0, 8);
	final List<Long> deportesCreados = new ArrayList<>();
	Cookie superadmin;

	@BeforeAll
	void preparar() throws Exception {
		Usuario admin = crearCuenta("it-tarifas-superadmin-" + marca + "@example.test");
		assertEquals(1, jdbc.update("UPDATE usuario SET es_admin_plataforma = TRUE WHERE id = ?", admin.getId()));
		superadmin = new Cookie("jwt", login(admin.getEmail()));
	}

	@AfterAll
	void retirarDeportesDePrueba() {
		for (Long id : deportesCreados) {
			jdbc.update("UPDATE deporte SET activo = FALSE WHERE id = ?", id);
		}
	}

	@AfterEach
	void sinFugaDeOrganizacion() {
		assertNull(TenantContext.get(), "El test dejó una organización fijada en el hilo");
	}

	// ------------------------------------------------------------------ lectura

	@Test
	void lectura_porDeporteQueImparte_enOrden_conAlumnosActivos() throws Exception {
		Escenario e = escenario("lectura");
		JsonNode lista = leer(e.dueno, get(RUTA), 200);
		// Solo los deportes que imparte A, por orden; ni la tarifa sin deporte ni las de B.
		assertEquals(List.of(e.codigo, e.codigoSinGrados), textos(lista, "deporteCodigo"));
		JsonNode deporte = lista.get(0);
		assertEquals("IT Tarifas lectura " + marca, deporte.get("deporteNombre").asText());
		JsonNode tarifas = deporte.get("tarifas");
		assertEquals(List.of("INFANTIL", "ADULTO", "PADRES_HIJOS"), textos(tarifas, "codigo"));
		assertEquals(List.of("OTRO"), textos(lista.get(1).get("tarifas"), "codigo"));

		Set<String> campos = new TreeSet<>();
		tarifas.get(0).fieldNames().forEachRemaining(campos::add);
		assertEquals(new TreeSet<>(List.of("id", "codigo", "nombre", "importe", "importePadre", "importeHijo", "porRol",
				"activa", "alumnos")), campos);
		campos.clear();
		deporte.fieldNames().forEachRemaining(campos::add);
		assertEquals(new TreeSet<>(List.of("deporteCodigo", "deporteNombre", "tarifas")), campos);

		JsonNode infantil = tarifas.get(0);
		assertEquals(e.infantil, infantil.get("id").asLong());
		assertEquals("Infantil", infantil.get("nombre").asText());
		assertImporte("28.00", infantil.get("importe"));
		assertTrue(infantil.get("importePadre").isNull());
		assertTrue(infantil.get("activa").asBoolean());
		assertFalse(infantil.get("porRol").asBoolean());
		assertEquals(2, infantil.get("alumnos").asInt(), "2 inscripciones activas; ni la de baja ni la de un alumno de baja");

		JsonNode adulto = tarifas.get(1);
		assertTrue(adulto.get("importe").isNull(), "sin precio");
		assertFalse(adulto.get("activa").asBoolean());
		assertEquals(0, adulto.get("alumnos").asInt());

		JsonNode padres = tarifas.get(2);
		assertTrue(padres.get("porRol").asBoolean(), "PADRES_HIJOS es por rol aunque aún no tenga precios");
		assertTrue(padres.get("importePadre").isNull());
		assertTrue(padres.get("importeHijo").isNull());
	}

	// ------------------------------------------------------------------ guardar

	@Test
	void guardar_precioYActivar_soloEnEsaEscuela_conRegistro_yLaCuotaDeLosAlumnosNoCambia() throws Exception {
		Escenario e = escenario("guardar");
		String cuotas = huellaInscripciones(e.a);
		String otra = huellaTarifas(e.b) + huellaInscripciones(e.b);

		ArrayNode cuerpo = lista(tarifa(e.adulto, "30.5", null, null, true), tarifa(e.infantil, "32", null, null, true));
		JsonNode respuesta = leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON).content(cuerpo.toString()),
				200);
		assertEquals(List.of(e.codigo, e.codigoSinGrados), textos(respuesta, "deporteCodigo"), "la lista completa");
		JsonNode adulto = buscar(respuesta, e.adulto);
		assertImporte("30.50", adulto.get("importe"));
		assertTrue(adulto.get("activa").asBoolean());
		assertImporte("32.00", buscar(respuesta, e.infantil).get("importe"));
		assertEquals(2, buscar(respuesta, e.infantil).get("alumnos").asInt());

		assertEquals(0, new BigDecimal("30.50").compareTo(
				jdbc.queryForObject("SELECT importe FROM tarifa WHERE id = ?", BigDecimal.class, e.adulto)));
		assertEquals(Boolean.TRUE, jdbc.queryForObject("SELECT activa FROM tarifa WHERE id = ?", Boolean.class, e.adulto));
		// La cuota la guarda cada alumno: subir el precio no la toca (28 y la personalizada de 20 siguen igual).
		assertEquals(cuotas, huellaInscripciones(e.a));
		assertEquals(List.of(20.0, 28.0, 28.0, 28.0), jdbc.queryForList(
				"SELECT cuantia_tarifa FROM alumno_deporte WHERE organizacion_id = ? ORDER BY cuantia_tarifa", Double.class,
				e.a));
		assertEquals(otra, huellaTarifas(e.b) + huellaInscripciones(e.b), "la otra escuela no cambia");

		List<String> registro = jdbc.queryForList("""
				SELECT CONCAT(modulo, ' ', resumen) FROM auditoria_evento
				WHERE organizacion_id = ? AND modulo = 'tarifas' ORDER BY id""", String.class, e.a);
		assertEquals(List.of(
				"tarifas TARIFA CONFIGURADA tarifa=#" + e.adulto + " importe=sin precio->30.50 activa=NO->SI",
				"tarifas TARIFA CONFIGURADA tarifa=#" + e.infantil + " importe=28.00->32.00"), registro);

		// Lo mismo otra vez (la pantalla reenvía lo que lee): nada cambia ni se registra.
		String antes = huellaTarifas(e.a);
		leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON).content(cuerpo.toString()), 200);
		assertEquals(antes, huellaTarifas(e.a));
		assertEquals(2, eventosDeTarifas(e.a));
	}

	@Test
	void ceroEsUnPrecioValido() throws Exception {
		Escenario e = escenario("cero");
		JsonNode respuesta = leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON)
				.content(lista(tarifa(e.adulto, "0", null, null, true)).toString()), 200);
		assertImporte("0.00", buscar(respuesta, e.adulto).get("importe"));
		assertTrue(buscar(respuesta, e.adulto).get("activa").asBoolean());
		assertEquals(0, BigDecimal.ZERO.compareTo(
				jdbc.queryForObject("SELECT importe FROM tarifa WHERE id = ?", BigDecimal.class, e.adulto)));
	}

	@Test
	void activarSinPrecio_yDemasErrores_400EnJsonUtf8ConLaTarifa_yNadaCambia() throws Exception {
		Escenario e = escenario("errores");
		String antes = huellaTarifas(e.a) + huellaTarifas(e.b) + huellaInscripciones(e.a);
		ObjectNode bueno = tarifa(e.infantil, "35", null, null, true);

		// Activar sin precio, con un cambio bueno delante: 400, con el mensaje en UTF-8, el id y el código.
		MvcResult r = mvc.perform(put(RUTA).cookie(e.dueno).contentType(MediaType.APPLICATION_JSON)
				.content(lista(bueno, tarifa(e.adulto, null, null, null, true)).toString())).andReturn();
		assertEquals(400, r.getResponse().getStatus());
		assertTrue(MediaType.APPLICATION_JSON.isCompatibleWith(MediaType.parseMediaType(r.getResponse().getContentType())),
				r.getResponse().getContentType());
		JsonNode error = json.readTree(new String(r.getResponse().getContentAsByteArray(), StandardCharsets.UTF_8));
		assertEquals("Pon un precio para activar la tarifa «Adulto».", error.get("mensaje").asText());
		assertEquals(e.adulto, error.get("id").asLong());
		assertEquals("ADULTO", error.get("codigo").asText());
		assertEquals(antes, huellaTarifas(e.a) + huellaTarifas(e.b) + huellaInscripciones(e.a), "todo o nada");

		ObjectNode sinActiva = tarifa(e.adulto, "10", null, null, true);
		sinActiva.remove("activa");
		List<ArrayNode> malos = List.of(
				lista(),
				lista(bueno, tarifa(e.adulto, "-1", null, null, false)),
				lista(bueno, tarifa(e.adulto, "10.005", null, null, false)),
				lista(bueno, tarifa(e.adulto, "1000000", null, null, false)),
				lista(bueno, tarifa(e.infantil, "36", null, null, true)),
				lista(bueno, sinActiva),
				lista(bueno, tarifa(null, "10", null, null, false)),
				// Una tarifa que no es por rol no admite precios de padre o hijo.
				lista(bueno, tarifa(e.adulto, "10", "12", null, false)),
				// Vaciar el precio de una tarifa activa.
				lista(tarifa(e.infantil, null, null, null, true)));
		for (ArrayNode malo : malos) {
			MvcResult res = mvc.perform(put(RUTA).cookie(e.dueno).contentType(MediaType.APPLICATION_JSON)
					.content(malo.toString())).andReturn();
			String texto = new String(res.getResponse().getContentAsByteArray(), StandardCharsets.UTF_8);
			assertEquals(400, res.getResponse().getStatus(), malo + " → " + texto);
			assertFalse(json.readTree(texto).get("mensaje").asText().isBlank(), malo.toString());
			assertEquals(antes, huellaTarifas(e.a) + huellaTarifas(e.b) + huellaInscripciones(e.a), malo.toString());
		}
		for (String ilegible : List.of("{", "[{\"id\":1,\"importe\":\"caro\",\"activa\":true}]")) {
			MvcResult res = mvc.perform(put(RUTA).cookie(e.dueno).contentType(MediaType.APPLICATION_JSON).content(ilegible))
					.andReturn();
			assertEquals(400, res.getResponse().getStatus(), ilegible);
			assertEquals("El cuerpo de la petición no es válido.", json.readTree(new String(
					res.getResponse().getContentAsByteArray(), StandardCharsets.UTF_8)).get("mensaje").asText());
		}
		assertEquals(antes, huellaTarifas(e.a) + huellaTarifas(e.b) + huellaInscripciones(e.a));
		assertEquals(0, eventosDeTarifas(e.a));
	}

	@Test
	void padresEHijos_activarExigeLosDosPrecios_yElImporteGeneralNoCambia() throws Exception {
		Escenario e = escenario("rol");
		// Solo el del padre: 400 con el texto del boceto.
		JsonNode error = leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON)
				.content(lista(tarifa(e.padresHijos, null, "28", null, true)).toString()), 400);
		assertEquals("Pon los dos precios para activar la tarifa «Padres e Hijos».", error.get("mensaje").asText());
		assertEquals("PADRES_HIJOS", error.get("codigo").asText());

		// Los dos: 200. El importe general que mande la pantalla se ignora (sigue sin precio, como lo creó el alta).
		JsonNode padres = buscar(leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON)
				.content(lista(tarifa(e.padresHijos, "99", "28", "26.5", true)).toString()), 200), e.padresHijos);
		assertTrue(padres.get("porRol").asBoolean());
		assertImporte("28.00", padres.get("importePadre"));
		assertImporte("26.50", padres.get("importeHijo"));
		assertTrue(padres.get("importe").isNull(), "el general no se toca");
		assertTrue(padres.get("activa").asBoolean());
		assertEquals(List.of("null", "28.00", "26.50"), jdbc.query(
				"SELECT importe, importe_adulto, importe_menor FROM tarifa WHERE id = ?",
				(rs, n) -> List.of(String.valueOf(rs.getBigDecimal(1)), String.valueOf(rs.getBigDecimal(2)),
						String.valueOf(rs.getBigDecimal(3))), e.padresHijos).get(0));

		// Como Moiskimdo: general 0,00 con 28/26 por rol. Cambiar el del hijo deja el general en 0,00.
		jdbc.update("UPDATE tarifa SET importe = 0.00, importe_adulto = 28.00, importe_menor = 26.00 WHERE id = ?",
				e.padresHijos);
		padres = buscar(leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON)
				.content(lista(tarifa(e.padresHijos, null, "28", "27", true)).toString()), 200), e.padresHijos);
		assertImporte("0.00", padres.get("importe"));
		assertImporte("27.00", padres.get("importeHijo"));
		assertEquals(0, BigDecimal.ZERO.compareTo(
				jdbc.queryForObject("SELECT importe FROM tarifa WHERE id = ?", BigDecimal.class, e.padresHijos)));
		// El 0 vale también por rol.
		leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON)
				.content(lista(tarifa(e.padresHijos, null, "0", "0", true)).toString()), 200);
	}

	@Test
	void desactivarUnaTarifaEnUso_seConservaEnSusAlumnos() throws Exception {
		Escenario e = escenario("desactivar");
		String cuotas = huellaInscripciones(e.a);
		JsonNode infantil = buscar(leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON)
				.content(lista(tarifa(e.infantil, "28", null, null, false)).toString()), 200), e.infantil);
		assertFalse(infantil.get("activa").asBoolean());
		assertEquals(2, infantil.get("alumnos").asInt(), "la siguen teniendo");
		assertEquals(cuotas, huellaInscripciones(e.a), "ni tarifa ni cuota de los alumnos cambian");
		assertEquals(4, contar("SELECT COUNT(*) FROM alumno_deporte WHERE tarifa_id = ?", e.infantil));
	}

	@Test
	void aislamiento_laTarifaDeOtraEscuelaOSinDeporte_404YNadaCambia() throws Exception {
		Escenario e = escenario("aislamiento");
		String antes = huellaTarifas(e.a) + huellaTarifas(e.b);
		for (long ajena : List.of(e.tarifaDeB, e.sinDeporte, Long.MAX_VALUE)) {
			JsonNode error = leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON)
					.content(lista(tarifa(e.adulto, "10", null, null, true), tarifa(ajena, "1", null, null, false))
							.toString()), 404);
			assertEquals(TarifasEscuelaService.TARIFA_AJENA, error.get("mensaje").asText());
			assertEquals(antes, huellaTarifas(e.a) + huellaTarifas(e.b));
		}
	}

	// ------------------------------------------------------------------ permisos

	@Test
	void soloElPropietario_gestorYPlataforma403_sinSesion401() throws Exception {
		Escenario e = escenario("permisos");
		Usuario gestor = crearCuenta("it-tarifas-gestor-" + marca + "@example.test");
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, 'ADMINISTRADOR')",
				gestor.getId(), e.a);
		Cookie cookieGestor = new Cookie("jwt", jwtService.generateToken(gestor, 600_000, e.a));
		String cuerpo = lista(tarifa(e.adulto, "10", null, null, true)).toString();
		String antes = huellaTarifas(e.a);
		for (Cookie sinPermiso : List.of(cookieGestor, superadmin)) {
			assertEquals(403, mvc.perform(get(RUTA).cookie(sinPermiso)).andReturn().getResponse().getStatus());
			assertEquals(403, mvc.perform(put(RUTA).cookie(sinPermiso).contentType(MediaType.APPLICATION_JSON)
					.content(cuerpo)).andReturn().getResponse().getStatus());
		}
		assertEquals(401, mvc.perform(get(RUTA)).andReturn().getResponse().getStatus());
		assertEquals(401, mvc.perform(put(RUTA).contentType(MediaType.APPLICATION_JSON).content(cuerpo)).andReturn()
				.getResponse().getStatus());
		assertEquals(antes, huellaTarifas(e.a));
	}

	// ------------------------------------------------------------------ Moiskimdo

	@Test
	void moiskimdo_padresEHijosPorRol_yReenviarLoLeidoNoCambiaNada() throws Exception {
		Usuario dueno = crearCuenta("it-tarifas-org1-" + marca + "@example.test");
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, 'PROPIETARIO')", dueno.getId(),
				ORG1);
		Cookie cookie = new Cookie("jwt", jwtService.generateToken(dueno, 600_000, ORG1));
		JsonNode lista = leer(cookie, get(RUTA), 200);
		JsonNode padres = null;
		ArrayNode todas = json.createArrayNode();
		for (JsonNode deporte : lista) {
			for (JsonNode t : deporte.get("tarifas")) {
				if ("PADRES_HIJOS".equals(t.get("codigo").asText())) {
					padres = t;
				}
				ObjectNode copia = json.createObjectNode();
				copia.set("id", t.get("id"));
				copia.set("importe", t.get("importe"));
				copia.set("importePadre", t.get("importePadre"));
				copia.set("importeHijo", t.get("importeHijo"));
				copia.set("activa", t.get("activa"));
				todas.add(copia);
			}
		}
		assertTrue(padres != null, "Moiskimdo tiene Padres e hijos en taekwondo");
		assertTrue(padres.get("porRol").asBoolean());
		assertFalse(padres.get("importePadre").isNull());
		assertFalse(padres.get("importeHijo").isNull());
		assertImporte(jdbc.queryForObject("SELECT importe FROM tarifa WHERE organizacion_id = 1 AND codigo = 'PADRES_HIJOS'",
				BigDecimal.class).toPlainString(), padres.get("importe"));

		String antes = huellaTarifas(ORG1) + huellaInscripciones(ORG1);
		long eventos = eventosDeTarifas(ORG1);
		leer(cookie, put(RUTA).contentType(MediaType.APPLICATION_JSON).content(todas.toString()), 200);
		assertEquals(antes, huellaTarifas(ORG1) + huellaInscripciones(ORG1), "nada cambia en Moiskimdo");
		assertEquals(eventos, eventosDeTarifas(ORG1), "ni se registra");
	}

	// ------------------------------------------------------------------ apoyo

	/**
	 * Escuela A (con propietario) que imparte un deporte con grados y otro sin grados, y escuela B con el primero.
	 * Tarifas de A: INFANTIL (28, activa, 2 alumnos activos), ADULTO y PADRES_HIJOS (sin precio, desactivadas) del
	 * primero, la del segundo (sin precio) y una sin deporte. B: ADULTO (25, activa).
	 */
	private record Escenario(long a, long b, String codigo, String codigoSinGrados, Cookie dueno, long infantil,
			long adulto, long padresHijos, long sinDeporte, long tarifaDeB) {
	}

	private Escenario escenario(String sufijo) throws Exception {
		long conGrados = crearDeporte("IT Tarifas " + sufijo + " " + marca, true);
		long sinGrados = crearDeporte("IT Tarifas sin grados " + sufijo + " " + marca, false);
		long a = escuela(sufijo + "-a");
		long b = escuela(sufijo + "-b");
		leer(superadmin, post(rutaEscuela(a, conGrados)), 201);
		leer(superadmin, post(rutaEscuela(a, sinGrados)), 201);
		leer(superadmin, post(rutaEscuela(b, conGrados)), 201);
		String codigo = jdbc.queryForObject("SELECT codigo FROM deporte WHERE id = ?", String.class, conGrados);
		String codigoSinGrados = jdbc.queryForObject("SELECT codigo FROM deporte WHERE id = ?", String.class, sinGrados);
		long dA = disciplina(a, conGrados);
		long dA2 = disciplina(a, sinGrados);
		long dB = disciplina(b, conGrados);

		long infantil = crearTarifa(a, dA, "INFANTIL", "Infantil", "28.00", null, null, true, 1);
		long adulto = crearTarifa(a, dA, "ADULTO", "Adulto", null, null, null, false, 2);
		long padresHijos = crearTarifa(a, dA, "PADRES_HIJOS", "Padres e Hijos", null, null, null, false, 3);
		crearTarifa(a, dA2, "OTRO", "Otro deporte", null, null, null, false, 4);
		long sinDeporte = crearTarifa(a, null, "SUELTA", "Suelta", "5.00", null, null, false, 5);
		long tarifaDeB = crearTarifa(b, dB, "ADULTO", "Adulto", "25.00", null, null, true, 1);

		// Inscripciones con INFANTIL: dos activas (28 y una personalizada de 20), una de baja y una de un alumno de baja.
		inscribir(a, dA, infantil, 28.0, true, true);
		inscribir(a, dA, infantil, 20.0, true, true);
		inscribir(a, dA, infantil, 28.0, false, true);
		inscribir(a, dA, infantil, 28.0, true, false);
		inscribir(b, dB, tarifaDeB, 25.0, true, true);

		Usuario dueno = crearCuenta("it-tarifas-" + sufijo + "-" + marca + "@example.test");
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, 'PROPIETARIO')", dueno.getId(),
				a);
		return new Escenario(a, b, codigo, codigoSinGrados, new Cookie("jwt", jwtService.generateToken(dueno, 600_000, a)),
				infantil, adulto, padresHijos, sinDeporte, tarifaDeB);
	}

	private long disciplina(long escuela, long deporte) {
		return jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ? AND deporte_id = ?", Long.class,
				escuela, deporte);
	}

	private long crearTarifa(long escuela, Long disciplina, String codigo, String nombre, String importe,
			String importeAdulto, String importeMenor, boolean activa, int orden) {
		jdbc.update("""
				INSERT INTO tarifa (organizacion_id, disciplina_id, codigo, nombre, importe, importe_adulto, importe_menor,
				  activa, orden)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""", escuela, disciplina, codigo, nombre,
				importe == null ? null : new BigDecimal(importe), importeAdulto == null ? null : new BigDecimal(importeAdulto),
				importeMenor == null ? null : new BigDecimal(importeMenor), activa, orden);
		return jdbc.queryForObject("SELECT id FROM tarifa WHERE organizacion_id = ? AND codigo = ?", Long.class, escuela,
				codigo);
	}

	/** Un alumno (activo o de baja) con una inscripción (activa o no) en la disciplina, con tarifa y cuota. */
	private void inscribir(long escuela, long disciplina, long tarifa, double cuota, boolean inscripcionActiva,
			boolean alumnoActivo) {
		int expediente = (int) (Math.abs(UUID.randomUUID().getMostSignificantBits()) % 1_000_000_000);
		jdbc.update("""
				INSERT INTO alumno (activo, apellidos, autorizacion_web, direccion, fecha_nacimiento, nombre,
				  numero_expediente, telefono, tiene_derecho_examen, organizacion_id)
				VALUES (?, 'PRUEBA', 1, 'Calle 1', '2018-01-01', 'IT tarifas', ?, '600000000', 0, ?)""", alumnoActivo,
				expediente, escuela);
		long alumno = jdbc.queryForObject("SELECT id FROM alumno WHERE numero_expediente = ? AND organizacion_id = ?",
				Long.class, expediente, escuela);
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, apto_quitado_a_mano, medias_rallas, alumno_id,
				  competidor, principal, tiene_licencia, organizacion_id, fecha_alta, fecha_alta_inicial, disciplina_id,
				  tarifa_id, cuantia_tarifa, rol_familiar)
				VALUES (?, 0, FALSE, 0, ?, 0, 1, 0, ?, '2024-09-01', '2024-09-01', ?, ?, ?, 'NINGUNO')""",
				inscripcionActiva, alumno, escuela, disciplina, tarifa, cuota);
	}

	/** Un deporte nuevo del molde, con un grado si {@code conGrados}. */
	private long crearDeporte(String nombre, boolean conGrados) throws Exception {
		ObjectNode f = json.createObjectNode();
		f.put("nombre", nombre);
		f.put("tieneGrados", conGrados);
		f.put("edadAdulto", 14);
		f.put("permiteCompeticion", false);
		f.put("requiereLicencia", false);
		ArrayNode grados = f.putArray("grados");
		if (conGrados) {
			ObjectNode g = json.createObjectNode();
			g.put("nombre", "Blanco");
			g.put("color1", "#FFFFFF");
			g.putNull("color2");
			g.put("aplicaA", "TODOS");
			g.put("requiereExamen", true);
			g.put("mesesMinimosMenor", 3);
			g.put("mesesMinimosAdulto", 6);
			grados.add(g);
		}
		long id = leer(superadmin, post("/api/plataforma/deportes").contentType(MediaType.APPLICATION_JSON)
				.content(f.toString()), 201).get("id").asLong();
		deportesCreados.add(id);
		return id;
	}

	private ObjectNode tarifa(Long id, String importe, String importePadre, String importeHijo, boolean activa) {
		ObjectNode t = json.createObjectNode();
		if (id == null) {
			t.putNull("id");
		} else {
			t.put("id", id);
		}
		poner(t, "importe", importe);
		poner(t, "importePadre", importePadre);
		poner(t, "importeHijo", importeHijo);
		t.put("activa", activa);
		return t;
	}

	private static void poner(ObjectNode nodo, String campo, String importe) {
		if (importe == null) {
			nodo.putNull(campo);
		} else {
			nodo.put(campo, new BigDecimal(importe));
		}
	}

	private ArrayNode lista(ObjectNode... tarifas) {
		ArrayNode l = json.createArrayNode();
		for (ObjectNode t : tarifas) {
			l.add(t);
		}
		return l;
	}

	private static void assertImporte(String esperado, JsonNode valor) {
		assertFalse(valor == null || valor.isNull(), "sin importe; se esperaba " + esperado);
		assertEquals(0, new BigDecimal(esperado).compareTo(new BigDecimal(valor.asText())), valor.toString());
	}

	private String rutaEscuela(long escuela, long deporte) {
		return "/api/plataforma/escuelas/" + escuela + "/deportes/" + deporte;
	}

	private long escuela(String sufijo) {
		String slug = "it-tarifas-" + sufijo + "-" + marca;
		jdbc.update("INSERT INTO organizacion (slug, nombre) VALUES (?, ?)", slug, "Escuela IT tarifas " + sufijo + " "
				+ marca);
		return jdbc.queryForObject("SELECT id FROM organizacion WHERE slug = ?", Long.class, slug);
	}

	private long eventosDeTarifas(long org) {
		return contar("SELECT COUNT(*) FROM auditoria_evento WHERE organizacion_id = ? AND modulo = 'tarifas'", org);
	}

	private String huellaTarifas(long org) {
		return huella("SELECT * FROM tarifa WHERE organizacion_id = ? ORDER BY id", org);
	}

	private String huellaInscripciones(long org) {
		return huella("SELECT * FROM alumno_deporte WHERE organizacion_id = ? ORDER BY id", org);
	}

	private String huella(String sql, Object... parametros) {
		return jdbc.queryForList(sql, parametros).stream()
				.map(fila -> fila.entrySet().stream()
						.map(e -> e.getKey() + "=" + (e.getValue() instanceof byte[] b ? HexFormat.of().formatHex(b)
								: String.valueOf(e.getValue())))
						.collect(Collectors.joining("|")))
				.collect(Collectors.joining("\n")) + "\n";
	}

	private long contar(String sql, Object... parametros) {
		Long n = jdbc.queryForObject(sql, Long.class, parametros);
		return n == null ? 0 : n;
	}

	private static List<String> textos(JsonNode lista, String campo) {
		List<String> valores = new ArrayList<>();
		lista.forEach(n -> valores.add(n.get(campo).asText()));
		return valores;
	}

	/** La tarifa {@code id} en la respuesta (en cualquier deporte). */
	private static JsonNode buscar(JsonNode lista, long id) {
		for (JsonNode deporte : lista) {
			for (JsonNode t : deporte.get("tarifas")) {
				if (t.get("id").asLong() == id) {
					return t;
				}
			}
		}
		throw new AssertionError("No está la tarifa " + id + " en " + lista);
	}

	private JsonNode leer(Cookie sesion, MockHttpServletRequestBuilder peticion, int estado) throws Exception {
		MvcResult resultado = mvc.perform(peticion.cookie(sesion)).andReturn();
		String cuerpo = new String(resultado.getResponse().getContentAsByteArray(), StandardCharsets.UTF_8);
		assertEquals(estado, resultado.getResponse().getStatus(), cuerpo);
		return cuerpo.isEmpty() ? json.nullNode() : json.readTree(cuerpo);
	}

	private Usuario crearCuenta(String correo) {
		return TenantContext.calcularCon(ORG1, () -> {
			Usuario usuario = new Usuario();
			usuario.setNombre("Cuenta");
			usuario.setApellidos("Ficticia");
			usuario.setEmail(correo);
			usuario.setContrasena(encoder.encode(CLAVE));
			usuario.setAuthProvider(AuthProvider.LOCAL);
			return usuarios.save(usuario);
		});
	}

	private String login(String correo) throws Exception {
		MvcResult resultado = mvc.perform(post("/api/auth/signin").contentType(MediaType.APPLICATION_JSON)
				.content("{\"email\":\"" + correo + "\",\"contrasena\":\"" + CLAVE + "\"}")).andReturn();
		assertEquals(200, resultado.getResponse().getStatus());
		return json.readTree(resultado.getResponse().getContentAsString()).get("token").asText();
	}
}
