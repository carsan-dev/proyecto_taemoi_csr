package com.taemoi.project.plataforma.deportes;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import com.taemoi.project.plataforma.deportes.DeportesDTOs.EscuelaRef;

/**
 * Lecturas ENTRE ESCUELAS del catálogo común de deportes para el administrador de plataforma, por la excepción
 * documentada del repositorio de errores de plataforma (docs/multi-escuela/fase3-sedes-permisos.md §4): SQL con
 * {@code JdbcTemplate} en el paquete de plataforma, solo SELECT, columnas explícitas y solo datos del catálogo (ids,
 * nombres de escuela, recuentos): ningún dato de alumnos ni de personas. Solo la usan los servicios de este paquete,
 * detrás de {@code /api/plataforma/**}.
 */
@Repository
public class ConsultasDeportesPlataforma {

	/** Una escuela que imparte un deporte ({@code disciplina.activa}). */
	public record Imparte(Long deporteId, Long organizacionId, String organizacionNombre) {
	}

	private final JdbcTemplate jdbc;

	public ConsultasDeportesPlataforma(JdbcTemplate jdbc) {
		this.jdbc = jdbc;
	}

	/** Deporte → escuelas que lo imparten (disciplina activa y enlazada), por nombre de escuela. */
	public Map<Long, List<EscuelaRef>> escuelasQueImparten() {
		Map<Long, List<EscuelaRef>> porDeporte = new HashMap<>();
		jdbc.query("""
				SELECT d.deporte_id, o.id AS organizacion_id, o.nombre AS organizacion_nombre
				FROM disciplina d JOIN organizacion o ON o.id = d.organizacion_id
				WHERE d.activa = TRUE AND d.deporte_id IS NOT NULL
				ORDER BY o.nombre, o.id""", rs -> {
			porDeporte.computeIfAbsent(rs.getLong("deporte_id"), k -> new java.util.ArrayList<>())
					.add(new EscuelaRef(rs.getLong("organizacion_id"), rs.getString("organizacion_nombre")));
		});
		return porDeporte;
	}

	/** Cuántas disciplinas de cualquier escuela (activas o no) están enlazadas al deporte. */
	public long disciplinasEnlazadas(Long deporteId) {
		Long n = jdbc.queryForObject("SELECT COUNT(d.id) FROM disciplina d WHERE d.deporte_id = ?", Long.class,
				deporteId);
		return n == null ? 0 : n;
	}

	/** Grado del molde → copias en cualquier escuela ({@code grado.deporte_grado_id}). */
	public Map<Long, Long> copiasPorGrado(Long deporteId) {
		Map<Long, Long> copias = new HashMap<>();
		jdbc.query("""
				SELECT g.deporte_grado_id, COUNT(g.id) AS copias
				FROM grado g JOIN deporte_grado dg ON dg.id = g.deporte_grado_id
				WHERE dg.deporte_id = ?
				GROUP BY g.deporte_grado_id""", rs -> {
			copias.put(rs.getLong("deporte_grado_id"), rs.getLong("copias"));
		}, deporteId);
		return copias;
	}
}
