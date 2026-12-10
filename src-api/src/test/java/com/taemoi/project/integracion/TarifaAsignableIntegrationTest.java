package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import com.taemoi.project.controllers.AlumnoController;
import com.taemoi.project.dtos.AlumnoDTO;
import com.taemoi.project.entities.Disciplina;
import com.taemoi.project.entities.Organizacion;
import com.taemoi.project.entities.Producto;
import com.taemoi.project.entities.RolFamiliar;
import com.taemoi.project.entities.Tarifa;
import com.taemoi.project.entities.TipoProducto;
import com.taemoi.project.legado.TipoGrado;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.DisciplinaRepository;
import com.taemoi.project.repositories.GradoRepository;
import com.taemoi.project.repositories.OrganizacionRepository;
import com.taemoi.project.repositories.ProductoRepository;
import com.taemoi.project.repositories.SistemaGradosRepository;
import com.taemoi.project.repositories.TarifaRepository;
import com.taemoi.project.services.AlumnoDeporteService;
import com.taemoi.project.services.ProductoAlumnoService;
import com.taemoi.project.services.TarifasService;

/**
 * d593: una tarifa solo se asigna a un alumno si está activa y tiene precio para su rol (importe NULL = sin precio,
 * V32_18). Se comprueba en el alta (deportes iniciales y campos de deporte único) y en el cambio de tarifa, con un 400
 * claro y sin crear nada. Solo al ASIGNAR o CAMBIAR: un alumno que ya tiene la tarifa la conserva aunque se desactive
 * (o se quede sin precio) y sus mensualidades siguen cobrando su cuantía. En la organización 1 (Moiskimdo) ninguna tarifa
 * activa se rechaza con ningún rol. Datos inventados.
 */
@SpringBootTest
class TarifaAsignableIntegrationTest extends MySqlIntegrationTest {

	private static final long ORG_TAEMOI = 1L;

	@Autowired OrganizacionRepository organizaciones;
	@Autowired DisciplinaRepository disciplinas;
	@Autowired com.taemoi.project.repositories.DeporteRepository moldeDeportes;
	@Autowired com.taemoi.project.repositories.DeporteGradoRepository moldeGrados;
	@Autowired SistemaGradosRepository sistemas;
	@Autowired GradoRepository grados;
	@Autowired TarifaRepository tarifas;
	@Autowired ProductoRepository productos;
	@Autowired AlumnoController alumnoController;
	@Autowired AlumnoDeporteService alumnoDeporteService;
	@Autowired ProductoAlumnoService productoAlumnoService;
	@Autowired TarifasService tarifasService;
	@Autowired com.taemoi.project.services.CatalogoService catalogoService;
	@Autowired JdbcTemplate jdbc;
	@Autowired org.springframework.transaction.support.TransactionTemplate tx;

	@AfterEach
	void sinFugas() {
		SecurityContextHolder.clearContext();
		assertNull(TenantContext.get());
	}

	@Test
	void alta_conTarifaSinPrecioODesactivada_400_sinCrearAlumno() {
		long org = escuela("it-d593-alta");
		TenantContext.ejecutarCon(org, () -> {
			Disciplina tkd = disciplinas.findByCodigo("TAEKWONDO").orElseThrow();
			tarifa("CON_PRECIO", "Con precio", new BigDecimal("45.00"), null, null, true, tkd);
			tarifa("SIN_PRECIO", "Sin precio", null, null, null, true, tkd);
			tarifa("APAGADA", "Apagada", new BigDecimal("30.00"), null, null, false, tkd);
			// Padres e hijos con precio de progenitor y sin precio de hijo ni general.
			tarifa("PH_MEDIO", "Padres e hijos a medias", null, new BigDecimal("28.00"), null, true, tkd);
		});

		assertEquals(400, altaStatus(org, "SIN_PRECIO", 45.0, "NINGUNO", "no tiene precio"));
		assertEquals(400, altaStatus(org, "APAGADA", 30.0, "NINGUNO", "está desactivada"));
		assertEquals(400, altaStatus(org, "PH_MEDIO", 26.0, "HIJO", "no tiene precio para ese rol familiar"));
		assertEquals(400, altaStatus(org, "PH_MEDIO", 26.0, "NINGUNO", "no tiene precio"));
		// Campos de deporte único sin cuantía: antes de tomar el importe (NullPointerException), 400.
		assertEquals(400, altaDeporteUnicoStatus(org, "SIN_PRECIO", "no tiene precio"));
		assertEquals(400, altaDeporteUnicoStatus(org, "APAGADA", "está desactivada"));
		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM alumno WHERE organizacion_id = ?", Integer.class, org),
				"ningún alta a medias");

		// Con precio (y el progenitor en la de padres e hijos): se crea.
		long conPrecio = crear(org, "CON_PRECIO", 45.0, "NINGUNO");
		long progenitor = crear(org, "PH_MEDIO", 28.0, "PADRE");
		assertEquals("CON_PRECIO", tarifaDe(conPrecio));
		assertEquals("PH_MEDIO", tarifaDe(progenitor));
	}

	@Test
	void cambioDeTarifa_aUnaSinPrecioODesactivada_400_yLaQueYaTieneSeConservaAunqueSeDesactive() {
		long org = escuela("it-d593-cambio");
		TenantContext.ejecutarCon(org, () -> {
			Disciplina tkd = disciplinas.findByCodigo("TAEKWONDO").orElseThrow();
			tarifa("CUOTA", "Cuota", new BigDecimal("45.00"), null, null, true, tkd);
			tarifa("OTRA", "Otra", new BigDecimal("40.00"), null, null, true, tkd);
			tarifa("SIN_PRECIO", "Sin precio", null, null, null, true, tkd);
			tarifa("APAGADA", "Apagada", new BigDecimal("30.00"), null, null, false, tkd);
			producto("CUOTA_MES", TipoProducto.MENSUALIDAD, "Cuota mensual", 45.0);
		});
		long alumno = crear(org, "CUOTA", 45.0, "NINGUNO");

		IllegalArgumentException error = assertThrows(IllegalArgumentException.class, () -> TenantContext.ejecutarCon(org,
				() -> alumnoDeporteService.actualizarTarifa(alumno, "TAEKWONDO", "SIN_PRECIO")));
		assertEquals("La tarifa «Sin precio» no tiene precio: ponle precio antes de asignarla.", error.getMessage());
		error = assertThrows(IllegalArgumentException.class, () -> TenantContext.ejecutarCon(org,
				() -> alumnoDeporteService.actualizarTarifa(alumno, "TAEKWONDO", "APAGADA")));
		assertEquals("La tarifa «Apagada» está desactivada en esta escuela: actívala antes de asignarla.",
				error.getMessage());
		assertEquals("CUOTA", tarifaDe(alumno));

		// La escuela desactiva su tarifa y hasta le quita el precio: el alumno la conserva al guardar la ficha sin
		// cambiarla, y su mensualidad cobra su cuantía (alumno_deporte.cuantia_tarifa), no el importe de la tarifa.
		jdbc.update("UPDATE tarifa SET activa = FALSE, importe = NULL WHERE organizacion_id = ? AND codigo = 'CUOTA'", org);
		assertDoesNotThrow(() -> TenantContext.ejecutarCon(org,
				() -> alumnoDeporteService.actualizarTarifa(alumno, "TAEKWONDO", "CUOTA")));
		assertEquals("CUOTA", tarifaDe(alumno));
		assertEquals(45.0, cuantiaDe(alumno));
		TenantContext.ejecutarCon(org, () -> tx.executeWithoutResult(s -> productoAlumnoService
				.cargarMensualidadIndividualPorDeporte(alumno, "TAEKWONDO", "2041-05", false, LocalDate.of(2041, 5, 1))));
		assertEquals(List.of(45.0), jdbc.queryForList(
				"SELECT precio FROM producto_alumno WHERE alumno_id = ?", Double.class, alumno));

		// Cambiar a otra con precio, sí; volver a la desactivada, ya no (es un cambio).
		TenantContext.ejecutarCon(org, () -> alumnoDeporteService.actualizarTarifa(alumno, "TAEKWONDO", "OTRA"));
		assertEquals("OTRA", tarifaDe(alumno));
		assertThrows(IllegalArgumentException.class, () -> TenantContext.ejecutarCon(org,
				() -> alumnoDeporteService.actualizarTarifa(alumno, "TAEKWONDO", "CUOTA")));
		assertEquals("OTRA", tarifaDe(alumno));
		// Quitar la tarifa sigue permitido.
		TenantContext.ejecutarCon(org, () -> alumnoDeporteService.actualizarTarifa(alumno, "TAEKWONDO", null));
		assertNull(tarifaDe(alumno));
	}

	/**
	 * Moiskimdo no nota nada: todas sus tarifas activas se asignan con cualquier rol (PADRES_HIJOS sin rol vale 0,00
	 * como hoy), y un alumno con una tarifa que se desactiva la conserva al guardar sin cambiarla.
	 */
	@Test
	void organizacion1_susTarifasActivasSeAsignanConCualquierRol_yLaDesactivadaEnUsoSeConserva() {
		List<Tarifa> activas = TenantContext.calcularCon(ORG_TAEMOI, () -> tarifasService.listarActivas());
		assertTrue(activas.size() >= 14, "tarifas sembradas de la organización 1: " + activas.size());
		for (Tarifa t : activas) {
			for (RolFamiliar rol : new RolFamiliar[] { null, RolFamiliar.NINGUNO, RolFamiliar.PADRE, RolFamiliar.MADRE,
					RolFamiliar.HIJO, RolFamiliar.HIJA }) {
				assertDoesNotThrow(() -> tarifasService.exigirAsignable(t, rol), t.getCodigo() + " " + rol);
			}
		}

		long alumno = crear(ORG_TAEMOI, "ADULTO", 30.0, "NINGUNO");
		assertEquals("ADULTO", tarifaDe(alumno));
		assertEquals(1, jdbc.update("UPDATE tarifa SET activa = FALSE WHERE organizacion_id = 1 AND codigo = 'ADULTO'"));
		try {
			assertDoesNotThrow(() -> TenantContext.ejecutarCon(ORG_TAEMOI,
					() -> alumnoDeporteService.actualizarTarifa(alumno, "TAEKWONDO", "ADULTO")));
			assertEquals("ADULTO", tarifaDe(alumno));
			assertEquals(30.0, cuantiaDe(alumno));
			TenantContext.ejecutarCon(ORG_TAEMOI,
					() -> alumnoDeporteService.actualizarTarifa(alumno, "TAEKWONDO", "ADULTO_GRUPO"));
			assertThrows(IllegalArgumentException.class, () -> TenantContext.ejecutarCon(ORG_TAEMOI,
					() -> alumnoDeporteService.actualizarTarifa(alumno, "TAEKWONDO", "ADULTO")));
			assertEquals("ADULTO_GRUPO", tarifaDe(alumno));
		} finally {
			jdbc.update("UPDATE tarifa SET activa = TRUE WHERE organizacion_id = 1 AND codigo = 'ADULTO'");
		}
	}

	/** d593: el catálogo de la escuela (/api/catalogo) lista una tarifa sin precio con importe null, sin fallar. */
	@Test
	void catalogo_tarifaSinPrecio_importeNull() {
		long org = escuela("it-d593-catalogo");
		TenantContext.ejecutarCon(org, () -> tarifa("SIN_PRECIO", "Sin precio", null, null, null, false,
				disciplinas.findByCodigo("TAEKWONDO").orElseThrow()));
		var dto = TenantContext.calcularCon(org, () -> catalogoService.obtener(true));
		var tarifa = dto.tarifas().stream().filter(t -> "SIN_PRECIO".equals(t.codigo())).findFirst().orElseThrow();
		assertNull(tarifa.importe());
		assertNull(tarifa.importeAdulto());
		assertNull(tarifa.importeMenor());
		assertEquals(false, tarifa.activa());
	}

	// ---------------------------------------------------------------------------------

	private long escuela(String prefijo) {
		Organizacion o = new Organizacion();
		o.setSlug(prefijo + "-" + UUID.randomUUID().toString().substring(0, 8));
		o.setNombre("Escuela " + prefijo);
		long org = TenantContext.calcularCon(ORG_TAEMOI, () -> organizaciones.save(o).getId());
		assertNotEquals(ORG_TAEMOI, org);
		jdbc.update("INSERT INTO sede (organizacion_id, nombre, activa) VALUES (?, 'Sede principal', TRUE)", org);
		TenantContext.ejecutarCon(org,
				() -> DisciplinasDePrueba.conGrados(disciplinas, sistemas, grados, moldeDeportes, moldeGrados, "TAEKWONDO", 14, TipoGrado.BLANCO));
		return org;
	}

	private void tarifa(String codigo, String nombre, BigDecimal importe, BigDecimal adulto, BigDecimal menor,
			boolean activa, Disciplina disciplina) {
		Tarifa t = new Tarifa();
		t.setCodigo(codigo);
		t.setNombre(nombre);
		t.setImporte(importe);
		t.setImporteAdulto(adulto);
		t.setImporteMenor(menor);
		t.setActiva(activa);
		t.setDisciplina(disciplina);
		tarifas.save(t);
	}

	private void producto(String codigo, TipoProducto tipo, String concepto, double precio) {
		Producto p = new Producto(concepto, precio, null);
		p.setCodigo(codigo);
		p.setTipo(tipo);
		productos.save(p);
	}

	private String cuerpo(String codigoTarifa, double cuantia, String rol) {
		return """
				{"nombre":"TARIFA","apellidos":"ASIGNABLE","fechaNacimiento":"1990-03-04","direccion":"Calle 1",
				 "telefono":600000003,"email":"d593-%s@example.test","rolFamiliar":"%s","grupoFamiliar":"",
				 "deportesInicial":[{"deporte":"TAEKWONDO","grado":"BLANCO","fechaAlta":"2040-09-01",
				   "codigoTarifa":"%s","cuantiaTarifa":%s,"rolFamiliar":"%s"}]}""".formatted(sufijo(), rol, codigoTarifa,
				cuantia, rol);
	}

	private int altaStatus(long org, String codigoTarifa, double cuantia, String rol, String mensaje) {
		SecurityContextHolder.getContext().setAuthentication(admin());
		ResponseEntity<?> r = TenantContext.calcularCon(org,
				() -> alumnoController.crearAlumno(cuerpo(codigoTarifa, cuantia, rol), null));
		assertTrue(String.valueOf(r.getBody()).contains(mensaje), codigoTarifa + " " + rol + ": " + r.getBody());
		return r.getStatusCode().value();
	}

	private int altaDeporteUnicoStatus(long org, String tipoTarifa, String mensaje) {
		SecurityContextHolder.getContext().setAuthentication(admin());
		ResponseEntity<?> r = TenantContext.calcularCon(org, () -> alumnoController.crearAlumno("""
				{"nombre":"DEPORTE","apellidos":"UNICO","fechaNacimiento":"1990-03-04","direccion":"Calle 1",
				 "telefono":600000004,"email":"d593-unico-%s@example.test","deporte":"TAEKWONDO","tipoTarifa":"%s",
				 "fechaAlta":"2026-01-05"}
				""".formatted(sufijo(), tipoTarifa), null));
		assertTrue(String.valueOf(r.getBody()).contains(mensaje), tipoTarifa + ": " + r.getBody());
		return r.getStatusCode().value();
	}

	private long crear(long org, String codigoTarifa, double cuantia, String rol) {
		SecurityContextHolder.getContext().setAuthentication(admin());
		ResponseEntity<?> respuesta = TenantContext.calcularCon(org,
				() -> alumnoController.crearAlumno(cuerpo(codigoTarifa, cuantia, rol), null));
		assertEquals(HttpStatus.CREATED, respuesta.getStatusCode(), String.valueOf(respuesta.getBody()));
		return ((AlumnoDTO) respuesta.getBody()).getId();
	}

	private String tarifaDe(long alumno) {
		Map<String, Object> fila = jdbc.queryForMap("""
				SELECT t.codigo FROM alumno_deporte ad LEFT JOIN tarifa t ON t.id = ad.tarifa_id WHERE ad.alumno_id = ?""",
				alumno);
		return (String) fila.get("codigo");
	}

	private double cuantiaDe(long alumno) {
		return jdbc.queryForObject("SELECT cuantia_tarifa FROM alumno_deporte WHERE alumno_id = ?", Double.class, alumno);
	}

	private static UsernamePasswordAuthenticationToken admin() {
		return new UsernamePasswordAuthenticationToken("admin-it", null, List.of(new SimpleGrantedAuthority("ROLE_ADMIN")));
	}

	private static String sufijo() {
		return UUID.randomUUID().toString().substring(0, 8);
	}
}
