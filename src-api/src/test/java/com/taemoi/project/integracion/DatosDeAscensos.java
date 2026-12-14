package com.taemoi.project.integracion;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import javax.sql.DataSource;

import org.flywaydb.core.Flyway;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/**
 * Datos de los tests de {@code ascenso_grado} que trabajan en un esquema propio, sin la aplicación: la estructura de V32_22
 * y la carga inicial de {@code docs/multi-escuela/carga-ascensos.sql}. Escuelas, fichas y los rastros que deja la
 * aplicación al cambiar un grado. Datos inventados.
 */
abstract class DatosDeAscensos extends MySqlIntegrationTest {

	/** Menor en 2026 y al darse de alta; adulto en 2026 y menor al alta; adulto siempre. */
	static final String MENOR = "2015-05-05";
	static final String YA_ADULTO = "2012-05-05";
	static final String ADULTO = "1990-05-05";

	DataSource dataSource;
	JdbcTemplate jdbc;
	Escuela a;
	private int expediente = 70000;

	record Escuela(long org, long taekwondo, Map<String, Long> grados) {
	}

	record Ficha(long alumno, long inscripcion, Escuela escuela) {
	}

	// ------------------------------------------------------------------ datos

	Escuela escuela(String slug) {
		jdbc.update("INSERT INTO organizacion (slug, nombre) VALUES (?, 'Escuela V32_22')", slug);
		long org = jdbc.queryForObject("SELECT id FROM organizacion WHERE slug = ?", Long.class, slug);
		jdbc.update("INSERT INTO sistema_grados (organizacion_id, nombre) VALUES (?, 'Sistema V32_22')", org);
		long sistema = jdbc.queryForObject("SELECT id FROM sistema_grados WHERE organizacion_id = ?", Long.class, org);
		Map<String, Long> grados = new LinkedHashMap<>();
		int orden = 0;
		for (String grado : List.of("BLANCO TODOS", "BLANCO_AMARILLO MENORES", "AMARILLO TODOS", "AMARILLO_NARANJA MENORES",
				"NARANJA TODOS", "ROJO TODOS", "ROJO_NEGRO_1_PUM MENORES", "NEGRO_1_DAN ADULTOS")) {
			String codigo = grado.split(" ")[0];
			jdbc.update("""
					INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden, color_1, aplica_a,
					  deporte_grado_id) VALUES (?, ?, ?, ?, ?, '#FFFFFF', ?, (SELECT dg.id FROM deporte_grado dg
					  JOIN deporte d ON d.id = dg.deporte_id WHERE d.codigo = 'TAEKWONDO' AND dg.codigo = ?))""", org, sistema,
					codigo, codigo, ++orden, grado.split(" ")[1], codigo);
			grados.put(codigo, jdbc.queryForObject("SELECT id FROM grado WHERE sistema_grados_id = ? AND codigo = ?",
					Long.class, sistema, codigo));
		}
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden, deporte_id)
				VALUES (?, 'TAEKWONDO', 'Taekwondo V32_22', ?, 14, 1, (SELECT id FROM deporte WHERE codigo = 'TAEKWONDO'))""", org, sistema);
		for (String codigo : List.of("AMARILLO", "NARANJA")) {
			jdbc.update("""
					INSERT INTO producto (concepto, precio, codigo, tipo, grado_id, organizacion_id)
					VALUES (?, 20.0, ?, 'EXAMEN', ?, ?)""", "EXAMEN " + codigo, "EXAMEN_" + codigo, grados.get(codigo), org);
		}
		return new Escuela(org, jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ?", Long.class, org),
				grados);
	}

	/** Alumno dado de alta en 2023 con una inscripción activa de taekwondo en ese grado y con esa fecha de grado. */
	Ficha ficha(Escuela e, String nombre, String nacimiento, String grado, String fechaGrado) {
		jdbc.update("""
				INSERT INTO alumno (activo, apellidos, autorizacion_web, direccion, fecha_nacimiento, nombre,
				  numero_expediente, telefono, tiene_derecho_examen, organizacion_id)
				VALUES (TRUE, 'PRUEBA', 1, 'Calle 1', ?, ?, ?, '600000000', 0, ?)""", nacimiento, nombre, ++expediente,
				e.org);
		long alumno = jdbc.queryForObject("SELECT id FROM alumno WHERE numero_expediente = ? AND organizacion_id = ?",
				Long.class, expediente, e.org);
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, alumno_id, competidor, principal, tiene_licencia,
				  organizacion_id, fecha_alta, fecha_alta_inicial, disciplina_id, grado_id, fecha_grado)
				VALUES (TRUE, 0, ?, 0, 1, 0, ?, '2023-09-01', '2023-09-01', ?, ?, ?)""", alumno, e.org, e.taekwondo,
				e.grados.get(grado), fechaGrado);
		return new Ficha(alumno,
				jdbc.queryForObject("SELECT id FROM alumno_deporte WHERE alumno_id = ?", Long.class, alumno), e);
	}

	/** Una ficha de la escuela A de la que solo consta que ese día se guardó ese grado. */
	Ficha aMano(String nombre, String nacimiento, String grado, String dia) {
		Ficha f = ficha(a, nombre, nacimiento, grado, dia);
		gradoEnLaFicha(f, grado, dia + " 09:00:00", 200);
		return f;
	}

	void fechasDeAlta(Ficha f, String alta, String inicial) {
		jdbc.update("UPDATE alumno_deporte SET fecha_alta = ?, fecha_alta_inicial = ? WHERE id = ?", alta, inicial,
				f.inscripcion);
	}

	long convocatoria(Escuela e, String fecha) {
		jdbc.update("INSERT INTO convocatoria (fecha_convocatoria, organizacion_id, disciplina_id) VALUES (?, ?, ?)", fecha,
				e.org, e.taekwondo);
		return jdbc.queryForObject("SELECT MAX(id) FROM convocatoria WHERE organizacion_id = ?", Long.class, e.org);
	}

	void inscrito(long convocatoria, Ficha f, boolean enlazado, String actual, String siguiente) {
		jdbc.update("""
				INSERT INTO alumno_convocatoria (convocatoria_id, alumno_id, alumno_deporte_id, organizacion_id, grado_actual,
				  grado_siguiente, cuantia_examen, pagado) VALUES (?, ?, ?, ?, ?, ?, 20, 1)""", convocatoria, f.alumno,
				enlazado ? f.inscripcion : null, f.escuela.org, actual, siguiente);
	}

	void cierre(Escuela e, long convocatoria, String momento) {
		peticion(e, "/api/convocatorias/" + convocatoria + "/actualizar-grados", "", momento, 200);
	}

	void cargoDePase(Ficha f, String grado, String fechaPago, boolean pagado) {
		jdbc.update("""
				INSERT INTO producto_alumno (alumno_id, alumno_deporte_id, producto_id, concepto, precio, cantidad, pagado,
				  fecha_asignacion, fecha_pago, organizacion_id)
				SELECT ?, ?, p.id, p.concepto, 20, 1, ?, '2026-12-01 10:00:00', ?, ? FROM producto p
				WHERE p.organizacion_id = ? AND p.codigo = ?""", f.alumno, f.inscripcion, pagado, fechaPago, f.escuela.org,
				f.escuela.org, "EXAMEN_" + grado);
	}

	/** Un cargo pagado de un producto que no dice qué grado concede. */
	void cargoConConcepto(Ficha f, String concepto, String fechaPago) {
		jdbc.update("INSERT INTO producto (concepto, precio, organizacion_id) VALUES (?, 20.0, ?)", concepto, f.escuela.org);
		jdbc.update("""
				INSERT INTO producto_alumno (alumno_id, alumno_deporte_id, producto_id, concepto, precio, cantidad, pagado,
				  fecha_asignacion, fecha_pago, organizacion_id)
				SELECT ?, ?, MAX(p.id), ?, 20, 1, TRUE, '2026-12-01 10:00:00', ?, ? FROM producto p""", f.alumno, f.inscripcion,
				concepto, fechaPago, f.escuela.org);
	}

	void cobro(Ficha f, String momento, String estado) {
		jdbc.update("""
				INSERT INTO cobro (organizacion_id, producto_alumno_id, alumno_id, importe, fecha_cobro, origen, estado,
				  creado_en) SELECT organizacion_id, id, alumno_id, 20, ?, 'TESORERIA', ?, ? FROM producto_alumno
				WHERE alumno_deporte_id = ?""", momento, estado, momento, f.inscripcion);
	}

	static String rutaFicha(Ficha f, String que) {
		return "/api/alumnos/" + f.alumno + "/deportes/TAEKWONDO/" + que;
	}

	void gradoEnLaFicha(Ficha f, String grado, String momento, int estado) {
		peticion(f.escuela, rutaFicha(f, "grado"), "{\"nuevoGrado\":\"" + grado + "\"}", momento, estado);
	}

	void fechaEnLaFicha(Ficha f, String momento) {
		peticion(f.escuela, rutaFicha(f, "fecha-grado"), "{\"fechaGrado\":\"2026-12-04\"}", momento, 200);
	}

	void peticion(Escuela e, String ruta, String cuerpo, String momento, int estado) {
		jdbc.update("""
				INSERT INTO auditoria_evento (organizacion_id, fecha_evento, accion, metodo_http, endpoint, modulo, estado_http,
				  payload_json, payload_truncado) VALUES (?, ?, 'UPDATE', 'PUT', ?, 'alumnos', ?, ?, 0)""", e.org, momento,
				ruta, estado, cuerpo);
	}

	void apunte(Escuela e, String accion, Ficha f, String momento, String detalle) {
		jdbc.update("""
				INSERT INTO auditoria_evento (organizacion_id, fecha_evento, accion, metodo_http, endpoint, modulo, estado_http,
				  payload_truncado, resumen) VALUES (?, ?, 'UPDATE', 'PUT', '/api/x', ?, 200, 0, ?)""", e.org, momento,
				accion.startsWith("RALLAS") ? "rallas" : "profesor",
				accion + " alumno=#" + f.alumno + " alumnoDeporte=#" + f.inscripcion + " " + detalle);
	}

	long usuario(String email) {
		jdbc.update("""
				INSERT INTO usuario (nombre, apellidos, email, contrasena, auth_provider)
				VALUES ('Cuenta', 'Prueba', ?, 'x', 'LOCAL')""", email);
		return jdbc.queryForObject("SELECT id FROM usuario WHERE email = ?", Long.class, email);
	}

	void vista(long usuario, long alumno, String tipo, long clave) {
		jdbc.update("INSERT INTO celebracion_vista (organizacion_id, usuario_id, alumno_id, tipo, clave)"
				+ " VALUES (?, ?, ?, ?, ?)", a.org, usuario, alumno, tipo, clave);
	}

	static long numero(Map<String, Object> fila, String columna) {
		return ((Number) fila.get(columna)).longValue();
	}

	int cuenta(String sql) {
		return jdbc.queryForObject(sql, Integer.class);
	}

	static Flyway flyway(DataSource fuente, String objetivo) {
		return Flyway.configure().dataSource(fuente).locations("classpath:db/migration")
				.placeholders(Map.of(ContraccionCatalogoMigracionIntegrationTest.PERMITIR_CON_V27, "true")).target(objetivo)
				.load();
	}

	static DataSource recrear(String esquema) {
		JdbcTemplate root = new JdbcTemplate(fuente(""));
		root.execute("DROP DATABASE IF EXISTS " + esquema);
		root.execute("CREATE DATABASE " + esquema + " CHARACTER SET utf8mb4");
		return fuente(esquema);
	}

	static DataSource fuente(String esquema) {
		return new DriverManagerDataSource("jdbc:mysql://" + MYSQL.getHost() + ":" + MYSQL.getMappedPort(3306) + "/"
				+ esquema + "?useSSL=false&allowPublicKeyRetrieval=true", "root", MYSQL.getPassword());
	}

	/** Los resultados de un script de docs sin sus títulos y recuentos ({@code apartado}): quedan los datos, en su orden. */
	static List<List<Map<String, Object>>> sinApartados(List<List<Map<String, Object>>> salida) {
		return salida.stream().filter(t -> !esApartado(t)).toList();
	}

	static boolean esApartado(List<Map<String, Object>> tabla) {
		return !tabla.isEmpty() && tabla.get(0).containsKey("apartado");
	}
}
