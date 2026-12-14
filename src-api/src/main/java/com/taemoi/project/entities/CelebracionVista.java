package com.taemoi.project.entities;

import java.time.LocalDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Una celebración que una cuenta ya ha visto de un alumno ({@code celebracion_vista} de V32_22): única por cuenta, alumno,
 * tipo y clave. Solo se lee: la escribe la sentencia idempotente
 * {@link com.taemoi.project.repositories.CelebracionVistaRepository#marcar}.
 */
@Entity
@Table(name = "celebracion_vista")
public class CelebracionVista extends EntidadOrganizacion {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(name = "usuario_id", nullable = false, updatable = false)
	private Long usuarioId;

	@Column(name = "alumno_id", nullable = false, updatable = false)
	private Long alumnoId;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, updatable = false, length = 20)
	private TipoCelebracion tipo;

	@Column(nullable = false, updatable = false)
	private Long clave;

	@Column(nullable = false, updatable = false)
	private LocalDateTime momento;

	protected CelebracionVista() {
	}
}
