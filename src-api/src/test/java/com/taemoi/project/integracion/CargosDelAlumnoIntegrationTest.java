package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Future;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.taemoi.project.services.RallasService;

/**
 * Ediciones simultáneas: los cargos que nacen o se borran mientras otra persona elimina al alumno, lo anonimiza o lo cambia
 * de sede. Cada cruce, en los dos órdenes de llegada y a la vez: ningún interbloqueo, ningún 500, ningún cargo pendiente en
 * un anonimizado ni en la sede antigua y ningún cobro sin su cargo. Datos inventados.
 *
 * <p>Para medir, {@code -Dcruces.vueltas=10 -Dcruces.vueltas.a-la-vez=40}.
 */
class CargosDelAlumnoIntegrationTest extends CrucesDeFicha {

	private long material;

	@BeforeAll
	void prepararProductosYRayas() {
		producto("GUANTES IT", "OTRO");
		material = jdbc.queryForObject("SELECT MAX(id) FROM producto WHERE organizacion_id = ?", Long.class, e.org);
		producto("MENSUALIDAD IT", "MENSUALIDAD");
		producto("RESERVA IT", "RESERVA_PLAZA");
		producto("LICENCIA TAEKWONDO ADULTO", "LICENCIA");
		producto("LICENCIA TAEKWONDO INFANTIL", "LICENCIA");
		producto("COMPETIDOR IT", "COMPETIDOR");
		jdbc.update("UPDATE disciplina SET rallas_activas = TRUE, requiere_licencia = TRUE, permite_competicion = TRUE "
				+ "WHERE id = ?", e.disciplina);
	}

	private void producto(String concepto, String tipo) {
		jdbc.update("INSERT INTO producto (concepto, precio, codigo, tipo, organizacion_id) VALUES (?, 12.0, ?, ?, ?)",
				concepto, concepto.replace(' ', '_'), tipo, e.org);
	}

	// ------------------------------------------------------------------ crear un cargo

	/** Cada forma de crear un cargo a un solo alumno. */
	enum Crear {
		ASIGNAR_UN_PRODUCTO, ASIGNAR_UN_PRODUCTO_PAGADO, ASIGNAR_EN_UNA_DISCIPLINA, RESERVAR_PLAZA,
		RESERVAR_PLAZA_EN_UNA_DISCIPLINA, MENSUALIDAD, MENSUALIDAD_DE_UNA_DISCIPLINA, LICENCIA, RENOVAR_LICENCIA,
		INSCRIBIR_EN_CONVOCATORIA, PASE_DE_GRADO
	}

	private MockHttpServletRequestBuilder peticion(Crear crear, Alumno a) {
		String base = "/api/productos-alumno/";
		return switch (crear) {
		case ASIGNAR_UN_PRODUCTO -> cuerpoJson(post(base + "alumno/" + a.id() + "/producto/" + material),
				"{\"cantidad\":1}");
		case ASIGNAR_UN_PRODUCTO_PAGADO -> cuerpoJson(post(base + "alumno/" + a.id() + "/producto/" + material),
				"{\"cantidad\":1,\"pagado\":true,\"metodoPago\":\"EFECTIVO\"}");
		case ASIGNAR_EN_UNA_DISCIPLINA -> cuerpoJson(
				post(base + "alumno/" + a.id() + "/producto/" + material + "/deporte/TAEKWONDO"), "{\"cantidad\":1}");
		case RESERVAR_PLAZA -> post(base + a.id() + "/reservar-plaza").param("pagado", "false");
		case RESERVAR_PLAZA_EN_UNA_DISCIPLINA -> post(base + a.id() + "/reservar-plaza-deporte").param("pagado", "false")
				.param("deporte", "TAEKWONDO");
		case MENSUALIDAD -> post(base + "mensualidades/individual").param("alumnoId", "" + a.id()).content("2027-01");
		case MENSUALIDAD_DE_UNA_DISCIPLINA -> post(base + "mensualidades/individual-deporte")
				.param("alumnoId", "" + a.id()).param("deporte", "TAEKWONDO").content("2027-01");
		case LICENCIA -> post(base + "licencias/individual").param("alumnoId", "" + a.id()).param("ano", "2027");
		case RENOVAR_LICENCIA -> post(base + a.id() + "/renovar-licencia");
		case INSCRIBIR_EN_CONVOCATORIA -> inscribir(convocatoria(), a);
		case PASE_DE_GRADO -> pase(a);
		};
	}

	/** Con licencia, tarifa y competidor: su mensualidad crea dos cargos. */
	private Alumno conTarifa() {
		Alumno a = persona();
		jdbc.update("UPDATE alumno_deporte SET tiene_licencia = 1, competidor = 1, cuantia_tarifa = 30.0 WHERE id = ?",
				a.taekwondo());
		jdbc.update("UPDATE alumno_deporte SET activo = 0 WHERE id = ?", a.kickboxing());
		return a;
	}

	/** Anonimizar va antes: 409 y ningún cargo. Va después: lo cancela, o 409 si el cargo apareció mientras esperaba. */
	@ParameterizedTest
	@EnumSource(Crear.class)
	void crearUnCargo_yAnonimizar(Crear crear) throws Exception {
		sinInterbloqueos("anonimizar, antes que " + crear, () -> {
			Alumno a = conTarifa();
			MockHttpServletRequestBuilder peticion = peticion(crear, a);
			try (Cruce cruce = new Cruce("alumno", a.id())) {
				Future<Integer> anonimizar = cruce.lanzar(anonimizar(a));
				Future<Integer> crea = cruce.lanzar(peticion);
				cruce.soltar();
				List<Integer> estados = List.of(resultado(anonimizar), resultado(crea));
				return cruce.resultado(estados.equals(List.of(200, 409)) && estadoDe(a).equals("anonimizado")
						&& cargosDe(a) == 0, estados, estadoDe(a), "cargos=" + cargosDe(a));
			}
		});
		sinInterbloqueos("anonimizar, después de " + crear, () -> {
			Alumno a = conTarifa();
			MockHttpServletRequestBuilder peticion = peticion(crear, a);
			try (Cruce cruce = new Cruce("alumno", a.id())) {
				Future<Integer> crea = cruce.lanzar(peticion);
				Future<Integer> anonimizar = cruce.lanzar(anonimizar(a));
				cruce.soltar();
				return cruce.resultado(trasAnonimizar(a, resultado(anonimizar), resultado(crea)), resultado(anonimizar),
						resultado(crea), estadoDe(a), "pendientes=" + pendientes(a));
			}
		});
		sinInterbloqueos("anonimizar y " + crear + ", a la vez", () -> {
			Alumno a = conTarifa();
			List<Integer> estados = aLaVez(anonimizar(a), peticion(crear, a));
			return veredicto(trasAnonimizar(a, estados.get(0), estados.get(1)), estados, estadoDe(a),
					"pendientes=" + pendientes(a));
		});
	}

	/** Anonimizado y sin nada pendiente, o intacto con su cargo nuevo (409 a quien anonimiza). */
	private boolean trasAnonimizar(Alumno a, int anonimizar, int crea) {
		if (crea != 200 && crea != 409) {
			return false;
		}
		return anonimizar == 200 ? estadoDe(a).equals("anonimizado") && pendientes(a) == 0 && cobrosSinCargo(a) == 0
				: anonimizar == 409 && crea == 200 && fila("alumno", a.id()).get("anonimizado_en") == null && cargosDe(a) > 0;
	}

	/** El cargo nace en la sede que el alumno tiene de verdad; si el cambio llega después, lo mueve (pagado, no). */
	@ParameterizedTest
	@EnumSource(Crear.class)
	void crearUnCargo_yCambiarDeSede(Crear crear) throws Exception {
		sinInterbloqueos("cambiar de sede, antes que " + crear, () -> {
			Alumno a = conTarifa();
			MockHttpServletRequestBuilder peticion = peticion(crear, a);
			try (Cruce cruce = new Cruce("alumno", a.id())) {
				Future<Integer> cambio = cruce.lanzar(cambiarDeSede(a));
				Future<Integer> crea = cruce.lanzar(peticion);
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cambio), resultado(crea));
				return cruce.resultado(estados.equals(List.of(200, 200)) && cargosDe(a) > 0 && enOtraSede(a) == 0, estados,
						"cargos=" + cargosDe(a), "en otra sede=" + enOtraSede(a));
			}
		});
		sinInterbloqueos("cambiar de sede, después de " + crear, () -> {
			Alumno a = conTarifa();
			MockHttpServletRequestBuilder peticion = peticion(crear, a);
			try (Cruce cruce = new Cruce("alumno", a.id())) {
				Future<Integer> crea = cruce.lanzar(peticion);
				Future<Integer> cambio = cruce.lanzar(cambiarDeSede(a));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cambio), resultado(crea));
				return cruce.resultado(estados.equals(List.of(200, 200)) && cargosDe(a) > 0 && pendientesEnOtraSede(a) == 0,
						estados, "cargos=" + cargosDe(a), "pendientes en otra sede=" + pendientesEnOtraSede(a));
			}
		});
		sinInterbloqueos("cambiar de sede y " + crear + ", a la vez", () -> {
			Alumno a = conTarifa();
			List<Integer> estados = aLaVez(cambiarDeSede(a), peticion(crear, a));
			return veredicto(estados.equals(List.of(200, 200)) && cargosDe(a) > 0 && pendientesEnOtraSede(a) == 0, estados,
					"pendientes en otra sede=" + pendientesEnOtraSede(a));
		});
	}

	// ------------------------------------------------------------------ quitar una raya desde las 5

	/** La operación que se cruza con quitar la raya y la tabla cuya fila se retiene para que llegue antes. */
	enum Otra {
		ANONIMIZAR("alumno"), ELIMINAR("alumno"), BORRAR_LA_CONVOCATORIA("alumno_convocatoria"), COBRAR_EL_EXAMEN("alumno"),
		COBRAR_EL_PASE("alumno"), INSCRIBIR_EN_OTRA_CONVOCATORIA("alumno"), PASE_DE_GRADO("alumno"),
		CAMBIAR_DE_SEDE("alumno");

		final String retenida;

		Otra(String retenida) {
			this.retenida = retenida;
		}
	}

	/** Con las 5 rayas, apto, un pase pendiente y un examen pendiente en una convocatoria. */
	private record Rayas(Alumno alumno, long pase, Examen examen) {
	}

	@ParameterizedTest
	@EnumSource(Otra.class)
	void quitarUnaRaya_yOtraOperacion(Otra otra) throws Exception {
		sinInterbloqueos("quitar una raya, antes que " + otra, () -> {
			Rayas caso = rayas();
			MockHttpServletRequestBuilder peticion = peticion(otra, caso);
			try (Cruce cruce = new Cruce("alumno_deporte", caso.alumno().taekwondo())) {
				Future<Integer> raya = cruce.lanzar(quitarRaya(caso));
				Future<Integer> segunda = cruce.lanzar(peticion);
				cruce.soltar();
				List<Integer> estados = List.of(resultado(raya), resultado(segunda));
				String queda = queda(caso, otra, estados);
				return cruce.resultado(estados.get(0) == 200 && queda.equals("bien"), estados, queda);
			}
		});
		sinInterbloqueos("quitar una raya, después de " + otra, () -> {
			Rayas caso = rayas();
			MockHttpServletRequestBuilder peticion = peticion(otra, caso);
			long retenida = otra.retenida.equals("alumno") ? caso.alumno().id() : caso.examen().inscripcion();
			try (Cruce cruce = new Cruce(otra.retenida, retenida)) {
				Future<Integer> primera = cruce.lanzar(peticion);
				Future<Integer> raya = cruce.lanzar(quitarRaya(caso));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(raya), resultado(primera));
				String queda = queda(caso, otra, estados);
				return cruce.resultado(estados.get(1) / 100 == 2 && queda.equals("bien"), estados, queda);
			}
		});
		sinInterbloqueos("quitar una raya y " + otra + ", a la vez", () -> {
			Rayas caso = rayas();
			List<Integer> estados = aLaVez(quitarRaya(caso), peticion(otra, caso));
			String queda = queda(caso, otra, estados);
			return veredicto(queda.equals("bien"), estados, queda);
		});
	}

	/** Llegó a las 5 rayas, con un pase nuevo, mientras la petición esperaba: ese cargo no se bloqueó, así que 409 y nada. */
	@Test
	void unPendienteQueAparece_mientrasEsperaALaDisciplina_409_yNadaCambia() throws Exception {
		Rayas caso = rayas();
		Map<String, Object> antes = todoLoDe(caso.alumno());
		try (Cruce cruce = new Cruce("alumno_deporte", caso.alumno().taekwondo())) {
			jdbc.update("UPDATE producto_alumno SET cancelado_en = NOW() WHERE id = ?", caso.pase());
			MvcResult[] respuesta = new MvcResult[1];
			Future<Integer> raya = cruce.lanzar(() -> {
				respuesta[0] = peticion(quitarRaya(caso));
				return respuesta[0].getResponse().getStatus();
			});
			cruce.escribir("UPDATE producto_alumno SET cancelado_en = NULL WHERE id = " + caso.pase());
			cruce.soltar();
			assertEquals(409, resultado(raya));
			assertEquals("{\"mensaje\":\"" + RallasService.PASES_CAMBIARON + "\"}", cuerpo(respuesta[0]));
		}
		assertEquals(antes, todoLoDe(caso.alumno()));
		assertEquals(200, estado(quitarRaya(caso)), "al repetirlo ya lo ve");
		assertEquals("bien", queda(caso, Otra.CAMBIAR_DE_SEDE, List.of(200, 0)));
	}

	private Rayas rayas() throws Exception {
		Alumno a = persona();
		jdbc.update("INSERT INTO alumno_grupo (grupo_id, alumno_id) VALUES (?, ?)", e.gA, a.id());
		assertEquals(200, estado(pase(a)));
		long pase = jdbc.queryForObject("SELECT id FROM producto_alumno WHERE alumno_id = ?", Long.class, a.id());
		Examen examen = examen(a);
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 10 WHERE id = ?", a.taekwondo());
		return new Rayas(a, pase, examen);
	}

	private MockHttpServletRequestBuilder quitarRaya(Rayas caso) {
		return cuerpoJson(post("/api/grupos/" + e.gA + "/alumnos/" + caso.alumno().id() + "/rallas"),
				"{\"paso\":-1,\"confirmarQuitarApto\":true,\"pasesABorrar\":[" + caso.pase() + "],\"convocatoriasASalir\":["
						+ caso.examen().convocatoria() + "]}");
	}

	private MockHttpServletRequestBuilder peticion(Otra otra, Rayas caso) {
		Alumno a = caso.alumno();
		return switch (otra) {
		case ANONIMIZAR -> anonimizar(a);
		case ELIMINAR -> eliminar(a);
		case BORRAR_LA_CONVOCATORIA -> delete("/api/convocatorias/" + caso.examen().convocatoria());
		case COBRAR_EL_EXAMEN -> pagar(caso.examen());
		case COBRAR_EL_PASE -> pagar(caso.pase());
		case INSCRIBIR_EN_OTRA_CONVOCATORIA -> inscribir(convocatoria(), a);
		case PASE_DE_GRADO -> pase(a);
		case CAMBIAR_DE_SEDE -> cambiarDeSede(a);
		};
	}

	/**
	 * {@code bien} si quitar la raya lo hizo todo (una raya menos, sin apto, sin pase ni examen) o no cambió nada, y la otra
	 * operación quedó entera; si no, qué falla.
	 */
	private String queda(Rayas caso, Otra otra, List<Integer> estados) {
		List<String> mal = new ArrayList<>();
		Alumno a = caso.alumno();
		boolean quitada = estados.get(0) == 200;
		boolean hecha = estados.get(1) / 100 == 2;
		if (estados.stream().anyMatch(estado -> estado >= 500)) {
			mal.add("un 500");
		}
		if (cobrosSinCargo(a) > 0) {
			mal.add("un cobro sin su cargo");
		}
		boolean eliminado = otra == Otra.ELIMINAR && hecha;
		if (existe("alumno", a.id()) == eliminado) {
			mal.add("eliminado a medias");
		}
		if (quitada && (existe("producto_alumno", caso.pase()) || existe("producto_alumno", caso.examen().cargo())
				|| existe("alumno_convocatoria", caso.examen().inscripcion()))) {
			mal.add("quedó algo pendiente");
		}
		if (eliminado) {
			return mal.isEmpty() ? "bien" : mal.toString();
		}
		Map<String, Object> disciplina = fila("alumno_deporte", a.taekwondo());
		int medias = ((Number) disciplina.get("medias_rallas")).intValue();
		boolean apto = Boolean.TRUE.equals(disciplina.get("apto_para_examen"));
		if (quitada ? medias != 9 || apto : !(medias == 10 && apto) && !(otra == Otra.COBRAR_EL_PASE && medias == 0)
				&& !(otra == Otra.ANONIMIZAR && medias == 10)) {
			mal.add("medias=" + medias + ", apto=" + apto);
		}
		if (!quitada) {
			boolean sinConvocatoria = otra == Otra.BORRAR_LA_CONVOCATORIA;
			String pase = otra == Otra.COBRAR_EL_PASE ? "pagado" : "sin pagar";
			String examen = sinConvocatoria ? "sin cargo" : otra == Otra.COBRAR_EL_EXAMEN ? "pagado" : "sin pagar";
			if (!dinero(caso.pase()).equals(pase) || !dinero(caso.examen().cargo()).equals(examen)
					|| existe("alumno_convocatoria", caso.examen().inscripcion()) == sinConvocatoria) {
				mal.add("pase " + dinero(caso.pase()) + ", examen " + dinero(caso.examen().cargo()));
			}
		}
		int nuevos = cuenta("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ? AND id NOT IN (?, ?)", a.id(),
				caso.pase(), caso.examen().cargo());
		boolean crea = otra == Otra.INSCRIBIR_EN_OTRA_CONVOCATORIA || otra == Otra.PASE_DE_GRADO;
		if (nuevos != (crea && hecha ? 1 : 0) || quitada && nuevos > 0) {
			mal.add("cargos nuevos: " + nuevos);
		}
		if (otra == Otra.ANONIMIZAR && (!estadoDe(a).equals("anonimizado") || pendientes(a) > 0)) {
			mal.add(estadoDe(a) + ", pendientes=" + pendientes(a));
		}
		if (pendientesEnOtraSede(a) > 0) {
			mal.add("un cargo pendiente en la sede antigua");
		}
		return mal.isEmpty() ? "bien" : mal.toString();
	}

	// ------------------------------------------------------------------ utilidades

	private static MockHttpServletRequestBuilder pase(Alumno a) {
		return cuerpoJson(post("/api/alumnos/" + a.id() + "/deportes/TAEKWONDO/pase-examen"), "{}");
	}

	private MockHttpServletRequestBuilder cambiarDeSede(Alumno a) {
		return cuerpoJson(put("/api/alumnos/" + a.id() + "/sede"), "{\"sedeId\":" + e.sB + "}");
	}

	private int cargosDe(Alumno a) {
		return cuenta("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ?", a.id());
	}

	private int pendientes(Alumno a) {
		return cuenta("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ? AND pagado = 0 AND cancelado_en IS NULL",
				a.id());
	}

	private int enOtraSede(Alumno a) {
		return cuenta("SELECT COUNT(*) FROM producto_alumno pa JOIN alumno a ON a.id = pa.alumno_id WHERE a.id = ? "
				+ "AND NOT pa.sede_id <=> a.sede_principal_id", a.id());
	}

	private int pendientesEnOtraSede(Alumno a) {
		return cuenta("SELECT COUNT(*) FROM producto_alumno pa JOIN alumno a ON a.id = pa.alumno_id WHERE a.id = ? "
				+ "AND pa.pagado = 0 AND pa.cancelado_en IS NULL AND NOT pa.sede_id <=> a.sede_principal_id", a.id());
	}

	private int cobrosSinCargo(Alumno a) {
		return cuenta("SELECT COUNT(*) FROM cobro c LEFT JOIN producto_alumno pa ON pa.id = c.producto_alumno_id "
				+ "WHERE c.alumno_id = ? AND c.estado = 'ACTIVO' AND pa.id IS NULL", a.id());
	}
}
