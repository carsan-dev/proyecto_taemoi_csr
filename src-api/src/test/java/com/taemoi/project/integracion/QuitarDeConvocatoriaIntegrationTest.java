package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Collection;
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
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.orm.jpa.EntityManagerHolder;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.entities.AlumnoConvocatoria;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.CobroService;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.JwtService;

import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import jakarta.servlet.http.Cookie;

/**
 * Quitar a un alumno de una convocatoria, contra MySQL y por HTTP. Las inscripciones se crean como en la aplicación
 * ({@code POST}), así que apuntan a la inscripción del alumno en la disciplina ({@code alumno_deporte_id}).
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class QuitarDeConvocatoriaIntegrationTest extends MySqlIntegrationTest {

	private static final String NO_INSCRITO = "El alumno no está inscrito en esta convocatoria";
	private static final String YA_NO_INSCRITO = "Este alumno ya no está en la convocatoria: otra persona lo ha quitado "
			+ "mientras la tenías abierta.";

	@Autowired MockMvc mvc;
	@Autowired ObjectMapper json;
	@Autowired JdbcTemplate jdbc;
	@Autowired DataSource dataSource;
	@Autowired EntityManagerFactory emf;
	@Autowired JwtService jwtService;
	@Autowired UsuarioRepository usuarios;
	@Autowired GrupoService grupoService;

	@MockitoBean JavaMailSender mailSender;

	EscuelaConSedesDePrueba e;
	String propietaria;
	long amarillo;

	@BeforeAll
	void preparar() {
		e = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-quitar-conv");
		long cuenta = e.cuenta(usuarios, "propietario");
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, 'PROPIETARIO')", cuenta, e.org);
		propietaria = e.token(jwtService, usuarios, cuenta);
		jdbc.update("INSERT INTO sistema_grados (organizacion_id, nombre, plantilla_origen) VALUES (?, 'Sistema IT quitar', NULL)",
				e.org);
		long sistema = jdbc.queryForObject("SELECT MAX(id) FROM sistema_grados WHERE organizacion_id = ?", Long.class, e.org);
		amarillo = grado(sistema, "AMARILLO", 1);
		long rojo = grado(sistema, "ROJO", 2);
		jdbc.update("UPDATE disciplina SET sistema_grados_id = ? WHERE id = ?", sistema, e.disciplina);
		jdbc.update("""
				INSERT INTO producto (concepto, precio, codigo, tipo, grado_id, organizacion_id)
				VALUES ('EXAMEN ROJO QUITAR', 20.0, 'EXAMEN_ROJO', 'EXAMEN', ?, ?)""", rojo, e.org);
	}

	@AfterEach
	void sinFugas() {
		assertNull(TenantContext.get(), "El test dejó una organización fijada en el hilo");
		SecurityContextHolder.clearContext();
	}

	// ================================================================== sin pagar

	@Test
	void sinPagar_204_borraLaInscripcionYElCargo_ySegundaPeticion400() throws Exception {
		Examen examen = examen("SINPAGAR");

		assertEquals(204, estado(quitar(examen)));
		assertQuitado(examen);

		assertNoInscrito(peticion(quitar(examen)));
		int cobros = cuenta("SELECT COUNT(*) FROM cobro WHERE organizacion_id = ?", e.org);
		// Antes la fila seguía, sin cargo, y marcarla pagada respondía 200 sin registrar ningún cobro.
		MvcResult pago = peticion(pago(examen, true));
		assertEquals(400, pago.getResponse().getStatus());
		assertEquals(YA_NO_INSCRITO, mensaje(pago));
		assertEquals(cobros, cuenta("SELECT COUNT(*) FROM cobro WHERE organizacion_id = ?", e.org));
	}

	/** Con todo lo que apunta a la inscripción ya cargado en la sesión de la petición: tampoco vuelve. */
	@Test
	void conTodasLasColeccionesCargadasEnLaSesion_204_yLaFilaDesaparece() throws Exception {
		Examen sinPagar = examen("COLECCIONES");
		Examen devuelto = examenDevuelto("COLECCIONESDEV");
		for (Examen examen : List.of(sinPagar, devuelto)) {
			enSesionDePeticion(sesion -> {
				AlumnoConvocatoria inscripcion = sesion.find(AlumnoConvocatoria.class, examen.inscripcion());
				for (Collection<?> coleccion : List.of(inscripcion.getConvocatoria().getAlumnosConvocatoria(),
						inscripcion.getAlumnoDeporte().getConvocatorias(), inscripcion.getAlumno().getConvocatorias(),
						inscripcion.getAlumno().getDeportes(), inscripcion.getAlumno().getProductosAlumno())) {
					assertFalse(coleccion.isEmpty());
				}
				assertEquals(204, estado(quitar(examen)));
			});
			assertFalse(existe("alumno_convocatoria", examen.inscripcion()));
		}
		assertFalse(existe("producto_alumno", sinPagar.cargo()));
		assertTrue(existe("producto_alumno", devuelto.cargo()));
	}

	@Test
	void losDemasInscritosYLasOtrasConvocatoriasDelAlumno_intactos() throws Exception {
		Examen quitado = examen("VARIAS");
		Examen otraDelMismo = inscribir(convocatoria("2026-09-01"), quitado.alumno());
		Examen companero = inscribir(quitado.convocatoria(), alumnoApto("COMPANERO"));
		assertEquals(200, estado(pago(companero, true)));
		List<Map<String, Object>> antes = filas(otraDelMismo);
		antes.addAll(filas(companero));
		Map<String, Object> ficha = fila("alumno", quitado.alumno());
		Map<String, Object> convocatoria = fila("convocatoria", quitado.convocatoria());
		Map<String, Object> disciplina = jdbc.queryForMap("SELECT * FROM alumno_deporte WHERE alumno_id = ?",
				quitado.alumno());

		assertEquals(204, estado(quitar(quitado)));

		assertQuitado(quitado);
		List<Map<String, Object>> despues = filas(otraDelMismo);
		despues.addAll(filas(companero));
		assertEquals(antes, despues);
		assertEquals(ficha, fila("alumno", quitado.alumno()));
		assertEquals(convocatoria, fila("convocatoria", quitado.convocatoria()));
		assertEquals(disciplina, jdbc.queryForMap("SELECT * FROM alumno_deporte WHERE alumno_id = ?", quitado.alumno()));
	}

	@Test
	void volverAInscribirloTrasQuitarlo_unaSolaInscripcion_conSuCargo_ySePuedeCobrar() throws Exception {
		Examen primero = examen("REPETIR");
		assertEquals(204, estado(quitar(primero)));
		Examen segundo = inscribir(primero.convocatoria(), primero.alumno());
		assertEquals(1, cuenta("SELECT COUNT(*) FROM alumno_convocatoria WHERE convocatoria_id = ? AND alumno_id = ?",
				primero.convocatoria(), primero.alumno()));
		assertEquals(1, cuenta("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ?", primero.alumno()));
		assertEquals(200, estado(pago(segundo, true)));
		assertEquals(List.of("ACTIVO"), cobrosDe(segundo));
	}

	@Test
	void dosPeticionesALaVez_una204_yLaOtra400() throws Exception {
		for (int vuelta = 0; vuelta < 5; vuelta++) {
			Examen examen = examen("DOBLE" + vuelta);
			ExecutorService hilos = Executors.newFixedThreadPool(2);
			try {
				CyclicBarrier salida = new CyclicBarrier(2);
				Callable<Integer> accion = () -> {
					salida.await(10, TimeUnit.SECONDS);
					return estado(quitar(examen));
				};
				List<Integer> estados = new ArrayList<>();
				for (Future<Integer> futuro : List.of(hilos.submit(accion), hilos.submit(accion))) {
					estados.add(futuro.get(60, TimeUnit.SECONDS));
				}
				estados.sort(null);
				assertEquals(List.of(204, 400), estados);
			} finally {
				hilos.shutdownNow();
			}
			assertQuitado(examen);
		}
	}

	// ================================================================== pagado y devuelto

	@Test
	void pagado_409_sinCambios_yTrasQuitarElPago_204() throws Exception {
		Examen examen = examen("PAGADO");
		assertEquals(200, estado(pago(examen, true)));
		List<Map<String, Object>> antes = filas(examen);
		MvcResult r = peticion(quitar(examen));
		assertEquals(409, r.getResponse().getStatus());
		assertEquals(CobroService.EXAMEN_PAGADO_REVIERTE_ANTES, mensaje(r));
		assertEquals(antes, filas(examen));

		assertEquals(200, estado(pago(examen, false)));
		long cobro = jdbc.queryForObject("SELECT id FROM cobro WHERE producto_alumno_id = ?", Long.class, examen.cargo());
		assertEquals(204, estado(quitar(examen)));
		assertQuitado(examen);
		assertEquals("ANULADO", fila("cobro", cobro).get("estado"));
	}

	/** D6c-15: la inscripción se borra y el cargo, su cobro y la devolución se quedan como estaban. */
	@Test
	void devuelto_204_borraLaInscripcion_yConservaElCargoElCobroYLaDevolucion() throws Exception {
		Examen examen = examenDevuelto("DEVUELTO");
		Map<String, Object> cargo = fila("producto_alumno", examen.cargo());
		List<Map<String, Object>> dinero = dineroDe(examen);
		assertEquals(2, dinero.size(), "el cobro y su devolución");

		assertEquals(204, estado(quitar(examen)));

		assertFalse(existe("alumno_convocatoria", examen.inscripcion()), "la inscripción");
		assertEquals(cargo, fila("producto_alumno", examen.cargo()));
		assertEquals(dinero, dineroDe(examen));
		assertNoInscrito(peticion(quitar(examen)));
	}

	// ================================================================== inscripción antigua sin cargo

	@Test
	void sinCargo_sinPagar204_yPagada409() throws Exception {
		Examen sinPagar = examenSinCargo("SINCARGO");
		assertEquals(204, estado(quitar(sinPagar)));
		assertFalse(existe("alumno_convocatoria", sinPagar.inscripcion()));
		assertNoInscrito(peticion(quitar(sinPagar)));

		Examen pagada = examenSinCargo("SINCARGOPAGADA");
		assertEquals(200, estado(pago(pagada, true)));
		Map<String, Object> antes = fila("alumno_convocatoria", pagada.inscripcion());
		assertEquals(409, estado(quitar(pagada)));
		assertEquals(antes, fila("alumno_convocatoria", pagada.inscripcion()));
	}

	/** Sin cargo que bloquear, se decide con el pago de la inscripción ya bloqueada, no con el leído antes de esperar. */
	@Test
	void sinCargo_mientrasOtroLaMarcaPagada_409_yNoSeBorra() throws Exception {
		Examen examen = examenSinCargo("SINCARGOCRUCE");
		ExecutorService hilo = Executors.newSingleThreadExecutor();
		try (Connection otra = dataSource.getConnection(); Statement sql = otra.createStatement()) {
			otra.setAutoCommit(false);
			sql.executeUpdate("UPDATE alumno_convocatoria SET pagado = 1, fecha_pago = '2026-01-02' WHERE id = "
					+ examen.inscripcion());
			Future<Integer> quitar = hilo.submit(() -> estado(quitar(examen)));
			EsperaDeBloqueo.deTransacciones(1, quitar);
			otra.commit();
			assertEquals(409, quitar.get(60, TimeUnit.SECONDS));
		} finally {
			hilo.shutdownNow();
		}
		assertEquals(true, fila("alumno_convocatoria", examen.inscripcion()).get("pagado"));
	}

	// ================================================================== cobrar a quien otro está quitando

	/** El PUT ya había leído la inscripción y espera: al cargo si lo tiene; si no, a la propia inscripción. */
	@Test
	void cobrar_mientrasOtroLoQuita_400_yDiceQueYaNoEsta() throws Exception {
		for (Examen examen : List.of(examen("PAGOCRUCE"), examenSinCargo("PAGOCRUCESINCARGO"))) {
			ExecutorService hilo = Executors.newSingleThreadExecutor();
			try (Connection otra = dataSource.getConnection(); Statement sql = otra.createStatement()) {
				otra.setAutoCommit(false);
				sql.executeUpdate("DELETE FROM alumno_convocatoria WHERE id = " + examen.inscripcion());
				sql.executeUpdate("DELETE FROM producto_alumno WHERE id = " + examen.cargo());
				Future<MvcResult> pago = hilo.submit(() -> peticion(pago(examen, true)));
				EsperaDeBloqueo.deTransacciones(1, pago);
				otra.commit();
				MvcResult r = pago.get(60, TimeUnit.SECONDS);
				assertEquals(400, r.getResponse().getStatus());
				assertEquals(YA_NO_INSCRITO, mensaje(r));
			} finally {
				hilo.shutdownNow();
			}
		}
	}

	// ================================================================== los demás borrados

	/** Ningún otro borrado deja una inscripción sin cargo: o desaparecen los dos, o la inscripción conserva el suyo. */
	@Test
	void losDemasBorrados_noDejanUnaInscripcionSinCargo() throws Exception {
		Examen deLaConvocatoria = examen("OTROCONV");
		assertEquals(204, estado(delete("/api/convocatorias/" + deLaConvocatoria.convocatoria())));
		assertQuitado(deLaConvocatoria);

		Examen delAlumno = examen("OTROALUMNO");
		assertEquals(200, estado(delete("/api/alumnos/" + delAlumno.alumno())));
		assertQuitado(delAlumno);

		Examen delCargo = examen("OTROCARGO");
		List<Map<String, Object>> antes = filas(delCargo);
		MvcResult rechazo = peticion(delete("/api/productos-alumno/" + delCargo.cargo()));
		assertEquals(409, rechazo.getResponse().getStatus());
		assertEquals("Este cargo es la inscripción del alumno a una convocatoria: para borrarlo, quítelo de la convocatoria.",
				mensaje(rechazo));
		assertEquals(antes, filas(delCargo));

		Examen delProducto = examen("OTROPRODUCTO");
		jdbc.update("INSERT INTO producto (concepto, precio, organizacion_id) VALUES ('EXAMEN QUE SE BORRA', 20.0, ?)", e.org);
		long producto = jdbc.queryForObject("SELECT MAX(id) FROM producto WHERE organizacion_id = ?", Long.class, e.org);
		jdbc.update("UPDATE producto_alumno SET producto_id = ? WHERE id = ?", producto, delProducto.cargo());
		Map<String, Object> inscripcion = fila("alumno_convocatoria", delProducto.inscripcion());
		assertEquals(204, estado(delete("/api/productos/" + producto)));
		assertEquals(inscripcion, fila("alumno_convocatoria", delProducto.inscripcion()));
		assertTrue(existe("producto_alumno", delProducto.cargo()));

		Examen deLaDisciplina = examen("OTRODISCIPLINA");
		otraDisciplina(deLaDisciplina.alumno());
		assertEquals(204, estado(delete("/api/alumnos/" + deLaDisciplina.alumno() + "/deportes/TAEKWONDO")));
		assertFalse(existe("alumno_convocatoria", deLaDisciplina.inscripcion()));
	}

	// ------------------------------------------------------------------ utilidades

	private record Examen(long convocatoria, long alumno, long inscripcion, long cargo) {
	}

	private static MockHttpServletRequestBuilder quitar(Examen examen) {
		return delete("/api/alumnos/" + examen.convocatoria() + "/alumno/" + examen.alumno());
	}

	private Examen examen(String nombre) throws Exception {
		return inscribir(convocatoria("2026-06-01"), alumnoApto(nombre));
	}

	/** Pagado en efectivo y devuelto por la sede: el cargo sigue pagado, con su cobro activo y una devolución activa. */
	private Examen examenDevuelto(String nombre) throws Exception {
		Examen examen = examen(nombre);
		assertEquals(200, estado(pago(examen, true)));
		long cobro = jdbc.queryForObject("SELECT id FROM cobro WHERE producto_alumno_id = ? AND estado = 'ACTIVO'",
				Long.class, examen.cargo());
		assertEquals(201, estado(post("/api/caja/sedes/" + e.sA + "/movimientos").contentType(MediaType.APPLICATION_JSON)
				.content("{\"tipo\":\"DEVOLUCION\",\"cobroId\":" + cobro + ",\"nota\":\"Devolución\"}")));
		return examen;
	}

	/** Como las inscripciones anteriores a los cargos de examen (decisiones 186 y 194). */
	private Examen examenSinCargo(String nombre) throws Exception {
		Examen examen = examen(nombre);
		jdbc.update("UPDATE alumno_convocatoria SET producto_alumno_id = NULL WHERE id = ?", examen.inscripcion());
		jdbc.update("DELETE FROM producto_alumno WHERE id = ?", examen.cargo());
		return examen;
	}

	private static MockHttpServletRequestBuilder pago(Examen examen, boolean pagado) {
		return put("/api/convocatorias/alumno/" + examen.inscripcion()).contentType(MediaType.APPLICATION_JSON)
				.content("{\"cuantiaExamen\":20.0,\"pagado\":" + pagado + ",\"metodoPago\":\"EFECTIVO\",\"antes\":"
						+ "{\"cuantiaExamen\":20.0,\"pagado\":" + !pagado + "}}");
	}

	private void assertQuitado(Examen examen) {
		assertFalse(existe("alumno_convocatoria", examen.inscripcion()), "la inscripción");
		assertFalse(existe("producto_alumno", examen.cargo()), "el cargo");
	}

	private void assertNoInscrito(MvcResult r) throws Exception {
		assertEquals(400, r.getResponse().getStatus());
		assertEquals(NO_INSCRITO, mensaje(r));
	}

	/** La inscripción, su cargo y sus cobros. */
	private List<Map<String, Object>> filas(Examen examen) {
		List<Map<String, Object>> filas = new ArrayList<>(
				List.of(fila("alumno_convocatoria", examen.inscripcion()), fila("producto_alumno", examen.cargo())));
		filas.addAll(dineroDe(examen));
		return filas;
	}

	private List<Map<String, Object>> dineroDe(Examen examen) {
		List<Map<String, Object>> filas = new ArrayList<>(
				jdbc.queryForList("SELECT * FROM cobro WHERE producto_alumno_id = ? ORDER BY id", examen.cargo()));
		filas.addAll(jdbc.queryForList("SELECT m.* FROM movimiento_caja m JOIN cobro c ON c.id = m.cobro_id "
				+ "WHERE c.producto_alumno_id = ? ORDER BY m.id", examen.cargo()));
		return filas;
	}

	private List<String> cobrosDe(Examen examen) {
		return jdbc.queryForList("SELECT estado FROM cobro WHERE producto_alumno_id = ? ORDER BY id", String.class,
				examen.cargo());
	}

	private Map<String, Object> fila(String tabla, long id) {
		return jdbc.queryForMap("SELECT * FROM " + tabla + " WHERE id = ?", id);
	}

	private int cuenta(String sql, Object... parametros) {
		return jdbc.queryForObject(sql, Integer.class, parametros);
	}

	private String mensaje(MvcResult r) throws Exception {
		return json.readTree(r.getResponse().getContentAsString(StandardCharsets.UTF_8)).path("mensaje").asText();
	}

	/** Una sesión de Hibernate ligada al hilo antes de la petición, como la de open-in-view: la petición usa esa misma. */
	private void enSesionDePeticion(AccionConSesion accion) throws Exception {
		TenantContext.set(e.org);
		EntityManager sesion = emf.createEntityManager();
		TransactionSynchronizationManager.bindResource(emf, new EntityManagerHolder(sesion));
		try {
			accion.ejecutar(sesion);
		} finally {
			TransactionSynchronizationManager.unbindResource(emf);
			sesion.close();
			TenantContext.clear();
		}
	}

	private interface AccionConSesion {
		void ejecutar(EntityManager sesion) throws Exception;
	}

	private void otraDisciplina(long alumno) {
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden, deporte_id)
				VALUES (?, 'KICKBOXING', 'Kickboxing IT', NULL, 14, 2, (SELECT id FROM deporte WHERE codigo = 'KICKBOXING'))""",
				e.org);
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, alumno_id, competidor, principal, tiene_licencia,
				  organizacion_id, fecha_alta, fecha_alta_inicial, disciplina_id)
				VALUES (TRUE, 0, ?, 0, 0, 0, ?, '2023-09-01', '2023-09-01',
				  (SELECT id FROM disciplina WHERE organizacion_id = ? AND codigo = 'KICKBOXING'))""", alumno, e.org, e.org);
	}

	private Examen inscribir(long convocatoria, long alumno) throws Exception {
		MvcResult r = peticion(post("/api/alumnos/" + convocatoria + "/alumno/" + alumno)
				.contentType(MediaType.APPLICATION_JSON).content("{\"porRecompensa\":false}"));
		assertEquals(200, r.getResponse().getStatus(), r.getResponse().getContentAsString());
		Map<String, Object> fila = jdbc.queryForMap(
				"SELECT * FROM alumno_convocatoria WHERE convocatoria_id = ? AND alumno_id = ?", convocatoria, alumno);
		assertNotNull(fila.get("alumno_deporte_id"), "como en la aplicación");
		return new Examen(convocatoria, alumno, ((Number) fila.get("id")).longValue(),
				((Number) fila.get("producto_alumno_id")).longValue());
	}

	private long alumnoApto(String nombre) {
		long alumno = e.alumno(nombre + e.marca, e.sA, true);
		e.taekwondo(alumno, true);
		jdbc.update("UPDATE alumno_deporte SET grado_id = ?, fecha_grado = '2024-01-01' WHERE alumno_id = ?", amarillo,
				alumno);
		return alumno;
	}

	private long grado(long sistema, String codigo, int orden) {
		jdbc.update("""
				INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden, color_1, color_2, aplica_a,
				  deporte_grado_id)
				VALUES (?, ?, ?, ?, ?, '#FFFFFF', NULL, 'TODOS', (SELECT dg.id FROM deporte_grado dg
				  JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = ?))""", e.org, sistema,
				codigo, codigo + " IT", orden, codigo);
		return jdbc.queryForObject("SELECT id FROM grado WHERE sistema_grados_id = ? AND codigo = ?", Long.class, sistema,
				codigo);
	}

	private long convocatoria(String fecha) {
		jdbc.update("INSERT INTO convocatoria (fecha_convocatoria, organizacion_id, disciplina_id) VALUES (?, ?, ?)", fecha,
				e.org, e.disciplina);
		return jdbc.queryForObject("SELECT MAX(id) FROM convocatoria WHERE organizacion_id = ?", Long.class, e.org);
	}

	private boolean existe(String tabla, long id) {
		return jdbc.queryForObject("SELECT COUNT(*) FROM " + tabla + " WHERE id = ?", Integer.class, id) == 1;
	}

	private int estado(MockHttpServletRequestBuilder peticion) throws Exception {
		return peticion(peticion).getResponse().getStatus();
	}

	private MvcResult peticion(MockHttpServletRequestBuilder peticion) throws Exception {
		return mvc.perform(peticion.cookie(new Cookie("jwt", propietaria))).andReturn();
	}
}
