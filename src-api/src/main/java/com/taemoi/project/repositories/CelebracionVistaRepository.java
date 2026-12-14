package com.taemoi.project.repositories;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import com.taemoi.project.entities.CelebracionVista;
import com.taemoi.project.entities.TipoCelebracion;

/** Celebraciones ya vistas por cada cuenta. Las consultas JPQL son de la escuela activa ({@code @TenantId}). */
@Repository
public interface CelebracionVistaRepository extends JpaRepository<CelebracionVista, Long> {

	/** Las claves que esa cuenta ya ha visto de ese alumno. */
	@Query("SELECT v.clave FROM CelebracionVista v WHERE v.usuarioId = :usuario AND v.alumnoId = :alumno AND v.tipo = :tipo")
	List<Long> clavesVistas(@Param("usuario") Long usuarioId, @Param("alumno") Long alumnoId,
			@Param("tipo") TipoCelebracion tipo);

	/**
	 * La da por vista. Repetirla, también a la vez desde dos dispositivos, no falla ni añade otra fila: la clave única de la
	 * tabla hace de árbitro. Nativa, con la escuela explícita.
	 */
	@Modifying
	@Query(value = """
			INSERT INTO celebracion_vista (organizacion_id, usuario_id, alumno_id, tipo, clave)
			VALUES (:organizacion, :usuario, :alumno, :tipo, :clave)
			ON DUPLICATE KEY UPDATE clave = celebracion_vista.clave""", nativeQuery = true)
	void marcar(@Param("organizacion") Long organizacion, @Param("usuario") Long usuarioId,
			@Param("alumno") Long alumnoId, @Param("tipo") String tipo, @Param("clave") Long clave);

	/** Al anonimizar al alumno (al borrarlo caen en cascada). */
	@Modifying(flushAutomatically = true)
	@Query("DELETE FROM CelebracionVista v WHERE v.alumnoId = :alumnoId")
	void borrarDelAlumno(@Param("alumnoId") Long alumnoId);
}
