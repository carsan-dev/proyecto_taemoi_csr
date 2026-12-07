package com.taemoi.project.controllers;

import java.time.LocalDate;

import org.springframework.data.domain.Page;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.taemoi.project.dtos.response.AceptacionClasePruebaPanelResponse;
import com.taemoi.project.services.AceptacionClasePruebaService;

/**
 * Aceptaciones de la clase gratis en el panel (Alumnos › Clases gratis), solo lectura: propietario y administrador
 * de la escuela activa (también la regla de URL de {@code SecurityConfiguration}); responsable de sede, profesor y
 * familias, no. Solo las filas de la escuela activa ({@link AceptacionClasePruebaService#listar}). Mismos parámetros
 * que el registro de acciones ({@code GET /api/admin/auditoria/eventos}): {@code page} desde 1 y {@code size}; un
 * rango de fechas cruzado es 400. La búsqueda ({@code texto}) no se guarda en la auditoría
 * ({@code AuditoriaRequestFilter}). Nada se escribe en el log.
 */
@RestController
@RequestMapping("/api/clase-prueba")
public class AceptacionClasePruebaController {

	public static final String RANGO_CRUZADO = "La fecha «desde» no puede ser posterior a «hasta».";

	private final AceptacionClasePruebaService servicio;

	public AceptacionClasePruebaController(AceptacionClasePruebaService servicio) {
		this.servicio = servicio;
	}

	@GetMapping("/aceptaciones")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER')")
	public ResponseEntity<Page<AceptacionClasePruebaPanelResponse>> listar(
			@RequestParam(required = false) String texto,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate desde,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate hasta,
			@RequestParam(defaultValue = "1") Integer page,
			@RequestParam(defaultValue = "25") Integer size) {
		if (desde != null && hasta != null && desde.isAfter(hasta)) {
			throw new IllegalArgumentException(RANGO_CRUZADO);
		}
		return ResponseEntity.ok(servicio.listar(texto, desde, hasta, page, size));
	}
}
