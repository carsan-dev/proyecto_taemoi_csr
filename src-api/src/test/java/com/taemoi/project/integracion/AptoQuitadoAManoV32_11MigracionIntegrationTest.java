package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.util.ArrayList;
import java.util.LinkedHashMap;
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
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ScriptUtils;

/**
 * V32_11 («apto quitado a mano»): {@code alumno_deporte.apto_quitado_a_mano} BOOLEAN NOT NULL DEFAULT FALSE al final de
 * la tabla, sobre una base en V32_10 con dos escuelas propias del test y alumnos aptos y no aptos. Todas las filas
 * quedan en FALSE (no se infiere nada del pasado) y nada más cambia; el INSERT sin la columna (el código anterior) la
 * deja en FALSE; repetirla, también tras perder la columna, no cambia nada y completa lo que faltara. Ejecuta
 * {@code docs/multi-escuela/postcheck-apto-quitado-a-mano.sql}. Datos inventados.
 */
@Tag("migracion")
@Tag("migracion-antigua")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class AptoQuitadoAManoV32_11MigracionIntegrationTest extends MySqlIntegrationTest {

	private static final String ESQUEMA = "taemoi_v32_11_it";
	private static final String V32_11 = "db/migration/V32_11__apto_quitado_a_mano.sql";
	private static final String COLUMNA = "apto_quitado_a_mano";
	/** Todo el esquema salvo la columna nueva y el historial de Flyway (que gana su fila). */
	private static final String COLUMNAS_DEL_ESQUEMA = """
			SELECT TABLE_NAME, COLUMN_NAME, ORDINAL_POSITION, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, EXTRA,
			       CHARACTER_SET_NAME, COLLATION_NAME
			FROM information_schema.COLUMNS
			WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> 'flyway_schema_history'
			  AND NOT (TABLE_NAME = 'alumno_deporte' AND COLUMN_NAME = 'apto_quitado_a_mano')
			ORDER BY TABLE_NAME, ORDINAL_POSITION""";
	private static final String INDICES_DEL_ESQUEMA = """
			SELECT TABLE_NAME, INDEX_NAME, COLUMN_NAME, NON_UNIQUE, SEQ_IN_INDEX FROM information_schema.STATISTICS
			WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> 'flyway_schema_history'
			ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX""";

	DataSource dataSource;
	JdbcTemplate jdbc;
	long escuelaA;
	long escuelaB;
	long disciplinaA;
	long disciplinaB;
	List<String> columnasInscripcionAntes;
	List<Map<String, Object>> columnasAntes;
	List<Map<String, Object>> indicesAntes;
	List<Map<String, Object>> inscripcionesAntes;

	@BeforeAll
	void migrar() {
		dataSource = recrear(ESQUEMA);
		jdbc = new JdbcTemplate(dataSource);
		flyway(dataSource, "32.10").migrate();
		escuelaA = escuela("it-v32-11-a");
		escuelaB = escuela("it-v32-11-b");
		disciplinaA = disciplina(escuelaA);
		disciplinaB = disciplina(escuelaB);
		inscripcion(escuelaA, disciplinaA, "V3211A", true);
		inscripcion(escuelaA, disciplinaA, "V3211B", false);
		inscripcion(escuelaB, disciplinaB, "V3211C", true);

		columnasInscripcionAntes = columnas();
		columnasAntes = jdbc.queryForList(COLUMNAS_DEL_ESQUEMA);
		indicesAntes = jdbc.queryForList(INDICES_DEL_ESQUEMA);
		inscripcionesAntes = inscripciones();
		assertTrue(inscripcionesAntes.size() >= 3);
		// Hasta V32_11: las migraciones posteriores tendrán su propio test.
		flyway(dataSource, "32.11").migrate();
	}

	@Test
	@Order(1)
	void llegaAV32_11() {
		assertEquals("32.11", jdbc.queryForObject(
				"SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1",
				String.class));
	}

	@Test
	@Order(2)
	void añadeLaColumnaAlFinal_noNula_conSuDefecto() {
		assertEquals(con(columnasInscripcionAntes, COLUMNA), columnas());
		assertEquals("tinyint(1) NO 0", definicion());
	}

	/** Solo amplía: nada del esquema cambia salvo la columna; todas las filas en FALSE y el resto igual. */
	@Test
	@Order(3)
	void soloAmplia_todoEnFalse() {
		assertEquals(columnasAntes, jdbc.queryForList(COLUMNAS_DEL_ESQUEMA), "ninguna columna existente cambia");
		assertEquals(indicesAntes, jdbc.queryForList(INDICES_DEL_ESQUEMA), "ningún índice cambia");
		List<Map<String, Object>> ahora = inscripciones();
		ahora.forEach(f -> assertEquals(Boolean.FALSE, f.get(COLUMNA), "inscripción " + f.get("id")));
		assertEquals(inscripcionesAntes, sin(ahora, COLUMNA));
	}

	@Test
	@Order(4)
	void postcheck_justoTrasDesplegar() throws Exception {
		List<List<Map<String, Object>>> resultados = postcheck();
		Map<String, Object> fila = resultados.get(0).get(0);
		for (String columna : List.of("flyway_32_11", "ultima_es_32_11", "columna_apto_quitado_a_mano")) {
			assertEquals(1L, numero(fila, columna), columna);
		}
		assertEquals(0L, numero(fila, "quitados_a_mano"));
		assertEquals(0L, numero(fila, "quitados_y_aptos"));
		assertEquals((long) inscripcionesAntes.size(), numero(fila, "inscripciones"));

		Map<Long, Map<String, Object>> porEscuela = porOrganizacion(resultados.get(1));
		assertEquals(2L, numero(porEscuela.get(escuelaA), "inscripciones"));
		assertEquals(1L, numero(porEscuela.get(escuelaA), "aptos"));
		assertEquals(0L, numero(porEscuela.get(escuelaA), "quitados_a_mano"));
		assertEquals(1L, numero(porEscuela.get(escuelaB), "inscripciones"));
		assertEquals(1L, numero(porEscuela.get(escuelaB), "aptos"));
		assertEquals(0L, numero(porEscuela.get(escuelaB), "quitados_a_mano"));
	}

	/** El código anterior inserta sin la columna: queda en FALSE; el cambio se cuenta en el postcheck. */
	@Test
	@Order(5)
	void insertarSinLaColumna_quedaEnFalse_yElCambioSeCuenta() throws Exception {
		long nueva = inscripcion(escuelaB, disciplinaB, "V3211NUEVA", false);
		assertEquals(Boolean.FALSE, jdbc.queryForObject(
				"SELECT " + COLUMNA + " FROM alumno_deporte WHERE alumno_id = ?", Boolean.class, nueva));
		jdbc.update("UPDATE alumno_deporte SET " + COLUMNA + " = TRUE WHERE alumno_id = ?", nueva);
		List<List<Map<String, Object>>> resultados = postcheck();
		assertEquals(1L, numero(resultados.get(0).get(0), "quitados_a_mano"));
		assertEquals(0L, numero(resultados.get(0).get(0), "quitados_y_aptos"));
		assertEquals(1L, numero(porOrganizacion(resultados.get(1)).get(escuelaB), "quitados_a_mano"));
		jdbc.update("DELETE FROM alumno_deporte WHERE alumno_id = ?", nueva);
		jdbc.update("DELETE FROM alumno WHERE id = ?", nueva);
		assertEquals(0L, numero(postcheck().get(0).get(0), "quitados_a_mano"));
	}

	/** Repetible: otra vez no cambia nada; sin la columna (fallo a medias), la vuelve a añadir. */
	@Test
	@Order(6)
	void repetirla_noCambiaNada_yCompletaLoQueFalte() throws Exception {
		ejecutarV32_11();
		assertEquals(con(columnasInscripcionAntes, COLUMNA), columnas());
		assertEquals(inscripcionesAntes, sin(inscripciones(), COLUMNA));

		jdbc.execute("ALTER TABLE alumno_deporte DROP COLUMN " + COLUMNA);
		ejecutarV32_11();
		ejecutarV32_11();
		assertEquals(con(columnasInscripcionAntes, COLUMNA), columnas());
		assertEquals("tinyint(1) NO 0", definicion());
		assertEquals(inscripcionesAntes, sin(inscripciones(), COLUMNA));
		assertEquals(1L, numero(postcheck().get(0).get(0), "columna_apto_quitado_a_mano"));
	}

	// ------------------------------------------------------------------ utilidades

	private long escuela(String slug) {
		jdbc.update("INSERT INTO organizacion (slug, nombre) VALUES (?, 'Escuela V32_11')", slug);
		return jdbc.queryForObject("SELECT id FROM organizacion WHERE slug = ?", Long.class, slug);
	}

	private long disciplina(long organizacion) {
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden)
				VALUES (?, 'TAEKWONDO', 'Taekwondo V32_11', NULL, 14, 1)""", organizacion);
		return jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ?", Long.class, organizacion);
	}

	/** Un alumno de esa escuela con una inscripción en esa disciplina, insertados sin la columna nueva. */
	private long inscripcion(long organizacion, long disciplina, String nombre, boolean apto) {
		long expediente = jdbc.queryForObject("SELECT COALESCE(MAX(numero_expediente), 70000) + 1 FROM alumno",
				Long.class);
		jdbc.update("""
				INSERT INTO alumno (activo, apellidos, autorizacion_web, direccion, fecha_nacimiento, nombre,
				  numero_expediente, telefono, tiene_derecho_examen, organizacion_id)
				VALUES (TRUE, 'PRUEBA', 1, 'Calle 1', '2012-01-01', ?, ?, '600000000', 0, ?)""", nombre, expediente,
				organizacion);
		long alumno = jdbc.queryForObject("SELECT id FROM alumno WHERE numero_expediente = ? AND organizacion_id = ?",
				Long.class, expediente, organizacion);
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, alumno_id, competidor, principal, tiene_licencia,
				  organizacion_id, fecha_alta, fecha_alta_inicial, disciplina_id)
				VALUES (TRUE, ?, ?, 0, 1, 0, ?, '2024-09-01', '2024-09-01', ?)""", apto, alumno, organizacion,
				disciplina);
		return alumno;
	}

	private void ejecutarV32_11() throws Exception {
		try (Connection conexion = dataSource.getConnection()) {
			ScriptUtils.executeSqlScript(conexion,
					new EncodedResource(new ClassPathResource(V32_11), StandardCharsets.UTF_8));
		}
	}

	private List<Map<String, Object>> inscripciones() {
		return jdbc.queryForList("SELECT * FROM alumno_deporte ORDER BY id");
	}

	private static List<Map<String, Object>> sin(List<Map<String, Object>> filas, String columna) {
		return filas.stream().map(f -> {
			Map<String, Object> copia = new LinkedHashMap<>(f);
			copia.remove(columna);
			return copia;
		}).toList();
	}

	private static List<String> con(List<String> antes, String nueva) {
		List<String> esperadas = new ArrayList<>(antes);
		esperadas.add(nueva);
		return esperadas;
	}

	private List<String> columnas() {
		return jdbc.queryForList("""
				SELECT COLUMN_NAME FROM information_schema.COLUMNS
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'alumno_deporte' ORDER BY ORDINAL_POSITION""",
				String.class);
	}

	private String definicion() {
		return jdbc.queryForObject("""
				SELECT CONCAT(COLUMN_TYPE, ' ', IS_NULLABLE, ' ', COLUMN_DEFAULT) FROM information_schema.COLUMNS
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'alumno_deporte' AND COLUMN_NAME = ?""", String.class,
				COLUMNA);
	}

	private List<List<Map<String, Object>>> postcheck() throws Exception {
		return SedesVinculosMigracionIntegrationTest.ejecutarScriptDocs(dataSource, "postcheck-apto-quitado-a-mano.sql");
	}

	private static Map<Long, Map<String, Object>> porOrganizacion(List<Map<String, Object>> filas) {
		Map<Long, Map<String, Object>> resultado = new LinkedHashMap<>();
		for (Map<String, Object> f : filas) {
			resultado.put(numero(f, "organizacion_id"), f);
		}
		return resultado;
	}

	private static long numero(Map<String, Object> fila, String columna) {
		return ((Number) fila.get(columna)).longValue();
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
