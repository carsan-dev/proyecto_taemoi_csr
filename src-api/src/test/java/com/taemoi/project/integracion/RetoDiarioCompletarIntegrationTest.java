package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.JwtService;

import jakarta.servlet.http.Cookie;

/**
 * {@code PUT /api/alumnos/{id}/reto-diario/completar} contra MySQL: solo marca el reto una cuenta vinculada a la ficha
 * (la del propio alumno o la de su tutor, por la regla de familia: {@code usuario_alumno} de la escuela activa o, en la
 * escuela con comportamiento heredado, el email de la ficha). La gestión sin vínculo recibe el 403 de siempre
 * ({@code "Acceso denegado"}) y la racha no cambia; un administrador que además es padre o madre sí marca el de sus
 * hijos. Las lecturas del reto no cambian: la gestión las sigue viendo para la vista previa. Datos inventados.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class RetoDiarioCompletarIntegrationTest extends MySqlIntegrationTest {

	@Autowired MockMvc mvc;
	@Autowired JdbcTemplate jdbc;
	@Autowired JwtService jwtService;
	@Autowired UsuarioRepository usuarios;
	@Autowired GrupoService grupoService;

	@MockitoBean JavaMailSender mailSender;

	EscuelaConSedesDePrueba e;
	EscuelaConSedesDePrueba otra;
	EscuelaConSedesDePrueba legado;

	/** Fichas de {@code e}: propia (PROPIO), del tutor (TUTOR), del administrador-padre y una sin cuenta. */
	long fichaPropia, fichaTutor, fichaHijoAdmin, fichaHijoPropietario, fichaSinCuenta;
	/** Ficha de {@code otra}, vinculada a su familia. */
	long fichaEnOtra;
	/** Fichas de {@code legado}: la de la familia por el email y la del administrador por el suyo. */
	long fichaPorEmail, fichaAdminLegadoPorEmail, fichaLegadoSinCuenta;

	String tPropio, tTutor, tGestor, tPropietario, tAdminPadre, tPropietarioPadre, tRespSoloA, tRespA, tFamiliaOtra,
			tFamiliaLegado, tGestorLegado, tAdminLegadoPadre;

	@BeforeAll
	void preparar() {
		e = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-reto");
		e.crearResponsablesSolos(usuarios);
		otra = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-reto-otra");
		legado = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-reto-leg");
		jdbc.update("UPDATE organizacion SET comportamiento_legado_taemoi = TRUE WHERE id = ?", legado.org);

		// Familia con su propia ficha (mayor de edad, PROPIO) y familia tutora (TUTOR, la de cuentaFamilia).
		long propio = e.cuenta(usuarios, "propio");
		membresia(propio, e.org, "FAMILIA");
		fichaPropia = e.alumno("RETOPROPIA" + e.marca, e.sA, true);
		vincular(propio, fichaPropia, e.org, "PROPIO");
		long tutor = e.cuentaFamilia(usuarios, "tutor");
		fichaTutor = ultimaFicha(tutor);

		// Administrador (gestor) y propietario que además son padre o madre: una ficha suya cada uno, sin membresía de
		// familia.
		long adminPadre = e.cuenta(usuarios, "adminpadre");
		membresia(adminPadre, e.org, "ADMINISTRADOR");
		fichaHijoAdmin = e.alumno("RETOHIJOADMIN" + e.marca, e.sA, true);
		vincular(adminPadre, fichaHijoAdmin, e.org, "TUTOR");
		long propietarioPadre = e.cuenta(usuarios, "proppadre");
		membresia(propietarioPadre, e.org, "PROPIETARIO");
		fichaHijoPropietario = e.alumno("RETOHIJOPROP" + e.marca, e.sA, true);
		vincular(propietarioPadre, fichaHijoPropietario, e.org, "TUTOR");
		long propietario = e.cuenta(usuarios, "propietario");
		membresia(propietario, e.org, "PROPIETARIO");
		fichaSinCuenta = e.aA;

		// Familia de otra escuela, con su ficha allí.
		long familiaOtra = otra.cuentaFamilia(usuarios, "familiaotra");
		fichaEnOtra = ultimaFicha(familiaOtra);

		// Escuela con comportamiento heredado: la familia y el administrador entran por el email de la ficha.
		long familiaLegado = legado.cuenta(usuarios, "familialeg");
		membresia(familiaLegado, legado.org, "FAMILIA");
		fichaPorEmail = legado.alumno("RETOEMAIL" + legado.marca, legado.sA, true);
		mismoEmail(familiaLegado, fichaPorEmail);
		long adminLegado = legado.cuenta(usuarios, "adminleg");
		membresia(adminLegado, legado.org, "ADMINISTRADOR");
		fichaAdminLegadoPorEmail = legado.alumno("RETOADMINEMAIL" + legado.marca, legado.sA, true);
		mismoEmail(adminLegado, fichaAdminLegadoPorEmail);
		fichaLegadoSinCuenta = legado.alumno("RETOLEGSIN" + legado.marca, legado.sA, true);

		tPropio = e.token(jwtService, usuarios, propio);
		tTutor = e.token(jwtService, usuarios, tutor);
		tGestor = e.token(jwtService, usuarios, e.gestor);
		tPropietario = e.token(jwtService, usuarios, propietario);
		tAdminPadre = e.token(jwtService, usuarios, adminPadre);
		tPropietarioPadre = e.token(jwtService, usuarios, propietarioPadre);
		tRespSoloA = e.token(jwtService, usuarios, e.respSoloA);
		tRespA = e.token(jwtService, usuarios, e.respA);
		tFamiliaOtra = otra.token(jwtService, usuarios, familiaOtra);
		tFamiliaLegado = legado.token(jwtService, usuarios, familiaLegado);
		tGestorLegado = legado.token(jwtService, usuarios, legado.gestor);
		tAdminLegadoPadre = legado.token(jwtService, usuarios, adminLegado);
	}

	@AfterEach
	void sinFugaDeOrganizacion() {
		assertNull(TenantContext.get(), "El test dejó una organización fijada en el hilo");
	}

	// ------------------------------------------------------------------ con vínculo: 200

	@Test
	void familiaConSuFichaPropia_marcaElReto() throws Exception {
		completarCon200(fichaPropia, tPropio);
	}

	@Test
	void tutor_marcaElRetoDeSuHijo() throws Exception {
		completarCon200(fichaTutor, tTutor);
	}

	@Test
	void administradorYPropietarioQueSonPadres_marcanElDeSusHijos() throws Exception {
		completarCon200(fichaHijoAdmin, tAdminPadre);
		completarCon200(fichaHijoPropietario, tPropietarioPadre);
	}

	@Test
	void escuelaHeredada_familiaYAdministradorPorElEmailDeLaFicha_marcan() throws Exception {
		completarCon200(fichaPorEmail, tFamiliaLegado);
		completarCon200(fichaAdminLegadoPorEmail, tAdminLegadoPadre);
	}

	// ------------------------------------------------------------------ sin vínculo: 403 y la racha no cambia

	@Test
	void gestorYPropietarioSinVinculo_403YLaRachaNoCambia() throws Exception {
		for (long ficha : new long[] { fichaSinCuenta, fichaTutor }) {
			denegado(ficha, tGestor, "gestor");
			denegado(ficha, tPropietario, "propietario");
		}
	}

	@Test
	void administradorPadre_conLaFichaDeOtro_403() throws Exception {
		denegado(fichaTutor, tAdminPadre, "administrador padre, ficha ajena");
		denegado(fichaHijoAdmin, tPropietarioPadre, "propietario padre, hijo de otro");
	}

	@Test
	void familiaConOtraFicha_403() throws Exception {
		denegado(fichaTutor, tPropio, "familia, ficha de otra familia");
		denegado(fichaPropia, tTutor, "tutor, ficha de otra familia");
	}

	@Test
	void familiaDeOtraEscuela_403() throws Exception {
		denegado(fichaPropia, tFamiliaOtra, "familia de otra escuela");
		denegado(fichaEnOtra, tPropio, "ficha de otra escuela");
		denegado(fichaEnOtra, tGestor, "gestor, ficha de otra escuela");
	}

	@Test
	void responsableDeSedeSinVinculo_403() throws Exception {
		denegado(e.aA, tRespSoloA, "responsable solo, alumno de su sede");
		denegado(e.aA, tRespA, "familia + responsable, alumno de su sede sin vínculo");
	}

	@Test
	void escuelaHeredada_gestorSinVinculo_403() throws Exception {
		denegado(fichaLegadoSinCuenta, tGestorLegado, "gestor de la escuela heredada");
		denegado(fichaPorEmail, tGestorLegado, "gestor, ficha de una familia");
	}

	// ------------------------------------------------------------------ lecturas: sin cambios

	@Test
	void lecturasDelReto_laGestionLasSigueViendo() throws Exception {
		for (String ruta : new String[] { "/reto-diario", "/reto-diario/ranking-semanal?deporte=TAEKWONDO",
				"/reto-diario/ranking-general?deporte=TAEKWONDO" }) {
			assertEquals(200, estado(get("/api/alumnos/" + e.aA + ruta), tGestor), "gestor " + ruta);
			assertEquals(200, estado(get("/api/alumnos/" + e.aA + ruta), tPropietario), "propietario " + ruta);
		}
		assertEquals(403, estado(get("/api/alumnos/" + e.aA + "/reto-diario"), tPropio), "familia ajena, como hoy");
	}

	// ------------------------------------------------------------------ utilidades

	private void completarCon200(long ficha, String token) throws Exception {
		MvcResult r = peticion(put("/api/alumnos/" + ficha + "/reto-diario/completar"), token);
		assertEquals(200, r.getResponse().getStatus(), "ficha " + ficha + ": " + r.getResponse().getContentAsString());
		Map<String, Object> fila = racha(ficha);
		assertEquals(1, ((Number) fila.get("racha_reto_diario")).intValue(), "ficha " + ficha);
		assertTrue(fila.get("fecha_reto_diario_completado") != null, "ficha " + ficha);
	}

	private void denegado(long ficha, String token, String caso) throws Exception {
		Map<String, Object> antes = racha(ficha);
		MvcResult r = peticion(put("/api/alumnos/" + ficha + "/reto-diario/completar"), token);
		assertEquals(403, r.getResponse().getStatus(), caso);
		assertTrue(r.getResponse().getContentAsString().contains("Acceso denegado"),
				caso + ": cuerpo del accessDeniedHandler");
		assertEquals(antes, racha(ficha), caso + ": la racha no cambia");
	}

	private Map<String, Object> racha(long ficha) {
		return jdbc.queryForMap("SELECT racha_reto_diario, fecha_reto_diario_completado FROM alumno WHERE id = ?",
				ficha);
	}

	private int estado(MockHttpServletRequestBuilder req, String token) throws Exception {
		return peticion(req, token).getResponse().getStatus();
	}

	private MvcResult peticion(MockHttpServletRequestBuilder req, String token) throws Exception {
		return mvc.perform(req.cookie(new Cookie("jwt", token))).andReturn();
	}

	private void membresia(long usuario, long org, String rol) {
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, ?)", usuario, org, rol);
	}

	private void vincular(long usuario, long ficha, long org, String relacion) {
		jdbc.update("""
				INSERT INTO usuario_alumno (usuario_id, alumno_id, organizacion_id, relacion, origen)
				VALUES (?, ?, ?, ?, 'MANUAL')""", usuario, ficha, org, relacion);
	}

	private void mismoEmail(long usuario, long ficha) {
		jdbc.update("UPDATE alumno SET email = (SELECT email FROM usuario WHERE id = ?) WHERE id = ?", usuario, ficha);
	}

	private long ultimaFicha(long usuario) {
		return jdbc.queryForObject("SELECT MAX(alumno_id) FROM usuario_alumno WHERE usuario_id = ?", Long.class,
				usuario);
	}
}
