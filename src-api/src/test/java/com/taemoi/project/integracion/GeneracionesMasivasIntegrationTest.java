package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.sql.Statement;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.Future;
import java.util.stream.Stream;

import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Ediciones simultáneas (ES-3b): las cuatro generaciones masivas de cargos mientras otra persona toca a uno de los alumnos o
 * lanza otra generación. En cada cruce hay tres alumnos y el que se cruza es el del medio: ningún interbloqueo, ningún 500,
 * ningún cargo pendiente en un anonimizado ni en la sede antigua, ninguno repetido, y los otros dos siempre con los suyos.
 * También los importes y conceptos que crean, y las altas individuales: su 404 y su 409, dos iguales a la vez y el importe
 * con un cambio de sede de por medio. Datos inventados.
 *
 * <p>Para medir, {@code -Dcruces.vueltas=10 -Dcruces.vueltas.a-la-vez=40}.
 */
class GeneracionesMasivasIntegrationTest extends CrucesDeFicha {

	private static final String BASE = "/api/productos-alumno/";
	private static final String MES = "2027-01";
	private static final String FECHA = "2027-01-05";
	private static final String MENSUALIDAD_TKD = "MENSUALIDAD IT ENERO 2027 - TAEKWONDO";
	private static final String MENSUALIDAD_KICK = "MENSUALIDAD IT ENERO 2027 - KICKBOXING";
	private static final String COMPETIDOR = "COMPETIDOR IT ENERO 2027";

	private long material;

	@BeforeAll
	void prepararProductos() {
		material = producto("GUANTES IT", "GUANTES_IT", "OTRO", 12.0);
		producto("MENSUALIDAD IT", "MENSUALIDAD_IT", "MENSUALIDAD", 99.0);
		producto("COMPETIDOR IT", "COMPETIDOR_TAEKWONDO", "COMPETIDOR", 15.0);
		producto("LICENCIA IT", "LICENCIA_TAEKWONDO_ADULTO", "LICENCIA", 46.0);
		producto("LICENCIA IT PROP", "LICENCIA_TAEKWONDO_ADULTO_PROPORCIONAL", "LICENCIA", 46.0);
		// Dos disciplinas cuyos productos de licencia se llaman igual.
		producto("LICENCIA IT", "LICENCIA_KICKBOXING_ADULTO", "LICENCIA", 40.0);
		producto("RESERVA IT", "RESERVA_IT", "RESERVA_PLAZA", 25.0);
		jdbc.update("UPDATE disciplina SET requiere_licencia = TRUE, permite_competicion = TRUE WHERE id = ?", e.disciplina);
		jdbc.update("UPDATE disciplina SET requiere_licencia = TRUE WHERE id = ?", kickboxing);
	}

	/** La sesión de {@link CrucesDeDinero} dura diez minutos, y con las vueltas de medir esta clase tarda más. */
	@BeforeEach
	void renovarSesion() {
		propietaria = e.token(jwtService, usuarios, jdbc.queryForObject(
				"SELECT usuario_id FROM membresia WHERE organizacion_id = ? AND rol = 'PROPIETARIO'", Long.class, e.org));
	}

	private long producto(String concepto, String codigo, String tipo, double precio) {
		jdbc.update("INSERT INTO producto (concepto, precio, codigo, tipo, organizacion_id) VALUES (?, ?, ?, ?, ?)",
				concepto, precio, codigo, tipo, e.org);
		return jdbc.queryForObject("SELECT MAX(id) FROM producto WHERE organizacion_id = ?", Long.class, e.org);
	}

	/** Las cuatro generaciones y cuántos cargos crea cada una a un alumno de {@link #competidor}. */
	enum Generar {
		GENERAL(2), POR_DEPORTE(2), MULTI_DEPORTE(2), LICENCIAS(1);

		final int cargosPorAlumno;

		Generar(int cargosPorAlumno) {
			this.cargosPorAlumno = cargosPorAlumno;
		}

		MockHttpServletRequestBuilder peticion() {
			return switch (this) {
			case GENERAL -> post(BASE + "mensualidades/general").param("fechaAsignacion", FECHA).content(MES);
			case POR_DEPORTE -> post(BASE + "mensualidades/deporte").param("deporte", "TAEKWONDO")
					.param("fechaAsignacion", FECHA).content(MES);
			case MULTI_DEPORTE -> post(BASE + "mensualidades/multi-deporte").content(MES);
			case LICENCIAS -> post(BASE + "licencias/general").param("ano", "2027").param("fechaAsignacion", FECHA);
			};
		}
	}

	// ------------------------------------------------------------------ cruces con otra operación

	/** Lo que hace la otra persona al alumno del medio. */
	enum Otra {
		ANONIMIZAR, CAMBIAR_DE_SEDE, ELIMINAR, DAR_DE_BAJA, ASIGNAR_UN_PRODUCTO, ASIGNAR_EN_SU_DISCIPLINA, PASE_DE_GRADO,
		CERRAR_LA_CONVOCATORIA
	}

	private MockHttpServletRequestBuilder peticion(Otra otra, Alumno a) throws Exception {
		return switch (otra) {
		case ANONIMIZAR -> anonimizar(a);
		case CAMBIAR_DE_SEDE -> cuerpoJson(put("/api/alumnos/" + a.id() + "/sede"), "{\"sedeId\":" + e.sB + "}");
		case ELIMINAR -> eliminar(a);
		case DAR_DE_BAJA -> baja(a);
		case ASIGNAR_UN_PRODUCTO -> cuerpoJson(post(BASE + "alumno/" + a.id() + "/producto/" + material),
				"{\"cantidad\":1}");
		case ASIGNAR_EN_SU_DISCIPLINA -> cuerpoJson(
				post(BASE + "alumno/" + a.id() + "/producto/" + material + "/deporte/TAEKWONDO"), "{\"cantidad\":1}");
		case PASE_DE_GRADO -> cuerpoJson(post("/api/alumnos/" + a.id() + "/deportes/TAEKWONDO/pase-examen"), "{}");
		case CERRAR_LA_CONVOCATORIA -> put("/api/convocatorias/" + examen(a).convocatoria() + "/actualizar-grados");
		};
	}

	@ParameterizedTest
	@EnumSource(Otra.class)
	void generar_yOtraOperacion(Otra otra) throws Exception {
		for (Generar generar : Generar.values()) {
			sinInterbloqueos(otra + ", antes que generar " + generar, () -> {
				Tres tres = tres();
				MockHttpServletRequestBuilder peticion = peticion(otra, tres.medio());
				int previos = cargosDe(tres.medio());
				try (Cruce cruce = new Cruce("alumno", tres.medio().id())) {
					Future<Integer> primera = cruce.lanzar(peticion);
					Future<Integer> genera = cruce.lanzar(generar.peticion());
					cruce.soltar();
					List<Integer> estados = List.of(resultado(genera), resultado(primera));
					String queda = queda(tres, generar, otra, estados, previos);
					// Si llegó antes, la otra siempre se hace; y sin alumno (o de baja) no hay cargos de la generación.
					boolean sinCargos = otra == Otra.ANONIMIZAR || otra == Otra.ELIMINAR || otra == Otra.DAR_DE_BAJA;
					return cruce.resultado(estados.get(1) / 100 == 2 && queda.equals("bien")
							&& generados(tres.medio(), generar) == (sinCargos ? 0 : generar.cargosPorAlumno), estados, queda,
							"generados=" + generados(tres.medio(), generar));
				}
			});
			sinInterbloqueos(otra + ", después de generar " + generar, () -> {
				Tres tres = tres();
				MockHttpServletRequestBuilder peticion = peticion(otra, tres.medio());
				int previos = cargosDe(tres.medio());
				try (Cruce cruce = new Cruce("alumno", tres.medio().id())) {
					Future<Integer> genera = cruce.lanzar(generar.peticion());
					Future<Integer> segunda = cruce.lanzar(peticion);
					cruce.soltar();
					List<Integer> estados = List.of(resultado(genera), resultado(segunda));
					String queda = queda(tres, generar, otra, estados, previos);
					return cruce.resultado(queda.equals("bien"), estados, queda);
				}
			});
			sinInterbloqueos(otra + " y generar " + generar + ", a la vez", () -> {
				Tres tres = tres();
				MockHttpServletRequestBuilder peticion = peticion(otra, tres.medio());
				int previos = cargosDe(tres.medio());
				List<Integer> estados = aLaVez(generar.peticion(), peticion);
				String queda = queda(tres, generar, otra, estados, previos);
				return veredicto(queda.equals("bien"), estados, queda);
			});
		}
	}

	/** {@code bien} si la generación acabó, los otros dos tienen sus cargos y el del medio quedó coherente; si no, qué falla. */
	private String queda(Tres tres, Generar generar, Otra otra, List<Integer> estados, int previos) {
		List<String> mal = new ArrayList<>();
		if (estados.get(0) != 200) {
			mal.add("la generación no acabó");
		}
		boolean hecha = estados.get(1) / 100 == 2;
		// Eliminar o anonimizar: 409 si apareció un cargo mientras esperaba, y entonces no cambia nada.
		if (!hecha && !(estados.get(1) == 409 && (otra == Otra.ANONIMIZAR || otra == Otra.ELIMINAR))) {
			mal.add("la otra no se hizo");
		}
		for (Alumno vecino : List.of(tres.primero(), tres.ultimo())) {
			if (generados(vecino, generar) != generar.cargosPorAlumno || cargosDe(vecino) != generar.cargosPorAlumno) {
				mal.add("un vecino con " + cargosDe(vecino) + " cargos");
			}
		}
		Alumno medio = tres.medio();
		if (repetidos() > 0) {
			mal.add("cargos repetidos");
		}
		if (cuenta("SELECT COUNT(*) FROM producto_alumno WHERE organizacion_id = ? AND alumno_id NOT IN "
				+ "(SELECT id FROM alumno)", e.org) > 0) {
			mal.add("un cargo sin alumno");
		}
		if (otra == Otra.ELIMINAR && hecha) {
			if (existe("alumno", medio.id()) || cargosDe(medio) > 0) {
				mal.add("eliminado a medias");
			}
			return mal.isEmpty() ? "bien" : mal.toString();
		}
		if (otra == Otra.ANONIMIZAR && hecha && (!estadoDe(medio).equals("anonimizado") || pendientes(medio) > 0)) {
			mal.add(estadoDe(medio) + ", pendientes=" + pendientes(medio));
		}
		if (cuenta("SELECT COUNT(*) FROM producto_alumno pa JOIN alumno a ON a.id = pa.alumno_id WHERE a.id = ? "
				+ "AND pa.pagado = 0 AND pa.cancelado_en IS NULL AND NOT pa.sede_id <=> a.sede_principal_id",
				medio.id()) > 0) {
			mal.add("un cargo pendiente en la sede antigua");
		}
		boolean vigente = otra != Otra.ANONIMIZAR && otra != Otra.ELIMINAR && otra != Otra.DAR_DE_BAJA;
		boolean crea = otra == Otra.ASIGNAR_UN_PRODUCTO || otra == Otra.ASIGNAR_EN_SU_DISCIPLINA || otra == Otra.PASE_DE_GRADO;
		if (vigente && (generados(medio, generar) != generar.cargosPorAlumno
				|| cargosDe(medio) != previos + generar.cargosPorAlumno + (crea ? 1 : 0))) {
			mal.add("el del medio con " + cargosDe(medio) + " cargos");
		}
		return mal.isEmpty() ? "bien" : mal.toString();
	}

	/** El importe también sale de la sede confirmada: 30 € en la A y 22 € en la B. */
	@ParameterizedTest
	@EnumSource(value = Generar.class, names = "LICENCIAS", mode = EnumSource.Mode.EXCLUDE)
	void trasCambiarDeSede_elImporteEsElDeLaSedeNueva(Generar generar) throws Exception {
		sinInterbloqueos("importe tras cambiar de sede, generar " + generar, () -> {
			Tres tres = tres();
			enLaSedeBCuesta22(tres.medio(), false);
			try (Cruce cruce = new Cruce("alumno", tres.medio().id())) {
				Future<Integer> cambio = cruce.lanzar(peticion(Otra.CAMBIAR_DE_SEDE, tres.medio()));
				Future<Integer> genera = cruce.lanzar(generar.peticion());
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cambio), resultado(genera));
				String cargo = importeYSede(tres.medio());
				return cruce.resultado(estados.equals(List.of(200, 200)) && cargo.equals("22 en B"), estados, cargo);
			} finally {
				quitarTarifasPorSede();
			}
		});
	}

	/** Su tarifa, de 30 €, pasa a costar 22 € en la sede B. Con la cuantía personalizada sigue pagando sus 30 €. */
	private void enLaSedeBCuesta22(Alumno a, boolean personalizada) {
		long tarifa = jdbc.queryForObject("SELECT id FROM tarifa WHERE organizacion_id = ? AND codigo = ?", Long.class,
				e.org, TARIFA);
		jdbc.update("UPDATE alumno_deporte SET tarifa_id = ?, cuantia_personalizada = ? WHERE id = ?", tarifa, personalizada,
				a.taekwondo());
		quitarTarifasPorSede();
		jdbc.update("INSERT INTO tarifa_sede (organizacion_id, tarifa_id, sede_id, importe, vigente_desde) "
				+ "VALUES (?, ?, ?, 22.0, '2026-01-01')", e.org, tarifa, e.sB);
	}

	private void quitarTarifasPorSede() {
		jdbc.update("DELETE FROM tarifa_sede WHERE organizacion_id = ?", e.org);
	}

	/** Lo que vale su mensualidad de taekwondo y en qué sede está: {@code 22 en B}. */
	private String importeYSede(Alumno a) {
		return jdbc.queryForObject("SELECT CONCAT(precio, ' en ', IF(sede_id = ?, 'B', 'otra')) FROM producto_alumno "
				+ "WHERE alumno_id = ? AND concepto = ?", String.class, e.sB, a.id(), MENSUALIDAD_TKD);
	}

	/** Eliminado cuando la lista ya está leída y lejos del que se está generando: se salta y los demás reciben los suyos. */
	@ParameterizedTest
	@EnumSource(Generar.class)
	void unAlumnoEliminadoConLaListaYaLeida_noDetieneLaGeneracion(Generar generar) throws Exception {
		vaciar();
		List<Alumno> alumnos = new ArrayList<>();
		for (int i = 0; i < 60; i++) {
			alumnos.add(competidor());
		}
		jdbc.update("UPDATE alumno SET nombre = CONCAT('N', id) WHERE organizacion_id = ?", e.org);
		Alumno eliminado = alumnos.get(58);
		try (Cruce cruce = new Cruce("alumno", alumnos.get(0).id())) {
			Future<Integer> genera = cruce.lanzar(generar.peticion());
			assertEquals(200, estado(eliminar(eliminado)));
			cruce.soltar();
			assertEquals(200, resultado(genera));
		}
		assertEquals(0, cargosDe(eliminado));
		assertEquals(59 * generar.cargosPorAlumno,
				cuenta("SELECT COUNT(*) FROM producto_alumno WHERE organizacion_id = ?", e.org));
		vaciar();
	}

	// ------------------------------------------------------------------ dos generaciones a la vez

	@ParameterizedTest
	@CsvSource({ "GENERAL,GENERAL", "POR_DEPORTE,POR_DEPORTE", "MULTI_DEPORTE,MULTI_DEPORTE", "LICENCIAS,LICENCIAS",
			"GENERAL,POR_DEPORTE", "GENERAL,MULTI_DEPORTE" })
	void dosGeneraciones_noRepitenCargos(Generar una, Generar otra) throws Exception {
		sinInterbloqueos("generar " + una + ", antes que generar " + otra, () -> {
			Tres tres = tres();
			try (Cruce cruce = new Cruce("alumno", tres.medio().id())) {
				Future<Integer> primera = cruce.lanzar(una.peticion());
				Future<Integer> segunda = cruce.lanzar(otra.peticion());
				cruce.soltar();
				List<Integer> estados = List.of(resultado(primera), resultado(segunda));
				return cruce.resultado(estados.equals(List.of(200, 200)) && unaVez(tres, una), estados,
						"repetidos=" + repetidos());
			}
		});
		sinInterbloqueos("generar " + una + " y generar " + otra + ", a la vez", () -> {
			Tres tres = tres();
			List<Integer> estados = aLaVez(una.peticion(), otra.peticion());
			return veredicto(estados.equals(List.of(200, 200)) && unaVez(tres, una), estados, "repetidos=" + repetidos());
		});
	}

	private boolean unaVez(Tres tres, Generar generar) {
		return repetidos() == 0 && List.of(tres.primero(), tres.medio(), tres.ultimo()).stream()
				.allMatch(a -> cargosDe(a) == generar.cargosPorAlumno);
	}

	/** Alguien le crea la misma mensualidad o licencia a mano justo antes: la generación ya no la repite. */
	@ParameterizedTest
	@EnumSource(Generar.class)
	void elMismoCargoAMano_antesQueGenerar_noSeRepite(Generar generar) throws Exception {
		sinInterbloqueos("el mismo cargo a mano, antes que generar " + generar, () -> {
			Tres tres = tres();
			try (Cruce cruce = new Cruce("alumno", tres.medio().id())) {
				Future<Integer> primera = cruce.lanzar(aMano(generar, tres.medio()));
				Future<Integer> genera = cruce.lanzar(generar.peticion());
				cruce.soltar();
				List<Integer> estados = List.of(resultado(primera), resultado(genera));
				return cruce.resultado(estados.equals(List.of(200, 200)) && repetidos(MENSUALIDAD_TKD) == 0
						&& repetidos("LICENCIA IT%") == 0, estados, "repetidos=" + repetidos());
			}
		});
	}

	/** El alta individual del cargo que crea esa generación. */
	private static MockHttpServletRequestBuilder aMano(Generar generar, Alumno a) {
		return generar == Generar.LICENCIAS ? licenciaIndividual(a) : mensualidadDeUnaDisciplina(a);
	}

	// ------------------------------------------------------------------ lo que crean, sin cruces

	/** Importes, conceptos, sedes y respuesta de siempre; repetir no crea nada. */
	@Test
	void mensualidades_mismosCargosYRespuesta() throws Exception {
		for (Generar generar : List.of(Generar.GENERAL, Generar.MULTI_DEPORTE, Generar.POR_DEPORTE)) {
			Tres tres = tres();
			Alumno a = tres.primero();
			jdbc.update("UPDATE alumno_deporte SET activo = 1, cuantia_tarifa = 18.5 WHERE id = ?", a.kickboxing());
			jdbc.update("UPDATE alumno SET sede_principal_id = NULL WHERE id = ?", tres.medio().id());
			jdbc.update("UPDATE alumno SET sede_principal_id = ? WHERE id = ?", e.sC, tres.ultimo().id());
			String mensaje = switch (generar) {
			case GENERAL -> "Mensualidades creadas correctamente.";
			case POR_DEPORTE -> "Mensualidades creadas correctamente para alumnos de TAEKWONDO.";
			default -> "Mensualidades multi-deporte creadas correctamente para todos los alumnos.";
			};
			for (int vez = 1; vez <= 2; vez++) {
				MvcResult r = peticion(generar.peticion());
				assertEquals(200, r.getResponse().getStatus());
				assertEquals("{\"mensaje\":\"" + mensaje + "\",\"alumnosOmitidosSedeInactiva\":1}", cuerpo(r));
				List<String> primero = new ArrayList<>(List.of(
						COMPETIDOR + "|15|1|0|" + a.taekwondo() + "|" + e.sA,
						MENSUALIDAD_TKD + "|30|1|0|" + a.taekwondo() + "|" + e.sA));
				if (generar != Generar.POR_DEPORTE) {
					primero.add(1, MENSUALIDAD_KICK + "|18.5|1|0|" + a.kickboxing() + "|" + e.sA);
				}
				assertEquals(primero, cargos(a), generar + ", vez " + vez);
				assertEquals(List.of(COMPETIDOR + "|15|1|0|" + tres.medio().taekwondo() + "|null",
						MENSUALIDAD_TKD + "|30|1|0|" + tres.medio().taekwondo() + "|null"), cargos(tres.medio()));
				assertEquals(List.of(), cargos(tres.ultimo()), "sede inactiva");
			}
			if (generar != Generar.MULTI_DEPORTE) {
				assertEquals(0, cuenta("SELECT COUNT(*) FROM producto_alumno WHERE organizacion_id = ? "
						+ "AND DATE(fecha_asignacion) <> ?", e.org, FECHA));
			}
		}
	}

	/** Si ya tenía la mensualidad pero no la tarifa de competidor, solo la añaden la general y la de un deporte, como antes. */
	@Test
	void soloFaltaLaTarifaDeCompetidor() throws Exception {
		for (Generar generar : List.of(Generar.GENERAL, Generar.MULTI_DEPORTE, Generar.POR_DEPORTE)) {
			Alumno a = tres().primero();
			assertEquals(200, estado(generar.peticion()));
			jdbc.update("DELETE FROM producto_alumno WHERE concepto = ? AND alumno_id = ?", COMPETIDOR, a.id());
			assertEquals(200, estado(generar.peticion()));
			assertEquals(generar == Generar.MULTI_DEPORTE ? 1 : 2, cargosDe(a), generar.name());
			assertEquals(0, repetidos());
		}
	}

	/**
	 * Un alumno con dos disciplinas cuya licencia se llama igual recibe las dos (no comparan entre sí las de la misma
	 * generación), y repetir no crea ninguna más. Es lo de siempre.
	 */
	@Test
	void licencias_mismosCargosYRespuesta() throws Exception {
		Tres tres = tres();
		Alumno a = tres.primero();
		jdbc.update("UPDATE alumno_deporte SET activo = 1 WHERE id = ?", a.kickboxing());
		jdbc.update("UPDATE alumno SET activo = 0 WHERE id = ?", tres.medio().id());
		for (int vez = 1; vez <= 2; vez++) {
			MvcResult r = peticion(Generar.LICENCIAS.peticion());
			assertEquals(200, r.getResponse().getStatus());
			assertEquals("{\"mensaje\":\"Licencias creadas correctamente.\",\"alumnosOmitidosSedeInactiva\":0}", cuerpo(r));
			assertEquals(2, cargosDe(a), "vez " + vez);
			assertEquals(0, cargosDe(tres.medio()), "alumno inactivo");
			assertEquals(1, cargosDe(tres.ultimo()));
			assertEquals(List.of(40.0, 46.0), jdbc.queryForList(
					"SELECT precio FROM producto_alumno WHERE alumno_id = ? ORDER BY precio", Double.class, a.id()));
		}
	}

	// ------------------------------------------------------------------ 404 y 409 de las altas individuales

	/** Las tres rutas que respondían 500. */
	enum Individual {
		MENSUALIDAD, MENSUALIDAD_DE_UNA_DISCIPLINA, LICENCIA
	}

	private MockHttpServletRequestBuilder peticion(Individual individual, Alumno a) {
		return switch (individual) {
		case MENSUALIDAD -> post(BASE + "mensualidades/individual").param("alumnoId", "" + a.id()).content(MES);
		case MENSUALIDAD_DE_UNA_DISCIPLINA -> mensualidadDeUnaDisciplina(a);
		case LICENCIA -> licenciaIndividual(a);
		};
	}

	@ParameterizedTest
	@EnumSource(Individual.class)
	void individual_alumnoEliminadoALaVez_404(Individual individual) throws Exception {
		sinInterbloqueos("eliminar, antes que " + individual, () -> {
			Alumno a = tres().medio();
			try (Cruce cruce = new Cruce("alumno", a.id())) {
				Future<Integer> elimina = cruce.lanzar(eliminar(a));
				Future<Integer> crea = cruce.lanzar(peticion(individual, a));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(elimina) / 100, resultado(crea));
				return cruce.resultado(estados.equals(List.of(2, 404)) && cargosDe(a) == 0, estados);
			}
		});
	}

	/** Quien retiene al alumno pide después su disciplina, que ya tiene la petición: InnoDB la elige como víctima. */
	@ParameterizedTest
	@EnumSource(Individual.class)
	void individual_conflictoDeConcurrencia_409(Individual individual) throws Exception {
		Alumno a = tres().medio();
		try (Cruce cruce = new Cruce("alumno", a.id())) {
			cruce.escribir("UPDATE alumno SET observaciones = 'Otra' WHERE id = " + a.id());
			cruce.escribir("UPDATE alumno SET direccion = 'Otra' WHERE id = " + a.id());
			MvcResult[] respuesta = new MvcResult[1];
			Future<Integer> crea = cruce.lanzar(() -> {
				respuesta[0] = peticion(peticion(individual, a));
				return respuesta[0].getResponse().getStatus();
			});
			cruce.escribir("UPDATE alumno_deporte SET competidor = 0 WHERE id = " + a.taekwondo());
			assertEquals(409, resultado(crea));
			assertEquals("{\"mensaje\":\"" + com.taemoi.project.exceptions.GlobalExceptionHandler.MENSAJE_CONCURRENCIA
					+ "\"}", cuerpo(respuesta[0]));
		}
		assertEquals(0, cargosDe(a));
	}

	/** Lo mismo en una generación: 409, y al repetirla se completa sin duplicar a los que ya tenían el suyo. */
	@ParameterizedTest
	@EnumSource(Generar.class)
	void generar_conflictoDeConcurrencia_409_yRepetirloLoCompleta(Generar generar) throws Exception {
		Tres tres = tres();
		Alumno a = tres.medio();
		try (Cruce cruce = new Cruce("alumno", a.id())) {
			cruce.escribir("UPDATE alumno SET observaciones = 'Otra' WHERE id = " + a.id());
			cruce.escribir("UPDATE alumno SET direccion = 'Otra' WHERE id = " + a.id());
			Future<Integer> genera = cruce.lanzar(generar.peticion());
			cruce.escribir("UPDATE alumno_deporte SET principal = 0 WHERE id = " + a.taekwondo());
			assertEquals(409, resultado(genera));
		}
		assertEquals(generar.cargosPorAlumno, cargosDe(tres.primero()));
		assertEquals(0, cargosDe(a));
		assertEquals(200, estado(generar.peticion()));
		assertTrue(unaVez(tres, generar));
	}

	// ------------------------------------------------------------------ dos altas individuales iguales

	/** Las altas individuales, los cargos que deja una a un alumno de {@link #competidor} y los que repiten dos forzando. */
	enum Familia {
		MENSUALIDAD(2, 0), MENSUALIDAD_DE_UNA_DISCIPLINA(2, 0), LICENCIA(1, 1), RESERVA(1, 1),
		RESERVA_EN_UNA_DISCIPLINA(1, 1);

		final int cargos;
		final int repetidosForzando;

		Familia(int cargos, int repetidosForzando) {
			this.cargos = cargos;
			this.repetidosForzando = repetidosForzando;
		}
	}

	private MockHttpServletRequestBuilder alta(Familia familia, Alumno a, boolean forzar) {
		MockHttpServletRequestBuilder alta = switch (familia) {
		case MENSUALIDAD -> peticion(Individual.MENSUALIDAD, a);
		case MENSUALIDAD_DE_UNA_DISCIPLINA -> mensualidadDeUnaDisciplina(a);
		case LICENCIA -> licenciaIndividual(a);
		case RESERVA -> post(BASE + a.id() + "/reservar-plaza").param("pagado", "false");
		case RESERVA_EN_UNA_DISCIPLINA -> post(BASE + a.id() + "/reservar-plaza-deporte").param("pagado", "false")
				.param("deporte", "TAEKWONDO");
		};
		return alta.param("forzar", "" + forzar);
	}

	/** La primera crea el cargo y la segunda recibe el 409 de siempre, aunque lo comprobara cuando aún no estaba. */
	@ParameterizedTest
	@EnumSource(Familia.class)
	void dosAltasIguales_unaCreaElCargoYLaOtraRecibe409(Familia familia) throws Exception {
		dosAltasIguales(familia, false, List.of(200, 409), familia.cargos, 0);
	}

	/** Forzando, licencias y reservas crean otro cargo; las mensualidades solo completan lo que falta. */
	@ParameterizedTest
	@EnumSource(Familia.class)
	void dosAltasIguales_forzando(Familia familia) throws Exception {
		dosAltasIguales(familia, true, List.of(200, 200), familia.cargos + familia.repetidosForzando,
				familia.repetidosForzando);
	}

	/** {@code estados}, de menor a mayor: no importa cuál de las dos llega antes. */
	private void dosAltasIguales(Familia familia, boolean forzar, List<Integer> estados, int cargos, int repetidos)
			throws Exception {
		String nombre = "dos altas de " + familia + (forzar ? ", forzando" : "");
		sinInterbloqueos(nombre, () -> {
			Alumno a = tres().medio();
			try (Cruce cruce = new Cruce("alumno", a.id())) {
				Future<Integer> una = cruce.lanzar(alta(familia, a, forzar));
				Future<Integer> otra = cruce.lanzar(alta(familia, a, forzar));
				cruce.soltar();
				List<Integer> salieron = Stream.of(resultado(una), resultado(otra)).sorted().toList();
				return cruce.resultado(
						salieron.equals(estados) && cargosDe(a) == cargos && repetidos() == repetidos, salieron,
						"cargos=" + cargosDe(a), "repetidos=" + repetidos());
			}
		});
		sinInterbloqueos(nombre + ", a la vez", () -> {
			Alumno a = tres().medio();
			List<Integer> salieron = aLaVez(alta(familia, a, forzar), alta(familia, a, forzar)).stream().sorted().toList();
			return veredicto(salieron.equals(estados) && cargosDe(a) == cargos && repetidos() == repetidos, salieron,
					"cargos=" + cargosDe(a), "repetidos=" + repetidos());
		});
	}

	/** Renovar la licencia nace pagado: con dos a la vez, un cargo y un cobro, y la otra recibe el 409 con su motivo. */
	@Test
	void dosRenovacionesDeLicencia_unaCobraYLaOtraRecibe409() throws Exception {
		sinInterbloqueos("dos renovaciones de licencia", () -> {
			Alumno a = tres().medio();
			MvcResult[] respuestas = new MvcResult[2];
			try (Cruce cruce = new Cruce("alumno", a.id())) {
				Future<Integer> una = cruce.lanzar(() -> estadoAlRenovar(a, respuestas, 0));
				Future<Integer> otra = cruce.lanzar(() -> estadoAlRenovar(a, respuestas, 1));
				cruce.soltar();
				List<Integer> estados = Stream.of(resultado(una), resultado(otra)).sorted().toList();
				return cruce.resultado(renovadaUnaVez(a, estados, respuestas), estados, "cargos=" + cargosDe(a),
						"cobros=" + cobrosDe(a));
			}
		});
		sinInterbloqueos("dos renovaciones de licencia, a la vez", () -> {
			Alumno a = tres().medio();
			MvcResult[] respuestas = new MvcResult[2];
			List<Callable<Integer>> operaciones = List.of(() -> estadoAlRenovar(a, respuestas, 0),
					() -> estadoAlRenovar(a, respuestas, 1));
			List<Integer> estados = aLaVez(operaciones).stream().sorted().toList();
			return veredicto(renovadaUnaVez(a, estados, respuestas), estados, "cargos=" + cargosDe(a),
					"cobros=" + cobrosDe(a));
		});
	}

	/** Una renovación cancelada cuenta como la del año: ni cargo, ni cobro, ni fecha de licencia. La del año anterior, no. */
	@Test
	void renovarLicencia_laCanceladaDeEsteAnoCuentaYLaDelAnteriorNo() throws Exception {
		Alumno a = tres().medio();
		jdbc.update("UPDATE alumno_deporte SET fecha_licencia = '2020-01-10' WHERE id = ?", a.taekwondo());
		int ano = LocalDate.now().getYear();
		jdbc.update("""
				INSERT INTO producto_alumno (alumno_id, alumno_deporte_id, concepto, precio, cantidad, pagado,
				  fecha_asignacion, cancelado_en, organizacion_id, sede_id)
				VALUES (?, ?, ?, 46.0, 1, 0, NOW(), NOW(), ?, ?)""", a.id(), a.taekwondo(),
				"RENOVACION LICENCIA IT ENERO " + ano, e.org, e.sA);
		assertEquals(409, estado(renovarLicencia(a)));
		assertEquals(1, cargosDe(a));
		assertEquals(0, cobrosDe(a));
		assertEquals(1, licenciasDe2020(a));

		jdbc.update("UPDATE producto_alumno SET concepto = ? WHERE alumno_id = ?",
				"RENOVACION LICENCIA IT DICIEMBRE " + (ano - 1), a.id());
		assertEquals(200, estado(renovarLicencia(a)));
		assertEquals(2, cargosDe(a));
		assertEquals(1, cobrosDe(a));
		assertEquals(0, licenciasDe2020(a));
	}

	private static MockHttpServletRequestBuilder renovarLicencia(Alumno a) {
		return post(BASE + a.id() + "/renovar-licencia");
	}

	private int estadoAlRenovar(Alumno a, MvcResult[] respuestas, int cual) throws Exception {
		respuestas[cual] = peticion(renovarLicencia(a));
		return respuestas[cual].getResponse().getStatus();
	}

	/** Un 200 con el id del cargo creado y un 409 con el motivo; un solo cargo y un solo cobro. */
	private boolean renovadaUnaVez(Alumno a, List<Integer> estados, MvcResult[] respuestas) throws Exception {
		if (!estados.equals(List.of(200, 409)) || cargosDe(a) != 1 || cobrosDe(a) != 1) {
			return false;
		}
		int buena = respuestas[0].getResponse().getStatus() == 200 ? 0 : 1;
		long id = new ObjectMapper().readTree(cuerpo(respuestas[buena])).path("id").asLong();
		return cuenta("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ? AND id = ?", a.id(), id) == 1
				&& cuerpo(respuestas[1 - buena]).equals("{\"mensaje\":\"El alumno ya tiene renovada la licencia de "
						+ LocalDate.now().getYear() + ".\"}");
	}

	private int cobrosDe(Alumno a) {
		return cuenta("SELECT COUNT(*) FROM cobro c JOIN producto_alumno pa ON pa.id = c.producto_alumno_id "
				+ "WHERE pa.alumno_id = ?", a.id());
	}

	private int licenciasDe2020(Alumno a) {
		return cuenta("SELECT COUNT(*) FROM alumno_deporte WHERE id = ? AND YEAR(fecha_licencia) = 2020", a.taekwondo());
	}

	/** La generación crea el cargo mientras el alta individual espera: el alta recibe el 409 de siempre y nada se repite. */
	@ParameterizedTest
	@EnumSource(Generar.class)
	void elMismoCargoAMano_despuesDeGenerar_recibe409(Generar generar) throws Exception {
		sinInterbloqueos("el mismo cargo a mano, después de generar " + generar, () -> {
			Tres tres = tres();
			try (Cruce cruce = new Cruce("alumno", tres.medio().id())) {
				Future<Integer> genera = cruce.lanzar(generar.peticion());
				Future<Integer> segunda = cruce.lanzar(aMano(generar, tres.medio()));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(genera), resultado(segunda));
				return cruce.resultado(estados.equals(List.of(200, 409)) && unaVez(tres, generar), estados,
						"cargos=" + cargosDe(tres.medio()), "repetidos=" + repetidos());
			}
		});
	}

	/** Lo que crea la propia petición no cuenta como repetido: dos disciplinas con la licencia llamada igual, una cada una. */
	@Test
	void licenciaIndividual_dosDisciplinasConLaLicenciaLlamadaIgual() throws Exception {
		Alumno a = tres().medio();
		jdbc.update("UPDATE alumno_deporte SET activo = 1 WHERE id = ?", a.kickboxing());
		assertEquals(200, estado(licenciaIndividual(a)));
		assertEquals(List.of(40.0, 46.0), jdbc.queryForList(
				"SELECT precio FROM producto_alumno WHERE alumno_id = ? ORDER BY precio", Double.class, a.id()));
		assertEquals(1, repetidos("LICENCIA IT%"));
		assertEquals(409, estado(licenciaIndividual(a)));
		assertEquals(2, cargosDe(a));
	}

	// ------------------------------------------------------------------ alta individual y cambio de sede

	/** El cargo nace en la sede nueva y con su importe; la cuantía personalizada no cambia con la sede. */
	@ParameterizedTest
	@CsvSource({ "MENSUALIDAD,false,22 en B", "MENSUALIDAD_DE_UNA_DISCIPLINA,false,22 en B", "MENSUALIDAD,true,30 en B",
			"MENSUALIDAD_DE_UNA_DISCIPLINA,true,30 en B" })
	void individual_trasCambiarDeSede_elImporteEsElDeLaSedeNueva(Individual individual, boolean personalizada,
			String esperado) throws Exception {
		sinInterbloqueos("cambiar de sede, antes que " + individual + (personalizada ? " personalizada" : ""), () -> {
			Alumno a = tres().medio();
			enLaSedeBCuesta22(a, personalizada);
			try (Cruce cruce = new Cruce("alumno", a.id())) {
				Future<Integer> cambio = cruce.lanzar(peticion(Otra.CAMBIAR_DE_SEDE, a));
				Future<Integer> crea = cruce.lanzar(peticion(individual, a));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cambio), resultado(crea));
				String cargo = importeYSede(a);
				return cruce.resultado(estados.equals(List.of(200, 200)) && cargo.equals(esperado), estados, cargo);
			} finally {
				quitarTarifasPorSede();
			}
		});
	}

	/** Si el cargo nació antes, el cambio de sede lo lleva a la nueva con el importe que tenía (decisión 369). */
	@ParameterizedTest
	@EnumSource(value = Individual.class, names = "LICENCIA", mode = EnumSource.Mode.EXCLUDE)
	void individual_antesDeCambiarDeSede_conservaElImporte(Individual individual) throws Exception {
		sinInterbloqueos(individual + ", antes que cambiar de sede", () -> {
			Alumno a = tres().medio();
			jdbc.update("UPDATE alumno_deporte SET competidor = 0 WHERE id = ?", a.taekwondo());
			enLaSedeBCuesta22(a, false);
			try (Cruce cruce = new Cruce("alumno", a.id())) {
				Future<Integer> crea = cruce.lanzar(peticion(individual, a));
				Future<Integer> cambio = cruce.lanzar(peticion(Otra.CAMBIAR_DE_SEDE, a));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(crea), resultado(cambio));
				String cargo = importeYSede(a);
				return cruce.resultado(estados.equals(List.of(200, 200)) && cargo.equals("30 en B"), estados, cargo);
			} finally {
				quitarTarifasPorSede();
			}
		});
	}

	/**
	 * Sin forzar el orden valen los dos: si el cargo nació antes, el cambio lo lleva a la sede nueva con el importe que tenía
	 * (decisión 369) y lo cuenta en su respuesta; si no, nace con el de la nueva.
	 */
	@ParameterizedTest
	@EnumSource(value = Individual.class, names = "LICENCIA", mode = EnumSource.Mode.EXCLUDE)
	void individual_yCambiarDeSedeALaVez_elImporteEsElDelMomento(Individual individual) throws Exception {
		sinInterbloqueos("cambiar de sede y " + individual + ", a la vez", () -> {
			Alumno a = tres().medio();
			jdbc.update("UPDATE alumno_deporte SET competidor = 0 WHERE id = ?", a.taekwondo());
			enLaSedeBCuesta22(a, false);
			MvcResult[] cambio = new MvcResult[1];
			List<Callable<Integer>> operaciones = List.of(() -> {
				cambio[0] = peticion(peticion(Otra.CAMBIAR_DE_SEDE, a));
				return cambio[0].getResponse().getStatus();
			}, () -> estado(peticion(individual, a)));
			try {
				List<Integer> estados = aLaVez(operaciones);
				int movidos = new ObjectMapper().readTree(cuerpo(cambio[0])).path("cargosPendientes").asInt(-1);
				String cargo = importeYSede(a);
				return veredicto(estados.equals(List.of(200, 200)) && movidos >= 0
						&& cargo.equals(movidos > 0 ? "30 en B" : "22 en B"), estados, "movidos=" + movidos, cargo);
			} finally {
				quitarTarifasPorSede();
			}
		});
	}

	// ------------------------------------------------------------------ coste

	/**
	 * Cada cargo cuesta siempre las mismas sentencias, haya los alumnos que haya. Con {@code -Dgeneraciones.alumnos=120
	 * -Dgeneraciones.veces=4}, para medir, escribe en la salida las sentencias y el tiempo de cada generación;
	 * {@code -Dgeneraciones.historial} son los cargos antiguos de cada alumno.
	 */
	@ParameterizedTest
	@EnumSource(Generar.class)
	void coste_crecePorCargo(Generar generar) throws Exception {
		Statistics estadisticas = emf.unwrap(SessionFactory.class).getStatistics();
		boolean antes = estadisticas.isStatisticsEnabled();
		estadisticas.setStatisticsEnabled(true);
		try {
			int alumnos = Integer.getInteger("generaciones.alumnos", 15);
			long conPocos = sentencias(estadisticas, generar, 5, 1);
			long conMuchos = sentencias(estadisticas, generar, alumnos, Integer.getInteger("generaciones.veces", 1));
			double porCargo = (conMuchos - conPocos) / ((alumnos - 5.0) * generar.cargosPorAlumno);
			assertTrue(porCargo <= 11, "sentencias por cargo: " + porCargo);
		} finally {
			estadisticas.setStatisticsEnabled(antes);
			vaciar();
		}
	}

	private long sentencias(Statistics estadisticas, Generar generar, int alumnos, int veces) throws Exception {
		int historial = Integer.getInteger("generaciones.historial", 20);
		List<Long> tiempos = new ArrayList<>();
		long sentencias = 0;
		for (int vez = 0; vez < veces; vez++) {
			vaciar();
			for (int i = 0; i < alumnos; i++) {
				Alumno a = competidor();
				jdbc.update("""
						INSERT INTO producto_alumno (alumno_id, alumno_deporte_id, concepto, precio, cantidad, pagado,
						  fecha_asignacion, organizacion_id, sede_id)
						WITH RECURSIVE mes AS (SELECT 1 AS n UNION ALL SELECT n + 1 FROM mes WHERE n < ?)
						SELECT ?, ?, CONCAT('ANTIGUO ', n), 30.0, 1, 0, NOW(), ?, ? FROM mes""", historial, a.id(),
						a.taekwondo(), e.org, e.sA);
			}
			estadisticas.clear();
			long inicio = System.nanoTime();
			assertEquals(200, estado(generar.peticion()));
			tiempos.add((System.nanoTime() - inicio) / 1_000_000);
			sentencias = estadisticas.getPrepareStatementCount();
			assertEquals(alumnos * (historial + generar.cargosPorAlumno),
					cuenta("SELECT COUNT(*) FROM producto_alumno WHERE organizacion_id = ?", e.org));
		}
		System.out.println("COSTE | " + generar + " | " + alumnos + " alumnos, " + historial + " antiguos | "
				+ alumnos * generar.cargosPorAlumno + " cargos | " + sentencias + " sentencias | ms=" + tiempos);
		return sentencias;
	}

	// ------------------------------------------------------------------ utilidades

	/** Los únicos alumnos de la escuela, por orden de generación (por id y por nombre). */
	private record Tres(Alumno primero, Alumno medio, Alumno ultimo) {
	}

	private Tres tres() {
		vaciar();
		Tres tres = new Tres(competidor(), competidor(), competidor());
		jdbc.update("UPDATE alumno SET nombre = 'ANA' WHERE id = ?", tres.primero().id());
		jdbc.update("UPDATE alumno SET nombre = 'ZOE' WHERE id = ?", tres.ultimo().id());
		return tres;
	}

	/** Solo taekwondo, con licencia, cuantía y competidor: su mensualidad crea dos cargos. */
	private Alumno competidor() {
		Alumno a = persona();
		jdbc.update("UPDATE alumno_deporte SET tiene_licencia = 1, competidor = 1, cuantia_tarifa = 30.0 WHERE id = ?",
				a.taekwondo());
		jdbc.update("UPDATE alumno_deporte SET activo = 0 WHERE id = ?", a.kickboxing());
		return a;
	}

	/** Deja la escuela sin alumnos: cada generación recorre solo los del cruce. */
	private void vaciar() {
		jdbc.execute((ConnectionCallback<Void>) conexion -> {
			try (Statement s = conexion.createStatement()) {
				s.execute("SET FOREIGN_KEY_CHECKS = 0");
				try {
					for (String tabla : List.of("cobro", "alumno_convocatoria", "producto_alumno", "alumno_deporte", "alumno")) {
						s.executeUpdate("DELETE FROM " + tabla + " WHERE organizacion_id = " + e.org);
					}
				} finally {
					s.execute("SET FOREIGN_KEY_CHECKS = 1");
				}
			}
			return null;
		});
	}

	private static MockHttpServletRequestBuilder mensualidadDeUnaDisciplina(Alumno a) {
		return post(BASE + "mensualidades/individual-deporte").param("alumnoId", "" + a.id()).param("deporte", "TAEKWONDO")
				.content(MES);
	}

	private static MockHttpServletRequestBuilder licenciaIndividual(Alumno a) {
		return post(BASE + "licencias/individual").param("alumnoId", "" + a.id()).param("ano", "2027");
	}

	private int cargosDe(Alumno a) {
		return cuenta("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ?", a.id());
	}

	/** Cargos suyos de los que crea esa generación. */
	private int generados(Alumno a, Generar generar) {
		return generar == Generar.LICENCIAS
				? cuenta("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ? AND concepto LIKE 'LICENCIA IT%'", a.id())
				: cuenta("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ? AND concepto IN (?, ?)", a.id(),
						MENSUALIDAD_TKD, COMPETIDOR);
	}

	private int pendientes(Alumno a) {
		return cuenta("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ? AND pagado = 0 AND cancelado_en IS NULL",
				a.id());
	}

	/** Cargos de más: los que repiten alumno y concepto. */
	private int repetidos() {
		return repetidos("%");
	}

	private int repetidos(String concepto) {
		return cuenta("SELECT COUNT(*) - COUNT(DISTINCT alumno_id, concepto) FROM producto_alumno WHERE organizacion_id = ? "
				+ "AND concepto LIKE ?", e.org, concepto);
	}

	/** {@code concepto|precio|cantidad|pagado|inscripción|sede}, por concepto. */
	private List<String> cargos(Alumno a) {
		return jdbc.queryForList("SELECT CONCAT_WS('|', concepto, precio, cantidad, pagado + 0, alumno_deporte_id, "
				+ "COALESCE(sede_id, 'null')) FROM producto_alumno WHERE alumno_id = ? ORDER BY concepto", String.class, a.id());
	}
}
