package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.doThrow;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.util.List;
import java.util.Map;
import java.util.concurrent.Future;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.taemoi.project.entities.AlumnoConvocatoria;
import com.taemoi.project.services.AscensosDeGrado;

/**
 * Cerrar una convocatoria ({@code PUT /api/convocatorias/{id}/actualizar-grados}) sube a cada inscrito UN grado, el
 * siguiente de su inscripción, aunque se cierre dos veces, falle a mitad y se repita, se cierre a la vez desde dos
 * pantallas o el alumno ya hubiera subido por otro camino. El cierre repetido responde 200. Datos inventados.
 *
 * <p>Cada alumno empieza en AMARILLO y se examina de NARANJA; después van VERDE y ROJO. Los menores pasan antes por
 * AMARILLO_NARANJA.
 */
class CierreDeConvocatoriaIntegrationTest extends CrucesDeFicha {

	private static final String UN_GRADO = "NARANJA [AMARILLO > NARANJA] derecho=false";

	/** Por aquí pasa toda subida de grado, sea cual sea el método que use el cierre. */
	@MockitoSpyBean AscensosDeGrado ascensos;

	private long sistema;

	@BeforeAll
	void completarProgresion() {
		sistema = jdbc.queryForObject("SELECT sistema_grados_id FROM disciplina WHERE id = ?", Long.class, e.disciplina);
		jdbc.update("UPDATE grado SET orden = 11 WHERE sistema_grados_id = ? AND codigo = 'ROJO'", sistema);
		jdbc.update("UPDATE grado SET orden = 3 WHERE sistema_grados_id = ? AND codigo = 'AMARILLO'", sistema);
		nuevoGrado("AMARILLO_NARANJA", 4, "MENORES");
		nuevoGrado("NARANJA", 5, "TODOS");
		nuevoGrado("VERDE", 7, "TODOS");
		producto("EXAMEN", "AMARILLO_NARANJA");
		producto("EXAMEN", "NARANJA");
		producto("EXAMEN", "VERDE");
		producto("RECOMPENSA", "NARANJA");
	}

	// ------------------------------------------------------------------ cierres repetidos

	@Test
	void cerrarDosVeces_subeUnSoloGrado() throws Exception {
		Alumno a = alumno();
		long convocatoria = examen(a).convocatoria();
		assertEquals("NARANJA", jdbc.queryForObject(
				"SELECT grado_siguiente FROM alumno_convocatoria WHERE convocatoria_id = ?", String.class, convocatoria));

		assertEquals(200, estado(cerrar(convocatoria)));
		assertEquals(UN_GRADO, situacion(a));

		repetirCierre(convocatoria);
		assertEquals(UN_GRADO, situacion(a));
	}

	/** Falla el segundo de tres: al repetirlo, el primero no vuelve a subir y los otros dos no se quedan sin subir. */
	@Test
	void elCierreFallaAMitad_yAlRepetirloTodosSubenUnSoloGrado() throws Exception {
		List<Alumno> inscritos = List.of(alumno(), alumno(), alumno());
		long convocatoria = convocatoria();
		for (Alumno a : inscritos) {
			inscribirEn(convocatoria, a);
		}
		doThrow(new RuntimeException("fallo simulado")).doCallRealMethod().when(ascensos)
				.bloquear(inscritos.get(1).taekwondo());
		assertNotEquals(200, estado(cerrar(convocatoria)), "el primer cierre tiene que fallar");

		assertEquals(200, estado(cerrar(convocatoria)));

		assertEquals(List.of(UN_GRADO, UN_GRADO, UN_GRADO), inscritos.stream().map(this::situacion).toList());
	}

	/** El derecho a examen de una convocatoria posterior no es del cierre de la anterior. */
	@Test
	void repetirElCierre_noQuitaElDerechoAExamenConseguidoDespues() throws Exception {
		Alumno a = alumno();
		long primera = examen(a).convocatoria();
		assertEquals(200, estado(cerrar(primera)));
		assertEquals(200, estado(apto(a)));
		assertEquals(200, estado(pagar(examen(a, "2027-12-01"))));
		String antes = situacion(a);
		assertEquals("NARANJA [AMARILLO > NARANJA] derecho=true", antes);

		repetirCierre(primera);

		assertEquals(antes, situacion(a));
	}

	/** Lo mismo si la otra inscripción es antigua: sin disciplina ni cargo, dice ella misma si está pagada. */
	@Test
	void repetirElCierre_noQuitaElDerechoDeUnaInscripcionAntigua() throws Exception {
		Alumno a = alumno();
		long primera = examen(a).convocatoria();
		assertEquals(200, estado(cerrar(primera)));
		assertEquals(200, estado(apto(a)));
		Examen otro = examen(a, "2027-12-01");
		jdbc.update("UPDATE alumno_convocatoria SET alumno_deporte_id = NULL, producto_alumno_id = NULL, pagado = 1 WHERE id = ?",
				otro.inscripcion());
		jdbc.update("UPDATE alumno SET tiene_derecho_examen = 1 WHERE id = ?", a.id());

		assertEquals(200, estado(cerrar(primera)));

		assertEquals("NARANJA [AMARILLO > NARANJA] derecho=true", situacion(a));
	}

	/** Aceptado: sin marca de cierre, devolverle a mano el grado de su inscripción deja que otro cierre lo suba. */
	@Test
	void devueltoAManoAlGradoDeSuInscripcion_otroCierreLoVuelveASubir() throws Exception {
		Alumno a = alumno();
		long convocatoria = examen(a).convocatoria();
		assertEquals(200, estado(cerrar(convocatoria)));
		assertEquals(200, estado(grado(a, "AMARILLO")));

		assertEquals(200, estado(cerrar(convocatoria)));

		assertEquals("NARANJA [AMARILLO > NARANJA, AMARILLO > NARANJA] derecho=false", situacion(a));
	}

	// ------------------------------------------------------------------ el grado de su inscripción

	/** El cambio de año lo pasa a adulto entre la inscripción y el cierre: sube al grado de su examen, no a NARANJA. */
	@Test
	void menorInscrito_queAlCerrarYaEsAdulto_subeAlGradoDeSuExamen() throws Exception {
		Alumno a = alumno();
		nacidoEl(a, "2017-01-01");
		long convocatoria = examen(a).convocatoria();
		nacidoEl(a, "2005-01-01");
		assertNotEquals("[]", pendientes(a));

		assertEquals(200, estado(cerrar(convocatoria)));

		assertEquals("AMARILLO_NARANJA [AMARILLO > AMARILLO_NARANJA] derecho=false", situacion(a));
		assertEquals("[]", pendientes(a));
	}

	/** Las inscripciones antiguas no apuntan a la disciplina del alumno: se busca por la de la convocatoria. */
	@Test
	void inscripcionAntiguaSinDisciplina_subeUnSoloGrado() throws Exception {
		Alumno a = alumno();
		Examen examen = examen(a);
		jdbc.update("UPDATE alumno_convocatoria SET alumno_deporte_id = NULL WHERE id = ?", examen.inscripcion());

		assertEquals(200, estado(cerrar(examen.convocatoria())));
		assertEquals(UN_GRADO, situacion(a));
		assertEquals(200, estado(cerrar(examen.convocatoria())));
		assertEquals(UN_GRADO, situacion(a));
	}

	@Test
	void inscripcionSinSusGrados_noSubeNiFalla() throws Exception {
		for (String columnas : List.of("grado_actual = NULL", "grado_siguiente = NULL",
				"grado_actual = NULL, grado_siguiente = NULL")) {
			Alumno a = alumno();
			Alumno otro = alumno();
			Examen examen = examen(a);
			inscribirEn(examen.convocatoria(), otro);
			jdbc.update("UPDATE alumno_convocatoria SET " + columnas + " WHERE id = ?", examen.inscripcion());

			assertEquals(200, estado(cerrar(examen.convocatoria())), columnas);

			assertEquals("AMARILLO [] derecho=false", situacion(a), columnas);
			assertEquals(UN_GRADO, situacion(otro), columnas);
		}
	}

	@Test
	void gradoSiguienteQueNoExisteEnLaDisciplina_noSubeNiFalla() throws Exception {
		Alumno a = alumno();
		Alumno otro = alumno();
		Examen examen = examen(a);
		inscribirEn(examen.convocatoria(), otro);
		jdbc.update("UPDATE alumno_convocatoria SET grado_siguiente = 'AZUL' WHERE id = ?", examen.inscripcion());
		assertEquals(0, cuenta("SELECT COUNT(*) FROM grado WHERE sistema_grados_id = ? AND codigo = 'AZUL'", sistema));

		assertEquals(200, estado(cerrar(examen.convocatoria())));

		assertEquals("AMARILLO [] derecho=false", situacion(a));
		assertEquals(UN_GRADO, situacion(otro));
	}

	/** Dado de baja en la disciplina después de inscribirse: su examen cuenta igual. */
	@Test
	void disciplinaDelAlumnoInactiva_subeIgual() throws Exception {
		Alumno a = alumno();
		long convocatoria = examen(a).convocatoria();
		jdbc.update("UPDATE alumno_deporte SET activo = 0 WHERE id = ?", a.taekwondo());

		assertEquals(200, estado(cerrar(convocatoria)));

		assertEquals(UN_GRADO, situacion(a));
	}

	/** Para otra escuela la convocatoria no existe: 400 y nada cambia. La suya sí la puede cerrar después. */
	@Test
	void convocatoriaDeOtraEscuela_400SinCambiarNada() throws Exception {
		EscuelaConSedesDePrueba otra = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-cierre-otra");
		long cuenta = otra.cuenta(usuarios, "propietario");
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, 'PROPIETARIO')", cuenta, otra.org);
		Alumno a = alumno();
		Examen examen = examen(a);
		assertEquals(200, estado(pagar(examen)));
		Map<String, Object> antes = todoLoDe(a);

		assertEquals(400, peticion(cerrar(examen.convocatoria()), otra.token(jwtService, usuarios, cuenta)).getResponse()
				.getStatus());

		assertEquals(antes, todoLoDe(a));
		assertEquals("AMARILLO [] derecho=true", situacion(a));
		assertEquals(200, estado(cerrar(examen.convocatoria())));
		assertEquals(UN_GRADO, situacion(a));
	}

	/** La sesión de la petición ya tenía cargado al alumno en AMARILLO y otra persona lo subió: vale lo confirmado. */
	@Test
	void conLaInscripcionCargadaDeAntesEnLaSesion_comparaConElGradoConfirmado() throws Exception {
		Alumno a = alumno();
		Examen examen = examen(a);
		enSesionDePeticion(sesion -> {
			AlumnoConvocatoria cargada = sesion.find(AlumnoConvocatoria.class, examen.inscripcion());
			assertEquals("AMARILLO", cargada.getAlumnoDeporte().getGrado().getCodigo());
			jdbc.update("UPDATE alumno_deporte SET grado_id = (SELECT id FROM grado WHERE sistema_grados_id = ? AND codigo ="
					+ " 'VERDE') WHERE id = ?", sistema, a.taekwondo());
			assertEquals(200, estado(cerrar(examen.convocatoria())));
		});
		assertEquals("VERDE [] derecho=false", situacion(a));
	}

	@Test
	void anonimizado_noSeLeCambiaNada() throws Exception {
		Alumno a = persona();
		Examen examen = examen(a);
		assertEquals(200, estado(pagar(examen)));
		assertEquals(200, estado(anonimizar(a)));
		Map<String, Object> antes = todoLoDe(a);

		assertEquals(200, estado(cerrar(examen.convocatoria())));

		assertEquals(antes, todoLoDe(a));
		assertEquals("AMARILLO []", gradoYSubidas(a));
	}

	// ------------------------------------------------------------------ cobrar el examen y cerrar

	@Test
	void cobrarElExamenDesdeLaConvocatoria_noSubeElGrado_yElCierreSubeUno() throws Exception {
		Alumno a = alumno();
		Examen examen = examen(a);
		assertEquals(200, estado(pagar(examen)));
		cobradoSinSubir_yElCierreSubeUno(a, examen);
	}

	@Test
	void cobrarElExamenDesdeElCargo_noSubeElGrado_yElCierreSubeUno() throws Exception {
		Alumno a = alumno();
		Examen examen = examen(a);
		assertEquals(200, estado(pagar(examen.cargo())));
		cobradoSinSubir_yElCierreSubeUno(a, examen);
	}

	/** El cargo del examen no lleva la disciplina del alumno: cobrarlo da derecho a examen, pero no el grado. */
	private void cobradoSinSubir_yElCierreSubeUno(Alumno a, Examen examen) throws Exception {
		assertEquals("pagado", dinero(examen.cargo()));
		assertNull(fila("producto_alumno", examen.cargo()).get("alumno_deporte_id"));
		assertEquals("AMARILLO [] derecho=true", situacion(a));

		assertEquals(200, estado(cerrar(examen.convocatoria())));

		assertEquals(UN_GRADO, situacion(a));
		assertEquals("pagado", dinero(examen.cargo()));
	}

	// ------------------------------------------------------------------ ya había subido por otro camino

	@Test
	void subidoAManoAntesDelCierre_noVuelveASubir() throws Exception {
		Alumno a = alumno();
		long convocatoria = examen(a).convocatoria();
		assertEquals(200, estado(grado(a, "NARANJA")));

		repetirCierre(convocatoria);

		assertEquals(UN_GRADO, situacion(a));
	}

	/** El primer cierre le quita el derecho que ya gastó, aunque esté inscrito en otra convocatoria sin pagar. */
	@Test
	void subidoAManoConElExamenPagado_elPrimerCierreLeQuitaElDerecho() throws Exception {
		for (boolean otraSinPagar : List.of(false, true)) {
			Alumno a = alumno();
			Examen examen = examen(a);
			assertEquals(200, estado(pagar(examen)));
			assertEquals(200, estado(grado(a, "NARANJA")));
			if (otraSinPagar) {
				assertEquals(200, estado(apto(a)));
				examen(a, "2027-12-01");
			}
			assertEquals("NARANJA [AMARILLO > NARANJA] derecho=true", situacion(a));

			assertEquals(200, estado(cerrar(examen.convocatoria())));

			assertEquals(UN_GRADO, situacion(a));
		}
	}

	/** Más allá del grado del que se examinaba: el cierre tampoco lo sube (ni lo baja). */
	@Test
	void subidoAManoMasAllaDelGradoDelExamen_seQuedaComoEsta() throws Exception {
		Alumno a = alumno();
		long convocatoria = examen(a).convocatoria();
		assertEquals(200, estado(grado(a, "VERDE")));

		repetirCierre(convocatoria);

		assertEquals("VERDE [AMARILLO > VERDE] derecho=false", situacion(a));
	}

	@Test
	void subidoAlCobrarUnPaseDeExamen_noVuelveASubir() throws Exception {
		subidoAlCobrar_noVuelveASubir("pase-examen");
	}

	@Test
	void subidoAlCobrarUnaRecompensa_noVuelveASubir() throws Exception {
		subidoAlCobrar_noVuelveASubir("pase-recompensa");
	}

	private void subidoAlCobrar_noVuelveASubir(String pase) throws Exception {
		Alumno a = alumno();
		long convocatoria = examen(a).convocatoria();
		assertEquals(200, estado(cuerpoJson(post("/api/alumnos/" + a.id() + "/deportes/TAEKWONDO/" + pase), "{}")));
		long cargo = jdbc.queryForObject("SELECT MAX(id) FROM producto_alumno WHERE alumno_id = ?", Long.class, a.id());
		assertEquals(200, estado(pagar(cargo)));
		assertEquals("NARANJA", gradoDe(a));

		repetirCierre(convocatoria);

		assertEquals("NARANJA [AMARILLO > NARANJA]", gradoYSubidas(a));
	}

	// ------------------------------------------------------------------ dos cierres a la vez

	@Test
	void dosCierresALaVez_unSoloGradoYUnaSolaSubida() throws Exception {
		sinInterbloqueos("dos cierres, los dos esperando al mismo alumno, en orden", () -> {
			Alumno a = alumno();
			long convocatoria = examen(a).convocatoria();
			try (Cruce cruce = new Cruce("alumno_deporte", a.taekwondo())) {
				Future<Integer> uno = cruce.lanzar(cerrar(convocatoria));
				Future<Integer> otro = cruce.lanzar(cerrar(convocatoria));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(uno), resultado(otro));
				return cruce.resultado(subieronUno(estados, a), estados, situacion(a));
			}
		});
		// El segundo cierre empieza cuando el primero ya ha pasado por un alumno y espera a otro.
		sinInterbloqueos("dos cierres, el segundo con el primero a mitad, en orden", () -> {
			Alumno a = alumno();
			Alumno b = alumno();
			long convocatoria = examen(a).convocatoria();
			inscribirEn(convocatoria, b);
			try (Cruce cruce = new Cruce("alumno_deporte", b.taekwondo())) {
				Future<Integer> uno = cruce.lanzar(cerrar(convocatoria));
				Future<Integer> otro = cruce.lanzar(cerrar(convocatoria));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(uno), resultado(otro));
				return cruce.resultado(subieronUno(estados, a, b), estados, situacion(a), situacion(b));
			}
		});
		sinInterbloqueos("dos cierres con dos inscritos, a la vez", () -> {
			Alumno a = alumno();
			Alumno b = alumno();
			long convocatoria = examen(a).convocatoria();
			inscribirEn(convocatoria, b);
			List<Integer> estados = aLaVez(cerrar(convocatoria), cerrar(convocatoria));
			return veredicto(subieronUno(estados, a, b), estados, situacion(a), situacion(b));
		});
	}

	/** Al menos un cierre bien, ninguno con un 5xx y cada alumno, un solo grado por encima. */
	private boolean subieronUno(List<Integer> estados, Alumno... inscritos) {
		return estados.contains(200) && sinErrores(estados)
				&& List.of(inscritos).stream().allMatch(a -> situacion(a).equals(UN_GRADO));
	}

	// ------------------------------------------------------------------ el cierre a la vez que otra cosa

	@Test
	void cerrarMientrasLoQuitanDeLaConvocatoria() throws Exception {
		sinInterbloqueos("cerrar, antes que quitarlo, en orden", () -> {
			Alumno a = alumno();
			Examen examen = examen(a);
			try (Cruce cruce = new Cruce("alumno_deporte", a.taekwondo())) {
				Future<Integer> cierre = cruce.lanzar(cerrar(examen.convocatoria()));
				Future<Integer> quitar = cruce.lanzar(quitar(examen));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cierre), resultado(quitar));
				return cruce.resultado(quitado(estados, examen) && situacion(a).equals(UN_GRADO), estados, situacion(a));
			}
		});
		sinInterbloqueos("quitarlo, antes que cerrar, en orden", () -> {
			Alumno a = alumno();
			Examen examen = examen(a);
			try (Cruce cruce = new Cruce("alumno_convocatoria", examen.inscripcion())) {
				Future<Integer> quitar = cruce.lanzar(quitar(examen));
				Future<Integer> cierre = cruce.lanzar(cerrar(examen.convocatoria()));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cierre), resultado(quitar));
				return cruce.resultado(quitado(estados, examen) && unGradoONinguno(a), estados, situacion(a));
			}
		});
		sinInterbloqueos("cerrar y quitarlo, a la vez", () -> {
			Alumno a = alumno();
			Examen examen = examen(a);
			List<Integer> estados = aLaVez(cerrar(examen.convocatoria()), quitar(examen));
			return veredicto(quitado(estados, examen) && unGradoONinguno(a), estados, situacion(a));
		});
	}

	private boolean quitado(List<Integer> estados, Examen examen) {
		return estados.equals(List.of(200, 204)) && !existe("alumno_convocatoria", examen.inscripcion())
				&& !existe("producto_alumno", examen.cargo());
	}

	private boolean unGradoONinguno(Alumno a) {
		return List.of(UN_GRADO, "AMARILLO [] derecho=false").contains(situacion(a));
	}

	/** El derecho a examen lo pone el cobro al acabar, fuera de su transacción: si acaba después del cierre, queda puesto. */
	@Test
	void cerrarMientrasCobranElExamen() throws Exception {
		for (boolean desdeElCargo : List.of(false, true)) {
			String desde = desdeElCargo ? "el cargo" : "la convocatoria";
			sinInterbloqueos("cerrar, antes que cobrar desde " + desde + ", en orden", () -> {
				Alumno a = alumno();
				Examen examen = examen(a);
				try (Cruce cruce = new Cruce("alumno_deporte", a.taekwondo())) {
					Future<Integer> cierre = cruce.lanzar(cerrar(examen.convocatoria()));
					Future<Integer> cobro = cruce.lanzar(desdeElCargo ? pagar(examen.cargo()) : pagar(examen));
					cruce.soltar();
					List<Integer> estados = List.of(resultado(cierre), resultado(cobro));
					return cruce.resultado(cobradoYSubido(estados, a, examen), estados, situacion(a));
				}
			});
			sinInterbloqueos("cobrar desde " + desde + ", antes que cerrar, en orden", () -> {
				Alumno a = alumno();
				Examen examen = examen(a);
				try (Cruce cruce = new Cruce("alumno_convocatoria", examen.inscripcion())) {
					Future<Integer> cobro = cruce.lanzar(desdeElCargo ? pagar(examen.cargo()) : pagar(examen));
					Future<Integer> cierre = cruce.lanzar(cerrar(examen.convocatoria()));
					cruce.soltar();
					List<Integer> estados = List.of(resultado(cierre), resultado(cobro));
					return cruce.resultado(cobradoYSubido(estados, a, examen), estados, situacion(a));
				}
			});
			sinInterbloqueos("cerrar y cobrar desde " + desde + ", a la vez", () -> {
				Alumno a = alumno();
				Examen examen = examen(a);
				List<Integer> estados = aLaVez(cerrar(examen.convocatoria()),
						desdeElCargo ? pagar(examen.cargo()) : pagar(examen));
				return veredicto(cobradoYSubido(estados, a, examen), estados, situacion(a));
			});
		}
	}

	private boolean cobradoYSubido(List<Integer> estados, Alumno a, Examen examen) {
		return estados.equals(List.of(200, 200)) && dinero(examen.cargo()).equals("pagado")
				&& gradoYSubidas(a).equals("NARANJA [AMARILLO > NARANJA]");
	}

	/**
	 * El cierre espera a la anonimización y lo relee: si entró antes, no le cambia nada. Si entró después, borra la subida
	 * que guardó el cierre.
	 */
	@Test
	void cerrarMientrasLoAnonimizan() throws Exception {
		sinInterbloqueos("cerrar, antes que anonimizar, en orden", () -> {
			Alumno a = persona();
			Examen examen = examen(a);
			try (Cruce cruce = new Cruce("alumno_deporte", a.taekwondo())) {
				Future<Integer> cierre = cruce.lanzar(cerrar(examen.convocatoria()));
				Future<Integer> anonimizar = cruce.lanzar(anonimizar(a));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cierre), resultado(anonimizar));
				return cruce.resultado(estados.equals(List.of(200, 200)) && estadoDe(a).equals("anonimizado")
						&& gradoYSubidas(a).equals("NARANJA []"), estados, estadoDe(a), gradoYSubidas(a));
			}
		});
		sinInterbloqueos("anonimizar, antes que cerrar, en orden", () -> {
			Alumno a = persona();
			Examen examen = examen(a);
			try (Cruce cruce = new Cruce("alumno_deporte", a.taekwondo())) {
				Future<Integer> anonimizar = cruce.lanzar(anonimizar(a));
				Future<Integer> cierre = cruce.lanzar(cerrar(examen.convocatoria()));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cierre), resultado(anonimizar));
				return cruce.resultado(estados.equals(List.of(200, 200)) && estadoDe(a).equals("anonimizado")
						&& gradoYSubidas(a).equals("AMARILLO []"), estados, estadoDe(a), gradoYSubidas(a));
			}
		});
		sinInterbloqueos("cerrar y anonimizar, a la vez", () -> {
			Alumno a = persona();
			Examen examen = examen(a);
			List<Integer> estados = aLaVez(cerrar(examen.convocatoria()), anonimizar(a));
			return veredicto(estados.equals(List.of(200, 200)) && estadoDe(a).equals("anonimizado")
					&& List.of("AMARILLO []", "NARANJA []").contains(gradoYSubidas(a)), estados, estadoDe(a),
					gradoYSubidas(a));
		});
	}

	// ------------------------------------------------------------------ utilidades

	static MockHttpServletRequestBuilder cerrar(long convocatoria) {
		return put("/api/convocatorias/" + convocatoria + "/actualizar-grados");
	}

	/** Un cierre en el que ya no queda nada que subir. */
	private void repetirCierre(long convocatoria) throws Exception {
		assertEquals(200, estado(cerrar(convocatoria)), "cierre repetido");
	}

	static MockHttpServletRequestBuilder grado(Alumno a, String codigo) {
		return cuerpoJson(put("/api/alumnos/" + a.id() + "/deportes/TAEKWONDO/grado"),
				"{\"nuevoGrado\":\"" + codigo + "\"}");
	}

	static MockHttpServletRequestBuilder apto(Alumno a) {
		return cuerpoJson(put("/api/alumnos/" + a.id() + "/deportes/TAEKWONDO/apto-examen"), "{\"aptoParaExamen\":true}");
	}

	private void nacidoEl(Alumno a, String fecha) {
		jdbc.update("UPDATE alumno SET fecha_nacimiento = ? WHERE id = ?", fecha, a.id());
	}

	/** Las convocatorias que su ficha enseña como pendientes. */
	private String pendientes(Alumno a) throws Exception {
		return cuerpo(peticion(get("/api/convocatorias/alumnos/" + a.id())));
	}

	/** Grado, subidas guardadas y derecho a examen: {@code NARANJA [AMARILLO > NARANJA] derecho=false}. */
	String situacion(Alumno a) {
		return gradoYSubidas(a) + " derecho=" + fila("alumno", a.id()).get("tiene_derecho_examen");
	}

	String gradoYSubidas(Alumno a) {
		return gradoDe(a) + " " + jdbc.queryForList("""
				SELECT CONCAT(p.codigo, ' > ', n.codigo) FROM ascenso_grado s
				JOIN grado n ON n.id = s.grado_nuevo_id LEFT JOIN grado p ON p.id = s.grado_anterior_id
				WHERE s.alumno_deporte_id = ? ORDER BY s.id""", String.class, a.taekwondo());
	}

	String gradoDe(Alumno a) {
		return jdbc.queryForObject("SELECT g.codigo FROM alumno_deporte ad JOIN grado g ON g.id = ad.grado_id"
				+ " WHERE ad.id = ?", String.class, a.taekwondo());
	}

	void nuevoGrado(String codigo, int orden, String aplicaA) {
		jdbc.update("""
				INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden, color_1, aplica_a,
				  deporte_grado_id) VALUES (?, ?, ?, ?, ?, '#FFFFFF', ?, (SELECT dg.id FROM deporte_grado dg
				  JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = ?))""", e.org, sistema,
				codigo, codigo, orden, aplicaA, codigo);
	}

	void producto(String tipo, String grado) {
		jdbc.update("""
				INSERT INTO producto (concepto, precio, codigo, tipo, grado_id, organizacion_id)
				VALUES (?, 20.0, ?, ?, (SELECT id FROM grado WHERE sistema_grados_id = ? AND codigo = ?), ?)""",
				tipo + " " + grado + " IT", tipo + "_" + grado, tipo, sistema, grado, e.org);
	}
}
