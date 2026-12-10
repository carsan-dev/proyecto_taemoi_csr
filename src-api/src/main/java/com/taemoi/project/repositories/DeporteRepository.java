package com.taemoi.project.repositories;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import com.taemoi.project.entities.Deporte;

import jakarta.persistence.LockModeType;

/** Deportes del molde de la plataforma (globales: sin {@code @TenantId}). */
@Repository
public interface DeporteRepository extends JpaRepository<Deporte, Long> {

	List<Deporte> findAllByOrderByOrdenAscIdAsc();

	List<Deporte> findByActivoTrueOrderByOrdenAscIdAsc();

	Optional<Deporte> findByCodigo(String codigo);

	/** El deporte bloqueado para escribir su ficha (dos guardados a la vez se ponen en fila). */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT d FROM Deporte d WHERE d.id = :id")
	Optional<Deporte> findParaEscribir(@Param("id") Long id);

	@Query("SELECT COALESCE(MAX(d.orden), 0) FROM Deporte d")
	int ordenMaximo();
}
