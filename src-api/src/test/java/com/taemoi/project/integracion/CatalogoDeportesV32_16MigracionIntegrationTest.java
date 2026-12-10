package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import javax.sql.DataSource;

import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.EncodedResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ScriptUtils;

/**
 * V32_16 (catálogo común de deportes, paso AMPLIAR; docs/multi-escuela/fase4-catalogo-deportes-plan.md §4.1): crea el
 * molde de la plataforma ({@code deporte} y {@code deporte_grado}), lo siembra desde la organización 1 más «Gimnasia
 * acrobática» (grados de taekwondo, sin bloque; sin competición ni licencia, adulto a los 14) y enlaza
 * {@code disciplina.deporte_id} y {@code grado.deporte_grado_id} en todas las escuelas, sin cambiar ningún id ni ninguna
 * columna existente. Para con un error con nombre, antes de cambiar nada, ante un código fuera del molde, un sistema de
 * grados compartido o una organización 1 sin el catálogo del que se siembra el molde. Repetible tras un fallo a medias.
 *
 * <p>Ejecuta {@code docs/multi-escuela/precheck-catalogo-deportes.sql} antes y {@code postcheck-catalogo-deportes.sql}
 * después: la foto de invariantes (consultas 5 y 6) debe salir idéntica. Datos inventados.
 */
@Tag("migracion")
@Tag("migracion-antigua")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class CatalogoDeportesV32_16MigracionIntegrationTest extends MySqlIntegrationTest {

	private static final String ESQUEMA = "taemoi_v32_16_it";
	private static final String ESQUEMA_FALLOS = "taemoi_v32_16_fallos_it";
	private static final String ESQUEMA_BORDE_GRADO = "taemoi_v32_16_borde_grado_it";
	private static final String ESQUEMA_BORDE_GIMNASIA = "taemoi_v32_16_borde_gimnasia_it";
	private static final String V32_16 = "db/migration/V32_16__catalogo_deportes_plataforma.sql";

	private static final List<String> CODIGOS = List.of("TAEKWONDO", "KICKBOXING", "GIMNASIA_ACROBATICA", "PILATES",
			"DEFENSA_PERSONAL_FEMENINA", "ACONDICIONAMIENTO");
	private static final List<String> NOMBRES = List.of("Taekwondo", "Kickboxing", "Gimnasia acrobática", "Pilates",
			"Defensa personal femenina", "Acondicionamiento físico");
	private static final List<String> COLUMNAS_NUEVAS = List.of("deporte_id", "grados_sincronizados_en",
			"deporte_grado_id");
	/** Columnas del grado que el molde copia tal cual. */
	private static final String COLUMNAS_MOLDE = "codigo, nombre, orden, color_1, color_2, aplica_a, requiere_examen, "
			+ "meses_minimos_menor, meses_minimos_adulto, bloque_temario";

	DataSource dataSource;
	JdbcTemplate jdbc;
	long otra;
	long soloPilates;
	long gradoHuerfano;
	List<String> tablasAntes;
	final Map<String, List<String>> filasAntes = new LinkedHashMap<>();
	List<Map<String, Object>> disciplinasAntes;
	List<Map<String, Object>> gradosAntes;
	List<List<Map<String, Object>>> precheck;

	@BeforeAll
	void migrar() throws Exception {
		dataSource = recrear(ESQUEMA);
		jdbc = new JdbcTemplate(dataSource);
		flyway(dataSource, "32.15").migrate();

		// Otra escuela con la forma del alta (CopiaCatalogo): copia de los sistemas, disciplinas y grados de la org. 1,
		// con el kickboxing desactivado, y un sistema suelto (sin disciplina) que no debe enlazarse.
		otra = nuevaOrganizacion("otra-v32-16");
		copiarCatalogoDeLaOrganizacion1(otra);
		jdbc.update("UPDATE disciplina SET activa = FALSE WHERE organizacion_id = ? AND codigo = 'KICKBOXING'", otra);
		jdbc.update("INSERT INTO sistema_grados (organizacion_id, nombre, plantilla_origen) VALUES (?, 'Suelto', NULL)",
				otra);
		long suelto = jdbc.queryForObject(
				"SELECT id FROM sistema_grados WHERE organizacion_id = ? AND nombre = 'Suelto'", Long.class, otra);
		jdbc.update("""
				INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden)
				VALUES (?, ?, 'BLANCO', 'Blanco suelto', 1)""", otra, suelto);
		gradoHuerfano = jdbc.queryForObject("SELECT id FROM grado WHERE sistema_grados_id = ?", Long.class, suelto);

		// Una tercera escuela solo con pilates (el alta permite elegir disciplinas).
		soloPilates = nuevaOrganizacion("pilates-v32-16");
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden)
				VALUES (?, 'PILATES', 'Pilates', NULL, 14, 1)""", soloPilates);

		// Inscripciones, para que la foto de invariantes tenga algo que contar.
		inscribir(1, "TAEKWONDO", "AMARILLO", 9001);
		inscribir(1, "KICKBOXING", "ROJO", 9002);
		inscribir(otra, "TAEKWONDO", "VERDE", 9003);
		inscribir(1, "PILATES", null, 9004);

		tablasAntes = jdbc.queryForList("""
				SELECT TABLE_NAME FROM information_schema.TABLES
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' AND TABLE_NAME <> 'flyway_schema_history'
				ORDER BY TABLE_NAME""", String.class);
		for (String tabla : tablasAntes) {
			filasAntes.put(tabla, filas(jdbc, tabla));
		}
		disciplinasAntes = jdbc.queryForList("SELECT * FROM disciplina ORDER BY id");
		gradosAntes = jdbc.queryForList("SELECT * FROM grado ORDER BY id");
		precheck = SedesVinculosMigracionIntegrationTest.ejecutarScriptDocs(dataSource,
				"precheck-catalogo-deportes.sql");

		flyway(dataSource, "32.16").migrate();
	}

	@Test
	@Order(1)
	void llegaAV32_16() {
		assertEquals("32.16", ultimaVersion(jdbc));
	}

	@Test
	@Order(2)
	void precheck_antesDeMigrar_sinNadaQueLaPare() {
		assertEquals(6, precheck.size(), "seis consultas");
		Map<String, Object> q1 = precheck.get(0).get(0);
		assertEquals("32.15", q1.get("ultima_version"));
		assertEquals(0L, numero(q1, "tablas_molde"));
		assertEquals(0L, numero(q1, "columnas_vinculo"));
		Map<String, Object> q4 = precheck.get(3).get(0);
		assertEquals(0L, numero(q4, "codigos_fuera_del_molde"));
		assertEquals(0L, numero(q4, "sistemas_compartidos"));
		assertEquals(0L, numero(q4, "grados_codigo_fuera"));
		assertEquals(1L, numero(q4, "sistemas_sin_disciplina"), "el sistema suelto de la otra escuela");
	}

	/** Seis deportes en el orden de la maqueta; flags y edad de la org. 1, salvo Gimnasia acrobática (d587). */
	@Test
	@Order(3)
	void seisDeportes_conLosDatosDeLaOrganizacion1() {
		List<Map<String, Object>> deportes = jdbc.queryForList("SELECT * FROM deporte ORDER BY orden, id");
		assertEquals(CODIGOS, deportes.stream().map(d -> d.get("codigo")).toList());
		assertEquals(NOMBRES, deportes.stream().map(d -> d.get("nombre")).toList());
		for (int i = 0; i < deportes.size(); i++) {
			Map<String, Object> d = deportes.get(i);
			String codigo = (String) d.get("codigo");
			assertEquals(i + 1, ((Number) d.get("orden")).intValue(), codigo);
			assertEquals(true, d.get("activo"), codigo);
			assertNotNull(d.get("actualizado_en"), codigo);
			assertEquals(codigo.equals("TAEKWONDO") || codigo.equals("KICKBOXING")
					|| codigo.equals("GIMNASIA_ACROBATICA"), d.get("tiene_grados"), codigo);
			if (codigo.equals("GIMNASIA_ACROBATICA")) {
				assertEquals(false, d.get("permite_competicion"));
				assertEquals(false, d.get("requiere_licencia"));
				assertEquals(14, ((Number) d.get("edad_adulto")).intValue());
				continue;
			}
			Map<String, Object> org1 = jdbc.queryForMap(
					"SELECT permite_competicion, requiere_licencia, edad_adulto FROM disciplina "
							+ "WHERE organizacion_id = 1 AND codigo = ?", codigo);
			assertEquals(org1.get("permite_competicion"), d.get("permite_competicion"), codigo);
			assertEquals(org1.get("requiere_licencia"), d.get("requiere_licencia"), codigo);
			assertEquals(((Number) org1.get("edad_adulto")).intValue(), ((Number) d.get("edad_adulto")).intValue(),
					codigo);
		}
		// «á» e «í» en UTF-8, sin doble codificar.
		assertEquals(1L, jdbc.queryForObject("SELECT LENGTH(nombre) - CHAR_LENGTH(nombre) FROM deporte "
				+ "WHERE codigo = 'GIMNASIA_ACROBATICA'", Long.class));
		assertEquals(1L, jdbc.queryForObject("SELECT LENGTH(nombre) - CHAR_LENGTH(nombre) FROM deporte "
				+ "WHERE codigo = 'ACONDICIONAMIENTO'", Long.class));
	}

	/** El molde de taekwondo y de kickboxing es copia columna a columna de la org. 1 (d579), en el mismo orden. */
	@Test
	@Order(4)
	void moldeDeTaekwondoYKickboxing_igualQueLaOrganizacion1() {
		for (String codigo : List.of("TAEKWONDO", "KICKBOXING")) {
			List<Map<String, Object>> molde = jdbc.queryForList("SELECT " + prefijar("dg", COLUMNAS_MOLDE) + " FROM deporte_grado dg "
					+ "JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = ? ORDER BY dg.orden, dg.id", codigo);
			List<Map<String, Object>> org1 = jdbc.queryForList("SELECT " + prefijar("g", COLUMNAS_MOLDE)
					+ " FROM grado g JOIN disciplina d ON d.sistema_grados_id = g.sistema_grados_id "
					+ "WHERE d.organizacion_id = 1 AND d.codigo = ? ORDER BY g.orden, g.id", codigo);
			assertEquals(19, molde.size(), codigo);
			assertEquals(org1, molde, codigo);
		}
		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM deporte_grado WHERE retirado = TRUE "
				+ "OR equivalente_adulto_id IS NOT NULL", Integer.class));
	}

	/** Kickboxing conserva NINGUNO donde lo tiene la org. 1 (intermedios y PUM: d590). */
	@Test
	@Order(5)
	void kickboxing_conservaNinguno() {
		List<String> ningunoMolde = jdbc.queryForList("""
				SELECT dg.codigo FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id
				WHERE p.codigo = 'KICKBOXING' AND dg.aplica_a = 'NINGUNO' ORDER BY dg.codigo""", String.class);
		List<String> ningunoOrg1 = jdbc.queryForList("""
				SELECT g.codigo FROM grado g JOIN disciplina d ON d.sistema_grados_id = g.sistema_grados_id
				WHERE d.organizacion_id = 1 AND d.codigo = 'KICKBOXING' AND g.aplica_a = 'NINGUNO'
				ORDER BY g.codigo""", String.class);
		assertEquals(ningunoOrg1, ningunoMolde);
		assertTrue(ningunoMolde.containsAll(List.of("BLANCO_AMARILLO", "AZUL_ROJO", "ROJO_NEGRO_1_PUM",
				"ROJO_NEGRO_2_PUM", "ROJO_NEGRO_3_PUM")), ningunoMolde.toString());
		assertEquals("MARRÓN", jdbc.queryForObject("""
				SELECT dg.nombre FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id
				WHERE p.codigo = 'KICKBOXING' AND dg.codigo = 'ROJO'""", String.class));
	}

	/** Gimnasia acrobática: los 19 grados del molde de taekwondo (d580), sin bloque de temario. */
	@Test
	@Order(6)
	void gimnasiaAcrobatica_diecinueveGradosDeTaekwondo_sinBloque() {
		String columnas = COLUMNAS_MOLDE.replace(", bloque_temario", "");
		List<Map<String, Object>> gimnasia = jdbc.queryForList("SELECT " + prefijar("dg", columnas) + " FROM deporte_grado dg "
				+ "JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'GIMNASIA_ACROBATICA' ORDER BY dg.orden, dg.id");
		List<Map<String, Object>> taekwondo = jdbc.queryForList("SELECT " + prefijar("dg", columnas) + " FROM deporte_grado dg "
				+ "JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' ORDER BY dg.orden, dg.id");
		assertEquals(19, gimnasia.size());
		assertEquals(taekwondo, gimnasia);
		assertEquals(0, jdbc.queryForObject("""
				SELECT COUNT(*) FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id
				WHERE p.codigo = 'GIMNASIA_ACROBATICA' AND dg.bloque_temario IS NOT NULL""", Integer.class));
		assertEquals(0, jdbc.queryForObject("""
				SELECT COUNT(*) FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id
				WHERE p.codigo IN ('PILATES', 'DEFENSA_PERSONAL_FEMENINA', 'ACONDICIONAMIENTO')""", Integer.class));
	}

	/** Todas las disciplinas de todas las escuelas, enlazadas por código; los grados en uso, por (deporte, código). */
	@Test
	@Order(7)
	void vinculos_completosEnTodasLasEscuelas() {
		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM disciplina WHERE deporte_id IS NULL", Integer.class));
		assertEquals(0, jdbc.queryForObject("""
				SELECT COUNT(*) FROM disciplina d JOIN deporte p ON p.id = d.deporte_id
				WHERE CAST(d.codigo AS BINARY) <> CAST(p.codigo AS BINARY)""", Integer.class));
		for (long org : List.of(1L, otra)) {
			assertEquals(38, jdbc.queryForObject("""
					SELECT COUNT(*) FROM grado g JOIN disciplina d ON d.sistema_grados_id = g.sistema_grados_id
					JOIN deporte_grado dg ON dg.id = g.deporte_grado_id
					WHERE g.organizacion_id = ? AND dg.deporte_id = d.deporte_id
					  AND CAST(g.codigo AS BINARY) = CAST(dg.codigo AS BINARY)""", Integer.class, org), "org " + org);
			assertEquals(5, jdbc.queryForObject(
					"SELECT COUNT(*) FROM disciplina WHERE organizacion_id = ? AND deporte_id IS NOT NULL", Integer.class,
					org), "org " + org);
		}
		assertEquals(0, jdbc.queryForObject("""
				SELECT COUNT(*) FROM grado g JOIN disciplina d ON d.sistema_grados_id = g.sistema_grados_id
				WHERE g.deporte_grado_id IS NULL""", Integer.class));
		assertNull(jdbc.queryForObject("SELECT deporte_grado_id FROM grado WHERE id = ?", Long.class, gradoHuerfano),
				"un sistema sin disciplina no se enlaza");
		assertEquals(1, jdbc.queryForObject("""
				SELECT COUNT(*) FROM disciplina d JOIN deporte p ON p.id = d.deporte_id
				WHERE d.organizacion_id = ? AND p.codigo = 'PILATES'""", Integer.class, soloPilates));
		// Fecha de sincronización solo en las disciplinas con grados.
		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM disciplina WHERE sistema_grados_id IS NOT NULL "
				+ "AND grados_sincronizados_en IS NULL", Integer.class));
		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM disciplina WHERE sistema_grados_id IS NULL "
				+ "AND grados_sincronizados_en IS NOT NULL", Integer.class));
	}

	/** Ningún id ni ninguna columna existente cambia; el resto de tablas, idénticas. */
	@Test
	@Order(8)
	void idsYColumnasExistentes_sinCambios() {
		assertEquals(disciplinasAntes, sinColumnasNuevas(jdbc.queryForList("SELECT * FROM disciplina ORDER BY id")));
		assertEquals(gradosAntes, sinColumnasNuevas(jdbc.queryForList("SELECT * FROM grado ORDER BY id")));
		for (String tabla : tablasAntes) {
			if (tabla.equals("disciplina") || tabla.equals("grado")) {
				continue;
			}
			assertEquals(filasAntes.get(tabla), filas(jdbc, tabla), tabla);
		}
	}

	/** Vínculos nullable (NOT NULL llega en V32_20), con sus únicos y sus cuatro claves ajenas. */
	@Test
	@Order(9)
	void esquema_vinculosNullable_unicosYClavesAjenas() {
		for (String[] col : List.of(new String[] { "disciplina", "deporte_id" },
				new String[] { "disciplina", "grados_sincronizados_en" },
				new String[] { "grado", "deporte_grado_id" })) {
			assertEquals("YES", jdbc.queryForObject("""
					SELECT IS_NULLABLE FROM information_schema.COLUMNS
					WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?""", String.class, col[0],
					col[1]), col[0] + "." + col[1]);
		}
		for (String uk : List.of("uk_disciplina_organizacion_deporte", "uk_grado_sistema_deporte_grado",
				"uk_deporte_codigo", "uk_deporte_grado_codigo")) {
			assertEquals(1, jdbc.queryForObject("""
					SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
					WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = ? AND CONSTRAINT_TYPE = 'UNIQUE'""",
					Integer.class, uk), uk);
		}
		for (String fk : List.of("fk_disciplina_deporte", "fk_grado_deporte_grado", "fk_deporte_grado_deporte",
				"fk_deporte_grado_equivalente")) {
			assertEquals(1, jdbc.queryForObject("""
					SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
					WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = ? AND CONSTRAINT_TYPE = 'FOREIGN KEY'""",
					Integer.class, fk), fk);
		}
		assertEquals(1, jdbc.queryForObject("SELECT @@foreign_key_checks", Integer.class));
		// Intercalación fija, como V31_15 y V32_15: no depende de la que tenga por defecto la base.
		for (String tabla : List.of("deporte", "deporte_grado")) {
			assertEquals("utf8mb4_0900_ai_ci", jdbc.queryForObject("""
					SELECT TABLE_COLLATION FROM information_schema.TABLES
					WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?""", String.class, tabla), tabla);
		}
	}

	@Test
	@Order(10)
	void postcheck_molde_vinculos_eInvariantesIdenticasAlPrecheck() throws Exception {
		List<List<Map<String, Object>>> post = SedesVinculosMigracionIntegrationTest.ejecutarScriptDocs(dataSource,
				"postcheck-catalogo-deportes.sql");
		// La consulta 7 (tarifas sin precio) es de V32_18, pero solo lee: en V32_16 dice que importe aún no admite NULL.
		assertEquals(7, post.size(), "siete consultas");

		Map<String, Object> q1 = post.get(0).get(0);
		assertEquals(1L, numero(q1, "v32_16"));
		assertEquals(0L, numero(q1, "v32_17"));
		assertEquals("32.16", q1.get("ultima_version"));

		List<Map<String, Object>> q2 = post.get(1);
		assertEquals(CODIGOS, q2.stream().map(f -> f.get("codigo")).toList());
		List<Long> grados = List.of(19L, 19L, 19L, 0L, 0L, 0L);
		for (int i = 0; i < q2.size(); i++) {
			Map<String, Object> f = q2.get(i);
			assertEquals(1L, numero(f, "nombre_ok"), (String) f.get("codigo"));
			assertEquals(grados.get(i), numero(f, "grados"), (String) f.get("codigo"));
			assertEquals(0L, numero(f, "retirados"), (String) f.get("codigo"));
		}

		for (Map.Entry<String, Object> e : post.get(2).get(0).entrySet()) {
			assertEquals(0L, ((Number) e.getValue()).longValue(), "consulta 3: " + e.getKey());
		}
		for (Map.Entry<String, Object> e : post.get(3).get(0).entrySet()) {
			assertEquals(0L, ((Number) e.getValue()).longValue(), "consulta 4: " + e.getKey());
		}

		assertFalse(precheck.get(4).isEmpty());
		assertEquals(precheck.get(4), post.get(4), "consulta 5: foto de invariantes");
		assertFalse(precheck.get(5).isEmpty());
		assertEquals(precheck.get(5), post.get(5), "consulta 6: alumnos por grado");

		// Consulta 7 antes de V32_18: importe sigue NOT NULL, así que ninguna fila de tarifas sin importe.
		List<Map<String, Object>> q7 = post.get(6);
		assertEquals(1, q7.size(), "consulta 7: " + q7);
		assertEquals("importe_admite_null", q7.get(0).get("dato"));
		assertEquals(0L, numero(q7.get(0), "org"));
		assertEquals("NO", q7.get(0).get("valor"));
	}

	/** Relanzarla sobre la base ya migrada no cambia nada. */
	@Test
	@Order(11)
	void repetirla_noCambiaNada() throws Exception {
		List<String> tablas = List.of("deporte", "deporte_grado", "disciplina", "grado");
		Map<String, List<String>> antes = new LinkedHashMap<>();
		for (String tabla : tablas) {
			antes.put(tabla, filas(jdbc, tabla));
		}
		ejecutarV32_16(dataSource);
		ejecutarV32_16(dataSource);
		for (String tabla : tablas) {
			assertEquals(antes.get(tabla), filas(jdbc, tabla), tabla);
		}
	}

	/**
	 * Guardas: un código fuera del molde, un sistema de grados compartido o una organización 1 sin el catálogo del molde
	 * paran V32_16 con su nombre y sin cambiar nada; un fallo a medias se completa con {@code repair} + {@code migrate}.
	 */
	@Test
	@Order(12)
	void guardas_paranSinCambiarNada_yUnFalloAMediasSeCompletaAlRepetir() {
		DataSource fuente = recrear(ESQUEMA_FALLOS);
		JdbcTemplate f = new JdbcTemplate(fuente);
		flyway(fuente, "32.15").migrate();
		f.update("INSERT INTO organizacion (slug, nombre) VALUES ('fallos-v32-16', 'Fallos')");
		long org = f.queryForObject("SELECT id FROM organizacion WHERE slug = 'fallos-v32-16'", Long.class);

		// 1. Código fuera del molde (el «freestyle» antiguo, o un código en minúsculas: se compara en binario).
		for (String codigo : List.of("FREESTYLE", "taekwondo")) {
			f.update("""
					INSERT INTO disciplina (organizacion_id, codigo, nombre, edad_adulto, orden)
					VALUES (?, ?, 'Fuera', 14, 1)""", org, codigo);
			assertFallaSinCambiar(fuente, "catalogo_deportes_disciplina_con_codigo_fuera_del_molde");
			f.update("DELETE FROM disciplina WHERE organizacion_id = ?", org);
		}

		// 2. Un sistema de grados usado por dos disciplinas.
		long sistemaTkd = f.queryForObject(
				"SELECT sistema_grados_id FROM disciplina WHERE organizacion_id = 1 AND codigo = 'TAEKWONDO'", Long.class);
		f.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden)
				VALUES (?, 'TAEKWONDO', 'Compartido', ?, 14, 1)""", org, sistemaTkd);
		assertFallaSinCambiar(fuente, "catalogo_deportes_sistema_compartido");
		f.update("DELETE FROM disciplina WHERE organizacion_id = ?", org);

		// 3. La organización 1 sin el sistema de grados de kickboxing: el molde no tendría de dónde sembrarse.
		long sistemaKb = f.queryForObject(
				"SELECT sistema_grados_id FROM disciplina WHERE organizacion_id = 1 AND codigo = 'KICKBOXING'", Long.class);
		f.update("UPDATE disciplina SET sistema_grados_id = NULL WHERE organizacion_id = 1 AND codigo = 'KICKBOXING'");
		assertFallaSinCambiar(fuente, "catalogo_deportes_organizacion_1_sin_el_catalogo_del_molde");
		f.update("UPDATE disciplina SET sistema_grados_id = ? WHERE organizacion_id = 1 AND codigo = 'KICKBOXING'",
				sistemaKb);

		// 4. Fallo a medias: al rellenar grado.deporte_grado_id (molde sembrado, columnas añadidas, disciplinas
		// enlazadas). Al repetir, termina igual que de una vez.
		f.execute("""
				CREATE TRIGGER it_v32_16_fallo_simulado BEFORE UPDATE ON grado FOR EACH ROW
				SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'fallo simulado de V32_16'""");
		FlywayException error = assertThrows(FlywayException.class, () -> reintentar(fuente));
		assertTrue(mensajeCompleto(error).contains("fallo simulado de V32_16"), mensajeCompleto(error));
		// Lo hecho con DDL antes del fallo se queda (MySQL confirma cada ALTER); el relleno pendiente, no.
		assertEquals(6, f.queryForObject("SELECT COUNT(*) FROM deporte", Integer.class));
		assertEquals(57, f.queryForObject("SELECT COUNT(*) FROM deporte_grado", Integer.class));
		assertEquals(1, f.queryForObject("""
				SELECT COUNT(*) FROM information_schema.COLUMNS
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'grado' AND COLUMN_NAME = 'deporte_grado_id'""",
				Integer.class));
		assertEquals(0, f.queryForObject("SELECT COUNT(*) FROM grado WHERE deporte_grado_id IS NOT NULL",
				Integer.class));
		f.execute("DROP TRIGGER it_v32_16_fallo_simulado");

		reintentar(fuente);
		assertEquals("32.16", ultimaVersion(f));
		assertEquals(6, f.queryForObject("SELECT COUNT(*) FROM deporte", Integer.class));
		assertEquals(57, f.queryForObject("SELECT COUNT(*) FROM deporte_grado", Integer.class));
		assertEquals(0, f.queryForObject("SELECT COUNT(*) FROM disciplina WHERE deporte_id IS NULL", Integer.class));
		assertEquals(0, f.queryForObject("""
				SELECT COUNT(*) FROM grado g JOIN disciplina d ON d.sistema_grados_id = g.sistema_grados_id
				WHERE g.deporte_grado_id IS NULL""", Integer.class));
		assertEquals(1, f.queryForObject("""
				SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
				WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'fk_grado_deporte_grado'""", Integer.class));
	}

	/**
	 * Una escuela (no la org. 1) con un grado cuyo código no está en el molde de su deporte: V32_16 no para (no es una
	 * guarda); ese grado queda sin vínculo y el resto de su sistema se enlaza.
	 */
	@Test
	@Order(13)
	void gradoConCodigoFueraDelMolde_noPara_yQuedaSinVinculo() {
		DataSource fuente = recrear(ESQUEMA_BORDE_GRADO);
		JdbcTemplate f = new JdbcTemplate(fuente);
		flyway(fuente, "32.15").migrate();
		long org = organizacionConDisciplinaPropia(f, "borde-grado-v32-16", "TAEKWONDO", "Taekwondo propio");
		long sistema = f.queryForObject("SELECT sistema_grados_id FROM disciplina WHERE organizacion_id = ?", Long.class,
				org);
		f.update("""
				INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden)
				VALUES (?, ?, 'DORADO_PROPIO', 'Dorado propio', 3)""", org, sistema);

		flyway(fuente, "32.16").migrate();

		assertEquals("32.16", ultimaVersion(f));
		assertNull(f.queryForObject("SELECT deporte_grado_id FROM grado WHERE sistema_grados_id = ? AND codigo = "
				+ "'DORADO_PROPIO'", Long.class, sistema), "el código fuera del molde queda sin vínculo");
		assertEquals(2, f.queryForObject("""
				SELECT COUNT(*) FROM grado g JOIN deporte_grado dg ON dg.id = g.deporte_grado_id
				JOIN deporte p ON p.id = dg.deporte_id
				WHERE g.sistema_grados_id = ? AND p.codigo = 'TAEKWONDO'
				  AND CAST(g.codigo AS BINARY) = CAST(dg.codigo AS BINARY)""", Integer.class, sistema),
				"AMARILLO y VERDE, enlazados al molde de taekwondo");
		assertEquals("TAEKWONDO", f.queryForObject("""
				SELECT p.codigo FROM disciplina d JOIN deporte p ON p.id = d.deporte_id WHERE d.organizacion_id = ?""",
				String.class, org));
	}

	/**
	 * Una escuela que ya tiene su propia GIMNASIA_ACROBATICA antes de V32_16: el código está en el molde, así que no para;
	 * el molde de gimnasia se siembra igual (literales de d587 y grados de taekwondo, no de esa escuela) y la disciplina
	 * se enlaza a ese deporte, con sus grados enlazados por código a los de gimnasia del molde (no a los de taekwondo).
	 */
	@Test
	@Order(14)
	void gimnasiaAcrobaticaPropiaPrevia_seEnlazaAlDeporteDelMolde() {
		DataSource fuente = recrear(ESQUEMA_BORDE_GIMNASIA);
		JdbcTemplate f = new JdbcTemplate(fuente);
		flyway(fuente, "32.15").migrate();
		long org = organizacionConDisciplinaPropia(f, "borde-gimnasia-v32-16", "GIMNASIA_ACROBATICA",
				"Gimnasia propia");
		f.update("UPDATE disciplina SET permite_competicion = TRUE, edad_adulto = 16 WHERE organizacion_id = ?", org);
		long sistema = f.queryForObject("SELECT sistema_grados_id FROM disciplina WHERE organizacion_id = ?", Long.class,
				org);

		flyway(fuente, "32.16").migrate();

		assertEquals("32.16", ultimaVersion(f));
		assertEquals(6, f.queryForObject("SELECT COUNT(*) FROM deporte", Integer.class));
		Map<String, Object> gimnasia = f.queryForMap("SELECT * FROM deporte WHERE codigo = 'GIMNASIA_ACROBATICA'");
		assertEquals(false, gimnasia.get("permite_competicion"), "el molde no copia los datos de esa escuela");
		assertEquals(14, ((Number) gimnasia.get("edad_adulto")).intValue());
		assertEquals(19, f.queryForObject("""
				SELECT COUNT(*) FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id
				WHERE p.codigo = 'GIMNASIA_ACROBATICA'""", Integer.class));
		assertEquals("GIMNASIA_ACROBATICA", f.queryForObject("""
				SELECT p.codigo FROM disciplina d JOIN deporte p ON p.id = d.deporte_id WHERE d.organizacion_id = ?""",
				String.class, org));
		assertEquals(2, f.queryForObject("""
				SELECT COUNT(*) FROM grado g JOIN deporte_grado dg ON dg.id = g.deporte_grado_id
				JOIN deporte p ON p.id = dg.deporte_id
				WHERE g.sistema_grados_id = ? AND p.codigo = 'GIMNASIA_ACROBATICA'
				  AND CAST(g.codigo AS BINARY) = CAST(dg.codigo AS BINARY)""", Integer.class, sistema));
		// Sus columnas propias no cambian: conserva competición y edad adulta.
		assertEquals(true, f.queryForObject("SELECT permite_competicion FROM disciplina WHERE organizacion_id = ?",
				Boolean.class, org));
		assertEquals(16, f.queryForObject("SELECT edad_adulto FROM disciplina WHERE organizacion_id = ?",
				Integer.class, org));
	}

	// ------------------------------------------------------------------ utilidades

	/** Escuela nueva con una sola disciplina de ese código y su propio sistema con AMARILLO y VERDE. */
	private static long organizacionConDisciplinaPropia(JdbcTemplate f, String slug, String codigo, String nombre) {
		f.update("INSERT INTO organizacion (slug, nombre) VALUES (?, ?)", slug, "Escuela " + slug);
		long org = f.queryForObject("SELECT id FROM organizacion WHERE slug = ?", Long.class, slug);
		f.update("INSERT INTO sistema_grados (organizacion_id, nombre, plantilla_origen) VALUES (?, ?, NULL)", org,
				"Sistema " + slug);
		long sistema = f.queryForObject("SELECT id FROM sistema_grados WHERE organizacion_id = ?", Long.class, org);
		f.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden)
				VALUES (?, ?, ?, ?, 14, 1)""", org, codigo, nombre, sistema);
		f.update("""
				INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden)
				VALUES (?, ?, 'AMARILLO', 'Amarillo', 1), (?, ?, 'VERDE', 'Verde', 2)""", org, sistema, org, sistema);
		return org;
	}

	private void assertFallaSinCambiar(DataSource fuente, String nombreDelError) {
		JdbcTemplate f = new JdbcTemplate(fuente);
		Map<String, List<String>> antes = new LinkedHashMap<>();
		for (String tabla : List.of("disciplina", "grado", "sistema_grados")) {
			antes.put(tabla, filas(f, tabla));
		}
		FlywayException error = assertThrows(FlywayException.class, () -> reintentar(fuente));
		assertTrue(mensajeCompleto(error).contains(nombreDelError), mensajeCompleto(error));
		assertEquals("32.15", ultimaVersion(f));
		assertEquals(0, f.queryForObject("""
				SELECT COUNT(*) FROM information_schema.TABLES
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('deporte', 'deporte_grado')""", Integer.class));
		assertEquals(0, f.queryForObject("""
				SELECT COUNT(*) FROM information_schema.COLUMNS
				WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME IN ('deporte_id', 'deporte_grado_id',
				  'grados_sincronizados_en')""", Integer.class));
		for (Map.Entry<String, List<String>> e : antes.entrySet()) {
			assertEquals(e.getValue(), filas(f, e.getKey()), e.getKey());
		}
	}

	private static void reintentar(DataSource fuente) {
		Flyway f = flyway(fuente, "32.16");
		f.repair();
		f.migrate();
	}

	private long nuevaOrganizacion(String slug) {
		jdbc.update("INSERT INTO organizacion (slug, nombre) VALUES (?, ?)", slug, "Escuela " + slug);
		return jdbc.queryForObject("SELECT id FROM organizacion WHERE slug = ?", Long.class, slug);
	}

	/** Lo que copia el alta (CopiaCatalogo): sistemas, disciplinas y grados con sus valores, con id nuevos. */
	private void copiarCatalogoDeLaOrganizacion1(long destino) {
		jdbc.update("""
				INSERT INTO sistema_grados (organizacion_id, nombre, plantilla_origen)
				SELECT ?, nombre, plantilla_origen FROM sistema_grados s
				WHERE s.organizacion_id = 1 AND EXISTS (SELECT 1 FROM disciplina d WHERE d.sistema_grados_id = s.id)
				ORDER BY s.id""", destino);
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, permite_competicion,
				  requiere_licencia, edad_adulto, orden, activa)
				SELECT ?, d.codigo, d.nombre, s2.id, d.permite_competicion, d.requiere_licencia, d.edad_adulto, d.orden,
				  d.activa
				FROM disciplina d
				LEFT JOIN sistema_grados s1 ON s1.id = d.sistema_grados_id
				LEFT JOIN sistema_grados s2 ON s2.organizacion_id = ? AND s2.nombre = s1.nombre
				WHERE d.organizacion_id = 1 ORDER BY d.id""", destino, destino);
		jdbc.update("""
				INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden, color_1, color_2, aplica_a,
				  requiere_examen, meses_minimos_menor, meses_minimos_adulto, bloque_temario)
				SELECT ?, s2.id, g.codigo, g.nombre, g.orden, g.color_1, g.color_2, g.aplica_a, g.requiere_examen,
				  g.meses_minimos_menor, g.meses_minimos_adulto, g.bloque_temario
				FROM grado g
				JOIN sistema_grados s1 ON s1.id = g.sistema_grados_id AND s1.organizacion_id = 1
				JOIN sistema_grados s2 ON s2.organizacion_id = ? AND s2.nombre = s1.nombre
				ORDER BY g.id""", destino, destino);
	}

	private void inscribir(long organizacion, String disciplina, String grado, int expediente) {
		jdbc.update("""
				INSERT INTO alumno (activo, apellidos, autorizacion_web, direccion, fecha_nacimiento, nombre,
				  numero_expediente, telefono, tiene_derecho_examen, organizacion_id)
				VALUES (TRUE, 'PRUEBA', 1, 'Calle 1', '2012-01-01', 'V32_16', ?, '600000000', 0, ?)""", expediente,
				organizacion);
		long alumno = jdbc.queryForObject("SELECT id FROM alumno WHERE numero_expediente = ? AND organizacion_id = ?",
				Long.class, expediente, organizacion);
		long disciplinaId = jdbc.queryForObject(
				"SELECT id FROM disciplina WHERE organizacion_id = ? AND codigo = ?", Long.class, organizacion,
				disciplina);
		Long gradoId = grado == null ? null : jdbc.queryForObject("""
				SELECT g.id FROM grado g JOIN disciplina d ON d.sistema_grados_id = g.sistema_grados_id
				WHERE d.id = ? AND g.codigo = ?""", Long.class, disciplinaId, grado);
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, apto_quitado_a_mano, medias_rallas, alumno_id,
				  competidor, principal, tiene_licencia, organizacion_id, fecha_alta, fecha_alta_inicial, disciplina_id,
				  grado_id, fecha_grado)
				VALUES (TRUE, 1, FALSE, 0, ?, 0, 1, 0, ?, '2024-09-01', '2024-09-01', ?, ?, '2025-01-01')""", alumno,
				organizacion, disciplinaId, gradoId);
	}

	private static List<Map<String, Object>> sinColumnasNuevas(List<Map<String, Object>> filas) {
		for (Map<String, Object> fila : filas) {
			for (String columna : COLUMNAS_NUEVAS) {
				fila.remove(columna);
			}
		}
		return filas;
	}

	/** Filas de una tabla como texto ordenado (independiente del orden de lectura y de los tipos binarios). */
	private static List<String> filas(JdbcTemplate j, String tabla) {
		List<String> filas = new ArrayList<>();
		for (Map<String, Object> fila : j.queryForList("SELECT * FROM " + tabla)) {
			filas.add(fila.entrySet().stream()
					.map(e -> e.getKey() + "=" + (e.getValue() instanceof byte[] b ? HexFormat.of().formatHex(b)
							: String.valueOf(e.getValue())))
					.collect(Collectors.joining("|")));
		}
		filas.sort(null);
		return filas;
	}

	private static String prefijar(String alias, String columnas) {
		return List.of(columnas.split(",\\s*")).stream().map(c -> alias + "." + c).collect(Collectors.joining(", "));
	}

	private static String ultimaVersion(JdbcTemplate j) {
		return j.queryForObject(
				"SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1",
				String.class);
	}

	private static long numero(Map<String, Object> fila, String columna) {
		return ((Number) fila.get(columna)).longValue();
	}

	private static String mensajeCompleto(Throwable error) {
		StringBuilder sb = new StringBuilder();
		for (Throwable t = error; t != null; t = t.getCause()) {
			sb.append(t.getMessage()).append(" | ");
		}
		return sb.toString();
	}

	private static void ejecutarV32_16(DataSource fuente) throws Exception {
		try (Connection conexion = fuente.getConnection()) {
			ScriptUtils.executeSqlScript(conexion,
					new EncodedResource(new ClassPathResource(V32_16), StandardCharsets.UTF_8));
		}
	}

	private static Flyway flyway(DataSource fuente, String objetivo) {
		var config = Flyway.configure().dataSource(fuente).locations("classpath:db/migration")
				.placeholders(Map.of(ContraccionCatalogoMigracionIntegrationTest.PERMITIR_CON_V27, "true"));
		if (objetivo != null) {
			config.target(objetivo);
		}
		return config.load();
	}

	private static DataSource recrear(String esquema) {
		JdbcTemplate root = new JdbcTemplate(fuente(""));
		root.execute("DROP DATABASE IF EXISTS " + esquema);
		root.execute("CREATE DATABASE " + esquema + " CHARACTER SET utf8mb4");
		return fuente(esquema);
	}

	private static DataSource fuente(String esquema) {
		return new DriverManagerDataSource("jdbc:mysql://" + MYSQL.getHost() + ":" + MYSQL.getMappedPort(3306) + "/"
				+ esquema + "?useSSL=false&allowPublicKeyRetrieval=true", "root", MYSQL.getPassword());
	}
}
