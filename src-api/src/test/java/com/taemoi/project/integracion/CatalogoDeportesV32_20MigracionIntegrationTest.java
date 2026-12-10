package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import javax.sql.DataSource;

import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.EncodedResource;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ScriptUtils;

/**
 * V32_20 (catálogo común de deportes, PR-E, contraer; docs/multi-escuela/fase4-catalogo-deportes-plan.md §4.3):
 * {@code disciplina.deporte_id} y {@code grado.deporte_grado_id} pasan a NOT NULL. Para con un error con nombre, antes de
 * cambiar nada, si va en la misma ejecución de Flyway que V32_16 (sin el placeholder de pruebas) o si falta algún
 * vínculo; con la base limpia aplica, conserva tipos, índices, únicos y claves ajenas, no cambia ninguna fila y es
 * repetible. Datos inventados.
 */
@Tag("migracion")
class CatalogoDeportesV32_20MigracionIntegrationTest extends MySqlIntegrationTest {

	private static final String ESQUEMA = "taemoi_v32_20_it";
	private static final String ESQUEMA_MISMO_DESPLIEGUE = "taemoi_v32_20_mismo_despliegue_it";
	private static final String ESQUEMA_VINCULOS = "taemoi_v32_20_vinculos_it";
	private static final String V32_20 = "db/migration/V32_20__catalogo_deportes_contraccion.sql";
	private static final String GUARDA = "v32_20_no_puede_aplicarse_en_el_mismo_despliegue_que_v32_16";

	@Test
	void baseLimpia_aplica_dejaLosVinculosNotNull_sinCambiarNadaMas_yEsRepetible() throws Exception {
		DataSource fuente = recrear(ESQUEMA);
		JdbcTemplate f = new JdbcTemplate(fuente);
		flyway(fuente, "32.19", true).migrate();
		assertEquals("YES", nulable(f, "disciplina", "deporte_id"));
		assertEquals("YES", nulable(f, "grado", "deporte_grado_id"));
		List<String> antes = todo(f);
		List<String> estructuraAntes = estructura(f);
		desplegadoHaceDias(f);

		// Precheck: version, guarda, nulabilidad y los cuatro recuentos a 0.
		List<List<Map<String, Object>>> pre = SedesVinculosMigracionIntegrationTest.ejecutarScriptDocs(fuente,
				"precheck-catalogo-contraccion.sql");
		assertEquals(7, pre.size(), "tres consultas y cuatro desgloses");
		Map<String, Object> version = pre.get(0).get(0);
		assertEquals("32.19", version.get("ultima_version"));
		assertEquals(0L, numero(version, "flyway_32_20"));
		assertEquals(0L, numero(version, "v32_16_hace_menos_de_1h"));
		assertEquals("YES", version.get("deporte_id_admite_null"));
		assertEquals("YES", version.get("deporte_grado_id_admite_null"));
		assertVinculosACero(pre.get(1).get(0));
		for (int i = 3; i < 7; i++) {
			assertTrue(pre.get(i).isEmpty(), "el desglose " + (i - 2) + " sale vacío en una base limpia");
		}

		// Despliegue posterior, como en producción (guarda activa): aplica.
		flyway(fuente, "32.20", false).migrate();

		assertEquals("32.20", ultimaVersion(f));
		assertEquals("NO", nulable(f, "disciplina", "deporte_id"));
		assertEquals("NO", nulable(f, "grado", "deporte_grado_id"));
		assertEquals("bigint", tipo(f, "disciplina", "deporte_id"));
		assertEquals("bigint", tipo(f, "grado", "deporte_grado_id"));
		// Índices, únicos y claves ajenas, iguales; ninguna fila cambia.
		assertEquals(estructuraAntes, estructura(f));
		assertTrue(estructura(f).contains("FK|disciplina|fk_disciplina_deporte|deporte_id|deporte"));
		assertTrue(estructura(f).contains("FK|grado|fk_grado_deporte_grado|deporte_grado_id|deporte_grado"));
		assertEquals(antes, todo(f));

		// Postcheck: versión, columnas NOT NULL con su tipo, claves y únicos, vínculos a 0 y la consulta 3 idéntica.
		List<List<Map<String, Object>>> post = SedesVinculosMigracionIntegrationTest.ejecutarScriptDocs(fuente,
				"postcheck-catalogo-contraccion.sql");
		assertEquals(3, post.size(), "tres consultas");
		Map<String, Object> columnas = post.get(0).get(0);
		for (String uno : List.of("flyway_32_20", "ultima_es_32_20", "fk_disciplina_deporte", "fk_grado_deporte_grado",
				"uk_disciplina_organizacion_deporte", "uk_grado_sistema_deporte_grado")) {
			assertEquals(1L, numero(columnas, uno), uno);
		}
		assertEquals("NO", columnas.get("deporte_id_admite_null"));
		assertEquals("NO", columnas.get("deporte_grado_id_admite_null"));
		assertEquals("bigint", columnas.get("tipo_deporte_id"));
		assertEquals("bigint", columnas.get("tipo_deporte_grado_id"));
		assertVinculosACero(post.get(1).get(0));
		assertEquals(pre.get(2), post.get(2));
		assertTrue(numero(post.get(2).get(0), "grados") > 0, "la organización 1 tiene grados");

		// La base rechaza una disciplina o un grado sin vínculo.
		DataAccessException sinDeporte = assertThrows(DataAccessException.class, () -> f.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden)
				VALUES (1, 'PILATES', 'Pilates sin vinculo', NULL, 14, 99)"""));
		assertTrue(mensajeCompleto(sinDeporte).contains("deporte_id"), mensajeCompleto(sinDeporte));
		long sistema = nuevoSistema(f, 1);
		DataAccessException sinVinculo = assertThrows(DataAccessException.class, () -> f.update("""
				INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden, aplica_a)
				VALUES (1, ?, 'BLANCO', 'Blanco sin vinculo', 1, 'TODOS')""", sistema));
		assertTrue(mensajeCompleto(sinVinculo).contains("deporte_grado_id"), mensajeCompleto(sinVinculo));
		f.update("DELETE FROM sistema_grados WHERE id = ?", sistema);

		// Repetible: otra pasada no cambia nada.
		ejecutar(fuente);
		assertEquals(antes, todo(f));
		assertEquals(estructuraAntes, estructura(f));
	}

	/**
	 * Guarda de despliegue: V32_16 y V32_20 en la MISMA ejecución de Flyway (sin el placeholder de pruebas): V32_20 se
	 * detiene antes de cambiar nada. También en un despliegue de menos de una hora después. El despliegue siguiente, días
	 * después, hace {@code repair} + {@code migrate} y V32_20 se aplica. Con el placeholder de pruebas, las dos van en una
	 * sola ejecución.
	 */
	@Test
	void v32_16YV32_20EnLaMismaEjecucion_v32_20SeNiega_yElDespliegueSiguienteLaAplica() {
		DataSource fuente = recrear(ESQUEMA_MISMO_DESPLIEGUE);
		JdbcTemplate f = new JdbcTemplate(fuente);
		flyway(fuente, "32.15", true).migrate();

		FlywayException error = assertThrows(FlywayException.class, () -> flyway(fuente, "32.20", false).migrate());
		assertTrue(mensajeCompleto(error).contains(GUARDA), mensajeCompleto(error));
		assertEquals("32.19", ultimaVersion(f));
		assertEquals("YES", nulable(f, "disciplina", "deporte_id"));
		assertEquals("YES", nulable(f, "grado", "deporte_grado_id"));

		// Otro despliegue al rato (V32_16 aplicada hace menos de una hora): tampoco.
		Flyway alRato = flyway(fuente, "32.20", false);
		alRato.repair();
		FlywayException otraVez = assertThrows(FlywayException.class, alRato::migrate);
		assertTrue(mensajeCompleto(otraVez).contains(GUARDA), mensajeCompleto(otraVez));
		assertEquals("YES", nulable(f, "disciplina", "deporte_id"));

		desplegadoHaceDias(f);
		Flyway siguiente = flyway(fuente, "32.20", false);
		siguiente.repair();
		siguiente.migrate();
		assertEquals("32.20", ultimaVersion(f));
		assertEquals("NO", nulable(f, "disciplina", "deporte_id"));
		assertEquals("NO", nulable(f, "grado", "deporte_grado_id"));

		// Con el placeholder de pruebas (tests y docker-compose que migran de cero): todo en una sola ejecución.
		DataSource otra = recrear(ESQUEMA_MISMO_DESPLIEGUE);
		JdbcTemplate o = new JdbcTemplate(otra);
		flyway(otra, "32.20", true).migrate();
		assertEquals("32.20", ultimaVersion(o));
		assertEquals("NO", nulable(o, "disciplina", "deporte_id"));
		assertEquals("NO", nulable(o, "grado", "deporte_grado_id"));
	}

	/**
	 * Un vínculo que falta para V32_20 con un error con nombre, antes de cambiar nada (los cuatro casos, uno cada vez);
	 * corregido, {@code repair} + {@code migrate} la aplica.
	 */
	@Test
	void faltaUnVinculo_paraConErrorConNombre_sinCambiarNada_yCorregidoAplica() {
		DataSource fuente = recrear(ESQUEMA_VINCULOS);
		JdbcTemplate f = new JdbcTemplate(fuente);
		flyway(fuente, "32.19", true).migrate();
		long org = nuevaOrganizacion(f, "vinculos-v32-20");
		long pilates = deporte(f, "PILATES");
		long kickboxing = deporte(f, "KICKBOXING");
		long taekwondo = deporte(f, "TAEKWONDO");
		desplegadoHaceDias(f);

		// 1. Disciplina sin deporte.
		f.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden)
				VALUES (?, 'PILATES', 'Pilates IT', NULL, 14, 1)""", org);
		long disciplina = f.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ? AND codigo = 'PILATES'",
				Long.class, org);
		fallaCon(fuente, f, "catalogo_deportes_disciplina_sin_deporte");
		f.update("UPDATE disciplina SET deporte_id = ? WHERE id = ?", pilates, disciplina);

		// 2. Disciplina enlazada a un deporte con otro código.
		f.update("UPDATE disciplina SET deporte_id = ? WHERE id = ?", kickboxing, disciplina);
		fallaCon(fuente, f, "catalogo_deportes_disciplina_con_codigo_distinto_del_deporte");
		f.update("UPDATE disciplina SET deporte_id = ? WHERE id = ?", pilates, disciplina);

		// 3. Grado de un sistema en uso (el de una disciplina, aunque no esté activa) sin vínculo.
		long sistemaTkd = nuevoSistema(f, org);
		f.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden, activa,
				  deporte_id)
				VALUES (?, 'TAEKWONDO', 'Taekwondo IT', ?, 14, 2, FALSE, ?)""", org, sistemaTkd, taekwondo);
		Map<String, Object> moldeTkd = f.queryForMap(
				"SELECT id, codigo FROM deporte_grado WHERE deporte_id = ? ORDER BY orden, id LIMIT 1", taekwondo);
		f.update("""
				INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden, aplica_a)
				VALUES (?, ?, ?, 'Grado en uso IT', 1, 'TODOS')""", org, sistemaTkd, moldeTkd.get("codigo"));
		long gradoEnUso = f.queryForObject("SELECT id FROM grado WHERE sistema_grados_id = ?", Long.class, sistemaTkd);
		fallaCon(fuente, f, "catalogo_deportes_grado_en_uso_sin_vinculo");
		f.update("UPDATE grado SET deporte_grado_id = ? WHERE id = ?", moldeTkd.get("id"), gradoEnUso);

		// 4. Grado de un sistema que no usa ninguna disciplina, sin vínculo (el NOT NULL no lo admitiría).
		long sistemaSuelto = nuevoSistema(f, org);
		f.update("""
				INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden, aplica_a)
				VALUES (?, ?, ?, 'Grado suelto IT', 1, 'TODOS')""", org, sistemaSuelto, moldeTkd.get("codigo"));
		long gradoSuelto = f.queryForObject("SELECT id FROM grado WHERE sistema_grados_id = ?", Long.class,
				sistemaSuelto);
		fallaCon(fuente, f, "catalogo_deportes_grado_sin_uso_sin_vinculo");
		f.update("UPDATE grado SET deporte_grado_id = ? WHERE id = ?", moldeTkd.get("id"), gradoSuelto);

		// Corregido todo: repair + migrate aplica (despliegue posterior, guarda activa).
		List<String> antes = todo(f);
		Flyway reintento = flyway(fuente, "32.20", false);
		reintento.repair();
		reintento.migrate();
		assertEquals("32.20", ultimaVersion(f));
		assertEquals("NO", nulable(f, "disciplina", "deporte_id"));
		assertEquals("NO", nulable(f, "grado", "deporte_grado_id"));
		assertEquals(antes, todo(f));
	}

	// ------------------------------------------------------------------ utilidades

	/** V32_20 para con ese error con nombre, sin cambiar ninguna fila ni la nulabilidad; deja la historia reparada. */
	private static void fallaCon(DataSource fuente, JdbcTemplate f, String nombre) {
		List<String> antes = todo(f);
		Flyway intento = flyway(fuente, "32.20", false);
		FlywayException error = assertThrows(FlywayException.class, intento::migrate);
		assertTrue(mensajeCompleto(error).contains(nombre), mensajeCompleto(error));
		assertEquals("32.19", ultimaVersion(f));
		assertEquals("YES", nulable(f, "disciplina", "deporte_id"));
		assertEquals("YES", nulable(f, "grado", "deporte_grado_id"));
		assertEquals(antes, todo(f));
		intento.repair();
	}

	private static void assertVinculosACero(Map<String, Object> fila) {
		for (String recuento : List.of("disciplinas_sin_deporte", "disciplinas_codigo_distinto",
				"grados_en_uso_sin_vinculo", "grados_sin_uso_sin_vinculo")) {
			assertEquals(0L, numero(fila, recuento), recuento);
		}
	}

	private static long numero(Map<String, Object> fila, String columna) {
		return ((Number) fila.get(columna)).longValue();
	}

	/** Simula que todo lo aplicado hasta ahora se desplegó hace días (la guarda mira la hora de V32_16). */
	private static void desplegadoHaceDias(JdbcTemplate f) {
		f.update("UPDATE flyway_schema_history SET installed_on = installed_on - INTERVAL 2 DAY");
	}

	private static long nuevaOrganizacion(JdbcTemplate f, String slug) {
		f.update("INSERT INTO organizacion (slug, nombre) VALUES (?, ?)", slug, "Escuela " + slug);
		return f.queryForObject("SELECT id FROM organizacion WHERE slug = ?", Long.class, slug);
	}

	private static long nuevoSistema(JdbcTemplate f, long org) {
		f.update("INSERT INTO sistema_grados (organizacion_id, nombre) VALUES (?, ?)", org,
				"Sistema IT " + System.nanoTime());
		return f.queryForObject("SELECT MAX(id) FROM sistema_grados WHERE organizacion_id = ?", Long.class, org);
	}

	private static long deporte(JdbcTemplate f, String codigo) {
		return f.queryForObject("SELECT id FROM deporte WHERE codigo = ?", Long.class, codigo);
	}

	private static String nulable(JdbcTemplate f, String tabla, String columna) {
		return f.queryForObject("""
				SELECT IS_NULLABLE FROM information_schema.COLUMNS
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?""", String.class, tabla, columna);
	}

	private static String tipo(JdbcTemplate f, String tabla, String columna) {
		return f.queryForObject("""
				SELECT COLUMN_TYPE FROM information_schema.COLUMNS
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?""", String.class, tabla, columna);
	}

	/** Índices (con sus columnas y unicidad) y claves ajenas de disciplina y grado. */
	private static List<String> estructura(JdbcTemplate f) {
		List<String> filas = new ArrayList<>(f.queryForList("""
				SELECT CONCAT('IX|', TABLE_NAME, '|', INDEX_NAME, '|', NON_UNIQUE, '|',
				  GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX))
				FROM information_schema.STATISTICS
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('disciplina', 'grado')
				GROUP BY TABLE_NAME, INDEX_NAME, NON_UNIQUE""", String.class));
		filas.addAll(f.queryForList("""
				SELECT CONCAT('FK|', TABLE_NAME, '|', CONSTRAINT_NAME, '|', COLUMN_NAME, '|', REFERENCED_TABLE_NAME)
				FROM information_schema.KEY_COLUMN_USAGE
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('disciplina', 'grado')
				  AND REFERENCED_TABLE_NAME IS NOT NULL""", String.class));
		filas.sort(null);
		return filas;
	}

	/** Todas las filas de disciplina, grado, sistema_grados, deporte y deporte_grado, como texto ordenado. */
	private static List<String> todo(JdbcTemplate f) {
		List<String> filas = new ArrayList<>();
		for (String tabla : List.of("disciplina", "grado", "sistema_grados", "deporte", "deporte_grado")) {
			for (Map<String, Object> fila : f.queryForList("SELECT * FROM " + tabla)) {
				filas.add(tabla + ":" + fila.entrySet().stream()
						.map(e -> e.getKey() + "=" + (e.getValue() instanceof byte[] b ? HexFormat.of().formatHex(b)
								: String.valueOf(e.getValue())))
						.collect(Collectors.joining("|")));
			}
		}
		filas.sort(null);
		return filas;
	}

	private static String ultimaVersion(JdbcTemplate j) {
		return j.queryForObject(
				"SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1",
				String.class);
	}

	private static String mensajeCompleto(Throwable error) {
		StringBuilder sb = new StringBuilder();
		for (Throwable t = error; t != null; t = t.getCause()) {
			sb.append(t.getMessage()).append(" | ");
		}
		return sb.toString();
	}

	private static void ejecutar(DataSource fuente) throws Exception {
		try (Connection conexion = fuente.getConnection()) {
			ScriptUtils.executeSqlScript(conexion,
					new EncodedResource(new ClassPathResource(V32_20), StandardCharsets.UTF_8));
		}
	}

	/** {@code permitirMismoDespliegue = false}: como en producción (guarda de V28 y de V32_20 activa). */
	private static Flyway flyway(DataSource fuente, String objetivo, boolean permitirMismoDespliegue) {
		return Flyway.configure().dataSource(fuente).locations("classpath:db/migration")
				.placeholders(Map.of(ContraccionCatalogoMigracionIntegrationTest.PERMITIR_CON_V27,
						Boolean.toString(permitirMismoDespliegue)))
				.target(objetivo).load();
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
