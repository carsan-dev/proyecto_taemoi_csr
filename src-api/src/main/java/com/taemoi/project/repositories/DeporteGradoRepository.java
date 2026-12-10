package com.taemoi.project.repositories;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import com.taemoi.project.entities.DeporteGrado;

/** Grados del molde de la plataforma (globales: sin {@code @TenantId}). */
@Repository
public interface DeporteGradoRepository extends JpaRepository<DeporteGrado, Long> {

	/** Todos los grados del deporte, retirados incluidos, por orden e id. */
	@Query("SELECT g FROM DeporteGrado g WHERE g.deporte.id = :deporte ORDER BY g.orden ASC, g.id ASC")
	List<DeporteGrado> deTodos(@Param("deporte") Long deporteId);

	/** Los grados vigentes (no retirados) del deporte, por orden e id. */
	@Query("SELECT g FROM DeporteGrado g WHERE g.deporte.id = :deporte AND g.retirado = FALSE "
			+ "ORDER BY g.orden ASC, g.id ASC")
	List<DeporteGrado> vigentes(@Param("deporte") Long deporteId);

	@Query("SELECT g FROM DeporteGrado g WHERE g.deporte.codigo = :deporte AND g.codigo = :codigo")
	Optional<DeporteGrado> porCodigo(@Param("deporte") String codigoDeporte, @Param("codigo") String codigo);
}
