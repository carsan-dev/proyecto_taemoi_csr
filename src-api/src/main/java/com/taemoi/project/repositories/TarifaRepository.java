package com.taemoi.project.repositories;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import com.taemoi.project.entities.Tarifa;

import jakarta.persistence.LockModeType;

/** Tarifas de la organización activa (filtradas por {@code @TenantId}). */
@Repository
public interface TarifaRepository extends JpaRepository<Tarifa, Long> {

	/**
	 * Bloquea (SELECT ... FOR UPDATE) la tarifa de la escuela activa, sin cargar la entidad. Solo en transacción; si son
	 * varias, por id ascendente.
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT t.id FROM Tarifa t WHERE t.id = :id")
	Optional<Long> bloquearPorId(@Param("id") Long id);

	Optional<Tarifa> findByCodigo(String codigo);

	/** Orden del catálogo: {@code tarifa.orden} y, a igualdad, el de alta (V30). */
	List<Tarifa> findByActivaTrueOrderByOrdenAscIdAsc();

	/** Todas (también inactivas), en el orden del catálogo. */
	List<Tarifa> findAllByOrderByOrdenAscIdAsc();
}
