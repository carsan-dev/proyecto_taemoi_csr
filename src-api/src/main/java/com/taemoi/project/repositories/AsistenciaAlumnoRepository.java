package com.taemoi.project.repositories;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import com.taemoi.project.entities.AsistenciaAlumno;

/** Filas de las listas guardadas de la escuela activa ({@code @TenantId}). */
@Repository
public interface AsistenciaAlumnoRepository extends JpaRepository<AsistenciaAlumno, Long> {

	List<AsistenciaAlumno> findByClaseId(Long claseId);

	/** Filas de todas esas clases. Una consulta para todas las clases, sin N+1. */
	List<AsistenciaAlumno> findByClaseIdIn(Collection<Long> claseIds);

	/**
	 * Filas {@code [claseId, filas, presentes]} de esas clases, sin las de alumnos anonimizados (se borran al anonimizar;
	 * esto cubre un PUT en curso, como la lista). Una clase sin filas no sale.
	 */
	@Query("""
			SELECT f.claseId, COUNT(f.id), SUM(CASE WHEN f.presente = TRUE THEN 1 ELSE 0 END)
			FROM AsistenciaAlumno f JOIN Alumno a ON a.id = f.alumnoId
			WHERE f.claseId IN :clases AND a.anonimizadoEn IS NULL GROUP BY f.claseId""")
	List<Object[]> contarPorClase(@Param("clases") Collection<Long> clases);

	/**
	 * Filas {@code [alumnoId, presentes, clases, nombre, apellidos, delGrupo]} del grupo en esas fechas, ambas incluidas, sin alumnos
	 * anonimizados (como {@link #contarPorClase}). Nombre, apellidos y {@code delGrupo} (sigue en {@code alumno_grupo}, sin mirar si está activo) van al final para no mover
	 * las posiciones anteriores.
	 */
	@Query("""
			SELECT f.alumnoId, SUM(CASE WHEN f.presente = TRUE THEN 1 ELSE 0 END), COUNT(f.id), a.nombre, a.apellidos,
			CASE WHEN EXISTS (SELECT 1 FROM Grupo g JOIN g.alumnos m WHERE g.id = :grupo AND m.id = f.alumnoId)
			THEN TRUE ELSE FALSE END
			FROM AsistenciaAlumno f JOIN ClaseAsistencia c ON c.id = f.claseId JOIN Alumno a ON a.id = f.alumnoId
			WHERE c.grupoId = :grupo AND c.fecha BETWEEN :desde AND :hasta AND a.anonimizadoEn IS NULL
			GROUP BY f.alumnoId, a.nombre, a.apellidos ORDER BY f.alumnoId""")
	List<Object[]> resumenDelGrupo(@Param("grupo") Long grupoId, @Param("desde") LocalDate desde,
			@Param("hasta") LocalDate hasta);

	/**
	 * Filas {@code [turnoId, fecha, horaInicio, presente, motivoFalta]} del alumno en clases del grupo en esas fechas.
	 * {@code motivoFalta} (V32_2) va al final para no mover las posiciones anteriores.
	 */
	@Query("""
			SELECT c.turnoId, c.fecha, c.horaInicio, f.presente, f.motivoFalta
			FROM AsistenciaAlumno f JOIN ClaseAsistencia c ON c.id = f.claseId
			WHERE f.alumnoId = :alumno AND c.grupoId = :grupo AND c.fecha BETWEEN :desde AND :hasta""")
	List<Object[]> filasDelAlumno(@Param("alumno") Long alumnoId, @Param("grupo") Long grupoId,
			@Param("desde") LocalDate desde, @Param("hasta") LocalDate hasta);

	/**
	 * Filas del alumno en clases del grupo, en cualquier fecha, sin contar al alumno anonimizado: quien ya salió del grupo
	 * pero tiene listas guardadas en él.
	 */
	@Query("""
			SELECT COUNT(f.id)
			FROM AsistenciaAlumno f JOIN ClaseAsistencia c ON c.id = f.claseId JOIN Alumno a ON a.id = f.alumnoId
			WHERE f.alumnoId = :alumno AND c.grupoId = :grupo AND a.anonimizadoEn IS NULL""")
	long contarFilasEnElGrupo(@Param("alumno") Long alumnoId, @Param("grupo") Long grupoId);

	/** Decisiones 495-496: las filas de una clase cuya lista se borra. Devuelve cuántas. */
	@Modifying(flushAutomatically = true)
	@Query("DELETE FROM AsistenciaAlumno f WHERE f.claseId = :claseId")
	int borrarDeLaClase(@Param("claseId") Long claseId);

	/** Al eliminar anonimizando: su asistencia es un dato personal más y no se conserva (ver AlumnoServiceImpl). */
	@Modifying(flushAutomatically = true)
	@Query("DELETE FROM AsistenciaAlumno f WHERE f.alumnoId = :alumnoId")
	int borrarDelAlumno(@Param("alumnoId") Long alumnoId);
}
