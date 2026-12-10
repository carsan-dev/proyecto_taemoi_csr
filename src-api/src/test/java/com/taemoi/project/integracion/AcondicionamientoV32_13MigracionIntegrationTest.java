package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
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

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

/**
 * V32_13: disciplina «Acondicionamiento físico» (ACONDICIONAMIENTO) en la organización 1 (Moiskimdo), sus cuatro tarifas
 * (1 día 25 €, 2 días 40 €, 1 día con otro deporte 20 €, 2 días con otro deporte 30 €) y su plantilla de preinscripción
 * (copia de la activa de PILATES, con el título de la nueva). Solo amplía: no cambia el esquema ni ninguna fila
 * existente, no toca otras escuelas y repetirla no inserta nada. Ejecuta
 * {@code docs/multi-escuela/postcheck-v32_13-acondicionamiento.sql}. Datos inventados.
 *
 * <p>Esquema propio migrado hasta 32.12 (Flyway), con una segunda escuela sembrada antes de aplicar 32.13; después el
 * script se relanza a mano con {@link ScriptUtils}.
 */
@Tag("migracion")
@Tag("migracion-antigua")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class AcondicionamientoV32_13MigracionIntegrationTest extends MySqlIntegrationTest {

	private static final String ESQUEMA = "taemoi_v32_13_it";
	private static final String V32_13 = "db/migration/V32_13__disciplina_acondicionamiento.sql";
	private static final String CODIGO = "ACONDICIONAMIENTO";
	private static final String NOMBRE = "Acondicionamiento físico";
	private static final String TITULO = "Solicitud de preinscripción de Acondicionamiento físico";

	/** codigo -> {nombre, importe}, en el orden de tarifa.orden. */
	private static final Map<String, Object[]> TARIFAS = new LinkedHashMap<>();

	static {
		TARIFAS.put("ACONDICIONAMIENTO_1_DIA", new Object[] { NOMBRE + " · 1 día", "25.00" });
		TARIFAS.put("ACONDICIONAMIENTO_2_DIAS", new Object[] { NOMBRE + " · 2 días", "40.00" });
		TARIFAS.put("ACONDICIONAMIENTO_1_DIA_OTRO",
				new Object[] { NOMBRE + " · 1 día con otro deporte", "20.00" });
		TARIFAS.put("ACONDICIONAMIENTO_2_DIAS_OTRO",
				new Object[] { NOMBRE + " · 2 días con otro deporte", "30.00" });
	}

	private static final String COLUMNAS_DEL_ESQUEMA = """
			SELECT TABLE_NAME, COLUMN_NAME, ORDINAL_POSITION, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT
			FROM information_schema.COLUMNS
			WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> 'flyway_schema_history'
			ORDER BY TABLE_NAME, ORDINAL_POSITION""";
	/** Tablas que V32_13 no toca en absoluto. */
	private static final List<String> TABLAS_SIN_CAMBIOS = List.of("alumno", "alumno_deporte", "producto",
			"producto_alumno", "tarifa_sede", "organizacion", "sede", "grupo", "preinscripcion");

	private final ObjectMapper json = new ObjectMapper();

	DataSource dataSource;
	JdbcTemplate jdbc;
	long otra;
	int ordenTarifaAntes;
	int ordenDisciplinaAntes;
	List<Map<String, Object>> tarifasAntes;
	List<Map<String, Object>> disciplinasAntes;
	List<Map<String, Object>> plantillasAntes;
	List<Map<String, Object>> columnasAntes;
	final Map<String, List<Map<String, Object>>> filasAntes = new LinkedHashMap<>();

	@BeforeAll
	void migrar() {
		dataSource = recrear(ESQUEMA);
		jdbc = new JdbcTemplate(dataSource);
		flyway(dataSource, "32.12").migrate();

		// Otra escuela con su PILATES, su tarifa y su plantilla activa: V32_13 no la toca.
		jdbc.update("INSERT INTO organizacion (slug, nombre) VALUES ('otra-v32-13', 'Otra escuela V32_13')");
		otra = jdbc.queryForObject("SELECT id FROM organizacion WHERE slug = 'otra-v32-13'", Long.class);
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden)
				VALUES (?, 'PILATES', 'Pilates V32_13', NULL, 14, 1)""", otra);
		long pilatesOtra = jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ?", Long.class, otra);
		jdbc.update("""
				INSERT INTO tarifa (organizacion_id, disciplina_id, codigo, nombre, importe, activa, orden)
				VALUES (?, ?, 'PILATES', 'Pilates', 35.00, TRUE, 1)""", otra, pilatesOtra);
		jdbc.update("""
				INSERT INTO plantilla_preinscripcion (organizacion_id, disciplina_id, version, activa, contenido,
				  instrucciones, creada_en)
				VALUES (?, ?, 1, 1, '{"titulo":"Otra"}', 'Otra', CURRENT_TIMESTAMP(6))""", otra, pilatesOtra);

		ordenTarifaAntes = jdbc.queryForObject("SELECT MAX(orden) FROM tarifa WHERE organizacion_id = 1", Integer.class);
		ordenDisciplinaAntes = jdbc.queryForObject("SELECT MAX(orden) FROM disciplina WHERE organizacion_id = 1",
				Integer.class);
		tarifasAntes = jdbc.queryForList("SELECT * FROM tarifa ORDER BY id");
		disciplinasAntes = jdbc.queryForList("SELECT * FROM disciplina ORDER BY id");
		plantillasAntes = jdbc.queryForList("SELECT * FROM plantilla_preinscripcion ORDER BY id");
		columnasAntes = jdbc.queryForList(COLUMNAS_DEL_ESQUEMA);
		for (String tabla : TABLAS_SIN_CAMBIOS) {
			filasAntes.put(tabla, jdbc.queryForList("SELECT * FROM " + tabla + " ORDER BY id"));
		}
		flyway(dataSource, "32.13").migrate();
	}

	@Test
	@Order(1)
	void llegaAV32_13() {
		assertEquals("32.13", jdbc.queryForObject(
				"SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1",
				String.class));
	}

	/** Mismos valores que PILATES (V23): sin grados, sin competición ni licencia, adulto a los 14, sin productos. */
	@Test
	@Order(2)
	void disciplina_conLosValoresDePilates_yElSiguienteOrden() {
		Map<String, Object> d = disciplina();
		assertEquals(NOMBRE, d.get("nombre"));
		assertEquals(1L, bytesDeMas("disciplina", ((Number) d.get("id")).longValue()), "«í» en UTF-8 sin doble codificar");
		assertNull(d.get("sistema_grados_id"));
		assertEquals(false, d.get("permite_competicion"));
		assertEquals(false, d.get("requiere_licencia"));
		assertEquals(14, ((Number) d.get("edad_adulto")).intValue());
		assertEquals(ordenDisciplinaAntes + 1, ((Number) d.get("orden")).intValue());
		assertEquals(true, d.get("activa"));
		assertNull(d.get("producto_licencia_id"));
		assertNull(d.get("producto_competidor_id"));
		Object rallasPilates = jdbc.queryForObject(
				"SELECT rallas_activas FROM disciplina WHERE organizacion_id = 1 AND codigo = 'PILATES'", Boolean.class);
		assertEquals(rallasPilates, d.get("rallas_activas"));
	}

	@Test
	@Order(3)
	void cuatroTarifas_conSusImportes_enlazadas_yConOrdenSeguidoTrasElMaximo() {
		long disciplina = ((Number) disciplina().get("id")).longValue();
		List<Map<String, Object>> filas = tarifasNuevas();
		assertEquals(new ArrayList<>(TARIFAS.keySet()), filas.stream().map(f -> f.get("codigo")).toList());
		int orden = ordenTarifaAntes;
		for (Map<String, Object> fila : filas) {
			Object[] esperado = TARIFAS.get((String) fila.get("codigo"));
			assertEquals(esperado[0], fila.get("nombre"), (String) fila.get("codigo"));
			assertEquals(3L, bytesDeMas("tarifa", ((Number) fila.get("id")).longValue()),
					"«í», «·» e «í» en UTF-8 sin doble codificar: " + fila.get("codigo"));
			assertEquals(new BigDecimal((String) esperado[1]), fila.get("importe"), (String) fila.get("codigo"));
			assertNull(fila.get("importe_adulto"));
			assertNull(fila.get("importe_menor"));
			assertEquals(true, fila.get("activa"));
			assertEquals(1L, ((Number) fila.get("organizacion_id")).longValue());
			assertEquals(disciplina, ((Number) fila.get("disciplina_id")).longValue());
			assertEquals(++orden, ((Number) fila.get("orden")).intValue(), (String) fila.get("codigo"));
		}
	}

	/** Las tarifas, disciplinas y plantillas que ya había (de la organización 1 y de la otra) quedan idénticas. */
	@Test
	@Order(4)
	void filasExistentes_esquema_yOtraEscuela_sinCambios() {
		assertEquals(tarifasAntes, jdbc.queryForList("SELECT * FROM tarifa WHERE codigo NOT LIKE 'ACONDICIONAMIENTO%' "
				+ "OR organizacion_id <> 1 ORDER BY id"));
		assertEquals(disciplinasAntes, jdbc.queryForList(
				"SELECT * FROM disciplina WHERE NOT (organizacion_id = 1 AND codigo = ?) ORDER BY id", CODIGO));
		assertEquals(plantillasAntes, jdbc.queryForList("""
				SELECT p.* FROM plantilla_preinscripcion p JOIN disciplina d ON d.id = p.disciplina_id
				WHERE NOT (p.organizacion_id = 1 AND d.codigo = ?) ORDER BY p.id""", CODIGO));
		for (String tabla : TABLAS_SIN_CAMBIOS) {
			assertEquals(filasAntes.get(tabla), jdbc.queryForList("SELECT * FROM " + tabla + " ORDER BY id"), tabla);
		}
		assertEquals(columnasAntes, jdbc.queryForList(COLUMNAS_DEL_ESQUEMA), "el esquema no cambia");
		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM disciplina WHERE organizacion_id = ? AND codigo = ?",
				Integer.class, otra, CODIGO));
		assertEquals(0, jdbc.queryForObject(
				"SELECT COUNT(*) FROM tarifa WHERE organizacion_id <> 1 AND codigo LIKE 'ACONDICIONAMIENTO%'", Integer.class));
	}

	/** Copia de la plantilla activa de PILATES de la organización 1, versión 1 y activa, con el título de la nueva. */
	@Test
	@Order(5)
	void plantilla_copiaDeLaActivaDePilates_conSuTitulo() throws Exception {
		Map<String, Object> pilates = jdbc.queryForMap("""
				SELECT p.* FROM plantilla_preinscripcion p JOIN disciplina d ON d.id = p.disciplina_id
				WHERE p.organizacion_id = 1 AND d.codigo = 'PILATES' AND p.activa = 1 ORDER BY p.version DESC LIMIT 1""");
		List<Map<String, Object>> nuevas = jdbc.queryForList("""
				SELECT p.* FROM plantilla_preinscripcion p JOIN disciplina d ON d.id = p.disciplina_id
				WHERE d.codigo = ?""", CODIGO);
		assertEquals(1, nuevas.size());
		Map<String, Object> nueva = nuevas.get(0);
		assertEquals(1L, ((Number) nueva.get("organizacion_id")).longValue());
		assertEquals(disciplina().get("id"), nueva.get("disciplina_id"));
		assertEquals(1, ((Number) nueva.get("version")).intValue());
		assertEquals(true, nueva.get("activa"));
		assertNotNull(nueva.get("creada_en"));
		assertEquals(pilates.get("instrucciones"), nueva.get("instrucciones"));

		ObjectNode esperado = (ObjectNode) json.readTree((String) pilates.get("contenido"));
		assertTrue(esperado.path("titulo").asText().contains("Pilates"), esperado.toString());
		esperado.put("titulo", TITULO);
		JsonNode copiado = json.readTree((String) nueva.get("contenido"));
		assertEquals(esperado, copiado);
	}

	@Test
	@Order(6)
	void postcheck_justoTrasDesplegar() throws Exception {
		List<List<Map<String, Object>>> r = SedesVinculosMigracionIntegrationTest.ejecutarScriptDocs(dataSource,
				"postcheck-v32_13-acondicionamiento.sql");
		assertEquals(4, r.size(), "cuatro consultas");

		Map<String, Object> resumen = r.get(0).get(0);
		assertEquals(1L, numero(resumen, "flyway_32_13"));
		assertEquals(1L, numero(resumen, "ultima_es_32_13"));
		assertEquals(1L, numero(resumen, "disciplina_ok"));
		assertEquals(4L, numero(resumen, "tarifas_ok"));
		assertEquals(4L, numero(resumen, "nombres_tarifas_ok"));
		assertEquals(1L, numero(resumen, "nombre_disciplina_ok"));
		assertEquals(1L, numero(resumen, "plantilla_activa"));
		assertEquals(1L, numero(resumen, "plantilla_pilates_activa"));
		assertEquals((long) (tarifasAntes.stream().filter(f -> ((Number) f.get("organizacion_id")).longValue() == 1L)
				.count()), numero(resumen, "otras_tarifas_org1"));
		assertEquals(0L, numero(resumen, "fuera_de_org1"));

		List<String> disciplinas = r.get(1).stream().map(f -> (String) f.get("codigo")).toList();
		assertEquals(CODIGO, disciplinas.get(disciplinas.size() - 1), "la nueva, la última por orden");

		List<Map<String, Object>> tarifas = r.get(2);
		List<String> codigos = tarifas.stream().map(f -> (String) f.get("codigo")).toList();
		assertEquals(new ArrayList<>(TARIFAS.keySet()), codigos.subList(codigos.size() - 4, codigos.size()));
		for (Map<String, Object> fila : tarifas.subList(tarifas.size() - 4, tarifas.size())) {
			assertEquals(new BigDecimal((String) TARIFAS.get((String) fila.get("codigo"))[1]), fila.get("importe"));
			assertEquals(CODIGO, fila.get("disciplina"));
		}

		assertEquals(List.of("ACONDICIONAMIENTO", "PILATES"),
				r.get(3).stream().map(f -> (String) f.get("disciplina")).toList());
		assertEquals(TITULO, r.get(3).get(0).get("titulo"));
	}

	@Test
	@Order(7)
	void repetirla_noInsertaNada() throws Exception {
		List<Map<String, Object>> tarifas = jdbc.queryForList("SELECT * FROM tarifa ORDER BY id");
		List<Map<String, Object>> disciplinas = jdbc.queryForList("SELECT * FROM disciplina ORDER BY id");
		List<Map<String, Object>> plantillas = jdbc.queryForList("SELECT * FROM plantilla_preinscripcion ORDER BY id");
		ejecutarV32_13();
		ejecutarV32_13();
		assertEquals(tarifas, jdbc.queryForList("SELECT * FROM tarifa ORDER BY id"));
		assertEquals(disciplinas, jdbc.queryForList("SELECT * FROM disciplina ORDER BY id"));
		assertEquals(plantillas, jdbc.queryForList("SELECT * FROM plantilla_preinscripcion ORDER BY id"));
	}

	/**
	 * Si falta solo una tarifa (borrada a mano), repetirla añade solo esa, detrás del máximo de ese momento; las demás y
	 * la plantilla no se duplican.
	 */
	@Test
	@Order(8)
	void faltaUnaTarifa_repetirlaAnadeSoloEsa_trasElMaximo() throws Exception {
		jdbc.update("DELETE FROM tarifa WHERE organizacion_id = 1 AND codigo = 'ACONDICIONAMIENTO_1_DIA'");
		int maximo = jdbc.queryForObject("SELECT MAX(orden) FROM tarifa WHERE organizacion_id = 1", Integer.class);
		List<Map<String, Object>> otras = jdbc.queryForList("SELECT * FROM tarifa ORDER BY id");
		long plantillas = jdbc.queryForObject("SELECT COUNT(*) FROM plantilla_preinscripcion", Long.class);
		ejecutarV32_13();
		List<Map<String, Object>> repuesta = jdbc.queryForList(
				"SELECT * FROM tarifa WHERE organizacion_id = 1 AND codigo = 'ACONDICIONAMIENTO_1_DIA'");
		assertEquals(1, repuesta.size());
		assertEquals(maximo + 1, ((Number) repuesta.get(0).get("orden")).intValue());
		assertEquals(new BigDecimal("25.00"), repuesta.get(0).get("importe"));
		assertEquals(otras, jdbc.queryForList(
				"SELECT * FROM tarifa WHERE NOT (organizacion_id = 1 AND codigo = 'ACONDICIONAMIENTO_1_DIA') ORDER BY id"));
		assertEquals(plantillas, jdbc.queryForObject("SELECT COUNT(*) FROM plantilla_preinscripcion", Long.class));
	}

	// ------------------------------------------------------------------ utilidades

	private Map<String, Object> disciplina() {
		return jdbc.queryForMap("SELECT * FROM disciplina WHERE organizacion_id = 1 AND codigo = ?", CODIGO);
	}

	private List<Map<String, Object>> tarifasNuevas() {
		return jdbc.queryForList("""
				SELECT * FROM tarifa WHERE organizacion_id = 1 AND codigo LIKE 'ACONDICIONAMIENTO%' ORDER BY orden, id""");
	}

	/**
	 * Bytes de más del nombre sobre sus caracteres: uno por cada «í» o «·» (2 bytes en UTF-8). Doblemente codificado
	 * (mojibake) cada uno daría 2.
	 */
	private long bytesDeMas(String tabla, long id) {
		return jdbc.queryForObject("SELECT LENGTH(nombre) - CHAR_LENGTH(nombre) FROM " + tabla + " WHERE id = ?",
				Long.class, id);
	}

	private static long numero(Map<String, Object> fila, String columna) {
		return ((Number) fila.get(columna)).longValue();
	}

	private void ejecutarV32_13() throws Exception {
		try (Connection conexion = dataSource.getConnection()) {
			ScriptUtils.executeSqlScript(conexion,
					new EncodedResource(new ClassPathResource(V32_13), StandardCharsets.UTF_8));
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
