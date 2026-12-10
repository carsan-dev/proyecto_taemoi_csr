package com.taemoi.project.integracion;

import org.springframework.jdbc.core.JdbcTemplate;

import com.taemoi.project.entities.Deporte;
import com.taemoi.project.entities.DeporteGrado;
import com.taemoi.project.repositories.DeporteGradoRepository;
import com.taemoi.project.repositories.DeporteRepository;

/**
 * Vínculos con el molde de la plataforma para los datos de prueba. Desde V32_20 {@code disciplina.deporte_id} y
 * {@code grado.deporte_grado_id} son NOT NULL: toda disciplina y todo grado que cree un test lleva su deporte y su
 * grado del molde. Los seis deportes del molde (V32_16) tienen los códigos de siempre, y taekwondo, kickboxing y
 * gimnasia acrobática los 19 grados de Taemoi ({@code BLANCO} … {@code NEGRO_5_DAN}). Para un deporte que no está en
 * el molde (un test con una escuela de judo o yoga) se crea uno de prueba DESACTIVADO (no se ofrece en el alta).
 */
final class MoldeDePrueba {

	/** Subconsulta SQL para {@code disciplina.deporte_id}: parámetro (código del deporte). */
	static final String DEPORTE_ID = "(SELECT p.id FROM deporte p WHERE p.codigo = ?)";

	/** Subconsulta SQL para {@code grado.deporte_grado_id}: parámetros (código del deporte, código del grado). */
	static final String DEPORTE_GRADO_ID = "(SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id"
			+ " WHERE p.codigo = ? AND dg.codigo = ?)";

	private MoldeDePrueba() {
	}

	/** Id del deporte con ese código; si no está en el molde, lo crea desactivado y sin grados. */
	static long deporte(JdbcTemplate jdbc, String codigo) {
		jdbc.update("""
				INSERT INTO deporte (codigo, nombre, tiene_grados, permite_competicion, requiere_licencia, edad_adulto,
				  orden, activo, actualizado_en)
				SELECT ?, ?, FALSE, FALSE, FALSE, 14, 999, FALSE, NOW() FROM DUAL
				WHERE NOT EXISTS (SELECT 1 FROM deporte WHERE codigo = ?)""", codigo, codigo + " (prueba)", codigo);
		return jdbc.queryForObject("SELECT id FROM deporte WHERE codigo = ?", Long.class, codigo);
	}

	/**
	 * Id del grado del molde de ese deporte con ese código; si no existe y el deporte es de prueba (desactivado), crea
	 * el deporte si hace falta y el grado. Nunca añade grados a un deporte activo del molde: cambiaría lo que ven los
	 * demás tests (Moiskimdo dejaría de estar «Al día»).
	 */
	static long grado(JdbcTemplate jdbc, String codigoDeporte, String codigo) {
		long deporte = deporte(jdbc, codigoDeporte);
		boolean activo = Boolean.TRUE.equals(
				jdbc.queryForObject("SELECT activo FROM deporte WHERE id = ?", Boolean.class, deporte));
		Integer existe = jdbc.queryForObject("SELECT COUNT(*) FROM deporte_grado WHERE deporte_id = ? AND codigo = ?",
				Integer.class, deporte, codigo);
		if (activo && existe == 0) {
			throw new IllegalStateException("Sin grado en el molde: " + codigoDeporte + "/" + codigo);
		}
		jdbc.update("""
				INSERT INTO deporte_grado (deporte_id, codigo, nombre, orden, aplica_a, requiere_examen)
				SELECT ?, ?, ?, 0, 'TODOS', TRUE FROM DUAL
				WHERE NOT EXISTS (SELECT 1 FROM deporte_grado WHERE deporte_id = ? AND codigo = ?)""", deporte, codigo,
				codigo, deporte, codigo);
		return jdbc.queryForObject("SELECT id FROM deporte_grado WHERE deporte_id = ? AND codigo = ?", Long.class,
				deporte, codigo);
	}

	/** El deporte del molde con ese código (para las disciplinas que un test crea con JPA). */
	static Deporte deporte(DeporteRepository deportes, String codigo) {
		return deportes.findByCodigo(codigo)
				.orElseThrow(() -> new IllegalStateException("Sin deporte en el molde: " + codigo));
	}

	/** El grado del molde de ese deporte con ese código (para los grados que un test crea con JPA). */
	static DeporteGrado grado(DeporteGradoRepository grados, String codigoDeporte, String codigo) {
		return grados.porCodigo(codigoDeporte, codigo)
				.orElseThrow(() -> new IllegalStateException("Sin grado en el molde: " + codigoDeporte + "/" + codigo));
	}
}
