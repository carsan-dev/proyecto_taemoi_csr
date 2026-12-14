package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.EncodedResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ScriptUtils;

/**
 * V32_22 (celebraciones del área de familias): solo crea {@code ascenso_grado} y {@code celebracion_vista}, vacías, aunque
 * haya subidas que cargar. La carga es aparte: {@link CargaAscensosIntegrationTest}. Datos inventados.
 */
@Tag("migracion")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class CelebracionesV32_22MigracionIntegrationTest extends DatosDeAscensos {

	private static final String V32_22 = "db/migration/V32_22__celebraciones_area_familias.sql";

	private Ficha ficha;
	private List<Map<String, Object>> columnasAntes;

	@BeforeAll
	void migrar() {
		dataSource = recrear("taemoi_v32_22_it");
		jdbc = new JdbcTemplate(dataSource);
		flyway(dataSource, "32.21").migrate();
		a = escuela("it-v32-22-a");
		ficha = ficha(a, "CARGO", MENOR, "NARANJA", "2026-12-06");
		cargoDePase(ficha, "NARANJA", "2026-12-06 11:00:00", true);
		// Un registro que MySQL no sabe leer: con la carga dentro, la API no habría arrancado.
		peticion(a, rutaFicha(ficha, "grado"), "{\"nuevoGrado\":" + "[".repeat(150) + "]".repeat(150) + "}",
				"2026-12-06 09:00:00", 200);
		columnasAntes = esquemaAnterior();
		// Hasta V32_22: las migraciones posteriores tendrán su propio test.
		flyway(dataSource, "32.22").migrate();
		assertEquals(0, cuenta("SELECT (SELECT COUNT(*) FROM ascenso_grado) + (SELECT COUNT(*) FROM celebracion_vista)"),
				"la migración no carga nada");
	}

	@BeforeEach
	void vaciar() {
		jdbc.update("DELETE FROM ascenso_grado");
		jdbc.update("DELETE FROM celebracion_vista");
	}

	@Test
	void laMigracionSoloCreaTablas() throws Exception {
		String sql = new ClassPathResource(V32_22).getContentAsString(StandardCharsets.UTF_8).replaceAll("(?m)^\\s*--.*$", "");
		assertEquals(List.of("CREATE TABLE", "CREATE TABLE"), java.util.Arrays.stream(sql.split(";")).map(String::strip)
				.filter(s -> !s.isEmpty()).map(s -> s.substring(0, 12)).toList());
		assertFalse(sql.contains("SELECT"), sql);
	}

	@Test
	void soloAmplia_yRepetirlaNoCambiaNada() throws Exception {
		assertEquals(columnasAntes, esquemaAnterior(), "nada de lo que había cambia");
		subida("AMARILLO", "NARANJA");
		List<Map<String, Object>> antes = jdbc.queryForList("SELECT * FROM ascenso_grado ORDER BY id");
		try (Connection conexion = dataSource.getConnection()) {
			ScriptUtils.executeSqlScript(conexion,
					new EncodedResource(new ClassPathResource(V32_22), StandardCharsets.UTF_8));
		}
		assertEquals(antes, jdbc.queryForList("SELECT * FROM ascenso_grado ORDER BY id"));
	}

	/** Recién desplegada, y con lo que la aplicación haya escrito hasta que se pasa. */
	@Test
	void elPostcheckCuadra() throws Exception {
		for (int escritas : new int[] { 0, 1 }) {
			if (escritas == 1) {
				subida("AMARILLO", "NARANJA");
			}
			List<List<Map<String, Object>>> resultados = SedesVinculosMigracionIntegrationTest
					.ejecutarScriptDocs(dataSource, "postcheck-v32-22.sql");
			assertEquals(1, resultados.size());
			Map<String, Object> fila = resultados.get(0).get(0);
			Map.of("flyway_32_22", 1, "tablas", 2, "claves_ajenas", 8, "claves_en_cascada", 6, "clave_unica_vistas", 4,
					"cargadas", 0, "vistas_sin_subida", 0, "subidas_de_la_aplicacion", escritas, "vistas", 0)
					.forEach((columna, valor) -> assertEquals(valor.longValue(), numero(fila, columna), columna));
		}
	}

	@Test
	void loVistoEsUnicoPorCuentaYAlumno_yCaeConSuSubida() {
		long usuario = usuario("vistas-v32-22@example.test");
		Ficha otra = ficha(a, "PASE", MENOR, "AMARILLO", "2026-12-06");
		jdbc.update("""
				INSERT INTO ascenso_grado (organizacion_id, alumno_deporte_id, grado_nuevo_id, momento) VALUES (?, ?, ?, NOW())""",
				a.org(), otra.inscripcion(), a.grados().get("AMARILLO"));
		long subida = jdbc.queryForObject("SELECT id FROM ascenso_grado", Long.class);
		vista(usuario, otra.alumno(), "CINTURON", subida);
		vista(usuario, otra.alumno(), "CUMPLEANOS", 2026);
		assertThrows(DuplicateKeyException.class, () -> vista(usuario, otra.alumno(), "CUMPLEANOS", 2026));
		assertThrows(DataIntegrityViolationException.class, () -> vista(usuario, otra.alumno(), "CINTURON", 999_999));

		jdbc.update("DELETE FROM alumno_deporte WHERE id = ?", otra.inscripcion());
		assertEquals(0, cuenta("SELECT COUNT(*) FROM ascenso_grado"));
		assertEquals(List.of("CUMPLEANOS"), jdbc.queryForList("SELECT tipo FROM celebracion_vista", String.class));
		jdbc.update("DELETE FROM usuario WHERE id = ?", usuario);
		assertEquals(0, cuenta("SELECT COUNT(*) FROM celebracion_vista"));
	}

	/** Un grado del catálogo que ya nadie tiene se sigue pudiendo borrar. */
	@Test
	void borrarUnGradoNoLoImpidenLasSubidas() {
		subida("BLANCO_AMARILLO", "ROJO");
		jdbc.update("DELETE FROM grado WHERE id = ?", a.grados().get("BLANCO_AMARILLO"));
		assertEquals(1, cuenta("SELECT COUNT(*) FROM ascenso_grado WHERE grado_anterior_id IS NULL"));
		jdbc.update("DELETE FROM grado WHERE id = ?", a.grados().get("ROJO"));
		assertEquals(0, cuenta("SELECT COUNT(*) FROM ascenso_grado"));
	}

	private void subida(String anterior, String nuevo) {
		jdbc.update("""
				INSERT INTO ascenso_grado (organizacion_id, alumno_deporte_id, grado_anterior_id, grado_nuevo_id, momento)
				VALUES (?, ?, ?, ?, NOW())""", a.org(), ficha.inscripcion(), a.grados().get(anterior), a.grados().get(nuevo));
	}

	private List<Map<String, Object>> esquemaAnterior() {
		return jdbc.queryForList("""
				SELECT TABLE_NAME, COLUMN_NAME, ORDINAL_POSITION, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, EXTRA
				FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
				  AND TABLE_NAME NOT IN ('flyway_schema_history', 'ascenso_grado', 'celebracion_vista')
				ORDER BY TABLE_NAME, ORDINAL_POSITION""");
	}
}
