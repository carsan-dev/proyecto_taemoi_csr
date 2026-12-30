package com.taemoi.project.repositories;

import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import com.taemoi.project.entities.Producto;
import com.taemoi.project.entities.TipoProducto;

import jakarta.persistence.LockModeType;

@Repository
public interface ProductoRepository extends JpaRepository<Producto, Long>, JpaSpecificationExecutor<Producto> {

	/**
	 * Bloquea (SELECT ... FOR UPDATE) el producto de la escuela activa, sin cargar la entidad. Solo en transacción y, si
	 * también se bloquean sus cargos, DESPUÉS de ellos (como al borrarlo).
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT p.id FROM Producto p WHERE p.id = :id")
	Optional<Long> bloquearPorId(@Param("id") Long id);

	Page<Producto> findByConceptoContaining(String concepto, Pageable pageable);

	Optional<Producto> findFirstByConcepto(String nombreProducto);

	// --- Catálogo (servicios nuevos, V24) ---

	Optional<Producto> findByCodigo(String codigo);

	/** Producto que concede grado con ese concepto exacto (el clasificado de menor id). */
	Optional<Producto> findFirstByConceptoAndGradoIsNotNullOrderByIdAsc(String concepto);

	/** Todos los productos que conceden grado, por id (resolver muchos conceptos con una sola consulta). */
	List<Producto> findByGradoIsNotNullOrderByIdAsc();

	/** Productos de ese tipo que conceden grado (los clasificados). */
	List<Producto> findByTipoAndGradoIsNotNullOrderByIdAsc(TipoProducto tipo);

	List<Producto> findByTipoAndDisciplinaIdOrderByIdAsc(TipoProducto tipo, Long disciplinaId);

	List<Producto> findByTipoAndDisciplinaIsNullOrderByIdAsc(TipoProducto tipo);

	/** Productos del catálogo con codigo (para detectar las variantes de licencia de una disciplina). */
	List<Producto> findByCodigoIsNotNullOrderByIdAsc();
}
