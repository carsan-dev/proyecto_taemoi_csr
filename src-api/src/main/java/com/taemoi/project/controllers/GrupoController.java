package com.taemoi.project.controllers;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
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

import jakarta.validation.Valid;

import com.taemoi.project.dtos.response.AlumnoCortoDTO;
import com.taemoi.project.dtos.response.GrupoConAlumnosDTO;
import com.taemoi.project.dtos.response.GrupoResumenDTO;
import com.taemoi.project.dtos.response.TipoGrupoDTO;
import com.taemoi.project.dtos.response.TurnoCortoDTO;
import com.taemoi.project.dtos.response.TurnoDelAlumnoEnGrupoDTO;
import com.taemoi.project.exceptions.grupo.GrupoNoEncontradoException;
import com.taemoi.project.exceptions.turno.TurnoNoEncontradoException;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.TiposGrupoService;

/**
 * Controlador REST que gestiona las operaciones relacionadas con los grupos en
 * el sistema. Proporciona endpoints para recuperar, crear, actualizar y
 * eliminar información de los grupos, a la par que añadir a alumnos a dichos
 * grupos. Se requiere que el usuario tenga el rol ROLE_USER o ROLE_ADMIN para
 * acceder a estos endpoints.
 */
@RestController
@RequestMapping("/api/grupos")
public class GrupoController {

	/**
	 * Inyección del servicio de grupo.
	 */
	@Autowired
	private GrupoService grupoService;

	@Autowired
	private TiposGrupoService tiposGrupoService;

	@Autowired private com.taemoi.project.services.PreinscripcionService preinscripcionService;

	/**
	 * Grupos en versión ligera: datos del grupo, número de alumnos y turnos, sin los alumnos. Gestión: todos; responsable
	 * de sede: los grupos de sus sedes. Con {@code sedeId} (pieza 9-6), solo los de esa sede.
	 */
	@GetMapping("/resumen")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE')")
	public List<GrupoResumenDTO> obtenerResumenGrupos(@RequestParam(required = false) Long sedeId) {
		return sedeId != null ? grupoService.obtenerResumenGrupos(sedeId) : grupoService.obtenerResumenGrupos();
	}

	/**
	 * Decisión P-6: los tipos de grupo de la escuela activa, en orden (cada disciplina activa y, si permite competición,
	 * «X Competición» detrás). Los mismos permisos que el conteo, que lleva estas opciones como claves.
	 */
	@GetMapping("/tipos")
	@PreAuthorize("hasRole('ROLE_MANAGER') || hasRole('ROLE_ADMIN') || hasRole('ROLE_RESPONSABLE_SEDE')")
	public List<TipoGrupoDTO> obtenerTiposGrupo() {
		return tiposGrupoService.opciones();
	}

	@GetMapping("/conteo-alumnos")
	@PreAuthorize("hasRole('ROLE_MANAGER') || hasRole('ROLE_ADMIN') || hasRole('ROLE_RESPONSABLE_SEDE')")
	public ResponseEntity<Map<String, Map<String, Long>>> obtenerConteoAlumnosPorGrupo() {
		Map<String, Map<String, Long>> conteoAlumnos = grupoService.contarAlumnosPorGrupo();
		return ResponseEntity.ok(conteoAlumnos);
	}

	@GetMapping("/tipo/{tipo}/alumnos")
	@PreAuthorize("hasRole('ROLE_MANAGER') || hasRole('ROLE_ADMIN') || hasRole('ROLE_RESPONSABLE_SEDE')")
	public ResponseEntity<List<AlumnoCortoDTO>> obtenerAlumnosPorCategoria(@PathVariable String tipo) {
		try {
			List<AlumnoCortoDTO> alumnos = grupoService.obtenerAlumnosPorTipo(tipo);
			return ResponseEntity.ok(alumnos);
		} catch (GrupoNoEncontradoException e) {
			return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
		}
	}

	/**
	 * Obtiene un grupo con sus alumnos por su ID.
	 *
	 * @param id El ID del grupo a obtener.
	 * @return ResponseEntity que contiene el objeto GrupoConAlumnosDTO si se
	 *         encuentra el grupo; de lo contrario, un ResponseEntity con estado
	 *         NOT_FOUND.
	 */
	@GetMapping("/{id}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#id,'LEER')")
	public ResponseEntity<GrupoConAlumnosDTO> obtenerGrupoConAlumnosPorId(@PathVariable @NonNull Long id) {
		Optional<GrupoConAlumnosDTO> grupoDTO = grupoService.obtenerGrupoConAlumnosPorId(id);
		return grupoDTO.map(value -> new ResponseEntity<>(value, HttpStatus.OK))
				.orElseGet(() -> new ResponseEntity<>(HttpStatus.NOT_FOUND));
	}

	/**
	 * Obtiene los turnos asignados a un grupo por su ID.
	 *
	 * @param grupoId El ID del grupo.
	 * @return ResponseEntity que contiene una lista de objetos TurnoDTO si se
	 *         encuentran turnos; de lo contrario, un ResponseEntity con estado
	 *         NOT_FOUND.
	 */
	@GetMapping("/{grupoId}/turnos")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#grupoId,'LEER')")
	public ResponseEntity<List<TurnoCortoDTO>> obtenerTurnosDelGrupo(@PathVariable @NonNull Long grupoId) {
		List<TurnoCortoDTO> turnosDTO = grupoService.obtenerTurnosDelGrupo(grupoId);
		if (!turnosDTO.isEmpty()) {
			return ResponseEntity.ok(turnosDTO);
		} else {
			return ResponseEntity.notFound().build();
		}
	}

	@GetMapping("/{grupoId}/alumnos/{alumnoId}/turnos")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_USER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoComoFamiliaOSede(#alumnoId)")
	public ResponseEntity<List<TurnoDelAlumnoEnGrupoDTO>> obtenerTurnosDelAlumnoEnGrupo(@PathVariable Long grupoId,
			@PathVariable Long alumnoId) {
		List<TurnoDelAlumnoEnGrupoDTO> turnosDTO = grupoService.obtenerTurnosDelAlumnoEnGrupo(grupoId, alumnoId);
		if (!turnosDTO.isEmpty()) {
			return ResponseEntity.ok(turnosDTO);
		} else {
			return ResponseEntity.notFound().build();
		}
	}

	/**
	 * Crea un nuevo grupo.
	 *
	 * @param grupoDTO El objeto GrupoConAlumnosDTO con los datos del nuevo grupo.
	 * @return ResponseEntity que contiene el objeto GrupoConAlumnosDTO que
	 *         representa el grupo creado, con estado CREATED.
	 */
	@PostMapping
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE')")
	public ResponseEntity<GrupoConAlumnosDTO> crearGrupo(@Valid @RequestBody GrupoConAlumnosDTO grupoDTO) {
		grupoDTO.setAlumnos(null);
		GrupoConAlumnosDTO nuevoGrupoDTO = grupoService.crearGrupo(grupoDTO);
		return new ResponseEntity<>(nuevoGrupoDTO, HttpStatus.CREATED);
	}

	/**
	 * Actualiza un grupo existente por su ID.
	 *
	 * @param id       El ID del grupo a actualizar.
	 * @param grupoDTO El objeto GrupoConAlumnosDTO con los datos actualizados del
	 *                 grupo.
	 * @return ResponseEntity que contiene el objeto GrupoConAlumnosDTO que
	 *         representa el grupo actualizado, con estado OK; o un ResponseEntity
	 *         con estado NOT_FOUND si no se encuentra el grupo.
	 */
	@PutMapping("/{id}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#id,'EDITAR')")
	public ResponseEntity<GrupoConAlumnosDTO> actualizarGrupo(@PathVariable @NonNull Long id,
			@Valid @RequestBody GrupoConAlumnosDTO grupoDTO) {
		GrupoConAlumnosDTO grupoActualizadoDTO = grupoService.actualizarGrupo(id, grupoDTO);
		if (grupoActualizadoDTO != null) {
			return new ResponseEntity<>(grupoActualizadoDTO, HttpStatus.OK);
		} else {
			return new ResponseEntity<>(HttpStatus.NOT_FOUND);
		}
	}

	/**
	 * Cuántas listas de asistencia se borrarían con el grupo, para avisar antes de {@link #eliminarGrupo}. Si el grupo no
	 * existe, 0: su borrado tampoco falla.
	 */
	@GetMapping("/{id}/listas-asistencia")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#id,'EDITAR')")
	public Map<String, Long> contarListasAsistencia(@PathVariable @NonNull Long id) {
		return Map.of("total", grupoService.contarListasAsistencia(id));
	}

	/**
	 * Elimina un grupo por su ID.
	 *
	 * @param id     El ID del grupo a eliminar.
	 * @param listas Las listas de asistencia que se han confirmado borrar con él. Si tiene listas y falta o no coincide,
	 *               409 y no cambia nada.
	 * @return ResponseEntity con estado NO_CONTENT.
	 */
	@DeleteMapping("/{id}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#id,'EDITAR')")
	public ResponseEntity<Void> eliminarGrupo(@PathVariable @NonNull Long id,
			@RequestParam(required = false) Long listas) {
		grupoService.eliminarGrupo(id, listas);
		return new ResponseEntity<>(HttpStatus.NO_CONTENT);
	}

	/**
	 * Agrega un alumno a un grupo.
	 *
	 * @param grupoId  El ID del grupo.
	 * @param alumnoId El ID del alumno.
	 * @return ResponseEntity con estado OK si se agrega el alumno al grupo; de lo
	 *         contrario, un ResponseEntity con estado NOT_FOUND.
	 */
	@PostMapping("/{grupoId}/alumnos/{alumnoId}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#grupoId,'EDITAR') and @acceso.alumnoEnSede(#alumnoId,'LEER')")
	public ResponseEntity<?> agregarAlumnoAGrupo(@PathVariable @NonNull Long grupoId,
			@PathVariable @NonNull Long alumnoId) {
		// Sin cargar sus alumnos: la lista se lee después de bloquear la ficha, no antes.
		if (grupoService.existeGrupo(grupoId)) {
			grupoService.agregarAlumnoAGrupo(grupoId, alumnoId);
			return ResponseEntity.ok().build();
		} else {
			return ResponseEntity.notFound().build();
		}
	}

	/**
	 * Agrega un listado de alumnos a un grupo.
	 *
	 * @param grupoId    El ID del grupo.
	 * @param alumnosIds La lista de IDs de alumno.
	 * @return ResponseEntity con estado OK si se agregan el alumno al grupo; de lo
	 *         contrario, un ResponseEntity con estado NOT_FOUND.
	 */
	@PostMapping("/{grupoId}/alumnos")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#grupoId,'EDITAR')")
	public ResponseEntity<?> agregarAlumnosAGrupo(@PathVariable @NonNull Long grupoId,
			@RequestBody List<Long> alumnosIds) {
		// Sin cargar sus alumnos: la lista se lee después de bloquear la ficha, no antes.
		if (grupoService.existeGrupo(grupoId)) {
			grupoService.agregarAlumnosAGrupo(grupoId, alumnosIds);
			return ResponseEntity.ok().build();
		} else {
			return ResponseEntity.notFound().build();
		}
	}

	/**
	 * Elimina un alumno de un grupo.
	 *
	 * @param grupoId  El ID del grupo.
	 * @param alumnoId El ID del alumno.
	 * @return ResponseEntity con estado OK si se elimina el alumno del grupo; de lo
	 *         contrario, un ResponseEntity con estado NOT_FOUND.
	 */
	@DeleteMapping("/{grupoId}/alumnos/{alumnoId}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#grupoId,'EDITAR') and @acceso.alumnoEnSede(#alumnoId,'LEER')")
	public ResponseEntity<Void> eliminarAlumnoDeGrupo(@PathVariable @NonNull Long grupoId,
			@PathVariable @NonNull Long alumnoId) {
		Optional<GrupoConAlumnosDTO> grupoOptional = grupoService.obtenerGrupoConAlumnosPorId(grupoId);

		if (grupoOptional.isEmpty()) {
			return new ResponseEntity<>(HttpStatus.NOT_FOUND);
		}

		GrupoConAlumnosDTO grupo = grupoOptional.get();

		boolean alumnoEncontrado = grupo.getAlumnos().stream().anyMatch(alumno -> alumno.getId().equals(alumnoId));

		if (!alumnoEncontrado) {
			return new ResponseEntity<>(HttpStatus.NOT_FOUND);
		}

		grupoService.eliminarAlumnoDeGrupo(grupoId, alumnoId);
		preinscripcionService.promocionarTodas();
		return new ResponseEntity<>(HttpStatus.NO_CONTENT);
	}

	/**
	 * Agrega un turno a un grupo.
	 *
	 * @param grupoId El ID del grupo.
	 * @param turnoId El ID del turno.
	 * @return ResponseEntity con estado OK si se agrega el turno al grupo; de lo
	 *         contrario, un ResponseEntity con estado NOT_FOUND.
	 */
	@PostMapping("/{grupoId}/turnos/{turnoId}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#grupoId,'EDITAR') and @acceso.turnoEnSede(#turnoId,'EDITAR')")
	public ResponseEntity<?> agregarTurnoAGrupo(@PathVariable @NonNull Long grupoId,
			@PathVariable @NonNull Long turnoId) {
		try {
			grupoService.agregarTurnoAGrupo(grupoId, turnoId);
			return ResponseEntity.ok().build();
		} catch (GrupoNoEncontradoException | TurnoNoEncontradoException e) {
			return ResponseEntity.notFound().build();
		}
	}

	/**
	 * Elimina un turno de un grupo.
	 *
	 * @param grupoId El ID del grupo.
	 * @param turnoId El ID del turno.
	 * @return ResponseEntity con estado OK si se elimina el turno del grupo; de lo
	 *         contrario, un ResponseEntity con estado NOT_FOUND.
	 */
	@DeleteMapping("/{grupoId}/turnos/{turnoId}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.grupoEnSede(#grupoId,'EDITAR') and @acceso.turnoEnSede(#turnoId,'EDITAR')")
	public ResponseEntity<?> eliminarTurnoDeGrupo(@PathVariable @NonNull Long grupoId,
			@PathVariable @NonNull Long turnoId) {
		try {
			grupoService.eliminarTurnoDeGrupo(grupoId, turnoId);
			preinscripcionService.promocionarTodas();
			return ResponseEntity.ok().build();
		} catch (GrupoNoEncontradoException | TurnoNoEncontradoException e) {
			return ResponseEntity.notFound().build();
		}
	}
}
