package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Future;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.support.TransactionTemplate;

import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.services.AlumnoDeporteService;

/**
 * Cada subida de grado se guarda en {@code ascenso_grado} (V32_22) en la misma transacción que cambia el grado, por los
 * tres caminos que lo suben: cerrar la convocatoria, cobrar el cargo de un pase y cambiarlo a mano en la ficha. Y los
 * cruces de una subida con anonimizar y con un cobro del mismo alumno. Datos inventados.
 */
class AscensosDeGradoIntegrationTest extends CrucesDeFicha {

	@Autowired AlumnoDeporteService alumnoDeportes;
	@Autowired TransactionTemplate tx;

	private final Map<String, Long> grados = new HashMap<>();

	/** Taekwondo como el de verdad: medios cinturones y PUM solo de menores, DAN solo de adultos. */
	@BeforeAll
	void completarProgresion() {
		long sistema = jdbc.queryForObject("SELECT sistema_grados_id FROM disciplina WHERE id = ?", Long.class,
				e.disciplina);
		jdbc.update("UPDATE grado SET orden = 11 WHERE sistema_grados_id = ? AND codigo = 'ROJO'", sistema);
		jdbc.update("UPDATE grado SET orden = 3 WHERE sistema_grados_id = ? AND codigo = 'AMARILLO'", sistema);
		for (String g : List.of("BLANCO 1 TODOS", "BLANCO_AMARILLO 2 MENORES", "AMARILLO_NARANJA 4 MENORES",
				"NARANJA 5 TODOS", "VERDE 7 TODOS", "ROJO_NEGRO_1_PUM 12 MENORES", "NEGRO_1_DAN 15 ADULTOS")) {
			String[] partes = g.split(" ");
			jdbc.update("""
					INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden, color_1, aplica_a,
					  deporte_grado_id) VALUES (?, ?, ?, ?, ?, '#FFFFFF', ?, (SELECT dg.id FROM deporte_grado dg
					  JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = ?))""", e.org, sistema,
					partes[0], partes[0], Integer.valueOf(partes[1]), partes[2], partes[0]);
		}
		jdbc.queryForList("SELECT id, codigo FROM grado WHERE sistema_grados_id = ?", sistema)
				.forEach(f -> grados.put((String) f.get("codigo"), ((Number) f.get("id")).longValue()));
		for (String codigo : List.of("NARANJA", "VERDE")) {
			jdbc.update("""
					INSERT INTO producto (concepto, precio, codigo, tipo, grado_id, organizacion_id)
					VALUES (?, 20.0, ?, 'EXAMEN', ?, ?)""", "EXAMEN " + codigo + " IT", "EXAMEN_" + codigo,
					grados.get(codigo), e.org);
		}
	}

	// ------------------------------------------------------------------ los tres caminos

	@Test
	void cerrarLaConvocatoria_guardaLaSubidaDeCadaInscrito() throws Exception {
		Alumno uno = alumno();
		Alumno otro = alumno();
		long convocatoria = inscribirEn(convocatoria(), uno).convocatoria();
		inscribirEn(convocatoria, otro);

		assertEquals(200, estado(cerrar(convocatoria)));

		assertEquals(List.of("AMARILLO > NARANJA"), subidas(uno));
		assertEquals(List.of("AMARILLO > NARANJA"), subidas(otro));
		assertEquals(0, cuenta("SELECT COUNT(*) FROM ascenso_grado WHERE alumno_deporte_id = ?", uno.kickboxing()));
	}

	@Test
	void cobrarElPaseDeGrado_guardaLaSubida_yPedirloNo() throws Exception {
		Alumno a = alumno();
		long pase = pase(a);
		assertEquals(List.of(), subidas(a));
		assertEquals(200, estado(pagar(pase)));
		assertEquals("NARANJA", gradoDe(a));
		assertEquals(List.of("AMARILLO > NARANJA"), subidas(a));
	}

	@Test
	void cambiarloAMano_guardaLaSubida_conSuEscuelaYSuMomento() throws Exception {
		Alumno a = alumno();
		assertEquals(200, estado(grado(a, "VERDE")));
		Map<String, Object> fila = jdbc.queryForMap("SELECT * FROM ascenso_grado WHERE alumno_deporte_id = ?",
				a.taekwondo());
		assertEquals(e.org, ((Number) fila.get("organizacion_id")).longValue());
		assertEquals(grados.get("AMARILLO"), fila.get("grado_anterior_id"));
		assertEquals(grados.get("VERDE"), fila.get("grado_nuevo_id"));
		assertEquals(false, fila.get("carga_inicial"));
		assertTrue(fila.get("momento") != null);
	}

	/**
	 * Lo que la carga inicial reconstruye a partir de los rastros es lo que la aplicación guarda: la lista de
	 * {@code carga-ascensos-lista.sql}, que usa las mismas reglas, sobre las subidas hechas de verdad por los tres caminos.
	 */
	@Test
	void losRastrosDeLosTresCaminos_enLaCargaInicial() throws Exception {
		Alumno cierre = alumno();
		Alumno cargo = alumno();
		Alumno aMano = alumno();
		Alumno conFechaAntigua = alumno();
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 2 WHERE id IN (?, ?)", aMano.taekwondo(),
				conFechaAntigua.taekwondo());
		Alumno aManoSinRayas = alumno();
		Alumno sinRayasConFechaAntigua = alumno();
		// Adultos desde su alta: a naranja solo se llega desde amarillo.
		jdbc.update("UPDATE alumno SET fecha_nacimiento = '1990-01-01' WHERE id IN (?, ?)", cargo.id(), aMano.id());
		Alumno soloFecha = alumno();
		Alumno mismoGrado = alumno();
		Alumno mismoGradoConFechaAntigua = alumno();
		assertEquals(200, estado(cerrar(examen(cierre).convocatoria())));
		assertEquals(200, estado(pagar(pase(cargo))));
		assertEquals(200, estado(grado(aMano, "NARANJA")));
		assertEquals(200, estado(grado(aManoSinRayas, "NARANJA")));
		assertEquals(200, estado(fecha(soloFecha, "2026-12-02")));
		// El diálogo de la ficha: primero el grado, aunque no cambie, y después la fecha, que era la del grado de antes.
		for (Alumno a : List.of(conFechaAntigua, sinRayasConFechaAntigua)) {
			assertEquals(200, estado(grado(a, "NARANJA")));
			assertEquals(200, estado(fecha(a, "2025-06-10")));
		}
		for (Alumno a : List.of(mismoGrado, mismoGradoConFechaAntigua)) {
			assertEquals(200, estado(grado(a, "NARANJA")));
			jdbc.update("UPDATE auditoria_evento SET fecha_evento = '2026-01-10 10:00:00' WHERE endpoint LIKE ?",
					"/api/alumnos/" + a.id() + "/%");
			assertEquals(200, estado(grado(a, "NARANJA")));
			assertEquals(200, estado(fecha(a, a == mismoGrado ? "2026-12-02" : "2025-06-10")));
		}

		// Como si se hubieran hecho antes de desplegar: sin lo que ha guardado la aplicación.
		Map<Alumno, List<String>> guardadas = new HashMap<>();
		for (Alumno a : List.of(cierre, cargo, aMano, conFechaAntigua, aManoSinRayas, sinRayasConFechaAntigua, mismoGrado,
				mismoGradoConFechaAntigua)) {
			guardadas.put(a, subidas(a));
			assertEquals(1, jdbc.update("DELETE FROM ascenso_grado WHERE alumno_deporte_id = ?", a.taekwondo()));
		}
		// Sin los títulos ni los recuentos que acompañan a cada resultado: quedan A (confirmadas), B (dudosas) y C (totales).
		List<List<Map<String, Object>>> lista = DatosDeAscensos.sinApartados(
				SedesVinculosMigracionIntegrationTest.ejecutarScriptDocs(dataSource, "carga-ascensos-lista.sql"));
		assertEquals(3, lista.size());
		assertFalse(lista.get(0).isEmpty(), "A) confirmadas");
		assertFalse(lista.get(1).isEmpty(), "B) dudosas");
		assertTrue(lista.get(0).get(0).containsKey("prueba"), "A) confirmadas");
		assertTrue(lista.get(1).get(0).containsKey("motivo"), "B) dudosas");
		Map.of(cierre, "CONVOCATORIA", cargo, "CARGO", aMano, "RALLAS", conFechaAntigua, "RALLAS").forEach((a, prueba) -> {
			assertEquals(List.of(), en(lista.get(1), a));
			Map<String, Object> fila = en(lista.get(0), a).get(0);
			assertEquals(guardadas.get(a), List.of(fila.get("grado_anterior") + " > " + fila.get("grado_nuevo")));
			assertEquals(prueba, fila.get("prueba"));
		});
		// A mano y sin rayas solo queda el envío del formulario, que no dice si el grado era otro.
		Map.of(soloFecha, "FECHA_CORREGIDA", mismoGrado, "FECHA_CORREGIDA", aManoSinRayas, "SOLO_FICHA",
				sinRayasConFechaAntigua, "FICHA_FECHA_ANTIGUA").forEach((a, motivo) -> {
					assertEquals(List.of(), en(lista.get(0), a));
					assertEquals(List.of(motivo), en(lista.get(1), a).stream().map(f -> f.get("motivo")).toList());
				});
		// Se sabe que ya lo tenía: ni confirmada ni dudosa.
		assertEquals(List.of(), en(lista.get(0), mismoGradoConFechaAntigua));
		assertEquals(List.of(), en(lista.get(1), mismoGradoConFechaAntigua));
	}

	private static List<Map<String, Object>> en(List<Map<String, Object>> lista, Alumno a) {
		return lista.stream().filter(f -> ((Number) f.get("alumno_deporte_id")).longValue() == a.taekwondo()).toList();
	}

	// ------------------------------------------------------------------ qué es una subida

	/** Manda el orden del grado en la progresión, sea o no del grupo de edad del alumno. */
	@Test
	void subir_esPasarAUnGradoDeOrdenMayor_tambienEntreMenoresYAdultos() throws Exception {
		for (String[] caso : new String[][] { { "BLANCO", "BLANCO_AMARILLO" }, { "BLANCO_AMARILLO", "AMARILLO" },
				{ "BLANCO", "AMARILLO" }, { "ROJO", "ROJO_NEGRO_1_PUM" }, { "ROJO_NEGRO_1_PUM", "NEGRO_1_DAN" },
				{ "ROJO", "NEGRO_1_DAN" }, { "BLANCO", "VERDE" } }) {
			Alumno a = en(alumno(), caso[0]);
			assertEquals(200, estado(grado(a, caso[1])));
			assertEquals(List.of(caso[0] + " > " + caso[1]), subidas(a));
		}
	}

	@Test
	void mismoGrado_bajada_ySinGradoAnterior_noGuardanNada() throws Exception {
		Alumno igual = alumno();
		assertEquals(200, estado(grado(igual, "AMARILLO")));
		Alumno baja = alumno();
		assertEquals(200, estado(grado(baja, "BLANCO")));
		Alumno danAPum = en(alumno(), "NEGRO_1_DAN");
		assertEquals(200, estado(grado(danAPum, "ROJO_NEGRO_1_PUM")));
		Alumno sinGrado = alumno();
		jdbc.update("UPDATE alumno_deporte SET grado_id = NULL WHERE id = ?", sinGrado.taekwondo());
		assertEquals(200, estado(grado(sinGrado, "VERDE")));
		for (Alumno a : List.of(igual, baja, danAPum, sinGrado)) {
			assertEquals(List.of(), subidas(a));
		}
		assertEquals("VERDE", gradoDe(sinGrado));
	}

	@Test
	void darDeAltaUnDeporteConGrado_yReactivarlo_noGuardanNada() throws Exception {
		Alumno a = alumno();
		jdbc.update("DELETE FROM alumno_deporte WHERE id = ?", a.taekwondo());
		TenantContext.ejecutarCon(e.org, () -> alumnoDeportes.agregarDeporteAAlumno(a.id(), "TAEKWONDO", "VERDE",
				new java.util.Date(), new java.util.Date(), new java.util.Date()));
		assertEquals("VERDE", gradoDe(a));
		jdbc.update("UPDATE alumno_deporte SET activo = 0 WHERE alumno_id = ? AND disciplina_id = ?", a.id(), e.disciplina);
		assertEquals(200, estado(put("/api/alumnos/" + a.id() + "/deportes/TAEKWONDO/activar")));
		assertEquals(0, cuenta("SELECT COUNT(*) FROM ascenso_grado s JOIN alumno_deporte ad ON ad.id = s.alumno_deporte_id"
				+ " WHERE ad.alumno_id = ?", a.id()));
	}

	@Test
	void dosSubidas_sonDosFilas() throws Exception {
		Alumno a = alumno();
		assertEquals(200, estado(grado(a, "NARANJA")));
		assertEquals(200, estado(grado(a, "VERDE")));
		assertEquals(List.of("AMARILLO > NARANJA", "NARANJA > VERDE"), subidas(a));
	}

	/** Subido de más y corregido a un cinturón intermedio: la subida pasa a ser hasta el intermedio. */
	@Test
	void corregirAUnGradoIntermedio_dejaLaSubidaHastaEse() throws Exception {
		Alumno a = alumno();
		assertEquals(200, estado(grado(a, "ROJO")));
		long id = jdbc.queryForObject("SELECT id FROM ascenso_grado WHERE alumno_deporte_id = ?", Long.class,
				a.taekwondo());
		assertEquals(200, estado(grado(a, "VERDE")));
		assertEquals(200, estado(grado(a, "NARANJA")));
		assertEquals(List.of("AMARILLO > NARANJA"), subidas(a));
		assertEquals(id, jdbc.queryForObject("SELECT id FROM ascenso_grado WHERE alumno_deporte_id = ?", Long.class,
				a.taekwondo()));

		// Deshecha del todo, o por debajo: se queda como está y no se lee (su grado nuevo ya no es el actual).
		assertEquals(200, estado(grado(a, "AMARILLO")));
		assertEquals(200, estado(grado(a, "BLANCO")));
		assertEquals(List.of("AMARILLO > NARANJA"), subidas(a));
	}

	/** Solo se corrige la última subida: las anteriores ya pasaron. */
	@Test
	void corregir_noTocaSubidasAnteriores() throws Exception {
		Alumno a = en(alumno(), "BLANCO");
		assertEquals(200, estado(grado(a, "NARANJA")));
		assertEquals(200, estado(grado(a, "ROJO")));
		assertEquals(200, estado(grado(a, "AMARILLO")));
		assertEquals(List.of("BLANCO > NARANJA", "NARANJA > ROJO"), subidas(a));
	}

	/** Bajar meses después no es corregir aquella subida: lo que se celebró, se queda. */
	@Test
	void bajarAUnGradoIntermedio_pasadosTreintaDias_noCambiaLaSubida() throws Exception {
		for (int[] caso : new int[][] { { 29, 1 }, { 31, 0 } }) {
			Alumno a = alumno();
			assertEquals(200, estado(grado(a, "ROJO")));
			jdbc.update("UPDATE ascenso_grado SET momento = momento - INTERVAL ? DAY WHERE alumno_deporte_id = ?", caso[0],
					a.taekwondo());
			assertEquals(200, estado(grado(a, "NARANJA")));
			assertEquals(List.of(caso[1] == 1 ? "AMARILLO > NARANJA" : "AMARILLO > ROJO"), subidas(a));
		}
	}

	/** Con el grado anterior desconocido (carga inicial) no se sabe si el corregido es una subida: no se toca. */
	@Test
	void corregirUnaSubidaSinGradoAnterior_noLaCambia() throws Exception {
		Alumno a = en(alumno(), "VERDE");
		jdbc.update("""
				INSERT INTO ascenso_grado (organizacion_id, alumno_deporte_id, grado_nuevo_id, momento, carga_inicial)
				VALUES (?, ?, ?, NOW(), TRUE)""", e.org, a.taekwondo(), grados.get("VERDE"));
		assertEquals(200, estado(grado(a, "NARANJA")));
		assertEquals(List.of("null > VERDE"), subidas(a));
	}

	@Test
	void siElCambioDeGradoSeDeshace_noQuedaLaSubida() {
		Alumno a = alumno();
		assertThrows(IllegalStateException.class,
				() -> TenantContext.ejecutarCon(e.org, () -> tx.executeWithoutResult(s -> {
					alumnoDeportes.actualizarGradoPorCodigo(a.id(), "TAEKWONDO", "VERDE");
					assertEquals(List.of("AMARILLO > VERDE"), subidas(a));
					throw new IllegalStateException("se deshace");
				})));
		assertEquals("AMARILLO", gradoDe(a));
		assertEquals(List.of(), subidas(a));
	}

	// ------------------------------------------------------------------ borrados

	@Test
	void anonimizar_borraSusSubidasYLoVisto_yElCambioDeGradoPosteriorNoGuardaOtra() throws Exception {
		Alumno a = persona();
		Alumno otro = persona();
		for (Alumno x : List.of(a, otro)) {
			assertEquals(200, estado(grado(x, "VERDE")));
			vista(x, "CUMPLEANOS", 2026);
			vista(x, "CINTURON", ultima(x));
		}
		assertEquals(200, estado(anonimizar(a)));
		assertEquals(0, rastro(a));
		assertEquals(3, rastro(otro));

		// Una subida que ya estaba en marcha: se queda sin celebración, como el resto de sus datos.
		TenantContext.ejecutarCon(e.org, () -> alumnoDeportes.actualizarGradoPorCodigo(a.id(), "TAEKWONDO", "ROJO"));
		assertEquals(0, rastro(a));
	}

	@Test
	void anonimizar_aUnAlumnoSinDeportes_200() throws Exception {
		Alumno a = persona();
		jdbc.update("DELETE FROM alumno_deporte WHERE alumno_id = ?", a.id());
		assertEquals(200, estado(anonimizar(a)));
	}

	@Test
	void eliminarAlAlumno_yQuitarElDeporte_noLoImpidenNiDejanNada() throws Exception {
		Alumno eliminado = alumno();
		Alumno sinDeporte = alumno();
		for (Alumno x : List.of(eliminado, sinDeporte)) {
			assertEquals(200, estado(grado(x, "VERDE")));
			vista(x, "CUMPLEANOS", 2026);
			vista(x, "CINTURON", ultima(x));
		}
		assertEquals(200, estado(eliminar(eliminado)));
		assertEquals(0, rastro(eliminado));
		assertEquals(204, estado(eliminarDisciplina(sinDeporte, "TAEKWONDO")));
		assertEquals(0, cuenta("SELECT COUNT(*) FROM ascenso_grado WHERE alumno_deporte_id = ?", sinDeporte.taekwondo()));
		assertEquals(List.of("CUMPLEANOS"), jdbc.queryForList("SELECT tipo FROM celebracion_vista WHERE alumno_id = ?",
				String.class, sinDeporte.id()));
	}

	/** Una disciplina de baja sigue guardando sus subidas: no se enseñan mientras esté inactiva. */
	@Test
	void disciplinaInactiva_deUnAlumnoSinAnonimizar_guardaLaSubida() throws Exception {
		Alumno a = alumno();
		jdbc.update("UPDATE alumno_deporte SET activo = 0 WHERE id = ?", a.taekwondo());
		assertEquals(200, estado(grado(a, "VERDE")));
		assertEquals(List.of("AMARILLO > VERDE"), subidas(a));
	}

	// ------------------------------------------------------------------ cruces

	/** La misma subida dos veces a la vez (doble clic): una sola celebración. */
	@Test
	void laMismaSubidaALaVez_seGuardaUnaVez() throws Exception {
		sinInterbloqueos("subir dos veces al mismo grado, en orden", () -> {
			Alumno a = alumno();
			try (Cruce cruce = new Cruce("alumno_deporte", a.taekwondo())) {
				Future<Integer> una = cruce.lanzar(grado(a, "VERDE"));
				Future<Integer> otra = cruce.lanzar(grado(a, "VERDE"));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(una), resultado(otra));
				return cruce.resultado(estados.equals(List.of(200, 200)) && subidas(a).equals(List.of("AMARILLO > VERDE")),
						estados, subidas(a));
			}
		});
		sinInterbloqueos("subir dos veces al mismo grado, a la vez", () -> {
			Alumno a = alumno();
			List<Integer> estados = aLaVez(grado(a, "VERDE"), grado(a, "VERDE"));
			return veredicto(estados.equals(List.of(200, 200)) && subidas(a).equals(List.of("AMARILLO > VERDE")), estados,
					subidas(a));
		});
	}

	@Test
	void subirYAnonimizar() throws Exception {
		sinInterbloqueos("subir de grado, antes que anonimizar", () -> {
			Alumno a = persona();
			try (Cruce cruce = new Cruce("alumno_deporte", a.taekwondo())) {
				Future<Integer> sube = cruce.lanzar(grado(a, "VERDE"));
				Future<Integer> anonimiza = cruce.lanzar(anonimizar(a));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(sube), resultado(anonimiza));
				return cruce.resultado(sinRastroTrasAnonimizar(a, estados), estados, estadoDe(a), "rastro=" + rastro(a));
			}
		});
		sinInterbloqueos("anonimizar, antes que subir de grado", () -> {
			Alumno a = persona();
			try (Cruce cruce = new Cruce("alumno", a.id())) {
				Future<Integer> anonimiza = cruce.lanzar(anonimizar(a));
				Future<Integer> sube = cruce.lanzar(grado(a, "VERDE"));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(sube), resultado(anonimiza));
				return cruce.resultado(sinRastroTrasAnonimizar(a, estados), estados, estadoDe(a), "rastro=" + rastro(a));
			}
		});
		sinInterbloqueos("subir de grado y anonimizar, a la vez", () -> {
			Alumno a = persona();
			List<Integer> estados = aLaVez(grado(a, "VERDE"), anonimizar(a));
			return veredicto(sinRastroTrasAnonimizar(a, estados), estados, estadoDe(a), "rastro=" + rastro(a));
		});
	}

	@Test
	void subirYCobrar() throws Exception {
		sinInterbloqueos("subir de grado, antes que cobrar su pase", () -> {
			Alumno a = alumno();
			long pase = pase(a);
			try (Cruce cruce = new Cruce("alumno_deporte", a.taekwondo())) {
				Future<Integer> sube = cruce.lanzar(grado(a, "NARANJA"));
				Future<Integer> cobra = cruce.lanzar(pagar(pase));
				cruce.soltar();
				return cruce.resultado(subioYCobro(a, pase, resultado(sube), resultado(cobra)), subidas(a), dinero(pase));
			}
		});
		sinInterbloqueos("cobrar su pase, antes que subir de grado", () -> {
			Alumno a = alumno();
			long pase = pase(a);
			try (Cruce cruce = new Cruce("alumno_deporte", a.taekwondo())) {
				Future<Integer> cobra = cruce.lanzar(pagar(pase));
				Future<Integer> sube = cruce.lanzar(grado(a, "NARANJA"));
				cruce.soltar();
				return cruce.resultado(subioYCobro(a, pase, resultado(sube), resultado(cobra)), subidas(a), dinero(pase));
			}
		});
		sinInterbloqueos("subir de grado y cobrar su pase, a la vez", () -> {
			Alumno a = alumno();
			long pase = pase(a);
			List<Integer> estados = aLaVez(grado(a, "NARANJA"), pagar(pase));
			return veredicto(subioYCobro(a, pase, estados.get(0), estados.get(1)), estados, subidas(a), dinero(pase));
		});
		sinInterbloqueos("subir de grado y cobrar otro cargo suyo, a la vez", () -> {
			Alumno a = alumno();
			long material = cargo(a, a.taekwondo());
			List<Integer> estados = aLaVez(grado(a, "NARANJA"), pagar(material));
			return veredicto(subioYCobro(a, material, estados.get(0), estados.get(1)), estados, subidas(a), dinero(material));
		});
	}

	private boolean sinRastroTrasAnonimizar(Alumno a, List<Integer> estados) {
		return sinErrores(estados) && estados.get(1) == 200 && estadoDe(a).equals("anonimizado") && rastro(a) == 0;
	}

	/** Las dos bien, el cargo pagado una vez y una sola subida. */
	private boolean subioYCobro(Alumno a, long cargo, int sube, int cobra) {
		return sube == 200 && cobra == 200 && dinero(cargo).equals("pagado")
				&& subidas(a).equals(List.of("AMARILLO > NARANJA"));
	}

	// ------------------------------------------------------------------ utilidades

	private static MockHttpServletRequestBuilder grado(Alumno a, String codigo) {
		return cuerpoJson(put("/api/alumnos/" + a.id() + "/deportes/TAEKWONDO/grado"),
				"{\"nuevoGrado\":\"" + codigo + "\"}");
	}

	private static MockHttpServletRequestBuilder fecha(Alumno a, String fecha) {
		return cuerpoJson(put("/api/alumnos/" + a.id() + "/deportes/TAEKWONDO/fecha-grado"),
				"{\"fechaGrado\":\"" + fecha + "\"}");
	}

	private static MockHttpServletRequestBuilder cerrar(long convocatoria) {
		return put("/api/convocatorias/" + convocatoria + "/actualizar-grados");
	}

	/** Le pide un pase de grado, sin cobrarlo, y devuelve su cargo. */
	private long pase(Alumno a) throws Exception {
		assertEquals(200, estado(cuerpoJson(post("/api/alumnos/" + a.id() + "/deportes/TAEKWONDO/pase-examen"), "{}")));
		return jdbc.queryForObject("SELECT MAX(id) FROM producto_alumno WHERE alumno_id = ?", Long.class, a.id());
	}

	private Alumno en(Alumno a, String codigo) {
		jdbc.update("UPDATE alumno_deporte SET grado_id = ? WHERE id = ?", grados.get(codigo), a.taekwondo());
		return a;
	}

	private String gradoDe(Alumno a) {
		return jdbc.queryForObject("SELECT g.codigo FROM alumno_deporte ad JOIN grado g ON g.id = ad.grado_id"
				+ " WHERE ad.alumno_id = ? AND ad.disciplina_id = ?", String.class, a.id(), e.disciplina);
	}

	private List<String> subidas(Alumno a) {
		return jdbc.queryForList("""
				SELECT CONCAT(COALESCE(p.codigo, 'null'), ' > ', n.codigo) FROM ascenso_grado s
				JOIN grado n ON n.id = s.grado_nuevo_id LEFT JOIN grado p ON p.id = s.grado_anterior_id
				WHERE s.alumno_deporte_id = ? ORDER BY s.id""", String.class, a.taekwondo());
	}

	private long ultima(Alumno a) {
		return jdbc.queryForObject("SELECT MAX(id) FROM ascenso_grado WHERE alumno_deporte_id = ?", Long.class,
				a.taekwondo());
	}

	private void vista(Alumno a, String tipo, long clave) {
		jdbc.update("INSERT INTO celebracion_vista (organizacion_id, usuario_id, alumno_id, tipo, clave)"
				+ " VALUES (?, ?, ?, ?, ?)", e.org, e.gestor, a.id(), tipo, clave);
	}

	/** Subidas y celebraciones vistas que quedan de ese alumno. */
	private int rastro(Alumno a) {
		return cuenta("SELECT COUNT(*) FROM ascenso_grado WHERE alumno_deporte_id IN (?, ?)", a.taekwondo(),
				a.kickboxing()) + cuenta("SELECT COUNT(*) FROM celebracion_vista WHERE alumno_id = ?", a.id());
	}
}
