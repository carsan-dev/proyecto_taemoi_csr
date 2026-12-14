package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.Callable;
import java.util.concurrent.Future;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.support.TransactionTemplate;

import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.ProductoAlumnoRepository;

/**
 * Ediciones simultáneas, pieza 3: un solo orden de bloqueos (cargos por id → inscripciones → cobros → disciplinas por id →
 * alumno). «Eliminar anonimizando» y «eliminar» contra las demás operaciones del alumno, en los dos órdenes de llegada y a
 * la vez: sin ningún interbloqueo y sin nada a medias. Datos inventados.
 *
 * <p>Pocas vueltas por defecto; para medir, {@code -Dcruces.vueltas=10 -Dcruces.vueltas.a-la-vez=40}.
 */
class OrdenDeBloqueosIntegrationTest extends CrucesDeFicha {

	private static final int VUELTAS = Integer.getInteger("cruces.vueltas", 2);
	private static final int VUELTAS_A_LA_VEZ = Integer.getInteger("cruces.vueltas.a-la-vez", 3);

	@Autowired ProductoAlumnoRepository cargos;
	@Autowired TransactionTemplate transaccion;

	/**
	 * La operación que se cruza. {@code retenida}: la tabla cuya fila se retiene para que llegue antes que la otra (las dos
	 * tienen que quedarse esperando); {@code trasAnonimizar}: lo que recibe si llega después.
	 */
	enum Otra {
		CAMBIAR_DE_SEDE("alumno", 409), COBRAR_UN_CARGO("alumno", 409), COBRAR_UN_EXAMEN("alumno", 409),
		DAR_DE_BAJA("alumno", 409), ACTIVAR_UNA_DISCIPLINA("alumno", 409), FINALIZAR_SU_PREINSCRIPCION("alumno", 409),
		BORRAR_LA_CONVOCATORIA("alumno_convocatoria", 204), ANADIR_UN_TUTOR("alumno", 409),
		/** Crea un cargo: si llega antes, el 409 es para quien anonimiza. */
		INSCRIBIR_EN_OTRA_CONVOCATORIA("alumno", 409),
		/** Pase de grado de gestión (con derecho de examen): también crea un cargo, y tras anonimizar es un 409, no un 500. */
		PASE_DE_GRADO_CON_EXAMEN("alumno", 409);

		final String retenida;
		final int trasAnonimizar;

		Otra(String retenida, int trasAnonimizar) {
			this.retenida = retenida;
			this.trasAnonimizar = trasAnonimizar;
		}
	}

	/** Un alumno con un examen y una mensualidad sin pagar y un cargo pagado; en su convocatoria hay otro inscrito. */
	private record Caso(Alumno alumno, Examen examen, long mensualidad, long pagado) {
	}

	// ------------------------------------------------------------------ eliminar anonimizando

	@ParameterizedTest
	@EnumSource(Otra.class)
	void anonimizarYOtraOperacion(Otra otra) throws Exception {
		sinInterbloqueos("anonimizar, antes que " + otra, () -> {
			Caso caso = caso(true);
			MockHttpServletRequestBuilder peticion = peticion(otra, caso);
			try (Cruce cruce = new Cruce("alumno", caso.alumno().id())) {
				Future<Integer> anonimizar = cruce.lanzar(anonimizar(caso.alumno()));
				Future<Integer> segunda = cruce.lanzar(peticion);
				cruce.soltar();
				List<Integer> estados = List.of(resultado(anonimizar), resultado(segunda));
				String queda = quedaTrasAnonimizar(caso, otra, estados);
				return cruce.resultado(estados.equals(List.of(200, otra.trasAnonimizar)) && queda.equals("anonimizado"),
						estados, queda);
			}
		});
		sinInterbloqueos("anonimizar, después de " + otra, () -> {
			Caso caso = caso(true);
			MockHttpServletRequestBuilder peticion = peticion(otra, caso);
			long retenida = otra.retenida.equals("alumno") ? caso.alumno().id() : caso.examen().inscripcion();
			try (Cruce cruce = new Cruce(otra.retenida, retenida)) {
				Future<Integer> primera = cruce.lanzar(peticion);
				Future<Integer> anonimizar = cruce.lanzar(anonimizar(caso.alumno()));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(anonimizar), resultado(primera));
				String queda = quedaTrasAnonimizar(caso, otra, estados);
				return cruce.resultado(estados.get(1) / 100 == 2 && correcto(queda, estados.get(0)), estados, queda);
			}
		});
		sinInterbloqueos("anonimizar y " + otra + ", a la vez", () -> {
			Caso caso = caso(true);
			List<Integer> estados = aLaVez(anonimizar(caso.alumno()), peticion(otra, caso));
			String queda = quedaTrasAnonimizar(caso, otra, estados);
			return veredicto((estados.get(1) / 100 == 2 || estados.get(1) == otra.trasAnonimizar)
					&& correcto(queda, estados.get(0)), estados, queda);
		});
	}

	/** El 409 de quien anonimiza solo vale si apareció un cargo mientras esperaba, y entonces no cambia nada. */
	private static boolean correcto(String queda, int estado) {
		return queda.equals(estado == 200 ? "anonimizado" : "intacto, con un cargo nuevo") && (estado == 200 || estado == 409);
	}

	/** El pago revertido justo antes: sus cargos pagados también se bloquean, así que el cargo se cancela con los demás. */
	@Test
	void revertirUnPago_antesQueAnonimizar_cancelaEseCargo() throws Exception {
		sinInterbloqueos("revertir un pago, antes que anonimizar", () -> {
			Caso caso = caso(true);
			long cobro = jdbc.queryForObject("SELECT id FROM cobro WHERE producto_alumno_id = ?", Long.class, caso.pagado());
			try (Cruce cruce = new Cruce("cobro", cobro)) {
				Future<Integer> revertir = cruce.lanzar(cuerpoJson(put("/api/productos-alumno/" + caso.pagado()),
						"{\"pagado\":false}"));
				Future<Integer> anonimizar = cruce.lanzar(anonimizar(caso.alumno()));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(revertir), resultado(anonimizar));
				return cruce.resultado(estados.equals(List.of(200, 200)) && estadoDe(caso.alumno()).equals("anonimizado")
						&& pendientes(caso) == 0 && dinero(caso.pagado()).equals("sin pagar"), estados, estadoDe(caso.alumno()),
						"pendientes=" + pendientes(caso));
			}
		});
	}

	@Test
	void unCargoNuevoMientrasEsperaAlAlumno_409_yNadaCambia() throws Exception {
		Caso caso = caso(true);
		try (Cruce cruce = new Cruce("alumno", caso.alumno().id())) {
			Future<Integer> anonimizar = cruce.lanzar(anonimizar(caso.alumno()));
			cruce.escribir("INSERT INTO producto_alumno (alumno_id, concepto, precio, cantidad, pagado, fecha_asignacion, "
					+ "organizacion_id, sede_id) VALUES (" + caso.alumno().id() + ", 'NUEVO IT', 12.0, 1, 0, NOW(), " + e.org
					+ ", " + e.sA + ")");
			cruce.soltar();
			assertEquals(409, resultado(anonimizar));
		}
		assertEquals("intacto, con un cargo nuevo", quedaTrasAnonimizar(caso, Otra.ANADIR_UN_TUTOR, List.of(409, 200)));
		assertEquals(0, cuenta("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ? AND cancelado_en IS NOT NULL",
				caso.alumno().id()));
		assertEquals(2, disciplinasActivas(caso.alumno()));
		assertEquals(200, estado(anonimizar(caso.alumno())), "al repetirlo ve el cargo nuevo");
		assertEquals(0, pendientes(caso));
	}

	/** Open-in-view: la sesión ya tenía sus cargos y disciplinas cuando otra persona los cambió. Se decide con lo confirmado. */
	@Test
	void conCargosYDisciplinasYaCargados_decideConLoConfirmado() throws Exception {
		Caso caso = caso(true);
		long cobrado = cargo(caso.alumno(), caso.alumno().taekwondo());
		jdbc.update("UPDATE alumno_deporte SET activo = 0 WHERE id = ?", caso.alumno().kickboxing());
		enSesionDePeticion(sesion -> {
			var ficha = sesion.find(com.taemoi.project.entities.Alumno.class, caso.alumno().id());
			assertEquals(4, ficha.getProductosAlumno().size());
			assertEquals(1, ficha.getDeportes().stream().filter(d -> Boolean.TRUE.equals(d.getActivo())).count());
			Thread otraPersona = new Thread(() -> {
				try {
					assertEquals(200, estado(pagar(cobrado)));
					jdbc.update("UPDATE alumno_deporte SET activo = 1 WHERE id = ?", caso.alumno().kickboxing());
				} catch (Exception ex) {
					throw new IllegalStateException(ex);
				}
			});
			otraPersona.start();
			otraPersona.join();
			assertEquals(200, estado(anonimizar(caso.alumno())));
		});
		assertEquals("anonimizado", estadoDe(caso.alumno()));
		assertEquals("pagado", dinero(cobrado));
		assertEquals(null, fila("producto_alumno", cobrado).get("cancelado_en"), "el que se pagó entretanto no se cancela");
		assertEquals("pagado", dinero(caso.pagado()));
		assertEquals(0, pendientes(caso));
	}

	// ------------------------------------------------------------------ eliminar

	@ParameterizedTest
	@EnumSource(names = { "CAMBIAR_DE_SEDE", "BORRAR_LA_CONVOCATORIA" })
	void eliminarYOtraOperacion(Otra otra) throws Exception {
		int trasEliminar = otra == Otra.CAMBIAR_DE_SEDE ? 404 : 204;
		sinInterbloqueos("eliminar, antes que " + otra, () -> {
			Caso caso = caso(false);
			MockHttpServletRequestBuilder peticion = peticion(otra, caso);
			try (Cruce cruce = new Cruce("alumno", caso.alumno().id())) {
				Future<Integer> eliminar = cruce.lanzar(eliminar(caso.alumno()));
				Future<Integer> segunda = cruce.lanzar(peticion);
				cruce.soltar();
				List<Integer> estados = List.of(resultado(eliminar), resultado(segunda));
				return cruce.resultado(estados.equals(List.of(200, trasEliminar)) && eliminado(caso, otra), estados);
			}
		});
		sinInterbloqueos("eliminar, después de " + otra, () -> {
			Caso caso = caso(false);
			MockHttpServletRequestBuilder peticion = peticion(otra, caso);
			long retenida = otra.retenida.equals("alumno") ? caso.alumno().id() : caso.examen().inscripcion();
			try (Cruce cruce = new Cruce(otra.retenida, retenida)) {
				Future<Integer> primera = cruce.lanzar(peticion);
				Future<Integer> eliminar = cruce.lanzar(eliminar(caso.alumno()));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(eliminar), resultado(primera));
				return cruce.resultado(estados.get(0) == 200 && estados.get(1) / 100 == 2 && eliminado(caso, otra), estados);
			}
		});
		sinInterbloqueos("eliminar y " + otra + ", a la vez", () -> {
			Caso caso = caso(false);
			List<Integer> estados = aLaVez(eliminar(caso.alumno()), peticion(otra, caso));
			return veredicto(estados.get(0) == 200 && (estados.get(1) / 100 == 2 || estados.get(1) == trasEliminar)
					&& eliminado(caso, otra), estados);
		});
	}

	private boolean eliminado(Caso caso, Otra otra) {
		return todoLoDe(caso.alumno()).values().stream().allMatch(List.of()::equals)
				&& !existe("alumno_convocatoria", caso.examen().inscripcion())
				&& !existe("producto_alumno", caso.examen().cargo())
				&& existe("convocatoria", caso.examen().convocatoria()) != (otra == Otra.BORRAR_LA_CONVOCATORIA);
	}

	// ------------------------------------------------------------------ bloquear varios cargos

	/** Por clave primaria y uno a uno: no toca el índice de la escuela, que otras operaciones alcanzan después del cargo. */
	@Test
	void bloquearVariosCargos_soloBloqueaSusFilas() throws Exception {
		Alumno a = alumno();
		List<Long> ids = new ArrayList<>();
		for (int i = 0; i < 3; i++) {
			ids.add(cargo(a, a.taekwondo()));
		}
		List<Long> desordenados = List.of(ids.get(2), ids.get(0), ids.get(1), ids.get(0));
		Set<String> bloqueos = new TreeSet<>();
		List<Long> devueltos = TenantContext.calcularCon(e.org, () -> transaccion.execute(t -> {
			List<Long> bloqueados = cargos.bloquearPorIdsEnOrden(desordenados);
			bloqueos.addAll(bloqueosDeCargos());
			return bloqueados;
		}));
		assertEquals(ids, devueltos);
		assertEquals(Set.of("PRIMARY X,REC_NOT_GAP " + ids.get(0), "PRIMARY X,REC_NOT_GAP " + ids.get(1),
				"PRIMARY X,REC_NOT_GAP " + ids.get(2)), bloqueos);
		assertEquals(List.of(), TenantContext.calcularCon(1L, () -> transaccion.execute(
				t -> cargos.bloquearPorIdsEnOrden(ids))), "los de otra escuela no se bloquean ni se devuelven");
	}

	/** Las filas de {@code producto_alumno} bloqueadas ahora: índice, modo y clave. */
	private static List<String> bloqueosDeCargos() {
		try (Connection root = DriverManager.getConnection(MYSQL.getJdbcUrl(), "root", MYSQL.getPassword());
				Statement consulta = root.createStatement();
				ResultSet fila = consulta.executeQuery("SELECT INDEX_NAME, LOCK_MODE, LOCK_DATA FROM "
						+ "performance_schema.data_locks WHERE OBJECT_NAME = 'producto_alumno' AND LOCK_TYPE = 'RECORD'")) {
			List<String> bloqueos = new ArrayList<>();
			while (fila.next()) {
				bloqueos.add(fila.getString(1) + " " + fila.getString(2) + " " + fila.getString(3));
			}
			return bloqueos;
		} catch (java.sql.SQLException ex) {
			throw new IllegalStateException(ex);
		}
	}

	// ------------------------------------------------------------------ utilidades

	/** {@link #repetir}; además, la vuelta está mal si InnoDB contó algún interbloqueo (1213). */
	private void sinInterbloqueos(String nombre, Callable<String> vuelta) throws Exception {
		repetir(nombre, nombre.endsWith("a la vez") ? VUELTAS_A_LA_VEZ : VUELTAS, () -> {
			long antes = interbloqueos();
			String resultado = vuelta.call();
			long cuantos = interbloqueos() - antes;
			return cuantos == 0 ? resultado : "MAL interbloqueos=" + cuantos + ", " + resultado;
		});
	}

	private Caso caso(boolean conPago) throws Exception {
		Alumno a = persona();
		Examen examen = examen(a);
		inscribirEn(examen.convocatoria(), alumno());
		long mensualidad = cargo(a, a.taekwondo());
		long pagado = 0;
		if (conPago) {
			pagado = cargo(a, a.kickboxing());
			assertEquals(200, estado(pagar(pagado)));
		}
		return new Caso(a, examen, mensualidad, pagado);
	}

	private MockHttpServletRequestBuilder peticion(Otra otra, Caso caso) {
		Alumno a = caso.alumno();
		return switch (otra) {
		case CAMBIAR_DE_SEDE -> cuerpoJson(put("/api/alumnos/" + a.id() + "/sede"), "{\"sedeId\":" + e.sB + "}");
		case COBRAR_UN_CARGO -> pagar(caso.mensualidad());
		case COBRAR_UN_EXAMEN -> pagar(caso.examen());
		case DAR_DE_BAJA -> baja(a);
		case ACTIVAR_UNA_DISCIPLINA -> activarKickboxing(a);
		case FINALIZAR_SU_PREINSCRIPCION -> finalizar(a, e.tA);
		case BORRAR_LA_CONVOCATORIA -> delete("/api/convocatorias/" + caso.examen().convocatoria());
		case ANADIR_UN_TUTOR -> anadirTutor(a);
		case INSCRIBIR_EN_OTRA_CONVOCATORIA -> inscribir(convocatoria(), a);
		case PASE_DE_GRADO_CON_EXAMEN -> pase(a, "pase-examen");
		};
	}

	private static MockHttpServletRequestBuilder pase(Alumno a, String tipo) {
		return cuerpoJson(post("/api/alumnos/" + a.id() + "/deportes/TAEKWONDO/" + tipo), "{}");
	}

	/** Un alumno ya anonimizado: ni el pase por recompensa ni el de examen le crean un cargo; 409, no 500. */
	@Test
	void paseDeGradoAUnAlumnoAnonimizado_409_ySinCargo() throws Exception {
		Caso caso = caso(false);
		assertEquals(200, estado(anonimizar(caso.alumno())));
		int pendientes = pendientes(caso);
		assertEquals(409, estado(pase(caso.alumno(), "pase-recompensa")));
		assertEquals(409, estado(pase(caso.alumno(), "pase-examen")));
		assertEquals(pendientes, pendientes(caso));
	}

	private int pendientes(Caso caso) {
		return cuenta("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ? AND pagado = 0 AND cancelado_en IS NULL",
				caso.alumno().id());
	}

	/**
	 * {@code anonimizado} si no queda ningún dato suyo, cargo pendiente ni disciplina activa, y los pagos siguen; {@code
	 * intacto, con un cargo nuevo} si no se anonimizó porque apareció uno. Si no, qué falla.
	 */
	private String quedaTrasAnonimizar(Caso caso, Otra otra, List<Integer> estados) {
		List<String> mal = new ArrayList<>();
		boolean cobrado = estados.get(1) == 200;
		if (!dinero(caso.pagado()).equals("pagado") || fila("producto_alumno", caso.pagado()).get("cancelado_en") != null) {
			mal.add("el cargo pagado: " + dinero(caso.pagado()));
		}
		if (!dinero(caso.mensualidad()).equals(otra == Otra.COBRAR_UN_CARGO && cobrado ? "pagado" : "sin pagar")) {
			mal.add("la mensualidad: " + dinero(caso.mensualidad()));
		}
		boolean borrado = otra == Otra.BORRAR_LA_CONVOCATORIA && estados.get(1) == 204;
		if (!dinero(caso.examen().cargo()).equals(
				borrado ? "sin cargo" : otra == Otra.COBRAR_UN_EXAMEN && cobrado ? "pagado" : "sin pagar")) {
			mal.add("el examen: " + dinero(caso.examen().cargo()));
		}
		if (cuenta("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ? AND pagado = 1 AND cancelado_en IS NOT NULL",
				caso.alumno().id()) > 0) {
			mal.add("un cargo pagado y cancelado");
		}
		Map<String, Object> ficha = fila("alumno", caso.alumno().id());
		if (ficha.get("anonimizado_en") == null) {
			boolean intacto = "LUCIA".equals(ficha.get("nombre")) && pendientes(caso) > 2;
			return mal.isEmpty() && intacto ? "intacto, con un cargo nuevo" : "SIN ANONIMIZAR " + mal;
		}
		if (pendientes(caso) > 0) {
			mal.add("cargos sin pagar vivos: " + pendientes(caso));
		}
		if (cuenta("SELECT COUNT(*) FROM preinscripcion WHERE alumno_id = ?", caso.alumno().id()) > 0) {
			mal.add("una preinscripción vinculada");
		}
		if (!estadoDe(caso.alumno()).equals("anonimizado")) {
			mal.add(estadoDe(caso.alumno()));
		}
		return mal.isEmpty() ? "anonimizado" : mal.toString();
	}
}
