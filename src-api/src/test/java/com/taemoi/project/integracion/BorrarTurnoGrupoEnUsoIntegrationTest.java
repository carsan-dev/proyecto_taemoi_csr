package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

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
 * motivo y no cambia nada. Sin alumnos ni preinscripciones, se borra; si el grupo tiene listas de asistencia, solo
 * confirmando cuántas se pierden. Datos inventados.
 */
class BorrarTurnoGrupoEnUsoIntegrationTest extends CrucesDeFicha {

	private static final String ACTIVAS = "No se puede modificar el turno porque existen preinscripciones activas asociadas.";
	private static final String ACTIVAS_DEL_GRUPO = "No se puede eliminar el grupo porque existen preinscripciones activas asociadas.";
	private static final String UN_ALUMNO = "No se puede eliminar el grupo porque tiene 1 alumno, en el grupo o en sus "
			+ "turnos. Quítalo antes de eliminarlo.";
	private static final String REPITELO = "Vuelve a eliminarlo para confirmarlo; si no te lo pregunta, recarga la página.";
	private static final String UNA_LISTA = "El grupo tiene 1 lista de asistencia que se borraría con él. " + REPITELO;
	private static final String LUNES = "2026-10-26";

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

	// ------------------------------------------------------------------ listas de asistencia del grupo

	/** Las mismas que se lleva la cascada: con su turno, con el turno borrado, con el turno en otro grupo y sin alumnos. */
	@Test
	void elTotalCuentaTodasLasListasDelGrupo_ySoloLasSuyas() throws Exception {
		long grupo = grupo();
		long otro = grupo();
		assertEquals("{\"total\":0}", total(grupo));
		long turno = turno(grupo);
		long borrado = turno(grupo);
		long movido = turno(grupo);
		lista(grupo, turno, LUNES);
		conAlumno(lista(grupo, turno, "2026-10-19"));
		lista(grupo, borrado, LUNES);
		lista(grupo, movido, LUNES);
		assertEquals(204, estado(borrarTurno(borrado)));
		jdbc.update("UPDATE turno SET grupo_id = ? WHERE id = ?", otro, movido);
		lista(otro, movido, "2026-10-19");

		assertEquals("{\"total\":4}", total(grupo));
		assertEquals("{\"total\":1}", total(otro));
		assertEquals("{\"total\":0}", total(Long.MAX_VALUE), "un grupo que no existe");

		assertEquals(204, estado(borrarGrupo(grupo, 4)));
		assertEquals(0, listas(grupo));
		assertEquals("{\"total\":1}", total(otro));
	}

	@Test
	void grupoConListas_soloSeBorraConfirmandoCuantas() throws Exception {
		long grupo = grupo();
		long turno = turno(grupo);
		conAlumno(lista(grupo, turno, LUNES));
		for (MockHttpServletRequestBuilder sinConfirmar : List.of(borrarGrupo(grupo), borrarGrupo(grupo, 0),
				borrarGrupo(grupo, 2), borrarGrupo(grupo, -1), delete("/api/grupos/" + grupo + "?listas="))) {
			rechazado(sinConfirmar, UNA_LISTA);
		}
		lista(grupo, turno, "2026-10-19");
		rechazado(borrarGrupo(grupo, 1), listasSinConfirmar(2));
		for (int i = 1; i <= 11; i++) {
			lista(grupo, turno, "2026-06-" + String.format("%02d", i));
		}
		rechazado(borrarGrupo(grupo), listasSinConfirmar(13));

		assertEquals(204, estado(borrarGrupo(grupo, 13)));
		assertFalse(existe("grupo", grupo));
		assertFalse(existe("turno", turno));
		assertEquals(0, listas(grupo));
	}

	/** Lo que diga {@code listas} no importa si no hay ninguna que perder. */
	@Test
	void grupoSinListas_seBorraConCualquierNumero() throws Exception {
		for (Integer confirmadas : new Integer[] { null, 0, 1, 13 }) {
			long grupo = grupo();
			long turno = turno(grupo);
			assertEquals(204, estado(confirmadas == null ? borrarGrupo(grupo) : borrarGrupo(grupo, confirmadas)));
			assertFalse(existe("grupo", grupo));
			assertFalse(existe("turno", turno));
		}
		assertEquals(204, estado(borrarGrupo(Long.MAX_VALUE, 1)), "un grupo que no existe, como sin parámetro");
	}

	/** El motivo que impide borrar va antes que la confirmación, aunque el número sea el correcto. */
	@Test
	void conAlumnosOPreinscripcionesYListas_saleSuMotivo() throws Exception {
		long conAlumnos = grupo();
		long turno = turno(conAlumnos);
		alumnoEn(conAlumnos, turno);
		lista(conAlumnos, turno, LUNES);
		long conPreinscripcion = grupo();
		preinscripcion("PENDIENTE", conPreinscripcion, null, null);
		lista(conPreinscripcion, turno(conPreinscripcion), LUNES);
		long conAntigua = grupo();
		preinscripcion("FINALIZADA", conAntigua, null, null);
		lista(conAntigua, turno(conAntigua), LUNES);

		rechazado(borrarGrupo(conAlumnos), UN_ALUMNO);
		rechazado(borrarGrupo(conAlumnos, 1), UN_ALUMNO);
		for (MockHttpServletRequestBuilder borrar : List.of(borrarGrupo(conPreinscripcion),
				borrarGrupo(conPreinscripcion, 1))) {
			rechazado(borrar, ACTIVAS_DEL_GRUPO);
		}
		for (MockHttpServletRequestBuilder borrar : List.of(borrarGrupo(conAntigua), borrarGrupo(conAntigua, 1))) {
			rechazado(borrar, antiguas("el grupo", "1 preinscripción antigua"));
		}
	}

	/** Borrar solo un turno conserva las listas del grupo: no pide confirmación. */
	@Test
	void borrarUnTurnoConListas_noPideConfirmacion() throws Exception {
		long grupo = grupo();
		long turno = turno(grupo);
		lista(grupo, turno, LUNES);
		assertEquals(204, estado(borrarTurno(turno)));
		assertEquals(1, listas(grupo));
	}

	// ------------------------------------------------------------------ a la vez

	/**
	 * Una lista que se guarda mientras el borrado espera al turno o al grupo: no se pierde sin confirmar. Con el grupo
	 * retenido, la lista va sin turno: tomarlo después del grupo es el orden contrario al de la aplicación.
	 */
	@Test
	void unaListaGuardadaMientrasElBorradoEspera_seConserva() throws Exception {
		for (String retenida : List.of("turno", "grupo")) {
			boolean elTurno = "turno".equals(retenida);
			sinInterbloqueos("lista mientras el borrado espera al " + retenida, () -> {
				long grupo = grupo();
				long turno = turno(grupo);
				lista(grupo, turno, "2026-10-19");
				try (Cruce cruce = new Cruce(retenida, elTurno ? turno : grupo)) {
					Future<Integer> borrar = cruce.lanzar(borrarGrupo(grupo, 1));
					cruce.escribir("INSERT INTO clase_asistencia (organizacion_id, grupo_id, turno_id, fecha, hora_inicio, "
							+ "hora_fin, registrado_en) VALUES (" + e.org + ", " + grupo + ", " + (elTurno ? turno : "NULL") + ", '" + LUNES
							+ "', '18:00', '19:00', NOW(6))");
					cruce.soltar();
					int estado = resultado(borrar);
					return cruce.resultado(estado == 409 && existe("grupo", grupo) && existe("turno", turno)
							&& listas(grupo) == 2, estado);
				}
			});
		}
	}

	/**
	 * Pasar lista de verdad y borrar el grupo, con el alumno quitado justo después de que se lea la lista. Gana quien
	 * llega antes al turno: o la lista queda guardada y el borrado da 409, o el grupo se borra y no hay lista.
	 */
	@Test
	void pasarListaYBorrarElGrupo_unoDetrasDeOtro() throws Exception {
		for (boolean listaPrimero : new boolean[] { true, false }) {
			sinInterbloqueos("pasar lista y borrar el grupo, " + (listaPrimero ? "antes" : "después"), () -> {
				long grupo = grupo();
				long turno = turno(grupo);
				long alumno = alumnoEn(grupo, turno);
				try (Cruce cruce = new Cruce("grupo", grupo)) {
					Future<Integer> primera = cruce.lanzar(listaPrimero ? pasarLista(grupo, turno, alumno)
							: borrarGrupo(grupo, 0));
					cruce.escribir("DELETE FROM alumno_turno WHERE alumno_id = " + alumno);
					cruce.escribir("DELETE FROM alumno_grupo WHERE alumno_id = " + alumno);
					Future<Integer> segunda = cruce.lanzar(listaPrimero ? borrarGrupo(grupo, 0)
							: pasarLista(grupo, turno, alumno));
					boolean sinListaTodavia = listas(grupo) == 0;
					cruce.soltar();
					int una = resultado(primera);
					int otra = resultado(segunda);
					boolean bien = listaPrimero ? una == 200 && otra == 409 && existe("grupo", grupo) && listas(grupo) == 1
							: una == 204 && otra == 404 && !existe("grupo", grupo) && listas(grupo) == 0;
					return cruce.resultado(sinListaTodavia && bien, una, otra);
				}
			});
		}
	}

	/** Las tres peticiones a la vez, en el orden que salga. Quien borra recibe 204 o 409. */
	@Test
	void pasarListaQuitarAlAlumnoYBorrarElGrupo() throws Exception {
		sinInterbloqueos("pasar lista, quitar al alumno y borrar el grupo, a la vez", () -> {
			long grupo = grupo();
			long turno = turno(grupo);
			long alumno = alumnoEn(grupo, turno);
			List<Integer> estados = aLaVez(pasarLista(grupo, turno, alumno),
					delete("/api/alumnos/" + alumno + "/grupos/" + grupo), borrarGrupo(grupo, 0));
			boolean guardada = estados.get(0) == 200;
			boolean borrado = estados.get(2) == 204;
			return veredicto((borrado || estados.get(2) == 409) && !(guardada && borrado)
					&& existe("grupo", grupo) == !borrado && existe("turno", turno) == !borrado
					&& listas(grupo) == (guardada ? 1 : 0), estados);
		});
	}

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

	/** Confirmando que se pierden esas listas de asistencia. */
	private static MockHttpServletRequestBuilder borrarGrupo(long grupo, int listas) {
		return delete("/api/grupos/" + grupo + "?listas=" + listas);
	}

	private static MockHttpServletRequestBuilder pasarLista(long grupo, long turno, long alumno) {
		return cuerpoJson(put("/api/grupos/" + grupo + "/clases/" + turno + "/" + LUNES), "{\"presentes\":[" + alumno + "]}");
	}

	private String total(long grupo) throws Exception {
		MvcResult r = peticion(get("/api/grupos/" + grupo + "/listas-asistencia"));
		assertEquals(200, r.getResponse().getStatus());
		return cuerpo(r);
	}

	private static String listasSinConfirmar(int cuantas) {
		return "El grupo tiene " + cuantas + " listas de asistencia que se borrarían con él. " + REPITELO;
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
		for (String tabla : List.of("clase_asistencia", "asistencia_alumno")) {
			todo.put(tabla, jdbc.queryForList("SELECT * FROM " + tabla + " WHERE organizacion_id = ? ORDER BY id", e.org));
		}
		return todo;
	}

	private int listas(long grupo) {
		return cuenta("SELECT COUNT(*) FROM clase_asistencia WHERE grupo_id = ?", grupo);
	}

	/** Una lista guardada de ese turno y ese día, sin alumnos. */
	private long lista(long grupo, long turno, String fecha) {
		jdbc.update("INSERT INTO clase_asistencia (organizacion_id, grupo_id, turno_id, fecha, hora_inicio, hora_fin, "
				+ "registrado_en) VALUES (?, ?, ?, ?, '18:00', '19:00', NOW(6))", e.org, grupo, turno, fecha);
		return jdbc.queryForObject("SELECT MAX(id) FROM clase_asistencia WHERE organizacion_id = ?", Long.class, e.org);
	}

	/** Pone en la lista a un alumno que ya no está en el grupo. */
	private void conAlumno(long lista) {
		jdbc.update("INSERT INTO asistencia_alumno (organizacion_id, clase_id, alumno_id, presente) VALUES (?, ?, ?, 1)",
				e.org, lista, alumno().id());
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
