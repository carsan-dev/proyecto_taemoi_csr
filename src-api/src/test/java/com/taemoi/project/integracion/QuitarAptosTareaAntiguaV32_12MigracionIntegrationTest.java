package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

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
 * V32_12: quita el apto para examen que la tarea nocturna antigua (solo por tiempo, desde el 29/11 a las 02:30) puso a
 * 81 inscripciones de la organización 1 que no cumplen la regla del apto automático de la decisión 564 (nunca en PUM ni
 * DAN; con rallas activas en la disciplina, el tiempo y las 10 medias). Solo cambia {@code apto_para_examen} a FALSE en
 * esas filas, si siguen activas, aptas, sin {@code apto_quitado_a_mano} y sin cumplir la regla. Las demás filas de la
 * lista (ya no aptas, inactivas, con el apto quitado a mano, que cumplen la regla o sin grado), las de fuera de la lista
 * y las de otra organización no cambian; repetirla no cambia nada. Ejecuta
 * {@code docs/multi-escuela/postcheck-v32-12.sql}. Datos inventados.
 *
 * <p>Se prueba sobre un esquema propio migrado hasta 32.11, con las inscripciones sembradas (con los id de la lista) antes
 * de aplicar 32.12; después el script se relanza a mano con {@link ScriptUtils}.
 */
@Tag("migracion")
@Tag("migracion-antigua")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class QuitarAptosTareaAntiguaV32_12MigracionIntegrationTest extends MySqlIntegrationTest {

	private static final String ESQUEMA = "taemoi_v32_12_it";
	private static final String V32_12 = "db/migration/V32_12__quitar_aptos_tarea_antigua.sql";

	private static final String TKD = "TAEKWONDO";
	private static final String KB = "KICKBOXING";
	/** Disciplina de la organización 1 creada por el test, con las rallas apagadas. */
	private static final String SIN_RALLAS = "IT_SIN_RALLAS";
	/** Disciplina de otra organización, con las rallas activas. */
	private static final String OTRA = "OTRA";

	/**
	 * Inscripción de prueba con un id dado: disciplina, código de grado (null = sin grado), medias, activa, apta, apto
	 * quitado a mano y si debe quedar apta tras V32_12.
	 */
	private record Caso(long id, String disciplina, String grado, int medias, boolean activa, boolean apta,
			boolean quitado, boolean aptaDespues) {
	}

	private static final List<Caso> CASOS = List.of(
			// (a) De la lista, activas, aptas, sin quitar a mano y sin cumplir la regla: pasan a no aptas.
			new Caso(76, TKD, "ROJO_NEGRO_1_PUM", 0, true, true, false, false),
			new Caso(102, TKD, "NEGRO_1_DAN", 10, true, true, false, false), // DAN: ni con las 10 medias
			new Caso(133, TKD, "AZUL", 4, true, true, false, false),
			new Caso(142, TKD, "BLANCO", 0, true, true, false, false), // el blanco lleva rallas
			new Caso(827, KB, "NEGRO_2_DAN", 0, true, true, false, false),
			new Caso(828, KB, "VERDE", 9, true, true, false, false),
			new Caso(831, SIN_RALLAS, "ROJO_NEGRO_2_PUM", 0, true, true, false, false), // PUM: también sin rallas
			// (b) De la lista, con el apto quitado a mano, ya no aptas o inactivas: sin cambio.
			new Caso(157, TKD, "ROJO_NEGRO_1_PUM", 0, true, true, true, true),
			new Caso(250, TKD, "AZUL", 3, true, false, false, false),
			new Caso(320, TKD, "NEGRO_1_DAN", 0, true, false, true, false),
			new Caso(321, TKD, "AZUL", 2, false, true, false, true),
			// (c) Fuera de la lista: sin cambio aunque no cumplan la regla.
			new Caso(77, TKD, "ROJO_NEGRO_1_PUM", 0, true, true, false, true),
			new Caso(829, KB, "AZUL", 0, true, true, false, true),
			// (d) Un id de la lista en otra organización (rallas activas, grado DAN): sin cambio.
			new Caso(950, OTRA, "NEGRO_1_DAN", 0, true, true, false, true),
			// (e) De la lista, aptas y cumpliendo hoy la regla (10 medias, rallas apagadas o sin grado): sin cambio.
			new Caso(402, TKD, "AZUL", 10, true, true, false, true),
			new Caso(833, KB, "ROJO", 10, true, true, false, true),
			new Caso(478, SIN_RALLAS, "AZUL", 0, true, true, false, true),
			new Caso(491, TKD, null, 0, true, true, false, true));

	DataSource dataSource;
	JdbcTemplate jdbc;
	long otra;
	final Map<String, Long> disciplinas = new LinkedHashMap<>();
	int expediente = 412000;
	List<Map<String, Object>> inscripcionesAntes;
	List<Map<String, Object>> columnasAntes;
	final Map<String, List<Map<String, Object>>> filasAntes = new LinkedHashMap<>();

	private static final List<String> TABLAS_SIN_CAMBIOS = List.of("alumno", "disciplina", "grado", "organizacion");
	private static final String COLUMNAS_DEL_ESQUEMA = """
			SELECT TABLE_NAME, COLUMN_NAME, ORDINAL_POSITION, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT
			FROM information_schema.COLUMNS
			WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> 'flyway_schema_history'
			ORDER BY TABLE_NAME, ORDINAL_POSITION""";

	@BeforeAll
	void migrar() {
		dataSource = recrear(ESQUEMA);
		jdbc = new JdbcTemplate(dataSource);
		flyway(dataSource, "32.11").migrate();

		disciplinas.put(TKD, idDisciplina(1L, TKD));
		disciplinas.put(KB, idDisciplina(1L, KB));
		jdbc.update("UPDATE disciplina SET rallas_activas = TRUE WHERE organizacion_id = 1 AND codigo IN (?, ?)", TKD,
				KB);
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden)
				VALUES (1, ?, 'Sin rayas V32_12', NULL, 14, 99)""", SIN_RALLAS);
		disciplinas.put(SIN_RALLAS, idDisciplina(1L, SIN_RALLAS));

		jdbc.update("INSERT INTO organizacion (slug, nombre) VALUES ('otra-v32-12', 'Otra escuela V32_12')");
		otra = jdbc.queryForObject("SELECT id FROM organizacion WHERE slug = 'otra-v32-12'", Long.class);
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden)
				VALUES (?, 'TAEKWONDO', 'Taekwondo V32_12', NULL, 14, 1)""", otra);
		disciplinas.put(OTRA, idDisciplina(otra, TKD));
		jdbc.update("UPDATE disciplina SET rallas_activas = TRUE WHERE id = ?", disciplinas.get(OTRA));

		for (Caso caso : CASOS) {
			inscripcion(caso);
		}

		inscripcionesAntes = todasLasInscripciones();
		assertEquals(CASOS.size(), inscripcionesAntes.size());
		columnasAntes = jdbc.queryForList(COLUMNAS_DEL_ESQUEMA);
		for (String tabla : TABLAS_SIN_CAMBIOS) {
			filasAntes.put(tabla, jdbc.queryForList("SELECT * FROM " + tabla + " ORDER BY id"));
		}
		flyway(dataSource, "32.12").migrate();
	}

	@Test
	@Order(1)
	void llegaAV32_12() {
		assertEquals("32.12", jdbc.queryForObject(
				"SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1",
				String.class));
	}

	@Test
	@Order(2)
	void aptos_soloSeQuitanLosDeLaListaQueNoCumplenLaRegla() {
		assertEquals(esperadoAptos(), aptos());
	}

	/** De alumno_deporte solo cambia apto_para_examen, y solo en las filas que lo pierden. Nada más cambia. */
	@Test
	@Order(3)
	void soloCambiaElApto_nadaMas() {
		assertEquals(esperadoInscripciones(), todasLasInscripciones());
		for (String tabla : TABLAS_SIN_CAMBIOS) {
			assertEquals(filasAntes.get(tabla), jdbc.queryForList("SELECT * FROM " + tabla + " ORDER BY id"), tabla);
		}
		assertEquals(columnasAntes, jdbc.queryForList(COLUMNAS_DEL_ESQUEMA), "el esquema no cambia");
	}

	/**
	 * El postcheck: Flyway, los 81 id de la lista (existentes, aptos y con el apto quitado a mano) y el resumen por
	 * disciplina de consulta-aptos-regla-rallas.sql. Solo lectura (lo comprueba el ejecutor).
	 */
	@Test
	@Order(4)
	void postcheck_justoTrasDesplegar() throws Exception {
		List<List<Map<String, Object>>> resultados = postcheck();
		assertEquals(2, resultados.size(), "dos consultas");
		Map<String, Object> fila = resultados.get(0).get(0);
		assertEquals(1L, numero(fila, "flyway_32_12"));
		assertEquals(1L, numero(fila, "ultima_es_32_12"));
		// De la lista y en la organización 1: todos los casos salvo los de fuera (77, 829) y el de la otra (950).
		assertEquals(15L, numero(fila, "lista_en_organizacion_1"));
		// Siguen aptas: 157 (quitado a mano), 321 (inactiva) y las que cumplen la regla (402, 833, 478, 491).
		assertEquals(6L, numero(fila, "lista_aptos"));
		// 157 y 320.
		assertEquals(2L, numero(fila, "lista_quitados_a_mano"));

		Map<String, Map<String, Object>> porDisciplina = new LinkedHashMap<>();
		for (Map<String, Object> f : resultados.get(1)) {
			porDisciplina.put(numero(f, "organizacion") + "/" + f.get("disciplina"), f);
		}
		Map<String, Object> tkd = porDisciplina.get("1/" + TKD);
		assertNotNull(tkd, porDisciplina.keySet().toString());
		// Activas: 76, 102, 133, 142, 157, 250, 320, 77, 402, 491. Aptas: 157, 77, 402, 491.
		assertEquals(10L, numero(tkd, "inscripciones_activas"));
		assertEquals(4L, numero(tkd, "aptos"));
		assertEquals(2L, numero(tkd, "aptos_pum_dan")); // 157 (quitado) y 77 (fuera de la lista)
		assertEquals(1L, numero(tkd, "aptos_pum_dan_sin_quitado"));
		assertEquals(0L, numero(tkd, "aptos_rallas_sin_10"));
		assertEquals(0L, numero(tkd, "aptos_rallas_sin_10_sin_quitado"));
		Map<String, Object> kb = porDisciplina.get("1/" + KB);
		// Activas: 827, 828, 829, 833. Aptas: 829 (fuera de la lista) y 833.
		assertEquals(4L, numero(kb, "inscripciones_activas"));
		assertEquals(2L, numero(kb, "aptos"));
		assertEquals(0L, numero(kb, "aptos_pum_dan"));
		assertEquals(1L, numero(kb, "aptos_rallas_sin_10"));
		assertEquals(1L, numero(kb, "aptos_rallas_sin_10_sin_quitado"));
		Map<String, Object> sinRallas = porDisciplina.get("1/" + SIN_RALLAS);
		assertEquals(2L, numero(sinRallas, "inscripciones_activas"));
		assertEquals(1L, numero(sinRallas, "aptos"));
		assertEquals(0L, numero(sinRallas, "aptos_pum_dan"));
		Map<String, Object> deLaOtra = porDisciplina.get(otra + "/" + TKD);
		assertEquals(1L, numero(deLaOtra, "aptos_pum_dan"));
	}

	@Test
	@Order(5)
	void repetirla_noCambiaNada() throws Exception {
		List<Map<String, Object>> trasLaPrimera = todasLasInscripciones();
		ejecutarV32_12();
		ejecutarV32_12();
		assertEquals(trasLaPrimera, todasLasInscripciones());
		assertEquals(esperadoInscripciones(), todasLasInscripciones());
	}

	// ------------------------------------------------------------------ utilidades

	private Map<Long, Boolean> esperadoAptos() {
		Map<Long, Boolean> esperado = new LinkedHashMap<>();
		for (Caso caso : CASOS) {
			esperado.put(caso.id(), caso.aptaDespues());
		}
		return esperado;
	}

	private Map<Long, Boolean> aptos() {
		Map<Long, Boolean> aptos = new LinkedHashMap<>();
		for (Caso caso : CASOS) {
			aptos.put(caso.id(), jdbc.queryForObject("SELECT apto_para_examen FROM alumno_deporte WHERE id = ?",
					Boolean.class, caso.id()));
		}
		return aptos;
	}

	private List<Map<String, Object>> esperadoInscripciones() {
		Map<Long, Caso> porId = new LinkedHashMap<>();
		CASOS.forEach(c -> porId.put(c.id(), c));
		List<Map<String, Object>> esperado = new ArrayList<>();
		for (Map<String, Object> fila : inscripcionesAntes) {
			Map<String, Object> copia = new LinkedHashMap<>(fila);
			copia.put("apto_para_examen", porId.get(((Number) fila.get("id")).longValue()).aptaDespues());
			esperado.add(copia);
		}
		return esperado;
	}

	private void inscripcion(Caso caso) {
		long organizacion = OTRA.equals(caso.disciplina()) ? otra : 1L;
		int numero = expediente++;
		jdbc.update("""
				INSERT INTO alumno (activo, apellidos, autorizacion_web, direccion, fecha_nacimiento, nombre,
				  numero_expediente, telefono, tiene_derecho_examen, organizacion_id)
				VALUES (TRUE, 'PRUEBA', 1, 'Calle 1', '2012-01-01', 'V32_12', ?, '600000000', 0, ?)""", numero,
				organizacion);
		long alumno = jdbc.queryForObject("SELECT id FROM alumno WHERE numero_expediente = ? AND organizacion_id = ?",
				Long.class, numero, organizacion);
		Long grado = caso.grado() == null ? null : idGradoTaekwondoOKickboxing(caso);
		jdbc.update("""
				INSERT INTO alumno_deporte (id, activo, apto_para_examen, apto_quitado_a_mano, medias_rallas, alumno_id,
				  competidor, principal, tiene_licencia, organizacion_id, fecha_alta, fecha_alta_inicial, disciplina_id,
				  grado_id, fecha_grado)
				VALUES (?, ?, ?, ?, ?, ?, 0, 1, 0, ?, '2024-09-01', '2024-09-01', ?, ?, '2025-01-01')""", caso.id(),
				caso.activa(), caso.apta(), caso.quitado(), caso.medias(), alumno, organizacion,
				disciplinas.get(caso.disciplina()), grado);
	}

	/** El grado de la organización 1 con ese código: del sistema de kickboxing en KICKBOXING, del de taekwondo en el resto. */
	private long idGradoTaekwondoOKickboxing(Caso caso) {
		long sistema = disciplinas.get(KB).equals(disciplinas.get(caso.disciplina()))
				? sistema(disciplinas.get(KB))
				: sistema(disciplinas.get(TKD));
		return jdbc.queryForObject("SELECT id FROM grado WHERE organizacion_id = 1 AND sistema_grados_id = ? AND codigo = ?",
				Long.class, sistema, caso.grado());
	}

	private long sistema(long disciplina) {
		return jdbc.queryForObject("SELECT sistema_grados_id FROM disciplina WHERE id = ?", Long.class, disciplina);
	}

	private long idDisciplina(long organizacion, String codigo) {
		return jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ? AND codigo = ?", Long.class,
				organizacion, codigo);
	}

	private List<Map<String, Object>> todasLasInscripciones() {
		return jdbc.queryForList("SELECT * FROM alumno_deporte ORDER BY id");
	}

	private void ejecutarV32_12() throws Exception {
		try (Connection conexion = dataSource.getConnection()) {
			ScriptUtils.executeSqlScript(conexion,
					new EncodedResource(new ClassPathResource(V32_12), StandardCharsets.UTF_8));
		}
	}

	private List<List<Map<String, Object>>> postcheck() throws Exception {
		return SedesVinculosMigracionIntegrationTest.ejecutarScriptDocs(dataSource, "postcheck-v32-12.sql");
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
