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

	/** Ids de los cargos de los inscritos en la convocatoria, ascendentes y sin cargar las entidades. */
	@Query("SELECT pa.id FROM AlumnoConvocatoria ac JOIN ac.productoAlumno pa WHERE ac.convocatoria.id = :convocatoriaId "
			+ "ORDER BY pa.id")
	List<Long> idsDeCargos(@Param("convocatoriaId") Long convocatoriaId);

	/** Como {@link #bloquearPorId}, todas las inscripciones de la convocatoria, por id ascendente. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT ac.id FROM AlumnoConvocatoria ac WHERE ac.convocatoria.id = :convocatoriaId ORDER BY ac.id")
	List<Long> bloquearDeConvocatoria(@Param("convocatoriaId") Long convocatoriaId);
}
