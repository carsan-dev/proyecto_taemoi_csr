package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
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
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Future;
import java.util.stream.Stream;

import javax.imageio.ImageIO;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.support.TransactionTemplate;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.dtos.AlumnoDTO;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.services.AlumnoService;

/**
 * Ediciones simultáneas, pieza 4: la ficha y su foto se guardan enviando también lo que la pantalla leyó
 * ({@code alumnoLeido}). Solo se escribe lo que la persona cambió; si otra cambió ese mismo dato, 409 y no se guarda nada.
 * Peticiones HTTP contra MySQL y ficheros de verdad. Datos inventados.
 */
class FichaConLoLeidoIntegrationTest extends CrucesDeFicha {

	private static final Path FICHEROS = directorioTemporal();
	/** Los campos que el panel envía en las dos partes, y ninguno más. */
	private static final List<String> DEL_PANEL = List.of("nombre", "apellidos", "direccion", "fechaNacimiento", "nif",
			"email", "telefono", "telefono2", "responsableLegalNombre", "responsableLegalNif", "autorizacionWeb", "fechaBaja",
			"observaciones", "tipoTarifa", "cuantiaTarifa", "rolFamiliar", "grupoFamiliar", "fechaAlta", "fechaAltaInicial");
	/** Los demás que acepta la edición. */
	private static final List<String> OTROS = List.of("genero", "localidad", "codigoPostal", "tieneDiscapacidad");
	private static final String COLETILLA = " de este alumno mientras lo tenías abierto. No se ha guardado nada: copia lo que "
			+ "hayas escrito y recarga la página.";

	@Autowired ObjectMapper json;
	@Autowired TransactionTemplate transaccion;
	@Autowired AlumnoService alumnoService;
	@Autowired AlumnoRepository alumnos;

	@DynamicPropertySource
	static void carpetas(DynamicPropertyRegistry registro) {
		for (String sistema : List.of("linux", "windows")) {
			registro.add("app.imagenes.directorio." + sistema, () -> FICHEROS.resolve("imagenes") + "/");
			registro.add("app.documentos.directorio." + sistema, () -> FICHEROS.resolve("documentos") + "/");
		}
	}

	// ------------------------------------------------------------------ caso B

	/** Ana sube una foto con la ficha que leyó antes de que Berta cambiara el email, diera la baja y retirara el permiso. */
	@Test
	void subirUnaFotoDesdeUnaPantallaVieja_noDeshaceLaFicha() throws Exception {
		Alumno a = persona();
		long familia = familia(a);
		Map<String, Object> leido = pantalla(a);
		String emailNuevo = "nuevo-" + a.id() + "@example.test";

		assertEquals(200, guardar(a, leido, con(leido, "email", emailNuevo)));
		assertEquals(200, estado(baja(a)));
		assertEquals(2, estado(cuerpoJson(post("/api/alumnos/" + a.id() + "/consentimientos"),
				"{\"tipo\":\"USO_IMAGEN\",\"otorgado\":false}")) / 100);
		Map<String, Object> ficha = fila("alumno", a.id());
		int consentimientos = consentimientos(a);
		assertEquals(emailNuevo, fila("usuario", familia).get("email"));
		assertNotNull(ficha.get("fecha_baja"));

		assertEquals(200, estado(ficha(a, leido, leido, png())));

		assertSoloCambia(ficha, a, "foto_alumno_id");
		assertNotNull(fila("alumno", a.id()).get("foto_alumno_id"));
		assertEquals(emailNuevo, fila("usuario", familia).get("email"), "ni el email de acceso");
		assertEquals(consentimientos, consentimientos(a), "ningún consentimiento que nadie dio");
	}

	// ------------------------------------------------------------------ un dato, dos personas

	@Test
	void camposDistintos_seGuardanAmbos() throws Exception {
		Alumno a = persona();
		Map<String, Object> leido = pantalla(a);

		assertEquals(200, guardar(a, leido, con(leido, "telefono", "655000001")));
		assertEquals(200, guardar(a, leido, con(leido, "direccion", "Calle Nueva 2")));

		Map<String, Object> ficha = fila("alumno", a.id());
		assertEquals("655000001", ficha.get("telefono"));
		assertEquals("Calle Nueva 2", ficha.get("direccion"));
	}

	@Test
	void elMismoCampo_409_yNoSeGuardaNada_niLaFoto() throws Exception {
		Alumno a = conFoto();
		Map<String, Object> leido = pantalla(a);
		assertEquals(200, guardar(a, leido, con(leido, "telefono", "655000001")));
		Map<String, Object> ficha = fila("alumno", a.id());
		List<String> ficheros = ficheros();

		MvcResult r = peticion(ficha(a, leido, con(con(leido, "telefono", "655000002"), "direccion", "Calle Nueva 2"), png()));

		assertConflicto(r, "Otra persona ha cambiado el teléfono" + COLETILLA, "telefono");
		assertFalse(cuerpo(r).contains("655000001"), "nunca el valor");
		assertEquals(ficha, fila("alumno", a.id()));
		assertEquals(ficheros, ficheros(), "la foto de antes sigue y la nueva no queda suelta");
	}

	@Test
	void variosCampos_elMensajeLosEnumera() throws Exception {
		Alumno a = persona();
		Map<String, Object> leido = pantalla(a);
		assertEquals(200, guardar(a, leido,
				con(con(con(leido, "telefono", "655000001"), "direccion", "Calle Uno"), "nombre", "UNA")));

		MvcResult r = peticion(ficha(a, leido,
				con(con(con(leido, "telefono", "655000002"), "direccion", "Calle Dos"), "nombre", "OTRA"), null));

		assertConflicto(r, "Otra persona ha cambiado el nombre, la dirección y el teléfono" + COLETILLA, "nombre", "direccion",
				"telefono");
	}

	/** Cada dato por separado: cambiarlo solo escribe ese dato, y con otro cambio entre medias da 409 con su nombre. */
	@Test
	void cadaDato_seGuardaSolo_yAvisaPorSuNombre() throws Exception {
		Map<String, List<String>> datos = new LinkedHashMap<>();
		datos.put("nombre", List.of("nombre", "ANA", "BERTA"));
		datos.put("apellidos", List.of("apellidos", "UNO", "DOS"));
		datos.put("fechaNacimiento", List.of("fecha_nacimiento", "2011-02-03", "2012-03-04"));
		datos.put("nif", List.of("nif", "%08dA", "%08dB"));
		datos.put("direccion", List.of("direccion", "Calle Uno", "Calle Dos"));
		datos.put("email", List.of("email", "uno-%d@example.test", "dos-%d@example.test"));
		datos.put("telefono", List.of("telefono", "655000001", "655000002"));
		datos.put("telefono2", List.of("telefono2", "655000001", "655000002"));
		datos.put("genero", List.of("genero", "FEMENINO", "MASCULINO"));
		datos.put("localidad", List.of("localidad", "Uno", "Dos"));
		datos.put("codigoPostal", List.of("codigo_postal", "41001", "41002"));
		datos.put("observaciones", List.of("observaciones", "Una", "Dos"));
		datos.put("fechaAlta", List.of("fecha_alta", "2021-02-03", "2022-03-04"));
		datos.put("fechaAltaInicial", List.of("fecha_alta_inicial", "2021-02-03", "2022-03-04"));
		datos.put("fechaBaja", List.of("fecha_baja", "2024-02-03", "2025-03-04"));
		for (Map.Entry<String, List<String>> dato : datos.entrySet()) {
			String campo = dato.getKey();
			String columna = dato.getValue().get(0);
			Alumno a = persona();
			Map<String, Object> leido = todo(a);
			Map<String, Object> ficha = fila("alumno", a.id());
			String uno = String.format(dato.getValue().get(1), a.id());
			String dos = String.format(dato.getValue().get(2), a.id());

			assertEquals(200, guardar(a, leido, con(leido, campo, uno)), campo);
			assertSoloCambia(ficha, a, columna);
			assertEquals(uno, String.valueOf(fila("alumno", a.id()).get(columna)), campo);
			assertEquals(200, guardar(a, leido, con(leido, campo, uno)), campo + ": repetirlo no es un conflicto");

			MvcResult r = peticion(ficha(a, leido, con(leido, campo, dos), null));
			assertEquals(409, r.getResponse().getStatus(), campo + ": " + cuerpo(r));
			assertEquals(List.of(campo), campos(r));
			assertEquals(uno, String.valueOf(fila("alumno", a.id()).get(columna)), campo);
			assertSoloCambia(ficha, a, columna);
		}
	}

	// ------------------------------------------------------------------ reglas con efectos

	@Test
	void permisoDeImagenSinTocar_ningunConsentimientoNuevo() throws Exception {
		Alumno a = persona();
		Map<String, Object> leido = pantalla(a);
		jdbc.update("UPDATE alumno SET autorizacion_web = 0 WHERE id = ?", a.id());

		assertEquals(200, guardar(a, leido, con(leido, "direccion", "Calle Nueva 2")));

		assertEquals(false, fila("alumno", a.id()).get("autorizacion_web"));
		assertEquals(0, consentimientos(a));
	}

	@Test
	void permisoDeImagenCambiado_unConsentimiento() throws Exception {
		Alumno a = persona();
		Map<String, Object> leido = pantalla(a);

		assertEquals(200, guardar(a, leido, con(leido, "autorizacionWeb", false)));
		assertEquals(200, guardar(a, leido, con(leido, "autorizacionWeb", false)), "el reintento no registra otro");

		assertEquals(false, fila("alumno", a.id()).get("autorizacion_web"));
		assertEquals(1, consentimientos(a));
	}

	@Test
	void emailSinTocar_laCuentaNoCambia_yCambiadoSi() throws Exception {
		Alumno a = persona();
		long familia = familia(a);
		Map<String, Object> leido = pantalla(a);
		String otro = "otro-" + a.id() + "@example.test";
		jdbc.update("UPDATE usuario SET email = ? WHERE id = ?", otro, familia);
		jdbc.update("UPDATE alumno SET email = ? WHERE id = ?", otro, a.id());

		assertEquals(200, guardar(a, leido, con(leido, "nombre", "NUEVO")));
		assertEquals(otro, fila("usuario", familia).get("email"));
		assertEquals(otro, fila("alumno", a.id()).get("email"));

		Map<String, Object> alDia = pantalla(a);
		assertEquals(200, guardar(a, alDia, con(alDia, "email", "nuevo-" + a.id() + "@example.test")));
		assertEquals("nuevo-" + a.id() + "@example.test", fila("usuario", familia).get("email"));
	}

	/** El responsable de sede no cambia el email: sin tocarlo guarda lo demás aunque gestión lo haya cambiado; si no, 403. */
	@Test
	void responsableDeSede_elPermisoDelEmailSoloSiLoCambia() throws Exception {
		long cuenta = e.cuenta(usuarios, "resp" + UUID.randomUUID().toString().substring(0, 6));
		e.responsable(cuenta, e.sA);
		String responsable = e.token(jwtService, usuarios, cuenta);
		Alumno a = persona();
		Map<String, Object> leido = pantalla(a);
		jdbc.update("UPDATE alumno SET email = 'gestion@example.test' WHERE id = ?", a.id());

		assertEquals(200, peticion(ficha(a, leido, con(leido, "telefono", "655000001"), null), responsable).getResponse()
				.getStatus());
		assertEquals("gestion@example.test", fila("alumno", a.id()).get("email"));

		Map<String, Object> alDia = pantalla(a);
		assertEquals(403, peticion(ficha(a, alDia, con(alDia, "email", "suyo@example.test"), null), responsable).getResponse()
				.getStatus());
		assertEquals("gestion@example.test", fila("alumno", a.id()).get("email"));
	}

	@Test
	void laBajaDeOtraPersonaNoSeDeshace_yCambiarlaALaVezAvisa() throws Exception {
		Alumno a = persona();
		Map<String, Object> leido = pantalla(a);
		assertEquals(200, estado(baja(a)));
		Object fechaBaja = fila("alumno", a.id()).get("fecha_baja");

		assertEquals(200, guardar(a, leido, con(leido, "telefono", "655000001")));
		assertEquals(fechaBaja, fila("alumno", a.id()).get("fecha_baja"));

		assertConflicto(peticion(ficha(a, leido, con(leido, "fechaBaja", "2025-01-01"), null)),
				"Otra persona ha cambiado la fecha de baja" + COLETILLA, "fechaBaja");
	}

	/** La discapacidad no viaja con la ficha del panel: no se da por borrada. Quien sí la envía solo la cambia si la toca. */
	@Test
	void discapacidadSinEnviarOSinTocar_noSeBorra() throws Exception {
		Alumno a = persona();
		Map<String, Object> leido = todo(a);
		assertEquals(200, estado(cuerpoJson(put("/api/alumnos/" + a.id() + "/salud"),
				"{\"tieneDiscapacidad\":true,\"discapacidadTipos\":[\"FISICA\"]}")));

		assertEquals(200, guardar(a, pantalla(a), con(pantalla(a), "telefono", "655000001")));
		assertEquals(200, guardar(a, leido, con(leido, "direccion", "Calle Nueva 2")));
		Map<String, Object> alDia = todo(a);
		assertEquals(true, alDia.get("tieneDiscapacidad"));
		assertEquals(200, guardar(a, alDia, con(alDia, "tieneDiscapacidad", null)));
		assertEquals(true, fila("alumno", a.id()).get("tiene_discapacidad"));
		assertEquals(1, conTipos(a));

		assertEquals(200, guardar(a, alDia, con(alDia, "tieneDiscapacidad", false)));
		assertEquals(false, fila("alumno", a.id()).get("tiene_discapacidad"));
		assertEquals(0, conTipos(a));
	}

	// ------------------------------------------------------------------ responsable legal: nombre y NIF juntos

	@Test
	void responsableLegal_elNombreYElNifSeComparanJuntos() throws Exception {
		Alumno a = persona();
		Map<String, Object> vacio = pantalla(a);
		assertEquals(200, guardar(a, vacio,
				con(con(vacio, "responsableLegalNombre", "Tutora Ficticia"), "responsableLegalNif", "11111111H")));
		assertEquals(List.of("Tutora Ficticia", "11111111H"), responsable(a));
		Map<String, Object> leido = pantalla(a);

		// Otra persona corrige el NIF; esta, que cambia solo el nombre, mezclaría el nombre de una persona y el NIF de otra.
		assertEquals(200, guardar(a, leido, con(leido, "responsableLegalNif", "22222222J")));
		assertConflicto(peticion(ficha(a, leido, con(leido, "responsableLegalNombre", "Otro Ficticio"), null)),
				"Otra persona ha cambiado el responsable legal" + COLETILLA, "responsableLegalNombre", "responsableLegalNif");
		assertEquals(List.of("Tutora Ficticia", "22222222J"), responsable(a));

		assertEquals(200, guardar(a, leido, con(leido, "telefono", "655000001")), "sin tocarlo, sigue el que hay");
		assertEquals(List.of("Tutora Ficticia", "22222222J"), responsable(a));
	}

	// ------------------------------------------------------------------ vaciar

	/** Leído con valor y nuevo nulo: la persona lo ha borrado, también donde sin lo leído un nulo es «sin cambios». */
	@Test
	void vaciarUnDato_loBorra() throws Exception {
		Alumno a = persona();
		jdbc.update("""
				UPDATE alumno SET fecha_alta = '2020-09-01', fecha_alta_inicial = '2020-09-01', fecha_baja = '2025-01-01',
				  localidad = 'Mollina', codigo_postal = '29532', genero = 'FEMENINO' WHERE id = ?""", a.id());
		Map<String, Object> vacio = pantalla(a);
		assertEquals(200, guardar(a, vacio,
				con(con(vacio, "responsableLegalNombre", "Tutora Ficticia"), "responsableLegalNif", "11111111H")));

		Map<String, Object> leido = pantalla(a);
		assertEquals(200, guardar(a, leido, con(leido, "responsableLegalNif", null)));
		assertEquals(Arrays.asList("Tutora Ficticia", null), responsable(a));
		leido = pantalla(a);
		assertEquals(200, guardar(a, leido, con(leido, "responsableLegalNombre", null)));
		assertEquals(Arrays.asList(null, null), responsable(a));

		for (Map.Entry<String, String> dato : Map.of("nif", "nif", "telefono2", "telefono2", "fechaBaja", "fecha_baja",
				"observaciones", "observaciones", "fechaAlta", "fecha_alta", "fechaAltaInicial", "fecha_alta_inicial",
				"localidad", "localidad", "codigoPostal", "codigo_postal", "genero", "genero").entrySet()) {
			leido = todo(a);
			assertNotNull(leido.get(dato.getKey()), dato.getKey());
			assertEquals(200, guardar(a, leido, con(leido, dato.getKey(), null)), dato.getKey());
			assertNull(fila("alumno", a.id()).get(dato.getValue()), dato.getKey());
		}
	}

	@Test
	void vaciarUnDatoObligatorio_seRechaza() throws Exception {
		Alumno a = persona();
		Map<String, Object> leido = pantalla(a);
		Map<String, Object> ficha = fila("alumno", a.id());
		for (String campo : List.of("nombre", "apellidos", "direccion", "email", "autorizacionWeb")) {
			assertEquals(400, guardar(a, leido, con(leido, campo, null)), campo);
			assertEquals(ficha, fila("alumno", a.id()), campo);
		}
	}

	/** El panel envía '' por unas observaciones que no hay: no las cambia, ni pisa las que otra persona haya escrito. */
	@Test
	void vacioYNuloSonLoMismo() throws Exception {
		Alumno a = persona();
		jdbc.update("UPDATE alumno SET observaciones = NULL, telefono2 = NULL, nif = NULL WHERE id = ?", a.id());
		Map<String, Object> leido = todo(a);
		Map<String, Object> vacios = new LinkedHashMap<>(leido);
		for (String campo : List.of("observaciones", "telefono2", "nif", "localidad", "codigoPostal",
				"responsableLegalNombre", "responsableLegalNif")) {
			leido.put(campo, null);
			vacios.put(campo, "");
		}
		jdbc.update("""
				UPDATE alumno SET observaciones = 'Otra', telefono2 = '655000002', nif = ?, localidad = 'Otra',
				  codigo_postal = '41001' WHERE id = ?""", nif(a), a.id());
		Map<String, Object> ficha = fila("alumno", a.id());

		assertEquals(200, guardar(a, leido, vacios));
		assertEquals(200, guardar(a, vacios, leido));
		assertEquals(ficha, fila("alumno", a.id()));
	}

	/** Falta solo en lo nuevo y se leyó con valor: no se sabe si lo borró, 400. Si no se leyó nada, no hay nada que perder. */
	@Test
	void unCampoQueFaltaEnUnaDeLasDosPartes() throws Exception {
		Alumno a = persona();
		Map<String, Object> leido = pantalla(a);
		Map<String, Object> ficha = fila("alumno", a.id());

		assertEquals(400, guardar(a, leido, sin(con(leido, "telefono", "655000001"), "observaciones")));
		assertEquals(ficha, fila("alumno", a.id()));

		// Falta en lo leído: como si se hubiera leído vacío. Lo que hay es otra cosa, así que avisa y no lo pisa.
		MvcResult r = peticion(ficha(a, sin(leido, "observaciones"), con(leido, "observaciones", "Nueva"), null));
		assertEquals(409, r.getResponse().getStatus());
		assertEquals(List.of("observaciones"), campos(r));
		assertEquals(ficha, fila("alumno", a.id()));

		assertEquals(200, guardar(a, sin(leido, "observaciones"), sin(con(leido, "telefono", "655000001"), "observaciones")));
		assertEquals(200, guardar(a, leido, sin(con(leido, "direccion", "Calle Nueva 2"), "responsableLegalNif")));
		assertEquals("Nota", fila("alumno", a.id()).get("observaciones"));
	}

	// ------------------------------------------------------------------ formatos

	/** El mismo valor escrito de otra forma no es un cambio: ni 409 ni escritura. */
	@Test
	void elMismoValorConOtroFormato_noEsUnCambio() throws Exception {
		Alumno a = persona();
		jdbc.update("UPDATE alumno SET fecha_alta = '2020-09-01' WHERE id = ?", a.id());
		Map<String, Object> leido = pantalla(a);
		Map<String, Object> otraForma = con(leido, "telefono", " 600 00 00 00 ");
		otraForma.put("telefono2", 611111111);
		otraForma.put("nif", " " + nif(a).toLowerCase() + " ");
		otraForma.put("email", " " + correo(a).toUpperCase() + " ");
		otraForma.put("fechaNacimiento", LocalDate.parse("2010-01-01").atStartOfDay(ZoneId.systemDefault()).toInstant()
				.toString());
		otraForma.put("fechaAlta", java.sql.Date.valueOf("2020-09-01").getTime());
		otraForma.put("direccion", " Calle 1 ");
		jdbc.update("""
				UPDATE alumno SET telefono = '655000001', telefono2 = '655000002', nif = ?, email = 'otro@example.test',
				  fecha_nacimiento = '2011-01-01', fecha_alta = '2021-09-01', direccion = 'Otra' WHERE id = ?""",
				String.format("%08dA", a.id()), a.id());
		Map<String, Object> ficha = fila("alumno", a.id());

		assertEquals(200, guardar(a, leido, otraForma));
		assertEquals(ficha, fila("alumno", a.id()));
		assertEquals(200, guardar(a, otraForma, leido));
		assertEquals(ficha, fila("alumno", a.id()));
	}

	/** Lo guardado con otro formato (importado) sigue siendo lo que se leyó: cambiarlo no da un 409 falso. */
	@Test
	void loGuardadoConOtroFormato_sePuedeCambiar() throws Exception {
		Alumno a = persona();
		jdbc.update("""
				UPDATE alumno SET nif = ?, email = ?, telefono = '600 000 000', telefono2 = '+447911123456',
				  direccion = ' Calle  1 ' WHERE id = ?""", nif(a).toLowerCase(), correo(a).toUpperCase(), a.id());
		Map<String, Object> leido = pantalla(a);
		Map<String, Object> nuevo = con(leido, "telefono", "655000001");
		nuevo.put("telefono2", "655000002");
		nuevo.put("nif", String.format("%08dA", a.id()));
		nuevo.put("email", "nuevo-" + a.id() + "@example.test");
		nuevo.put("direccion", "Calle Nueva 2");
		leido.put("telefono", "600000000");
		leido.put("nif", nif(a));

		MvcResult r = peticion(ficha(a, leido, nuevo, null));

		assertEquals(200, r.getResponse().getStatus(), cuerpo(r));
		Map<String, Object> ficha = fila("alumno", a.id());
		for (String campo : List.of("telefono", "telefono2", "nif", "email", "direccion")) {
			assertEquals(nuevo.get(campo), ficha.get(campo));
		}
	}

	// ------------------------------------------------------------------ el cuerpo exacto del panel

	@Test
	void elCuerpoDelPanel_guardaSoloLoCambiado() throws Exception {
		Alumno a = persona();
		String comun = """
				"apellidos":"FICTICIA","direccion":"Calle 1","fechaNacimiento":"2010-01-01","nif":"%s","email":"%s",\
				"telefono":"600000000","telefono2":"611111111","responsableLegalNombre":null,"responsableLegalNif":null,\
				"autorizacionWeb":true,"fechaBaja":null,"observaciones":"Nota","tipoTarifa":null,"cuantiaTarifa":null,\
				"rolFamiliar":"NINGUNO","grupoFamiliar":null,"fechaAlta":null,"fechaAltaInicial":null}"""
				.formatted(nif(a), correo(a));
		String leido = "{\"nombre\":\"LUCIA\"," + comun;
		assertEquals(DEL_PANEL.stream().sorted().toList(), nombres(json.readTree(leido)));
		jdbc.update("""
				UPDATE alumno SET telefono = '655000001', fecha_alta = '2020-09-01', localidad = 'Mollina', genero = 'FEMENINO',
				  tiene_discapacidad = 1, observaciones = 'Otra' WHERE id = ?""", a.id());
		Map<String, Object> ficha = fila("alumno", a.id());

		assertEquals(200, estado(multipart(HttpMethod.PUT, "/api/alumnos/" + a.id())
				.param("alumnoEditado", "{\"nombre\":\"NUEVO\"," + comun).param("alumnoLeido", leido)));

		assertSoloCambia(ficha, a, "nombre");
		assertEquals("NUEVO", fila("alumno", a.id()).get("nombre"));
	}

	// ------------------------------------------------------------------ validaciones y rechazos

	@Test
	void loCambiadoSeValidaComoSiempre() throws Exception {
		Alumno a = persona();
		Alumno otro = persona();
		Map<String, Object> leido = pantalla(a);
		Map<String, Object> ficha = fila("alumno", a.id());

		for (Map.Entry<String, Object> malo : Map.<String, Object>of("telefono", "12", "nombre", "", "nif", nif(otro),
				"fechaNacimiento", "2999-01-01", "email", "sin arroba").entrySet()) {
			Map<String, Object> nuevo = con(leido, malo.getKey(), malo.getValue());
			int sinLoLeido = guardarSinLoLeido(a, nuevo);
			assertTrue(sinLoLeido >= 400, malo.getKey());
			assertEquals(sinLoLeido, guardar(a, leido, nuevo), malo.getKey() + ": como sin lo leído");
			assertEquals(ficha, fila("alumno", a.id()), malo.getKey());
		}
	}

	/** Un NIF repetido de antes no impide guardar otro dato. */
	@Test
	void unNifRepetidoQueNadieToco_noImpideGuardarOtroDato() throws Exception {
		Alumno a = persona();
		Alumno otro = persona();
		jdbc.update("UPDATE alumno SET nif = ? WHERE id = ?", nif(a), otro.id());
		Map<String, Object> leido = pantalla(a);

		assertEquals(200, guardar(a, leido, con(leido, "telefono", "655000001")));
	}

	@Test
	void loLeidoMalFormado_400_yNoSeGuardaNada() throws Exception {
		Alumno a = persona();
		Map<String, Object> ficha = fila("alumno", a.id());
		String nuevo = json.writeValueAsString(con(pantalla(a), "nombre", "NUEVO"));
		for (String malo : List.of("", "null", "[]", "\"texto\"", "{\"nombre\":", "{\"fechaBaja\":\"ayer\"}",
				"{\"inventado\":1}")) {
			MvcResult r = peticion(multipart(HttpMethod.PUT, "/api/alumnos/" + a.id()).param("alumnoEditado", nuevo)
					.param("alumnoLeido", malo));
			assertEquals(400, r.getResponse().getStatus(), malo);
			assertFalse(json.readTree(cuerpo(r)).path("mensaje").asText().isBlank(), malo);
		}
		assertEquals(ficha, fila("alumno", a.id()));
	}

	@Test
	void anonimizado_409ComoSiempre() throws Exception {
		Alumno a = persona();
		Map<String, Object> leido = pantalla(a);
		assertEquals(200, estado(anonimizar(a)));
		List<String> ficheros = ficheros();

		MvcResult r = peticion(ficha(a, leido, con(leido, "telefono", "655000001"), png()));

		assertEquals(409, r.getResponse().getStatus());
		assertTrue(json.readTree(cuerpo(r)).path("codigo").isMissingNode(), cuerpo(r));
		assertEquals("anonimizado", estadoDe(a));
		assertEquals(ficheros, ficheros());
	}

	/** Pantallas viejas: sin lo leído, se guarda la ficha entera y un nulo es «sin cambios» donde ya lo era. */
	@Test
	void sinLoLeido_comoHoy() throws Exception {
		Alumno a = persona();
		Map<String, Object> vacio = pantalla(a);
		assertEquals(200, guardarSinLoLeido(a,
				con(con(vacio, "responsableLegalNombre", "Tutora Ficticia"), "responsableLegalNif", "11111111H")));
		Map<String, Object> leido = pantalla(a);
		jdbc.update("""
				UPDATE alumno SET telefono = '655000001', autorizacion_web = 0, fecha_baja = '2026-01-01',
				  fecha_alta = '2020-09-01' WHERE id = ?""", a.id());

		assertEquals(200, guardarSinLoLeido(a, con(con(con(leido, "direccion", "Calle Nueva 2"), "observaciones", null),
				"responsableLegalNif", null)));

		Map<String, Object> ficha = fila("alumno", a.id());
		assertEquals(List.of("600000000", true, "Calle Nueva 2", "Nota", "2020-09-01"),
				List.of(ficha.get("telefono"), ficha.get("autorizacion_web"), ficha.get("direccion"),
						ficha.get("observaciones"), String.valueOf(ficha.get("fecha_alta"))));
		assertNull(ficha.get("fecha_baja"));
		assertEquals(List.of("Tutora Ficticia", "11111111H"), responsable(a));
		assertEquals(1, consentimientos(a));
	}

	// ------------------------------------------------------------------ foto

	@Test
	void cambiarLaFoto_borraLaAnteriorTrasConfirmar() throws Exception {
		Alumno a = conFoto();
		Path anterior = ficheroDe(a);
		assertTrue(Files.exists(anterior));
		Map<String, Object> leido = pantalla(a);
		int cuantos = ficheros().size();

		assertEquals(200, estado(ficha(a, leido, leido, png())));

		assertFalse(Files.exists(anterior));
		assertTrue(Files.exists(ficheroDe(a)));
		assertEquals(cuantos, ficheros().size());
	}

	/** El guardado falla después de escribir la foto nueva: la ficha sigue con la suya, que sigue en el disco. */
	@Test
	void siFallaAlGuardar_sigueLaFotoAnterior_yLaNuevaNoQuedaSuelta() throws Exception {
		for (boolean conLoLeido : List.of(true, false)) {
			Alumno a = conFoto();
			// La ficha no pasa la validación al guardarla (y no se repite: sería otro error, antes).
			jdbc.update("UPDATE alumno SET nif = ? WHERE id = ?", "1" + a.id(), a.id());
			Map<String, Object> leido = pantalla(a);
			Map<String, Object> ficha = fila("alumno", a.id());
			List<String> ficheros = ficheros();

			assertEquals(500, estado(ficha(a, conLoLeido ? leido : null, con(leido, "direccion", "Calle Nueva 2"), png())));

			assertEquals(ficha, fila("alumno", a.id()));
			assertTrue(Files.exists(ficheroDe(a)), "la ficha no apunta a un fichero borrado");
			assertEquals(ficheros, ficheros());
		}
	}

	/** Lo mismo si la transacción se deshace al final, con la ficha ya escrita. */
	@Test
	void siNoSeConfirma_nadaCambiaEnElDisco() throws Exception {
		Alumno a = conFoto();
		List<String> ficheros = ficheros();
		Map<String, Object> ficha = fila("alumno", a.id());
		MockMultipartFile foto = new MockMultipartFile("file", "foto.png", "image/png", png());
		MockMultipartFile quitar = new MockMultipartFile("file", "null", "image/png", new byte[0]);

		TenantContext.ejecutarCon(e.org, () -> {
			for (MockMultipartFile fichero : List.of(foto, quitar)) {
				transaccion.executeWithoutResult(t -> {
					AlumnoDTO dto = AlumnoDTO.deAlumno(alumnos.findById(a.id()).orElseThrow());
					alumnoService.actualizarAlumno(a.id(), dto, dto.getFechaNacimiento(), fichero);
					t.setRollbackOnly();
				});
			}
			transaccion.executeWithoutResult(t -> {
				alumnoService.eliminarImagenAlumno(a.id());
				t.setRollbackOnly();
			});
		});

		assertEquals(ficha, fila("alumno", a.id()));
		assertEquals(ficheros, ficheros());
	}

	@Test
	void quitarLaFoto_borraElFichero_yRepetirloNoFalla() throws Exception {
		Alumno a = conFoto();
		Path fichero = ficheroDe(a);

		assertEquals(200, estado(delete("/api/alumnos/" + a.id() + "/imagen")));

		assertNull(fila("alumno", a.id()).get("foto_alumno_id"));
		assertFalse(Files.exists(fichero));
		assertEquals(200, estado(delete("/api/alumnos/" + a.id() + "/imagen")), "ya no tiene: es lo que se pedía");
	}

	/** Quitarla con el mismo PUT (fichero de nombre «null») no toca los demás datos. */
	@Test
	void quitarLaFotoConLaFicha_noDeshaceLaFicha() throws Exception {
		Alumno a = conFoto();
		Path fichero = ficheroDe(a);
		Map<String, Object> leido = pantalla(a);
		jdbc.update("UPDATE alumno SET telefono = '655000001' WHERE id = ?", a.id());
		Map<String, Object> ficha = fila("alumno", a.id());

		assertEquals(200, estado(multipart(HttpMethod.PUT, "/api/alumnos/" + a.id())
				.file(new MockMultipartFile("file", "null", "image/png", new byte[] { 1 }))
				.param("alumnoEditado", json.writeValueAsString(leido))
				.param("alumnoLeido", json.writeValueAsString(leido))));

		assertSoloCambia(ficha, a, "foto_alumno_id");
		assertNull(fila("alumno", a.id()).get("foto_alumno_id"));
		assertFalse(Files.exists(fichero));
	}

	// ------------------------------------------------------------------ «Guardar observaciones», aparte de la ficha

	@Test
	void observacionesCambiadasPorOtraPersona_409_yNoSeGuardan() throws Exception {
		Alumno a = persona();
		assertEquals(200, estado(observaciones(a, "De Ana", Map.of("observaciones", "Nota"))));
		Map<String, Object> ficha = fila("alumno", a.id());
		assertEquals("De Ana", ficha.get("observaciones"));

		MvcResult r = peticion(observaciones(a, "De Berta", Map.of("observaciones", "Nota")));

		assertConflicto(r, "Otra persona ha cambiado las observaciones" + COLETILLA, "observaciones");
		assertFalse(cuerpo(r).contains("De Ana"), "nunca el valor");
		assertEquals(ficha, fila("alumno", a.id()));

		assertEquals(200, estado(observaciones(a, "De Ana", Map.of("observaciones", "Nota"))), "repetir la misma petición");
		assertEquals(ficha, fila("alumno", a.id()));
		assertEquals(200, estado(observaciones(a, "De Berta", Map.of("observaciones", "De Ana"))), "tras recargar");
		assertEquals("De Berta", fila("alumno", a.id()).get("observaciones"));
		assertEquals(200, estado(observaciones(a, "", Map.of("observaciones", "De Berta"))), "vaciarlas");
		assertEquals("", fila("alumno", a.id()).get("observaciones"));
	}

	/** Leer vacío también es haber leído: no es lo mismo que no enviarlo. */
	@Test
	void observacionesLeidasVacias_noPisanLasDeOtraPersona() throws Exception {
		Alumno a = persona();
		Map<String, Object> ficha = fila("alumno", a.id());
		for (Map<String, Object> vacias : List.of(con(Map.of(), "observaciones", null),
				Map.<String, Object>of("observaciones", ""), Map.<String, Object>of())) {
			MvcResult r = peticion(observaciones(a, "Nueva", vacias));
			assertConflicto(r, "Otra persona ha cambiado las observaciones" + COLETILLA, "observaciones");
			assertEquals(ficha, fila("alumno", a.id()));
		}

		jdbc.update("UPDATE alumno SET observaciones = NULL WHERE id = ?", a.id());
		assertEquals(200, estado(observaciones(a, "Nueva", Map.of("observaciones", ""))), "siguen vacías");
		assertEquals("Nueva", fila("alumno", a.id()).get("observaciones"));
	}

	/** Un panel abierto desde antes no envía lo leído: se guarda como siempre. */
	@Test
	void observacionesSinLoLeido_comoHoy() throws Exception {
		Alumno a = persona();
		String url = "/api/alumnos/" + a.id() + "/observaciones";
		assertEquals(200, estado(cuerpoJson(put(url), "{\"observaciones\":\"Panel viejo\"}")));
		assertEquals("Panel viejo", fila("alumno", a.id()).get("observaciones"));
		assertEquals(200, estado(observaciones(a, "Con nulo", null)));
		assertEquals("Con nulo", fila("alumno", a.id()).get("observaciones"));
	}

	/** Se comparan como en la ficha: ni los espacios de los extremos ni el tipo de salto de línea son un cambio. */
	@Test
	void observacionesConOtroFormato_noSonUnCambio() throws Exception {
		Alumno a = persona();
		jdbc.update("UPDATE alumno SET observaciones = ? WHERE id = ?", " Una\r\nDos ", a.id());
		assertEquals(200, estado(observaciones(a, "Una\nDos\nTres", Map.of("observaciones", "Una\nDos"))));
		Map<String, Object> ficha = fila("alumno", a.id());
		assertEquals("Una\nDos\nTres", ficha.get("observaciones"));

		assertEquals(200, estado(observaciones(a, " Vieja ", Map.of("observaciones", "Vieja"))), "sin cambios, no pisa");
		assertEquals(ficha, fila("alumno", a.id()));
	}

	// ------------------------------------------------------------------ a la vez

	@Test
	void dosPersonasGuardanObservaciones_aLaVez() throws Exception {
		sinInterbloqueos("dos observaciones, a la vez", () -> {
			Alumno a = persona();
			Map<String, Object> leidas = Map.of("observaciones", "Nota");
			List<Integer> estados = aLaVez(observaciones(a, "De Ana", leidas), observaciones(a, "De Berta", leidas));
			String gana = estados.get(0) == 200 ? "De Ana" : "De Berta";
			List<Integer> ordenados = estados.stream().sorted().toList();
			return veredicto(ordenados.equals(List.of(200, 409))
					&& gana.equals(fila("alumno", a.id()).get("observaciones")), ordenados);
		});
	}

	@Test
	void dosPersonasEnLaMismaFicha_enOrden() throws Exception {
		sinInterbloqueos("dos fichas con datos distintos, en orden", () -> dosEnOrden("direccion", "Calle Nueva 2", 200));
		sinInterbloqueos("dos fichas con el mismo dato, en orden", () -> dosEnOrden("telefono", "655000002", 409));
	}

	/** La primera cambia el teléfono; la segunda, que leyó lo mismo, el campo indicado. */
	private String dosEnOrden(String campo, String valor, int esperado) throws Exception {
		Alumno a = persona();
		Map<String, Object> leido = pantalla(a);
		try (Cruce cruce = new Cruce("alumno", a.id())) {
			Future<Integer> primera = cruce.lanzar(ficha(a, leido, con(leido, "telefono", "655000001"), null));
			Future<Integer> segunda = cruce.lanzar(ficha(a, leido, con(leido, campo, valor), null));
			cruce.soltar();
			List<Integer> estados = List.of(resultado(primera), resultado(segunda));
			Map<String, Object> ficha = fila("alumno", a.id());
			return cruce.resultado(estados.equals(List.of(200, esperado)) && "655000001".equals(ficha.get("telefono"))
					&& (esperado == 409 || valor.equals(ficha.get(campo))), estados);
		}
	}

	@Test
	void dosPersonasEnLaMismaFicha_aLaVez() throws Exception {
		sinInterbloqueos("dos fichas con datos distintos, a la vez", () -> {
			Alumno a = persona();
			Map<String, Object> leido = pantalla(a);
			List<Integer> estados = aLaVez(ficha(a, leido, con(leido, "telefono", "655000001"), null),
					ficha(a, leido, con(leido, "direccion", "Calle Nueva 2"), null));
			Map<String, Object> ficha = fila("alumno", a.id());
			return veredicto(estados.equals(List.of(200, 200)) && "655000001".equals(ficha.get("telefono"))
					&& "Calle Nueva 2".equals(ficha.get("direccion")), estados);
		});
		sinInterbloqueos("dos fichas con el mismo dato, a la vez", () -> {
			Alumno a = persona();
			Map<String, Object> leido = pantalla(a);
			List<Integer> estados = aLaVez(ficha(a, leido, con(leido, "telefono", "655000001"), null),
					ficha(a, leido, con(leido, "telefono", "655000002"), null));
			String gana = estados.get(0) == 200 ? "655000001" : "655000002";
			List<Integer> ordenados = estados.stream().sorted().toList();
			return veredicto(ordenados.equals(List.of(200, 409)) && gana.equals(fila("alumno", a.id()).get("telefono")),
					ordenados);
		});
		sinInterbloqueos("dos fotos, a la vez", () -> {
			Alumno a = conFoto();
			Map<String, Object> leido = pantalla(a);
			int cuantos = ficheros().size();
			List<Integer> estados = aLaVez(ficha(a, leido, leido, png()), ficha(a, leido, leido, png()));
			return veredicto(estados.equals(List.of(200, 200)) && Files.exists(ficheroDe(a)) && ficheros().size() == cuantos,
					estados);
		});
		sinInterbloqueos("cambiar la foto y quitarla, a la vez", () -> {
			Alumno a = conFoto();
			Map<String, Object> leido = pantalla(a);
			int otros = ficheros().size() - 1;
			List<Integer> estados = aLaVez(ficha(a, leido, leido, png()), delete("/api/alumnos/" + a.id() + "/imagen"));
			boolean conFoto = fila("alumno", a.id()).get("foto_alumno_id") != null;
			return veredicto(estados.equals(List.of(200, 200)) && ficheros().size() == otros + (conFoto ? 1 : 0)
					&& (!conFoto || Files.exists(ficheroDe(a))), estados);
		});
	}

	@Test
	void guardarConLoLeidoYAnonimizar_sinInterbloqueos() throws Exception {
		sinInterbloqueos("anonimizar, antes que guardar la ficha con foto, en orden", () -> guardarYAnonimizar(true));
		sinInterbloqueos("anonimizar, después de guardar la ficha con foto, en orden", () -> guardarYAnonimizar(false));
		sinInterbloqueos("anonimizar y guardar la ficha con foto, a la vez", () -> {
			Alumno a = conFoto();
			Map<String, Object> leido = pantalla(a);
			int otros = ficheros().size() - 1;
			List<Integer> estados = aLaVez(anonimizar(a), ficha(a, leido, con(leido, "telefono", "655000001"), png()));
			return veredicto(estados.get(0) == 200 && sinErrores(estados) && estadoDe(a).equals("anonimizado")
					&& ficheros().size() == otros, estados, estadoDe(a));
		});
	}

	private String guardarYAnonimizar(boolean anonimizarPrimero) throws Exception {
		Alumno a = conFoto();
		Map<String, Object> leido = pantalla(a);
		int otros = ficheros().size() - 1;
		MockHttpServletRequestBuilder guardar = ficha(a, leido, con(leido, "telefono", "655000001"), png());
		try (Cruce cruce = new Cruce("alumno", a.id())) {
			Future<Integer> primera = cruce.lanzar(anonimizarPrimero ? anonimizar(a) : guardar);
			Future<Integer> segunda = cruce.lanzar(anonimizarPrimero ? guardar : anonimizar(a));
			cruce.soltar();
			List<Integer> estados = List.of(resultado(primera), resultado(segunda));
			return cruce.resultado(estados.equals(List.of(200, anonimizarPrimero ? 409 : 200))
					&& estadoDe(a).equals("anonimizado") && ficheros().size() == otros, estados, estadoDe(a));
		}
	}

	// ------------------------------------------------------------------ apoyo

	/** Lo que lee el panel, tal y como lo envía en las dos partes. */
	private Map<String, Object> pantalla(Alumno a) throws Exception {
		return leer(a, DEL_PANEL);
	}

	/** Todo lo que acepta la edición. */
	private Map<String, Object> todo(Alumno a) throws Exception {
		return leer(a, Stream.concat(DEL_PANEL.stream(), OTROS.stream()).toList());
	}

	private Map<String, Object> leer(Alumno a, List<String> nombres) throws Exception {
		JsonNode ficha = json.readTree(cuerpo(peticion(get("/api/alumnos/" + a.id()))));
		Map<String, Object> campos = new LinkedHashMap<>();
		for (String campo : nombres) {
			Object valor = json.convertValue(ficha.get(campo), Object.class);
			campos.put(campo, valor != null && campo.startsWith("fecha") ? dia(valor) : valor);
		}
		campos.computeIfAbsent("observaciones", vacias -> "");
		return campos;
	}

	/** AAAA-MM-DD, venga como venga en la respuesta. */
	private static String dia(Object fecha) {
		if (fecha instanceof Number instante) {
			return new java.sql.Date(instante.longValue()).toString();
		}
		String texto = fecha.toString();
		return texto.contains("T")
				? java.time.OffsetDateTime.parse(texto).atZoneSameInstant(ZoneId.systemDefault()).toLocalDate().toString()
				: texto;
	}

	private static Map<String, Object> con(Map<String, Object> campos, String campo, Object valor) {
		Map<String, Object> copia = new LinkedHashMap<>(campos);
		copia.put(campo, valor);
		return copia;
	}

	private static Map<String, Object> sin(Map<String, Object> campos, String campo) {
		Map<String, Object> copia = new LinkedHashMap<>(campos);
		copia.remove(campo);
		return copia;
	}

	private MockHttpServletRequestBuilder ficha(Alumno a, Map<String, Object> leido, Map<String, Object> nuevo, byte[] foto)
			throws Exception {
		var peticion = multipart(HttpMethod.PUT, "/api/alumnos/" + a.id());
		if (foto != null) {
			peticion.file(new MockMultipartFile("file", "foto.png", "image/png", foto));
		}
		if (leido != null) {
			peticion.param("alumnoLeido", json.writeValueAsString(leido));
		}
		return peticion.param("alumnoEditado", json.writeValueAsString(nuevo));
	}

	private int guardar(Alumno a, Map<String, Object> leido, Map<String, Object> nuevo) throws Exception {
		return estado(ficha(a, leido, nuevo, null));
	}

	private int guardarSinLoLeido(Alumno a, Map<String, Object> nuevo) throws Exception {
		return estado(ficha(a, null, nuevo, null));
	}

	/** «Guardar observaciones», con lo leído en {@code antes} (nulo: se envía nulo). */
	private MockHttpServletRequestBuilder observaciones(Alumno a, String nuevas, Map<String, Object> antes) throws Exception {
		return cuerpoJson(put("/api/alumnos/" + a.id() + "/observaciones"),
				json.writeValueAsString(con(Map.of("observaciones", nuevas), "antes", antes)));
	}

	private void assertConflicto(MvcResult r, String mensaje, String... campos) throws Exception {
		assertEquals(409, r.getResponse().getStatus(), cuerpo(r));
		JsonNode cuerpo = json.readTree(cuerpo(r));
		assertEquals("EDICION_SIMULTANEA", cuerpo.path("codigo").asText());
		assertEquals(mensaje, cuerpo.path("mensaje").asText());
		assertEquals(List.of(campos), campos(r));
	}

	private List<String> campos(MvcResult r) throws Exception {
		List<String> campos = new ArrayList<>();
		json.readTree(cuerpo(r)).path("campos").forEach(campo -> campos.add(campo.asText()));
		return campos;
	}

	private static List<String> nombres(JsonNode objeto) {
		List<String> nombres = new ArrayList<>();
		objeto.fieldNames().forEachRemaining(nombres::add);
		return nombres.stream().sorted().toList();
	}

	private void assertSoloCambia(Map<String, Object> antes, Alumno a, String columna) {
		Map<String, Object> esperada = new LinkedHashMap<>(antes);
		Map<String, Object> ahora = fila("alumno", a.id());
		esperada.put(columna, ahora.get(columna));
		assertEquals(esperada, ahora);
	}

	/** Una cuenta de familia con el email de la ficha, que accede a ella. */
	private long familia(Alumno a) {
		long cuenta = e.cuenta(usuarios, "familia" + a.id());
		jdbc.update("UPDATE usuario SET email = ? WHERE id = ?", correo(a), cuenta);
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, 'FAMILIA')", cuenta, e.org);
		jdbc.update("""
				INSERT INTO usuario_alumno (usuario_id, alumno_id, organizacion_id, relacion, origen)
				VALUES (?, ?, ?, 'TUTOR', 'MANUAL')""", cuenta, a.id(), e.org);
		return cuenta;
	}

	private int consentimientos(Alumno a) {
		return cuenta("SELECT COUNT(*) FROM consentimiento WHERE alumno_id = ?", a.id());
	}

	private int conTipos(Alumno a) {
		return cuenta("SELECT COUNT(*) FROM alumno_salud WHERE alumno_id = ? AND discapacidad_tipos IS NOT NULL", a.id());
	}

	private List<Object> responsable(Alumno a) throws Exception {
		Map<String, Object> ficha = pantalla(a);
		return Arrays.asList(ficha.get("responsableLegalNombre"), ficha.get("responsableLegalNif"));
	}

	/** Con una foto subida por la API: su fila y su fichero. */
	private Alumno conFoto() throws Exception {
		Alumno a = persona();
		assertEquals(200, estado(ficha(a, null, pantalla(a), png())));
		return a;
	}

	private Path ficheroDe(Alumno a) {
		String ruta = jdbc.queryForObject("SELECT i.ruta FROM imagen i JOIN alumno a ON a.foto_alumno_id = i.id WHERE a.id = ?",
				String.class, a.id());
		return FICHEROS.resolve("imagenes").resolve(ruta);
	}

	private static List<String> ficheros() throws IOException {
		Path raiz = FICHEROS.resolve("imagenes");
		if (!Files.exists(raiz)) {
			return List.of();
		}
		try (Stream<Path> todo = Files.walk(raiz)) {
			return todo.filter(Files::isRegularFile).map(Path::toString).sorted().toList();
		}
	}

	private static byte[] png() throws IOException {
		ByteArrayOutputStream salida = new ByteArrayOutputStream();
		ImageIO.write(new BufferedImage(40, 40, BufferedImage.TYPE_INT_RGB), "png", salida);
		return salida.toByteArray();
	}

	private static Path directorioTemporal() {
		try {
			return Files.createTempDirectory("it-ficha-lo-leido");
		} catch (IOException ex) {
			throw new IllegalStateException(ex);
		}
	}
}
