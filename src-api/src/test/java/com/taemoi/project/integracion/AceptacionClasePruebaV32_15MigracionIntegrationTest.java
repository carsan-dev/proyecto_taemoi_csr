package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.util.List;
import java.util.Map;

import javax.sql.DataSource;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.EncodedResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ScriptUtils;

/**
 * V32_15 (asunción de responsabilidad de la clase de prueba): crea {@code aceptacion_clase_prueba} vacía, con sus
 * columnas, índices y clave ajena a {@code organizacion}, sobre una base en V32_14. Solo amplía: ninguna otra tabla,
 * columna, índice ni fila cambia; repetirla no cambia nada. Datos inventados.
 */
@Tag("migracion")
@Tag("migracion-antigua")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class AceptacionClasePruebaV32_15MigracionIntegrationTest extends MySqlIntegrationTest {

	private static final String ESQUEMA = "taemoi_v32_15_it";
	private static final String V32_15 = "db/migration/V32_15__aceptacion_clase_prueba.sql";
	private static final String TABLA = "aceptacion_clase_prueba";
	/** Todo el esquema salvo la tabla nueva y el historial de Flyway (que gana su fila). */
	private static final String COLUMNAS_DEL_ESQUEMA = """
			SELECT TABLE_NAME, COLUMN_NAME, ORDINAL_POSITION, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, EXTRA,
			       CHARACTER_SET_NAME, COLLATION_NAME
			FROM information_schema.COLUMNS
			WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME NOT IN ('flyway_schema_history', 'aceptacion_clase_prueba')
			ORDER BY TABLE_NAME, ORDINAL_POSITION""";
	private static final String INDICES_DEL_ESQUEMA = """
			SELECT TABLE_NAME, INDEX_NAME, COLUMN_NAME, NON_UNIQUE, SEQ_IN_INDEX FROM information_schema.STATISTICS
			WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME NOT IN ('flyway_schema_history', 'aceptacion_clase_prueba')
			ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX""";
	private static final String CLAVES_AJENAS = """
			SELECT TABLE_NAME, CONSTRAINT_NAME, REFERENCED_TABLE_NAME, DELETE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS
			WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME <> 'aceptacion_clase_prueba'
			ORDER BY TABLE_NAME, CONSTRAINT_NAME""";

	DataSource dataSource;
	JdbcTemplate jdbc;
	long escuela;
	List<Map<String, Object>> columnasAntes;
	List<Map<String, Object>> indicesAntes;
	List<Map<String, Object>> clavesAntes;
	List<Map<String, Object>> organizacionesAntes;

	@BeforeAll
	void migrar() {
		dataSource = recrear(ESQUEMA);
		jdbc = new JdbcTemplate(dataSource);
		flyway(dataSource, "32.14").migrate();
		jdbc.update("INSERT INTO organizacion (slug, nombre) VALUES ('it-v32-15', 'Escuela V32_15')");
		escuela = jdbc.queryForObject("SELECT id FROM organizacion WHERE slug = 'it-v32-15'", Long.class);

		columnasAntes = jdbc.queryForList(COLUMNAS_DEL_ESQUEMA);
		indicesAntes = jdbc.queryForList(INDICES_DEL_ESQUEMA);
		clavesAntes = jdbc.queryForList(CLAVES_AJENAS);
		organizacionesAntes = jdbc.queryForList("SELECT * FROM organizacion ORDER BY id");
		assertEquals(0, jdbc.queryForObject("""
				SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?""",
				Integer.class, TABLA));
		// Hasta V32_15: las migraciones posteriores tendrán su propio test.
		flyway(dataSource, "32.15").migrate();
	}

	@Test
	@Order(1)
	void llegaAV32_15() {
		assertEquals("32.15", jdbc.queryForObject(
				"SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1",
				String.class));
	}

	@Test
	@Order(2)
	void creaLaTablaVacia_conSusColumnas() {
		assertEquals(List.of(
				"id bigint NO auto_increment",
				"organizacion_id bigint NO ",
				"nombre varchar(50) NO ",
				"contacto varchar(160) NO ",
				"quien varchar(5) NO ",
				"participante varchar(50) YES ",
				"edad int YES ",
				"clase varchar(20) YES ",
				"version_texto int NO ",
				"aceptada_en datetime NO "), definicion());
		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM " + TABLA, Integer.class));
		assertEquals("InnoDB utf8mb4_0900_ai_ci", jdbc.queryForObject("""
				SELECT CONCAT(ENGINE, ' ', TABLE_COLLATION) FROM information_schema.TABLES
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?""", String.class, TABLA));
	}

	@Test
	@Order(3)
	void indicesYClaveAjena() {
		assertEquals(List.of(
				"PRIMARY 1 id",
				"idx_aceptacion_clase_prueba_aceptada_en 1 aceptada_en",
				"idx_aceptacion_clase_prueba_organizacion_aceptada_en 1 organizacion_id",
				"idx_aceptacion_clase_prueba_organizacion_aceptada_en 2 aceptada_en"),
				jdbc.queryForList("""
						SELECT CONCAT(INDEX_NAME, ' ', SEQ_IN_INDEX, ' ', COLUMN_NAME) FROM information_schema.STATISTICS
						WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
						ORDER BY INDEX_NAME = 'PRIMARY' DESC, INDEX_NAME, SEQ_IN_INDEX""", String.class, TABLA));
		assertEquals(List.of("fk_aceptacion_clase_prueba_organizacion organizacion NO ACTION"), jdbc.queryForList("""
				SELECT CONCAT(CONSTRAINT_NAME, ' ', REFERENCED_TABLE_NAME, ' ', DELETE_RULE)
				FROM information_schema.REFERENTIAL_CONSTRAINTS
				WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = ?""", String.class, TABLA));

		insertar(escuela);
		assertThrows(DataIntegrityViolationException.class, () -> insertar(999_999L), "escuela inexistente");
		jdbc.update("DELETE FROM " + TABLA);
	}

	/** Solo amplía: nada del esquema ni de las escuelas cambia. */
	@Test
	@Order(4)
	void soloAmplia() {
		assertEquals(columnasAntes, jdbc.queryForList(COLUMNAS_DEL_ESQUEMA), "ninguna columna existente cambia");
		assertEquals(indicesAntes, jdbc.queryForList(INDICES_DEL_ESQUEMA), "ningún índice cambia");
		assertEquals(clavesAntes, jdbc.queryForList(CLAVES_AJENAS), "ninguna clave ajena cambia");
		assertEquals(organizacionesAntes, jdbc.queryForList("SELECT * FROM organizacion ORDER BY id"));
	}

	/** Repetible: otra vez no cambia nada ni toca las filas que ya haya. */
	@Test
	@Order(5)
	void repetirla_noCambiaNada() throws Exception {
		insertar(escuela);
		List<String> antes = definicion();
		List<Map<String, Object>> filas = jdbc.queryForList("SELECT * FROM " + TABLA);
		try (Connection conexion = dataSource.getConnection()) {
			ScriptUtils.executeSqlScript(conexion,
					new EncodedResource(new ClassPathResource(V32_15), StandardCharsets.UTF_8));
		}
		assertEquals(antes, definicion());
		assertEquals(filas, jdbc.queryForList("SELECT * FROM " + TABLA));
		assertTrue(filas.size() == 1);
		assertEquals(columnasAntes, jdbc.queryForList(COLUMNAS_DEL_ESQUEMA));
	}

	// ------------------------------------------------------------------ utilidades

	private void insertar(long organizacion) {
		jdbc.update("""
				INSERT INTO aceptacion_clase_prueba (organizacion_id, nombre, contacto, quien, participante, edad, clase,
				  version_texto, aceptada_en)
				VALUES (?, 'Ana V3215', '612345678', 'peque', 'Leo V3215', 7, 'tkd-inf', 1, '2026-12-07 10:00:00')""",
				organizacion);
	}

	private List<String> definicion() {
		return jdbc.queryForList("""
				SELECT CONCAT(COLUMN_NAME, ' ', COLUMN_TYPE, ' ', IS_NULLABLE, ' ', EXTRA) FROM information_schema.COLUMNS
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION""", String.class, TABLA);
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
