package com.taemoi.project.repositories;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.taemoi.project.entities.AlumnoConvocatoria;

import jakarta.persistence.LockModeType;

public interface AlumnoConvocatoriaRepository extends JpaRepository<AlumnoConvocatoria, Long> {
	Optional<AlumnoConvocatoria> findByProductoAlumnoId(Long productoAlumnoId);

	Optional<AlumnoConvocatoria> findByConvocatoriaIdAndAlumnoId(Long convocatoriaId, Long alumnoId);

	List<AlumnoConvocatoria> findByAlumnoId(Long alumnoId);

	/**
	 * Bloquea (SELECT ... FOR UPDATE) la fila de la inscripción de la escuela activa, sin cargar la entidad ni bloquear
	 * filas de otras tablas. Solo en transacción y, si tiene cargo, DESPUÉS de bloquearlo.
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT ac.id FROM AlumnoConvocatoria ac WHERE ac.id = :id")
	Optional<Long> bloquearPorId(@Param("id") Long id);
}
