package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import javax.sql.DataSource;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.CobroService;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.JwtService;

import jakarta.servlet.http.Cookie;

/**
 * Ediciones simultáneas, pieza 1, contra MySQL: el PUT de la inscripción a una convocatoria con {@code antes} (lo que la
 * pantalla leyó) solo cambia lo que la persona cambió. Ni anula ni registra un cobro que nadie pidió. Cada caso mira lo
 * que queda en el cobro, el cargo y la inscripción. Escuela sintética de {@link EscuelaConSedesDePrueba}.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ConvocatoriaLoLeidoIntegrationTest extends MySqlIntegrationTest {

	@Autowired MockMvc mvc;
	@Autowired ObjectMapper json;
	@Autowired JdbcTemplate jdbc;
	@Autowired DataSource dataSource;
	@Autowired JwtService jwtService;
	@Autowired UsuarioRepository usuarios;
	@Autowired GrupoService grupoService;

	@MockitoBean JavaMailSender mailSender;

	EscuelaConSedesDePrueba e;
	/** Las dos personas: Ana (propietaria) y Berta (gestora). */
	String ana;
	String berta;

	@BeforeAll
	void preparar() {
		e = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-lo-leido");
		long propietario = e.cuenta(usuarios, "propietario");
		jdbc.update("INSERT INTO membresia (usuario_id, organizacion_id, rol) VALUES (?, ?, 'PROPIETARIO')",
				propietario, e.org);
		ana = e.token(jwtService, usuarios, propietario);
		berta = e.token(jwtService, usuarios, e.gestor);
		// Con fecha de grado, marcar el pago de un examen no la rellena (la disciplina de prueba no tiene grados).
		jdbc.update("UPDATE alumno_deporte SET fecha_grado = '2024-01-01' WHERE organizacion_id = ?", e.org);
	}

	@AfterEach
	void sinFugas() {
		assertNull(TenantContext.get(), "El test dejó una organización fijada en el hilo");
		SecurityContextHolder.clearContext();
	}

	// ================================================================== caso A y su inverso

	@Test
	void casoA_cambiarLaCuantiaDesdeUnaPantallaVieja_noAnulaElCobroDeOtraPersona() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		Leido pantallaDeBerta = leer(inscripcion, berta);
		assertEquals(new Leido(20.0, false), pantallaDeBerta);
		assertEquals(200, estado(cambiar(inscripcion, leer(inscripcion, ana), 20.0, true), ana));
		Foto conElCobroDeAna = foto(inscripcion);
		assertEquals("ACTIVO", conElCobroDeAna.cobros().get(0).get("estado"));

		assertPagadoPorOtraPersona(
				peticion(cambiar(inscripcion, pantallaDeBerta, 25.0, pantallaDeBerta.pagado()), berta));
		assertEquals(conElCobroDeAna, foto(inscripcion), "el cobro, el cargo y la inscripción quedan intactos");
		assertEquals(new Leido(20.0, true), leer(inscripcion, berta), "al releer, Berta ve el pago de Ana");
	}

	/** También si quien cambia la cuantía cobra a la vez: el examen ya lo cobró otra persona, a otro importe. */
	@Test
	void cobrarConOtraCuantia_unExamenQueOtraPersonaYaCobro_409_diceQueYaEstaPagado() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		assertEquals(200, estado(cambiar(inscripcion, new Leido(20.0, false), 20.0, true), ana));
		Foto antes = foto(inscripcion);
		assertPagadoPorOtraPersona(peticion(cambiar(inscripcion, new Leido(20.0, false), 25.0, true), berta));
		assertEquals(antes, foto(inscripcion));
	}

	/**
	 * Otra persona cambió la cuantía y además la cobró: se dice que está pagado. «Revisa la cuantía y vuelve a
	 * intentarlo» llevaría al aviso de revertir el cobro.
	 */
	@Test
	void otraPersonaCambioLaCuantiaYLaCobro_409_diceQueYaEstaPagado() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		assertEquals(200, estado(cambiar(inscripcion, new Leido(20.0, false), 30.0, true), ana));
		Foto antes = foto(inscripcion);
		for (boolean pagado : List.of(false, true)) {
			assertPagadoPorOtraPersona(peticion(cambiar(inscripcion, new Leido(20.0, false), 25.0, pagado), berta));
			assertEquals(antes, foto(inscripcion));
		}
		// Pedía justo la cuantía que ya hay: no es un conflicto.
		assertEquals(200, estado(cambiar(inscripcion, new Leido(20.0, false), 30.0, false), berta));
		assertEquals(antes, foto(inscripcion));
	}

	/** Quien ya lo veía pagado, y la pantalla que no dice lo que leyó, reciben el aviso de siempre. */
	@Test
	void cambiarLaCuantiaDeUnExamenQueYaSeVeiaPagado_409_conElAvisoDeSiempre() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		assertEquals(200, estado(cambiar(inscripcion, new Leido(20.0, false), 20.0, true), ana));
		Foto antes = foto(inscripcion);
		for (Leido leido : java.util.Arrays.asList(new Leido(20.0, true), null)) {
			MvcResult r = peticion(cambiar(inscripcion, leido, 25.0, true), berta);
			assertEquals(409, r.getResponse().getStatus());
			assertEquals(json.readTree("{\"mensaje\":\"" + CobroService.CUANTIA_EXAMEN_PAGADO + "\"}"), cuerpo(r));
			assertEquals(antes, foto(inscripcion));
		}
	}

	@Test
	void casoAInverso_cambiarLaCuantiaDesdeUnaPantallaVieja_noRegistraUnCobro() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		assertEquals(200, estado(cambiar(inscripcion, leer(inscripcion, ana), 20.0, true), ana));
		Leido pantallaDeBerta = leer(inscripcion, berta);
		assertEquals(new Leido(20.0, true), pantallaDeBerta);
		assertEquals(200, estado(cambiar(inscripcion, leer(inscripcion, ana), 20.0, false), ana));

		// Campos distintos: se conservan el pago quitado por Ana y la cuantía de Berta.
		assertEquals(200, estado(cambiar(inscripcion, pantallaDeBerta, 25.0, pantallaDeBerta.pagado()), berta));
		assertEstado(inscripcion, 25.0, false);
		assertEquals(List.of("ANULADO"), estadosDeCobro(inscripcion), "no hay ningún cobro nuevo");
		assertEquals(new Leido(25.0, false), leer(inscripcion, berta));
	}

	// ================================================================== dos personas

	@Test
	void mismaCuantiaCambiadaPorDosPersonas_409_sinCambios_ySinValoresEnLaRespuesta() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		Leido pantallaDeBerta = leer(inscripcion, berta);
		assertEquals(200, estado(cambiar(inscripcion, leer(inscripcion, ana), 25.0, false), ana));
		Foto antes = foto(inscripcion);

		assertEdicionSimultanea(peticion(cambiar(inscripcion, pantallaDeBerta, 30.0, false), berta));
		assertEquals(antes, foto(inscripcion));

		// Las dos escribieron lo mismo: no hay conflicto.
		assertEquals(200, estado(cambiar(inscripcion, pantallaDeBerta, 25.0, false), berta));
		assertEstado(inscripcion, 25.0, false);
	}

	@Test
	void cobrarViendoUnaCuantiaQueYaNoEs_409_noCobraUnImporteQueNoSeVio() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		Leido pantallaDeBerta = leer(inscripcion, berta);
		assertEquals(200, estado(cambiar(inscripcion, leer(inscripcion, ana), 25.0, false), ana));
		Foto antes = foto(inscripcion);
		assertEdicionSimultanea(peticion(cambiar(inscripcion, pantallaDeBerta, 20.0, true), berta));
		assertEquals(antes, foto(inscripcion));
		assertTrue(antes.cobros().isEmpty());

		// Si además Ana lo cobra a 25 €, Berta sigue creyendo que cobra 20 €: 409, no un 200 que lo dé por bueno.
		assertEquals(200, estado(cambiar(inscripcion, leer(inscripcion, ana), 25.0, true), ana));
		Foto cobrado = foto(inscripcion);
		assertEdicionSimultanea(peticion(cambiar(inscripcion, pantallaDeBerta, 20.0, true), berta));
		assertEquals(cobrado, foto(inscripcion));
	}

	@Test
	void quitarElPagoConOtraCuantia_409SiAnulariaUnCobroQueNoSeVio_200SiYaNoHayPago() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		assertEquals(200, estado(cambiar(inscripcion, leer(inscripcion, ana), 20.0, true), ana));
		Leido pantallaDeBerta = leer(inscripcion, berta);
		assertEquals(200, estado(cambiar(inscripcion, leer(inscripcion, ana), 20.0, false), ana));
		assertEquals(200, estado(cambiar(inscripcion, leer(inscripcion, ana), 25.0, false), ana));

		// Ya está sin pagar: es lo que Berta pide. No pierde la cuantía de Ana.
		assertEquals(200, estado(cambiar(inscripcion, pantallaDeBerta, 20.0, false), berta));
		assertEstado(inscripcion, 25.0, false);

		// Ana lo cobra otra vez, a 25 €: es otro cobro, que Berta no ha visto.
		assertEquals(200, estado(cambiar(inscripcion, leer(inscripcion, ana), 25.0, true), ana));
		Foto cobrado = foto(inscripcion);
		assertEquals(List.of("ANULADO", "ACTIVO"), estadosDeCobro(inscripcion));
		assertEdicionSimultanea(peticion(cambiar(inscripcion, pantallaDeBerta, 20.0, false), berta));
		assertEquals(cobrado, foto(inscripcion));
	}

	@Test
	void nadaCambiado_200_noEscribeNada_aunqueLoLeidoSeaViejo() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		Leido pantallaDeBerta = leer(inscripcion, berta);
		assertEquals(200, estado(cambiar(inscripcion, leer(inscripcion, ana), 25.0, true), ana));
		Foto antes = foto(inscripcion);
		assertEquals(200, estado(cambiar(inscripcion, pantallaDeBerta, 20.0, false), berta));
		assertEquals(antes, foto(inscripcion));
	}

	// ================================================================== reintentos

	@Test
	void reintentoIdentico_unSoloCobro_yLasFechasDePagoNoSeMueven() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		Leido leido = leer(inscripcion, ana);
		assertEquals(200, estado(cambiar(inscripcion, leido, 25.0, true), ana));
		envejecerFechasDePago(inscripcion);
		Foto antes = foto(inscripcion);
		assertEquals(200, estado(cambiar(inscripcion, leido, 25.0, true), ana));
		assertEquals(antes, foto(inscripcion), "ni otro cobro ni otra fecha de pago");
		assertEquals(List.of("ACTIVO"), estadosDeCobro(inscripcion));

		// Y al quitarlo, lo mismo: el segundo intento no hace nada.
		Leido pagado = leer(inscripcion, ana);
		assertEquals(200, estado(cambiar(inscripcion, pagado, 25.0, false), ana));
		Foto anulado = foto(inscripcion);
		assertEquals(200, estado(cambiar(inscripcion, pagado, 25.0, false), ana));
		assertEquals(anulado, foto(inscripcion));
		assertEquals(List.of("ANULADO"), estadosDeCobro(inscripcion));
	}

	@Test
	void dosPagosALaVez_unSoloCobroActivo() throws Exception {
		for (int vuelta = 0; vuelta < 5; vuelta++) {
			long inscripcion = inscripcionConCargo(e.aA);
			Leido leido = leer(inscripcion, ana);
			assertEquals(List.of(200, 200), enParalelo(() -> estado(cambiar(inscripcion, leido, 20.0, true), ana),
					() -> estado(cambiar(inscripcion, leido, 20.0, true), berta)));
			assertEquals(List.of("ACTIVO"), estadosDeCobro(inscripcion));
			assertEstado(inscripcion, 20.0, true);
		}
	}

	@Test
	void pagoYCuantiaALaVez_nuncaQuedaUnCobroConOtroImporte() throws Exception {
		for (int vuelta = 0; vuelta < 5; vuelta++) {
			long inscripcion = inscripcionConCargo(e.aA);
			Leido leido = leer(inscripcion, ana);
			List<Integer> estados = enParalelo(() -> estado(cambiar(inscripcion, leido, 20.0, true), ana),
					() -> estado(cambiar(inscripcion, leido, 25.0, false), berta));
			if (estados.get(0) == 200) {
				assertEquals(List.of(200, 409), estados);
				assertEstado(inscripcion, 20.0, true);
				assertEquals(List.of("ACTIVO"), estadosDeCobro(inscripcion));
			} else {
				assertEquals(List.of(409, 200), estados);
				assertEstado(inscripcion, 25.0, false);
				assertTrue(estadosDeCobro(inscripcion).isEmpty());
			}
		}
	}

	// ================================================================== se compara con la fila bloqueada y releída

	/** Berta espera al bloqueo del cargo mientras otra transacción lo cobra: compara con lo que hay tras esperar. */
	@Test
	void cuantiaMientrasOtroCobra_seComparaTrasElBloqueo_409_cobroIntacto() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		long cargo = cargoDe(inscripcion);
		int estado = mientrasSeBloqueaElCargo(inscripcion, cambiar(inscripcion, new Leido(20.0, false), 25.0, false),
				List.of("UPDATE producto_alumno SET pagado = 1, fecha_pago = NOW(6) WHERE id = " + cargo,
						"UPDATE alumno_convocatoria SET pagado = 1, fecha_pago = '2026-01-02' WHERE id = " + inscripcion,
						"INSERT INTO cobro (organizacion_id, producto_alumno_id, sede_id, importe, metodo, fecha_cobro, "
								+ "origen, estado) VALUES (" + e.org + ", " + cargo + ", " + e.sA
								+ ", 20.00, 'EFECTIVO', NOW(6), 'CONVOCATORIA', 'ACTIVO')"));
		assertEquals(409, estado);
		assertEstado(inscripcion, 20.0, true);
		assertEquals(List.of("ACTIVO"), estadosDeCobro(inscripcion));
	}

	/** Lo mismo al cobrar: la cuantía cambió mientras esperaba → 409 sin cobro. */
	@Test
	void cobroMientrasOtroCambiaLaCuantia_409_sinCobro() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		int estado = mientrasSeBloqueaElCargo(inscripcion, cambiar(inscripcion, new Leido(20.0, false), 20.0, true),
				List.of("UPDATE producto_alumno SET precio = 25.0 WHERE id = " + cargoDe(inscripcion),
						"UPDATE alumno_convocatoria SET cuantia_examen = 25.0 WHERE id = " + inscripcion));
		assertEquals(409, estado);
		assertEstado(inscripcion, 25.0, false);
		assertTrue(estadosDeCobro(inscripcion).isEmpty());
	}

	/** La inscripción se guarda desde lo releído: cambiar la cuantía no reescribe el pago con la copia vieja. */
	@Test
	void cuantiaMientrasOtroQuitaElPago_noReescribeElPagoViejo() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		long cargo = cargoDe(inscripcion);
		jdbc.update("UPDATE producto_alumno SET pagado = 1, fecha_pago = NOW(6) WHERE id = ?", cargo);
		jdbc.update("UPDATE alumno_convocatoria SET pagado = 1, fecha_pago = '2026-01-02' WHERE id = ?", inscripcion);
		int estado = mientrasSeBloqueaElCargo(inscripcion, cambiar(inscripcion, new Leido(20.0, true), 25.0, true),
				List.of("UPDATE producto_alumno SET pagado = 0, fecha_pago = NULL WHERE id = " + cargo,
						"UPDATE alumno_convocatoria SET pagado = 0, fecha_pago = NULL WHERE id = " + inscripcion));
		assertEquals(200, estado);
		assertEstado(inscripcion, 25.0, false);
		assertTrue(estadosDeCobro(inscripcion).isEmpty(), "cambiar la cuantía no registra un cobro");
	}

	// ================================================================== pago y cuantía en la misma petición

	@Test
	void pagarConCuantiaNueva_200_cobraLaCuantiaNueva() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		assertEquals(200, estado(cambiar(inscripcion, leer(inscripcion, ana), 25.0, true), ana));
		assertEstado(inscripcion, 25.0, true);
		List<Map<String, Object>> cobros = cobros(inscripcion);
		assertEquals(1, cobros.size());
		assertEquals(0, new BigDecimal("25.00").compareTo((BigDecimal) cobros.get(0).get("importe")));
	}

	@Test
	void quitarElPagoYCambiarLaCuantiaALaVez_409_conYSinLoLeido_sinCambios() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		assertEquals(200, estado(cambiar(inscripcion, leer(inscripcion, ana), 20.0, true), ana));
		Foto antes = foto(inscripcion);
		for (MockHttpServletRequestBuilder peticion : List.of(
				cambiar(inscripcion, new Leido(20.0, true), 25.0, false), cambiar(inscripcion, null, 25.0, false))) {
			MvcResult r = peticion(peticion, berta);
			assertEquals(409, r.getResponse().getStatus(), r.getResponse().getContentAsString());
			assertEquals(CobroService.QUITAR_EL_PAGO_ANTES, cuerpo(r).get("mensaje").asText());
			assertEquals(antes, foto(inscripcion));
		}
		// En dos pasos, sí.
		assertEquals(200, estado(cambiar(inscripcion, new Leido(20.0, true), 20.0, false), berta));
		assertEquals(200, estado(cambiar(inscripcion, new Leido(20.0, false), 25.0, false), berta));
		assertEstado(inscripcion, 25.0, false);
		assertEquals(List.of("ANULADO"), estadosDeCobro(inscripcion));
	}

	/** Cuenta lo que la persona cambió, no lo viejo reenviado: si otro ya quitó el pago, no hay nada que anular. */
	@Test
	void quitarElPagoYCambiarLaCuantia_siOtroYaLoQuito_200() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		assertEquals(200, estado(cambiar(inscripcion, new Leido(20.0, false), 20.0, true), ana));
		assertEquals(200, estado(cambiar(inscripcion, new Leido(20.0, true), 20.0, false), ana));
		assertEquals(200, estado(cambiar(inscripcion, new Leido(20.0, true), 25.0, false), berta));
		assertEstado(inscripcion, 25.0, false);
		assertEquals(List.of("ANULADO"), estadosDeCobro(inscripcion));
	}

	// ================================================================== sin «antes» (pantallas viejas)

	@Test
	void sinLoLeido_comoSiempre_peroLaFechaDePagoNoSeMueveSiNadaCambia() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		assertEquals(200, estado(cambiar(inscripcion, null, 25.0, false), ana));
		assertEstado(inscripcion, 25.0, false);
		assertEquals(200, estado(cambiar(inscripcion, null, 25.0, true), ana));
		assertEstado(inscripcion, 25.0, true);
		envejecerFechasDePago(inscripcion);
		Foto antes = foto(inscripcion);
		assertEquals(200, estado(cambiar(inscripcion, null, 25.0, true), ana));
		assertEquals(antes, foto(inscripcion));
		assertEquals(200, estado(cambiar(inscripcion, null, 25.0, false), ana));
		assertEstado(inscripcion, 25.0, false);
		assertEquals(List.of("ANULADO"), estadosDeCobro(inscripcion));
	}

	@Test
	void loLeidoNulo_esComoNoEnviarlo() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		assertEquals(200, estado(conCuerpo(inscripcion, "{\"cuantiaExamen\":25.0,\"pagado\":true,\"antes\":null}"), ana));
		assertEstado(inscripcion, 25.0, true);
	}

	// ================================================================== petición mal formada

	@Test
	void loLeidoIncompleto_400_sinCambios() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		Foto antes = foto(inscripcion);
		for (String leido : List.of("{}", "{\"cuantiaExamen\":20.0}", "{\"pagado\":false}",
				"{\"cuantiaExamen\":20.0,\"pagado\":null}")) {
			MvcResult r = peticion(
					conCuerpo(inscripcion, "{\"cuantiaExamen\":25.0,\"pagado\":true,\"antes\":" + leido + "}"), ana);
			assertEquals(400, r.getResponse().getStatus(), leido);
			assertFalse(cuerpo(r).path("mensaje").asText().isBlank());
			assertEquals(antes, foto(inscripcion), leido);
		}
		assertEquals(400, estado(conCuerpo(inscripcion,
				"{\"cuantiaExamen\":25.0,\"antes\":{\"cuantiaExamen\":20.0,\"pagado\":false}}"), ana), "falta el pago nuevo");
		assertEquals(antes, foto(inscripcion));
	}

	@Test
	void cuantiaLeidaNula_esUnValorValido_ySeCompara() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		// La pantalla dice que no había cuantía, pero hay 20 €: cambiarla a 25 € sería pisar la de otra persona.
		assertEdicionSimultanea(peticion(cambiar(inscripcion, new Leido(null, false), 25.0, false), ana));
		assertEstado(inscripcion, 20.0, false);
	}

	@Test
	void precioNoValido_400_sinCambios() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		Foto antes = foto(inscripcion);
		assertEquals(400, estado(cambiar(inscripcion, leer(inscripcion, ana), 20.005, false), ana));
		assertEquals(400, estado(cambiar(inscripcion, leer(inscripcion, ana), -1.0, false), ana));
		assertEquals(antes, foto(inscripcion));
	}

	// ================================================================== las reglas de siempre

	@Test
	void cobroEnUnaEntregaDeCaja_quitarElPago409_cambiarLaCuantia409_sinCambios() throws Exception {
		long inscripcion = inscripcionConCargo(e.aA);
		assertEquals(200, estado(cambiar(inscripcion, leer(inscripcion, ana), 20.0, true), ana));
		jdbc.update("""
				INSERT INTO entrega_caja (organizacion_id, sede_id, entregado_por_usuario_id, recibido_por_usuario_id,
				  importe_declarado, importe_contado, fecha) VALUES (?, ?, ?, ?, 20, 20, NOW(6))""", e.org, e.sA,
				e.gestor, e.gestor);
		jdbc.update("UPDATE cobro SET entrega_caja_id = (SELECT MAX(id) FROM entrega_caja WHERE organizacion_id = ?) "
				+ "WHERE producto_alumno_id = ?", e.org, cargoDe(inscripcion));
		Foto antes = foto(inscripcion);

		String conLoLeido = mensajeDe409(cambiar(inscripcion, new Leido(20.0, true), 20.0, false));
		assertEquals(mensajeDe409(cambiar(inscripcion, null, 20.0, false)), conLoLeido, "el mismo aviso que siempre");
		assertPagadoPorOtraPersona(peticion(cambiar(inscripcion, new Leido(20.0, false), 25.0, false), ana));
		assertEquals(antes, foto(inscripcion));
	}

	@Test
	void inscripcionSinCargo_lasMismasReglas_sinCobros() throws Exception {
		long inscripcion = inscripcionSinCargo(e.aA);
		assertEquals(200, estado(cambiar(inscripcion, new Leido(20.0, false), 20.0, true), ana));
		assertEquals(true, filaInscripcion(inscripcion).get("pagado"));
		jdbc.update("UPDATE alumno_convocatoria SET fecha_pago = '2026-01-02' WHERE id = ?", inscripcion);
		Map<String, Object> pagada = filaInscripcion(inscripcion);

		assertEquals(200, estado(cambiar(inscripcion, new Leido(20.0, false), 20.0, true), ana), "reintento");
		assertEquals(pagada, filaInscripcion(inscripcion));
		assertEquals(200, estado(cambiar(inscripcion, null, 20.0, true), ana));
		assertEquals(pagada, filaInscripcion(inscripcion), "sin lo leído tampoco se mueve la fecha");
		// Pantalla vieja que cambia la cuantía: ni quita el pago ni cambia la cuantía de un examen pagado.
		assertPagadoPorOtraPersona(peticion(cambiar(inscripcion, new Leido(20.0, false), 25.0, false), ana));
		assertEquals(CobroService.QUITAR_EL_PAGO_ANTES, mensajeDe409(cambiar(inscripcion, null, 25.0, false)));
		assertEquals(CobroService.QUITAR_EL_PAGO_ANTES,
				mensajeDe409(cambiar(inscripcion, new Leido(20.0, true), 25.0, false)));
		assertEquals(pagada, filaInscripcion(inscripcion));

		assertEquals(200, estado(cambiar(inscripcion, new Leido(20.0, true), 20.0, false), ana));
		assertEquals(200, estado(cambiar(inscripcion, new Leido(20.0, true), 25.0, true), ana));
		Map<String, Object> fila = filaInscripcion(inscripcion);
		assertEquals(false, fila.get("pagado"), "cambiar la cuantía no vuelve a marcar el pago");
		assertEquals(25.0, ((Number) fila.get("cuantia_examen")).doubleValue());
		assertNull(fila.get("fecha_pago"));
	}

	@Test
	void inscripcionSinCargo_pagoYCuantiaALaVez_unaDeLasDosRecibe409() throws Exception {
		for (int vuelta = 0; vuelta < 5; vuelta++) {
			long inscripcion = inscripcionSinCargo(e.aA);
			Leido leido = leer(inscripcion, ana);
			List<Integer> estados = enParalelo(() -> estado(cambiar(inscripcion, leido, 20.0, true), ana),
					() -> estado(cambiar(inscripcion, leido, 25.0, false), berta));
			Map<String, Object> fila = filaInscripcion(inscripcion);
			boolean pagado = Boolean.TRUE.equals(fila.get("pagado"));
			assertEquals(pagado ? List.of(200, 409) : List.of(409, 200), estados);
			assertEquals(pagado ? 20.0 : 25.0, ((Number) fila.get("cuantia_examen")).doubleValue());
		}
	}

	@Test
	void responsableDeSede_cargoDeOtraSede403_yAlumnoDeOtraSede403_sinCambios() throws Exception {
		String responsable = e.token(jwtService, usuarios, e.respA);
		long deOtraSede = inscripcionConCargo(e.aB);
		Foto antes = foto(deOtraSede);
		assertEquals(403, estado(cambiar(deOtraSede, new Leido(20.0, false), 20.0, true), responsable));
		assertEquals(antes, foto(deOtraSede));

		// Alumno de su sede cuyo cargo sigue en la antigua (369).
		long cargoAntiguo = inscripcionConCargo(e.aA);
		jdbc.update("UPDATE producto_alumno SET sede_id = ? WHERE id = ?", e.sB, cargoDe(cargoAntiguo));
		Foto antesDelSuyo = foto(cargoAntiguo);
		for (boolean pagado : List.of(true, false)) {
			assertEquals(403, estado(cambiar(cargoAntiguo, new Leido(20.0, false), 25.0, pagado), responsable));
		}
		assertEquals(antesDelSuyo, foto(cargoAntiguo));

		long suya = inscripcionConCargo(e.aA);
		assertEquals(200, estado(cambiar(suya, new Leido(20.0, false), 20.0, true), responsable));
		assertEstado(suya, 20.0, true);
	}

	@Test
	void alumnoAnonimizado_409_sinCambios() throws Exception {
		long alumno = e.alumno("LOLEIDOANONIMO" + e.marca, e.sA, false);
		long inscripcion = inscripcionConCargo(alumno);
		jdbc.update("UPDATE alumno SET anonimizado_en = NOW(6) WHERE id = ?", alumno);
		Foto antes = foto(inscripcion);
		assertEquals(409, estado(cambiar(inscripcion, new Leido(20.0, false), 20.0, true), ana));
		assertEquals(409, estado(cambiar(inscripcion, new Leido(20.0, false), 25.0, false), ana));
		assertEquals(antes, foto(inscripcion));
	}

	// ================================================================== efectos posteriores

	@Test
	void cambiarSoloLaCuantia_noTocaElDerechoAExamenNiLaFechaDeGrado() throws Exception {
		long alumno = e.alumno("LOLEIDOEFECTOS" + e.marca, e.sA, true);
		e.taekwondo(alumno, true);
		// Derecho ganado con otro examen, y sin fecha de grado.
		jdbc.update("UPDATE alumno SET tiene_derecho_examen = 1 WHERE id = ?", alumno);
		long inscripcion = inscripcionConCargo(alumno);
		assertEquals(200, estado(cambiar(inscripcion, new Leido(20.0, false), 25.0, false), ana));
		assertEstado(inscripcion, 25.0, false);
		assertTrue(derecho(alumno));
		assertNull(jdbc.queryForObject("SELECT fecha_grado FROM alumno_deporte WHERE alumno_id = ?", java.sql.Date.class,
				alumno));
	}

	/** Los efectos van después de la transacción del cobro: si el primer intento se cortó ahí, el reintento los completa. */
	@Test
	void reintentoDelPago_completaElDerechoAExamen() throws Exception {
		long alumno = e.alumno("LOLEIDOREINTENTO" + e.marca, e.sA, true);
		long inscripcion = inscripcionConCargo(alumno);
		assertEquals(200, estado(cambiar(inscripcion, new Leido(20.0, false), 20.0, true), ana));
		assertTrue(derecho(alumno));
		jdbc.update("UPDATE alumno SET tiene_derecho_examen = 0 WHERE id = ?", alumno);
		assertEquals(200, estado(cambiar(inscripcion, new Leido(20.0, false), 20.0, true), ana));
		assertTrue(derecho(alumno));
		assertEquals(200, estado(cambiar(inscripcion, new Leido(20.0, true), 20.0, false), ana));
		assertFalse(derecho(alumno));
	}

	// ------------------------------------------------------------------ utilidades

	/** Lo que una pantalla tiene de la inscripción. */
	private record Leido(Double cuantia, boolean pagado) {
	}

	/** Todo lo que el PUT puede tocar: cobros, cargo (nulo si no tiene) e inscripción. */
	private record Foto(List<Map<String, Object>> cobros, Map<String, Object> cargo, Map<String, Object> inscripcion) {
	}

	private Foto foto(long inscripcion) {
		Long cargo = cargoDe(inscripcion);
		return new Foto(cobros(inscripcion), cargo == null ? null : filaCargo(cargo), filaInscripcion(inscripcion));
	}

	/** Lo leído de la API, por la ruta de la pantalla. */
	private Leido leer(long inscripcion, String token) throws Exception {
		long convocatoria = jdbc.queryForObject("SELECT convocatoria_id FROM alumno_convocatoria WHERE id = ?",
				Long.class, inscripcion);
		MvcResult r = peticion(get("/api/convocatorias/" + convocatoria + "/alumnos"), token);
		assertEquals(200, r.getResponse().getStatus());
		for (JsonNode fila : cuerpo(r)) {
			if (fila.get("id").asLong() == inscripcion) {
				assertFalse(fila.has("antes"), "lo leído es solo de entrada");
				return new Leido(fila.get("cuantiaExamen").isNull() ? null : fila.get("cuantiaExamen").asDouble(),
						fila.get("pagado").asBoolean());
			}
		}
		throw new AssertionError("La inscripción " + inscripcion + " no sale en la convocatoria");
	}

	private static MockHttpServletRequestBuilder cambiar(long inscripcion, Leido antes, Double cuantia, boolean pagado) {
		String leido = antes == null ? ""
				: ",\"antes\":{\"cuantiaExamen\":" + antes.cuantia() + ",\"pagado\":" + antes.pagado() + "}";
		return conCuerpo(inscripcion, "{\"cuantiaExamen\":" + cuantia + ",\"pagado\":" + pagado + leido + "}");
	}

	private static MockHttpServletRequestBuilder conCuerpo(long inscripcion, String cuerpo) {
		return put("/api/convocatorias/alumno/" + inscripcion).contentType(MediaType.APPLICATION_JSON).content(cuerpo);
	}

	private void assertEdicionSimultanea(MvcResult r) throws Exception {
		assertEquals(409, r.getResponse().getStatus(), r.getResponse().getContentAsString());
		JsonNode cuerpo = cuerpo(r);
		assertEquals("EDICION_SIMULTANEA", cuerpo.path("codigo").asText());
		assertEquals(json.readTree("[\"cuantiaExamen\"]"), cuerpo.get("campos"));
		assertEquals(3, cuerpo.size(), "solo mensaje, codigo y campos: " + cuerpo);
		String mensaje = cuerpo.path("mensaje").asText();
		assertFalse(mensaje.isBlank());
		assertFalse(mensaje.matches(".*\\d.*"), "sin valores en el mensaje: " + mensaje);
	}

	private void assertPagadoPorOtraPersona(MvcResult r) throws Exception {
		assertEquals(409, r.getResponse().getStatus(), r.getResponse().getContentAsString());
		assertEquals(json.readTree("""
				{"codigo":"EDICION_SIMULTANEA","campos":["pagado"],"mensaje":"Otra persona ha marcado este examen como \
				pagado mientras lo tenías abierto. No se ha cambiado la cuantía."}"""), cuerpo(r));
	}

	private String mensajeDe409(MockHttpServletRequestBuilder peticion) throws Exception {
		MvcResult r = peticion(peticion, ana);
		assertEquals(409, r.getResponse().getStatus(), r.getResponse().getContentAsString());
		return cuerpo(r).get("mensaje").asText();
	}

	private void assertEstado(long inscripcion, double cuantia, boolean pagado) {
		Map<String, Object> cargo = filaCargo(cargoDe(inscripcion));
		Map<String, Object> fila = filaInscripcion(inscripcion);
		assertEquals(cuantia, ((Number) fila.get("cuantia_examen")).doubleValue(), "cuantía de la inscripción");
		assertEquals(pagado, fila.get("pagado"), "pago de la inscripción");
		assertEquals(cuantia, ((Number) cargo.get("precio")).doubleValue(), "precio del cargo");
		assertEquals(pagado, cargo.get("pagado"), "pago del cargo");
		assertEquals(pagado, cargo.get("fecha_pago") != null, "fecha de pago del cargo");
		assertEquals(pagado, fila.get("fecha_pago") != null, "fecha de pago de la inscripción");
	}

	private void envejecerFechasDePago(long inscripcion) {
		jdbc.update("UPDATE producto_alumno SET fecha_pago = '2026-01-02 10:00:00' WHERE id = ?", cargoDe(inscripcion));
		jdbc.update("UPDATE alumno_convocatoria SET fecha_pago = '2026-01-02' WHERE id = ?", inscripcion);
	}

	/** Con el cargo bloqueado por otra transacción, envía la petición, comprueba que espera, aplica el SQL y confirma. */
	private int mientrasSeBloqueaElCargo(long inscripcion, MockHttpServletRequestBuilder peticion, List<String> sql)
			throws Exception {
		ExecutorService hilo = Executors.newSingleThreadExecutor();
		try (Connection otra = dataSource.getConnection()) {
			otra.setAutoCommit(false);
			try (PreparedStatement bloqueo = otra.prepareStatement(
					"SELECT id FROM producto_alumno WHERE id = ? FOR UPDATE")) {
				bloqueo.setLong(1, cargoDe(inscripcion));
				bloqueo.executeQuery().close();
			}
			Future<Integer> put = hilo.submit(() -> estado(peticion, berta));
			EsperaDeBloqueo.deTransacciones(1, put);
			for (String sentencia : sql) {
				try (PreparedStatement s = otra.prepareStatement(sentencia)) {
					s.executeUpdate();
				}
			}
			otra.commit();
			return put.get(60, TimeUnit.SECONDS);
		} finally {
			hilo.shutdownNow();
		}
	}

	private long inscripcionConCargo(long alumno) {
		jdbc.update("""
				INSERT INTO producto_alumno (alumno_id, concepto, precio, cantidad, pagado, fecha_asignacion,
				  organizacion_id, sede_id)
				VALUES (?, 'DERECHO A EXAMEN LO LEIDO', 20.0, 1, 0, NOW(), ?,
				  (SELECT sede_principal_id FROM alumno WHERE id = ?))""", alumno, e.org, alumno);
		return inscripcion(alumno, jdbc.queryForObject("SELECT MAX(id) FROM producto_alumno WHERE organizacion_id = ?",
				Long.class, e.org));
	}

	/** Inscripción antigua sin cargo, sin pagar. */
	private long inscripcionSinCargo(long alumno) {
		return inscripcion(alumno, null);
	}

	private long inscripcion(long alumno, Long cargo) {
		jdbc.update("INSERT INTO convocatoria (fecha_convocatoria, organizacion_id, disciplina_id) VALUES "
				+ "('2026-06-01', ?, ?)", e.org, e.disciplina);
		long convocatoria = jdbc.queryForObject("SELECT MAX(id) FROM convocatoria WHERE organizacion_id = ?",
				Long.class, e.org);
		jdbc.update("""
				INSERT INTO alumno_convocatoria (cuantia_examen, pagado, alumno_id, convocatoria_id, grado_actual,
				  grado_siguiente, organizacion_id, producto_alumno_id) VALUES (20, 0, ?, ?, NULL, NULL, ?, ?)""",
				alumno, convocatoria, e.org, cargo);
		return jdbc.queryForObject("SELECT id FROM alumno_convocatoria WHERE alumno_id = ? AND convocatoria_id = ?",
				Long.class, alumno, convocatoria);
	}

	private Long cargoDe(long inscripcion) {
		return jdbc.queryForObject("SELECT producto_alumno_id FROM alumno_convocatoria WHERE id = ?", Long.class,
				inscripcion);
	}

	private List<Map<String, Object>> cobros(long inscripcion) {
		return jdbc.queryForList("SELECT * FROM cobro WHERE producto_alumno_id = ? ORDER BY id", cargoDe(inscripcion));
	}

	private List<String> estadosDeCobro(long inscripcion) {
		return cobros(inscripcion).stream().map(cobro -> (String) cobro.get("estado")).toList();
	}

	private Map<String, Object> filaCargo(long cargo) {
		return jdbc.queryForMap("SELECT * FROM producto_alumno WHERE id = ?", cargo);
	}

	private Map<String, Object> filaInscripcion(long inscripcion) {
		return jdbc.queryForMap("SELECT * FROM alumno_convocatoria WHERE id = ?", inscripcion);
	}

	private boolean derecho(long alumno) {
		return Boolean.TRUE.equals(
				jdbc.queryForObject("SELECT tiene_derecho_examen FROM alumno WHERE id = ?", Boolean.class, alumno));
	}

	private JsonNode cuerpo(MvcResult r) throws Exception {
		return json.readTree(r.getResponse().getContentAsString(StandardCharsets.UTF_8));
	}

	private int estado(MockHttpServletRequestBuilder peticion, String token) throws Exception {
		return peticion(peticion, token).getResponse().getStatus();
	}

	private MvcResult peticion(MockHttpServletRequestBuilder peticion, String token) throws Exception {
		return mvc.perform(peticion.cookie(new Cookie("jwt", token))).andReturn();
	}

	/** Las dos a la vez en hilos distintos; los estados, en el orden de las acciones. */
	private static List<Integer> enParalelo(Callable<Integer> primera, Callable<Integer> segunda) throws Exception {
		ExecutorService executor = Executors.newFixedThreadPool(2);
		CountDownLatch preparados = new CountDownLatch(2);
		CountDownLatch salida = new CountDownLatch(1);
		try {
			List<Future<Integer>> futuros = new ArrayList<>();
			for (Callable<Integer> accion : List.of(primera, segunda)) {
				futuros.add(executor.submit(() -> {
					preparados.countDown();
					if (!salida.await(10, TimeUnit.SECONDS)) {
						throw new IllegalStateException("No arrancaron ambas peticiones.");
					}
					return accion.call();
				}));
			}
			assertTrue(preparados.await(10, TimeUnit.SECONDS));
			salida.countDown();
			List<Integer> estados = new ArrayList<>();
			for (Future<Integer> futuro : futuros) {
				estados.add(futuro.get(60, TimeUnit.SECONDS));
			}
			return estados;
		} finally {
			salida.countDown();
			executor.shutdownNow();
		}
	}
}
