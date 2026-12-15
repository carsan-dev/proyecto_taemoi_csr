package com.taemoi.project.repositories;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import com.taemoi.project.entities.AscensoGrado;

import jakarta.persistence.LockModeType;

/** Subidas de grado de la escuela activa ({@code @TenantId}). */
@Repository
public interface AscensoGradoRepository extends JpaRepository<AscensoGrado, Long> {

	/** Una subida para el área de familias. {@code gradoAnterior} es {@code null} si no consta (carga inicial). */
	interface AscensoParaCelebrar {
		Long getId();

		Long getAlumnoDeporteId();

		String getDeporte();

		String getGradoAnterior();

		String getGradoNuevo();

		/** Cuándo se guardó, con el reloj de la JVM; en la carga inicial, el que le dio la carga. */
		LocalDateTime getMomento();
	}

	/** La última subida guardada de la inscripción, su momento y los órdenes de sus grados. */
	interface UltimoAscenso {
		Long getId();

		Integer getOrdenAnterior();

		Integer getOrdenNuevo();

		LocalDateTime getMomento();
	}

	/**
	 * Las subidas de sus inscripciones activas hasta el grado que tiene ahora, de la más nueva a la más antigua. Puede haber
	 * varias de la misma inscripción (subió, bajó y volvió a subir): vale la primera de cada una.
	 */
	@Query("""
			SELECT s.id AS id, ad.id AS alumnoDeporteId, d.codigo AS deporte, anterior.codigo AS gradoAnterior,
			       nuevo.codigo AS gradoNuevo, s.momento AS momento
			FROM AscensoGrado s
			JOIN AlumnoDeporte ad ON ad.id = s.alumnoDeporteId
			JOIN ad.disciplina d
			JOIN Grado nuevo ON nuevo.id = s.gradoNuevoId
			LEFT JOIN Grado anterior ON anterior.id = s.gradoAnteriorId
			WHERE ad.alumno.id = :alumno AND ad.activo = TRUE AND ad.grado.id = s.gradoNuevoId
			ORDER BY s.id DESC""")
	List<AscensoParaCelebrar> hastaElGradoActual(@Param("alumno") Long alumnoId);

	@Query("""
			SELECT s.id AS id, anterior.orden AS ordenAnterior, nuevo.orden AS ordenNuevo, s.momento AS momento
			FROM AscensoGrado s
			JOIN Grado nuevo ON nuevo.id = s.gradoNuevoId
			LEFT JOIN Grado anterior ON anterior.id = s.gradoAnteriorId
			WHERE s.alumnoDeporteId = :inscripcion ORDER BY s.id DESC LIMIT 1""")
	Optional<UltimoAscenso> ultimoDe(@Param("inscripcion") Long alumnoDeporteId);

	/** La subida acabó en otro grado. Solo en la transacción que ya tiene bloqueada la inscripción. */
	@Modifying
	@Query("UPDATE AscensoGrado s SET s.gradoNuevoId = :grado WHERE s.id = :id")
	void corregirGradoNuevo(@Param("id") Long id, @Param("grado") Long gradoNuevoId);

	/**
	 * Bloquea la subida y devuelve su inscripción, sin tocar ninguna otra tabla. Así no desaparece mientras se marca como
	 * vista. Solo en transacción.
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT s.alumnoDeporteId FROM AscensoGrado s WHERE s.id = :id")
	Optional<Long> bloquearYLeerInscripcion(@Param("id") Long id);

	/** Al anonimizar al alumno, con sus inscripciones ya bloqueadas (al borrarlo caen en cascada). */
	@Modifying(flushAutomatically = true)
	@Query("DELETE FROM AscensoGrado s WHERE s.alumnoDeporteId IN :inscripciones")
	void borrarDeInscripciones(@Param("inscripciones") List<Long> alumnoDeporteIds);
}
