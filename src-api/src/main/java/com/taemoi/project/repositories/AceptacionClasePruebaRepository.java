package com.taemoi.project.repositories;

import java.time.LocalDateTime;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.taemoi.project.entities.AceptacionClasePrueba;

/**
 * Aceptaciones de la clase de prueba gratis; filtradas por la escuela activa como toda {@code EntidadOrganizacion}
 * (también las consultas por {@code Specification}, que son Criteria). Nada de SQL nativo sobre esta tabla.
 */
public interface AceptacionClasePruebaRepository extends JpaRepository<AceptacionClasePrueba, Long>,
		JpaSpecificationExecutor<AceptacionClasePrueba> {

	/**
	 * Borra las aceptaciones de la escuela dada aceptadas ANTES de {@code limite} (estrictamente); solo por fecha. La
	 * escuela va explícita además del filtro de Hibernate: debe ser la activa.
	 *
	 * @return filas borradas
	 */
	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("DELETE FROM AceptacionClasePrueba a WHERE a.organizacionId = :organizacionId AND a.aceptadaEn < :limite")
	int borrarAceptadasAntesDe(@Param("organizacionId") Long organizacionId, @Param("limite") LocalDateTime limite);
}
