package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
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
import com.taemoi.project.services.MesesQueAplican;

import jakarta.servlet.http.Cookie;

/**
 * Catálogo común de deportes, API de plataforma (PR-B; docs/multi-escuela/fase4-catalogo-deportes-plan.md §3.3 y §8):
 * molde (lista, ficha, alta y guardado), y por escuela activar, quitar, revisar y aplicar, por HTTP real contra MySQL
 * con la cadena de filtros completa.
 *
 * <p>Base compartida: no toca el molde de taekwondo ni de kickboxing (Moiskimdo debe seguir «Al día»). Cada prueba crea
 * su propio deporte y su escuela sintética; al terminar, sus deportes quedan retirados del catálogo ({@code activo =
 * false}) para no ofrecerse en otras pruebas. Datos inventados.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PlataformaDeportesIntegrationTest extends MySqlIntegrationTest {

	private static final long ORG1 = 1L;
	private static final String CLAVE = "Clave-Segura-123";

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
	Cookie propietario;
	long escuelaPropietario;

	@BeforeAll
	void preparar() throws Exception {
		Usuario admin = crearCuenta("it-dep-superadmin-" + marca + "@example.test");
		assertEquals(1, jdbc.update("UPDATE usuario SET es_admin_plataforma = TRUE WHERE id = ?", admin.getId()));
		superadmin = new Cookie("jwt", login(admin.getEmail()));
		escuelaPropietario = escuela("prop");
		Usuario dueno = crearCuenta("it-dep-propietario-" + marca + "@example.test");
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, 'PROPIETARIO')", dueno.getId(),
				escuelaPropietario);
		propietario = new Cookie("jwt", jwtService.generateToken(dueno, 600_000, escuelaPropietario));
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

	// ------------------------------------------------------------------ permisos

	@Test
	void soloPlataforma_laEscuelaRecibe403_ySinSesion401() throws Exception {
		long deporte = crearDeporte("Permisos");
		String cuerpo = ficha("Otro " + marca, true, 14, false, false, grado(null, "Blanco", "#FFFFFF", "TODOS", 3, 6))
				.toString();
		String e = "/api/plataforma/escuelas/" + escuelaPropietario + "/deportes";
		List<java.util.function.Supplier<MockHttpServletRequestBuilder>> peticiones = List.of(
				() -> get("/api/plataforma/deportes"),
				() -> post("/api/plataforma/deportes").contentType(MediaType.APPLICATION_JSON).content(cuerpo),
				() -> get("/api/plataforma/deportes/" + deporte),
				() -> put("/api/plataforma/deportes/" + deporte).contentType(MediaType.APPLICATION_JSON).content(cuerpo),
				() -> get("/api/plataforma/escuelas/deportes"), () -> get(e), () -> post(e + "/" + deporte),
				() -> delete(e + "/" + deporte), () -> get(e + "/" + deporte + "/cambios"),
				() -> post(e + "/" + deporte + "/cambios"));
		String antes = huellaMolde() + huellaEscuela(escuelaPropietario);
		for (java.util.function.Supplier<MockHttpServletRequestBuilder> p : peticiones) {
			MockHttpServletRequestBuilder conSesion = p.get().cookie(propietario);
			assertEquals(403, mvc.perform(conSesion).andReturn().getResponse().getStatus(), conSesion.toString());
			assertEquals(401, mvc.perform(p.get()).andReturn().getResponse().getStatus());
		}
		assertEquals(antes, huellaMolde() + huellaEscuela(escuelaPropietario), "nada cambia");
	}

	// ------------------------------------------------------------------ molde

	@Test
	void nuevoDeporte_codigoDerivado_alFinal_yLaFichaConSusGrados() throws Exception {
		int ordenMaximo = jdbc.queryForObject("SELECT MAX(orden) FROM deporte", Integer.class);
		JsonNode creada = leer(post("/api/plataforma/deportes").contentType(MediaType.APPLICATION_JSON)
				.content(ficha("Kendo Ávila " + marca, true, 16, true, false,
						grado(null, "Blanco", "#FFFFFF", "TODOS", 3, 6),
						grado(null, "Negro 1º Dan", "#000000", "ADULTOS", null, 24),
						grado(null, "Rojo-negro PUM", "#C8102E", "NINGUNO", null, null)).toString()), 201);
		long id = creada.get("id").asLong();
		deportesCreados.add(id);
		assertEquals(("KENDO_AVILA_" + marca).toUpperCase(), creada.get("codigo").asText());
		assertEquals(16, creada.get("edadAdulto").asInt());
		assertTrue(creada.get("permiteCompeticion").asBoolean());
		assertFalse(creada.get("requiereLicencia").asBoolean());
		assertTrue(creada.get("activo").asBoolean());
		assertEquals(ordenMaximo + 1, jdbc.queryForObject("SELECT orden FROM deporte WHERE id = ?", Integer.class, id));
		JsonNode grados = creada.get("grados");
		assertEquals(List.of("BLANCO", "NEGRO_1_DAN", "ROJO_NEGRO_PUM"), textos(grados, "codigo"));
		assertEquals(List.of("TODOS", "ADULTOS", "NINGUNO"), textos(grados, "aplicaA"));
		assertEquals(List.of("1", "2", "3"), textos(grados, "orden"));
		assertEquals(24, grados.get(1).get("mesesMinimosAdulto").asInt());
		assertTrue(grados.get(1).get("mesesMinimosMenor").isNull());
		assertEquals(0, creada.get("escuelas").size());

		JsonNode leida = leer(get("/api/plataforma/deportes/" + id), 200);
		assertEquals(creada, leida);
		JsonNode lista = leer(get("/api/plataforma/deportes"), 200);
		JsonNode fila = buscar(lista, "id", id);
		assertEquals(3, fila.get("grados").asInt());
		assertTrue(fila.get("tieneGrados").asBoolean());

		// Auditoría sin el nombre.
		String resumen = jdbc.queryForObject(
				"SELECT resumen FROM auditoria_evento WHERE resumen LIKE ? ORDER BY id DESC LIMIT 1", String.class,
				"PLATAFORMA DEPORTE_CREADO deporte=#" + id + " %");
		assertFalse(resumen.contains(marca), resumen);
	}

	@Test
	void fichaQueNoVale_400_yNadaCambia() throws Exception {
		long id = crearDeporte("Validar");
		String antes = huellaMolde();
		List<String> malas = List.of(
				ficha(" ", true, 14, false, false, grado(null, "Blanco", "#FFFFFF", "TODOS", 3, 6)).toString(),
				ficha("X " + marca, true, 0, false, false, grado(null, "Blanco", "#FFFFFF", "TODOS", 3, 6)).toString(),
				ficha("X " + marca, true, 100, false, false, grado(null, "Blanco", "#FFFFFF", "TODOS", 3, 6)).toString(),
				ficha("X " + marca, true, 14, false, false).toString(),
				ficha("X " + marca, false, 14, false, false, grado(null, "Blanco", "#FFFFFF", "TODOS", 3, 6)).toString(),
				ficha("X " + marca, true, 14, false, false, grado(null, "Blanco", "blanco", "TODOS", 3, 6)).toString(),
				ficha("X " + marca, true, 14, false, false, grado(null, "Blanco", "#FFFFFF", "TODOS", -1, 6)).toString(),
				ficha("X " + marca, true, 14, false, false, grado(null, "Blanco", "#FFFFFF", "TODOS", 3, 6),
						grado(null, "blanco", "#FFFFFE", "TODOS", 3, 6)).toString(),
				ficha("X " + marca, true, 14, false, false, grado(999_999L, "Blanco", "#FFFFFF", "TODOS", 3, 6))
						.toString(),
				ficha("X " + marca, true, 14, false, false, grado(null, "Blanco", "#FFFFFF", "TODOS", 3, 6)).toString()
						.replace("\"TODOS\"", "\"AMBOS\""),
				// d591: meses de menores en un grado que no es de menores, o de adultos en uno que no es de adultos.
				ficha("X " + marca, true, 14, false, false, grado(null, "Negro", "#000000", "ADULTOS", 3, 24)).toString(),
				ficha("X " + marca, true, 14, false, false, grado(null, "Pum", "#C8102E", "MENORES", 3, 6)).toString(),
				ficha("X " + marca, true, 14, false, false, grado(null, "Pum", "#C8102E", "NINGUNO", 3, null)).toString(),
				ficha("X " + marca, true, 14, false, false, grado(null, "Pum", "#C8102E", "NINGUNO", null, 6)).toString(),
				"{\"nombre\": ");
		for (String cuerpo : malas) {
			JsonNode error = leer(put("/api/plataforma/deportes/" + id).contentType(MediaType.APPLICATION_JSON)
					.content(cuerpo), 400);
			assertNotNull(error.get("mensaje"), cuerpo);
		}
		assertEquals(antes, huellaMolde());
		assertEquals(404, mvc.perform(get("/api/plataforma/deportes/999999").cookie(superadmin)).andReturn()
				.getResponse().getStatus());
	}

	@Test
	void mesesQueNoAplican_d591_400ConMotivo_alCambiarAplicaATambien_yLosHeredadosSeConservan() throws Exception {
		long id = crearDeporte("Meses d591");
		JsonNode molde = leer(get("/api/plataforma/deportes/" + id), 200);
		String nombre = molde.get("nombre").asText();
		JsonNode grados = molde.get("grados");
		long blanco = grados.get(0).get("id").asLong();
		long negro = grados.get(1).get("id").asLong();
		long pum = grados.get(2).get("id").asLong();
		String antes = huellaMolde();

		// Mensajes con su motivo fijo.
		JsonNode menores = leer(put("/api/plataforma/deportes/" + id).contentType(MediaType.APPLICATION_JSON)
				.content(ficha(nombre, true, 14, false, false, grado(blanco, "Blanco", "#FFFFFF", "TODOS", 3, 6),
						grado(negro, "Negro 1º Dan", "#000000", "ADULTOS", 5, 24),
						grado(pum, "Rojo-negro PUM", "#C8102E", "NINGUNO", null, null)).toString()), 400);
		assertEquals(MesesQueAplican.MENOR_NO_APLICA, menores.get("mensaje").asText());
		JsonNode adultos = leer(put("/api/plataforma/deportes/" + id).contentType(MediaType.APPLICATION_JSON)
				.content(ficha(nombre, true, 14, false, false, grado(blanco, "Blanco", "#FFFFFF", "TODOS", 3, 6),
						grado(negro, "Negro 1º Dan", "#000000", "ADULTOS", null, 24),
						grado(pum, "Rojo-negro PUM", "#C8102E", "NINGUNO", null, 1)).toString()), 400);
		assertEquals(MesesQueAplican.ADULTO_NO_APLICA, adultos.get("mensaje").asText());
		// Cambiar aplica_a dejando los meses que ya no aplican: 400.
		leer(put("/api/plataforma/deportes/" + id).contentType(MediaType.APPLICATION_JSON)
				.content(ficha(nombre, true, 14, false, false, grado(blanco, "Blanco", "#FFFFFF", "ADULTOS", 3, 6),
						grado(negro, "Negro 1º Dan", "#000000", "ADULTOS", null, 24),
						grado(pum, "Rojo-negro PUM", "#C8102E", "NINGUNO", null, null)).toString()), 400);
		assertEquals(antes, huellaMolde());
		// Con los meses de menores vacíos, sí.
		leer(put("/api/plataforma/deportes/" + id).contentType(MediaType.APPLICATION_JSON)
				.content(ficha(nombre, true, 14, false, false, grado(blanco, "Blanco", "#FFFFFF", "ADULTOS", null, 6),
						grado(negro, "Negro 1º Dan", "#000000", "ADULTOS", null, 24),
						grado(pum, "Rojo-negro PUM", "#C8102E", "NINGUNO", null, null)).toString()), 200);

		// Heredados (kickboxing de Moiskimdo: NINGUNO con meses de menores desde V23): guardar tal cual vale; cambiarlos, no.
		jdbc.update("UPDATE deporte_grado SET meses_minimos_menor = 2 WHERE id = ?", pum);
		JsonNode tal = leer(get("/api/plataforma/deportes/" + id), 200);
		leer(put("/api/plataforma/deportes/" + id).contentType(MediaType.APPLICATION_JSON)
				.content(comoPeticion(tal).toString()), 200);
		assertEquals(2, jdbc.queryForObject("SELECT meses_minimos_menor FROM deporte_grado WHERE id = ?",
				Integer.class, pum));
		ObjectNode cambiado = comoPeticion(tal);
		((ObjectNode) cambiado.get("grados").get(2)).put("mesesMinimosMenor", 3);
		assertEquals(MesesQueAplican.MENOR_NO_APLICA, leer(put("/api/plataforma/deportes/" + id)
				.contentType(MediaType.APPLICATION_JSON).content(cambiado.toString()), 400).get("mensaje").asText());
		assertEquals(2, jdbc.queryForObject("SELECT meses_minimos_menor FROM deporte_grado WHERE id = ?",
				Integer.class, pum));
	}

	@Test
	void sincronizar_aplicaAQueDejaMesesQueNoAplican_d591_noSeAplicaHastaVaciarlos() throws Exception {
		long deporte = crearDeporte("Sinc d591");
		long escuela = escuela("sinc-d591");
		leer(post(rutaEscuela(escuela, deporte)), 201);
		JsonNode molde = leer(get("/api/plataforma/deportes/" + deporte), 200);
		JsonNode grados = molde.get("grados");
		// BLANCO pasa a ser solo de adultos en el molde; la escuela tiene 3 meses de menores en su BLANCO.
		leer(put("/api/plataforma/deportes/" + deporte).contentType(MediaType.APPLICATION_JSON)
				.content(ficha(molde.get("nombre").asText(), true, 14, false, false,
						grado(grados.get(0).get("id").asLong(), "Blanco", "#FFFFFF", "ADULTOS", null, 6),
						grado(grados.get(1).get("id").asLong(), "Negro 1º Dan", "#000000", "ADULTOS", null, 24),
						grado(grados.get(2).get("id").asLong(), "Rojo-negro PUM", "#C8102E", "NINGUNO", null, null))
						.toString()), 200);
		String escuelaAntes = huellaEscuela(escuela);

		JsonNode cambio = leer(get(rutaEscuela(escuela, deporte) + "/cambios"), 200).get("cambios").get(0);
		assertEquals("CAMBIADO", cambio.get("tipo").asText());
		assertFalse(cambio.get("seAplica").asBoolean());
		assertEquals("MESES_NO_APLICABLES", cambio.get("motivo").asText());
		JsonNode resultado = leer(post(rutaEscuela(escuela, deporte) + "/cambios"), 200);
		assertEquals(0, resultado.get("aplicados").size());
		assertEquals(1, resultado.get("noAplicados").size());
		assertEquals(escuelaAntes, huellaEscuela(escuela), "ni aplica_a ni meses cambian");

		// Sin meses de menores en la escuela, se aplica.
		jdbc.update("UPDATE grado SET meses_minimos_menor = NULL WHERE organizacion_id = ? AND codigo = 'BLANCO'",
				escuela);
		assertEquals(1, leer(post(rutaEscuela(escuela, deporte) + "/cambios"), 200).get("aplicados").size());
		assertEquals("ADULTOS", jdbc.queryForObject(
				"SELECT aplica_a FROM grado WHERE organizacion_id = ? AND codigo = 'BLANCO'", String.class, escuela));
	}

	// ------------------------------------------------------------------ activar y quitar

	@Test
	void activar_copiaEnlazadaSinTarifasNiProductos_yNadaEnOtraEscuela() throws Exception {
		long deporte = crearDeporte("Activar");
		long escuela = escuela("activar");
		String org1 = huellaEscuela(ORG1);
		String otra = huellaEscuela(escuelaPropietario);

		JsonNode tarjeta = leer(post(rutaEscuela(escuela, deporte)), 201);
		assertEquals(deporte, tarjeta.get("deporteId").asLong());
		assertEquals("AL_DIA", tarjeta.get("estado").asText());
		assertEquals(3, tarjeta.get("grados").asInt());
		assertEquals(0, tarjeta.get("alumnosActivos").asLong());

		Map<String, Object> d = jdbc.queryForMap("""
				SELECT d.id, d.codigo, d.nombre, d.deporte_id, d.permite_competicion, d.requiere_licencia, d.edad_adulto,
				       d.activa, d.rallas_activas, d.grados_sincronizados_en, s.plantilla_origen
				FROM disciplina d JOIN sistema_grados s ON s.id = d.sistema_grados_id WHERE d.organizacion_id = ?""",
				escuela);
		Map<String, Object> p = jdbc.queryForMap("SELECT * FROM deporte WHERE id = ?", deporte);
		assertEquals(p.get("codigo"), d.get("codigo"));
		assertEquals(p.get("nombre"), d.get("nombre"));
		assertEquals(deporte, ((Number) d.get("deporte_id")).longValue());
		assertEquals(p.get("permite_competicion"), d.get("permite_competicion"));
		assertEquals(p.get("requiere_licencia"), d.get("requiere_licencia"));
		assertEquals(((Number) p.get("edad_adulto")).intValue(), ((Number) d.get("edad_adulto")).intValue());
		assertEquals(Boolean.TRUE, d.get("activa"));
		assertEquals(Boolean.FALSE, d.get("rallas_activas"));
		assertNotNull(d.get("grados_sincronizados_en"));
		assertEquals(p.get("codigo"), d.get("plantilla_origen"));
		// Grados: copia exacta del molde, cada uno enlazado al suyo.
		assertEquals(huella("""
				SELECT id AS enlace, codigo, nombre, orden, color_1, color_2, aplica_a, requiere_examen, meses_minimos_menor,
				       meses_minimos_adulto, bloque_temario
				FROM deporte_grado WHERE deporte_id = ? AND retirado = FALSE ORDER BY orden""", deporte),
				huella("""
						SELECT deporte_grado_id AS enlace, codigo, nombre, orden, color_1, color_2, aplica_a, requiere_examen,
						       meses_minimos_menor, meses_minimos_adulto, bloque_temario
						FROM grado WHERE organizacion_id = ? ORDER BY orden""", escuela));
		// d581: ni tarifas, ni productos, ni categorías, ni plantilla de preinscripción.
		for (String tabla : List.of("tarifa", "producto", "categoria", "plantilla_preinscripcion")) {
			assertEquals(0, contar("SELECT COUNT(*) FROM " + tabla + " WHERE organizacion_id = ?", escuela), tabla);
		}
		assertEquals(0, contar("""
				SELECT COUNT(*) FROM grado WHERE organizacion_id = ?
				  AND (producto_examen_id IS NOT NULL OR producto_recompensa_id IS NOT NULL)""", escuela));
		// Registro en la escuela destino; nada en otras escuelas.
		assertTrue(jdbc.queryForList("SELECT resumen FROM auditoria_evento WHERE organizacion_id = ?", String.class,
				escuela).stream().anyMatch(r -> r.startsWith("PLATAFORMA DEPORTE_ACTIVADO deporte=#" + deporte)));
		assertEquals(org1, huellaEscuela(ORG1));
		assertEquals(otra, huellaEscuela(escuelaPropietario));

		// Otra vez: 409.
		leer(post(rutaEscuela(escuela, deporte)), 409);

		// En la lista de la escuela, imparte; en la del catálogo, la escuela lo imparte.
		JsonNode deEscuela = leer(get("/api/plataforma/escuelas/" + escuela + "/deportes"), 200);
		assertEquals(List.of(String.valueOf(deporte)), textos(deEscuela.get("imparte"), "deporteId"));
		assertFalse(textos(deEscuela.get("noImparte"), "deporteId").contains(String.valueOf(deporte)));
		JsonNode fila = buscar(leer(get("/api/plataforma/deportes"), 200), "id", deporte);
		assertEquals(List.of(String.valueOf(escuela)), textos(fila.get("escuelas"), "id"));
	}

	@Test
	void quitar_conAlumnosOGrupos_409ConLosNumeros_sinEllos_seQuita_yReactivarConservaLosGrados() throws Exception {
		long deporte = crearDeporte("Quitar");
		long escuela = escuela("quitar");
		leer(post(rutaEscuela(escuela, deporte)), 201);
		long disciplina = jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ?", Long.class, escuela);
		long alumno = inscribir(escuela, disciplina, "BLANCO", true);
		jdbc.update("INSERT INTO sede (organizacion_id, nombre, activa) VALUES (?, 'Sede IT', TRUE)", escuela);
		long sede = jdbc.queryForObject("SELECT id FROM sede WHERE organizacion_id = ?", Long.class, escuela);
		jdbc.update("INSERT INTO grupo (nombre, organizacion_id, disciplina_id, sede_id) VALUES (?, ?, ?, ?)",
				"IT grupo " + marca, escuela, disciplina, sede);

		String antes = huellaEscuela(escuela);
		JsonNode error = leer(delete(rutaEscuela(escuela, deporte)), 409);
		assertEquals(1, error.get("alumnosActivos").asLong());
		assertEquals(1, error.get("grupos").asLong());
		assertNotNull(error.get("mensaje"));
		assertEquals(antes, huellaEscuela(escuela));

		// Sin grupos pero con el alumno activo: sigue bloqueado; con el alumno de baja y sin grupos, se quita.
		jdbc.update("DELETE FROM grupo WHERE organizacion_id = ?", escuela);
		assertEquals(1, leer(delete(rutaEscuela(escuela, deporte)), 409).get("alumnosActivos").asLong());
		jdbc.update("UPDATE alumno SET activo = FALSE WHERE id = ?", alumno);
		String grados = huella("SELECT * FROM grado WHERE organizacion_id = ? ORDER BY id", escuela);
		assertEquals(204, mvc.perform(delete(rutaEscuela(escuela, deporte)).cookie(superadmin)).andReturn()
				.getResponse().getStatus());
		assertEquals(Boolean.FALSE, jdbc.queryForObject("SELECT activa FROM disciplina WHERE id = ?", Boolean.class,
				disciplina));
		assertEquals(grados, huella("SELECT * FROM grado WHERE organizacion_id = ? ORDER BY id", escuela),
				"no se borra nada");
		JsonNode deEscuela = leer(get("/api/plataforma/escuelas/" + escuela + "/deportes"), 200);
		assertEquals(0, deEscuela.get("imparte").size());
		assertTrue(textos(deEscuela.get("noImparte"), "deporteId").contains(String.valueOf(deporte)));
		leer(delete(rutaEscuela(escuela, deporte)), 404);

		// Reactivar: la misma disciplina y los mismos grados.
		leer(post(rutaEscuela(escuela, deporte)), 201);
		assertEquals(1, contar("SELECT COUNT(*) FROM disciplina WHERE organizacion_id = ?", escuela));
		assertEquals(Boolean.TRUE, jdbc.queryForObject("SELECT activa FROM disciplina WHERE id = ?", Boolean.class,
				disciplina));
		assertEquals(grados, huella("SELECT * FROM grado WHERE organizacion_id = ? ORDER BY id", escuela));
	}

	// ------------------------------------------------------------------ revisar y aplicar

	@Test
	void sincronizar_nuevoColorAplicaAYQuitado_seAplicanSinTocarMesesNiBloque() throws Exception {
		long deporte = crearDeporte("Sincronizar");
		long escuela = escuela("sincronizar");
		leer(post(rutaEscuela(escuela, deporte)), 201);
		// La escuela tiene sus propios meses y bloque (d576): no se pisan.
		jdbc.update("""
				UPDATE grado SET meses_minimos_menor = 9, meses_minimos_adulto = 11, bloque_temario = 'PROPIO'
				WHERE organizacion_id = ?""", escuela);
		String mesesAntes = huella("""
				SELECT codigo, meses_minimos_menor, meses_minimos_adulto, bloque_temario FROM grado
				WHERE organizacion_id = ? AND codigo IN ('BLANCO', 'NEGRO_1_DAN') ORDER BY codigo""", escuela);
		JsonNode molde = leer(get("/api/plataforma/deportes/" + deporte), 200);
		JsonNode grados = molde.get("grados");
		long blanco = grados.get(0).get("id").asLong();
		long negro = grados.get(1).get("id").asLong();
		long rojoNegro = grados.get(2).get("id").asLong();
		// Equivalente adulto del BLANCO de la escuela apuntando al ROJO_NEGRO, que se va a quitar.
		jdbc.update("""
				UPDATE grado g JOIN grado e ON e.sistema_grados_id = g.sistema_grados_id AND e.codigo = 'ROJO_NEGRO_PUM'
				SET g.equivalente_adulto_id = e.id WHERE g.organizacion_id = ? AND g.codigo = 'BLANCO'""", escuela);

		// Molde: color del blanco, aplica_a y meses del negro, rojo-negro quitado, uno nuevo al final.
		JsonNode guardada = leer(put("/api/plataforma/deportes/" + deporte).contentType(MediaType.APPLICATION_JSON)
				.content(ficha(molde.get("nombre").asText(), true, 14, false, false,
						grado(blanco, "Blanco", "#FAFAFA", "TODOS", 3, 6),
						grado(negro, "Negro 1º Dan", "#000000", "TODOS", 1, 30),
						grado(null, "Negro 6º Dan", "#000000", "ADULTOS", null, 60)).toString()), 200);
		assertEquals(List.of("BLANCO", "NEGRO_1_DAN", "NEGRO_6_DAN"), textos(guardada.get("grados"), "codigo"));
		assertEquals(List.of("1", "2", "3"), textos(guardada.get("grados"), "orden"), "el nuevo ocupa el hueco");
		assertEquals(Boolean.TRUE, jdbc.queryForObject("SELECT retirado FROM deporte_grado WHERE id = ?",
				Boolean.class, rojoNegro), "copiado en una escuela: se retira, no se borra");
		assertEquals(List.of(String.valueOf(escuela)), textos(guardada.get("escuelas"), "id"));

		// La escuela no cambia hasta sincronizar (d575).
		JsonNode tarjeta = leer(get("/api/plataforma/escuelas/" + escuela + "/deportes"), 200).get("imparte").get(0);
		assertEquals("HAY_CAMBIOS", tarjeta.get("estado").asText());
		JsonNode resumen = tarjeta.get("cambios");
		assertEquals(1, resumen.get("nuevos").asInt());
		assertEquals(1, resumen.get("colores").asInt());
		assertEquals(1, resumen.get("aplicaA").asInt());
		assertEquals(1, resumen.get("quitados").asInt());
		assertEquals(0, resumen.get("noAplicables").asInt());
		JsonNode cambios = leer(get(rutaEscuela(escuela, deporte) + "/cambios"), 200);
		assertNotNull(cambios.get("gradosSincronizadosEn"));
		assertEquals(List.of("CAMBIADO", "CAMBIADO", "NUEVO", "QUITADO"), textos(cambios.get("cambios"), "tipo"));
		JsonNode nuevo = cambios.get("cambios").get(2);
		assertEquals("NEGRO 1º DAN".toUpperCase(), nuevo.get("despuesDe").asText().toUpperCase());
		JsonNode color = cambios.get("cambios").get(0).get("campos").get(0);
		assertEquals("color1", color.get("campo").asText());
		assertEquals("#FFFFFF", color.get("antes").asText());
		assertEquals("#FAFAFA", color.get("despues").asText());

		JsonNode resultado = leer(post(rutaEscuela(escuela, deporte) + "/cambios"), 200);
		assertEquals(4, resultado.get("aplicados").size());
		assertEquals(0, resultado.get("noAplicados").size());
		assertEquals(0, leer(get(rutaEscuela(escuela, deporte) + "/cambios"), 200).get("cambios").size());

		// Grados: los del molde vigente, copiados; el nuevo con meses y bloque del molde; meses propios intactos.
		assertEquals(List.of("BLANCO", "NEGRO_1_DAN", "NEGRO_6_DAN"),
				jdbc.queryForList("SELECT codigo FROM grado WHERE organizacion_id = ? ORDER BY orden", String.class,
						escuela));
		assertEquals(mesesAntes, huella("""
				SELECT codigo, meses_minimos_menor, meses_minimos_adulto, bloque_temario FROM grado
				WHERE organizacion_id = ? AND codigo IN ('BLANCO', 'NEGRO_1_DAN') ORDER BY codigo""", escuela));
		assertEquals("#FAFAFA", jdbc.queryForObject(
				"SELECT color_1 FROM grado WHERE organizacion_id = ? AND codigo = 'BLANCO'", String.class, escuela));
		assertEquals(60, jdbc.queryForObject(
				"SELECT meses_minimos_adulto FROM grado WHERE organizacion_id = ? AND codigo = 'NEGRO_6_DAN'",
				Integer.class, escuela));
		assertNull(jdbc.queryForObject(
				"SELECT equivalente_adulto_id FROM grado WHERE organizacion_id = ? AND codigo = 'BLANCO'", Long.class,
				escuela), "el equivalente que apuntaba al quitado queda vacío");
		assertTrue(jdbc.queryForList("SELECT resumen FROM auditoria_evento WHERE organizacion_id = ?", String.class,
				escuela).stream().anyMatch(r -> r.startsWith("PLATAFORMA GRADOS_SINCRONIZADOS deporte=#" + deporte)));

		// Guardar la ficha tal cual (como la devuelve el GET) no da cambios.
		JsonNode tal = leer(get("/api/plataforma/deportes/" + deporte), 200);
		leer(put("/api/plataforma/deportes/" + deporte).contentType(MediaType.APPLICATION_JSON)
				.content(comoPeticion(tal).toString()), 200);
		assertEquals(0, leer(get(rutaEscuela(escuela, deporte) + "/cambios"), 200).get("cambios").size());
	}

	@Test
	void gradoQuitadoConAlumnos_d583_oConProductos_d585_noSeAplica_yElRestoSi() throws Exception {
		long deporte = crearDeporte("Bloqueo");
		long escuela = escuela("bloqueo");
		leer(post(rutaEscuela(escuela, deporte)), 201);
		long disciplina = jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ?", Long.class, escuela);
		// Un alumno DE BAJA en NEGRO_1_DAN (cuenta igual, d583) y un producto de examen del ROJO_NEGRO_PUM (d585).
		long alumno = inscribir(escuela, disciplina, "NEGRO_1_DAN", false);
		jdbc.update("""
				INSERT INTO producto (concepto, precio, organizacion_id, tipo, grado_id, vendible_profesor)
				SELECT ?, 20, ?, 'EXAMEN', g.id, FALSE FROM grado g WHERE g.organizacion_id = ? AND g.codigo = 'ROJO_NEGRO_PUM'""",
				"IT examen " + marca, escuela, escuela);
		JsonNode molde = leer(get("/api/plataforma/deportes/" + deporte), 200);
		long blanco = molde.get("grados").get(0).get("id").asLong();
		leer(put("/api/plataforma/deportes/" + deporte).contentType(MediaType.APPLICATION_JSON)
				.content(ficha(molde.get("nombre").asText(), true, 14, false, false,
						grado(blanco, "Blanco nuevo", "#FFFFFF", "TODOS", 3, 6)).toString()), 200);

		JsonNode cambios = leer(get(rutaEscuela(escuela, deporte) + "/cambios"), 200).get("cambios");
		assertEquals(List.of("CAMBIADO", "QUITADO", "QUITADO"), textos(cambios, "tipo"));
		JsonNode conAlumno = cambios.get(1);
		assertEquals("NEGRO_1_DAN", conAlumno.get("codigo").asText());
		assertEquals(1, conAlumno.get("alumnos").asLong());
		assertFalse(conAlumno.get("seAplica").asBoolean());
		assertEquals("CON_ALUMNOS", conAlumno.get("motivo").asText());
		JsonNode conProducto = cambios.get(2);
		assertEquals(0, conProducto.get("alumnos").asLong());
		assertTrue(conProducto.get("conProductos").asBoolean());
		assertEquals("CON_PRODUCTOS", conProducto.get("motivo").asText());

		JsonNode resultado = leer(post(rutaEscuela(escuela, deporte) + "/cambios"), 200);
		assertEquals(List.of("CAMBIADO"), textos(resultado.get("aplicados"), "tipo"));
		assertEquals(2, resultado.get("noAplicados").size());
		assertEquals(3, contar("SELECT COUNT(*) FROM grado WHERE organizacion_id = ?", escuela), "no se borra ninguno");
		assertEquals("Blanco nuevo", jdbc.queryForObject(
				"SELECT nombre FROM grado WHERE organizacion_id = ? AND codigo = 'BLANCO'", String.class, escuela));
		assertEquals("HAY_CAMBIOS", leer(get("/api/plataforma/escuelas/" + escuela + "/deportes"), 200).get("imparte")
				.get(0).get("estado").asText());
		assertNotNull(jdbc.queryForObject("SELECT grado_id FROM alumno_deporte WHERE alumno_id = ?", Long.class, alumno));
	}

	@Test
	void moiskimdo_alDia_yAplicarNoCambiaNada() throws Exception {
		JsonNode org1 = leer(get("/api/plataforma/escuelas/1/deportes"), 200);
		assertTrue(org1.get("imparte").size() >= 5, org1.toString());
		for (JsonNode d : org1.get("imparte")) {
			assertTrue(List.of("AL_DIA", "SIN_GRADOS").contains(d.get("estado").asText()), d.toString());
		}
		String antes = huellaEscuela(ORG1) + huella("SELECT id, grados_sincronizados_en FROM disciplina "
				+ "WHERE organizacion_id = 1 ORDER BY id");
		for (String codigo : List.of("TAEKWONDO", "KICKBOXING")) {
			long deporte = jdbc.queryForObject("SELECT id FROM deporte WHERE codigo = ?", Long.class, codigo);
			assertEquals(0, leer(get(rutaEscuela(ORG1, deporte) + "/cambios"), 200).get("cambios").size(), codigo);
			JsonNode r = leer(post(rutaEscuela(ORG1, deporte) + "/cambios"), 200);
			assertEquals(0, r.get("aplicados").size());
			assertEquals(0, r.get("noAplicados").size());
		}
		assertEquals(antes, huellaEscuela(ORG1) + huella("SELECT id, grados_sincronizados_en FROM disciplina "
				+ "WHERE organizacion_id = 1 ORDER BY id"));
		JsonNode resumen = buscar(leer(get("/api/plataforma/escuelas/deportes"), 200), "organizacionId", ORG1);
		assertEquals(0, resumen.get("deportesConCambios").asInt());
	}

	@Test
	void tieneGrados_noCambiaConEscuelas_409_yUnGradoSinCopias_seBorra() throws Exception {
		long deporte = crearDeporte("TieneGrados");
		JsonNode molde = leer(get("/api/plataforma/deportes/" + deporte), 200);
		long blanco = molde.get("grados").get(0).get("id").asLong();
		long negro = molde.get("grados").get(1).get("id").asLong();
		// Sin escuelas: quitar un grado lo borra de verdad.
		leer(put("/api/plataforma/deportes/" + deporte).contentType(MediaType.APPLICATION_JSON)
				.content(ficha(molde.get("nombre").asText(), true, 14, false, false,
						grado(blanco, "Blanco", "#FFFFFF", "TODOS", 3, 6),
						grado(negro, "Negro 1º Dan", "#000000", "ADULTOS", null, 24)).toString()), 200);
		assertEquals(2, contar("SELECT COUNT(*) FROM deporte_grado WHERE deporte_id = ?", deporte));

		long escuela = escuela("tiene-grados");
		leer(post(rutaEscuela(escuela, deporte)), 201);
		String antes = huellaMolde();
		leer(put("/api/plataforma/deportes/" + deporte).contentType(MediaType.APPLICATION_JSON)
				.content(ficha(molde.get("nombre").asText(), false, 14, false, false).toString()), 409);
		assertEquals(antes, huellaMolde());
	}

	@Test
	void resumenDeEscuelas_conCambiosEnUna() throws Exception {
		long deporte = crearDeporte("Resumen");
		long escuela = escuela("resumen");
		leer(post(rutaEscuela(escuela, deporte)), 201);
		JsonNode molde = leer(get("/api/plataforma/deportes/" + deporte), 200);
		ObjectNode cambiada = comoPeticion(molde);
		((ObjectNode) cambiada.get("grados").get(0)).put("color1", "#123456");
		leer(put("/api/plataforma/deportes/" + deporte).contentType(MediaType.APPLICATION_JSON)
				.content(cambiada.toString()), 200);
		JsonNode fila = buscar(leer(get("/api/plataforma/escuelas/deportes"), 200), "organizacionId", escuela);
		assertEquals(1, fila.get("deportesConCambios").asInt());
		assertEquals("HAY_CAMBIOS", fila.get("deportes").get(0).get("estado").asText());
		assertEquals(404, mvc.perform(get("/api/plataforma/escuelas/999999/deportes").cookie(superadmin)).andReturn()
				.getResponse().getStatus());
	}

	// ------------------------------------------------------------------ apoyo

	/** Un deporte nuevo del molde con tres grados (BLANCO, NEGRO_1_DAN adultos, ROJO_NEGRO_PUM nadie). */
	private long crearDeporte(String nombre) throws Exception {
		JsonNode creada = leer(post("/api/plataforma/deportes").contentType(MediaType.APPLICATION_JSON)
				.content(ficha("IT " + nombre + " " + marca, true, 14, false, false,
						grado(null, "Blanco", "#FFFFFF", "TODOS", 3, 6),
						grado(null, "Negro 1º Dan", "#000000", "ADULTOS", null, 24),
						grado(null, "Rojo-negro PUM", "#C8102E", "NINGUNO", null, null)).toString()), 201);
		long id = creada.get("id").asLong();
		deportesCreados.add(id);
		return id;
	}

	private ObjectNode ficha(String nombre, boolean tieneGrados, int edad, boolean competicion, boolean licencia,
			ObjectNode... grados) {
		ObjectNode f = json.createObjectNode();
		f.put("nombre", nombre);
		f.put("tieneGrados", tieneGrados);
		f.put("edadAdulto", edad);
		f.put("permiteCompeticion", competicion);
		f.put("requiereLicencia", licencia);
		ArrayNode lista = f.putArray("grados");
		for (ObjectNode g : grados) {
			lista.add(g);
		}
		return f;
	}

	private ObjectNode grado(Long id, String nombre, String color1, String aplicaA, Integer menor, Integer adulto) {
		ObjectNode g = json.createObjectNode();
		if (id != null) {
			g.put("id", id);
		}
		g.put("nombre", nombre);
		g.put("color1", color1);
		g.putNull("color2");
		g.put("aplicaA", aplicaA);
		if (menor == null) {
			g.putNull("mesesMinimosMenor");
		} else {
			g.put("mesesMinimosMenor", menor);
		}
		if (adulto == null) {
			g.putNull("mesesMinimosAdulto");
		} else {
			g.put("mesesMinimosAdulto", adulto);
		}
		return g;
	}

	/** La ficha leída, como cuerpo del PUT. */
	private ObjectNode comoPeticion(JsonNode ficha) {
		ObjectNode f = ficha("x", ficha.get("tieneGrados").asBoolean(), ficha.get("edadAdulto").asInt(),
				ficha.get("permiteCompeticion").asBoolean(), ficha.get("requiereLicencia").asBoolean());
		f.put("nombre", ficha.get("nombre").asText());
		ArrayNode lista = (ArrayNode) f.get("grados");
		for (JsonNode g : ficha.get("grados")) {
			ObjectNode copia = json.createObjectNode();
			for (String campo : List.of("id", "nombre", "color1", "color2", "aplicaA", "requiereExamen",
					"mesesMinimosMenor", "mesesMinimosAdulto")) {
				copia.set(campo, g.get(campo));
			}
			lista.add(copia);
		}
		return f;
	}

	private String rutaEscuela(long escuela, long deporte) {
		return "/api/plataforma/escuelas/" + escuela + "/deportes/" + deporte;
	}

	private long escuela(String sufijo) {
		String slug = "it-dep-" + sufijo + "-" + marca;
		jdbc.update("INSERT INTO organizacion (slug, nombre) VALUES (?, ?)", slug, "Escuela IT deportes " + sufijo + " "
				+ marca);
		return jdbc.queryForObject("SELECT id FROM organizacion WHERE slug = ?", Long.class, slug);
	}

	private long inscribir(long escuela, long disciplina, String grado, boolean activa) {
		int expediente = (int) (Math.abs(UUID.randomUUID().getMostSignificantBits()) % 1_000_000_000);
		jdbc.update("""
				INSERT INTO alumno (activo, apellidos, autorizacion_web, direccion, fecha_nacimiento, nombre,
				  numero_expediente, telefono, tiene_derecho_examen, organizacion_id)
				VALUES (?, 'PRUEBA', 1, 'Calle 1', '2012-01-01', 'IT deportes', ?, '600000000', 0, ?)""", activa,
				expediente, escuela);
		long alumno = jdbc.queryForObject("SELECT id FROM alumno WHERE numero_expediente = ? AND organizacion_id = ?",
				Long.class, expediente, escuela);
		long gradoId = jdbc.queryForObject("SELECT id FROM grado WHERE organizacion_id = ? AND codigo = ?", Long.class,
				escuela, grado);
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, apto_quitado_a_mano, medias_rallas, alumno_id,
				  competidor, principal, tiene_licencia, organizacion_id, fecha_alta, fecha_alta_inicial, disciplina_id,
				  grado_id, fecha_grado)
				VALUES (?, 0, FALSE, 0, ?, 0, 1, 0, ?, '2024-09-01', '2024-09-01', ?, ?, '2025-01-01')""", activa, alumno,
				escuela, disciplina, gradoId);
		return alumno;
	}

	private String huellaMolde() {
		return huella("SELECT * FROM deporte ORDER BY id") + huella("SELECT * FROM deporte_grado ORDER BY id");
	}

	private String huellaEscuela(long org) {
		return huella("SELECT * FROM disciplina WHERE organizacion_id = ? ORDER BY id", org)
				+ huella("SELECT * FROM sistema_grados WHERE organizacion_id = ? ORDER BY id", org)
				+ huella("SELECT * FROM grado WHERE organizacion_id = ? ORDER BY id", org)
				+ huella("SELECT * FROM tarifa WHERE organizacion_id = ? ORDER BY id", org)
				+ huella("SELECT * FROM producto WHERE organizacion_id = ? ORDER BY id", org)
				+ huella("SELECT * FROM categoria WHERE organizacion_id = ? ORDER BY id", org);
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

	private static JsonNode buscar(JsonNode lista, String campo, long valor) {
		for (JsonNode n : lista) {
			if (n.get(campo).asLong() == valor) {
				return n;
			}
		}
		throw new AssertionError("No está " + campo + "=" + valor + " en " + lista);
	}

	private JsonNode leer(MockHttpServletRequestBuilder peticion, int estado) throws Exception {
		MvcResult resultado = mvc.perform(peticion.cookie(superadmin)).andReturn();
		String cuerpo = resultado.getResponse().getContentAsString();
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
