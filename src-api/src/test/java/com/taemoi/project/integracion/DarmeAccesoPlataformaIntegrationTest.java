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
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import org.junit.jupiter.api.AfterEach;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.entities.AuthProvider;
import com.taemoi.project.entities.Usuario;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.UsuarioRepository;

import jakarta.servlet.http.Cookie;

/**
 * Fase 4, pieza «Darme acceso»: el superadmin de plataforma se da una membresía PROPIETARIO activa en una escuela
 * ({@code POST /api/plataforma/escuelas/{organizacionId}/acceso}) y {@code GET /api/plataforma/escuelas} dice en cuáles
 * la tiene ({@code soyPropietario}). Por HTTP real contra MySQL con la cadena de filtros completa: la membresía y su
 * registro caen en la escuela DESTINO (nunca en la escuela activa de la sesión, la organización 1), es una membresía
 * normal (sale en Miembros y otro propietario se la quita) y después el cambio de escuela funciona.
 *
 * <p>Cada caso crea sus escuelas y cuentas (con una marca aleatoria), así que el orden no importa. Datos inventados.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class DarmeAccesoPlataformaIntegrationTest extends MySqlIntegrationTest {

	private static final long ORG1 = 1L;
	private static final String CLAVE = "Clave-Segura-Acceso-123";
	private static final String ESCUELAS = "/api/plataforma/escuelas";

	@Autowired MockMvc mvc;
	@Autowired ObjectMapper json;
	@Autowired JdbcTemplate jdbc;
	@Autowired PasswordEncoder encoder;
	@Autowired UsuarioRepository usuarios;

	@MockitoBean JavaMailSender mailSender;

	@AfterEach
	void sinFugaDeOrganizacion() {
		assertNull(TenantContext.get(), "El test dejó una organización fijada en el hilo");
	}

	// ------------------------------------------------------------------ quién puede

	@Test
	void sinSerSuperadmin_401o403_yNoSeCreaNada() throws Exception {
		String marca = marca();
		long escuela = escuela("permisos-" + marca);
		Usuario propietario = cuenta("propietario-" + marca, "Propia", "Ficticia");
		membresia(propietario, escuela, "PROPIETARIO", true);
		Usuario gestor = cuenta("gestor-" + marca, "Gestor", "Ficticio");
		membresia(gestor, escuela, "ADMINISTRADOR", true);
		long antes = contar("SELECT COUNT(*) FROM membresia WHERE organizacion_id = ?", escuela);

		assertEquals(401, mvc.perform(post(acceso(escuela))).andReturn().getResponse().getStatus());
		assertEquals(403, mvc.perform(post(acceso(escuela)).cookie(sesion(propietario))).andReturn().getResponse()
				.getStatus());
		assertEquals(403, mvc.perform(post(acceso(escuela)).cookie(sesion(gestor))).andReturn().getResponse()
				.getStatus());

		assertEquals(antes, contar("SELECT COUNT(*) FROM membresia WHERE organizacion_id = ?", escuela));
		assertEquals(1, contar("SELECT COUNT(*) FROM membresia WHERE usuario_id = ?", propietario.getId()));
		assertEquals(1, contar("SELECT COUNT(*) FROM membresia WHERE usuario_id = ?", gestor.getId()));
		assertEquals(0, contar("SELECT COUNT(*) FROM auditoria_evento WHERE organizacion_id = ? AND resumen LIKE ?",
				escuela, "PLATAFORMA ACCESO_%"), "Un 401/403 no deja ningún registro de acceso");
	}

	@Test
	void escuelaQueNoExiste_404_yNoSeCreaNada() throws Exception {
		String marca = marca();
		Usuario superadmin = superadmin("404-" + marca);
		long inexistente = contar("SELECT COALESCE(MAX(id), 0) FROM organizacion") + 1000;

		MvcResult r = mvc.perform(post(acceso(inexistente)).cookie(sesion(superadmin))).andReturn();
		assertEquals(404, r.getResponse().getStatus(), r.getResponse().getContentAsString());
		assertTrue(json.readTree(r.getResponse().getContentAsString()).hasNonNull("mensaje"));
		assertEquals(0, contar("SELECT COUNT(*) FROM membresia WHERE usuario_id = ?", superadmin.getId()));
		assertEquals(0, contar("SELECT COUNT(*) FROM auditoria_evento WHERE organizacion_id = ?", inexistente));
	}

	// ------------------------------------------------------------------ darse acceso

	@Test
	void sinMembresia_creaUnaPropietarioActiva_soloEnLaEscuelaDestino_yLuegoEntra() throws Exception {
		String marca = marca();
		long escuela = escuela("nueva-" + marca);
		Usuario otroPropietario = cuenta("dueno-" + marca, "Duena", "Ficticia");
		membresia(otroPropietario, escuela, "PROPIETARIO", true);
		Usuario superadmin = superadmin("nueva-" + marca);
		Cookie sesion = sesion(superadmin);
		long ultimoEvento = contar("SELECT COALESCE(MAX(id), 0) FROM auditoria_evento");
		long membresiasOrg1 = contar("SELECT COUNT(*) FROM membresia WHERE organizacion_id = ?", ORG1);

		JsonNode respuesta = leer(post(acceso(escuela)), sesion, 200);
		assertEquals(Set.of("organizacionId", "nombre", "rol"), campos(respuesta));
		assertEquals(escuela, respuesta.get("organizacionId").asLong());
		assertEquals("Escuela Acceso nueva-" + marca, respuesta.get("nombre").asText());
		assertEquals("PROPIETARIO", respuesta.get("rol").asText());

		// Una sola membresía, PROPIETARIO, activa, en la escuela destino; nada en otra escuela.
		List<Map<String, Object>> filas = jdbc.queryForList(
				"SELECT organizacion_id, rol, activa FROM membresia WHERE usuario_id = ?", superadmin.getId());
		assertEquals(1, filas.size(), filas.toString());
		assertEquals(escuela, ((Number) filas.get(0).get("organizacion_id")).longValue());
		assertEquals("PROPIETARIO", filas.get(0).get("rol"));
		assertTrue(Boolean.TRUE.equals(filas.get(0).get("activa")) || Integer.valueOf(1).equals(filas.get(0).get("activa")));
		assertEquals(membresiasOrg1, contar("SELECT COUNT(*) FROM membresia WHERE organizacion_id = ?", ORG1));

		// El registro: una fila en la escuela destino con el actor; ninguna en la organización 1 (ni la genérica).
		assertEquals(0, contar("SELECT COUNT(*) FROM auditoria_evento WHERE id > ? AND organizacion_id = ?",
				ultimoEvento, ORG1));
		List<Map<String, Object>> eventos = jdbc.queryForList("""
				SELECT accion, metodo_http, endpoint, modulo, recurso_id, estado_http, usuario_id, resumen
				FROM auditoria_evento WHERE id > ? AND organizacion_id = ?""", ultimoEvento, escuela);
		assertEquals(1, eventos.size(), eventos.toString());
		Map<String, Object> evento = eventos.get(0);
		assertEquals("CREATE", evento.get("accion"));
		assertEquals("POST", evento.get("metodo_http"));
		assertEquals(acceso(escuela), evento.get("endpoint"));
		assertEquals("plataforma", evento.get("modulo"));
		assertEquals(superadmin.getId(), ((Number) evento.get("recurso_id")).longValue());
		assertEquals(200, ((Number) evento.get("estado_http")).intValue());
		assertEquals(superadmin.getId(), ((Number) evento.get("usuario_id")).longValue());
		assertEquals("PLATAFORMA ACCESO_DADO usuario=#" + superadmin.getId(), evento.get("resumen"));
		assertEquals(0, contar("SELECT COUNT(*) FROM auditoria_evento WHERE id > ? AND organizacion_id NOT IN (?, ?)",
				ultimoEvento, ORG1, escuela));

		// El propietario de la escuela lo ve en Miembros y en su registro de acciones.
		Cookie dueno = sesion(otroPropietario);
		JsonNode miembro = miembro(leer(get("/api/miembros"), dueno, 200), superadmin.getId());
		assertNotNull(miembro, "El superadmin sale en Miembros de la escuela");
		assertTrue(tieneRolActivo(miembro, "PROPIETARIO"), miembro.toString());
		JsonNode registro = leer(get("/api/admin/auditoria/eventos").param("resultado", "EXITO"), dueno, 200);
		JsonNode entrada = null;
		for (JsonNode e : registro.get("content")) {
			if (e.get("resumen").asText().startsWith("PLATAFORMA ACCESO_DADO")) {
				entrada = e;
			}
		}
		assertNotNull(entrada, registro.toString());
		assertEquals(superadmin.getId(), entrada.get("usuarioId").asLong());

		// El cambio a esa escuela funciona y la sesión nueva es la de un propietario de allí.
		MvcResult cambio = mvc.perform(post("/api/auth/organizacion").cookie(sesion)
				.contentType(MediaType.APPLICATION_JSON).content("{\"organizacionId\":" + escuela + "}")).andReturn();
		assertEquals(200, cambio.getResponse().getStatus(), cambio.getResponse().getContentAsString());
		Cookie enLaEscuela = new Cookie("jwt",
				json.readTree(cambio.getResponse().getContentAsString()).get("token").asText());
		JsonNode desdeDentro = leer(get("/api/miembros"), enLaEscuela, 200);
		assertNotNull(miembro(desdeDentro, otroPropietario.getId()));
	}

	@Test
	void repetir_200_yUnaSolaFila() throws Exception {
		String marca = marca();
		long escuela = escuela("repetir-" + marca);
		Usuario superadmin = superadmin("repetir-" + marca);
		Cookie sesion = sesion(superadmin);
		long ultimoEvento = contar("SELECT COALESCE(MAX(id), 0) FROM auditoria_evento");

		leer(post(acceso(escuela)), sesion, 200);
		JsonNode otraVez = leer(post(acceso(escuela)), sesion, 200);
		assertEquals(escuela, otraVez.get("organizacionId").asLong());
		assertEquals("PROPIETARIO", otraVez.get("rol").asText());

		assertEquals(1, contar("SELECT COUNT(*) FROM membresia WHERE usuario_id = ?", superadmin.getId()));
		assertEquals(1, contar("SELECT COUNT(*) FROM membresia WHERE usuario_id = ? AND activa = TRUE",
				superadmin.getId()));
		// Cada 2xx deja su registro en la escuela destino (el filtro genérico no lo apunta en ninguna).
		List<String> resumenes = jdbc.queryForList(
				"SELECT resumen FROM auditoria_evento WHERE id > ? AND organizacion_id = ? ORDER BY id", String.class,
				ultimoEvento, escuela);
		assertEquals(List.of("PLATAFORMA ACCESO_DADO usuario=#" + superadmin.getId(),
				"PLATAFORMA ACCESO_DADO usuario=#" + superadmin.getId() + " sinCambios=SI"), resumenes);
		assertEquals(0, contar("SELECT COUNT(*) FROM auditoria_evento WHERE id > ? AND organizacion_id = ?",
				ultimoEvento, ORG1));
	}

	@Test
	void aLaVez_dosPeticiones_unaSolaFila() throws Exception {
		String marca = marca();
		long escuela = escuela("carrera-" + marca);
		Usuario superadmin = superadmin("carrera-" + marca);
		Cookie sesion = sesion(superadmin);
		long ultimoEvento = contar("SELECT COALESCE(MAX(id), 0) FROM auditoria_evento");
		ExecutorService hilos = Executors.newFixedThreadPool(2);
		try {
			List<Future<Integer>> resultados = new ArrayList<>();
			Callable<Integer> peticion = () -> mvc.perform(post(acceso(escuela)).cookie(sesion)).andReturn()
					.getResponse().getStatus();
			resultados.add(hilos.submit(peticion));
			resultados.add(hilos.submit(peticion));
			for (Future<Integer> resultado : resultados) {
				assertEquals(200, resultado.get());
			}
		} finally {
			hilos.shutdownNow();
		}
		assertEquals(1, contar("SELECT COUNT(*) FROM membresia WHERE usuario_id = ?", superadmin.getId()));
		// Dos registros en la escuela destino: el que la crea y el que ya la encuentra; ninguno en la organización 1.
		List<Map<String, Object>> eventos = jdbc.queryForList(
				"SELECT accion, resumen FROM auditoria_evento WHERE id > ? AND organizacion_id = ? ORDER BY id",
				ultimoEvento, escuela);
		assertEquals(List.of(
				Map.of("accion", "CREATE", "resumen", "PLATAFORMA ACCESO_DADO usuario=#" + superadmin.getId()),
				Map.of("accion", "UPDATE", "resumen",
						"PLATAFORMA ACCESO_DADO usuario=#" + superadmin.getId() + " sinCambios=SI")),
				eventos.stream().map(e -> Map.of("accion", e.get("accion"), "resumen", e.get("resumen"))).toList());
		assertEquals(0, contar("SELECT COUNT(*) FROM auditoria_evento WHERE id > ? AND organizacion_id = ? AND endpoint = ?",
				ultimoEvento, ORG1, acceso(escuela)));
	}

	@Test
	void propietarioInactiva_seReactiva_sinFilaNueva() throws Exception {
		String marca = marca();
		long escuela = escuela("reactivar-" + marca);
		Usuario superadmin = superadmin("reactivar-" + marca);
		membresia(superadmin, escuela, "PROPIETARIO", false);
		long id = contar("SELECT id FROM membresia WHERE usuario_id = ? AND organizacion_id = ?", superadmin.getId(),
				escuela);
		long ultimoEvento = contar("SELECT COALESCE(MAX(id), 0) FROM auditoria_evento");

		leer(post(acceso(escuela)), sesion(superadmin), 200);

		assertEquals(1, contar("SELECT COUNT(*) FROM membresia WHERE usuario_id = ?", superadmin.getId()));
		assertEquals(id, contar("SELECT id FROM membresia WHERE usuario_id = ? AND activa = TRUE", superadmin.getId()));
		assertEquals(List.of("UPDATE"), jdbc.queryForList(
				"SELECT accion FROM auditoria_evento WHERE id > ? AND organizacion_id = ?", String.class, ultimoEvento,
				escuela));
		assertEquals(List.of("PLATAFORMA ACCESO_REACTIVADO usuario=#" + superadmin.getId()), jdbc.queryForList(
				"SELECT resumen FROM auditoria_evento WHERE id > ? AND organizacion_id = ?", String.class, ultimoEvento,
				escuela));
	}

	@Test
	void escuelaDesactivada_409_yNoSeCreaNada() throws Exception {
		String marca = marca();
		long escuela = escuela("inactiva-" + marca);
		assertEquals(1, jdbc.update("UPDATE organizacion SET activa = FALSE WHERE id = ?", escuela));
		Usuario superadmin = superadmin("inactiva-" + marca);
		Cookie sesion = sesion(superadmin);
		long ultimoEvento = contar("SELECT COALESCE(MAX(id), 0) FROM auditoria_evento");

		MvcResult r = mvc.perform(post(acceso(escuela)).cookie(sesion)).andReturn();
		assertEquals(409, r.getResponse().getStatus(), r.getResponse().getContentAsString());
		assertEquals("La escuela está desactivada.",
				json.readTree(r.getResponse().getContentAsString()).get("mensaje").asText());

		assertEquals(0, contar("SELECT COUNT(*) FROM membresia WHERE usuario_id = ?", superadmin.getId()));
		assertEquals(0, contar("SELECT COUNT(*) FROM auditoria_evento WHERE id > ? AND organizacion_id = ?",
				ultimoEvento, escuela));
		assertEquals(0, contar("SELECT COUNT(*) FROM auditoria_evento WHERE id > ? AND organizacion_id = ? AND resumen LIKE ?",
				ultimoEvento, ORG1, "PLATAFORMA ACCESO_%"));
	}

	@Test
	void otrasMembresias_seQuedan_yGanaPropietario() throws Exception {
		String marca = marca();
		long escuela = escuela("gestor-" + marca);
		Usuario superadmin = superadmin("gestor-" + marca);
		membresia(superadmin, escuela, "ADMINISTRADOR", true);

		leer(post(acceso(escuela)), sesion(superadmin), 200);

		assertEquals(Set.of("ADMINISTRADOR", "PROPIETARIO"), Set.copyOf(jdbc.queryForList(
				"SELECT rol FROM membresia WHERE usuario_id = ? AND organizacion_id = ? AND activa = TRUE",
				String.class, superadmin.getId(), escuela)));
		assertEquals(2, contar("SELECT COUNT(*) FROM membresia WHERE usuario_id = ?", superadmin.getId()));
	}

	@Test
	void otroPropietario_leQuitaElRol_conLaGestionDeMiembros() throws Exception {
		String marca = marca();
		long escuela = escuela("quitar-" + marca);
		Usuario dueno = cuenta("dueno-q-" + marca, "Duena", "Ficticia");
		membresia(dueno, escuela, "PROPIETARIO", true);
		Usuario superadmin = superadmin("quitar-" + marca);
		Cookie sesionSuperadmin = sesion(superadmin);
		leer(post(acceso(escuela)), sesionSuperadmin, 200);

		leer(delete("/api/miembros/" + superadmin.getId() + "/roles/PROPIETARIO"), sesion(dueno), 200);

		assertEquals(0, contar("SELECT COUNT(*) FROM membresia WHERE usuario_id = ? AND activa = TRUE",
				superadmin.getId()));
		assertFalse(escuelaEnLista(leer(get(ESCUELAS), sesionSuperadmin, 200), escuela).get("soyPropietario")
				.asBoolean());
		// Sin el rol, ya no entra en la escuela.
		assertEquals(403, mvc.perform(post("/api/auth/organizacion").cookie(sesionSuperadmin)
				.contentType(MediaType.APPLICATION_JSON).content("{\"organizacionId\":" + escuela + "}")).andReturn()
				.getResponse().getStatus());
	}

	// ------------------------------------------------------------------ marca de acceso de plataforma (V32_21)

	@Test
	void marca_alCrear_alReactivar_yNuncaSobreUnaPropietarioReal() throws Exception {
		String marca = marca();
		long nueva = escuela("marca-nueva-" + marca);
		long inactiva = escuela("marca-inactiva-" + marca);
		long real = escuela("marca-real-" + marca);
		Usuario superadmin = superadmin("marca-" + marca);
		membresia(superadmin, inactiva, "PROPIETARIO", false);
		membresia(superadmin, real, "PROPIETARIO", true);
		Cookie sesion = sesion(superadmin);

		leer(post(acceso(nueva)), sesion, 200);
		leer(post(acceso(inactiva)), sesion, 200);
		leer(post(acceso(real)), sesion, 200);

		assertTrue(accesoPlataforma(superadmin, nueva), "la crea «Darme acceso»: marcada");
		assertTrue(accesoPlataforma(superadmin, inactiva), "la reactiva «Darme acceso»: marcada");
		assertFalse(accesoPlataforma(superadmin, real), "ya era propietario real: no cambia");

		// Repetir no cambia nada: la creada sigue marcada y la real sigue sin marca.
		leer(post(acceso(nueva)), sesion, 200);
		leer(post(acceso(real)), sesion, 200);
		assertTrue(accesoPlataforma(superadmin, nueva));
		assertFalse(accesoPlataforma(superadmin, real));

		// La lectura de Miembros lo dice en el rol.
		Usuario dueno = cuenta("dueno-marca-" + marca, "Duena", "Ficticia");
		membresia(dueno, nueva, "PROPIETARIO", true);
		JsonNode roles = miembro(leer(get("/api/miembros"), sesion(dueno), 200), superadmin.getId()).get("roles");
		assertTrue(roles.get(0).get("accesoPlataforma").asBoolean(), roles.toString());
		JsonNode rolesDueno = miembro(leer(get("/api/miembros"), sesion(dueno), 200), dueno.getId()).get("roles");
		assertFalse(rolesDueno.get(0).get("accesoPlataforma").asBoolean(), rolesDueno.toString());
	}

	@Test
	void marca_enLaOrganizacion1_elSuperadminPropietarioRealNoSeMarca() throws Exception {
		String marca = marca();
		Usuario superadmin = superadmin("org1-" + marca);
		membresia(superadmin, ORG1, "PROPIETARIO", true);
		try {
			leer(post(acceso(ORG1)), sesion(superadmin), 200);
			assertFalse(accesoPlataforma(superadmin, ORG1));
			assertEquals(1, contar("SELECT COUNT(*) FROM membresia WHERE usuario_id = ?", superadmin.getId()));
		} finally {
			// Solo la fila que este caso añadió a la organización 1.
			jdbc.update("DELETE FROM membresia WHERE usuario_id = ? AND organizacion_id = ?", superadmin.getId(), ORG1);
		}
	}

	@Test
	void propietarioReal_noSePuedeQuitarSiSoloQuedaElSuperadminConMarca_409() throws Exception {
		String marca = marca();
		long escuela = escuela("solo-plat-" + marca);
		Usuario dueno = cuenta("dueno-sp-" + marca, "Duena", "Ficticia");
		membresia(dueno, escuela, "PROPIETARIO", true);
		Usuario superadmin = superadmin("solo-plat-" + marca);
		leer(post(acceso(escuela)), sesion(superadmin), 200);

		assertSinPropietario(delete(rolPropietario(dueno)), sesion(dueno));

		assertEquals(1, contar(PROPIETARIO_ACTIVO, dueno.getId(), escuela), "el 409 no cambia nada");
		assertEquals(1, contar(PROPIETARIO_ACTIVO, superadmin.getId(), escuela));
	}

	@Test
	void superadminConMarca_noPuedeQuitarAlUltimoPropietarioReal_409() throws Exception {
		String marca = marca();
		long escuela = escuela("quita-real-" + marca);
		Usuario dueno = cuenta("dueno-qr-" + marca, "Duena", "Ficticia");
		membresia(dueno, escuela, "PROPIETARIO", true);
		Usuario superadmin = superadmin("quita-real-" + marca);
		Cookie sesion = sesion(superadmin);
		leer(post(acceso(escuela)), sesion, 200);

		assertSinPropietario(delete(rolPropietario(dueno)), sesionEn(sesion, escuela));

		assertEquals(1, contar(PROPIETARIO_ACTIVO, dueno.getId(), escuela), "el 409 no cambia nada");
	}

	@Test
	void superadminConMarca_seQuitaASiMismo_sinNingunPropietarioReal_200() throws Exception {
		String marca = marca();
		long escuela = escuela("sin-real-" + marca);
		Usuario superadmin = superadmin("sin-real-" + marca);
		Cookie sesion = sesion(superadmin);
		leer(post(acceso(escuela)), sesion, 200);
		assertEquals(0, contar("""
				SELECT COUNT(*) FROM membresia WHERE organizacion_id = ? AND rol = 'PROPIETARIO' AND activa = TRUE
				  AND acceso_plataforma = FALSE""", escuela), "ningún propietario real");

		leer(delete(rolPropietario(superadmin)), sesionEn(sesion, escuela), 200);

		assertEquals(0, contar(PROPIETARIO_ACTIVO, superadmin.getId(), escuela));
	}

	@Test
	void otroPropietario_leQuitaLaMarcada_sinNingunPropietarioReal_200() throws Exception {
		String marca = marca();
		long escuela = escuela("dos-plat-" + marca);
		Usuario uno = superadmin("dos-plat-a" + marca);
		Usuario otro = superadmin("dos-plat-b" + marca);
		Cookie sesionUno = sesion(uno);
		leer(post(acceso(escuela)), sesionUno, 200);
		leer(post(acceso(escuela)), sesion(otro), 200);

		leer(delete(rolPropietario(otro)), sesionEn(sesionUno, escuela), 200);

		assertEquals(0, contar(PROPIETARIO_ACTIVO, otro.getId(), escuela));
		assertEquals(1, contar(PROPIETARIO_ACTIVO, uno.getId(), escuela));
	}

	@Test
	void dosPropietariosRealesYElSuperadmin_quitarAUnReal_200_yAlSegundo409() throws Exception {
		String marca = marca();
		long escuela = escuela("dos-reales-" + marca);
		Usuario a = cuenta("real-a-" + marca, "Real", "A");
		Usuario b = cuenta("real-b-" + marca, "Real", "B");
		membresia(a, escuela, "PROPIETARIO", true);
		membresia(b, escuela, "PROPIETARIO", true);
		Usuario superadmin = superadmin("dos-reales-" + marca);
		Cookie sesion = sesion(superadmin);
		leer(post(acceso(escuela)), sesion, 200);
		Cookie enLaEscuela = sesionEn(sesion, escuela);

		leer(delete(rolPropietario(a)), enLaEscuela, 200);
		assertEquals(0, contar(PROPIETARIO_ACTIVO, a.getId(), escuela));

		// Queda un real y el superadmin: el real ya no se quita (ni él mismo ni el superadmin).
		assertSinPropietario(delete(rolPropietario(b)), enLaEscuela);
		assertSinPropietario(delete(rolPropietario(b)), sesion(b));
		assertEquals(1, contar(PROPIETARIO_ACTIVO, b.getId(), escuela));
	}

	/** Como en Moi's Kim Do: el superadmin es propietario real (sin marca) y su propiedad sigue protegida. */
	@Test
	void superadminPropietarioReal_sinMarca_sigueProtegido_409() throws Exception {
		String marca = marca();
		long escuela = escuela("como-org1-" + marca);
		Usuario duenoSuperadmin = superadmin("como-org1-a" + marca);
		membresia(duenoSuperadmin, escuela, "PROPIETARIO", true);
		Usuario visitante = superadmin("como-org1-b" + marca);
		leer(post(acceso(escuela)), sesion(visitante), 200);
		Cookie sesionDueno = sesion(duenoSuperadmin);
		leer(post(acceso(escuela)), sesionDueno, 200);
		assertFalse(accesoPlataforma(duenoSuperadmin, escuela), "su «Darme acceso» no le cambia nada");
		assertTrue(accesoPlataforma(visitante, escuela));

		assertSinPropietario(delete(rolPropietario(duenoSuperadmin)), sesionDueno);
		assertSinPropietario(delete(rolPropietario(duenoSuperadmin)), sesionEn(sesion(visitante), escuela));
		assertEquals(1, contar(PROPIETARIO_ACTIVO, duenoSuperadmin.getId(), escuela));

		// El visitante con marca sí se va.
		leer(delete(rolPropietario(visitante)), sesionDueno, 200);
		assertEquals(0, contar(PROPIETARIO_ACTIVO, visitante.getId(), escuela));
	}

	/**
	 * Fija el comportamiento ACTUAL, no una regla decidida: un propietario real que, desde Miembros, vuelve a dar
	 * PROPIETARIO al superadmin (su membresía marcada e inactiva) la reactiva y la marca SE CONSERVA, así que sigue sin
	 * contar como propietario. DECISIÓN PENDIENTE del propietario: si dar el rol desde Miembros debería convertirla en
	 * real (quitar la marca). Si se decide que sí, este test cambia.
	 */
	@Test
	void darRolPropietario_desdeMiembros_sobreLaMarcadaInactiva_reactivaYConservaLaMarca() throws Exception {
		String marca = marca();
		long escuela = escuela("dar-rol-" + marca);
		Usuario dueno = cuenta("dueno-dr-" + marca, "Duena", "Ficticia");
		membresia(dueno, escuela, "PROPIETARIO", true);
		Usuario superadmin = superadmin("dar-rol-" + marca);
		leer(post(acceso(escuela)), sesion(superadmin), 200);
		Cookie sesionDueno = sesion(dueno);
		leer(delete(rolPropietario(superadmin)), sesionDueno, 200);
		assertEquals(0, contar(PROPIETARIO_ACTIVO, superadmin.getId(), escuela));
		assertTrue(accesoPlataforma(superadmin, escuela), "quitada, sigue marcada");

		leer(put(rolPropietario(superadmin)), sesionDueno, 200);

		assertEquals(1, contar(PROPIETARIO_ACTIVO, superadmin.getId(), escuela), "reactivada");
		assertTrue(accesoPlataforma(superadmin, escuela), "conserva la marca (decisión pendiente)");
		// Por eso el dueño sigue siendo el único propietario real.
		assertSinPropietario(delete(rolPropietario(dueno)), sesionDueno);
	}

	// ------------------------------------------------------------------ listado

	@Test
	void listado_soyPropietario_soloConPropietarioActiva() throws Exception {
		String marca = marca();
		long sinNada = escuela("lista-nada-" + marca);
		long conPropietario = escuela("lista-prop-" + marca);
		long conInactiva = escuela("lista-inactiva-" + marca);
		long conGestor = escuela("lista-gestor-" + marca);
		Usuario superadmin = superadmin("lista-" + marca);
		membresia(superadmin, conInactiva, "PROPIETARIO", false);
		membresia(superadmin, conGestor, "ADMINISTRADOR", true);
		Cookie sesion = sesion(superadmin);

		JsonNode antes = leer(get(ESCUELAS), sesion, 200);
		assertEquals(Set.of("id", "nombre", "tieneLogo", "marcaHeredada", "colorPrimario", "soyPropietario"),
				campos(antes.get(0)));
		for (long escuela : List.of(sinNada, conPropietario, conInactiva, conGestor)) {
			assertFalse(escuelaEnLista(antes, escuela).get("soyPropietario").asBoolean(), "escuela " + escuela);
		}

		leer(post(acceso(conPropietario)), sesion, 200);

		JsonNode despues = leer(get(ESCUELAS), sesion, 200);
		assertTrue(escuelaEnLista(despues, conPropietario).get("soyPropietario").asBoolean());
		assertFalse(escuelaEnLista(despues, sinNada).get("soyPropietario").asBoolean());
		assertFalse(escuelaEnLista(despues, conInactiva).get("soyPropietario").asBoolean());
		assertFalse(escuelaEnLista(despues, conGestor).get("soyPropietario").asBoolean());
		// Es de la sesión: otro superadmin no lo ve como suyo.
		JsonNode deOtro = leer(get(ESCUELAS), sesion(superadmin("lista-otro-" + marca)), 200);
		assertFalse(escuelaEnLista(deOtro, conPropietario).get("soyPropietario").asBoolean());
	}

	// ------------------------------------------------------------------ ayudas

	private static final String PROPIETARIO_ACTIVO = """
			SELECT COUNT(*) FROM membresia WHERE usuario_id = ? AND organizacion_id = ? AND rol = 'PROPIETARIO'
			  AND activa = TRUE""";

	private static String acceso(long escuela) {
		return ESCUELAS + "/" + escuela + "/acceso";
	}

	private static String rolPropietario(Usuario usuario) {
		return "/api/miembros/" + usuario.getId() + "/roles/PROPIETARIO";
	}

	private boolean accesoPlataforma(Usuario usuario, long escuela) {
		return Boolean.TRUE.equals(jdbc.queryForObject("""
				SELECT acceso_plataforma FROM membresia WHERE usuario_id = ? AND organizacion_id = ? AND rol = 'PROPIETARIO'""",
				Boolean.class, usuario.getId(), escuela));
	}

	/** La sesión pasada a la escuela ({@code POST /api/auth/organizacion}). */
	private Cookie sesionEn(Cookie sesion, long escuela) throws Exception {
		MvcResult cambio = mvc.perform(post("/api/auth/organizacion").cookie(sesion)
				.contentType(MediaType.APPLICATION_JSON).content("{\"organizacionId\":" + escuela + "}")).andReturn();
		assertEquals(200, cambio.getResponse().getStatus(), cambio.getResponse().getContentAsString());
		return new Cookie("jwt", json.readTree(cambio.getResponse().getContentAsString()).get("token").asText());
	}

	private void assertSinPropietario(MockHttpServletRequestBuilder peticion, Cookie cookie) throws Exception {
		MvcResult r = mvc.perform(peticion.cookie(cookie)).andReturn();
		assertEquals(409, r.getResponse().getStatus(), r.getResponse().getContentAsString());
		assertEquals("La escuela se quedaría sin propietario.",
				json.readTree(r.getResponse().getContentAsString()).get("mensaje").asText());
	}

	private static String marca() {
		return UUID.randomUUID().toString().substring(0, 8);
	}

	private long escuela(String etiqueta) {
		String slug = "it-acceso-" + etiqueta;
		jdbc.update("INSERT INTO organizacion (slug, nombre) VALUES (?, ?)", slug, "Escuela Acceso " + etiqueta);
		return jdbc.queryForObject("SELECT id FROM organizacion WHERE slug = ?", Long.class, slug);
	}

	private Usuario superadmin(String etiqueta) {
		String marca = etiqueta.substring(etiqueta.lastIndexOf('-') + 1);
		Usuario usuario = cuenta("superadmin-" + etiqueta, "Super", "Admin " + marca);
		assertEquals(1, jdbc.update("UPDATE usuario SET es_admin_plataforma = TRUE WHERE id = ?", usuario.getId()));
		return usuario;
	}

	private Usuario cuenta(String etiqueta, String nombre, String apellidos) {
		String email = "it-acceso-" + etiqueta + "@example.test";
		return TenantContext.calcularCon(ORG1, () -> {
			Usuario usuario = new Usuario();
			usuario.setNombre(nombre);
			usuario.setApellidos(apellidos);
			usuario.setEmail(email);
			usuario.setContrasena(encoder.encode(CLAVE));
			usuario.setAuthProvider(AuthProvider.LOCAL);
			return usuarios.save(usuario);
		});
	}

	private void membresia(Usuario usuario, long organizacion, String rol, boolean activa) {
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol, activa) VALUES (?, ?, ?, ?)",
				usuario.getId(), organizacion, rol, activa);
	}

	private Cookie sesion(Usuario usuario) throws Exception {
		MvcResult r = mvc.perform(post("/api/auth/signin").contentType(MediaType.APPLICATION_JSON)
				.content("{\"email\":\"" + usuario.getEmail() + "\",\"contrasena\":\"" + CLAVE + "\"}")).andReturn();
		assertEquals(200, r.getResponse().getStatus(), r.getResponse().getContentAsString());
		return new Cookie("jwt", json.readTree(r.getResponse().getContentAsString()).get("token").asText());
	}

	private JsonNode leer(MockHttpServletRequestBuilder peticion, Cookie cookie, int estado) throws Exception {
		MvcResult r = mvc.perform(peticion.cookie(cookie)).andReturn();
		assertEquals(estado, r.getResponse().getStatus(), r.getResponse().getContentAsString());
		String cuerpo = r.getResponse().getContentAsString();
		return cuerpo.isEmpty() ? json.nullNode() : json.readTree(cuerpo);
	}

	private long contar(String sql, Object... parametros) {
		Long valor = jdbc.queryForObject(sql, Long.class, parametros);
		return valor == null ? 0L : valor;
	}

	private static Set<String> campos(JsonNode nodo) {
		List<String> nombres = new ArrayList<>();
		nodo.fieldNames().forEachRemaining(nombres::add);
		return Set.copyOf(nombres);
	}

	private static JsonNode escuelaEnLista(JsonNode lista, long id) {
		for (JsonNode escuela : lista) {
			if (escuela.get("id").asLong() == id) {
				return escuela;
			}
		}
		throw new AssertionError("La escuela " + id + " no está en la lista");
	}

	private static JsonNode miembro(JsonNode pagina, long usuarioId) {
		for (JsonNode m : pagina.get("contenido")) {
			if (m.get("usuarioId").asLong() == usuarioId) {
				return m;
			}
		}
		return null;
	}

	private static boolean tieneRolActivo(JsonNode miembro, String rol) {
		for (JsonNode r : miembro.get("roles")) {
			if (rol.equals(r.get("rol").asText()) && r.get("activa").asBoolean()) {
				return true;
			}
		}
		return false;
	}
}
