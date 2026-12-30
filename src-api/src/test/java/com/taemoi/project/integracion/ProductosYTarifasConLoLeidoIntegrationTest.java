package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.math.BigDecimal;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Future;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.entities.Producto;
import com.taemoi.project.entities.Tarifa;
import com.taemoi.project.repositories.ProductoRepository;
import com.taemoi.project.services.ProductoService;
import com.taemoi.project.organizacion.TenantContext;

/**
 * Editar un producto ({@code PUT /api/productos/{id}}) y las tarifas de la escuela ({@code PUT /api/admin/tarifas})
 * enviando también lo que la pantalla leyó ({@code antes}), contra MySQL (ediciones simultáneas, pieza 6): solo se guarda
 * lo que la persona cambió y, si otra cambió lo mismo, 409 sin guardar nada. Sin {@code antes}, como hasta ahora.
 */
class ProductosYTarifasConLoLeidoIntegrationTest extends CrucesDeFicha {

	private static final String COLETILLA = " abierto. No se ha guardado nada: copia lo que hayas escrito y recarga la página.";
	private static final String COLETILLA_TARIFA = COLETILLA.replace("abierto", "abierta");

	@Autowired ObjectMapper json;
	@Autowired ProductoService productoService;
	@Autowired ProductoRepository productos;
	@Autowired PlatformTransactionManager transacciones;

	private int numero;

	// ------------------------------------------------------------------ productos

	@Test
	void producto_precioCambiadoPorOtraPersona_409_yNoSeGuardaNada() throws Exception {
		long id = producto("GORRA", "15");
		precioDelProducto(id, "18");
		Map<String, Object> antes = fila("producto", id);

		MvcResult r = peticion(producto(id, cuerpo("GORRA NUEVA", "20", "true", leido("GORRA", "15", "false"))));

		assertConflicto(r, "Otra persona ha cambiado el precio del producto «GORRA» mientras lo tenías" + COLETILLA, "precio");
		assertEquals(antes, fila("producto", id), "ni el precio ni el nombre ni la marca");
	}

	@Test
	void producto_cambiarElNombreDesdeUnFormularioViejo_conservaElPrecioYLaMarcaNuevos() throws Exception {
		long id = producto("GORRA", "15");
		jdbc.update("UPDATE producto SET precio = 18, vendible_profesor = TRUE WHERE id = ?", id);

		JsonNode respuesta = ok(producto(id, cuerpo("GORRA NUEVA", "15", "false", leido("GORRA", "15", "false"))));

		assertProducto(id, "GORRA NUEVA", 18.0, true);
		assertEquals(json.readTree("{\"id\":" + id + ",\"concepto\":\"GORRA NUEVA\",\"precio\":18.0,\"vendibleProfesor\":true}"),
				respuesta, "lo que queda guardado, con el JSON de siempre");
	}

	@Test
	void producto_cambiarElPrecioOLaMarca_conservaElNombreNuevo() throws Exception {
		long id = producto("GORRA", "15");
		jdbc.update("UPDATE producto SET concepto = 'GORRA ROJA' WHERE id = ?", id);

		ok(producto(id, cuerpo("GORRA", "16.5", "false", leido("GORRA", "15", "false"))));
		assertProducto(id, "GORRA ROJA", 16.5, false);
		ok(producto(id, cuerpo("GORRA", "15", "true", leido("GORRA", "15", "false"))));
		assertProducto(id, "GORRA ROJA", 16.5, true);
	}

	@Test
	void producto_elMismoNombreCambiadoPorDos_409_conElNombreQueLeyo() throws Exception {
		long id = producto("GORRA", "15");
		jdbc.update("UPDATE producto SET concepto = 'GORRA ROJA', precio = 18 WHERE id = ?", id);
		MvcResult r = peticion(producto(id, cuerpo("GORRA AZUL", "16", "false", leido("GORRA", "15", "false"))));
		assertConflicto(r, "Otra persona ha cambiado el nombre y el precio del producto «GORRA» mientras lo tenías" + COLETILLA,
				"concepto", "precio");
		assertProducto(id, "GORRA ROJA", 18.0, false);
	}

	@Test
	void producto_sinLaMarcaEnLaPeticion_noSeToca() throws Exception {
		long id = producto("GORRA", "15");
		jdbc.update("UPDATE producto SET vendible_profesor = TRUE WHERE id = ?", id);
		ok(producto(id, "{\"concepto\":\"GORRA\",\"precio\":16,\"antes\":" + leido("GORRA", "15", "false") + "}"));
		assertProducto(id, "GORRA", 16.0, true);
	}

	@Test
	void producto_repetirLoMismo_oLoMismoQueOtraPersona_noEsUnConflicto() throws Exception {
		long id = producto("GORRA", "15");
		String peticion = cuerpo("GORRA", "20", "true", leido("GORRA", "15", "false"));
		ok(producto(id, peticion));
		ok(producto(id, peticion));
		assertProducto(id, "GORRA", 20.0, true);
	}

	@Test
	void producto_elMismoPrecioConOtraEscritura_noEsUnCambio() throws Exception {
		long id = producto("GORRA", "15");
		precioDelProducto(id, "18");
		for (String precio : List.of("15", "15.0", "15.00", "\"15\"")) {
			ok(producto(id, cuerpo("GORRA " + precio.length(), precio, "false",
					leido((String) fila("producto", id).get("concepto"), "15", "false"))));
			assertEquals(18.0, fila("producto", id).get("precio"), precio);
		}
	}

	/** El precio que falta en lo leído es «se leyó vacío»: si hay otra cosa, avisa y no la pisa. */
	@Test
	void producto_loLeidoIncompleto_409() throws Exception {
		long id = producto("GORRA", "15");
		MvcResult r = peticion(producto(id, cuerpo("GORRA", "20", "false", "{}")));
		assertConflicto(r, "Otra persona ha cambiado el precio de este producto mientras lo tenías" + COLETILLA, "precio");
		assertProducto(id, "GORRA", 15.0, false);
	}

	@Test
	void producto_lasReglasSoloValenParaLoQueCambia() throws Exception {
		// Una mensualidad con cargos no se puede renombrar; el nombre que cambió otra persona no es un cambio de esta.
		long id = producto("CUOTA", "30");
		jdbc.update("UPDATE producto SET codigo = ?, tipo = 'MENSUALIDAD' WHERE id = ?", "CUOTA_IT_" + id, id);
		cargo(alumno(), null, id);
		jdbc.update("UPDATE producto SET concepto = 'CUOTA MES' WHERE id = ?", id);
		ok(producto(id, cuerpo("CUOTA", "32", "false", leido("CUOTA", "30", "false"))));
		assertProducto(id, "CUOTA MES", 32.0, false);

		MvcResult r = peticion(producto(id, cuerpo("OTRA", "33", "false", leido("CUOTA MES", "32", "false"))));
		assertEquals(400, r.getResponse().getStatus());
		assertTrue(cuerpo(r).contains("ya tiene cargos"), cuerpo(r));

		// Un precio antiguo con tres decimales que la persona no toca no impide guardar lo demás; uno nuevo, sí.
		precioDelProducto(id, "3.335");
		ok(producto(id, cuerpo("CUOTA MES", "3.335", "true", leido("CUOTA MES", "3.335", "false"))));
		for (String malo : List.of("3.336", "-1", "\"NaN\"")) {
			assertEquals(400, estado(producto(id, cuerpo("CUOTA MES", malo, "false", leido("CUOTA MES", "3.335", "true")))), malo);
		}
		assertProducto(id, "CUOTA MES", 3.335, true);
	}

	@Test
	void producto_sinLoLeido_comoHoy() throws Exception {
		long id = producto("GORRA", "15");
		jdbc.update("UPDATE producto SET precio = 18, vendible_profesor = TRUE WHERE id = ?", id);
		ok(producto(id, "{\"id\":999,\"concepto\":\"GORRA VIEJA\",\"precio\":15,\"tipo\":\"EXAMEN\",\"loQueSea\":{\"a\":1}}"));
		assertProducto(id, "GORRA VIEJA", 15.0, true);
		assertEquals("OTRO", fila("producto", id).get("tipo"));
		ok(producto(id, "{\"concepto\":\"GORRA VIEJA\",\"vendibleProfesor\":false,\"antes\":null}"));
		assertProducto(id, "GORRA VIEJA", null, false);
	}

	@Test
	void producto_deOtraEscuelaOInexistente_404() throws Exception {
		EscuelaConSedesDePrueba otra = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-lo-leido-otra");
		jdbc.update("INSERT INTO producto (concepto, precio, organizacion_id) VALUES ('AJENO', 30.0, ?)", otra.org);
		long ajeno = jdbc.queryForObject("SELECT MAX(id) FROM producto WHERE organizacion_id = ?", Long.class, otra.org);
		Map<String, Object> antes = fila("producto", ajeno);
		for (long id : List.of(ajeno, Long.MAX_VALUE)) {
			assertEquals(404, estado(producto(id, cuerpo("MIO", "1", "true", leido("AJENO", "30", "false")))));
			assertEquals(404, estado(producto(id, cuerpo("MIO", "1", "true", "null"))));
		}
		assertEquals(antes, fila("producto", ajeno));
	}

	/** Con open-in-view la sesión puede tener ya cargado el producto como estaba. */
	@Test
	void producto_conUnaCopiaAnteriorEnLaSesion_seRelee() throws Exception {
		long id = producto("GORRA", "15");
		enSesionDePeticion(sesion -> {
			assertNotNull(sesion.find(Producto.class, id));
			precioDelProducto(id, "18");
			assertEquals(409, estado(producto(id, cuerpo("GORRA", "20", "false", leido("GORRA", "15", "false")))));
		});
		assertProducto(id, "GORRA", 18.0, false);
	}

	/**
	 * La marca suelta no bloquea el producto: si otra persona cambia el nombre y el precio entre que se lee y se guarda, se
	 * conservan ({@code @DynamicUpdate} en {@link Producto}).
	 */
	@ParameterizedTest(name = "en bloque: {0}")
	@ValueSource(booleans = {false, true})
	void producto_marcarloMientrasOtraPersonaCambiaElPrecio_conservaElPrecioNuevo(boolean enBloque) {
		long id = producto("GORRA", "15");
		TenantContext.ejecutarCon(e.org, () -> new TransactionTemplate(transacciones).executeWithoutResult(marcar -> {
			assertEquals(15.0, productos.findById(id).orElseThrow().getPrecio());
			// En otro hilo: otra conexión, que confirma antes de que esta transacción escriba.
			CompletableFuture.runAsync(() -> assertEquals(1,
					jdbc.update("UPDATE producto SET concepto = 'GORRA ROJA', precio = 18 WHERE id = ?", id))).join();
			if (enBloque) {
				productoService.marcarVendibleProfesor(Arrays.asList(id), true);
			} else {
				productoService.marcarVendibleProfesor(id, true);
			}
		}));
		assertProducto(id, "GORRA ROJA", 18.0, true);
	}

	@Test
	void producto_dosALaVez() throws Exception {
		sinInterbloqueos("el mismo precio de un producto, en orden", () -> {
			long id = producto("GORRA", "15");
			try (Cruce cruce = new Cruce("producto", id)) {
				Future<Integer> una = cruce.lanzar(producto(id, cuerpo("GORRA", "20", "false", leido("GORRA", "15", "false"))));
				Future<Integer> otra = cruce.lanzar(producto(id, cuerpo("GORRA", "25", "false", leido("GORRA", "15", "false"))));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(una), resultado(otra));
				return cruce.resultado(estados.equals(List.of(200, 409)) && fila("producto", id).get("precio").equals(20.0),
						estados);
			}
		});
		sinInterbloqueos("el mismo precio de un producto, a la vez", () -> {
			long id = producto("GORRA", "15");
			List<Integer> estados = aLaVez(producto(id, cuerpo("GORRA", "20", "false", leido("GORRA", "15", "false"))),
					producto(id, cuerpo("GORRA", "25", "false", leido("GORRA", "15", "false"))));
			Object gana = estados.get(0) == 200 ? 20.0 : 25.0;
			return veredicto(estados.stream().sorted().toList().equals(List.of(200, 409))
					&& gana.equals(fila("producto", id).get("precio")), estados.stream().sorted().toList());
		});
		sinInterbloqueos("el nombre y el precio de un producto, a la vez", () -> {
			long id = producto("GORRA", "15");
			List<Integer> estados = aLaVez(producto(id, cuerpo("GORRA ROJA", "15", "false", leido("GORRA", "15", "false"))),
					producto(id, cuerpo("GORRA", "25", "false", leido("GORRA", "15", "false"))));
			Map<String, Object> fila = fila("producto", id);
			return veredicto(estados.equals(List.of(200, 200)) && "GORRA ROJA".equals(fila.get("concepto"))
					&& fila.get("precio").equals(25.0), estados);
		});
	}

	/** Borrar bloquea los cargos y después el producto; editar, solo el producto. */
	@Test
	void producto_editarYBorrar_sinInterbloqueos() throws Exception {
		for (boolean editarPrimero : List.of(true, false)) {
			sinInterbloqueos("editar un producto con cargos, " + (editarPrimero ? "antes" : "después") + " de borrarlo", () -> {
				long id = producto("GORRA", "15");
				long cargo = cargo(alumno(), null, id);
				MockHttpServletRequestBuilder editar = producto(id,
						cuerpo("GORRA ROJA", "20", "false", leido("GORRA", "15", "false")));
				MockHttpServletRequestBuilder borrar = delete("/api/productos/" + id);
				try (Cruce cruce = new Cruce("producto", id)) {
					Future<Integer> una = cruce.lanzar(editarPrimero ? editar : borrar);
					Future<Integer> otra = cruce.lanzar(editarPrimero ? borrar : editar);
					cruce.soltar();
					List<Integer> estados = List.of(resultado(una), resultado(otra));
					return cruce.resultado(estados.equals(editarPrimero ? List.of(200, 204) : List.of(204, 404))
							&& !existe("producto", id) && fila("producto_alumno", cargo).get("producto_id") == null, estados);
				}
			});
		}
	}

	// ------------------------------------------------------------------ tarifas

	@Test
	void tarifa_precioCambiadoPorOtraPersona_409_todoONadaConVarias() throws Exception {
		long buena = tarifa("28", null, null, true);
		long cambiada = tarifa("30", null, null, true);
		precioDeLaTarifa(cambiada, "35");
		List<Map<String, Object>> antes = List.of(fila("tarifa", buena), fila("tarifa", cambiada));

		MvcResult r = peticion(guardar(general(buena, "29", true, leida("28", true)),
				general(cambiada, "32", true, leida("30", true))));

		assertConflicto(r, "Otra persona ha cambiado el precio de la tarifa «" + nombre(cambiada) + "» mientras la tenías"
				+ COLETILLA_TARIFA, "importe");
		assertEquals(antes, List.of(fila("tarifa", buena), fila("tarifa", cambiada)), "ninguna de las dos");
		assertEquals(List.of(), registro(buena));
		assertEquals(List.of(), registro(cambiada));
	}

	@Test
	void tarifa_activarDesdeUnFormularioViejo_conservaElPrecioNuevo_yRegistraSoloEso() throws Exception {
		long id = tarifa("28", null, null, false);
		precioDeLaTarifa(id, "31.50");

		JsonNode respuesta = ok(guardar(general(id, "28", true, leida("28", false))));

		assertTarifa(id, "31.50", null, null, true);
		assertEquals(List.of("TARIFA CONFIGURADA tarifa=#" + id + " activa=NO->SI"), registro(id));
		assertTrue(respuesta.toString().contains("\"id\":" + id + ","), "la lista completa de siempre");
	}

	@Test
	void tarifa_cambiarElPrecioDesdeUnFormularioViejo_noLaReactiva() throws Exception {
		long id = tarifa("28", null, null, true);
		jdbc.update("UPDATE tarifa SET activa = FALSE WHERE id = ?", id);
		ok(guardar(general(id, "29", true, leida("28", true))));
		assertTarifa(id, "29", null, null, false);
		assertEquals(List.of("TARIFA CONFIGURADA tarifa=#" + id + " importe=28.00->29.00"), registro(id));
	}

	/** Lo que cada persona envía es válido por separado; lo que quedaría, no. */
	@Test
	void tarifa_nuncaQuedaActivaSinPrecio() throws Exception {
		long sinPrecio = tarifa("28", null, null, false);
		precioDeLaTarifa(sinPrecio, null);
		assertNoValida(sinPrecio, "Pon un precio para activar la tarifa «" + nombre(sinPrecio) + "».",
				general(sinPrecio, "28", true, leida("28", false)));

		long activada = tarifa("28", null, null, false);
		jdbc.update("UPDATE tarifa SET activa = TRUE WHERE id = ?", activada);
		assertNoValida(activada, "Pon un precio para activar la tarifa «" + nombre(activada) + "».",
				general(activada, null, false, leida("28", false)));

		long porRol = tarifa("0", "28", "26", false);
		jdbc.update("UPDATE tarifa SET importe_menor = NULL WHERE id = ?", porRol);
		assertNoValida(porRol, "Pon los dos precios para activar la tarifa «" + nombre(porRol) + "».",
				porRol(porRol, "28", "26", true, "{\"importe\":0,\"importePadre\":28,\"importeHijo\":26,\"activa\":false}"));
	}

	@Test
	void tarifa_porRol_cadaPrecioPorSeparado() throws Exception {
		String leida = "{\"importe\":0,\"importePadre\":28,\"importeHijo\":26,\"activa\":true}";
		long id = tarifa("0", "28", "26", true);
		jdbc.update("UPDATE tarifa SET importe_adulto = 30 WHERE id = ?", id);

		ok(guardar(porRol(id, "28", "27", true, leida)));
		assertTarifa(id, "0", "30", "27", true);

		MvcResult r = peticion(guardar(porRol(id, "29", "25", true, leida)));
		assertConflicto(r, "Otra persona ha cambiado el precio del padre o la madre y el precio del hijo o la hija de la tarifa «"
				+ nombre(id) + "» mientras la tenías" + COLETILLA_TARIFA, "importePadre", "importeHijo");
		assertTarifa(id, "0", "30", "27", true);

		// El general no se edita aquí: ni se guarda ni da conflicto, aunque lo leído no coincida.
		jdbc.update("UPDATE tarifa SET importe = 5 WHERE id = ?", id);
		ok(guardar("{\"id\":" + id + ",\"importe\":99,\"importePadre\":31,\"importeHijo\":27,\"activa\":true,\"antes\":"
				+ "{\"importe\":0,\"importePadre\":30,\"importeHijo\":27,\"activa\":true}}"));
		assertTarifa(id, "5", "31", "27", true);
	}

	@Test
	void tarifa_elMismoImporteConOtraEscritura_noEsUnCambio_yRepetirloNoEsUnConflicto() throws Exception {
		long id = tarifa("15", null, null, true);
		precioDeLaTarifa(id, "20");
		for (String leido : List.of("15", "15.0", "15.00")) {
			for (String nuevo : List.of("15", "15.0", "15.00")) {
				ok(guardar(general(id, nuevo, true, leida(leido, true))));
			}
		}
		assertTarifa(id, "20", null, null, true);
		assertEquals(List.of(), registro(id));

		String cambio = general(id, "22", true, leida("20.0", true));
		ok(guardar(cambio));
		ok(guardar(cambio));
		assertTarifa(id, "22", null, null, true);
		assertEquals(1, registro(id).size());

		// Quitar el precio, y 0 no es «sin precio».
		ok(guardar(general(id, null, false, leida("22", true))));
		assertTarifa(id, null, null, null, false);
		ok(guardar(general(id, "0", true, leida(null, false))));
		assertTarifa(id, "0", null, null, true);
	}

	@Test
	void tarifa_sinLoLeido_comoHoy() throws Exception {
		long id = tarifa("28", null, null, true);
		precioDeLaTarifa(id, "31");
		ok(guardar("{\"id\":" + id + ",\"importe\":28,\"activa\":false}"));
		assertTarifa(id, "28", null, null, false);
		assertEquals(List.of("TARIFA CONFIGURADA tarifa=#" + id + " importe=31.00->28.00 activa=SI->NO"), registro(id));
	}

	@Test
	void tarifa_conUnaCopiaAnteriorEnLaSesion_seRelee() throws Exception {
		long id = tarifa("28", null, null, true);
		enSesionDePeticion(sesion -> {
			assertNotNull(sesion.find(Tarifa.class, id));
			precioDeLaTarifa(id, "31");
			assertEquals(409, estado(guardar(general(id, "29", true, leida("28", true)))));
		});
		assertTarifa(id, "31", null, null, true);
	}

	@Test
	void tarifa_dosALaVez() throws Exception {
		sinInterbloqueos("el mismo precio de una tarifa, en orden", () -> {
			long id = tarifa("28", null, null, true);
			try (Cruce cruce = new Cruce("tarifa", id)) {
				Future<Integer> una = cruce.lanzar(guardar(general(id, "29", true, leida("28", true))));
				Future<Integer> otra = cruce.lanzar(guardar(general(id, "30", true, leida("28", true))));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(una), resultado(otra));
				return cruce.resultado(estados.equals(List.of(200, 409)) && vale(id, "29"), estados);
			}
		});
		sinInterbloqueos("activar una tarifa mientras le quitan el precio, en orden", () -> {
			long id = tarifa("28", null, null, false);
			try (Cruce cruce = new Cruce("tarifa", id)) {
				Future<Integer> quitar = cruce.lanzar(guardar(general(id, null, false, leida("28", false))));
				Future<Integer> activar = cruce.lanzar(guardar(general(id, "28", true, leida("28", false))));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(quitar), resultado(activar));
				return cruce.resultado(estados.equals(List.of(200, 400)) && Boolean.FALSE.equals(fila("tarifa", id).get("activa")),
						estados);
			}
		});
		sinInterbloqueos("las mismas tarifas en orden contrario, a la vez", () -> {
			long a = tarifa("28", null, null, true);
			long b = tarifa("30", null, null, true);
			List<Integer> estados = aLaVez(
					guardar(general(a, "29", true, leida("28", true)), general(b, "31", true, leida("30", true))),
					guardar(general(b, "32", true, leida("30", true)), general(a, "33", true, leida("28", true))));
			boolean primera = estados.get(0) == 200;
			return veredicto(estados.stream().sorted().toList().equals(List.of(200, 409)) && vale(a, primera ? "29" : "33")
					&& vale(b, primera ? "31" : "32"), estados.stream().sorted().toList());
		});
	}

	// ------------------------------------------------------------------ apoyo

	private long producto(String concepto, String precio) {
		jdbc.update("INSERT INTO producto (concepto, precio, organizacion_id) VALUES (?, ?, ?)", concepto,
				new BigDecimal(precio), e.org);
		return jdbc.queryForObject("SELECT MAX(id) FROM producto WHERE organizacion_id = ?", Long.class, e.org);
	}

	private void precioDelProducto(long id, String precio) {
		assertEquals(1, jdbc.update("UPDATE producto SET precio = ? WHERE id = ?", new BigDecimal(precio), id));
	}

	private static MockHttpServletRequestBuilder producto(long id, String cuerpo) {
		return cuerpoJson(put("/api/productos/" + id), cuerpo);
	}

	private static String cuerpo(String concepto, String precio, String marca, String antes) {
		return "{\"concepto\":\"" + concepto + "\",\"precio\":" + precio + ",\"vendibleProfesor\":" + marca + ",\"antes\":" + antes
				+ "}";
	}

	private static String leido(String concepto, String precio, String marca) {
		return "{\"concepto\":\"" + concepto + "\",\"precio\":" + precio + ",\"vendibleProfesor\":" + marca + "}";
	}

	private void assertProducto(long id, String concepto, Double precio, boolean marca) {
		Map<String, Object> fila = fila("producto", id);
		assertEquals(Arrays.asList(concepto, precio, marca),
				Arrays.asList(fila.get("concepto"), fila.get("precio"), fila.get("vendible_profesor")));
	}

	private long tarifa(String importe, String padre, String hijo, boolean activa) {
		String codigo = "IT_LEIDO_" + (++numero);
		jdbc.update("""
				INSERT INTO tarifa (organizacion_id, disciplina_id, codigo, nombre, importe, importe_adulto, importe_menor,
				  activa, orden) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""", e.org, e.disciplina, codigo, "Tarifa " + numero,
				importe(importe), importe(padre), importe(hijo), activa, numero);
		return jdbc.queryForObject("SELECT id FROM tarifa WHERE organizacion_id = ? AND codigo = ?", Long.class, e.org, codigo);
	}

	private void precioDeLaTarifa(long id, String precio) {
		assertEquals(1, jdbc.update("UPDATE tarifa SET importe = ? WHERE id = ?", importe(precio), id));
	}

	private static BigDecimal importe(String valor) {
		return valor == null ? null : new BigDecimal(valor);
	}

	private String nombre(long id) {
		return (String) fila("tarifa", id).get("nombre");
	}

	private static MockHttpServletRequestBuilder guardar(String... cambios) {
		return cuerpoJson(put("/api/admin/tarifas"), "[" + String.join(",", cambios) + "]");
	}

	private static String general(long id, String importe, boolean activa, String antes) {
		return "{\"id\":" + id + ",\"importe\":" + importe + ",\"importePadre\":null,\"importeHijo\":null,\"activa\":" + activa
				+ ",\"antes\":" + antes + "}";
	}

	private static String porRol(long id, String padre, String hijo, boolean activa, String antes) {
		return "{\"id\":" + id + ",\"importe\":0,\"importePadre\":" + padre + ",\"importeHijo\":" + hijo + ",\"activa\":" + activa
				+ ",\"antes\":" + antes + "}";
	}

	private static String leida(String importe, boolean activa) {
		return "{\"importe\":" + importe + ",\"importePadre\":null,\"importeHijo\":null,\"activa\":" + activa + "}";
	}

	private void assertTarifa(long id, String importe, String padre, String hijo, boolean activa) {
		Map<String, Object> fila = fila("tarifa", id);
		assertEquals(Arrays.asList(conDosDecimales(importe), conDosDecimales(padre), conDosDecimales(hijo), activa),
				Arrays.asList(fila.get("importe"), fila.get("importe_adulto"), fila.get("importe_menor"), fila.get("activa")));
	}

	private boolean vale(long id, String importe) {
		return conDosDecimales(importe).equals(fila("tarifa", id).get("importe"));
	}

	private static BigDecimal conDosDecimales(String valor) {
		return valor == null ? null : new BigDecimal(valor).setScale(2);
	}

	/** Lo que el registro dice de esa tarifa. */
	private List<String> registro(long id) {
		return jdbc.queryForList("""
				SELECT resumen FROM auditoria_evento WHERE organizacion_id = ? AND modulo = 'tarifas'
				  AND resumen LIKE CONCAT('TARIFA CONFIGURADA tarifa=#', ?, ' %') ORDER BY id""", String.class, e.org, id);
	}

	private void assertNoValida(long id, String mensaje, String cambio) throws Exception {
		Map<String, Object> antes = fila("tarifa", id);
		MvcResult r = peticion(guardar(cambio));
		assertEquals(400, r.getResponse().getStatus(), cuerpo(r));
		assertEquals(mensaje, json.readTree(cuerpo(r)).path("mensaje").asText());
		assertEquals(antes, fila("tarifa", id));
	}

	private JsonNode ok(MockHttpServletRequestBuilder peticion) throws Exception {
		MvcResult r = peticion(peticion);
		assertEquals(200, r.getResponse().getStatus(), cuerpo(r));
		return json.readTree(cuerpo(r));
	}

	/** El cuerpo entero: sin ningún otro campo, así que tampoco lleva importes. */
	private void assertConflicto(MvcResult r, String mensaje, String... campos) throws Exception {
		assertEquals(409, r.getResponse().getStatus(), cuerpo(r));
		assertEquals(json.valueToTree(Map.of("mensaje", mensaje, "codigo", "EDICION_SIMULTANEA", "campos", campos)),
				json.readTree(cuerpo(r)));
	}
}
