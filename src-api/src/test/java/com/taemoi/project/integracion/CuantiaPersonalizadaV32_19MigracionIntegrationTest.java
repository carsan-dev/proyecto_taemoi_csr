package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.util.ArrayList;
import java.util.Arrays;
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
import org.springframework.test.util.ReflectionTestUtils;

import com.taemoi.project.entities.RolFamiliar;
import com.taemoi.project.entities.Tarifa;
import com.taemoi.project.services.TarifasService;
import com.taemoi.project.services.impl.TarifasServiceImpl;

/**
 * V32_19 (d597, «cuantía personalizada»): {@code alumno_deporte.cuantia_personalizada} BOOLEAN NOT NULL DEFAULT FALSE
 * al final de la tabla, rellenada con la regla que hasta ahora aplicaba el resolutor de la mensualidad (D6-27): TRUE si
 * la inscripción tiene tarifa y cuantía y la cuantía, redondeada a 2 decimales, no es el importe de su tarifa con su rol
 * ({@link TarifasService#calcularImporte}), o la tarifa no tiene importe para ese rol; FALSE en el resto.
 *
 * <p>La prueba clave: sobre una base en 32.18, todas las combinaciones de tarifa (fija, por rol, solo de progenitor, sin
 * precio, sin importe general, ninguna), rol (NULL y los cinco) y cuantía (NULL, las de cada importe y decimales que
 * redondean hacia uno u otro lado) se comparan, fila a fila, con {@link TarifasService#esCuantiaPersonalizada}, la
 * comparación de Java. Nada más cambia, el INSERT del código anterior la deja en FALSE, repetirla no cambia nada, y el
 * precheck y el postcheck de {@code docs/multi-escuela} cuadran con el relleno. Datos inventados.
 */
@Tag("migracion")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class CuantiaPersonalizadaV32_19MigracionIntegrationTest extends MySqlIntegrationTest {

	private static final String ESQUEMA = "taemoi_v32_19_it";
	private static final String V32_19 = "db/migration/V32_19__cuantia_personalizada.sql";
	private static final String COLUMNA = "cuantia_personalizada";
	private static final String COLUMNAS_DEL_ESQUEMA = """
			SELECT TABLE_NAME, COLUMN_NAME, ORDINAL_POSITION, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, EXTRA,
			       CHARACTER_SET_NAME, COLLATION_NAME
			FROM information_schema.COLUMNS
			WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> 'flyway_schema_history'
			  AND NOT (TABLE_NAME = 'alumno_deporte' AND COLUMN_NAME = 'cuantia_personalizada')
			ORDER BY TABLE_NAME, ORDINAL_POSITION""";
	private static final String INDICES_DEL_ESQUEMA = """
			SELECT TABLE_NAME, INDEX_NAME, COLUMN_NAME, NON_UNIQUE, SEQ_IN_INDEX FROM information_schema.STATISTICS
			WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> 'flyway_schema_history'
			ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX""";
	private static final List<String> TABLAS_SIN_CAMBIOS = List.of("alumno", "tarifa", "tarifa_sede", "disciplina",
			"organizacion", "producto_alumno");

	/** Tarifa de prueba: código e importes general, de progenitor y de hijo (NULL = sin importe). */
	private record TarifaPrueba(String codigo, String importe, String adulto, String menor) {
	}

	private static final List<TarifaPrueba> TARIFAS = List.of(
			new TarifaPrueba("IT_FIJA", "30.00", null, null),
			// Como PADRES_HIJOS de Moiskimdo: 0,00 sin rol, 28,00 progenitor, 26,00 hijo.
			new TarifaPrueba("IT_ROL", "0.00", "28.00", "26.00"),
			new TarifaPrueba("IT_SOLO_ADULTO", "20.00", "25.00", null),
			// d593 / V32_18: sin precio.
			new TarifaPrueba("IT_SIN_PRECIO", null, null, null),
			new TarifaPrueba("IT_ROL_SIN_GENERAL", null, "28.00", "26.00"),
			new TarifaPrueba("IT_DECIMALES", "2.68", "2.67", "0.30"),
			new TarifaPrueba("IT_CENTIMOS", "0.13", null, null));

	private static final List<RolFamiliar> ROLES = Arrays.asList(null, RolFamiliar.NINGUNO, RolFamiliar.PADRE,
			RolFamiliar.MADRE, RolFamiliar.HIJO, RolFamiliar.HIJA);

	/**
	 * Cuantías: NULL, cada importe exacto, y decimales en el borde del redondeo (Java redondea el valor decimal escrito,
	 * HALF_UP: 30.005 da 30.01 y 2.675, 2.68; ROUND sobre el DOUBLE de MySQL da 30.00 en el primero).
	 */
	private static final List<Double> CUANTIAS = Arrays.asList(null, 0.0, 0.004, 0.005, 20.0, 25.0, 26.0, 28.0,
			30.0, 29.995, 30.005, 30.004999, 29.994999, 26.004, 27.995, 2.675, 2.665, 2.68, 0.1 + 0.2, 0.125, 45.0, 44.995);

	/** Una inscripción sembrada: id, organización, tarifa (null = sin tarifa), rol y cuantía. */
	private record Inscripcion(long id, long organizacion, String tarifa, RolFamiliar rol, Double cuantia) {
	}

	private final TarifasService tarifasService = new TarifasServiceImpl(null);

	DataSource dataSource;
	JdbcTemplate jdbc;
	long otra;
	long disciplinaOtra;
	long disciplinaTaemoi;
	final Map<String, Long> idTarifa = new LinkedHashMap<>();
	final Map<String, Tarifa> tarifaJava = new LinkedHashMap<>();
	final List<Inscripcion> inscripciones = new ArrayList<>();
	int expediente = 519000;
	List<Map<String, Object>> columnasAntes;
	List<Map<String, Object>> indicesAntes;
	List<Map<String, Object>> inscripcionesAntes;
	final Map<String, List<Map<String, Object>>> filasAntes = new LinkedHashMap<>();
	List<List<Map<String, Object>>> precheck;

	@BeforeAll
	void migrar() throws Exception {
		dataSource = recrear(ESQUEMA);
		jdbc = new JdbcTemplate(dataSource);
		flyway(dataSource, "32.18").migrate();

		disciplinaTaemoi = jdbc.queryForObject(
				"SELECT id FROM disciplina WHERE organizacion_id = 1 AND codigo = 'TAEKWONDO'", Long.class);
		jdbc.update("INSERT INTO organizacion (slug, nombre) VALUES ('otra-v32-19', 'Otra escuela V32_19')");
		otra = jdbc.queryForObject("SELECT id FROM organizacion WHERE slug = 'otra-v32-19'", Long.class);
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden)
				VALUES (?, 'TAEKWONDO', 'Taekwondo V32_19', NULL, 14, 1)""", otra);
		disciplinaOtra = jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ?", Long.class, otra);

		for (TarifaPrueba t : TARIFAS) {
			tarifa(1L, t);
		}
		tarifa(otra, new TarifaPrueba("IT_OTRA", "45.00", null, null));

		// Organización 1: todas las combinaciones (sin tarifa, también).
		List<String> codigos = new ArrayList<>();
		codigos.add(null);
		TARIFAS.forEach(t -> codigos.add(t.codigo()));
		for (String codigo : codigos) {
			for (RolFamiliar rol : ROLES) {
				for (Double cuantia : CUANTIAS) {
					inscripcion(1L, codigo, rol, cuantia);
				}
			}
		}
		// La otra escuela: su tarifa, con la cuantía de la tarifa, otra, ninguna y sin tarifa.
		inscripcion(otra, "IT_OTRA", null, 45.0);
		inscripcion(otra, "IT_OTRA", RolFamiliar.NINGUNO, 40.0);
		inscripcion(otra, "IT_OTRA", null, null);
		inscripcion(otra, null, null, 40.0);

		columnasAntes = jdbc.queryForList(COLUMNAS_DEL_ESQUEMA);
		indicesAntes = jdbc.queryForList(INDICES_DEL_ESQUEMA);
		inscripcionesAntes = todasLasInscripciones();
		assertEquals(inscripciones.size(), inscripcionesAntes.size());
		for (String tabla : TABLAS_SIN_CAMBIOS) {
			filasAntes.put(tabla, jdbc.queryForList("SELECT * FROM " + tabla + " ORDER BY id"));
		}
		precheck = SedesVinculosMigracionIntegrationTest.ejecutarScriptDocs(dataSource,
				"precheck-cuantia-personalizada.sql");
		flyway(dataSource, "32.19").migrate();
	}

	@Test
	@Order(1)
	void llegaAV32_19() {
		assertEquals("32.19", jdbc.queryForObject(
				"SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1",
				String.class));
	}

	@Test
	@Order(2)
	void añadeLaColumnaAlFinal_noNula_conSuDefecto() {
		Map<String, Object> c = jdbc.queryForMap("""
				SELECT COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, ORDINAL_POSITION,
				       (SELECT MAX(ORDINAL_POSITION) FROM information_schema.COLUMNS
				        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'alumno_deporte') AS ultima
				FROM information_schema.COLUMNS
				WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'alumno_deporte' AND COLUMN_NAME = ?""", COLUMNA);
		assertEquals("tinyint(1) NO 0", c.get("COLUMN_TYPE") + " " + c.get("IS_NULLABLE") + " " + c.get("COLUMN_DEFAULT"));
		assertEquals(((Number) c.get("ultima")).longValue(), ((Number) c.get("ORDINAL_POSITION")).longValue(),
				"al final de la tabla");
	}

	/** La prueba clave: el relleno de SQL es la comparación de Java, fila a fila, en todas las combinaciones. */
	@Test
	@Order(3)
	void relleno_esLaComparacionDeJava_enTodasLasCombinaciones() {
		Map<Long, Boolean> esperado = new LinkedHashMap<>();
		for (Inscripcion i : inscripciones) {
			Tarifa t = i.tarifa() == null ? null : tarifaJava.get(i.tarifa());
			esperado.put(i.id(), tarifasService.esCuantiaPersonalizada(t, i.rol(), i.cuantia()));
		}
		assertEquals(esperado, marcas());

		// La prueba no es trivial: hay TRUE y FALSE, y los casos del borde del redondeo salen como en Java.
		assertTrue(esperado.containsValue(Boolean.TRUE));
		assertTrue(esperado.containsValue(Boolean.FALSE));
		assertFalse(marca(1L, "IT_FIJA", null, 29.995), "29,995 redondea a 30,00 (HALF_UP sobre el decimal)");
		assertTrue(marca(1L, "IT_FIJA", null, 30.005), "30,005 redondea a 30,01");
		assertFalse(marca(1L, "IT_FIJA", null, 30.004999));
		assertTrue(marca(1L, "IT_DECIMALES", null, 2.665));
		assertFalse(marca(1L, "IT_DECIMALES", null, 2.675), "2,675 redondea a 2,68");
		assertFalse(marca(1L, "IT_DECIMALES", RolFamiliar.HIJA, 0.1 + 0.2));
		assertFalse(marca(1L, "IT_CENTIMOS", null, 0.125), "0,125 redondea a 0,13 (ROUND sobre el DOUBLE, 0,12)");
		// Rol: progenitor con importe de adulto; hijo sin importe de hijo cae al general; NULL y NINGUNO, el general.
		assertFalse(marca(1L, "IT_ROL", RolFamiliar.PADRE, 28.0));
		assertTrue(marca(1L, "IT_ROL", RolFamiliar.PADRE, 26.0));
		assertFalse(marca(1L, "IT_ROL", RolFamiliar.HIJA, 26.0));
		assertFalse(marca(1L, "IT_ROL", null, 0.0));
		assertFalse(marca(1L, "IT_ROL", RolFamiliar.NINGUNO, 0.004));
		assertTrue(marca(1L, "IT_ROL", RolFamiliar.NINGUNO, 28.0));
		assertFalse(marca(1L, "IT_SOLO_ADULTO", RolFamiliar.HIJO, 20.0));
		assertFalse(marca(1L, "IT_SOLO_ADULTO", RolFamiliar.MADRE, 25.0));
		// Sin tarifa o sin cuantía: FALSE. Tarifa sin importe para el rol: TRUE (la cuantía no es la de la tarifa).
		assertFalse(marca(1L, null, null, 30.0));
		assertFalse(marca(1L, "IT_FIJA", null, null));
		assertTrue(marca(1L, "IT_SIN_PRECIO", null, 30.0));
		assertTrue(marca(1L, "IT_ROL_SIN_GENERAL", RolFamiliar.NINGUNO, 28.0));
		assertFalse(marca(1L, "IT_ROL_SIN_GENERAL", RolFamiliar.MADRE, 28.0));
		assertFalse(marca(otra, "IT_OTRA", null, 45.0));
		assertTrue(marca(otra, "IT_OTRA", RolFamiliar.NINGUNO, 40.0));
	}

	/** Solo amplía: nada más cambia del esquema ni de los datos. */
	@Test
	@Order(4)
	void soloAmplia_nadaMasCambia() {
		assertEquals(columnasAntes, jdbc.queryForList(COLUMNAS_DEL_ESQUEMA), "ninguna columna existente cambia");
		assertEquals(indicesAntes, jdbc.queryForList(INDICES_DEL_ESQUEMA), "ningún índice cambia");
		assertEquals(inscripcionesAntes, sinLaColumna(todasLasInscripciones()));
		for (String tabla : TABLAS_SIN_CAMBIOS) {
			assertEquals(filasAntes.get(tabla), jdbc.queryForList("SELECT * FROM " + tabla + " ORDER BY id"), tabla);
		}
	}

	/** Precheck (antes) y postcheck (después): los mismos recuentos por escuela, y el relleno igual a la regla. */
	@Test
	@Order(5)
	void precheckYPostcheck_cuadranConElRelleno() throws Exception {
		Map<Long, long[]> esperado = new LinkedHashMap<>();
		for (Map<String, Object> fila : jdbc.queryForList("""
				SELECT organizacion_id, SUM(cuantia_personalizada = TRUE) AS si, SUM(cuantia_personalizada = FALSE) AS no
				FROM alumno_deporte GROUP BY organizacion_id ORDER BY organizacion_id""")) {
			esperado.put(numero(fila, "organizacion_id"), new long[] { numero(fila, "si"), numero(fila, "no") });
		}

		Map<String, Object> versionAntes = precheck.get(0).get(0);
		assertEquals("32.18", versionAntes.get("ultima_version"));
		assertEquals(0L, numero(versionAntes, "columna_cuantia_personalizada"));
		assertEquals(esperado.keySet(), porOrganizacion(precheck.get(1)).keySet());
		porOrganizacion(precheck.get(1)).forEach((org, fila) -> {
			assertEquals(esperado.get(org)[0], numero(fila, "personalizadas"), "precheck, escuela " + org);
			assertEquals(esperado.get(org)[1], numero(fila, "no_personalizadas"), "precheck, escuela " + org);
		});
		Map<String, Object> tarifaSedeAntes = precheck.get(2).get(0);
		assertEquals(0L, numero(tarifaSedeAntes, "filas_tarifa_sede"));

		List<List<Map<String, Object>>> postcheck = SedesVinculosMigracionIntegrationTest.ejecutarScriptDocs(dataSource,
				"postcheck-cuantia-personalizada.sql");
		Map<String, Object> version = postcheck.get(0).get(0);
		assertEquals(1L, numero(version, "flyway_32_19"));
		assertEquals(1L, numero(version, "ultima_es_32_19"));
		assertEquals(1L, numero(version, "columna_cuantia_personalizada"));
		assertEquals(0L, numero(version, "distintas_de_la_regla"));
		assertEquals((long) inscripciones.size(), numero(version, "inscripciones"));
		assertEquals(esperado.keySet(), porOrganizacion(postcheck.get(1)).keySet());
		porOrganizacion(postcheck.get(1)).forEach((org, fila) -> {
			assertEquals(esperado.get(org)[0], numero(fila, "personalizadas"), "postcheck, escuela " + org);
			assertEquals(esperado.get(org)[1], numero(fila, "no_personalizadas"), "postcheck, escuela " + org);
			assertEquals(0L, numero(fila, "distintas_de_la_regla"), "postcheck, escuela " + org);
		});
		assertEquals(List.of(), postcheck.get(2), "sin tarifa_sede no hay inscripciones con precio de sede");
	}

	/** El código anterior inserta sin la columna: queda en FALSE. */
	@Test
	@Order(6)
	void insertSinLaColumna_quedaEnFalse() {
		long alumno = alumno(1L);
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, alumno_id, competidor, principal, tiene_licencia,
				  organizacion_id, fecha_alta, disciplina_id, tarifa_id, cuantia_tarifa)
				VALUES (TRUE, FALSE, ?, 0, 1, 0, 1, '2024-09-01', ?, ?, 12.5)""", alumno, disciplinaTaemoi,
				idTarifa.get("IT_FIJA"));
		assertEquals(Boolean.FALSE, jdbc.queryForObject(
				"SELECT cuantia_personalizada FROM alumno_deporte WHERE alumno_id = ?", Boolean.class, alumno));
		jdbc.update("DELETE FROM alumno_deporte WHERE alumno_id = ?", alumno);
		jdbc.update("DELETE FROM alumno WHERE id = ?", alumno);
	}

	/** Repetible: relanzarla no cambia nada; sin la columna (fallo a medias), la vuelve a añadir y rellenar igual. */
	@Test
	@Order(7)
	void repetirla_noCambiaNada_yCompletaLoQueFalte() throws Exception {
		Map<Long, Boolean> trasLaPrimera = marcas();
		ejecutarV32_19();
		assertEquals(trasLaPrimera, marcas());

		jdbc.execute("ALTER TABLE alumno_deporte DROP COLUMN cuantia_personalizada");
		ejecutarV32_19();
		assertEquals(trasLaPrimera, marcas());
		assertEquals(columnasAntes, jdbc.queryForList(COLUMNAS_DEL_ESQUEMA));
	}

	/** Por qué el relleno pasa la cuantía DOUBLE a DECIMAL antes de redondear: ROUND sobre el DOUBLE no es el de Java. */
	@Test
	@Order(8)
	void roundSobreElDouble_noEsElRedondeoDeJava_sobreElDecimalSi() {
		Map<String, Object> r = jdbc.queryForMap("""
				SELECT CONCAT_WS('/', ROUND(30.005e0, 2), ROUND(0.125e0, 2)) AS doble,
				       CONCAT_WS('/', ROUND(CAST(30.005e0 AS DECIMAL(65, 30)), 2), ROUND(CAST(0.125e0 AS DECIMAL(65, 30)), 2),
				         ROUND(CAST(29.995e0 AS DECIMAL(65, 30)), 2), ROUND(CAST(2.675e0 AS DECIMAL(65, 30)), 2)) AS decimal_""");
		// Java: BigDecimal.valueOf(30.005).setScale(2, HALF_UP) = 30.01; 0.125 → 0.13.
		assertEquals("30/0.12", r.get("doble"), "ROUND sobre el DOUBLE");
		assertEquals("30.01/0.13/30.00/2.68", r.get("decimal_"), "ROUND sobre el DECIMAL, como Java");
		assertEquals("30.01", java.math.BigDecimal.valueOf(30.005).setScale(2, java.math.RoundingMode.HALF_UP).toPlainString());
		assertEquals("0.13", java.math.BigDecimal.valueOf(0.125).setScale(2, java.math.RoundingMode.HALF_UP).toPlainString());
	}

	// ------------------------------------------------------------------ utilidades

	private void tarifa(long organizacion, TarifaPrueba t) {
		jdbc.update("""
				INSERT INTO tarifa (organizacion_id, disciplina_id, codigo, nombre, importe, importe_adulto, importe_menor,
				  activa)
				VALUES (?, NULL, ?, ?, ?, ?, ?, TRUE)""", organizacion, t.codigo(), "Tarifa " + t.codigo(),
				decimal(t.importe()), decimal(t.adulto()), decimal(t.menor()));
		long id = jdbc.queryForObject("SELECT id FROM tarifa WHERE organizacion_id = ? AND codigo = ?", Long.class,
				organizacion, t.codigo());
		idTarifa.put(t.codigo(), id);
		Tarifa java = new Tarifa();
		ReflectionTestUtils.setField(java, "id", id);
		java.setCodigo(t.codigo());
		java.setImporte(decimal(t.importe()));
		java.setImporteAdulto(decimal(t.adulto()));
		java.setImporteMenor(decimal(t.menor()));
		tarifaJava.put(t.codigo(), java);
	}

	private void inscripcion(long organizacion, String tarifa, RolFamiliar rol, Double cuantia) {
		long alumno = alumno(organizacion);
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, alumno_id, competidor, principal, tiene_licencia,
				  organizacion_id, fecha_alta, fecha_alta_inicial, disciplina_id, tarifa_id, cuantia_tarifa, rol_familiar)
				VALUES (TRUE, FALSE, ?, 0, 1, 0, ?, '2024-09-01', '2024-09-01', ?, ?, ?, ?)""", alumno, organizacion,
				organizacion == 1L ? disciplinaTaemoi : disciplinaOtra, tarifa == null ? null : idTarifa.get(tarifa),
				cuantia, rol == null ? null : rol.name());
		long id = jdbc.queryForObject("SELECT id FROM alumno_deporte WHERE alumno_id = ?", Long.class, alumno);
		inscripciones.add(new Inscripcion(id, organizacion, tarifa, rol, cuantia));
	}

	private long alumno(long organizacion) {
		int numero = expediente++;
		jdbc.update("""
				INSERT INTO alumno (activo, apellidos, autorizacion_web, direccion, fecha_nacimiento, nombre,
				  numero_expediente, telefono, tiene_derecho_examen, organizacion_id)
				VALUES (TRUE, 'PRUEBA', 1, 'Calle 1', '2012-01-01', 'V32_19', ?, '600000000', 0, ?)""", numero,
				organizacion);
		return jdbc.queryForObject("SELECT id FROM alumno WHERE numero_expediente = ? AND organizacion_id = ?",
				Long.class, numero, organizacion);
	}

	private Map<Long, Boolean> marcas() {
		Map<Long, Boolean> marcas = new LinkedHashMap<>();
		for (Map<String, Object> fila : jdbc.queryForList(
				"SELECT id, cuantia_personalizada FROM alumno_deporte ORDER BY id")) {
			marcas.put(numero(fila, "id"), (Boolean) fila.get(COLUMNA));
		}
		return marcas;
	}

	private boolean marca(long organizacion, String tarifa, RolFamiliar rol, Double cuantia) {
		Inscripcion i = inscripciones.stream()
				.filter(x -> x.organizacion() == organizacion && java.util.Objects.equals(x.tarifa(), tarifa)
						&& x.rol() == rol && java.util.Objects.equals(x.cuantia(), cuantia))
				.findFirst().orElseThrow();
		return marcas().get(i.id());
	}

	private List<Map<String, Object>> todasLasInscripciones() {
		return jdbc.queryForList("SELECT * FROM alumno_deporte ORDER BY id");
	}

	private static List<Map<String, Object>> sinLaColumna(List<Map<String, Object>> filas) {
		List<Map<String, Object>> sin = new ArrayList<>();
		for (Map<String, Object> fila : filas) {
			Map<String, Object> copia = new LinkedHashMap<>(fila);
			copia.remove(COLUMNA);
			sin.add(copia);
		}
		return sin;
	}

	private static Map<Long, Map<String, Object>> porOrganizacion(List<Map<String, Object>> filas) {
		Map<Long, Map<String, Object>> por = new LinkedHashMap<>();
		filas.forEach(f -> por.put(numero(f, "organizacion"), f));
		return por;
	}

	private void ejecutarV32_19() throws Exception {
		try (Connection conexion = dataSource.getConnection()) {
			ScriptUtils.executeSqlScript(conexion,
					new EncodedResource(new ClassPathResource(V32_19), StandardCharsets.UTF_8));
		}
	}

	private static BigDecimal decimal(String valor) {
		return valor == null ? null : new BigDecimal(valor);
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
