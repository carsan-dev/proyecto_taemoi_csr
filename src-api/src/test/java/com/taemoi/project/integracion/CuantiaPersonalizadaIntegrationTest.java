package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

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
import com.taemoi.project.dtos.AlumnoDeporteDTO;
import com.taemoi.project.entities.Disciplina;
import com.taemoi.project.entities.Organizacion;
import com.taemoi.project.entities.Producto;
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

/**
 * d597: quién escribe {@code alumno_deporte.cuantia_personalizada} y qué cobra la mensualidad con una tarifa por sede.
 * Asignar o cambiar la tarifa pone su precio y la marca en FALSE; escribir la cuantía a mano la marca si no es el precio
 * de su tarifa con su rol; cambiar el rol vuelve a decidirla; guardar sin cambiar nada no la toca. La regresión: con
 * {@code tarifa_sede}, subir el importe de la tarifa NO cambia lo que cobra un alumno no personalizado. Datos inventados.
 */
@SpringBootTest
class CuantiaPersonalizadaIntegrationTest extends MySqlIntegrationTest {

	private static final long ORG_TAEMOI = 1L;
	private static final String TKD = "TAEKWONDO";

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
	@Autowired JdbcTemplate jdbc;
	@Autowired org.springframework.transaction.support.TransactionTemplate tx;

	@AfterEach
	void sinFugas() {
		SecurityContextHolder.clearContext();
		assertNull(TenantContext.get());
	}

	// ------------------------------------------------------------------ alta

	@Test
	void alta_conElPrecioDeLaTarifa_noPersonalizada_conOtro_personalizada() {
		long org = escuelaConTarifas("it-d597-alta");
		assertEquals(false, marca(crear(org, "CUOTA", 45.0, "NINGUNO")));
		assertEquals(true, marca(crear(org, "CUOTA", 40.0, "NINGUNO")));
		assertEquals(false, marca(crear(org, "PH", 26.0, "HIJO")));
		assertEquals(false, marca(crear(org, "PH", 28.0, "MADRE")));
		assertEquals(true, marca(crear(org, "PH", 28.0, "HIJO")));
		// Campos de deporte único sin cuantía: el servidor toma el precio de la tarifa.
		long unico = crearDeporteUnico(org, "CUOTA");
		assertEquals(45.0, cuantia(unico));
		assertEquals(false, marca(unico));
	}

	// ------------------------------------------------------------------ ficha

	@Test
	void ficha_cuantiaAMano_cambioDeTarifa_yQuitarla() {
		long org = escuelaConTarifas("it-d597-ficha");
		long alumno = crear(org, "CUOTA", 45.0, "NINGUNO");

		// La cuantía a mano: marcada si no es el precio; desmarcada si vuelve a serlo. El DTO la expone.
		assertEquals(true, cuantiaPut(org, alumno, 40.0).getCuantiaPersonalizada());
		assertEquals(true, marca(alumno));
		assertEquals(false, cuantiaPut(org, alumno, 45.0).getCuantiaPersonalizada());
		cuantiaPut(org, alumno, 40.0);

		// La misma tarifa: no toca ni la cuantía ni la marca (el descuento se conserva).
		enOrg(org, () -> alumnoDeporteService.actualizarTarifa(alumno, TKD, "CUOTA"));
		assertEquals(40.0, cuantia(alumno));
		assertEquals(true, marca(alumno));

		// Otra tarifa: su precio y no personalizada.
		enOrg(org, () -> alumnoDeporteService.actualizarTarifa(alumno, TKD, "OTRA"));
		assertEquals(38.0, cuantia(alumno));
		assertEquals(false, marca(alumno));

		// Sin tarifa: la cuantía no cambia; sin tarifa no hay nada que comparar.
		cuantiaPut(org, alumno, 30.0);
		assertEquals(true, marca(alumno));
		enOrg(org, () -> alumnoDeporteService.actualizarTarifa(alumno, TKD, null));
		assertEquals(30.0, cuantia(alumno));
		assertEquals(false, marca(alumno));
		cuantiaPut(org, alumno, 31.0);
		assertEquals(false, marca(alumno));
	}

	/** Lo que envía la ficha al cambiar tarifa, cuantía y rol (en este orden, ficha-alumno-base applyTarifaChanges). */
	@Test
	void ficha_cambioDeTarifaYRol_enElOrdenDeLaPantalla() {
		long org = escuelaConTarifas("it-d597-rol");
		long alumno = crear(org, "CUOTA", 45.0, "NINGUNO");

		// A padres e hijos como hija, con la cuantía que calcula la pantalla (26): no personalizada.
		enOrg(org, () -> alumnoDeporteService.actualizarTarifa(alumno, TKD, "PH"));
		cuantiaPut(org, alumno, 26.0);
		enOrg(org, () -> alumnoDeporteService.actualizarRolFamiliar(alumno, TKD, "HIJA"));
		assertEquals(26.0, cuantia(alumno));
		assertEquals(false, marca(alumno));

		// Un descuento y después el rol de progenitor: sigue personalizada (20 no es 28).
		cuantiaPut(org, alumno, 20.0);
		enOrg(org, () -> alumnoDeporteService.actualizarRolFamiliar(alumno, TKD, "MADRE"));
		assertEquals(true, marca(alumno));
		// El rol y la cuantía del progenitor: no personalizada.
		cuantiaPut(org, alumno, 28.0);
		assertEquals(false, marca(alumno));

		// La escuela sube el precio de progenitor (28 → 30). Guardar la ficha con el mismo rol, la misma cuantía y la
		// misma tarifa no la convierte en personalizada.
		jdbc.update("UPDATE tarifa SET importe_adulto = 30.00 WHERE organizacion_id = ? AND codigo = 'PH'", org);
		enOrg(org, () -> alumnoDeporteService.actualizarRolFamiliar(alumno, TKD, "MADRE"));
		cuantiaPut(org, alumno, 28.0);
		enOrg(org, () -> alumnoDeporteService.actualizarTarifa(alumno, TKD, "PH"));
		assertEquals(28.0, cuantia(alumno));
		assertEquals(false, marca(alumno));
		// Cambiar el rol sí vuelve a decidirla, con el precio de hoy: 28 no es el de hijo (26).
		enOrg(org, () -> alumnoDeporteService.actualizarRolFamiliar(alumno, TKD, "HIJO"));
		assertEquals(true, marca(alumno));
	}

	// ------------------------------------------------------------------ la regresión clave

	@Test
	void conTarifaSede_subirElImporteDeLaTarifa_noCambiaLoQueCobraUnAlumnoNoPersonalizado() {
		long org = escuelaConTarifas("it-d597-sede");
		long sede = jdbc.queryForObject("SELECT id FROM sede WHERE organizacion_id = ?", Long.class, org);
		long base = crear(org, "CUOTA", 45.0, "NINGUNO");
		long conDescuento = crear(org, "CUOTA", 40.0, "NINGUNO");
		long conRecargo = crear(org, "CUOTA", 50.0, "NINGUNO");
		jdbc.update("UPDATE alumno SET sede_principal_id = ? WHERE organizacion_id = ?", sede, org);
		long tarifa = jdbc.queryForObject("SELECT id FROM tarifa WHERE organizacion_id = ? AND codigo = 'CUOTA'",
				Long.class, org);
		jdbc.update("""
				INSERT INTO tarifa_sede (organizacion_id, tarifa_id, sede_id, importe, vigente_desde)
				VALUES (?, ?, ?, 30.00, '2041-01-01')""", org, tarifa, sede);

		// La escuela sube la tarifa de 45 a 55: la cuantía guardada (45) ya no es la del catálogo.
		jdbc.update("UPDATE tarifa SET importe = 55.00 WHERE id = ?", tarifa);
		// Guardar la ficha sin cambiar la tarifa tampoco cambia nada.
		enOrg(org, () -> alumnoDeporteService.actualizarTarifa(base, TKD, "CUOTA"));
		assertEquals(false, marca(base));

		assertEquals(30.0, mensualidad(org, base, "2041-05"), "no personalizada: el precio de su sede");
		assertEquals(40.0, mensualidad(org, conDescuento, "2041-05"), "personalizada: su cuantía");
		assertEquals(50.0, mensualidad(org, conRecargo, "2041-05"), "personalizada y mayor: su cuantía (D6-28)");
		// Antes de la vigencia de la sede, cada uno su cuantía.
		assertEquals(45.0, mensualidad(org, base, "2040-12"));
	}

	/** Moiskimdo (sin tarifa_sede): la mensualidad es la cuantía guardada, con la marca que sea. */
	@Test
	void organizacion1_sinTarifaSede_laMensualidadEsLaCuantiaConCualquierMarca() {
		assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM tarifa_sede WHERE organizacion_id = 1", Integer.class));
		long alumno = crear(ORG_TAEMOI, "ADULTO", 33.0, "NINGUNO");
		assertEquals(true, marca(alumno));
		assertEquals(33.0, mensualidad(ORG_TAEMOI, alumno, "2041-05"));
		jdbc.update("UPDATE alumno_deporte SET cuantia_personalizada = FALSE WHERE alumno_id = ?", alumno);
		assertEquals(33.0, mensualidad(ORG_TAEMOI, alumno, "2041-06"));
	}

	// ---------------------------------------------------------------------------------

	private long escuelaConTarifas(String prefijo) {
		Organizacion o = new Organizacion();
		o.setSlug(prefijo + "-" + UUID.randomUUID().toString().substring(0, 8));
		o.setNombre("Escuela " + prefijo);
		long org = TenantContext.calcularCon(ORG_TAEMOI, () -> organizaciones.save(o).getId());
		assertNotEquals(ORG_TAEMOI, org);
		jdbc.update("INSERT INTO sede (organizacion_id, nombre, activa) VALUES (?, 'Sede principal', TRUE)", org);
		TenantContext.ejecutarCon(org, () -> {
			DisciplinasDePrueba.conGrados(disciplinas, sistemas, grados, moldeDeportes, moldeGrados, TKD, 14, TipoGrado.BLANCO);
			Disciplina tkd = disciplinas.findByCodigo(TKD).orElseThrow();
			tarifa("CUOTA", "Cuota", new BigDecimal("45.00"), null, null, tkd);
			tarifa("OTRA", "Otra", new BigDecimal("38.00"), null, null, tkd);
			tarifa("PH", "Padres e hijos", new BigDecimal("0.00"), new BigDecimal("28.00"), new BigDecimal("26.00"),
					tkd);
			Producto p = new Producto("Cuota mensual", 45.0, null);
			p.setCodigo("CUOTA_MES");
			p.setTipo(TipoProducto.MENSUALIDAD);
			productos.save(p);
		});
		return org;
	}

	private void tarifa(String codigo, String nombre, BigDecimal importe, BigDecimal adulto, BigDecimal menor,
			Disciplina disciplina) {
		Tarifa t = new Tarifa();
		t.setCodigo(codigo);
		t.setNombre(nombre);
		t.setImporte(importe);
		t.setImporteAdulto(adulto);
		t.setImporteMenor(menor);
		t.setActiva(true);
		t.setDisciplina(disciplina);
		tarifas.save(t);
	}

	private long crear(long org, String codigoTarifa, double cuantia, String rol) {
		SecurityContextHolder.getContext().setAuthentication(admin());
		String cuerpo = """
				{"nombre":"CUANTIA","apellidos":"PERSONALIZADA","fechaNacimiento":"1990-03-04","direccion":"Calle 1",
				 "telefono":600000005,"email":"d597-%s@example.test","rolFamiliar":"%s","grupoFamiliar":"",
				 "deportesInicial":[{"deporte":"TAEKWONDO","grado":"BLANCO","fechaAlta":"2040-09-01",
				   "codigoTarifa":"%s","cuantiaTarifa":%s,"rolFamiliar":"%s"}]}""".formatted(sufijo(), rol, codigoTarifa,
				cuantia, rol);
		ResponseEntity<?> r = TenantContext.calcularCon(org, () -> alumnoController.crearAlumno(cuerpo, null));
		assertEquals(HttpStatus.CREATED, r.getStatusCode(), String.valueOf(r.getBody()));
		return ((AlumnoDTO) r.getBody()).getId();
	}

	private long crearDeporteUnico(long org, String tipoTarifa) {
		SecurityContextHolder.getContext().setAuthentication(admin());
		ResponseEntity<?> r = TenantContext.calcularCon(org, () -> alumnoController.crearAlumno("""
				{"nombre":"DEPORTE","apellidos":"UNICO","fechaNacimiento":"1990-03-04","direccion":"Calle 1",
				 "telefono":600000006,"email":"d597-unico-%s@example.test","deporte":"TAEKWONDO","tipoTarifa":"%s",
				 "fechaAlta":"2040-09-01"}
				""".formatted(sufijo(), tipoTarifa), null));
		assertEquals(HttpStatus.CREATED, r.getStatusCode(), String.valueOf(r.getBody()));
		return ((AlumnoDTO) r.getBody()).getId();
	}

	private AlumnoDeporteDTO cuantiaPut(long org, long alumno, double cuantia) {
		SecurityContextHolder.getContext().setAuthentication(admin());
		ResponseEntity<?> r = TenantContext.calcularCon(org,
				() -> alumnoController.actualizarCuantiaTarifa(alumno, TKD, Map.of("cuantiaTarifa", cuantia)));
		assertEquals(HttpStatus.OK, r.getStatusCode(), String.valueOf(r.getBody()));
		AlumnoDeporteDTO dto = (AlumnoDeporteDTO) r.getBody();
		assertEquals(cuantia, dto.getCuantiaTarifa());
		return dto;
	}

	/** Genera la mensualidad de {@code mes} del alumno y devuelve el precio del cargo nuevo. */
	private double mensualidad(long org, long alumno, String mes) {
		int antes = jdbc.queryForObject("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ?", Integer.class, alumno);
		TenantContext.ejecutarCon(org, () -> tx.executeWithoutResult(s -> productoAlumnoService
				.cargarMensualidadIndividualPorDeporte(alumno, TKD, mes, false, LocalDate.parse(mes + "-01"))));
		assertEquals(antes + 1, jdbc.queryForObject("SELECT COUNT(*) FROM producto_alumno WHERE alumno_id = ?",
				Integer.class, alumno), "un cargo nuevo, el de " + mes);
		return jdbc.queryForObject("SELECT precio FROM producto_alumno WHERE alumno_id = ? ORDER BY id DESC LIMIT 1",
				Double.class, alumno);
	}

	private void enOrg(long org, Runnable accion) {
		TenantContext.ejecutarCon(org, accion);
	}

	private Boolean marca(long alumno) {
		return jdbc.queryForObject("SELECT cuantia_personalizada FROM alumno_deporte WHERE alumno_id = ?",
				Boolean.class, alumno);
	}

	private double cuantia(long alumno) {
		return jdbc.queryForObject("SELECT cuantia_tarifa FROM alumno_deporte WHERE alumno_id = ?", Double.class, alumno);
	}

	private static UsernamePasswordAuthenticationToken admin() {
		return new UsernamePasswordAuthenticationToken("admin-it", null, List.of(new SimpleGrantedAuthority("ROLE_ADMIN")));
	}

	private static String sufijo() {
		return UUID.randomUUID().toString().substring(0, 8);
	}
}
