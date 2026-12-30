package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mockingDetails;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import javax.sql.DataSource;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.jayway.jsonpath.JsonPath;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.CobroRepository;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.JwtService;

import jakarta.servlet.http.Cookie;

/**
 * Ediciones simultáneas, pieza 1, contra MySQL: el cobro del examen desde la convocatoria a la vez que otra operación
 * borra o cambia el mismo cargo. Los cruces se fuerzan reteniendo una fila desde otra conexión y comprobando quién
 * espera ({@link EsperaDeBloqueo}); además, cada carrera se repite sin forzar. Tras cada cruce se comprueba
 * {@link #assertDineroCuadrado}. Escuela sintética de {@link EscuelaConSedesDePrueba}.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class CarrerasConvocatoriaIntegrationTest extends MySqlIntegrationTest {

	private static final int FILA_BLOQUEADA = 3572;

	@Autowired MockMvc mvc;
	@Autowired JdbcTemplate jdbc;
	@Autowired DataSource dataSource;
	@Autowired JwtService jwtService;
	@Autowired UsuarioRepository usuarios;
	@Autowired GrupoService grupoService;
	@Autowired AlumnoRepository alumnos;

	@MockitoBean JavaMailSender mailSender;
	/** Solo para colocar otra petición en un punto exacto del borrado; lo demás llega al repositorio real. */
	@MockitoSpyBean CobroRepository cobroRepository;

	EscuelaConSedesDePrueba e;
	/** Las dos personas: Ana (propietaria) y Berta (gestora). */
	String ana;
	String berta;
	/** Lo último que había antes de cada test: las comprobaciones miran solo lo posterior. */
	long ultimoCargo;
	long ultimoCobro;

	@BeforeAll
	void preparar() {
		e = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-carreras");
		long propietario = e.cuenta(usuarios, "propietario");
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, 'PROPIETARIO')",
				propietario, e.org);
		ana = e.token(jwtService, usuarios, propietario);
		berta = e.token(jwtService, usuarios, e.gestor);
		// Con fecha de grado, marcar el pago de un examen no la rellena (la disciplina de prueba no tiene grados).
		jdbc.update("UPDATE alumno_deporte SET fecha_grado = '2024-01-01' WHERE organizacion_id = ?", e.org);
	}

	@BeforeEach
	void soloLoDeEsteTest() {
		ultimoCargo = jdbc.queryForObject("SELECT COALESCE(MAX(id), 0) FROM producto_alumno", Long.class);
		ultimoCobro = jdbc.queryForObject("SELECT COALESCE(MAX(id), 0) FROM cobro", Long.class);
	}

	@AfterEach
	void sinFugas() {
		assertNull(TenantContext.get(), "El test dejó una organización fijada en el hilo");
		SecurityContextHolder.clearContext();
	}

	// ================================================================== borrar la convocatoria mientras se cobra

	/** El cobro ya tiene el cargo cuando llega el borrado: el borrado espera, ve el cobro confirmado y no borra nada. */
	@Test
	void borrarConvocatoria_mientrasSeCobra_espera_409_yElCobroSigueActivo() throws Exception {
		Examen examen = examen(e.aA);
		try (Cruce cruce = new Cruce()) {
			cruce.retener("alumno_convocatoria", examen.inscripcion());
			Future<Integer> cobro = cruce.lanzar(pagar(examen), berta);
			EsperaDeBloqueo.deTransacciones(1, cobro);
			Future<Integer> borrado = cruce.lanzar(borrar(examen), ana);
			EsperaDeBloqueo.deTransacciones(2, cobro, borrado);
			cruce.soltar();
			assertEquals(200, resultado(cobro));
			assertEquals(409, resultado(borrado));
		}
		assertTrue(existe("convocatoria", examen.convocatoria()));
		assertCuadrado(examen, true, 20.0);
		assertDineroCuadrado();
	}

	/** El borrado llegó antes: el cobro espera al cargo, ya no lo encuentra y no registra nada. */
	@Test
	void cobrar_mientrasSeBorraLaConvocatoria_400SinCobro() throws Exception {
		Examen examen = examen(e.aA);
		try (Cruce cruce = new Cruce()) {
			cruce.retener("alumno_convocatoria", examen.inscripcion());
			Future<Integer> borrado = cruce.lanzar(borrar(examen), ana);
			EsperaDeBloqueo.deTransacciones(1, borrado);
			Future<Integer> cobro = cruce.lanzar(pagar(examen), berta);
			EsperaDeBloqueo.deTransacciones(2, borrado, cobro);
			cruce.soltar();
			assertEquals(204, resultado(borrado));
			assertEquals(400, resultado(cobro));
		}
		assertBorrado(examen);
		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM cobro WHERE id > ? AND organizacion_id = ?",
				Integer.class, ultimoCobro, e.org));
		assertDineroCuadrado();
	}

	/** Con varios alumnos: los cargos, por id ascendente, y nada se borra hasta tenerlos todos. */
	@Test
	void borrarConvocatoria_conVariosAlumnos_bloqueaLosCargosPorId_antesDeBorrarNada() throws Exception {
		long primero = cargo(e.aA);
		long segundo = cargo(e.aB);
		long convocatoria = convocatoria();
		// Las inscripciones, en el orden contrario al de sus cargos.
		Examen delSegundo = inscribir(convocatoria, e.aB, segundo);
		Examen delPrimero = inscribir(convocatoria, e.aA, primero);
		try (Cruce cruce = new Cruce()) {
			cruce.retener("producto_alumno", primero);
			Future<Integer> borrado = cruce.lanzar(borrar(delPrimero), ana);
			EsperaDeBloqueo.deTransacciones(1, borrado);
			assertTrue(existe("producto_alumno", segundo), "no se borra nada mientras falte un cargo por bloquear");
			assertFalse(bloqueada("producto_alumno", segundo), "el cargo siguiente se bloquea después");
			cruce.soltar();
			assertEquals(204, resultado(borrado));
		}
		assertBorrado(delPrimero);
		assertBorrado(delSegundo);
	}

	/** Un encargo con la devolución pendiente impide borrar su cargo: la convocatoria entera se queda como estaba. */
	@Test
	void borrarConvocatoria_siUnCargoNoSePuedeBorrar_409_yNoSeBorraNinguno() throws Exception {
		Examen uno = examen(e.aA);
		Examen otro = inscribir(uno.convocatoria(), e.aB, cargo(e.aB));
		jdbc.update("""
				INSERT INTO solicitud (organizacion_id, sede_id, tipo, estado, solicitado_por_usuario_id, solicitado_en,
				  motivo, producto_alumno_id, alumno_id, concepto, importe, devolucion_pendiente)
				VALUES (?, ?, 'ENCARGO', 'RECHAZADO', ?, NOW(6), 'IT carreras', ?, ?, 'IT', 20.00, TRUE)""", e.org, e.sB,
				e.gestor, otro.cargo(), e.aB);

		assertEquals(409, estado(borrar(uno), ana));
		assertTrue(existe("convocatoria", uno.convocatoria()));
		assertCuadrado(uno, false, 20.0);
		assertCuadrado(otro, false, 20.0);

		jdbc.update("UPDATE solicitud SET devolucion_pendiente = FALSE WHERE producto_alumno_id = ?", otro.cargo());
		assertEquals(204, estado(borrar(uno), ana));
		assertBorrado(uno);
		assertBorrado(otro);
		assertDineroCuadrado();
	}

	@Test
	void borrarConvocatoriaYCobrarALaVez_repetido_sinCobrosHuerfanosNiInterbloqueos() throws Exception {
		for (int vuelta = 0; vuelta < 15; vuelta++) {
			Examen uno = examen(e.aA);
			Examen otro = inscribir(uno.convocatoria(), e.aB, cargo(e.aB));
			List<Integer> estados = aLaVez(() -> estado(borrar(uno), ana), () -> estado(pagar(uno), berta),
					() -> estado(pagar(otro), berta));
			if (estados.get(0) == 204) {
				assertEquals(List.of(400, 400), estados.subList(1, 3), "vuelta " + vuelta);
				assertBorrado(uno);
				assertBorrado(otro);
			} else {
				// Un cobro llegó antes: no se borra nada y los dos quedan cobrados.
				assertEquals(List.of(409, 200, 200), estados, "vuelta " + vuelta);
				assertTrue(existe("convocatoria", uno.convocatoria()));
				assertCuadrado(uno, true, 20.0);
				assertCuadrado(otro, true, 20.0);
			}
			assertDineroCuadrado();
		}
	}

	// ================================================================== borrar la convocatoria con exámenes pagados

	/** Decisión del propietario del 30/12/2026: con un examen pagado no se elimina, y no cambia nada. */
	@Test
	void borrarConvocatoria_conUnExamenPagado_409_yTodoIntacto() throws Exception {
		long alumno = alumnoConDerecho("PAGADO");
		Examen pagado = examen(alumno);
		Examen pendiente = inscribir(pagado.convocatoria(), e.aB, cargo(e.aB));
		assertEquals(200, estado(pagar(pagado), berta));
		jdbc.update("UPDATE alumno SET tiene_derecho_examen = 1 WHERE id = ?", e.aB);
		Map<String, Object> antes = todoLoDe(pagado, pendiente);

		assertEquals("409 No se puede eliminar: hay 1 examen pagado. Revierte antes ese pago.", respuesta(borrar(pagado)));

		assertEquals(antes, todoLoDe(pagado, pendiente));
		assertEquals(true, ficha(alumno).get("tiene_derecho_examen"));
		assertCuadrado(pagado, true, 20.0);
		assertCuadrado(pendiente, false, 20.0);
		assertDineroCuadrado();
	}

	/** Cuenta los exámenes pagados, no los inscritos ni los cobros: también uno antiguo sin cobro y un cobro sin marcar. */
	@Test
	void borrarConvocatoria_conPagadosYPendientes_409_conElNumeroDePagados() throws Exception {
		Examen conCobro = examen(alumnoConDerecho("CONCOBRO"));
		Examen sinCobro = otroEn(conCobro, "SINCOBRO");
		Examen sinMarcar = otroEn(conCobro, "SINMARCAR");
		Examen pendiente = otroEn(conCobro, "PENDIENTE");
		Examen revertido = otroEn(conCobro, "REVERTIDO");
		for (Examen examen : List.of(conCobro, sinMarcar, revertido)) {
			assertEquals(200, estado(pagar(examen), berta));
		}
		assertEquals(200, estado(revertir(revertido), berta));
		jdbc.update("UPDATE producto_alumno SET pagado = 1 WHERE id = ?", sinCobro.cargo());
		jdbc.update("UPDATE producto_alumno SET pagado = 0 WHERE id = ?", sinMarcar.cargo());
		Map<String, Object> antes = todoLoDe(conCobro, sinCobro, sinMarcar, pendiente, revertido);

		assertEquals("409 No se puede eliminar: hay 3 exámenes pagados. Revierte antes esos pagos.",
				respuesta(borrar(conCobro)));

		assertEquals(antes, todoLoDe(conCobro, sinCobro, sinMarcar, pendiente, revertido));
	}

	/**
	 * Un pago revertido con los grados ya actualizados, desde la convocatoria (gestión) o desde la tesorería (propietaria),
	 * no impide eliminar.
	 */
	@Test
	void borrarConvocatoria_conElPagoRevertido_204_yElCobroSigueAnulado() throws Exception {
		for (boolean desdeTesoreria : List.of(false, true)) {
			Examen examen = examen(alumnoConDerecho(desdeTesoreria ? "REVTES" : "REVCONV"));
			assertEquals(200, estado(pagar(examen), berta));
			assertEquals(200, estado(put("/api/convocatorias/" + examen.convocatoria() + "/actualizar-grados"), ana));
			assertEquals(409, estado(borrar(examen), ana));
			assertEquals(200, estado(desdeTesoreria ? cambiarCargo(examen, "{\"pagado\":false}") : revertir(examen),
					desdeTesoreria ? ana : berta));
			Map<String, Object> cobro = jdbc.queryForMap("SELECT * FROM cobro WHERE producto_alumno_id = ?", examen.cargo());
			assertEquals("ANULADO", cobro.get("estado"));

			assertEquals(204, estado(borrar(examen), ana));

			assertBorrado(examen);
			cobro.put("producto_alumno_id", null);
			assertEquals(cobro, jdbc.queryForMap("SELECT * FROM cobro WHERE id = ?", cobro.get("id")));
		}
		assertDineroCuadrado();
	}

	/** Lo ya devuelto no impide eliminar: el cobro y su devolución siguen activos y solo pierden el cargo. */
	@Test
	void borrarConvocatoria_soloConDevueltos_204_yElCobroYSuDevolucionSiguenActivos() throws Exception {
		Examen devuelto = examen(alumnoConDerecho("DEVUELTO"));
		Examen pendiente = otroEn(devuelto, "SINPAGAR");
		long cobroId = pagarYDevolver(devuelto);
		assertCuadrado(devuelto, true, 20.0);
		Map<String, Object> cobro = jdbc.queryForMap("SELECT * FROM cobro WHERE id = ?", cobroId);
		Map<String, Object> devolucion = devolucionDe(cobroId);
		assertEquals("ACTIVO", cobro.get("estado"));
		assertEquals("ACTIVO", devolucion.get("estado"));

		assertEquals("204", respuesta(borrar(devuelto)));

		assertBorrado(devuelto);
		assertBorrado(pendiente);
		cobro.put("producto_alumno_id", null);
		cobro.put("producto_alumno_activo_id", null);
		devolucion.put("producto_alumno_id", null);
		assertEquals(cobro, jdbc.queryForMap("SELECT * FROM cobro WHERE id = ?", cobroId));
		assertEquals(devolucion, devolucionDe(cobroId));
	}

	/** Uno devuelto y otro pagado: lo impide solo el pagado. Con la devolución anulada, vuelven a contar los dos. */
	@Test
	void borrarConvocatoria_conUnDevueltoYUnPagado_409_cuentaSoloElPagado() throws Exception {
		Examen devuelto = examen(alumnoConDerecho("DEVUELTO2"));
		Examen pagado = otroEn(devuelto, "PAGADO2");
		long cobroId = pagarYDevolver(devuelto);
		assertEquals(200, estado(pagar(pagado), berta));
		Map<String, Object> antes = todoLoDe(devuelto, pagado);
		Map<String, Object> devolucion = devolucionDe(cobroId);

		assertEquals("409 No se puede eliminar: hay 1 examen pagado. Revierte antes ese pago.", respuesta(borrar(pagado)));

		assertEquals(antes, todoLoDe(devuelto, pagado));
		assertEquals(devolucion, devolucionDe(cobroId));

		assertEquals(200, estado(post("/api/caja/movimientos/" + devolucion.get("id") + "/anular")
				.contentType(MediaType.APPLICATION_JSON).content("{\"motivo\":\"No se devolvió\"}"), ana));
		assertEquals("409 No se puede eliminar: hay 2 exámenes pagados. Revierte antes esos pagos.",
				respuesta(borrar(pagado)));
		assertEquals(antes, todoLoDe(devuelto, pagado));
	}

	/**
	 * La propietaria anula la devolución cuando el borrado ya ha contado y va a anular los cobros sin devolver: ese examen
	 * vuelve a estar pagado. 409 y se deshace la anulación del cobro; antes se borraba todo y ese dinero dejaba de contar.
	 */
	@Test
	void borrarConvocatoria_siSeAnulaLaDevolucionTrasContar_409_yTodoIntacto() throws Exception {
		long alumno = alumnoConDerecho("DEVANULADA");
		Examen examen = examen(alumno);
		long cobroId = pagarYDevolver(examen);
		long devolucion = ((Number) devolucionDe(cobroId).get("id")).longValue();
		Map<String, Object> antes = todoLoDe(examen);
		List<Integer> anulaciones = new ArrayList<>();
		try (Cruce cruce = new Cruce()) {
			doAnswer(invocacion -> {
				// En otro hilo, con su propia transacción, y confirmada antes de seguir.
				anulaciones.add(resultado(cruce.lanzar(post("/api/caja/movimientos/" + devolucion + "/anular")
						.contentType(MediaType.APPLICATION_JSON).content("{\"motivo\":\"No se devolvió\"}"), ana)));
				return mockingDetails(cobroRepository).getMockCreationSettings().getDefaultAnswer().answer(invocacion);
			}).when(cobroRepository).anularDeCargosBorrados(any(), any(), any(), any());

			assertEquals("409 No se puede eliminar: hay 1 examen pagado. Revierte antes ese pago.",
					respuesta(borrar(examen)));
		}

		assertEquals(List.of(200), anulaciones);
		assertEquals("ANULADO", devolucionDe(cobroId).get("estado"));
		assertEquals(antes, todoLoDe(examen));
		assertEquals("ACTIVO", jdbc.queryForObject("SELECT estado FROM cobro WHERE id = ?", String.class, cobroId));
		assertEquals(true, ficha(alumno).get("tiene_derecho_examen"));
		assertCuadrado(examen, true, 20.0);
		assertDineroCuadrado();
	}

	// ================================================================== el derecho a examen al borrar la convocatoria

	/** Una ficha heredada que hoy no pasa la validación no impide quitar el derecho, ni a ella ni a los demás. */
	@Test
	void borrarConvocatoria_conUnaFichaNoValida_204_yQuitaElDerechoSoloALosInscritos() throws Exception {
		EscuelaConSedesDePrueba otraEscuela = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios,
				"it-carreras-otra");
		long noValido = alumnoConDerecho("NOVALIDO");
		long valido = alumnoConDerecho("VALIDO");
		long noInscrito = alumnoConDerecho("NOINSCRITO");
		jdbc.update("UPDATE alumno SET nif = '123' WHERE id = ?", noValido);
		jdbc.update("UPDATE alumno SET tiene_derecho_examen = 1 WHERE id = ?", otraEscuela.aA);
		Examen uno = examen(noValido);
		Examen otro = inscribir(uno.convocatoria(), valido, cargo(valido));
		Map<String, Object> fichaNoValida = ficha(noValido);
		Map<String, Object> fichaValida = ficha(valido);
		Map<String, Object> fichaNoInscrito = ficha(noInscrito);
		Map<String, Object> fichaDeOtraEscuela = ficha(otraEscuela.aA);

		assertEquals(204, estado(borrar(uno), ana));

		assertBorrado(uno);
		assertBorrado(otro);
		fichaNoValida.put("tiene_derecho_examen", false);
		fichaValida.put("tiene_derecho_examen", false);
		assertEquals(fichaNoValida, ficha(noValido));
		assertEquals(fichaValida, ficha(valido));
		assertEquals(fichaNoInscrito, ficha(noInscrito));
		assertEquals(fichaDeOtraEscuela, ficha(otraEscuela.aA));

		// Aunque llegara el id de un alumno de otra escuela, no se cambia.
		assertEquals(0, TenantContext.calcularCon(e.org,
				() -> alumnos.quitarDerechoExamen(List.of(otraEscuela.aA))).intValue());
		assertEquals(fichaDeOtraEscuela, ficha(otraEscuela.aA));
	}

	/** Otra persona guarda la ficha entre la lectura del alumno y la escritura del derecho: su cambio se conserva. */
	@Test
	void borrarConvocatoria_mientrasOtraPersonaGuardaLaFicha_noPisaLoGuardado() throws Exception {
		long alumno = alumnoConDerecho("FICHA");
		Examen examen = examen(alumno);
		Map<String, Object> esperada = ficha(alumno);
		esperada.put("telefono", "611111111");
		esperada.put("direccion", "Calle Nueva 2");
		esperada.put("tiene_derecho_examen", false);
		try (Cruce cruce = new Cruce()) {
			cruce.ejecutar("UPDATE alumno SET telefono = '611111111', direccion = 'Calle Nueva 2' WHERE id = " + alumno);
			Future<Integer> borrado = cruce.lanzar(borrar(examen), ana);
			EsperaDeBloqueo.deTransacciones(1, borrado);
			// Espera ya por el derecho, con la convocatoria borrada y confirmada: el alumno se leyó antes.
			assertBorrado(examen);
			cruce.soltar();
			assertEquals(204, resultado(borrado));
		}
		assertEquals(esperada, ficha(alumno));
	}

	/** Si falla quitar el derecho, la convocatoria ya está borrada: no se devuelve un error que invite a repetir. */
	@Test
	void borrarConvocatoria_siFallaQuitarElDerecho_204_yLaConvocatoriaSigueBorrada() throws Exception {
		long alumno = alumnoConDerecho("FALLO");
		Examen examen = examen(alumno);
		Map<String, Object> antes = ficha(alumno);
		try (Cruce cruce = new Cruce()) {
			cruce.retener("alumno", alumno);
			Future<Integer> borrado = cruce.lanzar(borrar(examen), ana);
			EsperaDeBloqueo.deTransacciones(1, borrado);
			EsperaDeBloqueo.interrumpirLaQueEspera();
			assertEquals(204, resultado(borrado));
		}
		assertBorrado(examen);
		assertEquals(antes, ficha(alumno));
	}

	// ================================================================== quitar a un alumno mientras se cobra

	@Test
	void quitarAlUnAlumnoYCobrarALaVez_repetido_ganaUnoSolo() throws Exception {
		for (int vuelta = 0; vuelta < 15; vuelta++) {
			Examen examen = examen(e.aA);
			List<Integer> estados = aLaVez(
					() -> estado(delete("/api/alumnos/" + examen.convocatoria() + "/alumno/" + e.aA), ana),
					() -> estado(pagar(examen), berta));
			if (estados.get(1) == 200) {
				assertEquals(409, estados.get(0), "el examen ya está pagado");
				assertCuadrado(examen, true, 20.0);
			} else {
				assertEquals(400, estados.get(1));
				assertFalse(existe("alumno_convocatoria", examen.inscripcion()));
				assertFalse(existe("producto_alumno", examen.cargo()));
			}
			assertDineroCuadrado();
		}
	}

	// ================================================================== la tesorería cambia el cargo mientras se cobra

	/**
	 * La tesorería cambia el cargo y espera a la inscripción: mientras tanto el cargo sigue bloqueado, así que nadie puede
	 * cobrarlo entre el cambio y su copia a la inscripción. La convocatoria espera y decide con lo ya copiado.
	 */
	@ParameterizedTest
	@CsvSource(delimiter = '|', textBlock = """
			false | {"precio":30.0}   | {"cuantiaExamen":20.0,"pagado":true,"antes":{"cuantiaExamen":20.0,"pagado":false}}  | 409 | false | 30.0
			false | {"pagado":true}   | {"cuantiaExamen":25.0,"pagado":false,"antes":{"cuantiaExamen":20.0,"pagado":false}} | 409 | true  | 20.0
			true  | {"pagado":false}  | {"cuantiaExamen":25.0,"pagado":true,"antes":{"cuantiaExamen":20.0,"pagado":true}}   | 200 | false | 25.0
			""")
	void tesoreriaCambiaElCargo_yLoCopiaALaInscripcionConElCargoBloqueado(boolean pagadoAntes, String tesoreria,
			String convocatoria, int estadoConvocatoria, boolean pagado, double importe) throws Exception {
		Examen examen = examen(e.aA);
		if (pagadoAntes) {
			assertEquals(200, estado(pagar(examen), berta));
		}
		try (Cruce cruce = new Cruce()) {
			cruce.retener("alumno_convocatoria", examen.inscripcion());
			Future<Integer> cambio = cruce.lanzar(cambiarCargo(examen, tesoreria), ana);
			EsperaDeBloqueo.deTransacciones(1, cambio);
			assertTrue(bloqueada("producto_alumno", examen.cargo()), "el cargo quedó libre antes de copiarlo");
			Future<Integer> otra = cruce.lanzar(cambiarInscripcion(examen, convocatoria), berta);
			EsperaDeBloqueo.deTransacciones(2, cambio, otra);
			cruce.soltar();
			assertEquals(200, resultado(cambio));
			assertEquals(estadoConvocatoria, resultado(otra));
		}
		assertCuadrado(examen, pagado, importe);
		assertDineroCuadrado();
	}

	@Test
	void precioDesdeTesoreriaYCobroDesdeLaConvocatoriaALaVez_repetido_siempreDeAcuerdo() throws Exception {
		for (int vuelta = 0; vuelta < 120; vuelta++) {
			Examen examen = examen(e.aA);
			List<Integer> estados = aLaVez(() -> estado(cambiarCargo(examen, "{\"precio\":30.0}"), ana),
					() -> estado(pagar(examen), berta));
			boolean cobrado = estados.get(1) == 200;
			assertEquals(cobrado ? List.of(409, 200) : List.of(200, 409), estados, "vuelta " + vuelta);
			assertCuadrado(examen, cobrado, cobrado ? 20.0 : 30.0);
		}
		assertDineroCuadrado();
	}

	// ------------------------------------------------------------------ utilidades

	private record Examen(long convocatoria, long inscripcion, long cargo) {
	}

	/** Otra conexión que retiene filas hasta {@link #soltar} y los hilos de las peticiones que se cruzan. */
	private final class Cruce implements AutoCloseable {
		private final ExecutorService hilos = Executors.newCachedThreadPool();
		private final Connection otra;

		Cruce() throws SQLException {
			otra = dataSource.getConnection();
			otra.setAutoCommit(false);
		}

		void retener(String tabla, long id) throws SQLException {
			try (Statement s = otra.createStatement()) {
				s.executeQuery("SELECT id FROM " + tabla + " WHERE id = " + id + " FOR UPDATE").close();
			}
		}

		void ejecutar(String cambio) throws SQLException {
			try (Statement s = otra.createStatement()) {
				s.executeUpdate(cambio);
			}
		}

		Future<Integer> lanzar(MockHttpServletRequestBuilder peticion, String token) {
			return hilos.submit(() -> estado(peticion, token));
		}

		void soltar() throws SQLException {
			otra.commit();
		}

		@Override
		public void close() throws SQLException {
			try {
				otra.rollback();
				otra.setAutoCommit(true);
			} finally {
				otra.close();
				hilos.shutdownNow();
			}
		}
	}

	private static int resultado(Future<Integer> peticion) throws Exception {
		return peticion.get(60, TimeUnit.SECONDS);
	}

	/** Si otra transacción tiene bloqueada esa fila. */
	private boolean bloqueada(String tabla, long id) throws SQLException {
		try (Connection sonda = dataSource.getConnection(); Statement s = sonda.createStatement()) {
			s.executeQuery("SELECT id FROM " + tabla + " WHERE id = " + id + " FOR UPDATE NOWAIT").close();
			return false;
		} catch (SQLException error) {
			if (error.getErrorCode() == FILA_BLOQUEADA) {
				return true;
			}
			throw error;
		}
	}

	/** En todo el test: ningún cobro activo sin cargo, y cada cargo de examen de acuerdo con su cobro e inscripción. */
	private void assertDineroCuadrado() {
		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM cobro WHERE id > ? AND organizacion_id = ? "
				+ "AND estado = 'ACTIVO' AND producto_alumno_id IS NULL", Integer.class, ultimoCobro, e.org), "cobros activos sin cargo");
		assertEquals(List.of(), jdbc.queryForList("""
				SELECT pa.id, pa.precio, pa.pagado, ac.cuantia_examen, ac.pagado AS inscripcion_pagada, c.importe
				FROM producto_alumno pa
				LEFT JOIN alumno_convocatoria ac ON ac.producto_alumno_id = pa.id
				LEFT JOIN cobro c ON c.producto_alumno_id = pa.id AND c.estado = 'ACTIVO'
				WHERE pa.id > ? AND pa.organizacion_id = ? AND (ac.id IS NULL OR ac.pagado <> pa.pagado OR ac.cuantia_examen <> pa.precio
				  OR pa.pagado <> (c.id IS NOT NULL) OR c.importe <> pa.precio)""", ultimoCargo, e.org), "cargo, inscripción y cobro");
	}

	private void assertCuadrado(Examen examen, boolean pagado, double importe) {
		Map<String, Object> cargo = jdbc.queryForMap("SELECT * FROM producto_alumno WHERE id = ?", examen.cargo());
		Map<String, Object> inscripcion = jdbc.queryForMap("SELECT * FROM alumno_convocatoria WHERE id = ?",
				examen.inscripcion());
		assertEquals(pagado, cargo.get("pagado"), "pago del cargo");
		assertEquals(pagado, inscripcion.get("pagado"), "pago de la inscripción");
		assertEquals(importe, ((Number) cargo.get("precio")).doubleValue(), "precio del cargo");
		assertEquals(importe, ((Number) inscripcion.get("cuantia_examen")).doubleValue(), "cuantía de la inscripción");
		List<BigDecimal> activos = jdbc.queryForList(
				"SELECT importe FROM cobro WHERE producto_alumno_id = ? AND estado = 'ACTIVO'", BigDecimal.class,
				examen.cargo());
		assertEquals(pagado ? List.of(importe) : List.of(), activos.stream().map(BigDecimal::doubleValue).toList(),
				"cobros activos");
	}

	private void assertBorrado(Examen examen) {
		assertFalse(existe("convocatoria", examen.convocatoria()));
		assertFalse(existe("alumno_convocatoria", examen.inscripcion()));
		assertFalse(existe("producto_alumno", examen.cargo()));
	}

	private boolean existe(String tabla, long id) {
		return jdbc.queryForObject("SELECT COUNT(*) FROM " + tabla + " WHERE id = ?", Integer.class, id) == 1;
	}

	private long alumnoConDerecho(String nombre) {
		long id = e.alumno(nombre + e.marca, e.sA, true);
		jdbc.update("UPDATE alumno SET tiene_derecho_examen = 1 WHERE id = ?", id);
		return id;
	}

	private Map<String, Object> ficha(long alumno) {
		return jdbc.queryForMap("SELECT * FROM alumno WHERE id = ?", alumno);
	}

	/** Una convocatoria nueva con el alumno inscrito: 20 €, sin pagar. */
	private Examen examen(long alumno) {
		return inscribir(convocatoria(), alumno, cargo(alumno));
	}

	private long convocatoria() {
		jdbc.update("INSERT INTO convocatoria (fecha_convocatoria, organizacion_id, disciplina_id) VALUES "
				+ "('2026-06-01', ?, ?)", e.org, e.disciplina);
		return jdbc.queryForObject("SELECT MAX(id) FROM convocatoria WHERE organizacion_id = ?", Long.class, e.org);
	}

	private long cargo(long alumno) {
		jdbc.update("""
				INSERT INTO producto_alumno (alumno_id, concepto, precio, cantidad, pagado, fecha_asignacion,
				  organizacion_id, sede_id)
				VALUES (?, 'DERECHO A EXAMEN CARRERAS', 20.0, 1, 0, NOW(), ?,
				  (SELECT sede_principal_id FROM alumno WHERE id = ?))""", alumno, e.org, alumno);
		return jdbc.queryForObject("SELECT MAX(id) FROM producto_alumno WHERE organizacion_id = ?", Long.class, e.org);
	}

	/** Con la disciplina del alumno, si la tiene, como el alta real: sin ella no se carga ninguna colección que la propague. */
	private Examen inscribir(long convocatoria, long alumno, long cargo) {
		jdbc.update("""
				INSERT INTO alumno_convocatoria (cuantia_examen, pagado, alumno_id, convocatoria_id, organizacion_id,
				  producto_alumno_id, alumno_deporte_id) VALUES (20, 0, ?, ?, ?, ?,
				  (SELECT id FROM alumno_deporte WHERE alumno_id = ? AND disciplina_id = ?))""", alumno, convocatoria,
				e.org, cargo, alumno, e.disciplina);
		return new Examen(convocatoria, jdbc.queryForObject(
				"SELECT id FROM alumno_convocatoria WHERE producto_alumno_id = ?", Long.class, cargo), cargo);
	}

	private Examen otroEn(Examen examen, String nombre) {
		long alumno = alumnoConDerecho(nombre);
		return inscribir(examen.convocatoria(), alumno, cargo(alumno));
	}

	/** Las filas de esos exámenes: convocatoria, inscripción, cargo, cobros y ficha del alumno. */
	private Map<String, Object> todoLoDe(Examen... examenes) {
		Map<String, Object> filas = new LinkedHashMap<>();
		for (Examen examen : examenes) {
			String de = " " + examen.inscripcion();
			filas.put("convocatoria" + de, jdbc.queryForList("SELECT * FROM convocatoria WHERE id = ?", examen.convocatoria()));
			filas.put("inscripción" + de,
					jdbc.queryForList("SELECT * FROM alumno_convocatoria WHERE id = ?", examen.inscripcion()));
			filas.put("cargo" + de, jdbc.queryForList("SELECT * FROM producto_alumno WHERE id = ?", examen.cargo()));
			filas.put("cobros" + de,
					jdbc.queryForList("SELECT * FROM cobro WHERE producto_alumno_id = ? ORDER BY id", examen.cargo()));
			filas.put("ficha" + de, jdbc.queryForList(
					"SELECT a.* FROM alumno a JOIN producto_alumno pa ON pa.alumno_id = a.id WHERE pa.id = ?", examen.cargo()));
		}
		return filas;
	}

	/** El estado y el {@code mensaje} del error, como los recibe Ana. */
	private String respuesta(MockHttpServletRequestBuilder peticion) throws Exception {
		MockHttpServletResponse r = mvc.perform(peticion.cookie(new Cookie("jwt", ana))).andReturn().getResponse();
		String cuerpo = r.getContentAsString(StandardCharsets.UTF_8);
		return r.getStatus() + (cuerpo.isEmpty() ? "" : " " + JsonPath.read(cuerpo, "$.mensaje"));
	}

	/** Paga el examen y devuelve ese dinero desde la caja de la sede; el id del cobro. */
	private long pagarYDevolver(Examen examen) throws Exception {
		assertEquals(200, estado(pagar(examen), berta));
		long cobro = jdbc.queryForObject("SELECT id FROM cobro WHERE producto_alumno_id = ? AND estado = 'ACTIVO'",
				Long.class, examen.cargo());
		assertEquals(201, estado(post("/api/caja/sedes/" + e.sA + "/movimientos").contentType(MediaType.APPLICATION_JSON)
				.content("{\"tipo\":\"DEVOLUCION\",\"cobroId\":" + cobro + ",\"nota\":\"No se presentó\"}"), berta));
		return cobro;
	}

	private Map<String, Object> devolucionDe(long cobro) {
		return jdbc.queryForMap("SELECT * FROM movimiento_caja WHERE cobro_id = ? AND tipo = 'DEVOLUCION'", cobro);
	}

	private static MockHttpServletRequestBuilder revertir(Examen examen) {
		return cambiarInscripcion(examen,
				"{\"cuantiaExamen\":20.0,\"pagado\":false,\"antes\":{\"cuantiaExamen\":20.0,\"pagado\":true}}");
	}

	private static MockHttpServletRequestBuilder borrar(Examen examen) {
		return delete("/api/convocatorias/" + examen.convocatoria());
	}

	/** Marca el pago de los 20 € que la pantalla leyó sin pagar. */
	private static MockHttpServletRequestBuilder pagar(Examen examen) {
		return cambiarInscripcion(examen,
				"{\"cuantiaExamen\":20.0,\"pagado\":true,\"antes\":{\"cuantiaExamen\":20.0,\"pagado\":false}}");
	}

	private static MockHttpServletRequestBuilder cambiarInscripcion(Examen examen, String cuerpo) {
		return put("/api/convocatorias/alumno/" + examen.inscripcion()).contentType(MediaType.APPLICATION_JSON)
				.content(cuerpo);
	}

	private static MockHttpServletRequestBuilder cambiarCargo(Examen examen, String cuerpo) {
		return put("/api/productos-alumno/" + examen.cargo()).contentType(MediaType.APPLICATION_JSON).content(cuerpo);
	}

	private int estado(MockHttpServletRequestBuilder peticion, String token) throws Exception {
		return mvc.perform(peticion.cookie(new Cookie("jwt", token))).andReturn().getResponse().getStatus();
	}

	/** Todas a la vez, cada una en su hilo; los estados, en el orden de las acciones. */
	@SafeVarargs
	private static List<Integer> aLaVez(Callable<Integer>... acciones) throws Exception {
		ExecutorService hilos = Executors.newFixedThreadPool(acciones.length);
		CyclicBarrier salida = new CyclicBarrier(acciones.length);
		try {
			List<Future<Integer>> futuros = new ArrayList<>();
			for (Callable<Integer> accion : acciones) {
				futuros.add(hilos.submit(() -> {
					salida.await(10, TimeUnit.SECONDS);
					return accion.call();
				}));
			}
			List<Integer> estados = new ArrayList<>();
			for (Future<Integer> futuro : futuros) {
				estados.add(resultado(futuro));
			}
			return estados;
		} finally {
			hilos.shutdownNow();
		}
	}
}
