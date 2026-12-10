package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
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
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.EncodedResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ScriptUtils;

/**
 * V32_17 (catálogo común de deportes, PR-B; docs/multi-escuela/fase4-catalogo-deportes-plan.md §4.2): repite el relleno
 * de vínculos de V32_16 para una escuela que el alta antigua creó entre los dos despliegues (sin {@code deporte_id} ni
 * {@code deporte_grado_id}). Sin efecto si ya está al día; no cambia ningún id ni ninguna columna existente; para con
 * el error con nombre de V32_16 ante un código fuera del molde, antes de cambiar nada. Datos inventados.
 */
@Tag("migracion")
class CatalogoDeportesV32_17MigracionIntegrationTest extends MySqlIntegrationTest {

	private static final String ESQUEMA = "taemoi_v32_17_it";
	private static final String ESQUEMA_FALLO = "taemoi_v32_17_fallo_it";
	private static final String V32_17 = "db/migration/V32_17__catalogo_deportes_resincronizar.sql";

	@Test
	void escuelaDelAltaAntigua_quedaEnlazada_sinCambiarNadaMas_yRepetirNoCambiaNada() throws Exception {
		DataSource fuente = recrear(ESQUEMA);
		JdbcTemplate f = new JdbcTemplate(fuente);
		flyway(fuente, "32.16").migrate();

		// Escuela creada por el alta antigua tras V32_16: catálogo copiado de la org. 1, sin vínculos.
		long org = nuevaOrganizacion(f, "alta-antigua-v32-17");
		copiarCatalogoDeLaOrganizacion1(f, org);
		assertEquals(0, f.queryForObject(
				"SELECT COUNT(*) FROM disciplina WHERE organizacion_id = ? AND deporte_id IS NOT NULL", Integer.class, org));
		List<String> org1Antes = filas(f, "SELECT * FROM disciplina WHERE organizacion_id = 1");
		org1Antes.addAll(filas(f, "SELECT * FROM grado WHERE organizacion_id = 1"));
		List<String> sinVinculosAntes = filas(f, "SELECT id, organizacion_id, codigo, nombre, sistema_grados_id, "
				+ "permite_competicion, requiere_licencia, edad_adulto, orden, activa, rallas_activas FROM disciplina");
		sinVinculosAntes.addAll(filas(f, "SELECT id, organizacion_id, sistema_grados_id, codigo, nombre, orden, color_1, "
				+ "color_2, aplica_a, requiere_examen, meses_minimos_menor, meses_minimos_adulto, bloque_temario FROM grado"));

		flyway(fuente, "32.17").migrate();

		assertEquals("32.17", ultimaVersion(f));
		// Todas sus disciplinas enlazadas al deporte de su código; todos sus grados, al grado del molde de su código.
		assertEquals(0, f.queryForObject("""
				SELECT COUNT(*) FROM disciplina d LEFT JOIN deporte p ON p.id = d.deporte_id
				WHERE d.organizacion_id = ? AND (p.id IS NULL OR CAST(p.codigo AS BINARY) <> CAST(d.codigo AS BINARY))""",
				Integer.class, org));
		long gradosOrg = f.queryForObject("SELECT COUNT(*) FROM grado WHERE organizacion_id = ?", Long.class, org);
		assertTrue(gradosOrg > 0);
		assertEquals(gradosOrg, f.queryForObject("""
				SELECT COUNT(*) FROM grado g
				JOIN disciplina d ON d.sistema_grados_id = g.sistema_grados_id
				JOIN deporte_grado dg ON dg.id = g.deporte_grado_id AND dg.deporte_id = d.deporte_id
				WHERE g.organizacion_id = ? AND CAST(dg.codigo AS BINARY) = CAST(g.codigo AS BINARY)""", Long.class, org));
		assertEquals(0, f.queryForObject("""
				SELECT COUNT(*) FROM disciplina WHERE organizacion_id = ? AND sistema_grados_id IS NOT NULL
				  AND grados_sincronizados_en IS NULL""", Integer.class, org));
		assertNull(f.queryForObject("""
				SELECT grados_sincronizados_en FROM disciplina WHERE organizacion_id = ? AND codigo = 'PILATES'""",
				java.sql.Timestamp.class, org), "sin grados, sin fecha de sincronización");

		// Nada más cambia: la org. 1 entera y las columnas que existían, ids incluidos.
		List<String> org1Despues = filas(f, "SELECT * FROM disciplina WHERE organizacion_id = 1");
		org1Despues.addAll(filas(f, "SELECT * FROM grado WHERE organizacion_id = 1"));
		assertEquals(org1Antes, org1Despues);
		List<String> sinVinculosDespues = filas(f, "SELECT id, organizacion_id, codigo, nombre, sistema_grados_id, "
				+ "permite_competicion, requiere_licencia, edad_adulto, orden, activa, rallas_activas FROM disciplina");
		sinVinculosDespues.addAll(filas(f, "SELECT id, organizacion_id, sistema_grados_id, codigo, nombre, orden, "
				+ "color_1, color_2, aplica_a, requiere_examen, meses_minimos_menor, meses_minimos_adulto, bloque_temario "
				+ "FROM grado"));
		assertEquals(sinVinculosAntes, sinVinculosDespues);

		// Repetible: otra pasada no cambia nada (ni la fecha de sincronización).
		List<String> todoAntes = filas(f, "SELECT * FROM disciplina");
		todoAntes.addAll(filas(f, "SELECT * FROM grado"));
		ejecutar(fuente);
		List<String> todoDespues = filas(f, "SELECT * FROM disciplina");
		todoDespues.addAll(filas(f, "SELECT * FROM grado"));
		assertEquals(todoAntes, todoDespues);
	}

	@Test
	void codigoFueraDelMolde_paraConErrorConNombre_sinCambiarNada() {
		DataSource fuente = recrear(ESQUEMA_FALLO);
		JdbcTemplate f = new JdbcTemplate(fuente);
		flyway(fuente, "32.16").migrate();
		long org = nuevaOrganizacion(f, "fuera-v32-17");
		f.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden)
				VALUES (?, 'PILATES', 'Pilates', NULL, 14, 1), (?, 'AJEDREZ', 'Ajedrez', NULL, 14, 2)""", org, org);
		List<String> antes = filas(f, "SELECT * FROM disciplina");

		FlywayException error = assertThrows(FlywayException.class, () -> flyway(fuente, "32.17").migrate());
		assertTrue(mensajeCompleto(error).contains("catalogo_deportes_disciplina_con_codigo_fuera_del_molde"),
				mensajeCompleto(error));
		assertEquals("32.16", ultimaVersion(f));
		assertEquals(antes, filas(f, "SELECT * FROM disciplina"));

		// Se corrige la fila y se repite tras repair: aplica.
		f.update("DELETE FROM disciplina WHERE organizacion_id = ? AND codigo = 'AJEDREZ'", org);
		Flyway reintento = flyway(fuente, "32.17");
		reintento.repair();
		reintento.migrate();
		assertEquals("32.17", ultimaVersion(f));
		assertNotNull(f.queryForObject("SELECT deporte_id FROM disciplina WHERE organizacion_id = ?", Long.class, org));
	}

	// ------------------------------------------------------------------ utilidades

	private static long nuevaOrganizacion(JdbcTemplate f, String slug) {
		f.update("INSERT INTO organizacion (slug, nombre) VALUES (?, ?)", slug, "Escuela " + slug);
		return f.queryForObject("SELECT id FROM organizacion WHERE slug = ?", Long.class, slug);
	}

	/** Lo que copiaba el alta antigua (CopiaCatalogo): sistemas, disciplinas y grados con sus valores, con id nuevos. */
	private static void copiarCatalogoDeLaOrganizacion1(JdbcTemplate f, long destino) {
		f.update("""
				INSERT INTO sistema_grados (organizacion_id, nombre, plantilla_origen)
				SELECT ?, nombre, plantilla_origen FROM sistema_grados s
				WHERE s.organizacion_id = 1 AND EXISTS (SELECT 1 FROM disciplina d WHERE d.sistema_grados_id = s.id)
				ORDER BY s.id""", destino);
		f.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, permite_competicion,
				  requiere_licencia, edad_adulto, orden, activa)
				SELECT ?, d.codigo, d.nombre, s2.id, d.permite_competicion, d.requiere_licencia, d.edad_adulto, d.orden,
				  d.activa
				FROM disciplina d
				LEFT JOIN sistema_grados s1 ON s1.id = d.sistema_grados_id
				LEFT JOIN sistema_grados s2 ON s2.organizacion_id = ? AND s2.nombre = s1.nombre
				WHERE d.organizacion_id = 1 ORDER BY d.id""", destino, destino);
		f.update("""
				INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden, color_1, color_2, aplica_a,
				  requiere_examen, meses_minimos_menor, meses_minimos_adulto, bloque_temario)
				SELECT ?, s2.id, g.codigo, g.nombre, g.orden, g.color_1, g.color_2, g.aplica_a, g.requiere_examen,
				  g.meses_minimos_menor, g.meses_minimos_adulto, g.bloque_temario
				FROM grado g
				JOIN sistema_grados s1 ON s1.id = g.sistema_grados_id AND s1.organizacion_id = 1
				JOIN sistema_grados s2 ON s2.organizacion_id = ? AND s2.nombre = s1.nombre
				ORDER BY g.id""", destino, destino);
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
					new EncodedResource(new ClassPathResource(V32_17), StandardCharsets.UTF_8));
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
