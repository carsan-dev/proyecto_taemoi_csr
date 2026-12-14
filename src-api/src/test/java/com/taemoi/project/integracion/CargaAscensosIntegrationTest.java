package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.images.builder.Transferable;

/**
 * Carga inicial de las subidas de cinturón desde el 30/11/2026, que se pasa a mano después de desplegar V32_22:
 * {@code carga-ascensos-lista.sql} (solo lectura) y {@code carga-ascensos.sql}. Se ejecutan como en producción, por la
 * entrada del cliente {@code mysql} del servidor, y con usuarios sin más permisos que los que necesitan. Sobre una base en
 * V32_22 con dos escuelas propias del test: cada alumno es un caso (su nombre dice cuál) con los mismos rastros que deja la
 * aplicación. Datos inventados.
 */
@Tag("migracion")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class CargaAscensosIntegrationTest extends DatosDeAscensos {

	private static final String ESQUEMA = "taemoi_carga_ascensos_it";
	private static final String LISTA = "carga-ascensos-lista.sql";
	private static final String CARGA = "carga-ascensos.sql";
	private static final String PLAN = "celebraciones-area-familias-plan.md";
	private static final String INICIO = "-- >>> bloque comun\n";
	private static final String FIN = "-- <<< bloque comun\n";
	/** El usuario de la aplicación tiene más permisos: basta con estos. */
	private static final String LECTOR = "lector_ascensos";
	private static final String ESCRITOR = "escritor_ascensos";

	private static final String BORRADAS = " SELECT ROW_COUNT() AS borradas;";
	private static final String BORRAR_UNAS = "DELETE FROM ascenso_grado WHERE carga_inicial = TRUE AND alumno_deporte_id IN (12, 15);"
			+ BORRADAS;
	private static final String BORRAR_TODAS = "DELETE FROM ascenso_grado WHERE carga_inicial = TRUE;" + BORRADAS;

	private Escuela b;
	private final Map<String, Ficha> fichas = new TreeMap<>();

	@BeforeAll
	void preparar() {
		dataSource = recrear(ESQUEMA);
		jdbc = new JdbcTemplate(dataSource);
		flyway(dataSource, "32.22").migrate();
		a = escuela("it-carga-a");
		b = escuela("it-carga-b");
		sembrar();
		sembrarDialogo();
		sembrarRevision();
		sembrarRaros();
		for (String usuario : List.of(LECTOR, ESCRITOR)) {
			jdbc.execute("DROP USER IF EXISTS '" + usuario + "'@'%'");
			jdbc.execute("CREATE USER '" + usuario + "'@'%' IDENTIFIED BY 'x'");
			jdbc.execute("GRANT SELECT ON " + ESQUEMA + ".* TO '" + usuario + "'@'%'");
		}
		jdbc.execute("GRANT INSERT, DELETE ON " + ESQUEMA + ".ascenso_grado TO '" + ESCRITOR + "'@'%'");
	}

	@BeforeEach
	void vaciar() {
		jdbc.update("DELETE FROM ascenso_grado");
	}

	@Override
	Ficha ficha(Escuela e, String nombre, String nacimiento, String grado, String fechaGrado) {
		Ficha f = super.ficha(e, nombre, nacimiento, grado, fechaGrado);
		assertNull(fichas.put(nombre, f), "un caso por nombre");
		return f;
	}

	/** Un menor de la escuela A. */
	private Ficha caso(String nombre, String grado, String fechaGrado) {
		return ficha(a, nombre, MENOR, grado, fechaGrado);
	}

	private void rayasACero(Ficha f, String de, String hasta, String momento) {
		apunte(f.escuela(), "RALLAS A_CERO_POR_GRADO", f, momento, "gradoAnterior=#" + f.escuela().grados().get(de)
				+ " gradoNuevo=#" + f.escuela().grados().get(hasta));
	}

	private void asignadoEn(Ficha f, String fecha) {
		assertEquals(1, jdbc.update("UPDATE producto_alumno SET fecha_asignacion = ? WHERE alumno_deporte_id = ?", fecha,
				f.inscripcion()));
	}

	// ------------------------------------------------------------------ casos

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
				"gradoActual=#" + a.grados().get("BLANCO") + " gradoSiguiente=#" + a.grados().get("AMARILLO") + " cargo=#1");
		cargoDePase(pase, "AMARILLO", "2026-12-06 10:00:00", true);
		cargoDePase(ficha(a, "CARGO", MENOR, "NARANJA", "2026-12-06"), "NARANJA", "2026-12-06 11:00:00", true);
		cargoDePase(ficha(a, "CARGO SIN PAGAR", MENOR, "NARANJA", "2026-12-06"), "NARANJA", null, false);
		cargoDePase(ficha(a, "CARGO SIN ANTERIOR", YA_ADULTO, "AMARILLO", "2026-12-06"), "AMARILLO", "2026-12-06 12:00:00", true);
		cargoDePase(ficha(a, "CARGO DE OTRO DIA", MENOR, "NARANJA", "2026-12-04"), "NARANJA", "2026-12-07 12:00:00", true);

		// ---- un producto sin grado_id: la aplicación lo concede por su nombre. Solo el nombre exacto es seguro
		cargoConConcepto(ficha(a, "CARGO POR NOMBRE", MENOR, "NARANJA", "2026-12-06"), "Examen Naranja - Taekwondo",
				"2026-12-06 13:00:00");
		cargoConConcepto(ficha(a, "CARGO SIN GRADO", MENOR, "NARANJA", "2026-12-06"), "DERECHO DE EXAMEN NARANJA ESPECIAL",
				"2026-12-06 13:00:00");

		// ---- cobros que no suben: el examen del siguiente cinturón, aún sin cerrar, y el de junio deshecho y repetido
		Ficha sinCerrar = ficha(a, "EXAMEN PAGADO SIN CERRAR", MENOR, "AMARILLO", "2026-12-04");
		gradoEnLaFicha(sinCerrar, "BLANCO", "2026-03-01 09:00:00", 200);
		cargoDePase(sinCerrar, "NARANJA", "2026-12-04 10:00:00", true);
		Ficha repetido = ficha(a, "VUELTO A COBRAR", MENOR, "NARANJA", "2026-12-06");
		cargoDePase(repetido, "NARANJA", "2026-12-06 10:00:00", true);
		cobro(repetido, "2026-06-10 10:00:00", "ANULADO");
		cobro(repetido, "2026-12-06 10:00:00", "ACTIVO");
		Ficha enConvocatoria = ficha(a, "COBRADO EN LA CONVOCATORIA", MENOR, "NARANJA", "2026-12-06");
		cargoDePase(enConvocatoria, "NARANJA", "2026-12-06 10:00:00", true);
		cobro(enConvocatoria, "2026-12-06 10:00:00", "ACTIVO");
		jdbc.update("UPDATE cobro SET origen = 'CONVOCATORIA' WHERE alumno_id = ?", enConvocatoria.alumno());

		// ---- a mano: con rayas (exacto), con historial, y solo el cambio (se deduce y se marca para revisar)
		Ficha rayas = ficha(a, "A MANO CON RAYAS", MENOR, "NARANJA", "2026-12-07");
		apunte(a, "RALLAS A_CERO_POR_GRADO", rayas, "2026-12-07 09:00:00",
				"gradoAnterior=#" + a.grados().get("AMARILLO") + " gradoNuevo=#" + a.grados().get("NARANJA"));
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
		cargoDePase(ficha(a, "DIA 30", MENOR, "NARANJA", "2026-11-30"), "NARANJA", "2026-11-30 10:00:00", true);
		gradoEnLaFicha(ficha(a, "FUTURA", MENOR, "NARANJA", "2099-01-01"), "NARANJA", "2026-12-02 09:00:00", 200);

		// ---- altas
		fechasDeAlta(ficha(a, "ALTA RECIENTE", MENOR, "NARANJA", "2026-12-03"), "2026-12-03", "2026-12-03");
		fechasDeAlta(ficha(a, "IMPORTADO", MENOR, "NARANJA", "2026-12-04"), "2026-12-04", "2020-01-01");
		ficha(a, "SIN RASTRO", MENOR, "NARANJA", "2026-12-04");

		// ---- el resto de exclusiones
		aMano("INICIAL", MENOR, "BLANCO", "2026-12-04");
		Ficha inactiva = aMano("INACTIVA", MENOR, "NARANJA", "2026-12-04");
		jdbc.update("UPDATE alumno_deporte SET activo = FALSE WHERE id = ?", inactiva.inscripcion());
		Ficha anonimizado = aMano("ANONIMIZADO", MENOR, "NARANJA", "2026-12-04");
		jdbc.update("UPDATE alumno SET anonimizado_en = NOW() WHERE id = ?", anonimizado.alumno());

		// ---- fecha corregida a mano: solo la fecha, el formulario entero con el mismo grado, y con rayas que siguen
		fechaEnLaFicha(ficha(a, "SOLO FECHA", MENOR, "NARANJA", "2026-12-04"), "2026-12-04 09:00:00");
		apunte(a, "PROFESOR FECHA_GRADO_CAMBIADA", ficha(a, "FECHA DEL PROFESOR", MENOR, "NARANJA", "2026-12-04"),
				"2026-12-04 09:00:00", "apto=NO");
		Ficha mismoGrado = ficha(a, "MISMO GRADO", MENOR, "NARANJA", "2026-12-04");
		gradoEnLaFicha(mismoGrado, "AMARILLO_NARANJA", "2026-01-10 09:00:00", 200);
		gradoEnLaFicha(mismoGrado, "NARANJA", "2026-06-10 09:00:00", 200);
		gradoEnLaFicha(mismoGrado, "NARANJA", "2026-12-04 09:00:00", 200);
		fechaEnLaFicha(mismoGrado, "2026-12-04 09:00:01");
		// Subió en junio en una convocatoria que se borró después: lo último que consta es el grado de antes.
		Ficha borrada = ficha(a, "CONVOCATORIA BORRADA", MENOR, "NARANJA", "2026-12-04");
		gradoEnLaFicha(borrada, "AMARILLO", "2026-03-01 09:00:00", 200);
		fechaEnLaFicha(borrada, "2026-12-04 09:00:00");
		Ficha formulario = ficha(a, "CONVOCATORIA BORRADA, FORMULARIO", MENOR, "NARANJA", "2026-12-04");
		gradoEnLaFicha(formulario, "AMARILLO", "2026-03-01 09:00:00", 200);
		gradoEnLaFicha(formulario, "NARANJA", "2026-12-04 09:00:00", 200);
		fechaEnLaFicha(formulario, "2026-12-04 09:00:01");
		Ficha conRayas = aMano("CONSERVA RAYAS", MENOR, "NARANJA", "2026-12-04");
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 4 WHERE id = ?", conRayas.inscripcion());
		Ficha rayasDespues = aMano("RAYAS DESPUES", MENOR, "NARANJA", "2026-12-04");
		apunte(a, "RALLAS PASO", rayasDespues, "2026-12-09 18:00:00", "paso=1 medias=1");
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 1 WHERE id = ?", rayasDespues.inscripcion());

		// ---- correcciones: bajada, y subida de más corregida al cinturón intermedio
		Ficha bajada = ficha(a, "BAJADA", MENOR, "AMARILLO", "2026-12-04");
		gradoEnLaFicha(bajada, "NARANJA", "2026-12-04 09:00:00", 200);
		gradoEnLaFicha(bajada, "AMARILLO", "2026-12-04 09:05:00", 200);
		Ficha corregida = ficha(a, "CORREGIDA AL INTERMEDIO", MENOR, "AMARILLO_NARANJA", "2026-12-04");
		gradoEnLaFicha(corregida, "AMARILLO", "2026-03-04 09:00:00", 200);
		gradoEnLaFicha(corregida, "ROJO", "2026-12-04 09:00:00", 200);
		gradoEnLaFicha(corregida, "AMARILLO_NARANJA", "2026-12-04 09:05:00", 200);

		Ficha corregidaConRayas = ficha(a, "CORREGIDA CON RAYAS", MENOR, "AMARILLO_NARANJA", "2026-12-04");
		apunte(a, "RALLAS A_CERO_POR_GRADO", corregidaConRayas, "2026-12-04 09:00:00",
				"gradoAnterior=#" + a.grados().get("AMARILLO") + " gradoNuevo=#" + a.grados().get("ROJO"));
		gradoEnLaFicha(corregidaConRayas, "AMARILLO_NARANJA", "2026-12-04 09:05:00", 200);
		// El registro de rayas también anota las bajadas: esta no es una subida desde amarillo.
		Ficha bajadaConRayas = ficha(a, "BAJADA CON RAYAS", MENOR, "NARANJA", "2026-12-04");
		gradoEnLaFicha(bajadaConRayas, "AMARILLO", "2026-03-04 09:00:00", 200);
		apunte(a, "RALLAS A_CERO_POR_GRADO", bajadaConRayas, "2026-12-04 09:00:00",
				"gradoAnterior=#" + a.grados().get("ROJO") + " gradoNuevo=#" + a.grados().get("NARANJA"));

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

	/** El diálogo «Actualizar grado» guardaba el grado nuevo con la fecha del anterior. */
	private void sembrarDialogo() {
		// ---- con rayas: consta de qué grado a cuál
		Ficha conRayas = caso("DIALOGO CON RAYAS", "NARANJA", "2025-06-10");
		rayasACero(conRayas, "AMARILLO", "NARANJA", "2026-12-05 10:00:00");
		gradoEnLaFicha(conRayas, "NARANJA", "2026-12-05 10:00:01", 200);
		fechaEnLaFicha(conRayas, "2026-12-05 10:00:02");
		Ficha delAlta = caso("DIALOGO CON LA FECHA DEL ALTA", "AMARILLO", "2023-09-01");
		rayasACero(delAlta, "BLANCO", "AMARILLO", "2026-12-05 10:00:00");
		Ficha altaYSubida = caso("ALTA EN LA VENTANA Y SUBIDA", "AMARILLO", "2026-12-03");
		fechasDeAlta(altaYSubida, "2026-12-03", "2026-12-03");
		rayasACero(altaYSubida, "BLANCO", "AMARILLO", "2026-12-08 10:00:00");
		Ficha sinFecha = caso("DIALOGO SIN FECHA DE GRADO", "NARANJA", null);
		rayasACero(sinFecha, "AMARILLO", "NARANJA", "2026-12-05 10:00:00");
		Ficha corregida = caso("DIALOGO CORREGIDO AL INTERMEDIO", "AMARILLO_NARANJA", "2025-06-10");
		rayasACero(corregida, "AMARILLO", "ROJO", "2026-12-04 09:00:00");
		gradoEnLaFicha(corregida, "AMARILLO_NARANJA", "2026-12-04 09:05:00", 200);
		rayasACero(caso("DIALOGO EL DIA 29", "NARANJA", "2025-06-10"), "AMARILLO", "NARANJA", "2026-11-29 22:00:00");

		// ---- sin rayas: solo el envío, que también se hace sin cambiar el grado
		gradoEnLaFicha(caso("DIALOGO SIN RAYAS", "NARANJA", "2025-06-10"), "NARANJA", "2026-12-05 10:00:00", 200);
		Ficha historial = caso("DIALOGO CON HISTORIAL", "NARANJA", "2025-06-10");
		gradoEnLaFicha(historial, "AMARILLO", "2026-03-01 09:00:00", 200);
		gradoEnLaFicha(historial, "NARANJA", "2026-12-05 10:00:00", 200);
		Ficha paseDespues = caso("PASE DESPUES DEL DIALOGO", "NARANJA", "2025-06-10");
		gradoEnLaFicha(paseDespues, "NARANJA", "2026-12-05 10:00:00", 200);
		apunte(a, "PROFESOR PASE_EXAMEN", paseDespues, "2026-12-09 18:00:00", "gradoActual=#" + a.grados().get("NARANJA"));
		Ficha pagoEnJunio = caso("PAGO EN JUNIO Y DIALOGO", "NARANJA", "2025-06-10");
		cargoDePase(pagoEnJunio, "NARANJA", "2026-06-10 10:00:00", true);
		gradoEnLaFicha(pagoEnJunio, "NARANJA", "2026-12-05 10:00:00", 200);
		Ficha altaYDialogo = caso("ALTA EN LA VENTANA Y DIALOGO", "AMARILLO", "2026-12-03");
		fechasDeAlta(altaYDialogo, "2026-12-03", "2026-12-03");
		gradoEnLaFicha(altaYDialogo, "AMARILLO", "2026-12-08 10:00:00", 200);

		// ---- se sabe que ya tenía ese grado
		Ficha enviadoEnJunio = caso("DIALOGO MISMO GRADO", "NARANJA", "2025-06-10");
		gradoEnLaFicha(enviadoEnJunio, "NARANJA", "2026-06-10 09:00:00", 200);
		gradoEnLaFicha(enviadoEnJunio, "NARANJA", "2026-12-05 10:00:00", 200);
		Ficha conservaRayas = caso("DIALOGO CONSERVA RAYAS", "NARANJA", "2025-06-10");
		gradoEnLaFicha(conservaRayas, "AMARILLO", "2026-03-01 09:00:00", 200);
		gradoEnLaFicha(conservaRayas, "NARANJA", "2026-12-05 10:00:00", 200);
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 4 WHERE id = ?", conservaRayas.inscripcion());
		Ficha paseAntes = caso("PASE ANTES DEL DIALOGO", "NARANJA", "2025-06-10");
		apunte(a, "PROFESOR PASE_EXAMEN", paseAntes, "2026-12-02 18:00:00", "gradoActual=#" + a.grados().get("NARANJA"));
		gradoEnLaFicha(paseAntes, "NARANJA", "2026-12-05 10:00:00", 200);

		// ---- bajadas, el primer grado y el mismo día del alta
		rayasACero(caso("DIALOGO BAJADA", "NARANJA", "2025-06-10"), "ROJO", "NARANJA", "2026-12-05 10:00:00");
		Ficha deshecha = caso("DIALOGO SUBIDA DESHECHA", "AMARILLO", "2025-06-10");
		rayasACero(deshecha, "AMARILLO", "ROJO", "2026-12-05 10:00:00");
		gradoEnLaFicha(deshecha, "AMARILLO", "2026-12-05 10:05:00", 200);
		gradoEnLaFicha(caso("DIALOGO PRIMER GRADO", "BLANCO", "2025-06-10"), "BLANCO", "2026-12-05 10:00:00", 200);
		Ficha mismoDia = caso("ALTA CORREGIDA EL MISMO DIA", "NARANJA", "2026-12-03");
		fechasDeAlta(mismoDia, "2026-12-03", "2026-12-03");
		gradoEnLaFicha(mismoDia, "NARANJA", "2026-12-03 18:00:00", 200);

		// ---- no son un suceso suyo: otro grado, rechazada, antes del 30/11, solo la fecha, y el apunte de otra escuela
		gradoEnLaFicha(caso("DIALOGO OTRO GRADO", "NARANJA", "2025-06-10"), "ROJO", "2026-12-05 10:00:00", 200);
		gradoEnLaFicha(caso("DIALOGO RECHAZADO", "NARANJA", "2025-06-10"), "NARANJA", "2026-12-05 10:00:00", 400);
		gradoEnLaFicha(caso("DIALOGO EN NOVIEMBRE", "NARANJA", "2025-06-10"), "NARANJA", "2026-11-29 10:00:00", 200);
		fechaEnLaFicha(caso("DIALOGO SOLO FECHA", "NARANJA", "2025-06-10"), "2026-12-05 10:00:00");
		apunte(b, "RALLAS A_CERO_POR_GRADO", caso("APUNTE DE OTRA ESCUELA", "NARANJA", "2025-06-10"), "2026-12-05 10:00:00",
				"gradoAnterior=#" + a.grados().get("AMARILLO") + " gradoNuevo=#" + a.grados().get("NARANJA"));
	}

	/** Deudas, cierres repetidos y rebotes, y las confirmadas que no deben perderse. */
	private void sembrarRevision() {
		Ficha deuda = caso("DEUDA DEL GRADO ACTUAL", "NARANJA", "2026-12-06");
		cargoDePase(deuda, "NARANJA", "2026-12-06 10:00:00", true);
		asignadoEn(deuda, "2025-12-31 23:59:59");
		Ficha deudaInferior = caso("DEUDA DE GRADO INFERIOR", "AMARILLO", "2026-12-06");
		cargoDePase(deudaInferior, "AMARILLO", "2026-12-06 10:00:00", true);
		asignadoEn(deudaInferior, "2025-06-01 10:00:00");
		Ficha deEnero = caso("CARGO ASIGNADO EN ENERO", "NARANJA", "2026-12-06");
		cargoDePase(deEnero, "NARANJA", "2026-12-06 10:00:00", true);
		asignadoEn(deEnero, "2026-01-01 00:00:00");
		// Cobrado en septiembre, antes de que existiera la tabla cobro (V31_5, 19/10): no dejó fila. Al deshacerlo y volver a
		// cobrarlo, la única fila es la de hoy, con la fecha de grado de hoy y el mismo grado.
		Ficha sinFilaEnCobro = caso("COBRADO SIN FILA Y VUELTO A COBRAR", "NARANJA", "2026-12-06");
		cargoDePase(sinFilaEnCobro, "NARANJA", "2026-12-06 10:00:00", true);
		asignadoEn(sinFilaEnCobro, "2026-09-15 10:00:00");
		cobro(sinFilaEnCobro, "2026-12-06 10:00:00", "ACTIVO");
		Ficha elDia19 = caso("CARGO ASIGNADO EL 19 DE OCTUBRE", "NARANJA", "2026-12-06");
		cargoDePase(elDia19, "NARANJA", "2026-12-06 10:00:00", true);
		asignadoEn(elDia19, "2026-10-19 23:59:59");
		Ficha elDia20 = caso("CARGO ASIGNADO EL 20 DE OCTUBRE", "NARANJA", "2026-12-06");
		cargoDePase(elDia20, "NARANJA", "2026-12-06 10:00:00", true);
		asignadoEn(elDia20, "2026-10-20 00:00:00");
		Ficha deudaConCierre = caso("DEUDA CON CIERRE DE OCTUBRE", "NARANJA", "2026-12-06");
		long octubre = convocatoria(a, "2026-10-10");
		inscrito(octubre, deudaConCierre, true, "AMARILLO", "NARANJA");
		cierre(a, octubre, "2026-10-10 20:00:00");
		cargoDePase(deudaConCierre, "NARANJA", "2026-12-06 10:00:00", true);
		Ficha noviembre = caso("A MANO EN NOVIEMBRE Y PAGA", "NARANJA", "2026-12-06");
		gradoEnLaFicha(noviembre, "NARANJA", "2026-11-20 10:00:00", 200);
		cargoDePase(noviembre, "NARANJA", "2026-12-06 10:00:00", true);

		// ---- cierre repetido: vale el primero
		Ficha repetido = caso("CIERRE REPETIDO DESDE NOVIEMBRE", "NARANJA", "2026-12-05");
		long cerradaAntes = convocatoria(a, "2026-11-25");
		inscrito(cerradaAntes, repetido, true, "AMARILLO", "NARANJA");
		cierre(a, cerradaAntes, "2026-11-25 20:00:00");
		cierre(a, cerradaAntes, "2026-12-05 20:00:00");
		gradoEnLaFicha(repetido, "NARANJA", "2026-12-05 20:10:00", 200);
		Ficha repetidoDentro = caso("CIERRE REPETIDO EN DICIEMBRE", "NARANJA", "2026-12-08");
		long cerradaDentro = convocatoria(a, "2026-12-01");
		inscrito(cerradaDentro, repetidoDentro, true, "AMARILLO", "NARANJA");
		cierre(a, cerradaDentro, "2026-12-01 20:00:00");
		cierre(a, cerradaDentro, "2026-12-08 20:00:00");

		Ficha rebote = caso("REBOTE", "NARANJA", "2026-12-05");
		rayasACero(rebote, "NARANJA", "AMARILLO", "2026-12-05 10:00:00");
		gradoEnLaFicha(rebote, "AMARILLO", "2026-12-05 10:00:01", 200);
		gradoEnLaFicha(rebote, "NARANJA", "2026-12-05 10:01:00", 200);
		long diciembre = convocatoria(a, "2026-12-05");
		Ficha suspenso = caso("SUSPENSO", "AMARILLO", "2026-12-05");
		inscrito(diciembre, suspenso, true, "AMARILLO", "NARANJA");
		gradoEnLaFicha(suspenso, "AMARILLO", "2026-12-05 20:10:00", 200);

		// ---- confirmadas que no deben perderse
		Ficha cierreConRayas = caso("CIERRE CON RAYAS Y FECHA CORREGIDA", "NARANJA", "2026-12-04");
		inscrito(diciembre, cierreConRayas, true, "AMARILLO", "NARANJA");
		rayasACero(cierreConRayas, "AMARILLO", "NARANJA", "2026-12-05 19:59:59");
		fechaEnLaFicha(cierreConRayas, "2026-12-06 09:00:00");
		cierre(a, diciembre, "2026-12-05 20:00:00");
		Ficha tesoreria = caso("COBRO EN TESORERIA", "NARANJA", "2026-12-06");
		cargoDePase(tesoreria, "NARANJA", "2026-12-06 10:00:00", true);
		cobro(tesoreria, "2026-12-06 10:00:00", "ACTIVO");
		Ficha guardarDespues = caso("RAYAS Y GUARDAR DESPUES", "NARANJA", "2026-12-08");
		rayasACero(guardarDespues, "AMARILLO", "NARANJA", "2026-12-07 09:00:00");
		gradoEnLaFicha(guardarDespues, "NARANJA", "2026-12-07 09:00:01", 200);
		gradoEnLaFicha(guardarDespues, "NARANJA", "2026-12-08 09:00:00", 200);
		Ficha dosSubidas = caso("DOS SUBIDAS", "NARANJA", "2026-12-08");
		rayasACero(dosSubidas, "BLANCO", "AMARILLO", "2026-12-02 09:00:00");
		rayasACero(dosSubidas, "AMARILLO", "NARANJA", "2026-12-08 09:00:00");

		Ficha pagoAnterior = caso("COBRADO CON FECHA DE PAGO ANTERIOR", "NARANJA", "2026-12-06");
		cargoDePase(pagoAnterior, "NARANJA", "2026-11-20 10:00:00", true);
		cobro(pagoAnterior, "2026-12-06 10:00:00", "ACTIVO");
		jdbc.update("UPDATE cobro SET fecha_cobro = '2026-11-20 10:00:00' WHERE alumno_id = ?", pagoAnterior.alumno());
	}

	/** Registros y datos que la aplicación no escribe así: no cargan nada ni hacen fallar la carga. */
	private void sembrarRaros() {
		Ficha rara = caso("AUDITORIA RARA", "NARANJA", "2026-12-06");
		for (String cuerpo : new String[] { null, "", "null", "[1,2]", "\"x\"", "{\"nuevoGrado\":null}",
				"{\"nuevoGrado\":{\"a\":1}}", "{\"nuevoGrado\":[\"NARANJA\"]}", "{\"nuevoGrado\":12345678901234567890123}",
				"{\"nuevoGrado\":\"🥋 ñ\"}", "{\"nuevoGrado\":\"" + "X".repeat(11000) + "\"}",
				"[payload omitted: datos de salud]", "{\"nuevoGrado\":\"NO_EXISTE\"}",
				"{\"nuevoGrado\":" + "[".repeat(150) + "]".repeat(150) + "}",
				"{\"nuevoGrado\":" + "{\"a\":".repeat(150) + "1" + "}".repeat(150) + "}" }) {
			peticion(a, rutaFicha(rara, "grado"), cuerpo, "2026-12-06 09:00:00", 200);
		}
		peticion(a, "/api/convocatorias/" + "9".repeat(30) + "/actualizar-grados", "", "2026-12-06 09:00:00", 200);
		peticion(a, "/api/convocatorias/ñ🥋/actualizar-grados", "", "2026-12-06 09:00:00", 200);
		peticion(a, "/api/alumnos/" + "9".repeat(480) + "/grado", "{}", "2026-12-06 09:00:00", 200);
		for (String detalle : new String[] { "gradoAnterior=NINGUNO gradoNuevo=#999999999", "gradoAnterior=#", "",
				"gradoAnterior=#" + "9".repeat(26) + " gradoNuevo=#" + "9".repeat(26),
				"gradoAnterior=#" + b.grados().get("AMARILLO") + " gradoNuevo=#" + b.grados().get("NARANJA") }) {
			apunte(a, "RALLAS A_CERO_POR_GRADO", rara, "2026-12-06 09:00:00", detalle);
		}
		jdbc.update("""
				INSERT INTO auditoria_evento (organizacion_id, fecha_evento, accion, metodo_http, endpoint, modulo, estado_http,
				  payload_truncado, resumen) VALUES (?, '2026-12-06 09:00:00', 'UPDATE', 'PUT', '/api/x', 'rallas', 200, 0,
				  CONCAT('RALLAS A_CERO_POR_GRADO alumno=#1 alumnoDeporte=#', REPEAT('9', 26), ' gradoAnterior=#1 gradoNuevo=#2'))""",
				a.org());

		Ficha sinOrden = caso("GRADO SIN ORDEN", "NARANJA", "2026-12-06");
		jdbc.update("""
				INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden, color_1, aplica_a, deporte_grado_id)
				SELECT g.organizacion_id, g.sistema_grados_id, 'RARO', 'RARO', NULL, '#FFFFFF', 'TODOS', dg.id
				FROM grado g JOIN deporte_grado dg ON dg.codigo = 'VERDE'
				JOIN deporte d ON d.id = dg.deporte_id AND d.codigo = 'TAEKWONDO' WHERE g.id = ?""",
				a.grados().get("NARANJA"));
		jdbc.update("UPDATE alumno_deporte SET grado_id = (SELECT id FROM grado WHERE codigo = 'RARO') WHERE id = ?",
				sinOrden.inscripcion());
		fechasDeAlta(caso("SIN FECHAS DE ALTA", "NARANJA", "2026-12-06"), null, null);

		long convocatoria = convocatoria(a, "2026-12-06");
		inscrito(convocatoria, caso("CONVOCATORIA SIN GRADOS", "NARANJA", "2026-12-06"), true, null, null);
		inscrito(convocatoria, caso("CONVOCATORIA CON GRADOS QUE NO EXISTEN", "NARANJA", "2026-12-06"), false,
				"ZZZ🥋", "ÑÑÑ");
		cierre(a, convocatoria, "2026-12-06 20:00:00");

		int i = 0;
		for (String concepto : new String[] { " - ", "X - ", " - - - ", "🥋 - 🥋", "%_% - _",
				"E".repeat(255), "EXAMEN NARANJA - KICK - BOXING", "EXAMEN NARANJA - ", "examén naranja - Taekwondo" }) {
			cargoConConcepto(caso("CONCEPTO " + (++i), "NARANJA", "2026-12-06"), concepto, "2026-12-06 10:00:00");
		}
		Ficha sinProducto = caso("SIN PRODUCTO NI CONCEPTO", "NARANJA", "2026-12-06");
		cargoDePase(sinProducto, "NARANJA", "2026-12-06 10:00:00", true);
		jdbc.update("UPDATE producto_alumno SET producto_id = NULL, concepto = NULL WHERE alumno_id = ?",
				sinProducto.alumno());
		// Otro producto con el mismo nombre y otro grado: vale el primero.
		jdbc.update("""
				INSERT INTO producto (concepto, precio, codigo, tipo, grado_id, organizacion_id)
				VALUES ('EXAMEN NARANJA', 20, 'DUP', 'EXAMEN', ?, ?)""", a.grados().get("ROJO"), a.org());
		Ficha varios = caso("VARIOS CARGOS Y COBROS", "NARANJA", "2026-12-06");
		for (String grado : List.of("NARANJA", "NARANJA", "AMARILLO")) {
			cargoDePase(varios, grado, "2026-12-06 10:00:00", true);
		}
		cobro(varios, "2026-12-06 10:00:00", "ANULADO");
		cobro(varios, "2026-12-06 10:00:00", "ACTIVO");
		rayasACero(varios, "AMARILLO", "NARANJA", "2026-12-06 10:00:00");
		rayasACero(varios, "AMARILLO", "NARANJA", "2026-12-06 10:00:00");
	}

	// ------------------------------------------------------------------ lo que se espera

	/** Las confirmadas: grado anterior, grado nuevo, día y prueba. */
	private static Map<String, String> confirmadas() {
		Map<String, String> m = new TreeMap<>();
		m.put("EXAMEN", "AMARILLO > AMARILLO_NARANJA 2026-12-05 CONVOCATORIA");
		m.put("EXAMEN SIN ENLACE", "AMARILLO > NARANJA 2026-12-05 CONVOCATORIA");
		m.put("EXAMEN EN B", "BLANCO_AMARILLO > AMARILLO 2026-12-05 CONVOCATORIA");
		m.put("PASE", "BLANCO > AMARILLO 2026-12-06 CARGO");
		m.put("CARGO", "AMARILLO_NARANJA > NARANJA 2026-12-06 CARGO");
		m.put("CARGO SIN ANTERIOR", "- > AMARILLO 2026-12-06 CARGO");
		m.put("CARGO POR NOMBRE", "AMARILLO_NARANJA > NARANJA 2026-12-06 CARGO");
		m.put("DIA 30", "AMARILLO_NARANJA > NARANJA 2026-11-30 CARGO");
		m.put("A MANO CON RAYAS", "AMARILLO > NARANJA 2026-12-07 RALLAS");
		m.put("CORREGIDA CON RAYAS", "AMARILLO > AMARILLO_NARANJA 2026-12-04 RALLAS");
		// El diálogo guardaba la fecha de antes: el día es el del registro.
		m.put("DIALOGO CON RAYAS", "AMARILLO > NARANJA 2026-12-05 RALLAS");
		m.put("DIALOGO CON LA FECHA DEL ALTA", "BLANCO > AMARILLO 2026-12-05 RALLAS");
		m.put("ALTA EN LA VENTANA Y SUBIDA", "BLANCO > AMARILLO 2026-12-08 RALLAS");
		m.put("DIALOGO SIN FECHA DE GRADO", "AMARILLO > NARANJA 2026-12-05 RALLAS");
		m.put("DIALOGO CORREGIDO AL INTERMEDIO", "AMARILLO > AMARILLO_NARANJA 2026-12-04 RALLAS");
		m.put("CARGO ASIGNADO EL 20 DE OCTUBRE", "AMARILLO_NARANJA > NARANJA 2026-12-06 CARGO");
		m.put("CIERRE REPETIDO EN DICIEMBRE", "AMARILLO > NARANJA 2026-12-01 CONVOCATORIA");
		m.put("CIERRE CON RAYAS Y FECHA CORREGIDA", "AMARILLO > NARANJA 2026-12-05 CONVOCATORIA");
		m.put("COBRO EN TESORERIA", "AMARILLO_NARANJA > NARANJA 2026-12-06 CARGO");
		m.put("RAYAS Y GUARDAR DESPUES", "AMARILLO > NARANJA 2026-12-07 RALLAS");
		m.put("DOS SUBIDAS", "AMARILLO > NARANJA 2026-12-08 RALLAS");
		m.put("CONCEPTO 8", "AMARILLO_NARANJA > NARANJA 2026-12-06 CARGO");
		m.put("CONCEPTO 9", "AMARILLO_NARANJA > NARANJA 2026-12-06 CARGO");
		return m;
	}

	private static Map<String, String> dudosas() {
		Map<String, List<String>> porMotivo = new LinkedHashMap<>();
		porMotivo.put("SOLO_FICHA", List.of("A MANO CON HISTORIAL", "A MANO SIN HISTORIAL", "SIN ANTERIOR", "SIN ANTERIOR DAN",
				"DEDUCIDO DE ADULTO", "RAYAS DESPUES", "CORREGIDA AL INTERMEDIO", "CONVOCATORIA BORRADA, FORMULARIO", "FUTURA",
				"ALTA EN LA VENTANA Y DIALOGO", "REBOTE"));
		porMotivo.put("FICHA_FECHA_ANTIGUA", List.of("DIA 29", "DIALOGO SIN RAYAS", "DIALOGO CON HISTORIAL",
				"PASE DESPUES DEL DIALOGO", "PAGO EN JUNIO Y DIALOGO"));
		porMotivo.put("SIN_RASTRO", List.of("SIN RASTRO", "CARGO SIN PAGAR", "RECHAZADA", "SIN JSON",
				"REGISTRO DE OTRA ESCUELA", "EXAMEN PAGADO SIN CERRAR", "COBRADO EN LA CONVOCATORIA", "AUDITORIA RARA",
				"SIN FECHAS DE ALTA", "CONVOCATORIA SIN GRADOS", "CONVOCATORIA CON GRADOS QUE NO EXISTEN", "CONCEPTO 1",
				"CONCEPTO 2", "CONCEPTO 3", "CONCEPTO 4", "CONCEPTO 5", "CONCEPTO 6", "SIN PRODUCTO NI CONCEPTO",
				"VARIOS CARGOS Y COBROS"));
		porMotivo.put("CARGO_SIN_GRADO", List.of("CARGO SIN GRADO", "CONCEPTO 7"));
		porMotivo.put("CARGO_NO_CUADRA", List.of("CARGO DE OTRO DIA"));
		porMotivo.put("CARGO_ANTIGUO", List.of("DEUDA DEL GRADO ACTUAL", "DEUDA DE GRADO INFERIOR",
				"CARGO ASIGNADO EN ENERO", "COBRADO SIN FILA Y VUELTO A COBRAR", "CARGO ASIGNADO EL 19 DE OCTUBRE"));
		porMotivo.put("RALLAS_NO_CUADRA", List.of("BAJADA CON RAYAS"));
		porMotivo.put("NO_SUBE", List.of("BAJADA", "SUSPENSO", "DIALOGO BAJADA", "DIALOGO SUBIDA DESHECHA"));
		porMotivo.put("FECHA_CORREGIDA", List.of("SOLO FECHA", "FECHA DEL PROFESOR", "MISMO GRADO", "CONSERVA RAYAS",
				"CONVOCATORIA BORRADA", "VUELTO A COBRAR", "DEUDA CON CIERRE DE OCTUBRE", "A MANO EN NOVIEMBRE Y PAGA",
				"CIERRE REPETIDO DESDE NOVIEMBRE", "COBRADO CON FECHA DE PAGO ANTERIOR"));
		Map<String, String> m = new TreeMap<>();
		porMotivo.forEach((motivo, nombres) -> nombres.forEach(n -> m.put(n, motivo)));
		return m;
	}

	private static final Map<String, Long> EXCLUIDAS = Map.of("ALTA", 3L, "ANONIMIZADO", 1L, "INACTIVA", 1L, "GRADO_INICIAL",
			2L, "SIN_ORDEN", 1L, "MISMO_GRADO", 3L);

	/** No son candidatas: ni fecha de grado en la ventana ni un suceso que acabe en su grado. */
	private static final Set<String> NI_SE_MIRAN = Set.of("DIALOGO OTRO GRADO", "DIALOGO RECHAZADO", "DIALOGO EN NOVIEMBRE",
			"DIALOGO SOLO FECHA", "APUNTE DE OTRA ESCUELA", "DIALOGO EL DIA 29");

	// ------------------------------------------------------------------ la lista

	@Test
	void laLista_confirmadasDudosasYTotales() throws Exception {
		List<List<Map<String, Object>>> lista = lista();
		assertEquals(3, lista.size());
		assertEquals(List.of("alumno_deporte_id", "alumno_id", "deporte", "grado_anterior", "grado_nuevo", "fecha", "prueba"),
				List.copyOf(lista.get(0).get(0).keySet()));
		assertEquals(List.of("alumno_deporte_id", "alumno_id", "deporte", "grado_anterior", "grado_nuevo", "fecha", "motivo"),
				List.copyOf(lista.get(1).get(0).keySet()));
		assertEquals(confirmadas(), porNombre(lista.get(0), f -> subida(f) + " " + f.get("prueba")));
		assertEquals(dudosas(), porNombre(lista.get(1), f -> (String) f.get("motivo")));
		for (List<Map<String, Object>> filas : lista.subList(0, 2)) {
			filas.forEach(f -> assertEquals(fichas.get(nombre(f)).alumno(), numero(f, "alumno_id")));
		}

		Map<String, String> subidas = porNombre(lista.get(1), CargaAscensosIntegrationTest::subida);
		assertEquals("AMARILLO > NARANJA 2026-12-07", subidas.get("A MANO CON HISTORIAL"));
		assertEquals("- > AMARILLO 2026-12-07", subidas.get("SIN ANTERIOR"));
		assertEquals("AMARILLO > NARANJA 2026-12-05", subidas.get("DIALOGO CON HISTORIAL"));
		assertEquals("AMARILLO_NARANJA > NARANJA 2026-12-05", subidas.get("DIALOGO SIN RAYAS"));

		Map<String, Long> totales = new TreeMap<>();
		lista.get(2).stream().filter(f -> numero(f, "organizacion_id") == a.org())
				.forEach(f -> totales.put(f.get("grupo") + " " + f.get("motivo"), numero(f, "inscripciones")));
		Map<String, Long> esperados = new TreeMap<>(Map.of("CONFIRMADA -", confirmadas().size() - 1L));
		dudosas().values().forEach(motivo -> esperados.merge("DUDOSA " + motivo, 1L, Long::sum));
		EXCLUIDAS.forEach((motivo, n) -> esperados.put("EXCLUIDA " + motivo, n));
		assertEquals(esperados, totales);
		assertEquals(fichas.size() - 1L - NI_SE_MIRAN.size(), totales.values().stream().mapToLong(n -> n).sum(),
				"todas las demás se cuentan una vez");
		assertEquals(List.of("CONFIRMADA"), deLaEscuela(b, lista.get(2), "grupo"));
		assertEquals(1L, numero(lista.get(2).stream().filter(f -> numero(f, "organizacion_id") == a.org()
				&& "CONFIRMADA".equals(f.get("grupo"))).findFirst().orElseThrow(), "sin_grado_anterior"));
	}

	/** Como la pasa el propietario, con un usuario que solo puede leer y sea cual sea el juego de caracteres del cliente. */
	@Test
	void laLista_conElClienteDelServidor() throws Exception {
		for (String juego : List.of("", "--default-character-set=latin1", "--default-character-set=utf8mb4")) {
			ExecResult r = mysql(LECTOR, juego, doc(LISTA));
			assertEquals(0, r.getExitCode(), r.getStderr());
			assertEquals(titulosDeLaLista(confirmadas().size(), dudosas().size()), apartados(tablas(r.getStdout())));
			List<List<Map<String, Object>>> tablas = sinApartados(tablas(r.getStdout()));
			assertEquals(3, tablas.size());
			assertEquals(confirmadas(), porNombre(tablas.get(0), f -> subida(f) + " " + f.get("prueba")));
			assertEquals(dudosas(), porNombre(tablas.get(1), f -> (String) f.get("motivo")));
		}
		assertEquals(0, cuenta("SELECT COUNT(*) FROM ascenso_grado"), "solo lectura");
	}

	/** {@code mysql} no dibuja nada si no hay filas: el título y el 0 dicen que no falta nada. */
	@Test
	void laLista_sinConfirmadas_loDice() throws Exception {
		cargar("", "");
		ExecResult r = mysql(LECTOR, "", doc(LISTA));
		assertEquals(0, r.getExitCode(), r.getStderr());
		assertEquals(titulosDeLaLista(0, dudosas().size()), apartados(tablas(r.getStdout())));
		assertEquals(2, sinApartados(tablas(r.getStdout())).size(), "solo dudosas y totales");
	}

	/** Las reglas son las mismas porque el texto es el mismo. */
	@Test
	void lasReglasSonIdenticasEnLosDosFicheros() throws IOException {
		List<String> enCarga = bloques(doc(CARGA));
		assertEquals(1, enCarga.size());
		assertTrue(enCarga.get(0).length() > 10_000);
		assertEquals(List.of(enCarga.get(0), enCarga.get(0), enCarga.get(0)), bloques(doc(LISTA)));
	}

	// ------------------------------------------------------------------ la carga

	@Test
	void laCarga_insertaLasConfirmadas_yRepetirlaNoCambiaNada() throws Exception {
		List<List<Map<String, Object>>> salida = cargar("", "");
		assertEquals(sinPrueba(confirmadas()), cargadas());
		assertEquals(sinPrueba(confirmadas()), porNombre(tabla(salida, "por"), CargaAscensosIntegrationTest::subida));
		assertEquals(Set.of("REGLAS"), tabla(salida, "por").stream().map(f -> f.get("por")).collect(Collectors.toSet()));
		assertEquals(totales(confirmadas().size(), 1, confirmadas().size(), 0), tabla(salida, "insertadas_ahora"));
		assertEquals(List.of("0) LISTAS: cuantos ids se han leido", "1) CARGADAS: las subidas que se acaban de guardar",
				"Filas en 1) CARGADAS: " + confirmadas().size(), "2) TUS LISTAS: que ha pasado con cada id que has puesto",
				"Filas en 2) TUS LISTAS: 0", "3) TOTALES: repetidas debe ser 0"), apartados(salida));
		assertEquals(0, cuenta("""
				SELECT COUNT(*) FROM ascenso_grado s JOIN alumno_deporte ad ON ad.id = s.alumno_deporte_id
				JOIN grado n ON n.id = s.grado_nuevo_id LEFT JOIN grado p ON p.id = s.grado_anterior_id
				WHERE s.organizacion_id <> ad.organizacion_id OR n.organizacion_id <> ad.organizacion_id OR n.id <> ad.grado_id
				   OR COALESCE(p.organizacion_id, ad.organizacion_id) <> ad.organizacion_id OR p.orden >= n.orden
				   OR s.carga_inicial = FALSE OR s.momento < '2026-11-30' OR s.momento > NOW()"""));

		List<Map<String, Object>> antes = jdbc.queryForList("SELECT * FROM ascenso_grado ORDER BY id");
		salida = cargar("", "");
		assertEquals(antes, jdbc.queryForList("SELECT * FROM ascenso_grado ORDER BY id"));
		assertEquals(totales(0, 0, confirmadas().size(), 0), tabla(salida, "insertadas_ahora"));
		assertEquals(List.of("YA_GUARDADA"), deLaEscuela(b, lista().get(2), "motivo"), "la lista ya no las propone");
	}

	/** Las que sube la aplicación desde el despliegue las guarda ella: no se les añade otra, ni confirmándolas. */
	@Test
	void unaInscripcionConUnaSubidaDeLaAplicacion_noRecibeOtra() throws Exception {
		List<String> nombres = List.of("CARGO", "DIALOGO SIN RAYAS");
		for (String n : nombres) {
			deLaAplicacion(fichas.get(n));
		}
		List<List<Map<String, Object>>> salida = cargar(ids(nombres), "");
		Map<String, String> esperado = sinPrueba(confirmadas());
		esperado.remove("CARGO");
		assertEquals(esperado, cargadas());
		assertEquals(2, cuenta("SELECT COUNT(*) FROM ascenso_grado WHERE carga_inicial = FALSE"));
		assertEquals(Map.of("CARGO", "YA_GUARDADA", "DIALOGO SIN RAYAS", "YA_GUARDADA"), resultados(salida, "confirmada"));
		assertEquals(totales(esperado.size(), 1, esperado.size(), 2), tabla(salida, "insertadas_ahora"));
	}

	@Test
	void lasListas_confirmadaYDescartada_conIdsRepetidos() throws Exception {
		List<String> dudosas = List.of("A MANO CON HISTORIAL", "CARGO SIN GRADO", "CONVOCATORIA BORRADA", "DIALOGO SIN RAYAS",
				"DEUDA DEL GRADO ACTUAL", "BAJADA", "FUTURA");
		List<String> excluidas = List.of("INACTIVA", "ALTA RECIENTE", "ANONIMIZADO", "INICIAL", "GRADO SIN ORDEN",
				"DIALOGO MISMO GRADO", "DIALOGO RECHAZADO");
		String confirmada = ids(dudosas) + ", " + ids(dudosas) + "," + ids(excluidas) + ", " + ids(List.of("EXAMEN", "REBOTE"))
				+ ", 99999999";
		String descartada = ids(List.of("CARGO", "CARGO", "REBOTE")) + ",\n 88888888";
		List<List<Map<String, Object>>> salida = cargar(confirmada, descartada);

		Map<String, String> esperado = sinPrueba(confirmadas());
		esperado.remove("CARGO");
		esperado.put("A MANO CON HISTORIAL", "AMARILLO > NARANJA 2026-12-07");
		esperado.put("CARGO SIN GRADO", "AMARILLO_NARANJA > NARANJA 2026-12-06");
		esperado.put("CONVOCATORIA BORRADA", "AMARILLO > NARANJA 2026-12-04");
		esperado.put("DIALOGO SIN RAYAS", "AMARILLO_NARANJA > NARANJA 2026-12-05");
		esperado.put("DEUDA DEL GRADO ACTUAL", "AMARILLO_NARANJA > NARANJA 2026-12-06");
		esperado.put("BAJADA", "BLANCO_AMARILLO > AMARILLO 2026-12-04");
		esperado.put("FUTURA", "AMARILLO_NARANJA > NARANJA 2026-12-02");
		assertEquals(esperado, cargadas());

		Map<String, String> confirmadas = new TreeMap<>(Map.of("EXAMEN", "INSERTADA", "REBOTE", "DESCARTADA", "99999999",
				"NO_EXISTE"));
		dudosas.forEach(n -> confirmadas.put(n, "INSERTADA"));
		excluidas.forEach(n -> confirmadas.put(n, "EXCLUIDA"));
		assertEquals(confirmadas, resultados(salida, "confirmada"));
		assertEquals(Map.of("CARGO", "DESCARTADA", "REBOTE", "DESCARTADA", "88888888", "NO_EXISTE"),
				resultados(salida, "descartada"));
		Map<String, String> por = porNombre(tabla(salida, "por"), f -> (String) f.get("por"));
		assertEquals("LISTA", por.get("DIALOGO SIN RAYAS"));
		assertEquals("REGLAS", por.get("PASE"));

		// Otra pasada con una más: solo entra esa.
		salida = cargar(confirmada + "," + ids(List.of("SIN ANTERIOR")), descartada);
		assertEquals(Map.of("SIN ANTERIOR", "- > AMARILLO 2026-12-07"),
				porNombre(tabla(salida, "por"), CargaAscensosIntegrationTest::subida));
	}

	/** El comando del plan rellena las listas sin cambiar el fichero del servidor. */
	@Test
	void lasListas_seRellenanConElComandoDelPlan() throws Exception {
		String sed = doc(PLAN).lines().filter(l -> l.startsWith("sed ")).findFirst().orElseThrow();
		String comando = sed.substring(0, sed.indexOf(" | docker")).replace("docs/multi-escuela/" + CARGA, "/tmp/" + CARGA);
		MYSQL.copyFileToContainer(Transferable.of(doc(CARGA)), "/tmp/" + CARGA);
		ExecResult r = MYSQL.execInContainer("sh", "-c", comando);
		assertEquals(doc(CARGA).replace("\nSET @confirmada = '[]';", "\nSET @confirmada = '[12, 15]';")
				.replace("\nSET @descartada = '[]';", "\nSET @descartada = '[18]';"), r.getStdout());
		assertNotEquals(doc(CARGA), r.getStdout());
	}

	@Test
	void unaListaMalEscrita_seParaSinEscribirNada() throws Exception {
		for (String mala : List.of("[12 15]", "[12,]", "12", "12, 15", "[a]", "[12.15]", "[\"12\"]", "", "[12", "[[12]]",
				"[99999999999999999999999]")) {
			ExecResult r = mysql(ESCRITOR, "", doc(CARGA).replace("SET @descartada = '[]';", "SET @descartada = '" + mala + "';"));
			assertNotEquals(0, r.getExitCode(), "«" + mala + "» " + r.getStdout());
			assertEquals(0, cuenta("SELECT COUNT(*) FROM ascenso_grado"), mala);
		}
	}

	/** Sin {@code --force}, el cliente para en el primer error y la conexión se cierra sin COMMIT: MySQL lo deshace. */
	@Test
	void unErrorAMitad_noDejaRestos() throws Exception {
		String sql = doc(CARGA);
		assertEquals(2, sql.split("\nCOMMIT;\n", -1).length);
		ExecResult r = mysql(ESCRITOR, "", sql.replace("\nCOMMIT;\n",
				"\nSELECT COUNT(*) AS dentro FROM ascenso_grado;\nSELECT 1 FROM tabla_que_no_existe;\nCOMMIT;\n"));
		assertNotEquals(0, r.getExitCode());
		assertTrue(r.getStderr().contains("tabla_que_no_existe"), r.getStderr());
		List<List<Map<String, Object>>> salida = tablas(r.getStdout());
		assertEquals(String.valueOf(confirmadas().size()), tabla(salida, "dentro").get(0).get("dentro"), "ya estaban dentro");
		assertEquals(List.of(), tabla(salida, "insertadas_ahora"), "no sigue");
		assertEquals(0, cuenta("SELECT COUNT(*) FROM ascenso_grado"));
		cargar("", "");
		assertEquals(sinPrueba(confirmadas()), cargadas(), "después se puede pasar entera");
	}

	/** La aplicación sigue en marcha: lo que cambia mientras se calcula la carga no entra con el grado de antes. */
	@Test
	void siLaAplicacionCambiaUnaMientrasTanto_esaNoEntra() throws Exception {
		Ficha cambiada = fichas.get("CARGO");
		long rojo = a.grados().get("ROJO");
		try (Connection app = dataSource.getConnection(); Statement st = app.createStatement()) {
			app.setAutoCommit(false);
			st.executeUpdate("UPDATE alumno_deporte SET grado_id = " + rojo + " WHERE id = " + cambiada.inscripcion());
			CompletableFuture<List<List<Map<String, Object>>>> carga = CompletableFuture.supplyAsync(() -> {
				try {
					return cargar("", "");
				} catch (Exception e) {
					throw new IllegalStateException(e);
				}
			});
			long limite = System.nanoTime() + TimeUnit.SECONDS.toNanos(30);
			while (cuenta("SELECT COUNT(*) FROM performance_schema.data_lock_waits") == 0) {
				assertFalse(carga.isDone() || System.nanoTime() > limite, "la carga debía esperar a la aplicación");
				Thread.sleep(20);
			}
			st.executeUpdate("INSERT INTO ascenso_grado (organizacion_id, alumno_deporte_id, grado_anterior_id, grado_nuevo_id,"
					+ " momento) VALUES (" + a.org() + ", " + cambiada.inscripcion() + ", " + a.grados().get("NARANJA") + ", "
					+ rojo + ", NOW())");
			app.commit();
			List<List<Map<String, Object>>> salida = carga.get(60, TimeUnit.SECONDS);
			Map<String, String> esperado = sinPrueba(confirmadas());
			esperado.remove("CARGO");
			assertEquals(esperado, cargadas());
			assertEquals(totales(esperado.size(), 1, esperado.size(), 1), tabla(salida, "insertadas_ahora"));
		} finally {
			jdbc.update("UPDATE alumno_deporte SET grado_id = ? WHERE id = ?", a.grados().get("NARANJA"),
					cambiada.inscripcion());
		}
	}

	/** Las dos sentencias del plan: unas pocas cargadas por error, o todas. Lo que ha guardado la aplicación se queda. */
	@Test
	void deshacerLaCarga() throws Exception {
		deLaAplicacion(fichas.get("DIALOGO SIN RAYAS"));
		cargar("", "");
		long usuario = usuario("deshacer-carga@example.test");
		vista(usuario, fichas.get("CARGO").alumno(), "CINTURON", jdbc.queryForObject(
				"SELECT id FROM ascenso_grado WHERE alumno_deporte_id = ?", Long.class, fichas.get("CARGO").inscripcion()));
		for (String sql : List.of(BORRAR_UNAS, BORRAR_TODAS)) {
			assertTrue(doc(PLAN).contains("\necho \"" + sql + "\" | docker exec -i taemoi-mysql-prod sh -c 'mysql -t -h 127.0.0.1"
					+ " -u$MYSQL_USER -p$MYSQL_PASSWORD $MYSQL_DATABASE'\n"), sql);
		}
		ExecResult r = mysql(ESCRITOR, "", BORRAR_UNAS.replace("12, 15", ids(List.of("CARGO", "DIALOGO SIN RAYAS"))));
		assertEquals(0, r.getExitCode(), r.getStderr());
		assertEquals(List.of(List.of(Map.of("borradas", "1"))), tablas(r.getStdout()));
		Map<String, String> esperado = sinPrueba(confirmadas());
		esperado.remove("CARGO");
		assertEquals(esperado, cargadas());
		assertEquals(0, cuenta("SELECT COUNT(*) FROM celebracion_vista"));
		cargar("", ids(List.of("CARGO")));
		assertEquals(esperado, cargadas(), "descartada, no vuelve a entrar");
		r = mysql(ESCRITOR, "", BORRAR_TODAS);
		assertEquals(0, r.getExitCode(), r.getStderr());
		assertEquals(List.of(List.of(Map.of("borradas", String.valueOf(esperado.size())))), tablas(r.getStdout()));
		assertEquals(Map.of(), cargadas());
		assertEquals(1, cuenta("SELECT COUNT(*) FROM ascenso_grado"));
		jdbc.update("DELETE FROM usuario WHERE id = ?", usuario);
	}

	// ------------------------------------------------------------------ utilidades

	/** Una subida hasta rojo, guardada por la aplicación después de desplegar. */
	private void deLaAplicacion(Ficha f) {
		jdbc.update("""
				INSERT INTO ascenso_grado (organizacion_id, alumno_deporte_id, grado_anterior_id, grado_nuevo_id, momento)
				VALUES (?, ?, ?, ?, NOW())""", f.escuela().org(), f.inscripcion(), f.escuela().grados().get("NARANJA"),
				f.escuela().grados().get("ROJO"));
	}

	private static List<String> titulosDeLaLista(int confirmadas, int dudosas) {
		return List.of("A) CONFIRMADAS: se cargaran, salvo las que descartes", "Filas en A) CONFIRMADAS: " + confirmadas,
				"B) DUDOSAS: no se cargan, salvo las que confirmes", "Filas en B) DUDOSAS: " + dudosas,
				"C) TOTALES: cuantas hay por escuela, grupo y motivo. Las EXCLUIDAS no se cargan nunca");
	}

	/** Los títulos y los recuentos, en orden. */
	private static List<String> apartados(List<List<Map<String, Object>>> salida) {
		return salida.stream().filter(CargaAscensosIntegrationTest::esApartado).map(t -> (String) t.get(0).get("apartado"))
				.toList();
	}

	private static List<List<Map<String, Object>>> sinApartados(List<List<Map<String, Object>>> salida) {
		return salida.stream().filter(t -> !esApartado(t)).toList();
	}

	private static boolean esApartado(List<Map<String, Object>> tabla) {
		return !tabla.isEmpty() && tabla.get(0).containsKey("apartado");
	}

	/** La lista, sentencia a sentencia y sin los títulos. */
	private List<List<Map<String, Object>>> lista() throws IOException {
		return sinApartados(SedesVinculosMigracionIntegrationTest.ejecutarScriptDocs(dataSource, LISTA));
	}

	private List<List<Map<String, Object>>> cargar(String confirmada, String descartada) throws Exception {
		String sql = doc(CARGA).replace("\nSET @confirmada = '[]';", "\nSET @confirmada = '[" + confirmada + "]';")
				.replace("\nSET @descartada = '[]';", "\nSET @descartada = '[" + descartada + "]';");
		ExecResult r = mysql(ESCRITOR, "", sql);
		assertEquals(0, r.getExitCode(), r.getStderr());
		return tablas(r.getStdout());
	}

	/** {@code mysql … < fichero}, como {@code docker exec -i … < fichero}: sin {@code --force}. */
	private static ExecResult mysql(String usuario, String opciones, String sql) throws Exception {
		String fichero = "/tmp/" + usuario + ".sql";
		MYSQL.copyFileToContainer(Transferable.of(sql.getBytes(StandardCharsets.UTF_8)), fichero);
		return MYSQL.execInContainer("sh", "-c",
				"mysql " + opciones + " -t -h 127.0.0.1 -u" + usuario + " -px " + ESQUEMA + " < " + fichero);
	}

	/** Los resultados que dibuja {@code mysql -t}, que no pinta los vacíos. */
	private static List<List<Map<String, Object>>> tablas(String salida) {
		List<List<Map<String, Object>>> tablas = new ArrayList<>();
		List<String> columnas = List.of();
		int rayas = 0;
		for (String linea : salida.split("\\R")) {
			if (linea.startsWith("+-")) {
				rayas = rayas == 3 ? 1 : rayas + 1;
			} else if (linea.startsWith("|")) {
				List<String> celdas = Arrays.stream(linea.substring(1, linea.length() - 1).split("\\|")).map(String::strip)
						.toList();
				if (rayas == 1) {
					columnas = celdas;
					tablas.add(new ArrayList<>());
				} else {
					Map<String, Object> fila = new LinkedHashMap<>();
					for (int i = 0; i < celdas.size(); i++) {
						fila.put(columnas.get(i), "NULL".equals(celdas.get(i)) ? null : celdas.get(i));
					}
					tablas.get(tablas.size() - 1).add(fila);
				}
			}
		}
		return tablas;
	}

	/** El resultado que tiene esa columna; vacío si no ha salido. */
	private static List<Map<String, Object>> tabla(List<List<Map<String, Object>>> salida, String columna) {
		return salida.stream().filter(t -> !t.isEmpty() && t.get(0).containsKey(columna)).findFirst().orElse(List.of());
	}

	private static List<Map<String, Object>> totales(int ahora, int sinAnterior, int total, int aplicacion) {
		Map<String, Object> fila = new LinkedHashMap<>();
		fila.put("insertadas_ahora", String.valueOf(ahora));
		fila.put("sin_grado_anterior", String.valueOf(sinAnterior));
		fila.put("cargadas_en_total", String.valueOf(total));
		fila.put("repetidas", "0");
		fila.put("guardadas_por_la_aplicacion", String.valueOf(aplicacion));
		return List.of(fila);
	}

	private static List<Object> deLaEscuela(Escuela e, List<Map<String, Object>> totales, String columna) {
		return totales.stream().filter(f -> numero(f, "organizacion_id") == e.org()).map(f -> f.get(columna)).toList();
	}

	/** Qué ha dicho la carga de cada id de esa lista, por el nombre del caso (o el id, si no existe). */
	private Map<String, String> resultados(List<List<Map<String, Object>>> salida, String lista) {
		return porNombre(tabla(salida, "resultado").stream().filter(f -> lista.equals(f.get("lista"))).toList(),
				f -> (String) f.get("resultado"));
	}

	private String ids(List<String> nombres) {
		return nombres.stream().map(n -> String.valueOf(fichas.get(n).inscripcion())).collect(Collectors.joining(", "));
	}

	private String nombre(Map<String, Object> fila) {
		String id = String.valueOf(fila.get("alumno_deporte_id"));
		return fichas.entrySet().stream().filter(e -> String.valueOf(e.getValue().inscripcion()).equals(id))
				.map(Map.Entry::getKey).findFirst().orElse(id);
	}

	private static String subida(Map<String, Object> f) {
		return (f.get("grado_anterior") == null ? "-" : f.get("grado_anterior")) + " > " + f.get("grado_nuevo") + " "
				+ f.get("fecha");
	}

	private Map<String, String> porNombre(List<Map<String, Object>> filas, Function<Map<String, Object>, String> que) {
		Map<String, String> m = new TreeMap<>();
		filas.forEach(f -> assertNull(m.put(nombre(f), que.apply(f)), "una por inscripción"));
		return m;
	}

	private static Map<String, String> sinPrueba(Map<String, String> confirmadas) {
		Map<String, String> m = new TreeMap<>(confirmadas);
		m.replaceAll((nombre, que) -> que.substring(0, que.lastIndexOf(' ')));
		return m;
	}

	private Map<String, String> cargadas() {
		return porNombre(jdbc.queryForList("""
				SELECT s.alumno_deporte_id, p.codigo AS grado_anterior, n.codigo AS grado_nuevo, DATE(s.momento) AS fecha
				FROM ascenso_grado s JOIN grado n ON n.id = s.grado_nuevo_id LEFT JOIN grado p ON p.id = s.grado_anterior_id
				WHERE s.carga_inicial = TRUE"""), CargaAscensosIntegrationTest::subida);
	}

	private static List<String> bloques(String sql) {
		List<String> bloques = new ArrayList<>();
		for (int desde = sql.indexOf(INICIO); desde >= 0; desde = sql.indexOf(INICIO, desde + 1)) {
			bloques.add(sql.substring(desde, sql.indexOf(FIN, desde)));
		}
		return bloques;
	}

	private static String doc(String nombre) throws IOException {
		Path desdeModulo = Path.of("..", "docs", "multi-escuela", nombre);
		return Files.readString(Files.exists(desdeModulo) ? desdeModulo : Path.of("docs", "multi-escuela", nombre),
				StandardCharsets.UTF_8).replace("\r\n", "\n");
	}
}
