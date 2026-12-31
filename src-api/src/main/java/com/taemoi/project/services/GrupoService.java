package com.taemoi.project.services;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.lang.NonNull;

import com.taemoi.project.dtos.response.AlumnoCortoDTO;
import com.taemoi.project.dtos.response.GrupoConAlumnosDTO;
import com.taemoi.project.dtos.response.GrupoResponseDTO;
import com.taemoi.project.dtos.response.GrupoResumenDTO;
import com.taemoi.project.dtos.response.TurnoCortoDTO;
import com.taemoi.project.dtos.response.TurnoDelAlumnoEnGrupoDTO;
import com.taemoi.project.entities.Grupo;

import jakarta.validation.Valid;

public interface GrupoService {
	/** Grupos en versión ligera (sin alumnos), por id; ver {@link GrupoResumenDTO}. */
	List<GrupoResumenDTO> obtenerResumenGrupos();

	/** Pieza 9-6 (decisión 376): el mismo resumen solo con los grupos de esa sede, por AND con el alcance. */
	List<GrupoResumenDTO> obtenerResumenGrupos(Long sedeId);

	Optional<GrupoConAlumnosDTO> obtenerGrupoConAlumnosPorId(@NonNull Long id);

	/** Si es un grupo de la escuela activa, sin cargarlo ni cargar sus alumnos. */
	boolean existeGrupo(@NonNull Long id);

	GrupoConAlumnosDTO crearGrupo(@Valid GrupoConAlumnosDTO grupoDTO);

	GrupoConAlumnosDTO actualizarGrupo(@Valid @NonNull Long id, GrupoConAlumnosDTO grupoDTO);

	/** Listas de asistencia que se borrarían con el grupo; 0 si no es un grupo de la escuela activa. */
	long contarListasAsistencia(@NonNull Long id);

	/** {@code listas}: las listas de asistencia que quien borra ha confirmado perder; {@code null} si no ha confirmado. */
	void eliminarGrupo(@NonNull Long id, Long listas);

	void agregarAlumnoAGrupo(@NonNull Long grupoId, @NonNull Long alumnoId);

	void eliminarAlumnoDeGrupo(@NonNull Long grupoId, @NonNull Long alumnoId);

	void agregarTurnoAGrupo(@NonNull Long grupoId, @NonNull Long turnoId);

	void eliminarTurnoDeGrupo(@NonNull Long grupoId, @NonNull Long turnoId);

	List<TurnoCortoDTO> obtenerTurnosDelGrupo(@NonNull Long grupoId);

	GrupoConAlumnosDTO convertirEntidadADTO(Grupo grupo);

	Grupo convertirDTOAEntidad(GrupoConAlumnosDTO grupoDTO);

	List<GrupoResponseDTO> obtenerGruposDelAlumno(@NonNull Long alumnoId);

	void agregarAlumnosAGrupo(@NonNull Long grupoId, List<Long> alumnosIds);

	List<AlumnoCortoDTO> obtenerAlumnosPorTipo(String tipo);

	Map<String, Map<String, Long>> contarAlumnosPorGrupo();

	List<TurnoDelAlumnoEnGrupoDTO> obtenerTurnosDelAlumnoEnGrupo(Long grupoId, Long alumnoId);
}
