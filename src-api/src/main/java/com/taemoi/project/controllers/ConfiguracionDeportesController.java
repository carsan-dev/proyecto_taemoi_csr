package com.taemoi.project.controllers;

import java.util.List;

import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.taemoi.project.dtos.response.ConfiguracionDeportesDTOs;
import com.taemoi.project.services.ConfiguracionDeportesService;

/**
 * Configuración de los deportes de la escuela (catálogo común de deportes, d576): nombre visible, rayas y meses entre
 * grados por disciplina activa. Como el resto de la configuración de la escuela ({@code /api/admin/configuracion/rallas},
 * que se queda hasta que la pantalla deje de usarlo), solo el propietario ({@code ROLE_ADMIN}, regla de URL de
 * {@code /api/admin/**} y {@code @PreAuthorize}). Escuela activa por {@code @TenantId}.
 */
@RestController
@RequestMapping(ConfiguracionDeportesService.RUTA)
public class ConfiguracionDeportesController {

	private final ConfiguracionDeportesService deportes;

	public ConfiguracionDeportesController(ConfiguracionDeportesService deportes) {
		this.deportes = deportes;
	}

	/** Las disciplinas activas, por orden, con sus grados y los meses de la escuela y de la federación. */
	@GetMapping
	@PreAuthorize("hasAuthority('ROLE_ADMIN')")
	public ResponseEntity<List<ConfiguracionDeportesDTOs.Deporte>> configuracion() {
		return ResponseEntity.ok(deportes.configuracion());
	}

	/** Guarda nombre visible, rayas y meses de las disciplinas indicadas. Todo o nada. Devuelve la lista completa. */
	@PutMapping
	@PreAuthorize("hasAuthority('ROLE_ADMIN')")
	public ResponseEntity<List<ConfiguracionDeportesDTOs.Deporte>> guardar(
			@RequestBody(required = false) List<ConfiguracionDeportesDTOs.DeporteRequest> cambios) {
		return ResponseEntity.ok(deportes.guardar(cambios));
	}
}
