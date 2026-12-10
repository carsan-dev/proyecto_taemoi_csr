package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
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
import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.AuthProvider;
import com.taemoi.project.entities.Usuario;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.AptoExamenPorTiempoService;
import com.taemoi.project.services.ConfiguracionDeportesService;
import com.taemoi.project.services.EmailService;
import com.taemoi.project.services.FiltroCumpleTiempo;
import com.taemoi.project.services.JwtService;
import com.taemoi.project.services.MesesQueAplican;

import jakarta.servlet.http.Cookie;

/**
 * Catálogo común de deportes, configuración de la escuela (PR-B; plan §5 «Configuración de la escuela», d576):
 * {@code GET/PUT /api/admin/configuracion/deportes} por HTTP real contra MySQL. Nombre visible, rayas y meses; todo o
 * nada; «Restablecer los de la federación»; los meses nuevos mueven «Cumple tiempo» y el apto automático; nada cambia en
 * otra escuela ni en el molde; solo el propietario.
 *
 * <p>Cada prueba usa un deporte propio del molde (creado por la API de plataforma y activado en dos escuelas
 * sintéticas); al terminar queda retirado del catálogo ({@code activo = false}). Datos inventados.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ConfiguracionDeportesIntegrationTest extends MySqlIntegrationTest {

	private static final long ORG1 = 1L;
	private static final String CLAVE = "Clave-Segura-123";
	private static final String RUTA = ConfiguracionDeportesService.RUTA;

	@Autowired MockMvc mvc;
	@Autowired ObjectMapper json;
	@Autowired JdbcTemplate jdbc;
	@Autowired JwtService jwtService;
	@Autowired UsuarioRepository usuarios;
	@Autowired PasswordEncoder encoder;
	@Autowired AlumnoRepository alumnos;
	@Autowired AptoExamenPorTiempoService aptoPorTiempo;

	@MockitoBean EmailService email;

	final String marca = UUID.randomUUID().toString().substring(0, 8);
	final List<Long> deportesCreados = new ArrayList<>();
	Cookie superadmin;

	@BeforeAll
	void preparar() throws Exception {
		Usuario admin = crearCuenta("it-conf-dep-superadmin-" + marca + "@example.test");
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
	void lectura_nombreDelCatalogo_gradosDeLaPlataforma_yMesesDeLaFederacion() throws Exception {
		Escenario e = escenario("lectura");
		JsonNode deporte = buscar(leer(e.dueno, get(RUTA), 200), e.codigo);
		assertEquals("IT Config lectura " + marca, deporte.get("deporte").asText());
		assertEquals("IT Config lectura " + marca, deporte.get("nombreVisible").asText());
		assertTrue(deporte.get("tieneGrados").asBoolean());
		assertFalse(deporte.get("rallasActivas").asBoolean());
		JsonNode grados = deporte.get("grados");
		assertEquals(List.of("BLANCO", "AMARILLO", "NEGRO_1_DAN"), textos(grados, "codigo"));
		assertEquals("TODOS", grados.get(0).get("aplicaA").asText());
		assertEquals("#FFFFFF", grados.get(0).get("color1").asText());
		assertEquals(3, grados.get(0).get("mesesMinimosMenor").asInt());
		assertEquals(3, grados.get(0).get("federacionMenor").asInt());
		assertEquals(6, grados.get(0).get("federacionAdulto").asInt());
		assertTrue(grados.get(2).get("federacionMenor").isNull());
		assertEquals(24, grados.get(2).get("federacionAdulto").asInt());

		JsonNode sinGrados = buscar(leer(e.dueno, get(RUTA), 200), e.codigoSinGrados);
		assertFalse(sinGrados.get("tieneGrados").asBoolean());
		assertEquals(0, sinGrados.get("grados").size());

		java.util.Set<String> campos = new java.util.TreeSet<>();
		deporte.fieldNames().forEachRemaining(campos::add);
		assertEquals(new java.util.TreeSet<>(List.of("codigo", "deporte", "grados", "nombreVisible", "rallasActivas",
				"tieneGrados")), campos);
		// La escuela solo ve lo suyo, por orden: los dos deportes que imparte.
		assertEquals(List.of(e.codigo, e.codigoSinGrados), textos(leer(e.dueno, get(RUTA), 200), "codigo"));
	}

	// ------------------------------------------------------------------ guardar

	@Test
	void guardar_nombreRayasYMeses_soloEnEsaEscuela_conRegistro() throws Exception {
		Escenario e = escenario("guardar");
		String otra = huellaEscuela(e.b) + huellaMolde();
		JsonNode grados = buscar(leer(e.dueno, get(RUTA), 200), e.codigo).get("grados");
		long blanco = grados.get(0).get("id").asLong();
		long amarillo = grados.get(1).get("id").asLong();

		ArrayNode cuerpo = json.createArrayNode();
		cuerpo.add(deporte(e.codigo, "  Taekwondo del club  ", true, meses(blanco, 4, 7), meses(amarillo, null, 9)));
		JsonNode respuesta = buscar(leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON)
				.content(cuerpo.toString()), 200), e.codigo);
		assertEquals("Taekwondo del club", respuesta.get("nombreVisible").asText());
		assertTrue(respuesta.get("rallasActivas").asBoolean());
		assertEquals(4, respuesta.get("grados").get(0).get("mesesMinimosMenor").asInt());
		assertEquals(3, respuesta.get("grados").get(0).get("federacionMenor").asInt(), "la federación no cambia");
		assertTrue(respuesta.get("grados").get(1).get("mesesMinimosMenor").isNull());

		assertEquals("Taekwondo del club",
				jdbc.queryForObject("SELECT nombre FROM disciplina WHERE id = ?", String.class, e.disciplinaA));
		assertEquals(7, jdbc.queryForObject("SELECT meses_minimos_adulto FROM grado WHERE id = ?", Integer.class, blanco));
		// El grado no listado no cambia.
		assertEquals(24, jdbc.queryForObject("SELECT meses_minimos_adulto FROM grado WHERE organizacion_id = ? AND codigo = "
				+ "'NEGRO_1_DAN'", Integer.class, e.a));
		assertEquals(otra, huellaEscuela(e.b) + huellaMolde(), "ni la otra escuela ni el molde");

		List<String> registro = jdbc.queryForList("""
				SELECT CONCAT(modulo, ' ', resumen) FROM auditoria_evento WHERE organizacion_id = ? ORDER BY id""",
				String.class, e.a);
		assertTrue(registro.contains("deportes DEPORTES CONFIGURADOS disciplina=#" + e.disciplinaA
				+ " nombre=SI gradosConMesesCambiados=2"), registro.toString());
		assertTrue(registro.contains("rallas RALLAS ACTIVADAS disciplina=#" + e.disciplinaA), registro.toString());

		// Lo mismo otra vez: nada cambia ni se registra.
		String antes = huellaEscuela(e.a);
		leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON).content(cuerpo.toString()), 200);
		assertEquals(antes, huellaEscuela(e.a));
		assertEquals(2, eventosDeConfiguracion(e.a));
	}

	@Test
	void guardar_todoONada_400SinCambiarNada() throws Exception {
		Escenario e = escenario("nada");
		JsonNode grados = buscar(leer(e.dueno, get(RUTA), 200), e.codigo).get("grados");
		long blanco = grados.get(0).get("id").asLong();
		long gradoDeOtraEscuela = jdbc.queryForObject(
				"SELECT id FROM grado WHERE organizacion_id = ? AND codigo = 'BLANCO'", Long.class, e.b);
		ObjectNode bueno = deporte(e.codigo, "Nombre nuevo", true, meses(blanco, 1, 1));
		List<ArrayNode> malos = List.of(
				lista(),
				lista(bueno, deporte("NO_LO_IMPARTE_" + marca, "X", null)),
				lista(bueno, deporte(e.codigo, "Otro", null)),
				lista(bueno, deporte(e.codigoSinGrados, "   ", null)),
				lista(bueno, deporte(e.codigoSinGrados, "x".repeat(101), null)),
				lista(bueno, deporte(e.codigoSinGrados, "Pilates", true)),
				lista(deporte(e.codigo, "Nombre nuevo", true, meses(blanco, 1, 1), meses(gradoDeOtraEscuela, 1, 1))),
				lista(deporte(e.codigo, "Nombre nuevo", true, meses(blanco, 1, 1), meses(blanco, 2, 2))),
				lista(deporte(e.codigo, "Nombre nuevo", true, meses(blanco, 121, 1))),
				lista(deporte(e.codigo, "Nombre nuevo", true, meses(blanco, 1, -1))),
				// d591: NEGRO_1_DAN es solo de adultos.
				lista(deporte(e.codigo, "Nombre nuevo", true, meses(blanco, 1, 1),
						meses(grados.get(2).get("id").asLong(), 5, 24))));
		String antes = huellaEscuela(e.a) + huellaEscuela(e.b) + huellaMolde();
		for (ArrayNode malo : malos) {
			JsonNode error = leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON).content(malo.toString()), 400);
			assertFalse(error.get("mensaje").asText().isBlank(), malo.toString());
			assertEquals(antes, huellaEscuela(e.a) + huellaEscuela(e.b) + huellaMolde(), malo.toString());
		}
		assertEquals(400, mvc.perform(put(RUTA).cookie(e.dueno).contentType(MediaType.APPLICATION_JSON).content("{"))
				.andReturn().getResponse().getStatus());
		assertEquals(antes, huellaEscuela(e.a) + huellaEscuela(e.b) + huellaMolde());
		assertEquals(0, eventosDeConfiguracion(e.a));
	}

	@Test
	void mesesQueNoAplican_d591_400ConMotivo_yLosHeredadosSeConservan() throws Exception {
		Escenario e = escenario("d591");
		JsonNode grados = buscar(leer(e.dueno, get(RUTA), 200), e.codigo).get("grados");
		long amarillo = grados.get(1).get("id").asLong();
		long negro = grados.get(2).get("id").asLong();
		String antes = huellaEscuela(e.a);

		JsonNode menores = leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON)
				.content(lista(deporte(e.codigo, "IT", null, meses(negro, 5, 24))).toString()), 400);
		assertEquals(MesesQueAplican.MENOR_NO_APLICA, menores.get("mensaje").asText());
		assertEquals(antes, huellaEscuela(e.a));

		// AMARILLO solo de menores en esta escuela, y heredado con meses de adultos (como el kickboxing de Moiskimdo).
		jdbc.update("UPDATE grado SET aplica_a = 'MENORES' WHERE id = ?", amarillo);
		String heredado = huellaEscuela(e.a);
		String nombre = buscar(leer(e.dueno, get(RUTA), 200), e.codigo).get("nombreVisible").asText();
		// Tal cual (2/4): vale y no cambia nada.
		leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON)
				.content(lista(deporte(e.codigo, nombre, null, meses(amarillo, 2, 4))).toString()), 200);
		assertEquals(heredado, huellaEscuela(e.a));
		// Cambiar los meses de adultos que no aplican: 400.
		JsonNode adultos = leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON)
				.content(lista(deporte(e.codigo, nombre, null, meses(amarillo, 2, 5))).toString()), 400);
		assertEquals(MesesQueAplican.ADULTO_NO_APLICA, adultos.get("mensaje").asText());
		assertEquals(heredado, huellaEscuela(e.a));
		// Vaciarlos sí, y los de menores se pueden cambiar.
		leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON)
				.content(lista(deporte(e.codigo, nombre, null, meses(amarillo, 3, null))).toString()), 200);
		assertEquals(java.util.Arrays.asList(3, null), jdbc.query(
				"SELECT meses_minimos_menor, meses_minimos_adulto FROM grado WHERE id = ?",
				(rs, n) -> java.util.Arrays.asList((Integer) rs.getObject(1), (Integer) rs.getObject(2)), amarillo)
				.get(0));
	}

	@Test
	void restablecer_losDeLaFederacion_yLosMesesMuevenCumpleTiempoYElApto() throws Exception {
		Escenario e = escenario("meses");
		JsonNode deporte = buscar(leer(e.dueno, get(RUTA), 200), e.codigo);
		long blanco = deporte.get("grados").get(0).get("id").asLong();
		// Menor en BLANCO desde hace 6 meses: con los 3 de la federación cumple.
		long alumno = inscribir(e.a, e.disciplinaA, "BLANCO", LocalDate.now().minusMonths(6));
		assertTrue(cumplen(e.a).contains(alumno));

		ArrayNode subir = lista(deporte(e.codigo, deporte.get("nombreVisible").asText(), null, meses(blanco, 12, 12)));
		leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON).content(subir.toString()), 200);
		assertFalse(cumplen(e.a).contains(alumno), "con 12 meses ya no cumple");
		aptoPorTiempo.marcarAptosPorTiempo(e.a);
		assertEquals(Boolean.FALSE, apto(alumno));

		// «Restablecer los de la federación»: la pantalla manda los valores federacion*.
		JsonNode leido = buscar(leer(e.dueno, get(RUTA), 200), e.codigo);
		ArrayNode restablecer = json.createArrayNode();
		ObjectNode d = deporte(e.codigo, leido.get("nombreVisible").asText(), null);
		ArrayNode g = d.putArray("grados");
		for (JsonNode grado : leido.get("grados")) {
			ObjectNode m = json.createObjectNode();
			m.put("id", grado.get("id").asLong());
			m.set("mesesMinimosMenor", grado.get("federacionMenor"));
			m.set("mesesMinimosAdulto", grado.get("federacionAdulto"));
			g.add(m);
		}
		restablecer.add(d);
		JsonNode tras = buscar(leer(e.dueno, put(RUTA).contentType(MediaType.APPLICATION_JSON)
				.content(restablecer.toString()), 200), e.codigo);
		for (JsonNode grado : tras.get("grados")) {
			assertEquals(grado.get("federacionMenor"), grado.get("mesesMinimosMenor"), grado.toString());
			assertEquals(grado.get("federacionAdulto"), grado.get("mesesMinimosAdulto"), grado.toString());
		}
		assertEquals(0, contar("""
				SELECT COUNT(*) FROM grado g JOIN deporte_grado dg ON dg.id = g.deporte_grado_id
				WHERE g.organizacion_id = ? AND (NOT (g.meses_minimos_menor <=> dg.meses_minimos_menor)
				                                  OR NOT (g.meses_minimos_adulto <=> dg.meses_minimos_adulto))""", e.a));
		assertTrue(cumplen(e.a).contains(alumno), "con los 3 de la federación vuelve a cumplir");
		aptoPorTiempo.marcarAptosPorTiempo(e.a);
		assertEquals(Boolean.TRUE, apto(alumno), "y el apto automático lo marca");
	}

	// ------------------------------------------------------------------ permisos

	@Test
	void soloElPropietario_gestorYPlataforma403_sinSesion401() throws Exception {
		Escenario e = escenario("permisos");
		Usuario gestor = crearCuenta("it-conf-dep-gestor-" + marca + "@example.test");
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, 'ADMINISTRADOR')",
				gestor.getId(), e.a);
		Cookie cookieGestor = new Cookie("jwt", jwtService.generateToken(gestor, 600_000, e.a));
		String cuerpo = lista(deporte(e.codigo, "Cambiado", true)).toString();
		String antes = huellaEscuela(e.a);
		for (Cookie sinPermiso : List.of(cookieGestor, superadmin)) {
			assertEquals(403, mvc.perform(get(RUTA).cookie(sinPermiso)).andReturn().getResponse().getStatus());
			assertEquals(403, mvc.perform(put(RUTA).cookie(sinPermiso).contentType(MediaType.APPLICATION_JSON)
					.content(cuerpo)).andReturn().getResponse().getStatus());
		}
		assertEquals(401, mvc.perform(get(RUTA)).andReturn().getResponse().getStatus());
		assertEquals(401, mvc.perform(put(RUTA).contentType(MediaType.APPLICATION_JSON).content(cuerpo)).andReturn()
				.getResponse().getStatus());
		assertEquals(antes, huellaEscuela(e.a));
	}

	// ------------------------------------------------------------------ apoyo

	/** Dos escuelas (A con propietario) que imparten un deporte nuevo con grados; A además uno sin grados. */
	private record Escenario(long a, long b, String codigo, String codigoSinGrados, long disciplinaA, Cookie dueno) {
	}

	private Escenario escenario(String sufijo) throws Exception {
		long conGrados = crearDeporte("IT Config " + sufijo + " " + marca, true);
		long sinGrados = crearDeporte("IT Config sin grados " + sufijo + " " + marca, false);
		long a = escuela(sufijo + "-a");
		long b = escuela(sufijo + "-b");
		leer(superadmin, post(rutaEscuela(a, conGrados)), 201);
		leer(superadmin, post(rutaEscuela(a, sinGrados)), 201);
		leer(superadmin, post(rutaEscuela(b, conGrados)), 201);
		String codigo = jdbc.queryForObject("SELECT codigo FROM deporte WHERE id = ?", String.class, conGrados);
		String codigoSinGrados = jdbc.queryForObject("SELECT codigo FROM deporte WHERE id = ?", String.class, sinGrados);
		long disciplinaA = jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ? AND deporte_id = ?",
				Long.class, a, conGrados);
		Usuario dueno = crearCuenta("it-conf-dep-" + sufijo + "-" + marca + "@example.test");
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, 'PROPIETARIO')", dueno.getId(),
				a);
		return new Escenario(a, b, codigo, codigoSinGrados, disciplinaA,
				new Cookie("jwt", jwtService.generateToken(dueno, 600_000, a)));
	}

	/** Un deporte nuevo del molde: con grados BLANCO (3/6), AMARILLO (2/4) y NEGRO_1_DAN adultos (—/24). */
	private long crearDeporte(String nombre, boolean conGrados) throws Exception {
		ObjectNode f = json.createObjectNode();
		f.put("nombre", nombre);
		f.put("tieneGrados", conGrados);
		f.put("edadAdulto", 14);
		f.put("permiteCompeticion", false);
		f.put("requiereLicencia", false);
		ArrayNode grados = f.putArray("grados");
		if (conGrados) {
			grados.add(gradoMolde("Blanco", "#FFFFFF", "TODOS", 3, 6));
			grados.add(gradoMolde("Amarillo", "#FFD700", "TODOS", 2, 4));
			grados.add(gradoMolde("Negro 1º Dan", "#000000", "ADULTOS", null, 24));
		}
		long id = leer(superadmin, post("/api/plataforma/deportes").contentType(MediaType.APPLICATION_JSON)
				.content(f.toString()), 201).get("id").asLong();
		deportesCreados.add(id);
		return id;
	}

	private ObjectNode gradoMolde(String nombre, String color, String aplicaA, Integer menor, Integer adulto) {
		ObjectNode g = json.createObjectNode();
		g.put("nombre", nombre);
		g.put("color1", color);
		g.putNull("color2");
		g.put("aplicaA", aplicaA);
		g.put("requiereExamen", true);
		poner(g, "mesesMinimosMenor", menor);
		poner(g, "mesesMinimosAdulto", adulto);
		return g;
	}

	private ObjectNode deporte(String codigo, String nombre, Boolean rallas, ObjectNode... meses) {
		ObjectNode d = json.createObjectNode();
		d.put("codigo", codigo);
		d.put("nombreVisible", nombre);
		if (rallas == null) {
			d.putNull("rallasActivas");
		} else {
			d.put("rallasActivas", rallas);
		}
		if (meses.length > 0) {
			ArrayNode g = d.putArray("grados");
			for (ObjectNode m : meses) {
				g.add(m);
			}
		}
		return d;
	}

	private ObjectNode meses(long gradoId, Integer menor, Integer adulto) {
		ObjectNode m = json.createObjectNode();
		m.put("id", gradoId);
		poner(m, "mesesMinimosMenor", menor);
		poner(m, "mesesMinimosAdulto", adulto);
		return m;
	}

	private static void poner(ObjectNode nodo, String campo, Integer valor) {
		if (valor == null) {
			nodo.putNull(campo);
		} else {
			nodo.put(campo, valor);
		}
	}

	private ArrayNode lista(ObjectNode... deportes) {
		ArrayNode l = json.createArrayNode();
		for (ObjectNode d : deportes) {
			l.add(d);
		}
		return l;
	}

	private String rutaEscuela(long escuela, long deporte) {
		return "/api/plataforma/escuelas/" + escuela + "/deportes/" + deporte;
	}

	private long escuela(String sufijo) {
		String slug = "it-conf-dep-" + sufijo + "-" + marca;
		jdbc.update("INSERT INTO organizacion (slug, nombre) VALUES (?, ?)", slug, "Escuela IT config " + sufijo + " "
				+ marca);
		return jdbc.queryForObject("SELECT id FROM organizacion WHERE slug = ?", Long.class, slug);
	}

	/** Un alumno menor (nacido en 2018) inscrito en el grado dado desde esa fecha. */
	private long inscribir(long escuela, long disciplina, String grado, LocalDate desde) {
		int expediente = (int) (Math.abs(UUID.randomUUID().getMostSignificantBits()) % 1_000_000_000);
		jdbc.update("""
				INSERT INTO alumno (activo, apellidos, autorizacion_web, direccion, fecha_nacimiento, nombre,
				  numero_expediente, telefono, tiene_derecho_examen, organizacion_id)
				VALUES (TRUE, 'PRUEBA', 1, 'Calle 1', '2018-01-01', 'IT config', ?, '600000000', 0, ?)""", expediente,
				escuela);
		long alumno = jdbc.queryForObject("SELECT id FROM alumno WHERE numero_expediente = ? AND organizacion_id = ?",
				Long.class, expediente, escuela);
		long gradoId = jdbc.queryForObject("SELECT id FROM grado WHERE organizacion_id = ? AND codigo = ?", Long.class,
				escuela, grado);
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, apto_quitado_a_mano, medias_rallas, alumno_id,
				  competidor, principal, tiene_licencia, organizacion_id, fecha_alta, fecha_alta_inicial, disciplina_id,
				  grado_id, fecha_grado)
				VALUES (TRUE, 0, FALSE, 0, ?, 0, 1, 0, ?, '2024-09-01', '2024-09-01', ?, ?, ?)""", alumno, escuela,
				disciplina, gradoId, java.sql.Date.valueOf(desde));
		return alumno;
	}

	private java.util.Set<Long> cumplen(long escuela) {
		return TenantContext.calcularCon(escuela, () -> alumnos.findAll(FiltroCumpleTiempo.de(LocalDate.now(), null))
				.stream().map(Alumno::getId).collect(Collectors.toSet()));
	}

	private long eventosDeConfiguracion(long org) {
		return contar("SELECT COUNT(*) FROM auditoria_evento WHERE organizacion_id = ? AND modulo IN ('deportes', 'rallas')",
				org);
	}

	private Boolean apto(long alumno) {
		return jdbc.queryForObject("SELECT apto_para_examen FROM alumno_deporte WHERE alumno_id = ?", Boolean.class,
				alumno);
	}

	private String huellaMolde() {
		return huella("SELECT * FROM deporte ORDER BY id") + huella("SELECT * FROM deporte_grado ORDER BY id");
	}

	private String huellaEscuela(long org) {
		return huella("SELECT * FROM disciplina WHERE organizacion_id = ? ORDER BY id", org)
				+ huella("SELECT * FROM grado WHERE organizacion_id = ? ORDER BY id", org);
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

	private static JsonNode buscar(JsonNode lista, String codigo) {
		for (JsonNode n : lista) {
			if (n.get("codigo").asText().equals(codigo)) {
				return n;
			}
		}
		throw new AssertionError("No está " + codigo + " en " + lista);
	}

	private JsonNode leer(Cookie sesion, MockHttpServletRequestBuilder peticion, int estado) throws Exception {
		MvcResult resultado = mvc.perform(peticion.cookie(sesion)).andReturn();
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
