package com.taemoi.project.plataforma;

/**
 * Una escuela de {@code GET /api/plataforma/escuelas}: los campos de {@link EscuelaPlataformaDTO} y, desde «Darme
 * acceso», {@code soyPropietario}: si la cuenta de la sesión tiene una membresía PROPIETARIO activa en ella. Solo la
 * lista lo lleva; las respuestas del logo y del color siguen con {@link EscuelaPlataformaDTO}.
 */
public record EscuelaListadoPlataformaDTO(Long id, String nombre, boolean tieneLogo, boolean marcaHeredada,
		String colorPrimario, boolean soyPropietario) {

	static EscuelaListadoPlataformaDTO de(EscuelaPlataformaDTO escuela, boolean soyPropietario) {
		return new EscuelaListadoPlataformaDTO(escuela.id(), escuela.nombre(), escuela.tieneLogo(),
				escuela.marcaHeredada(), escuela.colorPrimario(), soyPropietario);
	}
}
