package com.taemoi.project.entities;

import java.time.LocalDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Una subida de grado de una inscripción ({@code ascenso_grado} de V32_22), para celebrarla en el área de familias. La
 * escribe {@link com.taemoi.project.services.AscensosDeGrado} al cambiar el grado. Apunta a la inscripción y no al alumno:
 * guardarla no bloquea la ficha. El grado anterior solo falta en la carga inicial de V32_22, cuando no consta.
 */
@Entity
@Table(name = "ascenso_grado")
public class AscensoGrado extends EntidadOrganizacion {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(name = "alumno_deporte_id", nullable = false, updatable = false)
	private Long alumnoDeporteId;

	@Column(name = "grado_anterior_id")
	private Long gradoAnteriorId;

	@Column(name = "grado_nuevo_id", nullable = false)
	private Long gradoNuevoId;

	@Column(nullable = false)
	private LocalDateTime momento;

	protected AscensoGrado() {
	}

	public AscensoGrado(Long alumnoDeporteId, Long gradoAnteriorId, Long gradoNuevoId, LocalDateTime momento) {
		this.alumnoDeporteId = alumnoDeporteId;
		this.gradoAnteriorId = gradoAnteriorId;
		this.gradoNuevoId = gradoNuevoId;
		this.momento = momento;
	}

	public Long getId() {
		return id;
	}

	public Long getAlumnoDeporteId() {
		return alumnoDeporteId;
	}

	public Long getGradoAnteriorId() {
		return gradoAnteriorId;
	}

	public Long getGradoNuevoId() {
		return gradoNuevoId;
	}

	public LocalDateTime getMomento() {
		return momento;
	}
}
