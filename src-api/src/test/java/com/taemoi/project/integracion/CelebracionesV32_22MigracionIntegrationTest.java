package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.stream.Collectors;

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
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.images.builder.Transferable;

/**
 * V32_22 (celebraciones del área de familias): {@code ascenso_grado} y {@code celebracion_vista}, y la carga de las
 * subidas de grado desde el 30/11/2026. Sobre una base en V32_21 con dos escuelas propias del test: cada alumno es un
 * caso (su nombre dice cuál) con los mismos rastros que deja la aplicación. Comprueba además que
 * {@code docs/multi-escuela/precheck-v32-22.sql} lista, antes de migrar, exactamente lo que la migración inserta, también
 * con el cliente {@code mysql} del servidor. Datos inventados.
 */
@Tag("migracion")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class CelebracionesV32_22MigracionIntegrationTest extends MySqlIntegrationTest {

	private static final String ESQUEMA = "taemoi_v32_22_it";
	private static final String V32_22 = "db/migration/V32_22__celebraciones_area_familias.sql";
	private static final String PRECHECK = "precheck-v32-22.sql";
	private static final String INICIO = "-- >>> bloque comun\n";
	private static final String FIN = "-- <<< bloque comun\n";

	/** Menor en 2026 y al darse de alta; adulto en 2026 y menor al alta; adulto siempre. */
	private static final String MENOR = "2015-05-05";
	private static final String YA_ADULTO = "2012-05-05";
	private static final String ADULTO = "1990-05-05";

	DataSource dataSource;
	JdbcTemplate jdbc;
	Escuela a;
	Escuela b;
	List<Map<String, Object>> columnasAntes;
	List<List<Map<String, Object>>> precheckAntes;
	String precheckConsola;
	private int expediente = 70000;

	record Escuela(long org, long taekwondo, Map<String, Long> grados) {
	}

	record Ficha(long alumno, long inscripcion, Escuela escuela) {
	}

	@BeforeAll
	void migrar() throws Exception {
		dataSource = recrear(ESQUEMA);
		jdbc = new JdbcTemplate(dataSource);
		flyway(dataSource, "32.21").migrate();
		a = escuela("it-v32-22-a");
		b = escuela("it-v32-22-b");
		sembrar();
		columnasAntes = esquemaAnterior();
		precheckAntes = SedesVinculosMigracionIntegrationTest.ejecutarScriptDocs(dataSource, PRECHECK);
		precheckConsola = precheckEnElServidor();
		// Hasta V32_22: las migraciones posteriores tendrán su propio test.
		flyway(dataSource, "32.22").migrate();
	}

	private void sembrar() {
		// ---- examen: el cierre de la convocatoria, con la inscripción enlazada a la disciplina y sin enlazar
		Ficha examen = ficha(a, "EXAMEN", MENOR, "AMARILLO_NARANJA", "2026-12-05");
		long convocatoria = convocatoria(a, "2026-12-04");
		inscrito(convocatoria, examen, true, "AMARILLO", "AMARILLO_NARANJA");
		Ficha examenSinEnlace = ficha(a, "EXAMEN SIN ENLACE", ADULTO, "NARANJA", "2026-12-05");
		inscrito(convocatoria, examenSinEnlace, false, "AMARILLO", "NARANJA");
		cierre(a, convocatoria, "2026-12-05 20:00:00");

		// ---- pase de grado cobrado: con el apunte del profesor, y solo el cargo (el anterior se deduce)
		Ficha pase = ficha(a, "PASE", MENOR, "AMARILLO", "2026-12-06");
		apunte(a, "PROFESOR PASE_EXAMEN", pase, "2026-12-01 18:00:00",
				"gradoActual=#" + a.grados.get("BLANCO") + " gradoSiguiente=#" + a.grados.get("AMARILLO") + " cargo=#1");
		cargoDePase(pase, "AMARILLO", "2026-12-06 10:00:00", true);
		cargoDePase(ficha(a, "CARGO", MENOR, "NARANJA", "2026-12-06"), "NARANJA", "2026-12-06 11:00:00", true);
		cargoDePase(ficha(a, "CARGO SIN PAGAR", MENOR, "NARANJA", "2026-12-06"), "NARANJA", null, false);

		// ---- a mano: con rayas (exacto), con historial, y solo el cambio (se deduce y se marca para revisar)
		Ficha rayas = ficha(a, "A MANO CON RAYAS", MENOR, "NARANJA", "2026-12-07");
		apunte(a, "RALLAS A_CERO_POR_GRADO", rayas, "2026-12-07 09:00:00",
				"gradoAnterior=#" + a.grados.get("AMARILLO") + " gradoNuevo=#" + a.grados.get("NARANJA"));
		gradoEnLaFicha(rayas, "NARANJA", "2026-12-07 09:00:01", 200);
		fechaEnLaFicha(rayas, "2026-12-07 09:00:02");
		Ficha historial = ficha(a, "A MANO CON HISTORIAL", MENOR, "NARANJA", "2026-12-07");
		gradoEnLaFicha(historial, "AMARILLO", "2026-03-01 09:00:00", 200);
		gradoEnLaFicha(historial, "NARANJA", "2026-12-07 09:00:00", 200);
		aMano("A MANO SIN HISTORIAL", MENOR, "NARANJA", "2026-12-07");

		// ---- sin anterior conocido: de adulto, quien fue menor pudo venir del cinturón de menores
		aMano("SIN ANTERIOR", YA_ADULTO, "AMARILLO", "2026-12-07");
		aMano("SIN ANTERIOR DAN", YA_ADULTO, "NEGRO_1_DAN", "2026-12-07");
		aMano("DEDUCIDO DE ADULTO", ADULTO, "AMARILLO", "2026-12-07");

		// ---- ventana
		gradoEnLaFicha(ficha(a, "DIA 29", MENOR, "NARANJA", "2026-11-29"), "NARANJA", "2026-12-02 09:00:00", 200);
		aMano("DIA 30", MENOR, "NARANJA", "2026-11-30");
		gradoEnLaFicha(ficha(a, "FUTURA", MENOR, "NARANJA", "2099-01-01"), "NARANJA", "2026-12-02 09:00:00", 200);

		// ---- altas
		fechasDeAlta(ficha(a, "ALTA RECIENTE", MENOR, "NARANJA", "2026-12-03"), "2026-12-03", "2026-12-03");
		fechasDeAlta(ficha(a, "IMPORTADO", MENOR, "NARANJA", "2026-12-04"), "2026-12-04", "2020-01-01");
		ficha(a, "SIN RASTRO", MENOR, "NARANJA", "2026-12-04");

		// ---- el resto de exclusiones
		aMano("INICIAL", MENOR, "BLANCO", "2026-12-04");
		Ficha inactiva = aMano("INACTIVA", MENOR, "NARANJA", "2026-12-04");
		jdbc.update("UPDATE alumno_deporte SET activo = FALSE WHERE id = ?", inactiva.inscripcion);
		Ficha anonimizado = aMano("ANONIMIZADO", MENOR, "NARANJA", "2026-12-04");
		jdbc.update("UPDATE alumno SET anonimizado_en = NOW() WHERE id = ?", anonimizado.alumno);

		// ---- fecha corregida a mano: solo la fecha, el formulario entero con el mismo grado, y con rayas que siguen
		fechaEnLaFicha(ficha(a, "SOLO FECHA", MENOR, "NARANJA", "2026-12-04"), "2026-12-04 09:00:00");
		apunte(a, "PROFESOR FECHA_GRADO_CAMBIADA", ficha(a, "FECHA DEL PROFESOR", MENOR, "NARANJA", "2026-12-04"),
				"2026-12-04 09:00:00", "apto=NO");
		Ficha mismoGrado = ficha(a, "MISMO GRADO", MENOR, "NARANJA", "2026-12-04");
		gradoEnLaFicha(mismoGrado, "AMARILLO_NARANJA", "2026-01-10 09:00:00", 200);
		gradoEnLaFicha(mismoGrado, "NARANJA", "2026-06-10 09:00:00", 200);
		gradoEnLaFicha(mismoGrado, "NARANJA", "2026-12-04 09:00:00", 200);
		fechaEnLaFicha(mismoGrado, "2026-12-04 09:00:01");
		Ficha conRayas = aMano("CONSERVA RAYAS", MENOR, "NARANJA", "2026-12-04");
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 4 WHERE id = ?", conRayas.inscripcion);
		Ficha rayasDespues = aMano("RAYAS DESPUES", MENOR, "NARANJA", "2026-12-04");
		apunte(a, "RALLAS PASO", rayasDespues, "2026-12-09 18:00:00", "paso=1 medias=1");
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 1 WHERE id = ?", rayasDespues.inscripcion);

		// ---- correcciones: bajada, y subida de más corregida al cinturón intermedio
		Ficha bajada = ficha(a, "BAJADA", MENOR, "AMARILLO", "2026-12-04");
		gradoEnLaFicha(bajada, "NARANJA", "2026-12-04 09:00:00", 200);
		gradoEnLaFicha(bajada, "AMARILLO", "2026-12-04 09:05:00", 200);
		Ficha corregida = ficha(a, "CORREGIDA AL INTERMEDIO", MENOR, "AMARILLO_NARANJA", "2026-12-04");
		gradoEnLaFicha(corregida, "AMARILLO", "2026-03-04 09:00:00", 200);
		gradoEnLaFicha(corregida, "ROJO", "2026-12-04 09:00:00", 200);
		gradoEnLaFicha(corregida, "AMARILLO_NARANJA", "2026-12-04 09:05:00", 200);

		// ---- rastros que no valen: una petición rechazada, un cuerpo que no es JSON y el registro de otra escuela
		gradoEnLaFicha(ficha(a, "RECHAZADA", MENOR, "NARANJA", "2026-12-04"), "NARANJA", "2026-12-04 09:00:00", 400);
		peticion(a, rutaFicha(ficha(a, "SIN JSON", MENOR, "NARANJA", "2026-12-04"), "grado"), "{\"nuevoGrado\":\"NARA",
				"2026-12-04 09:00:00", 200);
		peticion(b, rutaFicha(ficha(a, "REGISTRO DE OTRA ESCUELA", MENOR, "NARANJA", "2026-12-04"), "grado"),
				"{\"nuevoGrado\":\"NARANJA\"}", "2026-12-04 09:00:00", 200);

		// ---- la otra escuela
		Ficha enB = ficha(b, "EXAMEN EN B", MENOR, "AMARILLO", "2026-12-05");
		long convocatoriaB = convocatoria(b, "2026-12-04");
		inscrito(convocatoriaB, enB, true, "BLANCO_AMARILLO", "AMARILLO");
		cierre(b, convocatoriaB, "2026-12-05 20:00:00");
	}

	// ------------------------------------------------------------------ la carga

	@Test
	@Order(1)
	void cargaUnaSubidaPorInscripcionQueSubio_ySoloEsas() {
		Map<String, String> esperado = new TreeMap<>();
		esperado.put("EXAMEN", "AMARILLO > AMARILLO_NARANJA 2026-12-05");
		esperado.put("EXAMEN SIN ENLACE", "AMARILLO > NARANJA 2026-12-05");
		esperado.put("PASE", "BLANCO > AMARILLO 2026-12-06");
		esperado.put("CARGO", "AMARILLO_NARANJA > NARANJA 2026-12-06");
		esperado.put("A MANO CON RAYAS", "AMARILLO > NARANJA 2026-12-07");
		esperado.put("A MANO CON HISTORIAL", "AMARILLO > NARANJA 2026-12-07");
		esperado.put("A MANO SIN HISTORIAL", "AMARILLO_NARANJA > NARANJA 2026-12-07");
		esperado.put("SIN ANTERIOR", "- > AMARILLO 2026-12-07");
		esperado.put("SIN ANTERIOR DAN", "- > NEGRO_1_DAN 2026-12-07");
		esperado.put("DEDUCIDO DE ADULTO", "BLANCO > AMARILLO 2026-12-07");
		esperado.put("DIA 30", "AMARILLO_NARANJA > NARANJA 2026-11-30");
		esperado.put("RAYAS DESPUES", "AMARILLO_NARANJA > NARANJA 2026-12-04");
		esperado.put("CORREGIDA AL INTERMEDIO", "AMARILLO > AMARILLO_NARANJA 2026-12-04");
		esperado.put("EXAMEN EN B", "BLANCO_AMARILLO > AMARILLO 2026-12-05");
		assertEquals(esperado, cargadas());
	}

	@Test
	@Order(2)
	void cadaFilaEsDeLaEscuelaDeSuInscripcion_yVaMarcadaComoCarga() {
		assertEquals(Map.of(a.org, 13L, b.org, 1L), jdbc.queryForList(
				"SELECT organizacion_id, COUNT(*) AS n FROM ascenso_grado WHERE carga_inicial = TRUE GROUP BY organizacion_id")
				.stream().collect(Collectors.toMap(f -> numero(f, "organizacion_id"), f -> numero(f, "n"))));
		assertEquals(0, cuenta("""
				SELECT COUNT(*) FROM ascenso_grado s JOIN alumno_deporte ad ON ad.id = s.alumno_deporte_id
				JOIN grado n ON n.id = s.grado_nuevo_id LEFT JOIN grado p ON p.id = s.grado_anterior_id
				WHERE s.organizacion_id <> ad.organizacion_id OR n.organizacion_id <> ad.organizacion_id
				   OR COALESCE(p.organizacion_id, ad.organizacion_id) <> ad.organizacion_id OR n.id <> ad.grado_id"""));
		assertEquals(0, cuenta("SELECT COUNT(*) FROM celebracion_vista"));
	}

	// ------------------------------------------------------------------ precheck y postcheck

	/** Lo que el propietario ve antes de desplegar es lo que se carga, fila a fila. */
	@Test
	@Order(3)
	void elPrecheckListaLoMismoQueSeCarga() {
		List<String> listadas = precheckAntes.get(0).stream()
				.map(f -> f.get("organizacion_id") + " " + f.get("alumno_id") + " " + f.get("alumno_deporte_id") + " "
						+ f.get("disciplina") + " " + f.get("grado_anterior") + " " + f.get("grado_nuevo") + " "
						+ f.get("fecha_grado"))
				.sorted().toList();
		assertEquals(jdbc.queryForList("""
				SELECT CONCAT_WS(' ', s.organizacion_id, ad.alumno_id, ad.id, d.codigo, COALESCE(p.codigo, 'null'), n.codigo,
				  DATE(s.momento)) FROM ascenso_grado s JOIN alumno_deporte ad ON ad.id = s.alumno_deporte_id
				JOIN disciplina d ON d.id = ad.disciplina_id JOIN grado n ON n.id = s.grado_nuevo_id
				LEFT JOIN grado p ON p.id = s.grado_anterior_id""", String.class).stream().sorted().toList(), listadas);
	}

	@Test
	@Order(4)
	void elPrecheckDiceDeDondeSaleElAnterior_yPorQueSeExcluyeCadaUna() {
		Map<String, String> origen = porNombre(precheckAntes.get(0), f -> f.get("origen_anterior") + " " + f.get("prueba")
				+ ("SI".equals(f.get("revisar")) ? " REVISAR" : ""));
		assertEquals("CONSTA CONVOCATORIA", origen.get("EXAMEN"));
		assertEquals("CONSTA CARGO", origen.get("PASE"));
		assertEquals("DEDUCIDO CARGO", origen.get("CARGO"));
		assertEquals("CONSTA RALLAS", origen.get("A MANO CON RAYAS"));
		assertEquals("CONSTA FICHA", origen.get("A MANO CON HISTORIAL"));
		assertEquals("DEDUCIDO FICHA REVISAR", origen.get("A MANO SIN HISTORIAL"));
		assertEquals("NO_CONSTA FICHA REVISAR", origen.get("SIN ANTERIOR"));

		Map<String, String> dudosas = new TreeMap<>();
		for (String nombre : List.of("SOLO FECHA", "FECHA DEL PROFESOR", "MISMO GRADO", "CONSERVA RAYAS")) {
			dudosas.put(nombre, "FECHA_CORREGIDA");
		}
		for (String nombre : List.of("SIN RASTRO", "CARGO SIN PAGAR", "RECHAZADA", "SIN JSON", "REGISTRO DE OTRA ESCUELA")) {
			dudosas.put(nombre, "SIN_RASTRO");
		}
		dudosas.put("BAJADA", "NO_SUBE");
		assertEquals(dudosas, porNombre(precheckAntes.get(1), f -> (String) f.get("motivo")));

		assertEquals(Map.of("CARGAR", 13L, "ALTA", 2L, "ANONIMIZADO", 1L, "INACTIVA", 1L, "GRADO_INICIAL", 1L,
				"FECHA_CORREGIDA", 4L, "SIN_RASTRO", 5L, "NO_SUBE", 1L), totales(a));
		assertEquals(Map.of("CARGAR", 1L), totales(b));
		Map<String, Object> cargar = precheckAntes.get(2).stream()
				.filter(f -> numero(f, "organizacion_id") == a.org && "CARGAR".equals(f.get("motivo"))).findFirst()
				.orElseThrow();
		assertEquals(2L, numero(cargar, "sin_grado_anterior"));
		assertEquals(6L, numero(cargar, "por_revisar"));
	}

	/** Como lo pasa el propietario: con el cliente mysql del servidor, sin indicar el juego de caracteres. */
	@Test
	@Order(5)
	void elPrecheckFuncionaConElClienteDelServidor() {
		assertEquals(14, precheckConsola.lines().filter(l -> l.matches(".*\\b(CONSTA|DEDUCIDO|NO_CONSTA)\\b.*")).count(),
				precheckConsola);
		assertTrue(precheckConsola.contains("por_revisar"), precheckConsola);
	}

	/** Las condiciones son las mismas porque el texto es el mismo. */
	@Test
	@Order(6)
	void elBloqueDelPrecheckEsElDeLaMigracion() throws IOException {
		List<String> enMigracion = bloques(new ClassPathResource(V32_22).getContentAsString(StandardCharsets.UTF_8));
		assertEquals(1, enMigracion.size());
		assertEquals(List.of(enMigracion.get(0), enMigracion.get(0), enMigracion.get(0)), bloques(doc(PRECHECK)));
	}

	@Test
	@Order(7)
	void elPostcheckCuadra() throws Exception {
		List<List<Map<String, Object>>> resultados = SedesVinculosMigracionIntegrationTest.ejecutarScriptDocs(dataSource,
				"postcheck-v32-22.sql");
		Map<String, Object> fila = resultados.get(0).get(0);
		assertEquals(1L, numero(fila, "flyway_32_22"));
		assertEquals(2L, numero(fila, "tablas"));
		assertEquals(6L, numero(fila, "claves_en_cascada"));
		for (String cero : List.of("carga_otra_escuela", "carga_repetida", "carga_no_sube", "carga_fuera_de_ventana",
				"vistas_sin_subida")) {
			assertEquals(0L, numero(fila, cero), cero);
		}
		Map<String, Object> enA = resultados.get(1).stream().filter(f -> numero(f, "organizacion_id") == a.org).findFirst()
				.orElseThrow();
		assertEquals(13L, numero(enA, "carga_inicial"));
		assertEquals(2L, numero(enA, "sin_grado_anterior"));
		assertEquals(0L, numero(enA, "grado_ya_distinto"));
		assertEquals(0L, numero(enA, "subidas_nuevas"));
	}

	// ------------------------------------------------------------------ esquema

	@Test
	@Order(8)
	void soloAmplia_yRepetirlaNoCambiaNada() throws Exception {
		assertEquals(columnasAntes, esquemaAnterior(), "nada de lo que había cambia");
		List<Map<String, Object>> antes = jdbc.queryForList("SELECT * FROM ascenso_grado ORDER BY id");
		try (Connection conexion = dataSource.getConnection()) {
			ScriptUtils.executeSqlScript(conexion,
					new EncodedResource(new ClassPathResource(V32_22), StandardCharsets.UTF_8));
		}
		assertEquals(antes, jdbc.queryForList("SELECT * FROM ascenso_grado ORDER BY id"));
	}

	@Test
	@Order(9)
	void loVistoEsUnicoPorCuentaYAlumno_yCaeConSuSubida() {
		long usuario = usuario("vistas-v32-22@example.test");
		Map<String, Object> subida = jdbc.queryForMap("""
				SELECT s.id, ad.alumno_id, ad.id AS inscripcion FROM ascenso_grado s
				JOIN alumno_deporte ad ON ad.id = s.alumno_deporte_id JOIN alumno al ON al.id = ad.alumno_id
				WHERE al.nombre = 'PASE'""");
		long alumno = numero(subida, "alumno_id");
		vista(usuario, alumno, "CINTURON", numero(subida, "id"));
		vista(usuario, alumno, "CUMPLEANOS", 2026);
		assertThrows(DuplicateKeyException.class, () -> vista(usuario, alumno, "CUMPLEANOS", 2026));
		assertThrows(DataIntegrityViolationException.class, () -> vista(usuario, alumno, "CINTURON", 999_999));

		jdbc.update("UPDATE producto_alumno SET alumno_deporte_id = NULL WHERE alumno_deporte_id = ?",
				numero(subida, "inscripcion"));
		jdbc.update("DELETE FROM alumno_deporte WHERE id = ?", numero(subida, "inscripcion"));
		assertEquals(0, cuenta("SELECT COUNT(*) FROM ascenso_grado WHERE id = " + subida.get("id")));
		assertEquals(List.of("CUMPLEANOS"), jdbc.queryForList("SELECT tipo FROM celebracion_vista WHERE alumno_id = ?",
				String.class, alumno));
		jdbc.update("DELETE FROM usuario WHERE id = ?", usuario);
		assertEquals(0, cuenta("SELECT COUNT(*) FROM celebracion_vista"));
	}

	/** Un grado del catálogo que ya nadie tiene se sigue pudiendo borrar. */
	@Test
	@Order(10)
	void borrarUnGradoNoLoImpidenLasSubidas() {
		assertEquals(1, cuenta("SELECT COUNT(*) FROM ascenso_grado WHERE organizacion_id = " + b.org));
		jdbc.update("DELETE FROM grado WHERE id = ?", b.grados.get("BLANCO_AMARILLO"));
		assertEquals(1, cuenta("SELECT COUNT(*) FROM ascenso_grado WHERE grado_anterior_id IS NULL AND organizacion_id = "
				+ b.org));
		jdbc.update("UPDATE alumno_deporte SET grado_id = ? WHERE organizacion_id = ?", b.grados.get("BLANCO"), b.org);
		jdbc.update("UPDATE producto SET grado_id = NULL WHERE organizacion_id = ?", b.org);
		jdbc.update("DELETE FROM grado WHERE id = ?", b.grados.get("AMARILLO"));
		assertEquals(0, cuenta("SELECT COUNT(*) FROM ascenso_grado WHERE organizacion_id = " + b.org));
	}

	// ------------------------------------------------------------------ datos

	private Escuela escuela(String slug) {
		jdbc.update("INSERT INTO organizacion (slug, nombre) VALUES (?, 'Escuela V32_22')", slug);
		long org = jdbc.queryForObject("SELECT id FROM organizacion WHERE slug = ?", Long.class, slug);
		jdbc.update("INSERT INTO sistema_grados (organizacion_id, nombre) VALUES (?, 'Sistema V32_22')", org);
		long sistema = jdbc.queryForObject("SELECT id FROM sistema_grados WHERE organizacion_id = ?", Long.class, org);
		Map<String, Long> grados = new LinkedHashMap<>();
		int orden = 0;
		for (String grado : List.of("BLANCO TODOS", "BLANCO_AMARILLO MENORES", "AMARILLO TODOS", "AMARILLO_NARANJA MENORES",
				"NARANJA TODOS", "ROJO TODOS", "ROJO_NEGRO_1_PUM MENORES", "NEGRO_1_DAN ADULTOS")) {
			String codigo = grado.split(" ")[0];
			jdbc.update("""
					INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden, color_1, aplica_a,
					  deporte_grado_id) VALUES (?, ?, ?, ?, ?, '#FFFFFF', ?, (SELECT dg.id FROM deporte_grado dg
					  JOIN deporte d ON d.id = dg.deporte_id WHERE d.codigo = 'TAEKWONDO' AND dg.codigo = ?))""", org, sistema,
					codigo, codigo, ++orden, grado.split(" ")[1], codigo);
			grados.put(codigo, jdbc.queryForObject("SELECT id FROM grado WHERE sistema_grados_id = ? AND codigo = ?",
					Long.class, sistema, codigo));
		}
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden, deporte_id)
				VALUES (?, 'TAEKWONDO', 'Taekwondo V32_22', ?, 14, 1, (SELECT id FROM deporte WHERE codigo = 'TAEKWONDO'))""", org, sistema);
		for (String codigo : List.of("AMARILLO", "NARANJA")) {
			jdbc.update("""
					INSERT INTO producto (concepto, precio, codigo, tipo, grado_id, organizacion_id)
					VALUES (?, 20.0, ?, 'EXAMEN', ?, ?)""", "EXAMEN " + codigo, "EXAMEN_" + codigo, grados.get(codigo), org);
		}
		return new Escuela(org, jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ?", Long.class, org),
				grados);
	}

	/** Alumno dado de alta en 2023 con una inscripción activa de taekwondo en ese grado y con esa fecha de grado. */
	private Ficha ficha(Escuela e, String nombre, String nacimiento, String grado, String fechaGrado) {
		jdbc.update("""
				INSERT INTO alumno (activo, apellidos, autorizacion_web, direccion, fecha_nacimiento, nombre,
				  numero_expediente, telefono, tiene_derecho_examen, organizacion_id)
				VALUES (TRUE, 'PRUEBA', 1, 'Calle 1', ?, ?, ?, '600000000', 0, ?)""", nacimiento, nombre, ++expediente,
				e.org);
		long alumno = jdbc.queryForObject("SELECT id FROM alumno WHERE numero_expediente = ? AND organizacion_id = ?",
				Long.class, expediente, e.org);
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, alumno_id, competidor, principal, tiene_licencia,
				  organizacion_id, fecha_alta, fecha_alta_inicial, disciplina_id, grado_id, fecha_grado)
				VALUES (TRUE, 0, ?, 0, 1, 0, ?, '2023-09-01', '2023-09-01', ?, ?, ?)""", alumno, e.org, e.taekwondo,
				e.grados.get(grado), fechaGrado);
		return new Ficha(alumno,
				jdbc.queryForObject("SELECT id FROM alumno_deporte WHERE alumno_id = ?", Long.class, alumno), e);
	}

	/** Una ficha de la escuela A de la que solo consta que ese día se guardó ese grado. */
	private Ficha aMano(String nombre, String nacimiento, String grado, String dia) {
		Ficha f = ficha(a, nombre, nacimiento, grado, dia);
		gradoEnLaFicha(f, grado, dia + " 09:00:00", 200);
		return f;
	}

	private void fechasDeAlta(Ficha f, String alta, String inicial) {
		jdbc.update("UPDATE alumno_deporte SET fecha_alta = ?, fecha_alta_inicial = ? WHERE id = ?", alta, inicial,
				f.inscripcion);
	}

	private long convocatoria(Escuela e, String fecha) {
		jdbc.update("INSERT INTO convocatoria (fecha_convocatoria, organizacion_id, disciplina_id) VALUES (?, ?, ?)", fecha,
				e.org, e.taekwondo);
		return jdbc.queryForObject("SELECT MAX(id) FROM convocatoria WHERE organizacion_id = ?", Long.class, e.org);
	}

	private void inscrito(long convocatoria, Ficha f, boolean enlazado, String actual, String siguiente) {
		jdbc.update("""
				INSERT INTO alumno_convocatoria (convocatoria_id, alumno_id, alumno_deporte_id, organizacion_id, grado_actual,
				  grado_siguiente, cuantia_examen, pagado) VALUES (?, ?, ?, ?, ?, ?, 20, 1)""", convocatoria, f.alumno,
				enlazado ? f.inscripcion : null, f.escuela.org, actual, siguiente);
	}

	private void cierre(Escuela e, long convocatoria, String momento) {
		peticion(e, "/api/convocatorias/" + convocatoria + "/actualizar-grados", "", momento, 200);
	}

	private void cargoDePase(Ficha f, String grado, String fechaPago, boolean pagado) {
		jdbc.update("""
				INSERT INTO producto_alumno (alumno_id, alumno_deporte_id, producto_id, concepto, precio, cantidad, pagado,
				  fecha_asignacion, fecha_pago, organizacion_id)
				SELECT ?, ?, p.id, p.concepto, 20, 1, ?, '2026-12-01 10:00:00', ?, ? FROM producto p
				WHERE p.organizacion_id = ? AND p.codigo = ?""", f.alumno, f.inscripcion, pagado, fechaPago, f.escuela.org,
				f.escuela.org, "EXAMEN_" + grado);
	}

	private static String rutaFicha(Ficha f, String que) {
		return "/api/alumnos/" + f.alumno + "/deportes/TAEKWONDO/" + que;
	}

	private void gradoEnLaFicha(Ficha f, String grado, String momento, int estado) {
		peticion(f.escuela, rutaFicha(f, "grado"), "{\"nuevoGrado\":\"" + grado + "\"}", momento, estado);
	}

	private void fechaEnLaFicha(Ficha f, String momento) {
		peticion(f.escuela, rutaFicha(f, "fecha-grado"), "{\"fechaGrado\":\"2026-12-04\"}", momento, 200);
	}

	private void peticion(Escuela e, String ruta, String cuerpo, String momento, int estado) {
		jdbc.update("""
				INSERT INTO auditoria_evento (organizacion_id, fecha_evento, accion, metodo_http, endpoint, modulo, estado_http,
				  payload_json, payload_truncado) VALUES (?, ?, 'UPDATE', 'PUT', ?, 'alumnos', ?, ?, 0)""", e.org, momento,
				ruta, estado, cuerpo);
	}

	private void apunte(Escuela e, String accion, Ficha f, String momento, String detalle) {
		jdbc.update("""
				INSERT INTO auditoria_evento (organizacion_id, fecha_evento, accion, metodo_http, endpoint, modulo, estado_http,
				  payload_truncado, resumen) VALUES (?, ?, 'UPDATE', 'PUT', '/api/x', ?, 200, 0, ?)""", e.org, momento,
				accion.startsWith("RALLAS") ? "rallas" : "profesor",
				accion + " alumno=#" + f.alumno + " alumnoDeporte=#" + f.inscripcion + " " + detalle);
	}

	private long usuario(String email) {
		jdbc.update("""
				INSERT INTO usuario (nombre, apellidos, email, contrasena, auth_provider)
				VALUES ('Cuenta', 'Prueba', ?, 'x', 'LOCAL')""", email);
		return jdbc.queryForObject("SELECT id FROM usuario WHERE email = ?", Long.class, email);
	}

	private void vista(long usuario, long alumno, String tipo, long clave) {
		jdbc.update("INSERT INTO celebracion_vista (organizacion_id, usuario_id, alumno_id, tipo, clave)"
				+ " VALUES (?, ?, ?, ?, ?)", a.org, usuario, alumno, tipo, clave);
	}

	// ------------------------------------------------------------------ lecturas

	private Map<String, String> cargadas() {
		Map<String, String> filas = new TreeMap<>();
		for (Map<String, Object> f : jdbc.queryForList("""
				SELECT al.nombre, CONCAT(COALESCE(p.codigo, '-'), ' > ', n.codigo, ' ', DATE(s.momento)) AS que
				FROM ascenso_grado s JOIN alumno_deporte ad ON ad.id = s.alumno_deporte_id
				JOIN alumno al ON al.id = ad.alumno_id JOIN grado n ON n.id = s.grado_nuevo_id
				LEFT JOIN grado p ON p.id = s.grado_anterior_id""")) {
			assertNull(filas.put((String) f.get("nombre"), (String) f.get("que")), "una por inscripción");
		}
		return filas;
	}

	private Map<String, String> porNombre(List<Map<String, Object>> filas, Function<Map<String, Object>, String> que) {
		Map<String, String> resultado = new TreeMap<>();
		filas.forEach(f -> resultado.put(jdbc.queryForObject("SELECT nombre FROM alumno WHERE id = ?", String.class,
				f.get("alumno_id")), que.apply(f)));
		return resultado;
	}

	private Map<String, Long> totales(Escuela e) {
		return precheckAntes.get(2).stream().filter(f -> numero(f, "organizacion_id") == e.org)
				.collect(Collectors.toMap(f -> (String) f.get("motivo"), f -> numero(f, "inscripciones")));
	}

	private List<Map<String, Object>> esquemaAnterior() {
		return jdbc.queryForList("""
				SELECT TABLE_NAME, COLUMN_NAME, ORDINAL_POSITION, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, EXTRA
				FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
				  AND TABLE_NAME NOT IN ('flyway_schema_history', 'ascenso_grado', 'celebracion_vista')
				ORDER BY TABLE_NAME, ORDINAL_POSITION""");
	}

	private int cuenta(String sql) {
		return jdbc.queryForObject(sql, Integer.class);
	}

	private static long numero(Map<String, Object> fila, String columna) {
		return ((Number) fila.get(columna)).longValue();
	}

	private static List<String> bloques(String sql) {
		List<String> bloques = new ArrayList<>();
		String texto = sql.replace("\r\n", "\n");
		for (int desde = texto.indexOf(INICIO); desde >= 0; desde = texto.indexOf(INICIO, desde + 1)) {
			bloques.add(texto.substring(desde, texto.indexOf(FIN, desde)));
		}
		return bloques;
	}

	private static String doc(String nombre) throws IOException {
		Path desdeModulo = Path.of("..", "docs", "multi-escuela", nombre);
		return Files.readString(Files.exists(desdeModulo) ? desdeModulo : Path.of("docs", "multi-escuela", nombre),
				StandardCharsets.UTF_8);
	}

	private static String precheckEnElServidor() throws Exception {
		MYSQL.copyFileToContainer(Transferable.of(doc(PRECHECK)), "/tmp/" + PRECHECK);
		ExecResult r = MYSQL.execInContainer("sh", "-c", "mysql -t -h 127.0.0.1 -uroot -p" + MYSQL.getPassword() + " "
				+ ESQUEMA + " < /tmp/" + PRECHECK);
		assertEquals(0, r.getExitCode(), r.getStderr());
		return r.getStdout();
	}

	private static Flyway flyway(DataSource fuente, String objetivo) {
		return Flyway.configure().dataSource(fuente).locations("classpath:db/migration")
				.placeholders(Map.of(ContraccionCatalogoMigracionIntegrationTest.PERMITIR_CON_V27, "true")).target(objetivo)
				.load();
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
