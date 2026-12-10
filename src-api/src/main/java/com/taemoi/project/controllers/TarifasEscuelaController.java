package com.taemoi.project.controllers;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.taemoi.project.dtos.response.TarifasEscuelaDTOs;
import com.taemoi.project.services.TarifasEscuelaService;

/**
 * Escuela › Tarifas (catálogo común de deportes, PR-C; d595, estados 12-15 del boceto): precio e interruptor de cada
 * tarifa de los deportes que imparte la escuela. Como la configuración de deportes, solo el propietario
 * ({@code ROLE_ADMIN}, regla de URL de {@code /api/admin/**} y {@code @PreAuthorize}). Escuela activa por
 * {@code @TenantId}. Los errores van en JSON ({@code {mensaje}}, y {@code id} y {@code codigo} si son de una tarifa).
 */
@RestController
@RequestMapping(TarifasEscuelaService.RUTA)
public class TarifasEscuelaController {

	private final TarifasEscuelaService tarifas;

	public TarifasEscuelaController(TarifasEscuelaService tarifas) {
		this.tarifas = tarifas;
	}

	/** Los deportes que imparte la escuela, por orden, con sus tarifas, sus precios y cuántos alumnos las tienen. */
	@GetMapping
	@PreAuthorize("hasAuthority('ROLE_ADMIN')")
	public ResponseEntity<List<TarifasEscuelaDTOs.Deporte>> listar() {
		return ResponseEntity.ok(tarifas.listar());
	}

	/** Guarda precio y estado de las tarifas indicadas (solo las cambiadas). Todo o nada. Devuelve la lista completa. */
	@PutMapping
	@PreAuthorize("hasAuthority('ROLE_ADMIN')")
	public ResponseEntity<List<TarifasEscuelaDTOs.Deporte>> guardar(
			@RequestBody(required = false) List<TarifasEscuelaDTOs.TarifaRequest> cambios) {
		return ResponseEntity.ok(tarifas.guardar(cambios));
	}

	// ------------------------------------------------------------------ errores

	@ExceptionHandler(TarifasEscuelaService.TarifaNoValidaException.class)
	public ResponseEntity<Map<String, Object>> tarifaNoValida(TarifasEscuelaService.TarifaNoValidaException e) {
		Map<String, Object> cuerpo = new LinkedHashMap<>();
		cuerpo.put("mensaje", e.getMessage());
		cuerpo.put("id", e.getId());
		cuerpo.put("codigo", e.getCodigo());
		return ResponseEntity.badRequest().body(cuerpo);
	}

	/** Cuerpo ilegible (JSON malformado, un importe que no es un número…): 400 con mensaje fijo, sin el detalle. */
	@ExceptionHandler(HttpMessageNotReadableException.class)
	public ResponseEntity<Map<String, String>> cuerpoNoLegible() {
		return ResponseEntity.badRequest().body(Map.of("mensaje", "El cuerpo de la petición no es válido."));
	}
}
