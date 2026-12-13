package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Future;

import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * Borrar un producto del catálogo ({@code DELETE /api/productos/{id}}), contra MySQL: sus cargos se quedan como están,
 * sin producto, también si se están cobrando en ese momento (ediciones simultáneas, pieza 2a).
 */
class BorrarProductoIntegrationTest extends CrucesDeDinero {

	@Test
	void conCargos_204_yLosCargosSoloPierdenElProducto() throws Exception {
		long producto = producto();
		List<Long> cargos = new ArrayList<>();
		for (int i = 0; i < 3; i++) {
			Alumno alumno = alumno();
			cargos.add(cargo(alumno, alumno.taekwondo(), producto));
		}
		assertEquals(200, estado(pagar(cargos.get(0))));
		jdbc.update("UPDATE producto_alumno SET cancelado_en = NOW(6), motivo_cancelacion = 'IT' WHERE id = ?", cargos.get(1));
		long deOtroProducto = cargo(alumno(), null, producto());
		List<Map<String, Object>> esperados = new ArrayList<>();
		for (Long cargo : cargos) {
			Map<String, Object> fila = fila("producto_alumno", cargo);
			fila.put("producto_id", null);
			esperados.add(fila);
		}
		Map<String, Object> ajeno = fila("producto_alumno", deOtroProducto);

		assertEquals(204, estado(borrar(producto)));

		assertFalse(existe("producto", producto));
		assertEquals(esperados, cargos.stream().map(cargo -> fila("producto_alumno", cargo)).toList());
		assertEquals(ajeno, fila("producto_alumno", deOtroProducto));
		assertEquals("pagado", dinero(cargos.get(0)));
		assertEquals(204, estado(borrar(producto)), "repetirlo no es un error, como hasta ahora");
	}

	@Test
	void deOtraEscuela_noCambiaNada() throws Exception {
		EscuelaConSedesDePrueba otra = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-dinero-otra");
		jdbc.update("INSERT INTO producto (concepto, precio, organizacion_id) VALUES ('DE OTRA ESCUELA', 30.0, ?)", otra.org);
		long producto = jdbc.queryForObject("SELECT MAX(id) FROM producto WHERE organizacion_id = ?", Long.class, otra.org);
		jdbc.update("""
				INSERT INTO producto_alumno (alumno_id, producto_id, concepto, precio, cantidad, pagado, fecha_asignacion,
				  organizacion_id, sede_id) VALUES (?, ?, 'DE OTRA ESCUELA', 30.0, 1, 0, NOW(), ?, ?)""", otra.aA, producto,
				otra.org, otra.sA);
		List<Map<String, Object>> antes = jdbc.queryForList("SELECT * FROM producto_alumno WHERE producto_id = ?", producto);
		estado(borrar(producto));
		assertEquals(1, antes.size());
		assertEquals(antes, jdbc.queryForList("SELECT * FROM producto_alumno WHERE producto_id = ?", producto));
	}

	@Test
	void cruce_cobrarUnCargo_yBorrarSuProducto() throws Exception {
		repetir("cobro de un cargo, antes que borrar su producto", () -> {
			Alumno alumno = alumno();
			long producto = producto();
			long cargo = cargo(alumno, alumno.taekwondo(), producto);
			// El cobro ya tiene el cargo y espera al alumno para guardar su fila.
			try (Cruce cruce = new Cruce("alumno", alumno.id())) {
				Future<Integer> cobro = cruce.lanzar(pagar(cargo));
				Future<Integer> borrado = cruce.lanzar(borrar(producto));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cobro), resultado(borrado));
				return cruce.resultado(pagadoYSinProducto(cargo, producto, estados), estados, dinero(cargo));
			}
		});
		repetir("cobro de un cargo, después de borrar su producto", () -> {
			Alumno alumno = alumno();
			long producto = producto();
			long cargo = cargo(alumno, alumno.taekwondo(), producto);
			try (Cruce cruce = new Cruce("producto", producto)) {
				Future<Integer> borrado = cruce.lanzar(borrar(producto));
				Future<Integer> cobro = cruce.lanzar(pagar(cargo));
				cruce.soltar();
				List<Integer> estados = List.of(resultado(cobro), resultado(borrado));
				return cruce.resultado(pagadoYSinProducto(cargo, producto, estados), estados, dinero(cargo));
			}
		});
		repetir("cobro de un cargo y borrar su producto, a la vez", () -> {
			Alumno alumno = alumno();
			long producto = producto();
			long cargo = cargo(alumno, alumno.taekwondo(), producto);
			List<Integer> estados = aLaVez(pagar(cargo), borrar(producto));
			return veredicto(pagadoYSinProducto(cargo, producto, estados), estados, dinero(cargo));
		});
	}

	/** Borrar un cargo quita también su entrada del índice de producto: sin interbloqueo con quien borra el producto. */
	@Test
	void cruce_quitarDeLaConvocatoria_yBorrarElProductoDelExamen() throws Exception {
		repetir("quitar de la convocatoria a dos y borrar el producto del examen, a la vez", () -> {
			Examen uno = examen(alumno());
			Examen otro = examen(alumno());
			long producto = producto();
			jdbc.update("UPDATE producto_alumno SET producto_id = ? WHERE id IN (?, ?)", producto, uno.cargo(), otro.cargo());
			List<Integer> estados = aLaVez(quitar(uno), borrar(producto), quitar(otro));
			return veredicto(estados.equals(List.of(204, 204, 204)) && !existe("producto", producto)
					&& !existe("producto_alumno", uno.cargo()) && !existe("producto_alumno", otro.cargo()), estados);
		});
	}

	private boolean pagadoYSinProducto(long cargo, long producto, List<Integer> estados) {
		return estados.equals(List.of(200, 204)) && dinero(cargo).equals("pagado")
				&& fila("producto_alumno", cargo).get("producto_id") == null && !existe("producto", producto);
	}

	private static MockHttpServletRequestBuilder borrar(long producto) {
		return delete("/api/productos/" + producto);
	}

	private long producto() {
		jdbc.update("INSERT INTO producto (concepto, precio, organizacion_id) VALUES ('MATERIAL IT', 30.0, ?)", e.org);
		return jdbc.queryForObject("SELECT MAX(id) FROM producto WHERE organizacion_id = ?", Long.class, e.org);
	}
}
