package com.taemoi.project.controllers;

import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.taemoi.project.dtos.request.CelebracionVistaRequest;
import com.taemoi.project.dtos.response.CelebracionesDTO;
import com.taemoi.project.entities.Usuario;
import com.taemoi.project.services.CelebracionesService;

/**
 * Cumpleaños y subidas de cinturón de un alumno en el área de familias. Solo una cuenta vinculada a la ficha (la del
 * propio alumno o la de su tutor), también para leer: lo visto es de cada cuenta, y la gestión sin vínculo no tiene nada
 * que celebrar. Sin vínculo, 403, como al marcar el reto diario.
 */
@RestController
@RequestMapping("/api/auth/user/alumnos/{alumnoId}/celebraciones")
public class CelebracionesController {

	private static final String VINCULADO = "hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_USER')"
			+ " and @acceso.alumnoVinculadoALaCuenta(#alumnoId)";

	private final CelebracionesService celebraciones;

	public CelebracionesController(CelebracionesService celebraciones) {
		this.celebraciones = celebraciones;
	}

	@GetMapping
	@PreAuthorize(VINCULADO)
	public ResponseEntity<CelebracionesDTO> obtener(@PathVariable Long alumnoId,
			@AuthenticationPrincipal Usuario cuenta) {
		return ResponseEntity.ok(celebraciones.deLaCuenta(cuenta.getId(), alumnoId));
	}

	/** La cuenta ya ha visto esa celebración. Idempotente. */
	@PostMapping("/vistas")
	@PreAuthorize(VINCULADO)
	public ResponseEntity<Void> marcarVista(@PathVariable Long alumnoId, @RequestBody CelebracionVistaRequest vista,
			@AuthenticationPrincipal Usuario cuenta) {
		celebraciones.marcarVista(cuenta.getId(), alumnoId, vista);
		return ResponseEntity.noContent().build();
	}
}
