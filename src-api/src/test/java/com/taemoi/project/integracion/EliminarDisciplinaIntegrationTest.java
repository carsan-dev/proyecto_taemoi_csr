package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.util.List;
import java.util.Map;
import java.util.concurrent.Future;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.entities.ProductoAlumno;

/**
 * Eliminar una disciplina de un alumno ({@code DELETE /api/alumnos/{id}/deportes/{deporte}}), contra MySQL y por HTTP:
 * qué pasa con sus exámenes y sus cargos, y los cruces con un cobro y con las demás operaciones sobre la misma
 * inscripción (ediciones simultáneas, pieza 2a).
 */
class EliminarDisciplinaIntegrationTest extends CrucesDeDinero {

	private static final String CON_EXAMEN_PAGADO = "Esta disciplina tiene un examen pagado y no se ha eliminado. Puedes "
			+ "desactivarla, o devolver o revertir antes el cobro.";

	// ================================================================== sin exámenes

	@Test
	void sinExamenes_204_yLosCargosSoloPierdenLaDisciplina() throws Exception {
		Alumno alumno = alumno();
		long pagado = cargo(alumno, alumno.taekwondo());
		assertEquals(200, estado(pagar(pagado)));
		long pendiente = cargo(alumno, alumno.taekwondo());
		long cancelado = cargo(alumno, alumno.taekwondo());
		jdbc.update("UPDATE producto_alumno SET cancelado_en = NOW(6), motivo_cancelacion = 'IT' WHERE id = ?", cancelado);
		long deLaOtra = cargo(alumno, alumno.kickboxing());
		Map<String, Object> esperado = todoLoDe(alumno);
		assertEquals(4, filas(esperado, "producto_alumno").size());
		for (Map<String, Object> cargo : filas(esperado, "producto_alumno")) {
			if (!cargo.get("id").equals(deLaOtra)) {
				cargo.put("alumno_deporte_id", null);
			}
		}
		sinTaekwondo(esperado, alumno);

		assertEquals(204, estado(eliminarDisciplina(alumno, "TAEKWONDO")));

		assertEquals(esperado, todoLoDe(alumno));
		assertEquals("pagado", dinero(pagado));
		assertEquals("sin pagar", dinero(pendiente));
	}

	/** Un cargo antiguo llega al alumno solo por la disciplina: al perderla, se queda con su alumno. */
	@Test
	void cargoAntiguoSinAlumno_204_yConservaASuAlumno() throws Exception {
		Alumno alumno = alumno();
		long antiguo = cargo(alumno, alumno.taekwondo());
		jdbc.update("UPDATE producto_alumno SET alumno_id = NULL WHERE id = ?", antiguo);
		Map<String, Object> esperado = fila("producto_alumno", antiguo);
		esperado.put("alumno_id", alumno.id());
		esperado.put("alumno_deporte_id", null);

		assertEquals(204, estado(eliminarDisciplina(alumno, "TAEKWONDO")));

		assertEquals(esperado, fila("producto_alumno", antiguo));
		// La tesorería sigue sabiendo de quién es.
		assertEquals(200, estado(pagar(antiguo)));
		assertEquals(List.of("ACTIVO"), cobrosDe(alumno.id()));
	}

	@Test
	void ultimaDisciplinaActiva_400_yNadaCambia() throws Exception {
		Alumno alumno = alumno();
		jdbc.update("UPDATE alumno_deporte SET activo = FALSE WHERE id = ?", alumno.kickboxing());
		cargo(alumno, alumno.taekwondo());
		Map<String, Object> antes = todoLoDe(alumno);
		MvcResult r = peticion(eliminarDisciplina(alumno, "TAEKWONDO"));
		assertEquals(400, r.getResponse().getStatus());
		assertEquals("No se puede eliminar el último deporte del alumno. Debe practicar al menos un deporte.", cuerpo(r));
		assertEquals(antes, todoLoDe(alumno));
	}

	/**
	 * Al borrar por sentencia no actúan los cascade de JPA: si otra tabla apunta a la disciplina, hay que revisarlo. Las
	 * subidas de grado (V32_22) caen con ella por la base (ON DELETE CASCADE).
	 */
	@Test
	void soloCargosInscripcionesYSubidasDeGradoApuntanALaDisciplinaDelAlumno() {
		assertEquals(List.of("alumno_convocatoria", "ascenso_grado", "producto_alumno"), jdbc.queryForList("""
				SELECT LOWER(table_name) AS t FROM information_schema.key_column_usage
				WHERE table_schema = DATABASE() AND LOWER(referenced_table_name) = 'alumno_deporte' ORDER BY t""",
				String.class));
		assertEquals(List.of("alumno_convocatoria", "ascenso_grado", "producto_alumno"), jdbc.queryForList("""
				SELECT LOWER(table_name) AS t FROM information_schema.columns
				WHERE table_schema = DATABASE() AND LOWER(column_name) LIKE '%alumno_deporte%' ORDER BY t""", String.class));
	}

	// ================================================================== con exámenes

	@Test
	void examenesSinPagar_204_borraLasInscripcionesYSusCargos_tambienDeConvocatoriasPasadas() throws Exception {
		Alumno alumno = alumno();
		Examen pasado = examen(alumno, "2024-06-01");
		Examen proximo = examen(alumno);
		Examen deOtro = inscribirEn(proximo.convocatoria(), alumno());
		Examen deLaOtraDisciplina = examenDeKickboxing(alumno);
		long mensualidad = cargo(alumno, alumno.taekwondo());
		Map<String, Object> ajeno = fila("alumno_convocatoria", deOtro.inscripcion());
		Map<String, Object> otra = fila("alumno_convocatoria", deLaOtraDisciplina.inscripcion());

		assertEquals(204, estado(eliminarDisciplina(alumno, "TAEKWONDO")));

		assertQuitado(pasado);
		assertQuitado(proximo);
		assertFalse(existe("alumno_deporte", alumno.taekwondo()));
		assertTrue(existe("convocatoria", proximo.convocatoria()));
		assertEquals(ajeno, fila("alumno_convocatoria", deOtro.inscripcion()));
		assertEquals(otra, fila("alumno_convocatoria", deLaOtraDisciplina.inscripcion()));
		assertTrue(existe("producto_alumno", deLaOtraDisciplina.cargo()));
		assertTrue(existe("producto_alumno", mensualidad));
	}

	@Test
	void unExamenPagadoYOtroNo_409_conSuTexto_yNadaCambia() throws Exception {
		Alumno alumno = alumno();
		examen(alumno);
		Examen pagado = examen(alumno, "2024-06-01");
		assertEquals(200, estado(pagar(pagado)));
		examenDevuelto(alumno);
		cargo(alumno, alumno.taekwondo());

		// El texto, sin JSON alrededor: el diálogo del panel pinta el cuerpo tal cual.
		assertRechazado(alumno);

		revertir(pagado);
		assertEquals(204, estado(eliminarDisciplina(alumno, "TAEKWONDO")), "revertido el cobro, como dice el texto");
	}

	/** Pagado antes de que hubiera registro de cobros: no tiene fila en {@code cobro}, pero está pagado. */
	@Test
	void examenPagadoAntiguoSinFilaDeCobro_409_yNadaCambia() throws Exception {
		Alumno alumno = alumno();
		Examen examen = examen(alumno);
		// Manda el cargo, aunque la inscripción diga otra cosa.
		jdbc.update("UPDATE producto_alumno SET pagado = 1, fecha_pago = '2022-01-01' WHERE id = ?", examen.cargo());
		assertRechazado(alumno);
		jdbc.update("UPDATE alumno_convocatoria SET pagado = 1 WHERE id = ?", examen.inscripcion());
		assertRechazado(alumno);
	}

	@Test
	void inscripcionAntiguaSinCargo_pagada409_ySinPagar204() throws Exception {
		Alumno alumno = alumno();
		Examen examen = examen(alumno);
		jdbc.update("UPDATE alumno_convocatoria SET producto_alumno_id = NULL, pagado = 1 WHERE id = ?", examen.inscripcion());
		jdbc.update("DELETE FROM producto_alumno WHERE id = ?", examen.cargo());
		assertRechazado(alumno);

		jdbc.update("UPDATE alumno_convocatoria SET pagado = 0 WHERE id = ?", examen.inscripcion());
		assertEquals(204, estado(eliminarDisciplina(alumno, "TAEKWONDO")));
		assertQuitado(examen);
	}

	/** Las inscripciones más antiguas pueden no apuntar a la disciplina del alumno: cuentan por la de su convocatoria. */
	@Test
	void inscripcionAntiguaSinDisciplina_cuentaPorLaDeSuConvocatoria() throws Exception {
		Alumno alumno = alumno();
		Examen examen = examen(alumno);
		Examen deLaOtra = examenDeKickboxing(alumno);
		jdbc.update("UPDATE alumno_convocatoria SET alumno_deporte_id = NULL WHERE alumno_id = ?", alumno.id());
		assertEquals(200, estado(pagar(examen)));
		assertRechazado(alumno);

		revertir(examen);
		assertEquals(204, estado(eliminarDisciplina(alumno, "TAEKWONDO")));
		assertQuitado(examen);
		assertTrue(existe("alumno_convocatoria", deLaOtra.inscripcion()));
	}

	@Test
	void examenDevuelto_204_borraLaInscripcion_yConservaCargoCobroYDevolucion() throws Exception {
		Alumno alumno = alumno();
		examenDevuelto(alumno);
		Map<String, Object> esperado = todoLoDe(alumno);
		assertEquals(1, filas(esperado, "cobro").size());
		assertEquals(1, filas(esperado, "movimiento_caja").size());
		filas(esperado, "alumno_convocatoria").clear();
		sinTaekwondo(esperado, alumno);

		assertEquals(204, estado(eliminarDisciplina(alumno, "TAEKWONDO")));

		assertEquals(esperado, todoLoDe(alumno));
	}

	/** Un cargo de examen que además apunta a la disciplina está en los dos conjuntos: se trata una sola vez. */
	@Test
	void cargoDeExamenQueTambienApuntaALaDisciplina_seTrataUnaVez() throws Exception {
		Alumno conPendiente = alumno();
		Examen pendiente = examen(conPendiente);
		Alumno conDevuelto = alumno();
		Examen devuelto = examenDevuelto(conDevuelto);
		String apuntar = "UPDATE producto_alumno SET alumno_deporte_id = ? WHERE id = ?";
		jdbc.update(apuntar, conPendiente.taekwondo(), pendiente.cargo());
		jdbc.update(apuntar, conDevuelto.taekwondo(), devuelto.cargo());
		Map<String, Object> cargo = fila("producto_alumno", devuelto.cargo());
		cargo.put("alumno_deporte_id", null);

		assertEquals(204, estado(eliminarDisciplina(conPendiente, "TAEKWONDO")));
		assertQuitado(pendiente);
		assertEquals(204, estado(eliminarDisciplina(conDevuelto, "TAEKWONDO")));
		assertFalse(existe("alumno_convocatoria", devuelto.inscripcion()));
		assertEquals(cargo, fila("producto_alumno", devuelto.cargo()));
		assertEquals("pagado", dinero(devuelto.cargo()));
	}

	/** Con todo lo que se borra ya cargado en la sesión de la petición: nada vuelve ni se queda. */
	@Test
	void conTodoCargadoEnLaSesion_204_yLasFilasDesaparecen() throws Exception {
		Alumno alumno = alumno();
		Examen examen = examen(alumno);
		long mensualidad = cargo(alumno, alumno.taekwondo());
		enSesionDePeticion(sesion -> {
			AlumnoDeporte disciplina = sesion.find(AlumnoDeporte.class, alumno.taekwondo());
			assertEquals(1, disciplina.getConvocatorias().size());
			assertEquals(2, disciplina.getAlumno().getDeportes().size());
			assertEquals(2, disciplina.getAlumno().getProductosAlumno().size());
			assertEquals(1, disciplina.getAlumno().getConvocatorias().size());
			assertEquals(1, disciplina.getConvocatorias().get(0).getConvocatoria().getAlumnosConvocatoria().size());
			assertEquals(alumno.taekwondo(),
					sesion.find(ProductoAlumno.class, mensualidad).getAlumnoDeporte().getId().longValue());
			assertEquals(204, estado(eliminarDisciplina(alumno, "TAEKWONDO")));
		});
		assertQuitado(examen);
		assertFalse(existe("alumno_deporte", alumno.taekwondo()));
		assertNull(fila("producto_alumno", mensualidad).get("alumno_deporte_id"));
	}

	/** El responsable de una sede no borra ni suelta un cargo de examen que sigue en otra sede. */
	@Test
	void responsableDeSede_conElCargoDeExamenDeOtraSede_403_yNadaCambia() throws Exception {
		String responsable = e.token(jwtService, usuarios, e.respA);
		Alumno alumno = alumno();
		Examen examen = examen(alumno);
		long mensualidad = cargo(alumno, alumno.taekwondo());
		jdbc.update("UPDATE producto_alumno SET sede_id = ? WHERE id IN (?, ?)", e.sB, examen.cargo(), mensualidad);
		Map<String, Object> antes = todoLoDe(alumno);

		MvcResult r = peticion(eliminarDisciplina(alumno, "TAEKWONDO"), responsable);
		assertEquals(403, r.getResponse().getStatus());
		assertEquals("Acceso denegado.", cuerpo(r));
		assertEquals(antes, todoLoDe(alumno));

		// Los demás cargos, como hasta ahora: solo pierden la disciplina, sean de la sede que sean.
		jdbc.update("UPDATE producto_alumno SET sede_id = ? WHERE id = ?", e.sA, examen.cargo());
		assertEquals(204, peticion(eliminarDisciplina(alumno, "TAEKWONDO"), responsable).getResponse().getStatus());
		assertQuitado(examen);
		assertTrue(existe("producto_alumno", mensualidad));
	}

	// ================================================================== mientras se cobra

	@Test
	void cruce_cobrarUnCargo_yEliminarLaDisciplina() throws Exception {
		repetir("cobro de un cargo, antes que eliminar la disciplina", () -> {
			Alumno alumno = alumno();
			long cargo = cargo(alumno, alumno.taekwondo());
			// El cobro ya tiene el cargo y espera al alumno para guardar su fila.
			try (Cruce cruce = new Cruce("alumno", alumno.id())) {
				Future<Integer> cobro = cruce.lanzar(pagar(cargo));
				Future<Integer> eliminacion = cruce.lanzar(eliminarDisciplina(alumno, "TAEKWONDO"));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cobro), resultado(eliminacion));
				return cruce.resultado(cargoConservado(alumno, cargo, estados), estados, dinero(cargo));
			}
		});
		repetir("cobro de un cargo, después de eliminar la disciplina", () -> {
			Alumno alumno = alumno();
			long cargo = cargo(alumno, alumno.taekwondo());
			try (Cruce cruce = new Cruce("alumno_deporte", alumno.taekwondo())) {
				Future<Integer> eliminacion = cruce.lanzar(eliminarDisciplina(alumno, "TAEKWONDO"));
				Future<Integer> cobro = cruce.lanzar(pagar(cargo));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cobro), resultado(eliminacion));
				return cruce.resultado(cargoConservado(alumno, cargo, estados), estados, dinero(cargo));
			}
		});
		repetir("cobro de un cargo y eliminar la disciplina, a la vez", () -> {
			Alumno alumno = alumno();
			long cargo = cargo(alumno, alumno.taekwondo());
			List<Integer> estados = aLaVez(pagar(cargo), eliminarDisciplina(alumno, "TAEKWONDO"));
			return veredicto(cargoConservado(alumno, cargo, estados), estados, dinero(cargo));
		});
	}

	private boolean cargoConservado(Alumno alumno, long cargo, List<Integer> estados) {
		Map<String, Object> fila = fila("producto_alumno", cargo);
		return estados.equals(List.of(200, 204)) && dinero(cargo).equals("pagado")
				&& fila.get("alumno_deporte_id") == null && fila.get("alumno_id").equals(alumno.id())
				&& !existe("alumno_deporte", alumno.taekwondo());
	}

	@Test
	void cruce_cobrarUnExamen_yEliminarLaDisciplina() throws Exception {
		repetir("cobro de un examen, antes que eliminar la disciplina", () -> {
			Alumno alumno = alumno();
			Examen examen = examen(alumno);
			try (Cruce cruce = new Cruce("alumno", alumno.id())) {
				Future<Integer> cobro = cruce.lanzar(pagar(examen));
				Future<Integer> eliminacion = cruce.lanzar(eliminarDisciplina(alumno, "TAEKWONDO"));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cobro), resultado(eliminacion));
				return cruce.resultado(estados.equals(List.of(200, 409)) && examenPagado(alumno, examen), estados,
						situacion(alumno, examen));
			}
		});
		repetir("cobro de un examen, después de eliminar la disciplina", () -> {
			Alumno alumno = alumno();
			Examen examen = examen(alumno);
			try (Cruce cruce = new Cruce("alumno_deporte", alumno.taekwondo())) {
				Future<Integer> eliminacion = cruce.lanzar(eliminarDisciplina(alumno, "TAEKWONDO"));
				Future<Integer> cobro = cruce.lanzar(pagar(examen));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cobro), resultado(eliminacion));
				return cruce.resultado(estados.equals(List.of(400, 204)) && examenEliminado(alumno, examen), estados,
						situacion(alumno, examen));
			}
		});
		repetir("cobro de un examen y eliminar la disciplina, a la vez", () -> {
			Alumno alumno = alumno();
			Examen examen = examen(alumno);
			List<Integer> estados = aLaVez(pagar(examen), eliminarDisciplina(alumno, "TAEKWONDO"));
			boolean correcto = estados.equals(List.of(200, 409)) && examenPagado(alumno, examen)
					|| estados.equals(List.of(400, 204)) && examenEliminado(alumno, examen);
			return veredicto(correcto, estados, situacion(alumno, examen));
		});
	}

	private boolean examenPagado(Alumno alumno, Examen examen) {
		return dinero(examen.cargo()).equals("pagado") && existe("alumno_convocatoria", examen.inscripcion())
				&& existe("alumno_deporte", alumno.taekwondo());
	}

	private boolean examenEliminado(Alumno alumno, Examen examen) {
		return !existe("producto_alumno", examen.cargo()) && !existe("alumno_convocatoria", examen.inscripcion())
				&& !existe("alumno_deporte", alumno.taekwondo()) && cobrosDe(alumno.id()).isEmpty();
	}

	private String situacion(Alumno alumno, Examen examen) {
		return "cargo " + dinero(examen.cargo()) + ", inscripción "
				+ (existe("alumno_convocatoria", examen.inscripcion()) ? "sí" : "no") + ", disciplina "
				+ (existe("alumno_deporte", alumno.taekwondo()) ? "sí" : "no") + ", cobros " + cobrosDe(alumno.id());
	}

	// ================================================================== con las demás operaciones

	@Test
	void cruce_quitarDeLaConvocatoria_yEliminarLaDisciplina() throws Exception {
		repetir("quitar de la convocatoria, antes que eliminar la disciplina", () -> {
			Alumno alumno = alumno();
			Examen examen = examen(alumno);
			try (Cruce cruce = new Cruce("alumno_convocatoria", examen.inscripcion())) {
				Future<Integer> quitar = cruce.lanzar(quitar(examen));
				Future<Integer> eliminacion = cruce.lanzar(eliminarDisciplina(alumno, "TAEKWONDO"));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(quitar), resultado(eliminacion));
				return cruce.resultado(estados.equals(List.of(204, 204)) && examenEliminado(alumno, examen), estados,
						situacion(alumno, examen));
			}
		});
		repetir("quitar de la convocatoria, después de eliminar la disciplina", () -> {
			Alumno alumno = alumno();
			Examen examen = examen(alumno);
			try (Cruce cruce = new Cruce("alumno_deporte", alumno.taekwondo())) {
				Future<Integer> eliminacion = cruce.lanzar(eliminarDisciplina(alumno, "TAEKWONDO"));
				Future<Integer> quitar = cruce.lanzar(quitar(examen));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(quitar), resultado(eliminacion));
				return cruce.resultado(estados.equals(List.of(400, 204)) && examenEliminado(alumno, examen), estados,
						situacion(alumno, examen));
			}
		});
		repetir("quitar de la convocatoria y eliminar la disciplina, a la vez", () -> {
			Alumno alumno = alumno();
			Examen examen = examen(alumno);
			List<Integer> estados = aLaVez(quitar(examen), eliminarDisciplina(alumno, "TAEKWONDO"));
			return veredicto(List.of(204, 400).contains(estados.get(0)) && estados.get(1) == 204
					&& examenEliminado(alumno, examen), estados, situacion(alumno, examen));
		});
	}

	@Test
	void cruce_inscribirEnUnaConvocatoria_yEliminarLaDisciplina() throws Exception {
		repetir("inscribir, antes que eliminar la disciplina", () -> {
			Alumno alumno = alumno();
			long convocatoria = convocatoria();
			// Al inscribir ya se tiene la disciplina y se espera al alumno para crear el cargo.
			try (Cruce cruce = new Cruce("alumno", alumno.id())) {
				Future<Integer> inscripcion = cruce.lanzar(inscribir(convocatoria, alumno));
				Future<Integer> eliminacion = cruce.lanzar(eliminarDisciplina(alumno, "TAEKWONDO"));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(inscripcion), resultado(eliminacion));
				return cruce.resultado(estados.equals(List.of(200, 409)) && inscritoEntero(alumno, convocatoria), estados,
						inscripciones(alumno, convocatoria));
			}
		});
		repetir("inscribir, después de eliminar la disciplina", () -> {
			Alumno alumno = alumno();
			long convocatoria = convocatoria();
			// Al eliminar se bloquean las dos disciplinas, por id: ya se tiene la de taekwondo y se espera la otra.
			try (Cruce cruce = new Cruce("alumno_deporte", alumno.kickboxing())) {
				Future<Integer> eliminacion = cruce.lanzar(eliminarDisciplina(alumno, "TAEKWONDO"));
				Future<Integer> inscripcion = cruce.lanzar(inscribir(convocatoria, alumno));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(inscripcion), resultado(eliminacion));
				return cruce.resultado(estados.equals(List.of(400, 204)) && sinRastro(alumno, convocatoria), estados,
						inscripciones(alumno, convocatoria));
			}
		});
		repetir("inscribir y eliminar la disciplina, a la vez", () -> {
			Alumno alumno = alumno();
			long convocatoria = convocatoria();
			List<Integer> estados = aLaVez(inscribir(convocatoria, alumno), eliminarDisciplina(alumno, "TAEKWONDO"));
			boolean correcto = switch (estados.toString()) {
				// 200 y 204: se eliminó con la inscripción ya hecha, así que se borró con su cargo.
				case "[200, 204]", "[400, 204]" -> sinRastro(alumno, convocatoria);
				case "[200, 409]" -> inscritoEntero(alumno, convocatoria);
				default -> false;
			};
			return veredicto(correcto, estados, inscripciones(alumno, convocatoria));
		});
	}

	private boolean inscritoEntero(Alumno alumno, long convocatoria) {
		return existe("alumno_deporte", alumno.taekwondo()) && cuenta("""
				SELECT COUNT(*) FROM alumno_convocatoria ac JOIN producto_alumno pa ON pa.id = ac.producto_alumno_id
				WHERE ac.convocatoria_id = ? AND ac.alumno_id = ? AND ac.alumno_deporte_id = ?""", convocatoria, alumno.id(),
				alumno.taekwondo()) == 1;
	}

	private boolean sinRastro(Alumno alumno, long convocatoria) {
		return !existe("alumno_deporte", alumno.taekwondo())
				&& inscripciones(alumno, convocatoria).equals("0 inscripciones y 0 cargos");
	}

	/**
	 * Bajar las rayas desde las 10 medias saca al alumno de sus convocatorias y bloquea primero la disciplina y después los
	 * cargos, al revés que aquí: una de las dos puede recibir el 409 de «vuelve a intentarlo», pero nada queda a medias.
	 */
	@Test
	void cruce_bajarLasRayas_yEliminarLaDisciplina_nadaAMedias() throws Exception {
		jdbc.update("UPDATE disciplina SET rallas_activas = TRUE WHERE id = ?", e.disciplina);
		try {
			repetir("bajar las rayas y eliminar la disciplina, a la vez", () -> {
				Alumno alumno = alumno();
				jdbc.update("INSERT INTO alumno_grupo (grupo_id, alumno_id) VALUES (?, ?)", e.gA, alumno.id());
				jdbc.update("UPDATE alumno_deporte SET medias_rallas = 10 WHERE id = ?", alumno.taekwondo());
				Examen examen = examen(alumno);
				List<Integer> estados = aLaVez(post("/api/grupos/" + e.gA + "/alumnos/" + alumno.id() + "/rallas")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"paso\":-1,\"confirmarQuitarApto\":true,\"pasesABorrar\":[],\"convocatoriasASalir\":["
								+ examen.convocatoria() + "]}"),
						eliminarDisciplina(alumno, "TAEKWONDO"));
				boolean sinExamen = !existe("producto_alumno", examen.cargo())
						&& !existe("alumno_convocatoria", examen.inscripcion());
				boolean correcto = switch (estados.get(1)) {
					case 204 -> estados.get(0) < 500 && sinExamen && !existe("alumno_deporte", alumno.taekwondo());
					case 409 -> estados.get(0) == 200 && sinExamen && existe("alumno_deporte", alumno.taekwondo());
					default -> false;
				};
				return veredicto(correcto, estados);
			});
		} finally {
			jdbc.update("UPDATE disciplina SET rallas_activas = FALSE WHERE id = ?", e.disciplina);
		}
	}

	/** Dos personas eliminan a la vez las dos únicas disciplinas del alumno: se queda con una. */
	@Test
	void cruce_eliminarLasDosDisciplinas_seQuedaConUna() throws Exception {
		repetir("eliminar las dos únicas disciplinas, esperando las dos", () -> {
			Alumno alumno = alumno();
			try (Cruce cruce = new Cruce("alumno_deporte", alumno.taekwondo())) {
				Future<Integer> una = cruce.lanzar(eliminarDisciplina(alumno, "TAEKWONDO"));
				Future<Integer> otra = cruce.lanzar(eliminarDisciplina(alumno, "KICKBOXING"));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(una), resultado(otra));
				return cruce.resultado(quedaUna(alumno, estados), "quedan " + disciplinas(alumno));
			}
		});
		repetir("eliminar las dos únicas disciplinas, a la vez", () -> {
			Alumno alumno = alumno();
			List<Integer> estados = aLaVez(eliminarDisciplina(alumno, "TAEKWONDO"),
					eliminarDisciplina(alumno, "KICKBOXING"));
			return veredicto(quedaUna(alumno, estados), "quedan " + disciplinas(alumno));
		});
	}

	private boolean quedaUna(Alumno alumno, List<Integer> estados) {
		return estados.stream().sorted().toList().equals(List.of(204, 400)) && disciplinas(alumno) == 1;
	}

	private int disciplinas(Alumno alumno) {
		return cuenta("SELECT COUNT(*) FROM alumno_deporte WHERE alumno_id = ? AND activo = TRUE", alumno.id());
	}

	// ------------------------------------------------------------------ utilidades

	private void assertRechazado(Alumno alumno) throws Exception {
		Map<String, Object> antes = todoLoDe(alumno);
		MvcResult r = peticion(eliminarDisciplina(alumno, "TAEKWONDO"));
		assertEquals(409, r.getResponse().getStatus());
		assertEquals(CON_EXAMEN_PAGADO, cuerpo(r));
		assertEquals(antes, todoLoDe(alumno));
	}

	private void assertQuitado(Examen examen) {
		assertFalse(existe("alumno_convocatoria", examen.inscripcion()), "la inscripción");
		assertFalse(existe("producto_alumno", examen.cargo()), "el cargo");
	}

	private void revertir(Examen examen) {
		jdbc.update("UPDATE cobro SET estado = 'ANULADO' WHERE producto_alumno_id = ?", examen.cargo());
		jdbc.update("UPDATE producto_alumno SET pagado = 0 WHERE id = ?", examen.cargo());
	}

	/** La disciplina de prueba no tiene grados: la inscripción, a mano. */
	private Examen examenDeKickboxing(Alumno alumno) {
		long convocatoria = convocatoria("2027-06-01", kickboxing);
		long cargo = cargo(alumno, null, null);
		jdbc.update("""
				INSERT INTO alumno_convocatoria (cuantia_examen, pagado, alumno_id, convocatoria_id, organizacion_id,
				  producto_alumno_id, alumno_deporte_id) VALUES (30, 0, ?, ?, ?, ?, ?)""", alumno.id(), convocatoria, e.org,
				cargo, alumno.kickboxing());
		return examenDe(convocatoria, alumno);
	}

	private static void sinTaekwondo(Map<String, Object> todo, Alumno alumno) {
		filas(todo, "alumno_deporte").removeIf(fila -> fila.get("id").equals(alumno.taekwondo()));
	}

	@SuppressWarnings("unchecked")
	private static List<Map<String, Object>> filas(Map<String, Object> todo, String tabla) {
		return (List<Map<String, Object>>) todo.get(tabla);
	}
}
