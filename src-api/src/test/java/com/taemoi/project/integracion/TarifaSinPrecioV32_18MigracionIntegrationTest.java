package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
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
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.EncodedResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ScriptUtils;

/**
 * V32_18 (catálogo común de deportes, PR-B, d593): {@code tarifa.importe} pasa a admitir NULL («sin precio») para las
 * tarifas por defecto que crea el alta de una escuela. Solo cambia la restricción: ninguna fila cambia (la organización 1
 * byte a byte), el tipo sigue siendo {@code DECIMAL(8,2)} y repetir el script no hace nada. Datos inventados.
 */
@Tag("migracion")
class TarifaSinPrecioV32_18MigracionIntegrationTest extends MySqlIntegrationTest {

	private static final String ESQUEMA = "taemoi_v32_18_it";
	private static final String V32_18 = "db/migration/V32_18__tarifa_importe_sin_precio.sql";

	@Test
	void importePasaAAdmitirNull_sinCambiarNingunaFila_yRepetirNoCambiaNada() throws Exception {
		DataSource fuente = recrear(ESQUEMA);
		JdbcTemplate f = new JdbcTemplate(fuente);
		flyway(fuente, "32.17").migrate();

		long org = nuevaOrganizacion(f, "otra-v32-18");
		f.update("""
				INSERT INTO tarifa (organizacion_id, codigo, nombre, importe, importe_adulto, importe_menor, activa, orden)
				VALUES (?, 'ADULTO', 'Adulto', 31.50, NULL, NULL, FALSE, 1),
				       (?, 'PADRES_HIJOS', 'Padres e hijos', 0.00, 27.00, 25.00, TRUE, 2)""", org, org);
		assertEquals("NO", nulable(f));
		// Antes: una tarifa sin importe no se puede guardar.
		assertThrows(DataIntegrityViolationException.class, () -> f.update("""
				INSERT INTO tarifa (organizacion_id, codigo, nombre, importe, activa, orden)
				VALUES (?, 'SIN_PRECIO', 'Sin precio', NULL, FALSE, 3)""", org));
		List<String> org1Antes = filas(f, "SELECT * FROM tarifa WHERE organizacion_id = 1");
		List<String> todasAntes = filas(f, "SELECT * FROM tarifa");
		assertTrue(org1Antes.size() >= 14, "la organización 1 trae sus tarifas sembradas: " + org1Antes.size());
		Map<String, Object> columnaAntes = columna(f);

		flyway(fuente, "32.18").migrate();

		assertEquals("32.18", ultimaVersion(f));
		assertEquals("YES", nulable(f));
		Map<String, Object> columnaDespues = columna(f);
		assertEquals("decimal(8,2)", columnaDespues.get("COLUMN_TYPE"));
		assertNull(columnaDespues.get("COLUMN_DEFAULT"), "sin valor por defecto nuevo");
		assertEquals(columnaAntes.get("COLUMN_TYPE"), columnaDespues.get("COLUMN_TYPE"));
		assertEquals(columnaAntes.get("NUMERIC_PRECISION"), columnaDespues.get("NUMERIC_PRECISION"));
		assertEquals(columnaAntes.get("NUMERIC_SCALE"), columnaDespues.get("NUMERIC_SCALE"));
		// Ninguna fila cambia: la organización 1 byte a byte y todas las demás.
		assertEquals(org1Antes, filas(f, "SELECT * FROM tarifa WHERE organizacion_id = 1"));
		assertEquals(todasAntes, filas(f, "SELECT * FROM tarifa"));
		assertEquals(0, f.queryForObject("SELECT COUNT(*) FROM tarifa WHERE importe IS NULL", Integer.class));

		// Ahora una tarifa sin precio se guarda (importe NULL), sin tocar las demás.
		f.update("""
				INSERT INTO tarifa (organizacion_id, codigo, nombre, importe, activa, orden)
				VALUES (?, 'SIN_PRECIO', 'Sin precio', NULL, FALSE, 3)""", org);
		assertNull(f.queryForObject("SELECT importe FROM tarifa WHERE organizacion_id = ? AND codigo = 'SIN_PRECIO'",
				java.math.BigDecimal.class, org));

		// Repetible: otra pasada no cambia nada.
		List<String> todoAntes = filas(f, "SELECT * FROM tarifa");
		ejecutar(fuente);
		assertEquals("YES", nulable(f));
		assertEquals(todoAntes, filas(f, "SELECT * FROM tarifa"));
		assertEquals(org1Antes, filas(f, "SELECT * FROM tarifa WHERE organizacion_id = 1"));
	}

	// ------------------------------------------------------------------ utilidades

	private static String nulable(JdbcTemplate j) {
		return j.queryForObject("""
				SELECT IS_NULLABLE FROM information_schema.COLUMNS
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tarifa' AND COLUMN_NAME = 'importe'""", String.class);
	}

	private static Map<String, Object> columna(JdbcTemplate j) {
		return j.queryForMap("""
				SELECT COLUMN_TYPE, COLUMN_DEFAULT, NUMERIC_PRECISION, NUMERIC_SCALE FROM information_schema.COLUMNS
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tarifa' AND COLUMN_NAME = 'importe'""");
	}

	private static long nuevaOrganizacion(JdbcTemplate f, String slug) {
		f.update("INSERT INTO organizacion (slug, nombre) VALUES (?, ?)", slug, "Escuela " + slug);
		return f.queryForObject("SELECT id FROM organizacion WHERE slug = ?", Long.class, slug);
	}

	/** Filas de la consulta como texto ordenado. */
	private static List<String> filas(JdbcTemplate j, String sql) {
		List<String> filas = new ArrayList<>();
		for (Map<String, Object> fila : j.queryForList(sql)) {
			filas.add(fila.entrySet().stream()
					.map(e -> e.getKey() + "=" + (e.getValue() instanceof byte[] b ? HexFormat.of().formatHex(b)
							: String.valueOf(e.getValue())))
					.collect(Collectors.joining("|")));
		}
		filas.sort(null);
		return filas;
	}

	private static String ultimaVersion(JdbcTemplate j) {
		return j.queryForObject(
				"SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1",
				String.class);
	}

	private static void ejecutar(DataSource fuente) throws Exception {
		try (Connection conexion = fuente.getConnection()) {
			ScriptUtils.executeSqlScript(conexion,
					new EncodedResource(new ClassPathResource(V32_18), StandardCharsets.UTF_8));
		}
	}

	private static Flyway flyway(DataSource fuente, String objetivo) {
		return Flyway.configure().dataSource(fuente).locations("classpath:db/migration")
				.placeholders(Map.of(ContraccionCatalogoMigracionIntegrationTest.PERMITIR_CON_V27, "true"))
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
