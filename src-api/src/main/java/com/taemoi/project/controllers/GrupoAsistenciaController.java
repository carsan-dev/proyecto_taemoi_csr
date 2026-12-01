package com.taemoi.project.controllers;

import java.util.List;

import org.springframework.http.ResponseEntity;
import org.springframework.lang.NonNull;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.taemoi.project.dtos.request.GuardarAsistenciaRequest;
import com.taemoi.project.dtos.request.PasoRallasRequest;
import com.taemoi.project.dtos.response.AsistenciaDTOs;
import com.taemoi.project.dtos.response.RallasDTOs;
import com.taemoi.project.services.AsistenciaService;
import com.taemoi.project.services.AsistenciaService.Via;
import com.taemoi.project.services.RallasService;

/**
 * Pasar lista desde gestión (decisión 324, fase3-pasar-lista.md): las mismas rutas y el mismo servicio que el profesor
 * bajo {@code /api/profesor/grupos/{grupoId}}, sin límite de días hacia atrás al guardar.
 *
 * <p>Propietario y gestor, y el responsable en los grupos de sus sedes: las reglas de URL de {@code SecurityConfiguration}
 * (constantes {@code RESPONSABLE_SEDE_*}) y {@code @acceso.grupoEnSede} en cada método, como el resto de
 * {@code GrupoController}. Con {@code grupoEnSede} y no con {@code grupo}, que además concede {@code LEER} por los grupos
 * del profesor: un responsable que da clase en otra sede no entra por aquí. La sesión solo-profesor queda fuera en la URL.
 * Un grupo de otra escuela o inexistente: 404 para quien tiene alcance total; 403 para el responsable.
 */
@RestController
@RequestMapping("/api/grupos/{grupoId}")
public class GrupoAsistenciaController {

	private final AsistenciaService asistencia;
	private final RallasService rallas;

	public GrupoAsistenciaController(AsistenciaService asistencia, RallasService rallas) {
		this.asistencia = asistencia;
		this.rallas = rallas;
	}

	/** Clases de hoy, recientes y próxima del grupo. */
	@GetMapping("/clases")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#grupoId,'LEER')")
	public ResponseEntity<AsistenciaDTOs.Clases> clases(@PathVariable @NonNull Long grupoId) {
		return ResponseEntity.ok(asistencia.clases(Via.GESTION, grupoId));
	}

	/** Lista de una clase. Turno de otro grupo: 404. */
	@GetMapping("/clases/{turnoId}/{fecha}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#grupoId,'LEER')")
	public ResponseEntity<AsistenciaDTOs.ListaDeClase> lista(@PathVariable @NonNull Long grupoId,
			@PathVariable Long turnoId, @PathVariable String fecha) {
		return ResponseEntity.ok(asistencia.lista(Via.GESTION, grupoId, turnoId, fecha));
	}

	/**
	 * Guarda la lista de una clase. 400: fecha, alumnos o motivos no válidos; 404: turno de otro grupo; 409: festivo sin
	 * lista guardada.
	 */
	@PutMapping("/clases/{turnoId}/{fecha}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#grupoId,'EDITAR')")
	public ResponseEntity<AsistenciaDTOs.Clase> guardar(@PathVariable @NonNull Long grupoId, @PathVariable Long turnoId,
			@PathVariable String fecha, @RequestBody GuardarAsistenciaRequest cuerpo) {
		return ResponseEntity
				.ok(asistencia.guardar(Via.GESTION, grupoId, turnoId, fecha, cuerpo == null ? null : cuerpo.presentes(),
						cuerpo == null ? null : cuerpo.motivos()));
	}

	/**
	 * Decisiones 495-496: borra la lista guardada de una clase festiva para que quede como festivo (solo esa clase). 204;
	 * 404: turno de otro grupo, fecha no válida o clase sin lista guardada; 409: el día no es festivo en la sede del grupo.
	 * Mismo acceso que guardar.
	 */
	@DeleteMapping("/clases/{turnoId}/{fecha}/lista")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#grupoId,'EDITAR')")
	public ResponseEntity<Void> borrarLista(@PathVariable @NonNull Long grupoId, @PathVariable Long turnoId,
			@PathVariable String fecha) {
		asistencia.borrarLista(Via.GESTION, grupoId, turnoId, fecha);
		return ResponseEntity.noContent().build();
	}

	/** Presentes y clases del mes por alumno. Año o mes no válidos: 400. */
	@GetMapping("/asistencia/resumen")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#grupoId,'LEER')")
	public ResponseEntity<List<AsistenciaDTOs.ResumenAlumno>> resumen(@PathVariable @NonNull Long grupoId,
			@RequestParam int year, @RequestParam int month) {
		return ResponseEntity.ok(asistencia.resumen(Via.GESTION, grupoId, year, month));
	}

	/** Detalle del mes de un alumno del grupo. Alumno de fuera del grupo: 404 solo si no tiene filas en listas del grupo; con ellas, 200 con solo esas filas. */
	@GetMapping("/alumnos/{alumnoId}/asistencia")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#grupoId,'LEER')")
	public ResponseEntity<AsistenciaDTOs.AsistenciaDeAlumno> asistenciaDeAlumno(@PathVariable @NonNull Long grupoId,
			@PathVariable Long alumnoId, @RequestParam int year, @RequestParam int month) {
		return ResponseEntity.ok(asistencia.asistenciaDeAlumno(Via.GESTION, grupoId, alumnoId, year, month));
	}

	// ------------------------------------------------------------------ rallas hacia el examen (decisiones 510-513)
	// Mismo acceso que guardar la lista. El servicio no pide más: propietario, gestor y responsable de la sede del grupo
	// pueden cambiar rallas. Códigos en RallasService#paso.

	/**
	 * Un paso de la hoja ({@code {"paso": -2|-1|1|2}}), guardado al momento. Bajar desde las 10 medias pide además la
	 * confirmación con los ids de {@code al-quitar} ({@link PasoRallasRequest}). Devuelve cómo queda.
	 */
	@PostMapping("/alumnos/{alumnoId}/rallas")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#grupoId,'EDITAR')")
	public ResponseEntity<RallasDTOs.Estado> pasoRallas(@PathVariable @NonNull Long grupoId, @PathVariable Long alumnoId,
			@RequestBody(required = false) PasoRallasRequest cuerpo) {
		return ResponseEntity.ok(cuerpo == null ? rallas.paso(Via.GESTION, grupoId, alumnoId, null, null, null, null)
				: rallas.paso(Via.GESTION, grupoId, alumnoId, cuerpo.paso(), cuerpo.confirmarQuitarApto(),
						cuerpo.pasesABorrar(), cuerpo.convocatoriasASalir()));
	}

	/**
	 * Qué pasaría al quitar rallas ahora: con 10 medias, el apto y los pases y convocatorias que se borrarían al
	 * confirmar. Mismo acceso que el paso.
	 */
	@GetMapping("/alumnos/{alumnoId}/rallas/al-quitar")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#grupoId,'EDITAR')")
	public ResponseEntity<RallasDTOs.AlQuitar> alQuitarRallas(@PathVariable @NonNull Long grupoId,
			@PathVariable Long alumnoId) {
		return ResponseEntity.ok(rallas.alQuitar(Via.GESTION, grupoId, alumnoId));
	}

	/** «Marcar apto para examen» desde la hoja: solo con las 5 rallas; apto, y las rallas se quedan en 10. */
	@PostMapping("/alumnos/{alumnoId}/rallas/apto")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#grupoId,'EDITAR')")
	public ResponseEntity<RallasDTOs.Estado> aptoDesdeRallas(@PathVariable @NonNull Long grupoId,
			@PathVariable Long alumnoId) {
		return ResponseEntity.ok(rallas.marcarApto(Via.GESTION, grupoId, alumnoId));
	}
}
