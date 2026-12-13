package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.util.List;
import java.util.Map;
import java.util.concurrent.Future;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.test.web.servlet.MvcResult;

import com.taemoi.project.services.impl.AlumnoServiceImpl;

/**
 * Eliminar a un alumno ({@code DELETE /api/alumnos/{id}}) a la vez que se le cobra, contra MySQL: la regla 287 (con
 * pagos, 409) se cumple también si el pago llega en ese momento (ediciones simultáneas, pieza 2a).
 */
class EliminarAlumnoConCobroIntegrationTest extends CrucesDeDinero {

	@ParameterizedTest
	@ValueSource(booleans = { false, true })
	void sinPagos_200_conSusCargosEInscripciones(boolean conTodoCargadoEnLaSesion) throws Exception {
		Alumno alumno = alumno();
		Examen examen = examen(alumno);
		long mensualidad = cargo(alumno, alumno.taekwondo());
		if (conTodoCargadoEnLaSesion) {
			enSesionDePeticion(sesion -> {
				var ficha = sesion.find(com.taemoi.project.entities.Alumno.class, alumno.id());
				assertEquals(2, ficha.getProductosAlumno().size());
				assertEquals(1, ficha.getConvocatorias().size());
				assertEquals(1, ficha.getConvocatorias().get(0).getConvocatoria().getAlumnosConvocatoria().size());
				assertEquals(1, ficha.getDeportes().stream().mapToInt(d -> d.getConvocatorias().size()).sum());
				assertEquals(200, estado(eliminar(alumno)));
			});
		} else {
			assertEquals(200, estado(eliminar(alumno)));
		}
		assertTrue(eliminadoSinCobros(alumno), todoLoDe(alumno).toString());
		assertFalse(existe("alumno_convocatoria", examen.inscripcion()));
		assertFalse(existe("producto_alumno", examen.cargo()));
		assertFalse(existe("producto_alumno", mensualidad));
		assertEquals(404, estado(eliminar(alumno)));
	}

	@Test
	void conUnPago_409_yNadaCambia() throws Exception {
		Alumno alumno = alumno();
		examen(alumno);
		assertEquals(200, estado(pagar(cargo(alumno, alumno.taekwondo()))));
		Map<String, Object> antes = todoLoDe(alumno);
		MvcResult r = peticion(eliminar(alumno));
		assertEquals(409, r.getResponse().getStatus());
		assertTrue(cuerpo(r).contains(AlumnoServiceImpl.ALUMNO_CON_PAGOS));
		assertEquals(antes, todoLoDe(alumno));
	}

	// ================================================================== mientras se cobra

	@Test
	void cruce_cobrarUnCargo_yEliminarAlAlumno() throws Exception {
		repetir("cobro de un cargo, antes que eliminar al alumno", () -> {
			Alumno alumno = alumno();
			long cargo = cargo(alumno, alumno.taekwondo());
			cargo(alumno, alumno.taekwondo());
			// El cobro ya tiene el cargo y espera al alumno para guardar su fila.
			try (Cruce cruce = new Cruce("alumno", alumno.id())) {
				Future<Integer> cobro = cruce.lanzar(pagar(cargo));
				Future<Integer> eliminacion = cruce.lanzar(eliminar(alumno));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cobro), resultado(eliminacion));
				return cruce.resultado(estados.equals(List.of(200, 409)) && sigueConSuPago(alumno, cargo, 2), estados,
						situacion(alumno, cargo));
			}
		});
		repetir("cobro de un cargo, después de eliminar al alumno", () -> {
			Alumno alumno = alumno();
			long cargo = cargo(alumno, alumno.taekwondo());
			cargo(alumno, alumno.taekwondo());
			try (Cruce cruce = new Cruce("alumno_deporte", alumno.taekwondo())) {
				Future<Integer> eliminacion = cruce.lanzar(eliminar(alumno));
				Future<Integer> cobro = cruce.lanzar(pagar(cargo));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cobro), resultado(eliminacion));
				return cruce.resultado(estados.equals(List.of(404, 200)) && eliminadoSinCobros(alumno), estados,
						situacion(alumno, cargo));
			}
		});
		repetir("cobro de un cargo y eliminar al alumno, a la vez", () -> {
			Alumno alumno = alumno();
			long cargo = cargo(alumno, alumno.taekwondo());
			cargo(alumno, alumno.taekwondo());
			List<Integer> estados = aLaVez(pagar(cargo), eliminar(alumno));
			return veredicto(estados.equals(List.of(200, 409)) && sigueConSuPago(alumno, cargo, 2)
					|| estados.equals(List.of(404, 200)) && eliminadoSinCobros(alumno), estados, situacion(alumno, cargo));
		});
	}

	@Test
	void cruce_cobrarUnExamen_yEliminarAlAlumno() throws Exception {
		repetir("cobro de un examen, antes que eliminar al alumno", () -> {
			Alumno alumno = alumno();
			Examen examen = examen(alumno);
			try (Cruce cruce = new Cruce("alumno", alumno.id())) {
				Future<Integer> cobro = cruce.lanzar(pagar(examen));
				Future<Integer> eliminacion = cruce.lanzar(eliminar(alumno));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cobro), resultado(eliminacion));
				return cruce.resultado(estados.equals(List.of(200, 409)) && sigueConSuPago(alumno, examen.cargo(), 1)
						&& existe("alumno_convocatoria", examen.inscripcion()), estados, situacion(alumno, examen.cargo()));
			}
		});
		repetir("cobro de un examen, después de eliminar al alumno", () -> {
			Alumno alumno = alumno();
			Examen examen = examen(alumno);
			try (Cruce cruce = new Cruce("alumno_deporte", alumno.taekwondo())) {
				Future<Integer> eliminacion = cruce.lanzar(eliminar(alumno));
				Future<Integer> cobro = cruce.lanzar(pagar(examen));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cobro), resultado(eliminacion));
				return cruce.resultado(estados.equals(List.of(400, 200)) && eliminadoSinCobros(alumno), estados,
						situacion(alumno, examen.cargo()));
			}
		});
		repetir("cobro de un examen y eliminar al alumno, a la vez", () -> {
			Alumno alumno = alumno();
			Examen examen = examen(alumno);
			List<Integer> estados = aLaVez(pagar(examen), eliminar(alumno));
			return veredicto(estados.equals(List.of(200, 409)) && sigueConSuPago(alumno, examen.cargo(), 1)
					|| estados.equals(List.of(400, 200)) && eliminadoSinCobros(alumno), estados,
					situacion(alumno, examen.cargo()));
		});
	}

	// ================================================================== con las demás operaciones

	@Test
	void cruce_inscribirEnUnaConvocatoria_yEliminarAlAlumno() throws Exception {
		repetir("inscribir, antes que eliminar al alumno", () -> {
			Alumno alumno = alumno();
			long convocatoria = convocatoria();
			try (Cruce cruce = new Cruce("alumno", alumno.id())) {
				Future<Integer> inscripcion = cruce.lanzar(inscribir(convocatoria, alumno));
				Future<Integer> eliminacion = cruce.lanzar(eliminar(alumno));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(inscripcion), resultado(eliminacion));
				// Con la inscripción recién hecha, a quien elimina se le pide que lo repita: verá lo que hay.
				return cruce.resultado(estados.equals(List.of(200, 409)) && existe("alumno", alumno.id())
						&& inscripciones(alumno, convocatoria).equals("1 inscripciones y 1 cargos"), estados,
						inscripciones(alumno, convocatoria));
			}
		});
		repetir("inscribir y eliminar al alumno, a la vez", () -> {
			Alumno alumno = alumno();
			long convocatoria = convocatoria();
			List<Integer> estados = aLaVez(inscribir(convocatoria, alumno), eliminar(alumno));
			String inscripciones = inscripciones(alumno, convocatoria);
			boolean correcto = estados.get(1) == 200
					? eliminadoSinCobros(alumno) && inscripciones.equals("0 inscripciones y 0 cargos")
					: estados.equals(List.of(200, 409)) && inscripciones.equals("1 inscripciones y 1 cargos");
			return veredicto(correcto, estados, inscripciones);
		});
	}

	@Test
	void cruce_quitarDeLaConvocatoria_yEliminarAlAlumno() throws Exception {
		repetir("quitar de la convocatoria y eliminar al alumno, a la vez", () -> {
			Alumno alumno = alumno();
			Examen examen = examen(alumno);
			List<Integer> estados = aLaVez(quitar(examen), eliminar(alumno));
			return veredicto(List.of(204, 400).contains(estados.get(0)) && estados.get(1) == 200
					&& eliminadoSinCobros(alumno) && !existe("producto_alumno", examen.cargo()), estados);
		});
	}

	/**
	 * Anonimizar bloquea al alumno antes que sus cargos (lo cambia la pieza 3), así que una de las dos puede recibir el 409
	 * de «vuelve a intentarlo». Lo que no puede pasar es que quede nada a medias.
	 */
	@Test
	void cruce_anonimizar_yEliminarAlAlumno_nadaAMedias() throws Exception {
		repetir("anonimizar y eliminar al alumno, a la vez", () -> {
			Alumno alumno = alumno();
			Examen examen = examen(alumno);
			long mensualidad = cargo(alumno, alumno.taekwondo());
			List<Integer> estados = aLaVez(post("/api/alumnos/" + alumno.id() + "/anonimizar"), eliminar(alumno));
			boolean correcto;
			if (estados.get(1) == 200) {
				correcto = estados.get(0) < 500 && eliminadoSinCobros(alumno)
						&& !existe("producto_alumno", examen.cargo()) && !existe("producto_alumno", mensualidad);
			} else {
				correcto = estados.get(1) == 409 && fila("alumno", alumno.id()).get("anonimizado_en") != null
						&& fila("producto_alumno", examen.cargo()).get("cancelado_en") != null
						&& fila("producto_alumno", mensualidad).get("cancelado_en") != null;
			}
			return veredicto(correcto, estados);
		});
	}

	// ------------------------------------------------------------------ utilidades

	private boolean eliminadoSinCobros(Alumno alumno) {
		return todoLoDe(alumno).values().stream().allMatch(List.of()::equals);
	}

	private boolean sigueConSuPago(Alumno alumno, long cargo, int cargos) {
		return existe("alumno", alumno.id()) && dinero(cargo).equals("pagado")
				&& cobrosDe(alumno.id()).equals(List.of("ACTIVO"))
				&& cuenta("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ?", alumno.id()) == cargos;
	}

	private String situacion(Alumno alumno, long cargo) {
		return "alumno " + (existe("alumno", alumno.id()) ? "sí" : "no") + ", cargo " + dinero(cargo) + ", cobros "
				+ cobrosDe(alumno.id());
	}
}
