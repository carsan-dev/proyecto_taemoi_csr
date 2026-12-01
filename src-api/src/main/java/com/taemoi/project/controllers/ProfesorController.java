package com.taemoi.project.controllers;

import java.io.IOException;
import java.util.List;

import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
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
import com.taemoi.project.dtos.request.ProfesorRequests;
import com.taemoi.project.dtos.response.AlumnoSaludDTO;
import com.taemoi.project.dtos.response.AsistenciaDTOs;
import com.taemoi.project.dtos.response.ProfesorDTOs;
import com.taemoi.project.dtos.response.RallasDTOs;
import com.taemoi.project.services.AsistenciaService;
import com.taemoi.project.services.AsistenciaService.Via;
import com.taemoi.project.services.ProfesorService;
import com.taemoi.project.services.RallasService;

/**
 * Rutas propias del profesor (entrega 7, fase3-e7-profesor.md §6.2; E7-1 y E7-2: lectura; E7-3: apto, fecha de grado
 * y pases).
 *
 * <p>Tres capas (§6.3): la lista blanca de la sesión solo-profesor ({@code SesionSoloProfesorAuthorizationManager},
 * {@code /api/profesor/**}), la regla de URL ({@code /api/profesor/**} → {@code ROLE_PROFESOR}) y el
 * {@code @PreAuthorize} de cada método: {@code ROLE_PROFESOR}, o {@code @acceso.grupoDeMisGrupos} /
 * {@code @acceso.alumnoDeMisGruposAsignados} (solo la rama de profesor, por sus grupos). El servicio filtra por
 * {@code alcance.grupos()} y nada más (D7-11). Ninguna ruta de gestión se abre al profesor (D7-9).
 *
 * <p>Pieza E8-1 (decisión 217, D8-15, corrige D7-10): propietario y gestor que además son profesores también entran,
 * con SUS grupos de {@code asignacion_profesor}: su alcance total no abre nada aquí. Sin {@code ROLE_PROFESOR}, 403.
 */
@RestController
@RequestMapping("/api/profesor")
public class ProfesorController {

	private final ProfesorService profesor;
	private final AsistenciaService asistencia;
	private final RespuestaFotoAlumno fotos;
	private final RallasService rallas;

	public ProfesorController(ProfesorService profesor, AsistenciaService asistencia, RespuestaFotoAlumno fotos,
			RallasService rallas) {
		this.profesor = profesor;
		this.asistencia = asistencia;
		this.fotos = fotos;
		this.rallas = rallas;
	}

	/** Sus grupos (§5.1). */
	@GetMapping("/grupos")
	@PreAuthorize("hasAuthority('ROLE_PROFESOR')")
	public ResponseEntity<List<ProfesorDTOs.Grupo>> misGrupos() {
		return ResponseEntity.ok(profesor.misGrupos());
	}

	/** Alumnos activos de un grupo suyo (§5.2). Grupo ajeno, de otra escuela o inexistente: 403. */
	@GetMapping("/grupos/{grupoId}/alumnos")
	@PreAuthorize("@acceso.grupoDeMisGrupos(#grupoId)")
	public ResponseEntity<List<ProfesorDTOs.AlumnoDeGrupo>> alumnosDelGrupo(@PathVariable Long grupoId) {
		return ResponseEntity.ok(profesor.alumnosDelGrupo(grupoId));
	}

	/** Ficha reducida de un alumno de sus grupos (§5.3). Fuera de sus grupos: 403; de baja: 404 (D7-13). */
	@GetMapping("/alumnos/{alumnoId}")
	@PreAuthorize("@acceso.alumnoDeMisGruposAsignados(#alumnoId)")
	public ResponseEntity<ProfesorDTOs.Ficha> ficha(@PathVariable Long alumnoId) {
		return ResponseEntity.ok(profesor.ficha(alumnoId));
	}

	/**
	 * Foto de un alumno de sus grupos, para la lista de Mis grupos: {@code ?w=}, ETag y tipos como
	 * {@code GET /api/alumnos/{alumnoId}/imagen}, que excluye la rama de profesor. Fuera de sus grupos: 403; de baja, sin
	 * foto o sin fichero: 404, nunca redirección ({@code /imagenes/alumnos/**} es solo de gestión). {@code autorizacionWeb}
	 * no afecta: es para la web pública, no para el panel interno.
	 */
	@GetMapping("/alumnos/{alumnoId}/imagen")
	@PreAuthorize("@acceso.alumnoDeMisGruposAsignados(#alumnoId)")
	public ResponseEntity<Resource> foto(@PathVariable Long alumnoId,
			@RequestParam(name = "w", required = false) Integer anchoSolicitado) throws IOException {
		return fotos.paraProfesor(profesor.fotoDelAlumno(alumnoId), anchoSolicitado);
	}

	/**
	 * Salud de un alumno de sus grupos, a petición (E7-2, D7-14): mismo DTO que gestión, sin caché ({@code no-store});
	 * cada lectura queda registrada (módulo {@code salud}). Fuera de sus grupos: 403; de baja: 404. Sin edición.
	 */
	@GetMapping("/alumnos/{alumnoId}/salud")
	@PreAuthorize("@acceso.alumnoDeMisGruposAsignados(#alumnoId)")
	public ResponseEntity<AlumnoSaludDTO> salud(@PathVariable Long alumnoId) {
		return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(profesor.salud(alumnoId));
	}

	/**
	 * Hoja de asistencia de un grupo suyo para un mes (E7-2, D7-15): el PDF de siempre, solo con los turnos y los alumnos
	 * activos de ese grupo; con {@code marcada}, la rejilla sale con lo guardado en «pasar lista». Grupo ajeno: 403; año
	 * o mes no válidos: 400. Como el PDF de gestión, en adjunto.
	 */
	@GetMapping("/grupos/{grupoId}/asistencia")
	@PreAuthorize("@acceso.grupoDeMisGrupos(#grupoId)")
	public ResponseEntity<byte[]> asistencia(@PathVariable Long grupoId, @RequestParam int year,
			@RequestParam int month, @RequestParam(defaultValue = "false") boolean marcada) throws IOException {
		byte[] pdf = profesor.asistencia(grupoId, year, month, marcada);
		String fichero = "Asistencia-grupo-%d-%d-%02d.pdf".formatted(grupoId, year, month);
		return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF)
				.header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + fichero + "\"").body(pdf);
	}

	// ------------------------------------------------------------------ pasar lista (decisión 324)
	// Mismo servicio que gestión (GrupoAsistenciaController), con el límite de 14 días hacia atrás al guardar. Grupo
	// ajeno, de otra escuela o inexistente: 403. Formas JSON en docs/multi-escuela/fase3-pasar-lista.md.

	/** Clases de hoy, recientes y próxima de un grupo suyo. */
	@GetMapping("/grupos/{grupoId}/clases")
	@PreAuthorize("@acceso.grupoDeMisGrupos(#grupoId)")
	public ResponseEntity<AsistenciaDTOs.Clases> clases(@PathVariable Long grupoId) {
		return ResponseEntity.ok(asistencia.clases(Via.PROFESOR, grupoId));
	}

	/** Lista de una clase. Turno de otro grupo: 404. */
	@GetMapping("/grupos/{grupoId}/clases/{turnoId}/{fecha}")
	@PreAuthorize("@acceso.grupoDeMisGrupos(#grupoId)")
	public ResponseEntity<AsistenciaDTOs.ListaDeClase> listaDeClase(@PathVariable Long grupoId,
			@PathVariable Long turnoId, @PathVariable String fecha) {
		return ResponseEntity.ok(asistencia.lista(Via.PROFESOR, grupoId, turnoId, fecha));
	}

	/**
	 * Guarda la lista de una clase. 400: fecha, alumnos o motivos no válidos; 404: turno de otro grupo; 409: festivo sin
	 * lista guardada.
	 */
	@PutMapping("/grupos/{grupoId}/clases/{turnoId}/{fecha}")
	@PreAuthorize("@acceso.grupoDeMisGrupos(#grupoId)")
	public ResponseEntity<AsistenciaDTOs.Clase> guardarLista(@PathVariable Long grupoId, @PathVariable Long turnoId,
			@PathVariable String fecha, @RequestBody GuardarAsistenciaRequest cuerpo) {
		return ResponseEntity
				.ok(asistencia.guardar(Via.PROFESOR, grupoId, turnoId, fecha, cuerpo == null ? null : cuerpo.presentes(),
						cuerpo == null ? null : cuerpo.motivos()));
	}

	/** Presentes y clases del mes por alumno. Año o mes no válidos: 400. */
	@GetMapping("/grupos/{grupoId}/asistencia/resumen")
	@PreAuthorize("@acceso.grupoDeMisGrupos(#grupoId)")
	public ResponseEntity<List<AsistenciaDTOs.ResumenAlumno>> resumenAsistencia(@PathVariable Long grupoId,
			@RequestParam int year, @RequestParam int month) {
		return ResponseEntity.ok(asistencia.resumen(Via.PROFESOR, grupoId, year, month));
	}

	/** Detalle del mes de un alumno del grupo. Alumno de fuera del grupo: 404 solo si no tiene filas en listas del grupo; con ellas, 200 con solo esas filas. */
	@GetMapping("/grupos/{grupoId}/alumnos/{alumnoId}/asistencia")
	@PreAuthorize("@acceso.grupoDeMisGrupos(#grupoId)")
	public ResponseEntity<AsistenciaDTOs.AsistenciaDeAlumno> asistenciaDeAlumno(@PathVariable Long grupoId,
			@PathVariable Long alumnoId, @RequestParam int year, @RequestParam int month) {
		return ResponseEntity.ok(asistencia.asistenciaDeAlumno(Via.PROFESOR, grupoId, alumnoId, year, month));
	}

	// ------------------------------------------------------------------ rallas hacia el examen (decisiones 510-513)
	// Solo el TITULAR del grupo (o quien además es propietario, gestor o responsable de la sede del grupo); el ayudante,
	// 403. Grupo ajeno: 403, como pasar lista. Códigos en RallasService#paso.

	/**
	 * Un paso de la hoja ({@code {"paso": -2|-1|1|2}}), guardado al momento. Bajar desde las 10 medias pide además la
	 * confirmación con los ids de {@code al-quitar} ({@link PasoRallasRequest}). Devuelve cómo queda.
	 */
	@PostMapping("/grupos/{grupoId}/alumnos/{alumnoId}/rallas")
	@PreAuthorize("@acceso.grupoDeMisGrupos(#grupoId)")
	public ResponseEntity<RallasDTOs.Estado> pasoRallas(@PathVariable Long grupoId, @PathVariable Long alumnoId,
			@RequestBody(required = false) PasoRallasRequest cuerpo) {
		return ResponseEntity.ok(cuerpo == null ? rallas.paso(Via.PROFESOR, grupoId, alumnoId, null, null, null, null)
				: rallas.paso(Via.PROFESOR, grupoId, alumnoId, cuerpo.paso(), cuerpo.confirmarQuitarApto(),
						cuerpo.pasesABorrar(), cuerpo.convocatoriasASalir()));
	}

	/**
	 * Qué pasaría al quitar rallas ahora: con 10 medias, el apto y los pases y convocatorias que se borrarían al
	 * confirmar. Mismo acceso que el paso (el ayudante, 403).
	 */
	@GetMapping("/grupos/{grupoId}/alumnos/{alumnoId}/rallas/al-quitar")
	@PreAuthorize("@acceso.grupoDeMisGrupos(#grupoId)")
	public ResponseEntity<RallasDTOs.AlQuitar> alQuitarRallas(@PathVariable Long grupoId, @PathVariable Long alumnoId) {
		return ResponseEntity.ok(rallas.alQuitar(Via.PROFESOR, grupoId, alumnoId));
	}

	/** «Marcar apto para examen» desde la hoja: solo con las 5 rallas; apto, y las rallas se quedan en 10. */
	@PostMapping("/grupos/{grupoId}/alumnos/{alumnoId}/rallas/apto")
	@PreAuthorize("@acceso.grupoDeMisGrupos(#grupoId)")
	public ResponseEntity<RallasDTOs.Estado> aptoDesdeRallas(@PathVariable Long grupoId, @PathVariable Long alumnoId) {
		return ResponseEntity.ok(rallas.marcarApto(Via.PROFESOR, grupoId, alumnoId));
	}

	// ------------------------------------------------------------------ grados (E7-3, decisión 207)
	// Solo apto, fecha de grado y pases, en las disciplinas de los grupos que comparte con el alumno; sin «Cambiar
	// grado» (no hay PUT .../grado). Fuera de sus grupos o de esas disciplinas: 403; de baja: 404; validaciones de
	// gestión: 400 con su mensaje; segundo pase pendiente: 409 (D7-17).

	/** Marca o quita el apto (D7-16). Devuelve el deporte como lo pinta la ficha. */
	@PutMapping("/alumnos/{alumnoId}/deportes/{deporte}/apto")
	@PreAuthorize("@acceso.alumnoDeMisGruposAsignados(#alumnoId)")
	public ResponseEntity<ProfesorDTOs.DeporteDelAlumno> actualizarApto(@PathVariable Long alumnoId,
			@PathVariable String deporte, @RequestBody ProfesorRequests.Apto peticion) {
		return ResponseEntity.ok(profesor.actualizarApto(alumnoId, deporte, peticion.aptoParaExamen()));
	}

	/** Corrige la fecha de grado ({@code yyyy-MM-dd}); recalcula el apto como gestión. */
	@PutMapping("/alumnos/{alumnoId}/deportes/{deporte}/fecha-grado")
	@PreAuthorize("@acceso.alumnoDeMisGruposAsignados(#alumnoId)")
	public ResponseEntity<ProfesorDTOs.DeporteDelAlumno> actualizarFechaGrado(@PathVariable Long alumnoId,
			@PathVariable String deporte, @RequestBody ProfesorRequests.FechaGrado peticion) {
		return ResponseEntity.ok(profesor.actualizarFechaGrado(alumnoId, deporte, peticion.fechaGrado()));
	}

	/** Pase con derecho de examen: crea el cargo pendiente; el grado sube al cobrarlo en Mi caja (D7-6). */
	@PostMapping("/alumnos/{alumnoId}/deportes/{deporte}/pase-examen")
	@PreAuthorize("@acceso.alumnoDeMisGruposAsignados(#alumnoId)")
	public ResponseEntity<ProfesorDTOs.PaseCreado> paseExamen(@PathVariable Long alumnoId, @PathVariable String deporte,
			@RequestBody(required = false) ProfesorRequests.Pase peticion) {
		return ResponseEntity.ok(profesor.pasarGrado(alumnoId, deporte, rojoBordado(peticion), false));
	}

	/** Pase por recompensa: crea el cargo pendiente; el grado sube al cobrarlo en Mi caja (D7-6). */
	@PostMapping("/alumnos/{alumnoId}/deportes/{deporte}/pase-recompensa")
	@PreAuthorize("@acceso.alumnoDeMisGruposAsignados(#alumnoId)")
	public ResponseEntity<ProfesorDTOs.PaseCreado> paseRecompensa(@PathVariable Long alumnoId,
			@PathVariable String deporte, @RequestBody(required = false) ProfesorRequests.Pase peticion) {
		return ResponseEntity.ok(profesor.pasarGrado(alumnoId, deporte, rojoBordado(peticion), true));
	}

	private static boolean rojoBordado(ProfesorRequests.Pase peticion) {
		return peticion != null && Boolean.TRUE.equals(peticion.rojoBordado());
	}
}
