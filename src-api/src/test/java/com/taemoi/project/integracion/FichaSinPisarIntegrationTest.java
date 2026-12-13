package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;

import javax.imageio.ImageIO;

import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.oauth2.core.user.DefaultOAuth2User;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.support.TransactionTemplate;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.entities.Evento;
import com.taemoi.project.entities.Grupo;
import com.taemoi.project.entities.Usuario;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.EventoRepository;
import com.taemoi.project.repositories.GrupoRepository;
import com.taemoi.project.repositories.TarifaRepository;
import com.taemoi.project.services.FichaBloqueada;
import com.taemoi.project.services.OAuth2UserService;
import com.taemoi.project.services.RegistroService;

import jakarta.persistence.EntityManager;

/**
 * Ediciones simultáneas, pieza 2b: las escrituras de la ficha de un alumno no pisan lo que otra persona guarda a la vez ni
 * deshacen «eliminar anonimizando» (caso D del plan). Peticiones HTTP contra MySQL, con el apoyo de {@link CrucesDeDinero}.
 * Cada cruce escribe además cuántos interbloqueos contó InnoDB. Datos inventados.
 */
class FichaSinPisarIntegrationTest extends CrucesDeDinero {

	private static final String TARIFA = "INFANTIL";
	private static final Path FICHEROS = directorioTemporal();
	private static final String DATOS_TUTOR = "{\"nombre\":\"Tutora Ficticia\",\"telefono\":\"600111222\"}";

	@Autowired TarifaRepository tarifas;
	@Autowired EventoRepository eventos;
	@Autowired GrupoRepository grupos;
	@Autowired AlumnoRepository alumnos;
	@Autowired TransactionTemplate transaccion;
	@Autowired RegistroService registro;
	@Autowired OAuth2UserService oauth2;
	@Autowired ObjectMapper json;

	private long plantilla;
	private long otroTurnoDeA;

	@DynamicPropertySource
	static void carpetas(DynamicPropertyRegistry registro) {
		for (String sistema : List.of("linux", "windows")) {
			registro.add("app.imagenes.directorio." + sistema, () -> FICHEROS.resolve("imagenes") + "/");
			registro.add("app.documentos.directorio." + sistema, () -> FICHEROS.resolve("documentos") + "/");
		}
	}

	@BeforeAll
	void prepararFichas() {
		TenantContext.ejecutarCon(e.org, () -> DisciplinasDePrueba.tarifa(tarifas, TARIFA, "30.00", null));
		plantilla = jdbc.queryForObject("""
				SELECT p.id FROM plantilla_preinscripcion p JOIN disciplina d ON d.id = p.disciplina_id
				WHERE p.organizacion_id = 1 AND d.codigo = 'TAEKWONDO' ORDER BY p.id LIMIT 1""", Long.class);
		jdbc.update("""
				INSERT INTO turno (dia_semana, hora_inicio, hora_fin, tipo, grupo_id, organizacion_id)
				VALUES ('Martes', '18:00', '19:00', NULL, ?, ?)""", e.gA, e.org);
		otroTurnoDeA = jdbc.queryForObject("SELECT MAX(id) FROM turno WHERE organizacion_id = ?", Long.class, e.org);
	}

	// ------------------------------------------------------------------ eliminar anonimizando, mientras otra persona escribe

	@Test
	void anonimizarMientrasSeEditaLaFicha() throws Exception {
		anonimizarAntesQue("editar la ficha", this::editar);
		anonimizarDespuesDe("editar la ficha", this::editar);
	}

	@Test
	void anonimizarMientrasSeEditaLaFichaConUnaFotoNueva_noDejaElFichero() throws Exception {
		byte[] foto = png();
		anonimizarAntesQue("editar la ficha con foto",
				a -> editar(a, new MockMultipartFile("file", "foto.png", "image/png", foto)));
		assertEquals(0, ficheros("imagenes"), "la foto de una edición rechazada no se queda en el disco");
	}

	@Test
	void anonimizarMientrasSeCambiaUnDatoSuelto() throws Exception {
		anonimizarAntesQue("guardar las observaciones", a -> put("/api/alumnos/" + a.id() + "/observaciones")
				.contentType(MediaType.APPLICATION_JSON).content("{\"observaciones\":\"Nota nueva\"}"));
		anonimizarAntesQue("cambiar la fecha de alta inicial", a -> put("/api/alumnos/" + a.id() + "/fecha-alta-inicial")
				.contentType(MediaType.APPLICATION_JSON).content("{\"fechaAltaInicial\":\"2020-01-15\"}"));
		anonimizarAntesQue("registrar el consentimiento de imagen", a -> post("/api/alumnos/" + a.id() + "/consentimientos")
				.contentType(MediaType.APPLICATION_JSON).content("{\"tipo\":\"USO_IMAGEN\",\"otorgado\":false}"));
		anonimizarAntesQue("registrar el consentimiento de las normas",
				a -> post("/api/alumnos/" + a.id() + "/consentimientos").contentType(MediaType.APPLICATION_JSON)
						.content("{\"tipo\":\"NORMAS\",\"otorgado\":true}"));
		anonimizarAntesQue("completar el reto diario", this::completarReto);
		anonimizarAntesQue("quitar la foto", a -> {
			foto(a);
			return delete("/api/alumnos/" + a.id() + "/imagen");
		});
	}

	@Test
	void anonimizarMientrasSeDaDeBajaODeAlta() throws Exception {
		anonimizarAntesQue("dar de baja", FichaSinPisarIntegrationTest::baja);
		anonimizarDespuesDe("dar de baja", FichaSinPisarIntegrationTest::baja);
		anonimizarAntesQue("dar de alta", a -> {
			deBaja(a);
			return alta(a);
		});
		anonimizarAntesQue("activar una disciplina", this::activarKickboxing);
	}

	@Test
	void anonimizarMientrasSeSubeOSeBorraUnDocumento() throws Exception {
		anonimizarAntesQue("subir un documento", FichaSinPisarIntegrationTest::subirDocumento);
		assertEquals(0, ficheros("documentos"), "el documento rechazado no se queda en el disco");
		anonimizarDespuesDe("subir un documento", FichaSinPisarIntegrationTest::subirDocumento);
		assertEquals(0, ficheros("documentos"), "anonimizar borra también el documento recién subido");
		anonimizarAntesQue("borrar un documento", a -> delete("/api/alumnos/" + a.id() + "/documentos/" + documento(a)));
	}

	@Test
	void anonimizarMientrasSeAsignanTurnosYGrupos() throws Exception {
		anonimizarAntesQue("asignar un turno", a -> asignarTurno(a, e.tA));
		anonimizarDespuesDe("asignar un turno", a -> asignarTurno(a, e.tA));
		anonimizarAntesQue("quitar un turno", a -> {
			enElGrupoA(a);
			return delete("/api/alumnos/" + a.id() + "/turnos/" + e.tA);
		});
		anonimizarAntesQue("añadir a un grupo", a -> post("/api/grupos/" + e.gA + "/alumnos/" + a.id()));
		anonimizarAntesQue("añadir a un grupo desde la ficha", a -> post("/api/alumnos/" + a.id() + "/grupos/" + e.gA));
		anonimizarAntesQue("añadir a varios a un grupo", a -> aGrupo(e.gA, alumno().id(), a.id(), alumno().id()));
		anonimizarAntesQue("quitar de un grupo", a -> {
			enElGrupoA(a);
			return delete("/api/grupos/" + e.gA + "/alumnos/" + a.id());
		});
	}

	@Test
	void anonimizarMientrasSeFinalizaSuPreinscripcion() throws Exception {
		anonimizarAntesQue("finalizar su preinscripción", a -> finalizar(a, e.tA));
	}

	@Test
	void anonimizarMientrasSeCorrigeUnDniCompartido() throws Exception {
		anonimizarAntesQue("corregir un DNI compartido", a -> {
			long hermano = alumno().id();
			jdbc.update("UPDATE alumno SET nif = ? WHERE id = ?", nif(a), hermano);
			String referencia = null;
			for (JsonNode grupo : json.readTree(cuerpo(peticion(get("/api/admin/dni-compartidos"))))) {
				if (grupo.toString().contains(":" + hermano + ",")) {
					referencia = grupo.get("grupo").asText();
				}
			}
			return post("/api/admin/dni-compartidos/aplicar").contentType(MediaType.APPLICATION_JSON)
					.content(json.writeValueAsString(Map.of("grupo", referencia, "alumnoIds", List.of(a.id(), hermano),
							"accion", "SIN_TITULAR", "nombreTutor", "Tutora Ficticia")));
		});
	}

	@Test
	void anonimizarMientrasSeCambianSusTutores() throws Exception {
		anonimizarAntesQue("añadir un tutor", FichaSinPisarIntegrationTest::anadirTutor);
		anonimizarDespuesDe("añadir un tutor", FichaSinPisarIntegrationTest::anadirTutor);
		anonimizarAntesQue("editar un tutor", a -> cuerpoJson(put(rutaDelTutor(a)), DATOS_TUTOR));
		anonimizarAntesQue("borrar un tutor", a -> delete(rutaDelTutor(a)));
	}

	@Test
	void anonimizarMientrasSeAnadeUnaDisciplina() throws Exception {
		anonimizarAntesQue("añadir una disciplina", this::anadirKickboxing);
		anonimizarDespuesDe("añadir una disciplina", this::anadirKickboxing);
	}

	/** La otra petición ya leyó la disciplina activa y espera a escribir en ella: solo cambia lo suyo, no la reactiva. */
	@Test
	void anonimizarMientrasSeCambiaElGradoOSeDesactivaUnaDisciplina() throws Exception {
		for (boolean grado : List.of(true, false)) {
			cruce("anonimizar, antes que " + (grado ? "cambiar el grado" : "desactivar una disciplina"), () -> {
				Alumno a = persona();
				try (Cruce cruce = new Cruce("alumno_deporte", grado ? a.taekwondo() : a.kickboxing())) {
					Future<Integer> anonimizar = cruce.lanzar(anonimizar(a));
					Future<Integer> escribir = cruce.lanzar(grado ? cambiarGrado(a) : desactivarKickboxing(a));
					cruce.soltar();
					List<Integer> estados = List.of(resultado(anonimizar), resultado(escribir));
					return cruce.resultado(estados.equals(List.of(200, 200)) && estadoDe(a).equals("anonimizado"), estados,
							estadoDe(a));
				}
			});
		}
	}

	@Test
	void anonimizarYOtraOperacion_aLaVez() throws Exception {
		Map<String, Operacion> operaciones = new LinkedHashMap<>();
		operaciones.put("añadir un tutor", FichaSinPisarIntegrationTest::anadirTutor);
		operaciones.put("editar un tutor", a -> cuerpoJson(put(rutaDelTutor(a)), DATOS_TUTOR));
		operaciones.put("añadir una disciplina", this::anadirKickboxing);
		operaciones.put("cambiar el grado", FichaSinPisarIntegrationTest::cambiarGrado);
		operaciones.put("desactivar una disciplina", FichaSinPisarIntegrationTest::desactivarKickboxing);
		for (Map.Entry<String, Operacion> operacion : operaciones.entrySet()) {
			cruce("anonimizar y " + operacion.getKey() + ", a la vez", () -> {
				Alumno a = persona();
				MockHttpServletRequestBuilder otra = operacion.getValue().sobre(a);
				List<Integer> estados = aLaVez(anonimizar(a), otra);
				return veredicto(estados.get(0) == 200 && sinErrores(estados) && estadoDe(a).equals("anonimizado"), estados,
						estadoDe(a));
			});
		}
	}

	/** La familia confirma su registro o entra con Google por primera vez: se crea su cuenta y se vincula con la ficha. */
	@Test
	void anonimizarMientrasSeVinculaUnaCuentaDeFamilia() throws Exception {
		for (boolean google : List.of(false, true)) {
			String alta = google ? "entrar con Google por primera vez" : "confirmar el registro";
			cruce("anonimizar, antes que " + alta, () -> {
				Alumno a = persona();
				Callable<Integer> vincular = vincular(a, google);
				try (Cruce cruce = new Cruce("alumno", a.id())) {
					Future<Integer> anonimizar = cruce.lanzar(anonimizar(a));
					Future<Integer> cuenta = cruce.lanzar(vincular);
					cruce.soltar();
					List<Integer> estados = List.of(resultado(anonimizar), resultado(cuenta));
					return cruce.resultado(estados.equals(List.of(200, 409)) && sinRestosNiCuenta(a), estados, estadoDe(a),
							"cuentas=" + cuentasDe(a));
				}
			});
			cruce("anonimizar y " + alta + ", a la vez", () -> {
				Alumno a = persona();
				List<Integer> estados = aLaVez(List.of(() -> estado(anonimizar(a)), vincular(a, google)));
				return veredicto(estados.get(0) == 200 && sinErrores(estados) && sinRestosNiCuenta(a), estados, estadoDe(a),
						"cuentas=" + cuentasDe(a));
			});
		}
	}

	private Callable<Integer> vincular(Alumno a, boolean google) {
		String token = UUID.randomUUID().toString();
		if (!google) {
			jdbc.update("""
					INSERT INTO registro_pendiente (email, alumno_id, password_hash, token_hash, token_expires_at,
					  organizacion_id)
					VALUES (?, ?, 'clave-cifrada-ficticia', SHA2(?, 256), DATE_ADD(NOW(), INTERVAL 1 DAY), ?)""", correo(a), a.id(), token, e.org);
		}
		return () -> TenantContext.calcularCon(e.org, () -> {
			try {
				if (google) {
					oauth2.processOAuth2Login(new DefaultOAuth2User(List.of(),
							Map.of("email", correo(a), "email_verified", true), "email"), "google");
				} else {
					registro.confirmarRegistro(token);
				}
				return 200;
			} catch (IllegalStateException | ConcurrencyFailureException conflicto) {
				return 409;
			} catch (IllegalArgumentException rechazado) {
				return 400;
			}
		});
	}

	private boolean sinRestosNiCuenta(Alumno a) {
		return estadoDe(a).equals("anonimizado") && cuentasDe(a) == 0;
	}

	private int cuentasDe(Alumno a) {
		return cuenta("SELECT COUNT(*) FROM usuario WHERE email = ?", correo(a));
	}

	/** El cobro termina y, antes de que escriba el derecho a examen, se elimina al alumno anonimizando. */
	@Test
	void anonimizarMientrasSeCobraSuExamen() throws Exception {
		for (String desde : List.of("la tesorería", "la convocatoria")) {
			cruce("cobrar el examen desde " + desde + ", antes que anonimizar", () -> {
				Alumno a = persona();
				Examen examen = examen(a);
				try (Cruce cruce = new Cruce("alumno", a.id())) {
					Future<Integer> cobro = cruce.lanzar(cobrar(examen, desde));
					Future<Integer> anonimizar = cruce.lanzar(anonimizar(a));
					cruce.soltar();
					List<Integer> estados = List.of(resultado(cobro), resultado(anonimizar));
					return cruce.resultado(estados.equals(List.of(200, 200)) && estadoDe(a).equals("anonimizado")
							&& dinero(examen.cargo()).equals("pagado"), estados, estadoDe(a), dinero(examen.cargo()));
				}
			});
		}
	}

	// ------------------------------------------------------------------ derecho a examen

	@Test
	void cobrarYRevertirElExamenDeUnAnonimizado_noTocaSuFicha() throws Exception {
		Alumno a = persona();
		Examen examen = examen(a);
		assertEquals(200, estado(pagar(examen.cargo())));
		assertEquals(200, estado(anonimizar(a)));
		Map<String, Object> ficha = fila("alumno", a.id());

		assertEquals(200, estado(revertir(examen.cargo())));
		assertEquals("sin pagar", dinero(examen.cargo()));
		assertEquals(ficha, fila("alumno", a.id()), "revertir el cobro no cambia la ficha");

		assertEquals(200, estado(pagar(examen.cargo())));
		assertEquals("pagado", dinero(examen.cargo()));
		assertEquals(ficha, fila("alumno", a.id()), "cobrar no cambia la ficha");

		assertEquals(204, estado(delete("/api/convocatorias/" + examen.convocatoria())));
		assertEquals(ficha, fila("alumno", a.id()), "borrar la convocatoria no cambia la ficha");
	}

	/** El derecho a examen sigue igual para los demás, y repetir el mismo valor no es un error. */
	@Test
	void cobrarYRevertirUnExamen_cambiaElDerecho() throws Exception {
		Alumno a = persona();
		Examen examen = examen(a);
		for (boolean pagado : List.of(true, true, false, false, true)) {
			assertEquals(200, estado(pagado ? pagar(examen.cargo()) : revertir(examen.cargo())));
			assertEquals(pagado, derecho(a));
		}
		assertEquals(200, estado(put("/api/convocatorias/" + examen.convocatoria() + "/actualizar-grados")));
		assertEquals(false, derecho(a));
	}

	@Test
	void cobrarElExamenMientrasSeEditaLaFicha() throws Exception {
		for (String desde : List.of("la tesorería", "la convocatoria")) {
			cruce("cobrar el examen desde " + desde + ", antes que editar la ficha", () -> {
				Alumno a = persona();
				Examen examen = examen(a);
				try (Cruce cruce = new Cruce("alumno", a.id())) {
					Future<Integer> cobro = cruce.lanzar(cobrar(examen, desde));
					Future<Integer> editar = cruce.lanzar(editar(a));
					cruce.soltar();
					List<Integer> estados = List.of(resultado(cobro), resultado(editar));
					return cruce.resultado(conservaAmbos(a, examen, estados), estados, nombre(a), derecho(a));
				}
			});
			cruce("cobrar el examen desde " + desde + ", después de editar la ficha", () -> {
				Alumno a = persona();
				Examen examen = examen(a);
				try (Cruce cruce = new Cruce("alumno", a.id())) {
					Future<Integer> editar = cruce.lanzar(editar(a));
					Future<Integer> cobro = cruce.lanzar(cobrar(examen, desde));
					cruce.soltar();
					List<Integer> estados = List.of(resultado(cobro), resultado(editar));
					return cruce.resultado(conservaAmbos(a, examen, estados), estados, nombre(a), derecho(a));
				}
			});
		}
	}

	@Test
	void cobrarElExamenYEditarLaFicha_aLaVez() throws Exception {
		for (String desde : List.of("la tesorería", "la convocatoria")) {
			cruce("cobrar el examen desde " + desde + " y editar la ficha, a la vez", () -> {
				Alumno a = persona();
				Examen examen = examen(a);
				List<Integer> estados = aLaVez(cobrar(examen, desde), editar(a));
				return veredicto(conservaAmbos(a, examen, estados), estados, nombre(a), derecho(a));
			});
		}
	}

	// ------------------------------------------------------------------ baja y alta, enteras o nada

	@Test
	void siFallaAMitadDeLaBajaODelAlta_noQuedaNadaAMedias() throws Exception {
		Alumno a = persona();
		// La ficha no pasa la validación al guardarla: falla después de las disciplinas.
		jdbc.update("UPDATE alumno SET nif = '123' WHERE id = ?", a.id());
		Map<String, Object> antes = todoLoDe(a);
		assertEquals(500, estado(baja(a)));
		assertEquals(antes, todoLoDe(a), "la baja que falla no cambia nada");

		deBaja(a);
		Map<String, Object> dadoDeBaja = todoLoDe(a);
		assertEquals(500, estado(alta(a)));
		assertEquals(dadoDeBaja, todoLoDe(a), "el alta que falla no cambia nada");
	}

	@Test
	void bajaYOtraOperacion_aLaVez() throws Exception {
		cruce("dar de baja y dar de alta, a la vez", () -> {
			Alumno a = persona();
			List<Integer> estados = aLaVez(baja(a), alta(a));
			return veredicto(sinErrores(estados) && coherente(a), estados, actividad(a));
		});
		cruce("dar de baja y activar una disciplina, a la vez", () -> {
			Alumno a = persona();
			List<Integer> estados = aLaVez(baja(a), activarKickboxing(a));
			return veredicto(sinErrores(estados) && coherente(a), estados, actividad(a));
		});
		cruce("dar de baja y editar la ficha, a la vez", () -> {
			Alumno a = persona();
			List<Integer> estados = aLaVez(baja(a), editar(a));
			return veredicto(estados.equals(List.of(200, 200)) && nombre(a).equals("NUEVO"), estados, nombre(a));
		});
		cruce("dar de baja e inscribir en una convocatoria, a la vez", () -> {
			Alumno a = persona();
			long convocatoria = convocatoria();
			List<Integer> estados = aLaVez(baja(a), inscribir(convocatoria, a));
			return veredicto(sinErrores(estados) && coherente(a), estados, actividad(a), inscripciones(a, convocatoria));
		});
		cruce("dar de baja y eliminar la disciplina, a la vez", () -> {
			Alumno a = persona();
			List<Integer> estados = aLaVez(baja(a), eliminarDisciplina(a, "KICKBOXING"));
			return veredicto(sinErrores(estados) && coherente(a), estados, actividad(a));
		});
		cruce("dar de baja y eliminar al alumno, a la vez", () -> {
			Alumno a = persona();
			List<Integer> estados = aLaVez(baja(a), eliminar(a));
			return veredicto(sinErrores(estados) && !existe("alumno", a.id()), estados);
		});
		cruce("dar de baja y anonimizar, a la vez", () -> {
			Alumno a = persona();
			List<Integer> estados = aLaVez(baja(a), anonimizar(a));
			return veredicto(sinErrores(estados) && estadoDe(a).equals("anonimizado"), estados, estadoDe(a));
		});
	}

	// ------------------------------------------------------------------ una inscripción que borra otra persona

	/** La operación espera al alumno con sus disciplinas ya bloqueadas; mientras, otra persona borra su inscripción. */
	@Test
	void cambiarLaActividadDespuesDeBorrarSuInscripcion() throws Exception {
		for (Map.Entry<String, Operacion> cambio : cambiosDeActividad().entrySet()) {
			for (boolean entera : List.of(true, false)) {
				cruce(nombreDe(entera) + ", antes que " + cambio.getKey(), () -> {
					Alumno a = persona();
					Examen examen = examen(a);
					MockHttpServletRequestBuilder peticion = cambio.getValue().sobre(a);
					try (Cruce cruce = new Cruce("alumno", a.id())) {
						Future<Integer> cambiar = cruce.lanzar(peticion);
						Future<Integer> borrar = cruce.lanzarSinEsperar(borrarInscripcion(examen, entera));
						esperarSinInscripcion(examen);
						cruce.soltar();
						List<Integer> estados = List.of(resultado(cambiar), resultado(borrar));
						return cruce.resultado(estados.equals(List.of(200, 204)) && coherente(a), estados, actividad(a));
					}
				});
			}
		}
	}

	@Test
	void cambiarLaActividadYBorrarSuInscripcion_aLaVez() throws Exception {
		for (Map.Entry<String, Operacion> cambio : cambiosDeActividad().entrySet()) {
			for (boolean entera : List.of(true, false)) {
				cruce(nombreDe(entera) + " y " + cambio.getKey() + ", a la vez", () -> {
					Alumno a = persona();
					Examen examen = examen(a);
					MockHttpServletRequestBuilder peticion = cambio.getValue().sobre(a);
					List<Integer> estados = aLaVez(peticion, borrarInscripcion(examen, entera));
					return veredicto(estados.equals(List.of(200, 204)) && coherente(a)
							&& !existe("alumno_convocatoria", examen.inscripcion()), estados, actividad(a));
				});
			}
		}
	}

	private Map<String, Operacion> cambiosDeActividad() {
		Map<String, Operacion> cambios = new LinkedHashMap<>();
		cambios.put("dar de baja", FichaSinPisarIntegrationTest::baja);
		cambios.put("dar de alta", a -> {
			deBaja(a);
			return alta(a);
		});
		cambios.put("activar una disciplina", this::activarKickboxing);
		cambios.put("finalizar su preinscripción", a -> finalizar(a, e.tA));
		return cambios;
	}

	private static String nombreDe(boolean entera) {
		return entera ? "borrar la convocatoria" : "quitar de la convocatoria";
	}

	private static MockHttpServletRequestBuilder borrarInscripcion(Examen examen, boolean entera) {
		return entera ? delete("/api/convocatorias/" + examen.convocatoria()) : quitar(examen);
	}

	private void esperarSinInscripcion(Examen examen) throws InterruptedException {
		long limite = System.nanoTime() + TimeUnit.SECONDS.toNanos(30);
		while (existe("alumno_convocatoria", examen.inscripcion())) {
			assertTrue(System.nanoTime() < limite, "la inscripción no se borró");
			Thread.sleep(5);
		}
	}

	// ------------------------------------------------------------------ dos personas en la misma ficha

	@Test
	void editarLaFichaYOtraOperacion_aLaVez() throws Exception {
		cruce("editar la ficha y anonimizar, a la vez", () -> {
			Alumno a = persona();
			List<Integer> estados = aLaVez(editar(a), anonimizar(a));
			return veredicto(estados.get(1) == 200 && sinErrores(estados) && estadoDe(a).equals("anonimizado"), estados,
					estadoDe(a));
		});
		cruce("editar la ficha y quitar la foto, a la vez", () -> {
			Alumno a = persona();
			foto(a);
			List<Integer> estados = aLaVez(editar(a), delete("/api/alumnos/" + a.id() + "/imagen"));
			return veredicto(estados.equals(List.of(200, 200)) && editadaYSinFoto(a), estados, nombre(a));
		});
		cruce("editar la ficha y completar el reto diario, a la vez", () -> {
			Alumno a = persona();
			List<Integer> estados = aLaVez(editar(a), completarReto(a));
			Object racha = fila("alumno", a.id()).get("racha_reto_diario");
			return veredicto(estados.equals(List.of(200, 200)) && nombre(a).equals("NUEVO") && Integer.valueOf(1).equals(racha),
					estados, nombre(a), racha);
		});
		cruce("editar la ficha y eliminar una disciplina, a la vez", () -> {
			Alumno a = persona();
			List<Integer> estados = aLaVez(editar(a), eliminarDisciplina(a, "KICKBOXING"));
			return veredicto(estados.equals(List.of(200, 204)) && nombre(a).equals("NUEVO"), estados, nombre(a));
		});
	}

	@Test
	void editarLaFichaDespuesDeQuitarLaFoto() throws Exception {
		cruce("quitar la foto, antes que editar la ficha", () -> {
			Alumno a = persona();
			foto(a);
			try (Cruce cruce = new Cruce("alumno", a.id())) {
				Future<Integer> quitar = cruce.lanzar(delete("/api/alumnos/" + a.id() + "/imagen"));
				Future<Integer> editar = cruce.lanzar(editar(a));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(quitar), resultado(editar));
				return cruce.resultado(estados.equals(List.of(200, 200)) && editadaYSinFoto(a), estados, nombre(a));
			}
		});
	}

	/** Open-in-view: la sesión de la petición ya tenía la ficha, con su foto y su documento, cuando otra persona los cambia. */
	@Test
	void conUnaCopiaViejaEnLaSesion_seGuardaSobreLoUltimo() throws Exception {
		Alumno a = persona();
		foto(a);
		long documento = documento(a);
		enSesionDePeticion(sesion -> {
			com.taemoi.project.entities.Alumno vieja = sesion.find(com.taemoi.project.entities.Alumno.class, a.id());
			assertEquals(1, vieja.getDocumentos().size());
			assertEquals(2, vieja.getDeportes().size());
			Object foto = fila("alumno", a.id()).get("foto_alumno_id");
			jdbc.update("UPDATE alumno SET telefono2 = '622222222', foto_alumno_id = NULL WHERE id = ?", a.id());
			jdbc.update("DELETE FROM imagen WHERE id = ?", foto);
			jdbc.update("DELETE FROM documento WHERE id = ?", documento);
			jdbc.update("DELETE FROM alumno_deporte WHERE id = ?", a.kickboxing());
			assertEquals(200, estado(put("/api/alumnos/" + a.id() + "/observaciones").contentType(MediaType.APPLICATION_JSON)
					.content("{\"observaciones\":\"Nota nueva\"}")));
		});
		Map<String, Object> ficha = fila("alumno", a.id());
		assertEquals("Nota nueva", ficha.get("observaciones"));
		assertEquals("622222222", ficha.get("telefono2"));
		assertNull(ficha.get("foto_alumno_id"));
	}

	/** La sesión lo tiene todo cargado y en la base no ha cambiado nada: releer no borra ni escribe ninguna fila. */
	@Test
	void releerConTodoCargado_noBorraNiEscribeNada() throws Exception {
		Alumno a = conTodo();
		Map<String, Object> antes = todoConFicheros(a);
		Statistics estadisticas = emf.unwrap(SessionFactory.class).getStatistics();
		estadisticas.setStatisticsEnabled(true);
		try {
			enSesionDePeticion(sesion -> {
				com.taemoi.project.entities.Alumno ficha = cargarTodo(sesion, a);
				estadisticas.clear();
				com.taemoi.project.entities.Alumno releida = transaccion
						.execute(t -> FichaBloqueada.paraEditarConDisciplinas(alumnos, a.id()).orElseThrow());
				assertSame(ficha, releida, "quien ya tenía la ficha en la petición ve la releída");
				assertEquals(List.of(0L, 0L, 0L, 0L, 0L, 0L),
						List.of(estadisticas.getEntityInsertCount(), estadisticas.getEntityUpdateCount(),
								estadisticas.getEntityDeleteCount(), estadisticas.getCollectionUpdateCount(),
								estadisticas.getCollectionRemoveCount(), estadisticas.getCollectionRecreateCount()));
				assertEquals("foto, 2 documentos, 2 disciplinas, 2 inscripciones", contenido(releida));
			});
		} finally {
			estadisticas.setStatisticsEnabled(false);
		}
		assertEquals(antes, todoConFicheros(a));
	}

	/** Otra persona borra una fila de cada: la sesión se queda con las que hay, y guardar no borra ninguna más. */
	@Test
	void releerConTodoCargado_sueltaSoloLoQueBorroOtraPersona() throws Exception {
		for (Map.Entry<String, Operacion> operacion : operacionesConLaFicha().entrySet()) {
			Alumno a = conTodo();
			MockHttpServletRequestBuilder peticion = operacion.getValue().sobre(a);
			enSesionDePeticion(sesion -> {
				com.taemoi.project.entities.Alumno ficha = cargarTodo(sesion, a);
				jdbc.update("DELETE FROM documento WHERE alumno_id = ? ORDER BY id LIMIT 1", a.id());
				jdbc.update("DELETE FROM alumno_convocatoria WHERE alumno_id = ? ORDER BY id LIMIT 1", a.id());
				assertEquals(2, estado(peticion) / 100, operacion.getKey());
				assertEquals("foto, 1 documentos, 2 disciplinas, 1 inscripciones", contenido(ficha), operacion.getKey());
			});
			assertEquals(List.of(1, 2, 1), List.of(filasDe("documento", a), filasDe("alumno_deporte", a),
					filasDe("alumno_convocatoria", a)), operacion.getKey());
			assertTrue(existe("imagen", ((Number) fila("alumno", a.id()).get("foto_alumno_id")).longValue()),
					operacion.getKey());
		}
	}

	/** Lo que la propia petición cambió y aún no había guardado (el importador marca la principal) no se pierde al releer. */
	@Test
	void releerDespuesDeCambiarUnaDisciplina_noPierdeElCambio() throws Exception {
		Alumno a = conTodo();
		enSesionDePeticion(sesion -> {
			cargarTodo(sesion, a);
			transaccion.executeWithoutResult(t -> {
				sesion.find(AlumnoDeporte.class, a.kickboxing()).setNumeroLicencia(77);
				FichaBloqueada.paraEditar(alumnos, a.id());
			});
		});
		assertEquals(77, fila("alumno_deporte", a.kickboxing()).get("numero_licencia"));
	}

	private Map<String, Operacion> operacionesConLaFicha() {
		Map<String, Operacion> operaciones = cambiosDeActividad();
		operaciones.put("guardar las observaciones", a -> cuerpoJson(put("/api/alumnos/" + a.id() + "/observaciones"),
				"{\"observaciones\":\"Nota nueva\"}"));
		operaciones.put("guardar la salud",
				a -> cuerpoJson(put("/api/alumnos/" + a.id() + "/salud"), "{\"alergias\":\"polen\"}"));
		operaciones.put("editar la ficha", this::editar);
		operaciones.put("asignar un turno", a -> asignarTurno(a, e.tA));
		operaciones.put("añadir un tutor", FichaSinPisarIntegrationTest::anadirTutor);
		return operaciones;
	}

	/** Con foto, dos documentos, dos disciplinas y dos inscripciones. */
	private Alumno conTodo() throws Exception {
		Alumno a = persona();
		foto(a);
		documento(a);
		documento(a);
		examen(a);
		examen(a, "2027-07-01");
		return a;
	}

	private static com.taemoi.project.entities.Alumno cargarTodo(EntityManager sesion, Alumno a) {
		com.taemoi.project.entities.Alumno ficha = sesion.find(com.taemoi.project.entities.Alumno.class, a.id());
		assertEquals("foto, 2 documentos, 2 disciplinas, 2 inscripciones", contenido(ficha));
		return ficha;
	}

	private static String contenido(com.taemoi.project.entities.Alumno ficha) {
		return (ficha.getFotoAlumno() == null ? "sin foto, " : "foto, ") + ficha.getDocumentos().size() + " documentos, "
				+ ficha.getDeportes().size() + " disciplinas, "
				+ ficha.getDeportes().stream().mapToInt(d -> d.getConvocatorias().size()).sum() + " inscripciones";
	}

	private Map<String, Object> todoConFicheros(Alumno a) {
		Map<String, Object> todo = todoLoDe(a);
		todo.put("documento", jdbc.queryForList("SELECT * FROM documento WHERE alumno_id = ? ORDER BY id", a.id()));
		todo.put("imagen", fila("imagen", ((Number) fila("alumno", a.id()).get("foto_alumno_id")).longValue()));
		return todo;
	}

	private int filasDe(String tabla, Alumno a) {
		return cuenta("SELECT COUNT(*) FROM " + tabla + " WHERE alumno_id = ?", a.id());
	}

	// ------------------------------------------------------------------ turnos y grupos

	/** La petición de añadir ya había leído el grupo cuando finalizar la solicitud añade al mismo alumno. */
	@Test
	void anadirAUnGrupoDespuesDeFinalizarSuPreinscripcion() throws Exception {
		anadirDespuesDeFinalizar("añadir a un grupo", a -> post("/api/grupos/" + e.gA + "/alumnos/" + a.id()), 400);
		anadirDespuesDeFinalizar("añadir a varios a un grupo", a -> aGrupo(e.gA, a.id()), 200);
	}

	private void anadirDespuesDeFinalizar(String operacion, Operacion peticion, int esperado) throws Exception {
		cruce("finalizar su preinscripción, antes que " + operacion, () -> {
			Alumno a = persona();
			MockHttpServletRequestBuilder finalizar = finalizar(a, e.tA);
			try (Cruce cruce = new Cruce("alumno", a.id())) {
				Future<Integer> primera = cruce.lanzar(finalizar);
				Future<Integer> segunda = cruce.lanzar(peticion.sobre(a));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(primera), resultado(segunda));
				int vinculos = cuenta("SELECT COUNT(*) FROM alumno_grupo WHERE alumno_id = ? AND grupo_id = ?", a.id(), e.gA);
				return cruce.resultado(estados.equals(List.of(200, esperado)) && vinculos == 1, estados, vinculos);
			}
		});
	}

	@Test
	void turnosYGrupos_aLaVez() throws Exception {
		cruce("asignar dos turnos del mismo alumno, a la vez", () -> {
			Alumno a = persona();
			List<Integer> estados = aLaVez(asignarTurno(a, e.tA), asignarTurno(a, e.tB));
			int turnos = cuenta("SELECT COUNT(*) FROM alumno_turno WHERE alumno_id = ?", a.id());
			return veredicto(estados.equals(List.of(200, 200)) && turnos == 2, estados, turnos);
		});
		cruce("añadir a los mismos a dos grupos, en orden contrario, a la vez", () -> {
			long uno = alumno().id();
			long dos = alumno().id();
			List<Integer> estados = aLaVez(aGrupo(e.gA, uno, dos), aGrupo(e.gB, dos, uno));
			int vinculos = cuenta("SELECT COUNT(*) FROM alumno_grupo WHERE alumno_id IN (?, ?)", uno, dos);
			return veredicto(estados.equals(List.of(200, 200)) && vinculos == 4, estados, vinculos);
		});
		cruce("añadir a un grupo y finalizar su preinscripción, a la vez", () -> {
			Alumno a = persona();
			List<Integer> estados = aLaVez(post("/api/grupos/" + e.gA + "/alumnos/" + a.id()), finalizar(a, e.tA));
			return veredicto(sinErrores(estados) && cuenta(
					"SELECT COUNT(*) FROM alumno_grupo WHERE alumno_id = ? AND grupo_id = ?", a.id(), e.gA) == 1, estados);
		});
		cruce("asignar un turno y finalizar su preinscripción, a la vez", () -> {
			Alumno a = persona();
			List<Integer> estados = aLaVez(asignarTurno(a, otroTurnoDeA), finalizar(a, e.tA));
			return veredicto(sinErrores(estados), estados);
		});
	}

	// ------------------------------------------------------------------ solo se escriben las columnas cambiadas

	@Test
	void cuentasEventosYGrupos_soloEscribenLoCambiado() throws Exception {
		long cuenta = e.cuenta(usuarios, "dinamica" + UUID.randomUUID().toString().substring(0, 6));
		jdbc.update("INSERT INTO evento (titulo, descripcion, visible, organizacion_id) VALUES ('Evento', 'Antes', 1, ?)",
				e.org);
		long evento = jdbc.queryForObject("SELECT MAX(id) FROM evento WHERE organizacion_id = ?", Long.class, e.org);
		enSesionDePeticion(sesion -> {
			Usuario u = usuarios.findById(cuenta).orElseThrow();
			Evento ev = eventos.findById(evento).orElseThrow();
			Grupo g = grupos.findById(e.gC).orElseThrow();
			jdbc.update("UPDATE usuario SET contrasena = 'otra-Password-456' WHERE id = ?", cuenta);
			jdbc.update("UPDATE evento SET descripcion = 'Después' WHERE id = ?", evento);
			jdbc.update("UPDATE grupo SET rango_edad_min = 7 WHERE id = ?", e.gC);
			u.setNombre("Nueva");
			usuarios.save(u);
			ev.setTitulo("Nuevo");
			eventos.save(ev);
			g.setRangoEdadMax(99);
			grupos.save(g);
		});
		Map<String, Object> usuario = fila("usuario", cuenta);
		assertEquals(List.of("Nueva", "otra-Password-456"), List.of(usuario.get("nombre"), usuario.get("contrasena")));
		Map<String, Object> guardado = fila("evento", evento);
		assertEquals(List.of("Nuevo", "Después"), List.of(guardado.get("titulo"), guardado.get("descripcion")));
		Map<String, Object> grupo = fila("grupo", e.gC);
		assertEquals(99, grupo.get("rango_edad_max"));
		assertEquals(7, grupo.get("rango_edad_min"));
	}

	// ------------------------------------------------------------------ cruces con anonimizar

	private interface Operacion {
		MockHttpServletRequestBuilder sobre(Alumno alumno) throws Exception;
	}

	/** Anonimizar llega antes a la ficha; la otra petición ya la leyó, o espera a leerla: 409 y nada vuelve. */
	private void anonimizarAntesQue(String operacion, Operacion peticion) throws Exception {
		cruce("anonimizar, antes que " + operacion, () -> {
			Alumno a = persona();
			MockHttpServletRequestBuilder otra = peticion.sobre(a);
			try (Cruce cruce = new Cruce("alumno", a.id())) {
				Future<Integer> anonimizar = cruce.lanzar(anonimizar(a));
				Future<Integer> escribir = cruce.lanzar(otra);
				cruce.soltar();
				List<Integer> estados = List.of(resultado(anonimizar), resultado(escribir));
				return cruce.resultado(estados.equals(List.of(200, 409)) && estadoDe(a).equals("anonimizado"), estados,
						estadoDe(a));
			}
		});
	}

	private void anonimizarDespuesDe(String operacion, Operacion peticion) throws Exception {
		cruce("anonimizar, después de " + operacion, () -> {
			Alumno a = persona();
			MockHttpServletRequestBuilder otra = peticion.sobre(a);
			try (Cruce cruce = new Cruce("alumno", a.id())) {
				Future<Integer> escribir = cruce.lanzar(otra);
				Future<Integer> anonimizar = cruce.lanzar(anonimizar(a));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(escribir), resultado(anonimizar));
				return cruce.resultado(estados.get(0) / 100 == 2 && estados.get(1) == 200
						&& estadoDe(a).equals("anonimizado"), estados, estadoDe(a));
			}
		});
	}

	/** {@link #repetir} y, además, los interbloqueos que contó InnoDB mientras tanto. */
	private void cruce(String nombre, Callable<String> vuelta) throws Exception {
		long antes = interbloqueos();
		repetir(nombre, vuelta);
		System.out.println("INTERBLOQUEOS | " + nombre + " | " + (interbloqueos() - antes));
	}

	private static long interbloqueos() throws SQLException {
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
	private Alumno persona() {
		Alumno a = alumno();
		jdbc.update("""
				UPDATE alumno SET nombre = 'LUCIA', apellidos = 'FICTICIA', nif = ?, email = ?, telefono2 = '611111111',
				  observaciones = 'Nota' WHERE id = ?""", nif(a), correo(a), a.id());
		return a;
	}

	private static String nif(Alumno a) {
		return String.format("%08dZ", a.id());
	}

	private static String correo(Alumno a) {
		return "lucia-" + a.id() + "@example.test";
	}

	private void deBaja(Alumno a) {
		jdbc.update("UPDATE alumno SET activo = 0, fecha_baja = '2026-01-01' WHERE id = ?", a.id());
		jdbc.update("UPDATE alumno_deporte SET activo = 0, fecha_baja = '2026-01-01' WHERE alumno_id = ?", a.id());
	}

	private void enElGrupoA(Alumno a) {
		jdbc.update("INSERT INTO alumno_grupo (grupo_id, alumno_id) VALUES (?, ?)", e.gA, a.id());
		e.enTurno(e.tA, a.id());
	}

	private void foto(Alumno a) {
		String nombre = "it-" + UUID.randomUUID() + ".jpg";
		jdbc.update("INSERT INTO imagen (nombre, ruta, tipo, url, organizacion_id) VALUES (?, ?, 'image/jpeg', ?, ?)", nombre,
				"org-" + e.org + "/alumnos/" + nombre, "/imagenes/org-" + e.org + "/alumnos/" + nombre, e.org);
		jdbc.update("UPDATE alumno SET foto_alumno_id = (SELECT id FROM imagen WHERE nombre = ?) WHERE id = ?", nombre,
				a.id());
	}

	private long documento(Alumno a) {
		String nombre = "it-" + UUID.randomUUID() + ".pdf";
		String ruta = "org-" + e.org + "/alumnos/" + a.id() + "/" + nombre;
		jdbc.update("INSERT INTO documento (nombre, tipo, url, ruta, alumno_id, organizacion_id) VALUES (?, "
				+ "'application/pdf', ?, ?, ?, ?)", nombre, "/documentos/" + ruta, ruta, a.id(), e.org);
		return jdbc.queryForObject("SELECT id FROM documento WHERE nombre = ?", Long.class, nombre);
	}

	private static byte[] png() throws IOException {
		ByteArrayOutputStream salida = new ByteArrayOutputStream();
		ImageIO.write(new BufferedImage(40, 40, BufferedImage.TYPE_INT_RGB), "png", salida);
		return salida.toByteArray();
	}

	private static Path directorioTemporal() {
		try {
			return Files.createTempDirectory("it-ficha-sin-pisar");
		} catch (IOException ex) {
			throw new IllegalStateException(ex);
		}
	}

	private static long ficheros(String carpeta) throws IOException {
		Path raiz = FICHEROS.resolve(carpeta);
		if (!Files.exists(raiz)) {
			return 0;
		}
		try (Stream<Path> todo = Files.walk(raiz)) {
			return todo.filter(Files::isRegularFile).count();
		}
	}

	// ------------------------------------------------------------------ peticiones

	private static MockHttpServletRequestBuilder anonimizar(Alumno a) {
		return post("/api/alumnos/" + a.id() + "/anonimizar");
	}

	private static MockHttpServletRequestBuilder baja(Alumno a) {
		return put("/api/alumnos/" + a.id() + "/baja");
	}

	private static MockHttpServletRequestBuilder alta(Alumno a) {
		return put("/api/alumnos/" + a.id() + "/alta");
	}

	/** Deja KICKBOXING inactivo y devuelve la petición que lo activa. */
	private MockHttpServletRequestBuilder activarKickboxing(Alumno a) {
		jdbc.update("UPDATE alumno_deporte SET activo = 0 WHERE id = ?", a.kickboxing());
		return put("/api/alumnos/" + a.id() + "/deportes/KICKBOXING/activar");
	}

	/** Solo lo completa una cuenta vinculada al alumno: aquí, la de la propietaria. */
	private MockHttpServletRequestBuilder completarReto(Alumno a) {
		jdbc.update("""
				INSERT INTO usuario_alumno (usuario_id, alumno_id, organizacion_id, relacion, origen)
				SELECT m.usuario_id, ?, m.organizacion_id, 'TUTOR', 'MANUAL' FROM membresia m
				WHERE m.organizacion_id = ? AND m.rol = 'PROPIETARIO'""", a.id(), e.org);
		return put("/api/alumnos/" + a.id() + "/reto-diario/completar");
	}

	private MockHttpServletRequestBuilder editar(Alumno a) {
		return editar(a, null);
	}

	/** Cambia el nombre de la ficha; lo demás, como estaba. */
	private MockHttpServletRequestBuilder editar(Alumno a, MockMultipartFile foto) {
		var peticion = multipart(HttpMethod.PUT, "/api/alumnos/" + a.id());
		if (foto != null) {
			peticion.file(foto);
		}
		return peticion.param("alumnoEditado", """
				{"nombre":"NUEVO","apellidos":"FICTICIA","fechaNacimiento":"2010-01-01","direccion":"Calle 1","nif":"%s",
				 "email":"%s","telefono":"600000000","telefono2":"611111111","autorizacionWeb":true,"tipoTarifa":"INFANTIL",
				 "fechaAlta":"2020-09-01"}""".formatted(nif(a), correo(a)));
	}

	private static MockHttpServletRequestBuilder cuerpoJson(MockHttpServletRequestBuilder peticion, String cuerpo) {
		return peticion.contentType(MediaType.APPLICATION_JSON).content(cuerpo);
	}

	private static MockHttpServletRequestBuilder anadirTutor(Alumno a) {
		return cuerpoJson(post("/api/alumnos/" + a.id() + "/tutores"), DATOS_TUTOR);
	}

	/** Le pone un tutor y devuelve su ruta. */
	private String rutaDelTutor(Alumno a) {
		jdbc.update("""
				INSERT INTO tutor (alumno_id, nombre, parentesco, telefono, responsable_legal, orden, organizacion_id)
				VALUES (?, 'Tutor Ficticio', 'OTRO', '600111000', 0, 1, ?)""", a.id(), e.org);
		return "/api/alumnos/" + a.id() + "/tutores/"
				+ jdbc.queryForObject("SELECT MAX(id) FROM tutor WHERE alumno_id = ?", Long.class, a.id());
	}

	/** Lo deja sin KICKBOXING y devuelve la petición que se la añade. */
	private MockHttpServletRequestBuilder anadirKickboxing(Alumno a) {
		jdbc.update("DELETE FROM alumno_deporte WHERE id = ?", a.kickboxing());
		return cuerpoJson(post("/api/alumnos/" + a.id() + "/deportes"), "{\"deporte\":\"KICKBOXING\"}");
	}

	private static MockHttpServletRequestBuilder desactivarKickboxing(Alumno a) {
		return put("/api/alumnos/" + a.id() + "/deportes/KICKBOXING/desactivar");
	}

	private static MockHttpServletRequestBuilder cambiarGrado(Alumno a) {
		return cuerpoJson(put("/api/alumnos/" + a.id() + "/deportes/TAEKWONDO/grado"), "{\"nuevoGrado\":\"ROJO\"}");
	}

	private static MockHttpServletRequestBuilder subirDocumento(Alumno a) {
		return multipart("/api/alumnos/" + a.id() + "/documentos")
				.file(new MockMultipartFile("archivo", "informe.pdf", "application/pdf", "%PDF-1.4".getBytes()));
	}

	private static MockHttpServletRequestBuilder asignarTurno(Alumno a, long turno) {
		return post("/api/alumnos/" + a.id() + "/turnos/" + turno);
	}

	private static MockHttpServletRequestBuilder aGrupo(long grupo, Long... alumnos) {
		return post("/api/grupos/" + grupo + "/alumnos").contentType(MediaType.APPLICATION_JSON)
				.content(List.of(alumnos).toString());
	}

	private static MockHttpServletRequestBuilder cobrar(Examen examen, String desde) {
		return desde.equals("la convocatoria") ? pagar(examen) : pagar(examen.cargo());
	}

	private static MockHttpServletRequestBuilder revertir(long cargo) {
		return put("/api/productos-alumno/" + cargo).contentType(MediaType.APPLICATION_JSON).content("{\"pagado\":false}");
	}

	/** Una solicitud suya, pendiente, en el turno indicado, que se vincula a su ficha. */
	private MockHttpServletRequestBuilder finalizar(Alumno a, long turno) {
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

	private String nombre(Alumno a) {
		return (String) fila("alumno", a.id()).get("nombre");
	}

	private boolean derecho(Alumno a) {
		return Boolean.TRUE.equals(fila("alumno", a.id()).get("tiene_derecho_examen"));
	}

	private boolean editadaYSinFoto(Alumno a) {
		return nombre(a).equals("NUEVO") && fila("alumno", a.id()).get("foto_alumno_id") == null;
	}

	private boolean conservaAmbos(Alumno a, Examen examen, List<Integer> estados) {
		return estados.equals(List.of(200, 200)) && nombre(a).equals("NUEVO") && derecho(a)
				&& dinero(examen.cargo()).equals("pagado");
	}

	/** {@code anonimizado} si no queda ningún dato suyo ni vínculo con él; si no, lo que volvió. */
	private String estadoDe(Alumno a) {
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

	private int disciplinasActivas(Alumno a) {
		return cuenta("SELECT COUNT(*) FROM alumno_deporte WHERE alumno_id = ? AND activo = 1", a.id());
	}

	private String actividad(Alumno a) {
		return existe("alumno", a.id()) ? "activo=" + fila("alumno", a.id()).get("activo") + ", disciplinas activas="
				+ disciplinasActivas(a) : "eliminado";
	}

	/** De baja sin disciplinas activas, o de alta con alguna. */
	private boolean coherente(Alumno a) {
		return !existe("alumno", a.id())
				|| Boolean.TRUE.equals(fila("alumno", a.id()).get("activo")) == (disciplinasActivas(a) > 0);
	}

	/** Todo salió bien o se rechazó con un 400, 404 o 409, sin ningún 500. */
	private static boolean sinErrores(List<Integer> estados) {
		return estados.stream().allMatch(estado -> estado < 500);
	}
}
