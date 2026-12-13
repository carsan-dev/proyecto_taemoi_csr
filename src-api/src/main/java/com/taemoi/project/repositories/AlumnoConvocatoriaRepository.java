package com.taemoi.project.repositories;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.taemoi.project.entities.AlumnoConvocatoria;

import jakarta.persistence.LockModeType;

public interface AlumnoConvocatoriaRepository extends JpaRepository<AlumnoConvocatoria, Long> {
	Optional<AlumnoConvocatoria> findByProductoAlumnoId(Long productoAlumnoId);

	Optional<AlumnoConvocatoria> findByConvocatoriaIdAndAlumnoId(Long convocatoriaId, Long alumnoId);

	List<AlumnoConvocatoria> findByAlumnoId(Long alumnoId);

	/** Si el alumno (él o su disciplina) ya tiene alguna inscripción en la convocatoria. */
	@Query("SELECT COUNT(ac) > 0 FROM AlumnoConvocatoria ac WHERE ac.convocatoria.id = :convocatoriaId "
			+ "AND (ac.alumno.id = :alumnoId OR ac.alumnoDeporte.id = :alumnoDeporteId)")
	boolean estaInscrito(@Param("convocatoriaId") Long convocatoriaId, @Param("alumnoId") Long alumnoId,
			@Param("alumnoDeporteId") Long alumnoDeporteId);

	/**
	 * Bloquea (SELECT ... FOR UPDATE) la fila de la inscripción de la escuela activa, sin cargar la entidad ni bloquear
	 * filas de otras tablas. Solo en transacción y, si tiene cargo, DESPUÉS de bloquearlo.
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT ac.id FROM AlumnoConvocatoria ac WHERE ac.id = :id")
	Optional<Long> bloquearPorId(@Param("id") Long id);

	/** Como {@link #bloquearPorId}; devuelve si la inscripción está pagada, leído con la fila ya bloqueada. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT ac.pagado FROM AlumnoConvocatoria ac WHERE ac.id = :id")
	Optional<Boolean> bloquearYLeerPagado(@Param("id") Long id);

	/**
	 * Borra la inscripción de la escuela activa con una sentencia y vacía la sesión. {@code delete(entidad)} no sirve:
	 * {@code Convocatoria.alumnosConvocatoria} y {@code AlumnoDeporte.convocatorias} propagan la persistencia y, si alguna
	 * está cargada, Hibernate cancela el borrado sin avisar («un-scheduling entity deletion»). Bloquear un cargo las carga:
	 * releerlo arrastra alumno → disciplinas → convocatorias. Tras llamarlo, las entidades ya leídas quedan desvinculadas:
	 * no hay que volver a guardarlas. Devuelve las filas borradas (0 si ya no estaba).
	 */
	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("DELETE FROM AlumnoConvocatoria ac WHERE ac.id = :id")
	int borrarPorId(@Param("id") Long id);

	/** Una inscripción y el cargo de su examen ({@code null} en las más antiguas), sin cargar las entidades. */
	interface InscripcionConCargo {
		Long getId();

		Long getCargoId();
	}

	/**
	 * Inscripciones del alumno en convocatorias de esa disciplina, por id ascendente: las que apuntan a su disciplina y las
	 * antiguas que no apuntan a ninguna, por la de la convocatoria. El cargo de un examen no apunta a la disciplina: solo se
	 * llega a él por aquí.
	 */
	@Query("SELECT ac.id AS id, pa.id AS cargoId FROM AlumnoConvocatoria ac LEFT JOIN ac.productoAlumno pa "
			+ "LEFT JOIN ac.convocatoria c WHERE ac.alumnoDeporte.id = :alumnoDeporteId OR (ac.alumnoDeporte IS NULL "
			+ "AND ac.alumno.id = :alumnoId AND c.disciplina.id = :disciplinaId) ORDER BY ac.id")
	List<InscripcionConCargo> deLaDisciplina(@Param("alumnoDeporteId") Long alumnoDeporteId,
			@Param("alumnoId") Long alumnoId, @Param("disciplinaId") Long disciplinaId);

	/** Como {@link #deLaDisciplina}, todas las del alumno. */
	@Query("SELECT ac.id AS id, pa.id AS cargoId FROM AlumnoConvocatoria ac LEFT JOIN ac.productoAlumno pa "
			+ "WHERE ac.alumno.id = :alumnoId OR ac.alumnoDeporte.id IN (SELECT ad.id FROM AlumnoDeporte ad "
			+ "WHERE ad.alumno.id = :alumnoId) ORDER BY ac.id")
	List<InscripcionConCargo> delAlumno(@Param("alumnoId") Long alumnoId);

	/** Ids de los cargos de los inscritos en la convocatoria, ascendentes y sin cargar las entidades. */
	@Query("SELECT pa.id FROM AlumnoConvocatoria ac JOIN ac.productoAlumno pa WHERE ac.convocatoria.id = :convocatoriaId "
			+ "ORDER BY pa.id")
	List<Long> idsDeCargos(@Param("convocatoriaId") Long convocatoriaId);

	/** Como {@link #bloquearPorId}, todas las inscripciones de la convocatoria, por id ascendente. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT ac.id FROM AlumnoConvocatoria ac WHERE ac.convocatoria.id = :convocatoriaId ORDER BY ac.id")
	List<Long> bloquearDeConvocatoria(@Param("convocatoriaId") Long convocatoriaId);
}
