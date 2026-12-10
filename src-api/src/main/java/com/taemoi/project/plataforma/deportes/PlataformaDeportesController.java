package com.taemoi.project.plataforma.deportes;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.taemoi.project.plataforma.deportes.DeportesDTOs.CambiosDeDeporte;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.DeporteDeEscuela;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.DeporteResumen;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.DeportesDeEscuela;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.EscuelaConDeportes;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.FichaDeporte;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.FichaDeporteRequest;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.ResultadoSincronizacion;

/**
 * Catálogo común de deportes, API de plataforma (PR-B; plan §8; boceto, estados 2-10). Solo el administrador de
 * plataforma (d577): la regla de {@code /api/plataforma/**} de {@code SecurityConfiguration} y {@code @PreAuthorize}
 * aquí, con la misma autoridad que {@code PlataformaController}.
 */
@RestController
@RequestMapping("/api/plataforma")
@PreAuthorize("hasAuthority('ROLE_ADMIN_PLATAFORMA')")
public class PlataformaDeportesController {

	private final CatalogoDeportesService molde;
	private final DeportesEscuelaService escuelas;

	public PlataformaDeportesController(CatalogoDeportesService molde, DeportesEscuelaService escuelas) {
		this.molde = molde;
		this.escuelas = escuelas;
	}

	// ------------------------------------------------------------------ molde

	/** Estado 2: los deportes del catálogo, por orden, con sus grados y las escuelas que los imparten. */
	@GetMapping("/deportes")
	public ResponseEntity<List<DeporteResumen>> listar() {
		return ResponseEntity.ok(molde.listar());
	}

	/** «Nuevo deporte»: 201 con la ficha; 400 datos que no valen. */
	@PostMapping("/deportes")
	public ResponseEntity<FichaDeporte> crear(@RequestBody(required = false) FichaDeporteRequest solicitud) {
		return ResponseEntity.status(HttpStatus.CREATED).body(molde.crear(solicitud));
	}

	/** Estados 3-5: la ficha con sus grados vigentes. 404. */
	@GetMapping("/deportes/{deporteId}")
	public ResponseEntity<FichaDeporte> ficha(@PathVariable Long deporteId) {
		return ResponseEntity.ok(molde.ficha(deporteId));
	}

	/**
	 * Guarda la ficha entera, todo o nada (d576, d586, d587, d590). No cambia ninguna escuela (d575). 400 datos que no
	 * valen; 404; 409 cambiar «Tiene grados» con escuelas enlazadas.
	 */
	@PutMapping("/deportes/{deporteId}")
	public ResponseEntity<FichaDeporte> guardar(@PathVariable Long deporteId,
			@RequestBody(required = false) FichaDeporteRequest solicitud) {
		return ResponseEntity.ok(molde.guardar(deporteId, solicitud));
	}

	// ------------------------------------------------------------------ escuelas

	/** Estado 6: cada escuela con los deportes que imparte y si están al día. */
	@GetMapping("/escuelas/deportes")
	public ResponseEntity<List<EscuelaConDeportes>> resumenEscuelas() {
		return ResponseEntity.ok(escuelas.resumen());
	}

	/** Estado 7: los deportes que imparte la escuela y los que no. 404 escuela que no existe. */
	@GetMapping("/escuelas/{organizacionId}/deportes")
	public ResponseEntity<DeportesDeEscuela> deportesDeEscuela(@PathVariable Long organizacionId) {
		return ResponseEntity.ok(escuelas.deportesDe(organizacionId));
	}

	/**
	 * Estado 8: activa el deporte en la escuela con una copia de sus grados enlazada al catálogo, sin tarifas ni productos
	 * (d581). 201 con la tarjeta; 404; 409 ya lo imparte, deporte retirado o código ocupado.
	 */
	@PostMapping("/escuelas/{organizacionId}/deportes/{deporteId}")
	public ResponseEntity<DeporteDeEscuela> activar(@PathVariable Long organizacionId, @PathVariable Long deporteId) {
		return ResponseEntity.status(HttpStatus.CREATED).body(escuelas.activar(organizacionId, deporteId));
	}

	/**
	 * Estado 9: quita el deporte (d578). 204; 404 si no lo imparte; 409 con {@code mensaje}, {@code alumnosActivos} y
	 * {@code grupos} si tiene alumnos activos o grupos.
	 */
	@DeleteMapping("/escuelas/{organizacionId}/deportes/{deporteId}")
	public ResponseEntity<Void> quitar(@PathVariable Long organizacionId, @PathVariable Long deporteId) {
		escuelas.quitar(organizacionId, deporteId);
		return ResponseEntity.noContent().build();
	}

	/** Estado 10: los cambios del catálogo pendientes en la escuela. 404. */
	@GetMapping("/escuelas/{organizacionId}/deportes/{deporteId}/cambios")
	public ResponseEntity<CambiosDeDeporte> cambios(@PathVariable Long organizacionId, @PathVariable Long deporteId) {
		return ResponseEntity.ok(escuelas.cambios(organizacionId, deporteId));
	}

	/** Estado 10, «Aplicar»: todos los aplicables o ninguno (d583, d585); dice qué se aplicó y qué no. 404. */
	@PostMapping("/escuelas/{organizacionId}/deportes/{deporteId}/cambios")
	public ResponseEntity<ResultadoSincronizacion> aplicar(@PathVariable Long organizacionId,
			@PathVariable Long deporteId) {
		return ResponseEntity.ok(escuelas.aplicar(organizacionId, deporteId));
	}

	// ------------------------------------------------------------------ errores

	@ExceptionHandler(DeportesEscuelaService.DeporteEnUsoException.class)
	public ResponseEntity<Map<String, Object>> enUso(DeportesEscuelaService.DeporteEnUsoException e) {
		Map<String, Object> cuerpo = new LinkedHashMap<>();
		cuerpo.put("mensaje", e.getMessage());
		cuerpo.put("alumnosActivos", e.getAlumnosActivos());
		cuerpo.put("grupos", e.getGrupos());
		return ResponseEntity.status(HttpStatus.CONFLICT).body(cuerpo);
	}

	/** Cuerpo ilegible (JSON malformado, un {@code aplicaA} que no existe…): 400 con mensaje fijo, sin el detalle. */
	@ExceptionHandler(HttpMessageNotReadableException.class)
	public ResponseEntity<Map<String, String>> cuerpoNoLegible() {
		return ResponseEntity.badRequest().body(Map.of("mensaje", "El cuerpo de la petición no es válido."));
	}
}
