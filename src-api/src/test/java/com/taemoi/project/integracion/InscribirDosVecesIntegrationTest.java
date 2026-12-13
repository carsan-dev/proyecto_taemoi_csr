package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.util.List;
import java.util.Map;
import java.util.concurrent.Future;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Inscribir a un alumno en una convocatoria en la que ya está ({@code POST /api/alumnos/{convocatoria}/alumno/{id}}),
 * contra MySQL: 409 y ni una segunda inscripción ni otro cargo (ediciones simultáneas, pieza 2a).
 */
class InscribirDosVecesIntegrationTest extends CrucesDeDinero {

	private static final String YA_INSCRITO = "El alumno ya está inscrito en esta convocatoria.";

	@Test
	void yaInscrito_409_sinOtroCargo_yDespuesSeLePuedeQuitar() throws Exception {
		Alumno alumno = alumno();
		Examen examen = examen(alumno);
		Map<String, Object> antes = todoLoDe(alumno);

		for (String peticion : List.of("{\"porRecompensa\":false}", "{\"porRecompensa\":true,\"rojoBordado\":true}")) {
			MvcResult r = peticion(post("/api/alumnos/" + examen.convocatoria() + "/alumno/" + alumno.id())
					.contentType(MediaType.APPLICATION_JSON).content(peticion));
			assertEquals(409, r.getResponse().getStatus());
			// En JSON: la ficha lee message y el aviso general, mensaje. Los 400 de esta ruta siguen yendo como texto.
			assertEquals(Map.of("mensaje", YA_INSCRITO, "message", YA_INSCRITO),
					new ObjectMapper().readValue(cuerpo(r), Map.class));
		}
		assertEquals(antes, todoLoDe(alumno));

		// Aunque ya no sea apto, el motivo es que ya está.
		jdbc.update("UPDATE alumno_deporte SET apto_para_examen = 0 WHERE id = ?", alumno.taekwondo());
		assertEquals(409, estado(inscribir(examen.convocatoria(), alumno)));
		jdbc.update("UPDATE alumno_deporte SET apto_para_examen = 1 WHERE id = ?", alumno.taekwondo());

		assertEquals(204, estado(quitar(examen)));
		assertEquals(200, estado(inscribir(examen.convocatoria(), alumno)), "quitado, se puede volver a inscribir");
	}

	@Test
	void enOtraConvocatoria_uOtroAlumnoEnLaMisma_200() throws Exception {
		Alumno alumno = alumno();
		Examen examen = examen(alumno);
		examen(alumno, "2027-09-01");
		assertEquals(200, estado(inscribir(examen.convocatoria(), alumno())));
		assertEquals(2, cuenta("SELECT COUNT(*) FROM alumno_convocatoria WHERE alumno_id = ?", alumno.id()));
		assertEquals(2, cuenta("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ?", alumno.id()));
	}

	/** {@code docs/multi-escuela/postcheck-inscripciones-dobles.sql} cuenta las dobles que se crearon antes del arreglo. */
	@Test
	void postcheck_cuentaLasDobles_ySoloEsas() throws Exception {
		Alumno unPago = alumno();
		Examen pagado = examen(unPago);
		long convocatoria = pagado.convocatoria();
		inscribirEn(convocatoria, alumno());
		assertEquals(List.of(), dobles(convocatoria));

		assertEquals(200, estado(pagar(pagado)));
		otraVez(convocatoria, unPago);
		Alumno dosPagos = alumno();
		inscribirEn(convocatoria, dosPagos);
		otraVez(convocatoria, dosPagos);
		jdbc.update("UPDATE producto_alumno SET pagado = 1 WHERE alumno_id = ?", dosPagos.id());
		Alumno sinPagar = alumno();
		inscribirEn(convocatoria, sinPagar);
		otraVez(convocatoria, sinPagar);
		otraVez(convocatoria, sinPagar);

		Map<String, Object> fila = dobles(convocatoria).get(0);
		assertEquals(List.of(3, 4, 1, 1), Stream.of("alumnos_repetidos", "inscripciones_de_mas", "con_mas_de_un_pago",
				"sin_ningun_pago").map(columna -> ((Number) fila.get(columna)).intValue()).toList());
	}

	@Test
	void cruce_dosInscripcionesALaVez_unaSola() throws Exception {
		repetir("inscribir dos veces, esperando las dos", () -> {
			Alumno alumno = alumno();
			long convocatoria = convocatoria();
			try (Cruce cruce = new Cruce("alumno_deporte", alumno.taekwondo())) {
				Future<Integer> una = cruce.lanzar(inscribir(convocatoria, alumno));
				Future<Integer> otra = cruce.lanzar(inscribir(convocatoria, alumno));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(una), resultado(otra)).stream().sorted().toList();
				String inscripciones = inscripciones(alumno, convocatoria);
				return cruce.resultado(estados.equals(List.of(200, 409))
						&& inscripciones.equals("1 inscripciones y 1 cargos"), estados, inscripciones);
			}
		});
		repetir("inscribir tres veces, a la vez", () -> {
			Alumno alumno = alumno();
			long convocatoria = convocatoria();
			List<Integer> estados = aLaVez(inscribir(convocatoria, alumno), inscribir(convocatoria, alumno),
					inscribir(convocatoria, alumno)).stream().sorted().toList();
			String inscripciones = inscripciones(alumno, convocatoria);
			return veredicto(estados.equals(List.of(200, 409, 409)) && inscripciones.equals("1 inscripciones y 1 cargos"),
					estados, inscripciones);
		});
	}

	/** Una segunda inscripción con su cargo, como las que creaba la aplicación. */
	private void otraVez(long convocatoria, Alumno alumno) throws Exception {
		Examen otra = examen(alumno);
		jdbc.update("UPDATE alumno_convocatoria SET convocatoria_id = ? WHERE id = ?", convocatoria, otra.inscripcion());
	}

	private List<Map<String, Object>> dobles(long convocatoria) throws Exception {
		return SedesVinculosMigracionIntegrationTest.ejecutarScriptDocs(dataSource, "postcheck-inscripciones-dobles.sql")
				.get(0).stream().filter(fila -> ((Number) fila.get("convocatoria")).longValue() == convocatoria).toList();
	}
}
