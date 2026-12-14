package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import javax.sql.DataSource;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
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

import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.JwtService;

import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;

/**
 * Apoyo de los tests de la pieza 2 de ediciones simultáneas: una escuela con exámenes que se pueden cobrar, peticiones
 * HTTP reales contra MySQL y cruces entre dos de ellas. Cada alumno de {@link #alumno} practica TAEKWONDO (apto y con
 * grado) y KICKBOXING. Las inscripciones se crean con {@code POST}, como en la aplicación, así que llevan
 * {@code alumno_deporte_id}.
 *
 * <p>Los cruces se fuerzan reteniendo una fila desde otra conexión y comprobando quién espera ({@link EsperaDeBloqueo}).
 * Cada uno se repite {@code -Dcruces.vueltas} veces (para medir; por defecto, pocas) y escribe en la salida una línea
 * {@code CRUCE | nombre | resultado=veces}.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
abstract class CrucesDeDinero extends MySqlIntegrationTest {

	private static final int VUELTAS = Integer.getInteger("cruces.vueltas", 5);

	@Autowired MockMvc mvc;
	@Autowired JdbcTemplate jdbc;
	@Autowired DataSource dataSource;
	@Autowired EntityManagerFactory emf;
	@Autowired JwtService jwtService;
	@Autowired UsuarioRepository usuarios;
	@Autowired GrupoService grupoService;

	@MockitoBean JavaMailSender mailSender;

	EscuelaConSedesDePrueba e;
	String propietaria;
	long kickboxing;
	private long amarillo;
	private int numero;
	private final List<String> crucesFallidos = new ArrayList<>();

	@BeforeAll
	void crearEscuela() {
		e = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-dinero");
		long cuenta = e.cuenta(usuarios, "propietario");
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, 'PROPIETARIO')", cuenta, e.org);
		propietaria = e.token(jwtService, usuarios, cuenta);
		jdbc.update("INSERT INTO sistema_grados (organizacion_id, nombre, plantilla_origen) VALUES (?, 'Sistema IT', NULL)",
				e.org);
		long sistema = jdbc.queryForObject("SELECT MAX(id) FROM sistema_grados WHERE organizacion_id = ?", Long.class, e.org);
		amarillo = grado(sistema, "AMARILLO", 1);
		long rojo = grado(sistema, "ROJO", 2);
		jdbc.update("UPDATE disciplina SET sistema_grados_id = ? WHERE id = ?", sistema, e.disciplina);
		jdbc.update("""
				INSERT INTO producto (concepto, precio, codigo, tipo, grado_id, organizacion_id)
				VALUES ('EXAMEN ROJO IT', 20.0, 'EXAMEN_ROJO', 'EXAMEN', ?, ?)""", rojo, e.org);
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden, deporte_id)
				VALUES (?, 'KICKBOXING', 'Kickboxing IT', NULL, 14, 2, (SELECT id FROM deporte WHERE codigo = 'KICKBOXING'))""",
				e.org);
		kickboxing = jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ? AND codigo = 'KICKBOXING'",
				Long.class, e.org);
	}

	@AfterEach
	void todosLosCrucesBien_ySinFugas() {
		List<String> fallidos = List.copyOf(crucesFallidos);
		crucesFallidos.clear();
		assertEquals(List.of(), fallidos);
		assertNull(TenantContext.get(), "El test dejó una organización fijada en el hilo");
		SecurityContextHolder.clearContext();
	}

	// ------------------------------------------------------------------ datos

	record Alumno(long id, long taekwondo, long kickboxing) {
	}

	record Examen(long convocatoria, long alumno, long inscripcion, long cargo) {
	}

	Alumno alumno() {
		long id = e.alumno("DINERO" + (++numero) + e.marca, e.sA, true);
		e.taekwondo(id, true);
		jdbc.update("UPDATE alumno_deporte SET grado_id = ?, fecha_grado = '2024-01-01' WHERE alumno_id = ?", amarillo, id);
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, alumno_id, competidor, principal, tiene_licencia,
				  organizacion_id, fecha_alta, fecha_alta_inicial, disciplina_id)
				VALUES (TRUE, 0, ?, 0, 0, 0, ?, '2023-09-01', '2023-09-01', ?)""", id, e.org, kickboxing);
		return new Alumno(id, enDisciplina(id, e.disciplina), enDisciplina(id, kickboxing));
	}

	private long enDisciplina(long alumno, long disciplina) {
		return jdbc.queryForObject("SELECT id FROM alumno_deporte WHERE alumno_id = ? AND disciplina_id = ?", Long.class,
				alumno, disciplina);
	}

	long convocatoria(String fecha, long disciplina) {
		jdbc.update("INSERT INTO convocatoria (fecha_convocatoria, organizacion_id, disciplina_id) VALUES (?, ?, ?)", fecha,
				e.org, disciplina);
		return jdbc.queryForObject("SELECT MAX(id) FROM convocatoria WHERE organizacion_id = ?", Long.class, e.org);
	}

	long convocatoria() {
		return convocatoria("2027-06-01", e.disciplina);
	}

	/** Inscrito en una convocatoria nueva de taekwondo, por la API: 20 €, sin pagar. */
	Examen examen(Alumno alumno) throws Exception {
		return examen(alumno, "2027-06-01");
	}

	Examen examen(Alumno alumno, String fecha) throws Exception {
		return inscribirEn(convocatoria(fecha, e.disciplina), alumno);
	}

	Examen inscribirEn(long convocatoria, Alumno alumno) throws Exception {
		MvcResult r = peticion(inscribir(convocatoria, alumno));
		assertEquals(200, r.getResponse().getStatus(), r.getResponse().getContentAsString());
		return examenDe(convocatoria, alumno);
	}

	Examen examenDe(long convocatoria, Alumno alumno) {
		Map<String, Object> fila = jdbc.queryForMap(
				"SELECT * FROM alumno_convocatoria WHERE convocatoria_id = ? AND alumno_id = ?", convocatoria, alumno.id());
		assertNotNull(fila.get("alumno_deporte_id"), "como en la aplicación");
		return new Examen(convocatoria, alumno.id(), ((Number) fila.get("id")).longValue(),
				((Number) fila.get("producto_alumno_id")).longValue());
	}

	/** Pagado en efectivo y devuelto por la sede: el cargo sigue pagado, con su cobro activo y una devolución activa. */
	Examen examenDevuelto(Alumno alumno) throws Exception {
		Examen examen = examen(alumno);
		assertEquals(200, estado(pagar(examen)));
		long cobro = jdbc.queryForObject("SELECT id FROM cobro WHERE producto_alumno_id = ? AND estado = 'ACTIVO'",
				Long.class, examen.cargo());
		assertEquals(201, estado(post("/api/caja/sedes/" + e.sA + "/movimientos").contentType(MediaType.APPLICATION_JSON)
				.content("{\"tipo\":\"DEVOLUCION\",\"cobroId\":" + cobro + ",\"nota\":\"Devolución\"}")));
		return examen;
	}

	/** Un cargo cualquiera de la disciplina (una mensualidad, por ejemplo), sin pagar. */
	long cargo(Alumno alumno, long alumnoDeporte) {
		return cargo(alumno, alumnoDeporte, null);
	}

	long cargo(Alumno alumno, Long alumnoDeporte, Long producto) {
		jdbc.update("""
				INSERT INTO producto_alumno (alumno_id, alumno_deporte_id, producto_id, concepto, precio, cantidad, pagado,
				  fecha_asignacion, notas, organizacion_id, sede_id)
				VALUES (?, ?, ?, 'MATERIAL IT', 30.0, 1, 0, NOW(), 'Nota', ?, ?)""", alumno.id(), alumnoDeporte, producto, e.org,
				e.sA);
		return jdbc.queryForObject("SELECT MAX(id) FROM producto_alumno WHERE organizacion_id = ?", Long.class, e.org);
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

	// ------------------------------------------------------------------ peticiones

	static MockHttpServletRequestBuilder inscribir(long convocatoria, Alumno alumno) {
		return post("/api/alumnos/" + convocatoria + "/alumno/" + alumno.id()).contentType(MediaType.APPLICATION_JSON)
				.content("{\"porRecompensa\":false}");
	}

	static MockHttpServletRequestBuilder quitar(Examen examen) {
		return delete("/api/alumnos/" + examen.convocatoria() + "/alumno/" + examen.alumno());
	}

	static MockHttpServletRequestBuilder eliminarDisciplina(Alumno alumno, String disciplina) {
		return delete("/api/alumnos/" + alumno.id() + "/deportes/" + disciplina);
	}

	static MockHttpServletRequestBuilder eliminar(Alumno alumno) {
		return delete("/api/alumnos/" + alumno.id());
	}

	/** Marca el examen como pagado desde la convocatoria. */
	static MockHttpServletRequestBuilder pagar(Examen examen) {
		return put("/api/convocatorias/alumno/" + examen.inscripcion()).contentType(MediaType.APPLICATION_JSON)
				.content("{\"cuantiaExamen\":20.0,\"pagado\":true,\"metodoPago\":\"EFECTIVO\",\"antes\":"
						+ "{\"cuantiaExamen\":20.0,\"pagado\":false}}");
	}

	/** Marca el cargo como pagado desde la tesorería. */
	static MockHttpServletRequestBuilder pagar(long cargo) {
		return put("/api/productos-alumno/" + cargo).contentType(MediaType.APPLICATION_JSON)
				.content("{\"pagado\":true,\"metodoPago\":\"EFECTIVO\"}");
	}

	/** El estado de la respuesta; 500 si el error salió sin tratar, como lo vería el navegador. */
	int estado(MockHttpServletRequestBuilder peticion) throws Exception {
		try {
			return peticion(peticion).getResponse().getStatus();
		} catch (ServletException sinTratar) {
			return 500;
		}
	}

	MvcResult peticion(MockHttpServletRequestBuilder peticion) throws Exception {
		return peticion(peticion, propietaria);
	}

	MvcResult peticion(MockHttpServletRequestBuilder peticion, String token) throws Exception {
		return mvc.perform(peticion.cookie(new Cookie("jwt", token))).andReturn();
	}

	static String cuerpo(MvcResult r) throws Exception {
		return r.getResponse().getContentAsString(StandardCharsets.UTF_8);
	}

	/** Una sesión de Hibernate ligada al hilo antes de la petición, como la de open-in-view: la petición usa esa misma. */
	void enSesionDePeticion(AccionConSesion accion) throws Exception {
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

	interface AccionConSesion {
		void ejecutar(EntityManager sesion) throws Exception;
	}

	// ------------------------------------------------------------------ lo que hay en la base

	Map<String, Object> fila(String tabla, long id) {
		return jdbc.queryForMap("SELECT * FROM " + tabla + " WHERE id = ?", id);
	}

	boolean existe(String tabla, long id) {
		return cuenta("SELECT COUNT(*) FROM " + tabla + " WHERE id = ?", id) == 1;
	}

	int cuenta(String sql, Object... parametros) {
		return jdbc.queryForObject(sql, Integer.class, parametros);
	}

	/** Todo lo del alumno que una operación rechazada no puede haber cambiado, fila a fila. */
	Map<String, Object> todoLoDe(Alumno alumno) {
		Map<String, Object> todo = new LinkedHashMap<>();
		todo.put("alumno", jdbc.queryForList("SELECT * FROM alumno WHERE id = ?", alumno.id()));
		for (String tabla : List.of("alumno_deporte", "alumno_convocatoria", "producto_alumno", "cobro", "movimiento_caja")) {
			todo.put(tabla, jdbc.queryForList("SELECT * FROM " + tabla + " WHERE alumno_id = ? ORDER BY id", alumno.id()));
		}
		return todo;
	}

	/** El cargo y su dinero: {@code pagado} con un solo cobro activo, o {@code sin pagar} sin ninguno; si no, qué falla. */
	String dinero(long cargo) {
		if (!existe("producto_alumno", cargo)) {
			return "sin cargo";
		}
		boolean pagado = Boolean.TRUE.equals(fila("producto_alumno", cargo).get("pagado"));
		int activos = cuenta("SELECT COUNT(*) FROM cobro WHERE producto_alumno_id = ? AND estado = 'ACTIVO'", cargo);
		if (activos == (pagado ? 1 : 0)) {
			return pagado ? "pagado" : "sin pagar";
		}
		return "DESCUADRADO (pagado=" + pagado + ", cobros activos=" + activos + ")";
	}

	/** Cobros guardados del alumno, en el estado que sea. */
	List<String> cobrosDe(long alumno) {
		return jdbc.queryForList("SELECT estado FROM cobro WHERE alumno_id = ? ORDER BY id", String.class, alumno);
	}

	/** Inscripciones en la convocatoria (de un solo alumno) y cargos de ese alumno. */
	String inscripciones(Alumno alumno, long convocatoria) {
		return cuenta("SELECT COUNT(*) FROM alumno_convocatoria WHERE convocatoria_id = ?", convocatoria)
				+ " inscripciones y " + cuenta("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ?", alumno.id())
				+ " cargos";
	}

	// ------------------------------------------------------------------ cruces

	/** Otra conexión que retiene filas hasta {@link #soltar} y los hilos de las peticiones que se cruzan. */
	final class Cruce implements AutoCloseable {
		private final ExecutorService hilos = Executors.newCachedThreadPool();
		private final List<Future<Integer>> lanzadas = new ArrayList<>();
		private final Connection otra;
		private boolean seCruzaron = true;

		Cruce(String tabla, long id) throws SQLException {
			otra = dataSource.getConnection();
			otra.setAutoCommit(false);
			try (Statement s = otra.createStatement()) {
				s.executeQuery("SELECT id FROM " + tabla + " WHERE id = " + id + " FOR UPDATE").close();
			}
		}

		/** Lanza la petición y vuelve cuando ella y las anteriores están esperando un bloqueo (o alguna ya terminó). */
		Future<Integer> lanzar(MockHttpServletRequestBuilder peticion) throws Exception {
			return lanzar(() -> estado(peticion));
		}

		/** Como {@link #lanzar(MockHttpServletRequestBuilder)}, con una operación que no es una petición. */
		Future<Integer> lanzar(Callable<Integer> operacion) throws Exception {
			Future<Integer> lanzada = hilos.submit(operacion);
			lanzadas.add(lanzada);
			if (seCruzaron) {
				try {
					EsperaDeBloqueo.deTransacciones(lanzadas.size(), lanzadas.toArray(Future[]::new));
				} catch (AssertionError terminoAntes) {
					seCruzaron = false;
				}
			}
			return lanzada;
		}

		/** La lanza sin comprobar que se quede esperando. */
		Future<Integer> lanzarSinEsperar(MockHttpServletRequestBuilder peticion) {
			return hilos.submit(() -> estado(peticion));
		}

		/** Escribe en la misma transacción que retiene la fila: se ve al {@link #soltar}. */
		void escribir(String sql) throws SQLException {
			try (Statement s = otra.createStatement()) {
				assertEquals(1, s.executeUpdate(sql));
			}
		}

		void soltar() throws SQLException {
			otra.commit();
		}

		/** {@code BIEN} si las peticiones llegaron a esperar y lo que quedó es lo correcto; detrás, lo que pasó. */
		String resultado(boolean correcto, Object... detalle) {
			return veredicto(correcto && seCruzaron, detalle) + (seCruzaron ? "" : " (no llegaron a esperar)");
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

	static int resultado(Future<Integer> peticion) throws Exception {
		return peticion.get(60, TimeUnit.SECONDS);
	}

	static String veredicto(boolean correcto, Object... detalle) {
		return (correcto ? "BIEN " : "MAL ") + List.of(detalle);
	}

	/** Repite el cruce. Si alguna vuelta no acaba {@code BIEN}, el test falla al terminar, con los demás cruces ya hechos. */
	void repetir(String cruce, Callable<String> vuelta) throws Exception {
		repetir(cruce, VUELTAS, vuelta);
	}

	void repetir(String cruce, int vueltas, Callable<String> vuelta) throws Exception {
		Map<String, Integer> resultados = new TreeMap<>();
		for (int i = 0; i < vueltas; i++) {
			resultados.merge(vuelta.call(), 1, Integer::sum);
		}
		System.out.println("CRUCE | " + cruce + " | " + resultados);
		if (!resultados.keySet().stream().allMatch(r -> r.startsWith("BIEN"))) {
			crucesFallidos.add(cruce + ": " + resultados);
		}
	}

	/** Todas a la vez, sin forzar ningún orden; los estados, en el orden de las peticiones. */
	List<Integer> aLaVez(MockHttpServletRequestBuilder... peticiones) throws Exception {
		List<Callable<Integer>> operaciones = new ArrayList<>();
		for (MockHttpServletRequestBuilder peticion : peticiones) {
			operaciones.add(() -> estado(peticion));
		}
		return aLaVez(operaciones);
	}

	List<Integer> aLaVez(List<Callable<Integer>> operaciones) throws Exception {
		ExecutorService hilos = Executors.newFixedThreadPool(operaciones.size());
		CyclicBarrier salida = new CyclicBarrier(operaciones.size());
		try {
			List<Future<Integer>> futuros = new ArrayList<>();
			for (Callable<Integer> operacion : operaciones) {
				futuros.add(hilos.submit(() -> {
					salida.await(10, TimeUnit.SECONDS);
					return operacion.call();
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
