package com.taemoi.project.integracion;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;

import org.junit.jupiter.api.BeforeAll;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.TarifaRepository;

/** {@link CrucesDeDinero} con alumnos que tienen datos personales y las operaciones que se cruzan con «eliminar anonimizando». */
abstract class CrucesDeFicha extends CrucesDeDinero {

	static final String TARIFA = "INFANTIL";
	static final String DATOS_TUTOR = "{\"nombre\":\"Tutora Ficticia\",\"telefono\":\"600111222\"}";

	@Autowired TarifaRepository tarifas;

	private static final int VUELTAS = Integer.getInteger("cruces.vueltas", 2);
	private static final int VUELTAS_A_LA_VEZ = Integer.getInteger("cruces.vueltas.a-la-vez", 3);

	private long plantilla;

	@BeforeAll
	void prepararTarifaYPlantilla() {
		TenantContext.ejecutarCon(e.org, () -> DisciplinasDePrueba.tarifa(tarifas, TARIFA, "30.00", null));
		plantilla = jdbc.queryForObject("""
				SELECT p.id FROM plantilla_preinscripcion p JOIN disciplina d ON d.id = p.disciplina_id
				WHERE p.organizacion_id = 1 AND d.codigo = 'TAEKWONDO' ORDER BY p.id LIMIT 1""", Long.class);
	}

	interface Operacion {
		MockHttpServletRequestBuilder sobre(Alumno alumno) throws Exception;
	}

	/** {@link #repetir} y, además, los interbloqueos que contó InnoDB mientras tanto. */
	void cruce(String nombre, Callable<String> vuelta) throws Exception {
		long antes = interbloqueos();
		repetir(nombre, vuelta);
		System.out.println("INTERBLOQUEOS | " + nombre + " | " + (interbloqueos() - antes));
	}

	/** {@link #repetir}; además, la vuelta está mal si InnoDB contó algún interbloqueo (1213). */
	void sinInterbloqueos(String nombre, Callable<String> vuelta) throws Exception {
		repetir(nombre, nombre.endsWith("a la vez") ? VUELTAS_A_LA_VEZ : VUELTAS, () -> {
			long antes = interbloqueos();
			String resultado = vuelta.call();
			long cuantos = interbloqueos() - antes;
			return cuantos == 0 ? resultado : "MAL interbloqueos=" + cuantos + ", " + resultado;
		});
	}

	static long interbloqueos() throws SQLException {
		try (Connection root = DriverManager.getConnection(MYSQL.getJdbcUrl(), "root", MYSQL.getPassword());
				Statement consulta = root.createStatement();
				ResultSet fila = consulta.executeQuery(
						"SELECT `COUNT` FROM information_schema.innodb_metrics WHERE name = 'lock_deadlocks'")) {
			fila.next();
			return fila.getLong(1);
		}
	}

	// ------------------------------------------------------------------ datos

	/** Un alumno con datos personales. */
	Alumno persona() {
		Alumno a = alumno();
		jdbc.update("""
				UPDATE alumno SET nombre = 'LUCIA', apellidos = 'FICTICIA', nif = ?, email = ?, telefono2 = '611111111',
				  observaciones = 'Nota' WHERE id = ?""", nif(a), correo(a), a.id());
		return a;
	}

	static String nif(Alumno a) {
		return String.format("%08dZ", a.id());
	}

	static String correo(Alumno a) {
		return "lucia-" + a.id() + "@example.test";
	}

	// ------------------------------------------------------------------ peticiones

	static MockHttpServletRequestBuilder anonimizar(Alumno a) {
		return post("/api/alumnos/" + a.id() + "/anonimizar");
	}

	static MockHttpServletRequestBuilder baja(Alumno a) {
		return put("/api/alumnos/" + a.id() + "/baja");
	}

	/** Deja KICKBOXING inactivo y devuelve la petición que lo activa. */
	MockHttpServletRequestBuilder activarKickboxing(Alumno a) {
		jdbc.update("UPDATE alumno_deporte SET activo = 0 WHERE id = ?", a.kickboxing());
		return put("/api/alumnos/" + a.id() + "/deportes/KICKBOXING/activar");
	}

	static MockHttpServletRequestBuilder cuerpoJson(MockHttpServletRequestBuilder peticion, String cuerpo) {
		return peticion.contentType(MediaType.APPLICATION_JSON).content(cuerpo);
	}

	static MockHttpServletRequestBuilder anadirTutor(Alumno a) {
		return cuerpoJson(post("/api/alumnos/" + a.id() + "/tutores"), DATOS_TUTOR);
	}

	/** Una solicitud suya, pendiente, en el turno indicado, que se vincula a su ficha. */
	MockHttpServletRequestBuilder finalizar(Alumno a, long turno) {
		String referencia = "IT-FICHA-" + UUID.randomUUID().toString().substring(0, 12);
		jdbc.update("""
				INSERT INTO preinscripcion (referencia, temporada, estado, nombre, apellidos, dni, identidad_hash,
				  fecha_nacimiento, direccion, telefono, email, tiene_discapacidad, consentimiento_fotografico,
				  aceptacion_normas, firmante_nombre, firma, plantilla_id, plantilla_snapshot, pdf_firmado,
				  token_documento_hash, creada_en, actualizada_en, grupo_id, organizacion_id, disciplina_id)
				VALUES (?, '2025-2026', 'PENDIENTE', 'LUCIA', 'FICTICIA', ?, ?, '2010-01-01', 'Calle 1', '600000000', ?, 0,
				  0, 1, 'Firmante Prueba', x'00', ?, '{}', x'00', ?, '2025-09-10 12:00:00', '2025-09-10 12:00:00', ?, ?,
				  ?)""", referencia, nif(a), UUID.randomUUID().toString().replace("-", ""), correo(a), plantilla,
				"e".repeat(64), e.gA, e.org, e.disciplina);
		long id = jdbc.queryForObject("SELECT id FROM preinscripcion WHERE referencia = ?", Long.class, referencia);
		jdbc.update("INSERT INTO preinscripcion_turno (preinscripcion_id, turno_id) VALUES (?, ?)", id, turno);
		return post("/api/preinscripciones/" + referencia + "/finalizar").contentType(MediaType.APPLICATION_JSON)
				.content("{\"accionAlumno\":\"VINCULAR_EXISTENTE\",\"alumnoId\":" + a.id() + ",\"camposActualizar\":[],"
						+ "\"decisionEmail\":\"CONSERVAR_FICHA\",\"datosDeporte\":{\"tipoTarifa\":\"" + TARIFA
						+ "\",\"cuantiaTarifa\":30.0}}");
	}

	// ------------------------------------------------------------------ lo que hay en la base

	/** {@code anonimizado} si no queda ningún dato suyo ni vínculo con él; si no, lo que volvió. */
	String estadoDe(Alumno a) {
		Map<String, Object> ficha = fila("alumno", a.id());
		StringBuilder mal = new StringBuilder();
		if (ficha.get("anonimizado_en") == null) {
			mal.append(" sin marca;");
		}
		if (!"Alumno".equals(ficha.get("nombre")) || !"eliminado".equals(ficha.get("apellidos"))) {
			mal.append(" nombre;");
		}
		for (String columna : List.of("nif", "email", "telefono", "telefono2", "observaciones", "foto_alumno_id")) {
			if (ficha.get(columna) != null) {
				mal.append(' ').append(columna).append(';');
			}
		}
		if (Boolean.TRUE.equals(ficha.get("activo")) || Boolean.TRUE.equals(ficha.get("autorizacion_web"))) {
			mal.append(" activo o con autorización;");
		}
		for (String tabla : List.of("documento", "consentimiento", "tutor", "alumno_grupo", "alumno_turno",
				"usuario_alumno")) {
			if (cuenta("SELECT COUNT(*) FROM " + tabla + " WHERE alumno_id = ?", a.id()) > 0) {
				mal.append(' ').append(tabla).append(';');
			}
		}
		if (disciplinasActivas(a) > 0) {
			mal.append(" disciplina activa;");
		}
		return mal.isEmpty() ? "anonimizado" : "VUELVE:" + mal;
	}

	int disciplinasActivas(Alumno a) {
		return cuenta("SELECT COUNT(*) FROM alumno_deporte WHERE alumno_id = ? AND activo = 1", a.id());
	}

	/** Todo salió bien o se rechazó con un 400, 404 o 409, sin ningún 500. */
	static boolean sinErrores(List<Integer> estados) {
		return estados.stream().allMatch(estado -> estado < 500);
	}
}
