package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Future;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.services.TemporadaService;

import jakarta.servlet.ServletException;

/**
 * Borrar un turno o un grupo que tiene alumnos o que aparece en alguna preinscripción, en el estado que sea: 409 con el
 * motivo y no cambia nada. Sin alumnos ni preinscripciones, se borra. Datos inventados.
 */
class BorrarTurnoGrupoEnUsoIntegrationTest extends CrucesDeFicha {

	private static final String ACTIVAS = "No se puede modificar el turno porque existen preinscripciones activas asociadas.";
	private static final String ACTIVAS_DEL_GRUPO = "No se puede eliminar el grupo porque existen preinscripciones activas asociadas.";

	@Autowired ObjectMapper json;
	@Autowired TemporadaService temporadas;

	private int numero;

	// ------------------------------------------------------------------ alumnos

	@Test
	void turnoConAlumnos() throws Exception {
		long grupo = grupo();
		long turno = turno(grupo);
		long alumno = alumnoEn(grupo, turno);
		rechazado(borrarTurno(turno), "No se puede eliminar el turno porque tiene 1 alumno. Quítalo antes de eliminarlo.");
		alumnoEn(grupo, turno);
		rechazado(borrarTurno(turno), "No se puede eliminar el turno porque tiene 2 alumnos. Quítalos antes de eliminarlo.");
		assertEquals(1, cuenta("SELECT COUNT(*) FROM alumno_turno WHERE alumno_id = ?", alumno));
	}

	@Test
	void grupoConUnAlumnoEnElGrupoYEnSuTurno_cuentaUno() throws Exception {
		long grupo = grupo();
		alumnoEn(grupo, turno(grupo));
		rechazado(borrarGrupo(grupo), "No se puede eliminar el grupo porque tiene 1 alumno, en el grupo o en sus turnos. "
				+ "Quítalo antes de eliminarlo.");
	}

	@Test
	void grupoConAlumnosSinTurno_noLosDejaSinGrupo() throws Exception {
		long grupo = grupo();
		alumnoEn(grupo, null);
		alumnoEn(grupo, null);
		rechazado(borrarGrupo(grupo), "No se puede eliminar el grupo porque tiene 2 alumnos, en el grupo o en sus turnos. "
				+ "Quítalos antes de eliminarlo.");
	}

	@Test
	void grupoConUnAlumnoSoloEnSuTurno() throws Exception {
		long grupo = grupo();
		alumnoEn(null, turno(grupo));
		rechazado(borrarGrupo(grupo), "No se puede eliminar el grupo porque tiene 1 alumno, en el grupo o en sus turnos. "
				+ "Quítalo antes de eliminarlo.");
	}

	/** El panel no enseña en el grupo a los alumnos de baja: el mensaje dice cuántos son. */
	@Test
	void losAlumnosDeBajaTambienCuentan_yElMensajeLoDice() throws Exception {
		long grupo = grupo();
		long turno = turno(grupo);
		deBaja(alumnoEn(grupo, turno));
		rechazado(borrarTurno(turno),
				"No se puede eliminar el turno porque tiene 1 alumno (de baja). Quítalo antes de eliminarlo.");
		rechazado(borrarGrupo(grupo), "No se puede eliminar el grupo porque tiene 1 alumno (de baja), en el grupo o en sus "
				+ "turnos. Quítalo antes de eliminarlo.");
		deBaja(alumnoEn(grupo, null));
		rechazado(borrarGrupo(grupo), "No se puede eliminar el grupo porque tiene 2 alumnos (todos de baja), en el grupo o en "
				+ "sus turnos. Quítalos antes de eliminarlo.");
		alumnoEn(null, turno);
		rechazado(borrarGrupo(grupo), "No se puede eliminar el grupo porque tiene 3 alumnos (2 de baja), en el grupo o en sus "
				+ "turnos. Quítalos antes de eliminarlo.");
		rechazado(borrarTurno(turno),
				"No se puede eliminar el turno porque tiene 2 alumnos (1 de baja). Quítalos antes de eliminarlo.");
	}

	/** Lo que pide el mensaje se puede hacer con una baja de verdad: quitarla desde su ficha y borrar después. */
	@Test
	void unAlumnoDadoDeBajaSePuedeQuitarDesdeSuFicha_yDespuesSeBorra() throws Exception {
		for (boolean porElTurno : new boolean[] { false, true }) {
			long grupo = grupo();
			long turno = turno(grupo);
			Alumno alumno = alumno();
			jdbc.update("INSERT INTO alumno_grupo (grupo_id, alumno_id) VALUES (?, ?)", grupo, alumno.id());
			e.enTurno(turno, alumno.id());
			assertEquals(200, estado(baja(alumno)));
			assertEquals(409, estado(borrarGrupo(grupo)));

			String ficha = "/api/alumnos/" + alumno.id();
			assertEquals(200, estado(delete(ficha + (porElTurno ? "/turnos/" + turno : "/grupos/" + grupo))));
			assertEquals(204, estado(borrarGrupo(grupo)));
		}
	}

	// ------------------------------------------------------------------ preinscripciones antiguas

	@Test
	void turnoConPreinscripcionAntigua_porElTurnoUnico() throws Exception {
		long turno = turno(grupo());
		preinscripcion("FINALIZADA", null, turno, null);
		rechazado(borrarTurno(turno), antiguas("el turno", "1 preinscripción antigua"));
	}

	@Test
	void turnoConPreinscripcionAntigua_porSuLista() throws Exception {
		long turno = turno(grupo());
		preinscripcion("CANCELADA", null, null, turno);
		rechazado(borrarTurno(turno), antiguas("el turno", "1 preinscripción antigua"));
	}

	@Test
	void turnoConPreinscripcionesAntiguas_porLasDosVias_cuentaCadaUnaUnaVez() throws Exception {
		long turno = turno(grupo());
		preinscripcion("FINALIZADA", null, turno, turno);
		preinscripcion("CANCELADA", null, null, turno);
		rechazado(borrarTurno(turno), antiguas("el turno", "2 preinscripciones antiguas"));
	}

	@Test
	void grupoConPreinscripcionAntigua_porElGrupo() throws Exception {
		long grupo = grupo();
		preinscripcion("FINALIZADA", grupo, null, null);
		rechazado(borrarGrupo(grupo), antiguas("el grupo", "1 preinscripción antigua"));
	}

	@Test
	void grupoConPreinscripcionAntigua_porElTurnoUnico() throws Exception {
		long grupo = grupo();
		preinscripcion("CANCELADA", null, turno(grupo), null);
		rechazado(borrarGrupo(grupo), antiguas("el grupo", "1 preinscripción antigua"));
	}

	@Test
	void grupoConPreinscripcionesAntiguas_porSusTurnos_cuentaCadaUnaUnaVez() throws Exception {
		long grupo = grupo();
		long turno = turno(grupo);
		preinscripcion("FINALIZADA", grupo, turno, turno);
		preinscripcion("CANCELADA", null, null, turno(grupo));
		rechazado(borrarGrupo(grupo), antiguas("el grupo", "2 preinscripciones antiguas"));
	}

	// ------------------------------------------------------------------ orden de los motivos

	@Test
	void primeroLasActivas_luegoLasAntiguas_luegoLosAlumnos() throws Exception {
		long grupo = grupo();
		long turno = turno(grupo);
		alumnoEn(grupo, turno);
		preinscripcion("FINALIZADA", grupo, null, turno);
		rechazado(borrarTurno(turno), antiguas("el turno", "1 preinscripción antigua"));
		rechazado(borrarGrupo(grupo), antiguas("el grupo", "1 preinscripción antigua"));
		preinscripcion("PENDIENTE", grupo, null, turno);
		rechazado(borrarTurno(turno), ACTIVAS);
		rechazado(borrarGrupo(grupo), ACTIVAS_DEL_GRUPO);
	}

	@Test
	void grupoConPreinscripcionActivaSoloPorElGrupo_noLaLlamaAntigua() throws Exception {
		long grupo = grupo();
		preinscripcion("PENDIENTE", grupo, null, null);
		rechazado(borrarGrupo(grupo), ACTIVAS_DEL_GRUPO);
	}

	/** El turno es del grupo, pero quien se borra es el grupo: el mensaje habla de él. */
	@Test
	void grupoConPreinscripcionActivaSoloPorSuTurno_hablaDelGrupo() throws Exception {
		long porElTurnoUnico = grupo();
		preinscripcion("PENDIENTE", null, turno(porElTurnoUnico), null);
		rechazado(borrarGrupo(porElTurnoUnico), ACTIVAS_DEL_GRUPO);

		long porSuLista = grupo();
		preinscripcion("PENDIENTE", null, null, turno(porSuLista));
		rechazado(borrarGrupo(porSuLista), ACTIVAS_DEL_GRUPO);
	}

	/** Una solicitud en espera con plaza libre: solo un borrado hecho la pasa a pendiente. */
	@Test
	void unBorradoRechazadoNoPromocionaLaListaDeEspera() throws Exception {
		long grupo = grupo();
		long enEspera = preinscripcion("EN_LISTA_ESPERA", null, null, turno(grupo));
		// Al promocionarla se avisa con las instrucciones de su plantilla, que tiene que ser de esta escuela.
		jdbc.update("INSERT INTO plantilla_preinscripcion (version, activa, contenido, instrucciones, creada_en, "
				+ "organizacion_id, disciplina_id) VALUES (1, 1, '{}', 'Prueba', CURRENT_TIMESTAMP(6), ?, ?)", e.org,
				e.disciplina);
		jdbc.update("UPDATE preinscripcion SET temporada = ?, plantilla_id = (SELECT MAX(id) FROM plantilla_preinscripcion "
				+ "WHERE organizacion_id = ?) WHERE id = ?", temporadas.actual(), e.org, enEspera);
		long conAlumno = turno(grupo);
		alumnoEn(grupo, conAlumno);
		rechazado(borrarTurno(conAlumno), "No se puede eliminar el turno porque tiene 1 alumno. Quítalo antes de eliminarlo.");
		assertEquals("EN_LISTA_ESPERA", fila("preinscripcion", enEspera).get("estado"));

		assertEquals(204, estado(borrarTurno(turno(grupo))));
		assertEquals("PENDIENTE", fila("preinscripcion", enEspera).get("estado"));
	}

	// ------------------------------------------------------------------ sin nada, se borra

	@Test
	void sinAlumnosNiPreinscripciones_seBorra() throws Exception {
		long grupo = grupo();
		long turno = turno(grupo);
		long otro = turno(grupo);
		assertEquals(204, estado(borrarTurno(turno)));
		assertFalse(existe("turno", turno));
		assertEquals(204, estado(borrarGrupo(grupo)));
		assertFalse(existe("grupo", grupo));
		assertFalse(existe("turno", otro));
		assertEquals(404, estado(borrarTurno(turno)));
	}

	// ------------------------------------------------------------------ a la vez

	@Test
	void unaPreinscripcionCreadaMientrasEspera_seConserva() throws Exception {
		for (boolean borraElGrupo : new boolean[] { false, true }) {
			sinInterbloqueos("preinscripción mientras se borra " + (borraElGrupo ? "el grupo" : "el turno"), () -> {
				long grupo = grupo();
				long turno = turno(grupo);
				long pre = preinscripcion("PENDIENTE", null, null, null);
				try (Cruce cruce = new Cruce("turno", turno)) {
					Future<Integer> borrar = cruce.lanzar(borraElGrupo ? borrarGrupo(grupo) : borrarTurno(turno));
					cruce.escribir("INSERT INTO preinscripcion_turno (preinscripcion_id, turno_id) VALUES (" + pre + ", "
							+ turno + ")");
					cruce.soltar();
					int estado = resultado(borrar);
					return cruce.resultado(estado == 409 && existe("turno", turno) && existe("grupo", grupo)
							&& cuenta("SELECT COUNT(*) FROM preinscripcion_turno WHERE turno_id = ?", turno) == 1, estado);
				}
			});
		}
	}

	/** Un grupo sin turnos: el alumno que se apunta mientras el borrado espera al grupo no se queda sin él. */
	@Test
	void unAlumnoApuntadoMientrasEsperaAlGrupo_seConserva() throws Exception {
		sinInterbloqueos("alumno mientras se borra el grupo sin turnos", () -> {
			long grupo = grupo();
			long alumno = alumnoEn(null, null);
			try (Cruce cruce = new Cruce("grupo", grupo)) {
				Future<Integer> borrar = cruce.lanzar(borrarGrupo(grupo));
				cruce.escribir("INSERT INTO alumno_grupo (grupo_id, alumno_id) VALUES (" + grupo + ", " + alumno + ")");
				cruce.soltar();
				int estado = resultado(borrar);
				return cruce.resultado(estado == 409 && existe("grupo", grupo)
						&& cuenta("SELECT COUNT(*) FROM alumno_grupo WHERE grupo_id = ?", grupo) == 1, estado);
			}
		});
	}

	/** Mientras se borra el grupo le llega un turno o uno de los suyos pasa a otro grupo: no se borra nada. */
	@Test
	void losTurnosDelGrupoCambianMientrasEspera_noBorraNada() throws Exception {
		for (boolean llega : new boolean[] { true, false }) {
			sinInterbloqueos((llega ? "llega un turno" : "se va un turno") + " mientras se borra el grupo", () -> {
				long grupo = grupo();
				long otro = grupo();
				long turno = turno(grupo);
				int filas = gruposYTurnos();
				try (Cruce cruce = new Cruce("turno", turno)) {
					Future<Integer> borrar = cruce.lanzar(borrarGrupo(grupo));
					cruce.escribir(llega
							? "INSERT INTO turno (dia_semana, hora_inicio, hora_fin, grupo_id, organizacion_id) VALUES ('Martes', "
									+ "'18:00', '19:00', " + grupo + ", " + e.org + ")"
							: "UPDATE turno SET grupo_id = " + otro + " WHERE id = " + turno);
					cruce.soltar();
					int estado = resultado(borrar);
					return cruce.resultado(estado == 409 && gruposYTurnos() == filas + (llega ? 1 : 0), estado);
				}
			});
		}
	}

	/**
	 * El alumno se apunta y otra persona borra. Quien borra recibe 204 o 409. A quien apunta no se le exige un código: si
	 * el turno o el grupo se borró justo antes, recibe un error; lo que se comprueba es que los datos queden coherentes.
	 */
	@Test
	void apuntarAUnAlumnoYBorrar() throws Exception {
		for (boolean borraElGrupo : new boolean[] { false, true }) {
			for (boolean porElGrupo : new boolean[] { false, true }) {
				String nombre = (porElGrupo ? "apuntar al grupo" : "apuntar al turno") + " y borrar "
						+ (borraElGrupo ? "el grupo" : "el turno");
				for (boolean apuntaPrimero : new boolean[] { true, false }) {
					cruce(nombre + (apuntaPrimero ? ", antes" : ", después"), () -> {
						ApuntarYBorrar par = new ApuntarYBorrar(borraElGrupo, porElGrupo);
						try (Cruce cruce = new Cruce("turno", par.turno)) {
							Future<Integer> primera = cruce.lanzar(apuntaPrimero ? par.apuntar() : par.borrar());
							Future<Integer> segunda = cruce.lanzar(apuntaPrimero ? par.borrar() : par.apuntar());
							cruce.soltar();
							int uno = resultado(primera);
							int dos = resultado(segunda);
							String queda = apuntaPrimero ? par.queda(uno, dos) : par.queda(dos, uno);
							return cruce.resultado(queda.startsWith("coherente"), queda);
						}
					});
				}
				cruce(nombre + ", a la vez", () -> {
					ApuntarYBorrar par = new ApuntarYBorrar(borraElGrupo, porElGrupo);
					List<Integer> estados = aLaVez(par.apuntar(), par.borrar());
					String queda = par.queda(estados.get(0), estados.get(1));
					return veredicto(queda.startsWith("coherente"), queda);
				});
			}
		}
	}

	/** Un grupo con un turno y un alumno sin grupo, al que se apunta por el turno o por el grupo mientras se borra. */
	private final class ApuntarYBorrar {
		private final boolean borraElGrupo;
		private final boolean porElGrupo;
		private final long grupo = grupo();
		private final long turno = turno(grupo);
		private final long alumno = alumnoEn(null, null);
		private final int filas = gruposYTurnos();

		ApuntarYBorrar(boolean borraElGrupo, boolean porElGrupo) {
			this.borraElGrupo = borraElGrupo;
			this.porElGrupo = porElGrupo;
		}

		MockHttpServletRequestBuilder apuntar() {
			return porElGrupo ? post("/api/grupos/" + grupo + "/alumnos/" + alumno)
					: post("/api/alumnos/" + alumno + "/turnos/" + turno);
		}

		MockHttpServletRequestBuilder borrar() {
			return borraElGrupo ? borrarGrupo(grupo) : borrarTurno(turno);
		}

		/** {@code coherente} o lo que falla, con los estados de apuntar y de borrar. */
		String queda(int apunta, int borra) {
			String estados = " (apuntar " + apunta + ", borrar " + borra + ")";
			boolean apuntado = apunta / 100 == 2;
			boolean borrado = borra == 204;
			if (!borrado && borra != 409) {
				return "borrar no da 204 ni 409" + estados;
			}
			if (existe("turno", turno) == borrado || existe("grupo", grupo) == (borrado && borraElGrupo)
					|| gruposYTurnos() != filas - (borrado ? borraElGrupo ? 2 : 1 : 0)) {
				return "el borrado no cuadra o algo reaparece" + estados;
			}
			int enTurno = cuenta("SELECT COUNT(*) FROM alumno_turno WHERE alumno_id = ?", alumno);
			int enGrupo = cuenta("SELECT COUNT(*) FROM alumno_grupo WHERE alumno_id = ?", alumno);
			// Apuntarse al grupo cuando ya no tiene ese turno es correcto: queda en el grupo.
			boolean sinEseTurno = borrado && !borraElGrupo && porElGrupo;
			if (!existe("alumno", alumno) || enGrupo != (apuntado ? 1 : 0) || enTurno != (apuntado && !sinEseTurno ? 1 : 0)) {
				return "alumno perdido o a medias: grupo=" + enGrupo + ", turno=" + enTurno + estados;
			}
			return "coherente" + estados;
		}
	}

	// ------------------------------------------------------------------ apoyo

	private static MockHttpServletRequestBuilder borrarTurno(long turno) {
		return delete("/api/turnos/" + turno);
	}

	private static MockHttpServletRequestBuilder borrarGrupo(long grupo) {
		return delete("/api/grupos/" + grupo);
	}

	private static String antiguas(String que, String cuantas) {
		return "No se puede eliminar " + que + " porque aparece en " + cuantas
				+ ". Se conserva para no perder ese historial.";
	}

	/** 409 con ese mensaje y todo como estaba; si no, falla diciendo qué respondió y si cambió algo. */
	private void rechazado(MockHttpServletRequestBuilder borrar, String mensaje) throws Exception {
		Map<String, Object> antes = todo();
		String respuesta;
		try {
			MvcResult r = peticion(borrar);
			String cuerpo = cuerpo(r);
			respuesta = r.getResponse().getStatus() + " "
					+ (cuerpo.isBlank() ? "" : json.readTree(cuerpo).path("mensaje").asText());
		} catch (ServletException sinTratar) {
			respuesta = "500 " + sinTratar.getCause().getClass().getSimpleName();
		}
		Map<String, Object> despues = todo();
		String obtenida = respuesta;
		assertAll(() -> assertEquals("409 " + mensaje, obtenida),
				() -> assertEquals(List.of(), antes.keySet().stream().filter(t -> !antes.get(t).equals(despues.get(t)))
						.toList(), "tablas que cambiaron"));
	}

	/** Todo lo de la escuela que un borrado rechazado no puede haber cambiado. */
	private Map<String, Object> todo() {
		Map<String, Object> todo = new LinkedHashMap<>();
		todo.put("grupo", jdbc.queryForList("SELECT * FROM grupo WHERE organizacion_id = ? ORDER BY id", e.org));
		todo.put("turno", jdbc.queryForList("SELECT * FROM turno WHERE organizacion_id = ? ORDER BY id", e.org));
		todo.put("alumno_grupo", jdbc.queryForList("SELECT x.* FROM alumno_grupo x JOIN alumno a ON a.id = x.alumno_id "
				+ "WHERE a.organizacion_id = ? ORDER BY x.grupo_id, x.alumno_id", e.org));
		todo.put("alumno_turno", jdbc.queryForList("SELECT x.* FROM alumno_turno x JOIN alumno a ON a.id = x.alumno_id "
				+ "WHERE a.organizacion_id = ? ORDER BY x.turno_id, x.alumno_id", e.org));
		todo.put("preinscripcion", jdbc.queryForList("SELECT id, estado, grupo_id, turno_id, actualizada_en "
				+ "FROM preinscripcion WHERE organizacion_id = ? ORDER BY id", e.org));
		todo.put("preinscripcion_turno", jdbc.queryForList("SELECT x.* FROM preinscripcion_turno x "
				+ "JOIN preinscripcion p ON p.id = x.preinscripcion_id WHERE p.organizacion_id = ? "
				+ "ORDER BY x.preinscripcion_id, x.turno_id", e.org));
		return todo;
	}

	private int gruposYTurnos() {
		return cuenta("SELECT COUNT(*) FROM grupo WHERE organizacion_id = ?", e.org)
				+ cuenta("SELECT COUNT(*) FROM turno WHERE organizacion_id = ?", e.org);
	}

	private void deBaja(long alumno) {
		jdbc.update("UPDATE alumno SET activo = 0 WHERE id = ?", alumno);
	}

	private long grupo() {
		String nombre = "IT borrar " + (++numero) + " " + e.marca;
		jdbc.update("INSERT INTO grupo (nombre, sede_id, organizacion_id, disciplina_id, mostrar_plazas_web) "
				+ "VALUES (?, ?, ?, ?, 1)", nombre, e.sA, e.org, e.disciplina);
		return jdbc.queryForObject("SELECT id FROM grupo WHERE organizacion_id = ? AND nombre = ?", Long.class, e.org,
				nombre);
	}

	private long turno(long grupo) {
		jdbc.update("INSERT INTO turno (dia_semana, hora_inicio, hora_fin, grupo_id, organizacion_id) "
				+ "VALUES ('Lunes', '18:00', '19:00', ?, ?)", grupo, e.org);
		return jdbc.queryForObject("SELECT MAX(id) FROM turno WHERE organizacion_id = ?", Long.class, e.org);
	}

	/** Un alumno nuevo con taekwondo, en ese grupo y en ese turno ({@code null}: en ninguno). */
	private long alumnoEn(Long grupo, Long turno) {
		long alumno = alumno().id();
		if (grupo != null) {
			jdbc.update("INSERT INTO alumno_grupo (grupo_id, alumno_id) VALUES (?, ?)", grupo, alumno);
		}
		if (turno != null) {
			e.enTurno(turno, alumno);
		}
		return alumno;
	}

	/** Una solicitud en ese estado que apunta al grupo ({@code grupo_id}), al turno ({@code turno_id}) o a {@code preinscripcion_turno}. */
	private long preinscripcion(String estado, Long grupo, Long turno, Long enLista) {
		String referencia = "IT-BORRAR-" + UUID.randomUUID().toString().substring(0, 12);
		jdbc.update("""
				INSERT INTO preinscripcion (referencia, temporada, estado, nombre, apellidos, dni, identidad_hash,
				  fecha_nacimiento, direccion, telefono, email, tiene_discapacidad, consentimiento_fotografico,
				  aceptacion_normas, firmante_nombre, firma, plantilla_id, plantilla_snapshot, pdf_firmado,
				  token_documento_hash, creada_en, actualizada_en, grupo_id, turno_id, organizacion_id, disciplina_id)
				VALUES (?, '2025-2026', ?, 'LUCIA', 'FICTICIA', NULL, ?, '2010-01-01', 'Calle 1', '600000000',
				  'lucia@example.test', 0, 0, 1, 'Firmante Prueba', x'00',
				  (SELECT MIN(id) FROM plantilla_preinscripcion WHERE organizacion_id = 1), '{}', x'00', ?,
				  '2025-09-10 12:00:00', '2025-09-10 12:00:00', ?, ?, ?, ?)""", referencia, estado,
				UUID.randomUUID().toString().replace("-", ""), "e".repeat(64), grupo, turno, e.org, e.disciplina);
		long id = jdbc.queryForObject("SELECT id FROM preinscripcion WHERE referencia = ?", Long.class, referencia);
		if (enLista != null) {
			jdbc.update("INSERT INTO preinscripcion_turno (preinscripcion_id, turno_id) VALUES (?, ?)", id, enLista);
		}
		return id;
	}
}
