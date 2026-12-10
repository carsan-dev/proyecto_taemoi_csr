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
 * V32_14 («Mostrar plazas en la web»): {@code grupo.mostrar_plazas_web} BOOLEAN NOT NULL DEFAULT TRUE al final de la
 * tabla, sobre una base en V32_13 con dos escuelas propias del test y sus grupos. Todos los grupos quedan encendidos
 * (ninguno cambia en la web) y nada más cambia; el INSERT sin la columna (el código anterior) la deja encendida;
 * repetirla, también tras perder la columna, no cambia nada y completa lo que faltara. Ejecuta
 * {@code docs/multi-escuela/postcheck-v32_14-mostrar-plazas.sql}. Datos inventados.
 */
@Tag("migracion")
@Tag("migracion-antigua")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class GrupoMostrarPlazasWebV32_14MigracionIntegrationTest extends MySqlIntegrationTest {

	private static final String ESQUEMA = "taemoi_v32_14_it";
	private static final String V32_14 = "db/migration/V32_14__grupo_mostrar_plazas_web.sql";
	private static final String COLUMNA = "mostrar_plazas_web";
	/** Todo el esquema salvo la columna nueva y el historial de Flyway (que gana su fila). */
	private static final String COLUMNAS_DEL_ESQUEMA = """
			SELECT TABLE_NAME, COLUMN_NAME, ORDINAL_POSITION, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, EXTRA,
			       CHARACTER_SET_NAME, COLLATION_NAME
			FROM information_schema.COLUMNS
			WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> 'flyway_schema_history'
			  AND NOT (TABLE_NAME = 'grupo' AND COLUMN_NAME = 'mostrar_plazas_web')
			ORDER BY TABLE_NAME, ORDINAL_POSITION""";
	private static final String INDICES_DEL_ESQUEMA = """
			SELECT TABLE_NAME, INDEX_NAME, COLUMN_NAME, NON_UNIQUE, SEQ_IN_INDEX FROM information_schema.STATISTICS
			WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> 'flyway_schema_history'
			ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX""";

	DataSource dataSource;
	JdbcTemplate jdbc;
	long escuelaA;
	long escuelaB;
	List<String> columnasGrupoAntes;
	List<Map<String, Object>> columnasAntes;
	List<Map<String, Object>> indicesAntes;
	List<Map<String, Object>> gruposAntes;
	long gruposDeA;
	long gruposDeB;

	@BeforeAll
	void migrar() {
		dataSource = recrear(ESQUEMA);
		jdbc = new JdbcTemplate(dataSource);
		flyway(dataSource, "32.13").migrate();
		escuelaA = escuela("it-v32-14-a");
		escuelaB = escuela("it-v32-14-b");
		long sedeA = sede(escuelaA);
		long sedeB = sede(escuelaB);
		long disciplinaA = disciplina(escuelaA);
		long disciplinaB = disciplina(escuelaB);
		grupo(escuelaA, disciplinaA, sedeA, "V3214 A1");
		grupo(escuelaA, disciplinaA, sedeA, "V3214 A2");
		grupo(escuelaB, disciplinaB, sedeB, "V3214 B1");
		gruposDeA = contarGrupos(escuelaA);
		gruposDeB = contarGrupos(escuelaB);

		columnasGrupoAntes = columnas();
		columnasAntes = jdbc.queryForList(COLUMNAS_DEL_ESQUEMA);
		indicesAntes = jdbc.queryForList(INDICES_DEL_ESQUEMA);
		gruposAntes = grupos();
		assertTrue(gruposAntes.size() >= 3);
		// Hasta V32_14: las migraciones posteriores tendrán su propio test.
		flyway(dataSource, "32.14").migrate();
	}

	@Test
	@Order(1)
	void llegaAV32_14() {
		assertEquals("32.14", jdbc.queryForObject(
				"SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1",
				String.class));
	}

	@Test
	@Order(2)
	void añadeLaColumnaAlFinal_noNula_conSuDefecto() {
		assertEquals(con(columnasGrupoAntes, COLUMNA), columnas());
		assertEquals("tinyint(1) NO 1", definicion());
	}

	/** Solo amplía: nada del esquema cambia salvo la columna; todos los grupos encendidos y el resto igual. */
	@Test
	@Order(3)
	void soloAmplia_todosEncendidos() {
		assertEquals(columnasAntes, jdbc.queryForList(COLUMNAS_DEL_ESQUEMA), "ninguna columna existente cambia");
		assertEquals(indicesAntes, jdbc.queryForList(INDICES_DEL_ESQUEMA), "ningún índice cambia");
		List<Map<String, Object>> ahora = grupos();
		ahora.forEach(f -> assertEquals(Boolean.TRUE, f.get(COLUMNA), "grupo " + f.get("id")));
		assertEquals(gruposAntes, sin(ahora, COLUMNA));
	}

	@Test
	@Order(4)
	void postcheck_justoTrasDesplegar() throws Exception {
		List<List<Map<String, Object>>> resultados = postcheck();
		Map<String, Object> fila = resultados.get(0).get(0);
		for (String columna : List.of("flyway_32_14", "ultima_es_32_14", "columna_ok")) {
			assertEquals(1L, numero(fila, columna), columna);
		}
		assertEquals((long) gruposAntes.size(), numero(fila, "grupos"));
		assertEquals((long) gruposAntes.size(), numero(fila, "grupos_encendidos"));
		assertEquals(0L, numero(fila, "grupos_apagados"));

		Map<Long, Map<String, Object>> porEscuela = porOrganizacion(resultados.get(1));
		assertEquals(gruposDeA, numero(porEscuela.get(escuelaA), "grupos"));
		assertEquals(gruposDeA, numero(porEscuela.get(escuelaA), "encendidos"));
		assertEquals(0L, numero(porEscuela.get(escuelaA), "apagados"));
		assertEquals(gruposDeB, numero(porEscuela.get(escuelaB), "grupos"));
		assertEquals(0L, numero(porEscuela.get(escuelaB), "apagados"));
	}

	/** El código anterior inserta sin la columna: queda encendida; un apagado se cuenta en el postcheck. */
	@Test
	@Order(5)
	void insertarSinLaColumna_quedaEncendida_yElApagadoSeCuenta() throws Exception {
		long sede = jdbc.queryForObject("SELECT MIN(id) FROM sede WHERE organizacion_id = ?", Long.class, escuelaB);
		long disciplina = jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ?", Long.class,
				escuelaB);
		long nuevo = grupo(escuelaB, disciplina, sede, "V3214 NUEVO");
		assertEquals(Boolean.TRUE, jdbc.queryForObject(
				"SELECT " + COLUMNA + " FROM grupo WHERE id = ?", Boolean.class, nuevo));
		jdbc.update("UPDATE grupo SET " + COLUMNA + " = FALSE WHERE id = ?", nuevo);
		List<List<Map<String, Object>>> resultados = postcheck();
		assertEquals(1L, numero(resultados.get(0).get(0), "grupos_apagados"));
		assertEquals(1L, numero(porOrganizacion(resultados.get(1)).get(escuelaB), "apagados"));
		jdbc.update("DELETE FROM grupo WHERE id = ?", nuevo);
		assertEquals(0L, numero(postcheck().get(0).get(0), "grupos_apagados"));
	}

	/** Repetible: otra vez no cambia nada; sin la columna (fallo a medias), la vuelve a añadir. */
	@Test
	@Order(6)
	void repetirla_noCambiaNada_yCompletaLoQueFalte() throws Exception {
		ejecutarV32_14();
		assertEquals(con(columnasGrupoAntes, COLUMNA), columnas());
		assertEquals(gruposAntes, sin(grupos(), COLUMNA));

		jdbc.execute("ALTER TABLE grupo DROP COLUMN " + COLUMNA);
		ejecutarV32_14();
		ejecutarV32_14();
		assertEquals(con(columnasGrupoAntes, COLUMNA), columnas());
		assertEquals("tinyint(1) NO 1", definicion());
		assertEquals(gruposAntes, sin(grupos(), COLUMNA));
		assertEquals(1L, numero(postcheck().get(0).get(0), "columna_ok"));
	}

	// ------------------------------------------------------------------ utilidades

	private long escuela(String slug) {
		jdbc.update("INSERT INTO organizacion (slug, nombre) VALUES (?, 'Escuela V32_14')", slug);
		return jdbc.queryForObject("SELECT id FROM organizacion WHERE slug = ?", Long.class, slug);
	}

	private long sede(long organizacion) {
		jdbc.update("INSERT INTO sede (organizacion_id, nombre, activa) VALUES (?, 'Sede V32_14', TRUE)", organizacion);
		return jdbc.queryForObject("SELECT MAX(id) FROM sede WHERE organizacion_id = ?", Long.class, organizacion);
	}

	private long disciplina(long organizacion) {
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden)
				VALUES (?, 'TAEKWONDO', 'Taekwondo V32_14', NULL, 14, 1)""", organizacion);
		return jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ?", Long.class, organizacion);
	}

	/** Un grupo insertado sin la columna nueva (como el código anterior). */
	private long grupo(long organizacion, long disciplina, long sede, String nombre) {
		jdbc.update("INSERT INTO grupo (nombre, organizacion_id, disciplina_id, sede_id) VALUES (?, ?, ?, ?)", nombre,
				organizacion, disciplina, sede);
		return jdbc.queryForObject("SELECT id FROM grupo WHERE organizacion_id = ? AND nombre = ?", Long.class,
				organizacion, nombre);
	}

	private long contarGrupos(long organizacion) {
		return jdbc.queryForObject("SELECT COUNT(*) FROM grupo WHERE organizacion_id = ?", Long.class, organizacion);
	}

	private void ejecutarV32_14() throws Exception {
		try (Connection conexion = dataSource.getConnection()) {
			ScriptUtils.executeSqlScript(conexion,
					new EncodedResource(new ClassPathResource(V32_14), StandardCharsets.UTF_8));
		}
	}

	private List<Map<String, Object>> grupos() {
		return jdbc.queryForList("SELECT * FROM grupo ORDER BY id");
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
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'grupo' ORDER BY ORDINAL_POSITION""", String.class);
	}

	private String definicion() {
		return jdbc.queryForObject("""
				SELECT CONCAT(COLUMN_TYPE, ' ', IS_NULLABLE, ' ', COLUMN_DEFAULT) FROM information_schema.COLUMNS
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'grupo' AND COLUMN_NAME = ?""", String.class,
				COLUMNA);
	}

	private List<List<Map<String, Object>>> postcheck() throws Exception {
		return SedesVinculosMigracionIntegrationTest.ejecutarScriptDocs(dataSource,
				"postcheck-v32_14-mostrar-plazas.sql");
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
