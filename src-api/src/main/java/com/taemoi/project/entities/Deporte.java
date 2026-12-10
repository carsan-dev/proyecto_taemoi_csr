package com.taemoi.project.entities;

import java.time.LocalDateTime;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Deporte del molde de la plataforma (catálogo común de deportes, V32_16; decisiones d574-d590). GLOBAL: sin
 * {@code organizacion_id} ni {@code @TenantId}, como {@code usuario} y {@code organizacion}. Cada escuela que lo imparte
 * tiene su {@link Disciplina} enlazada ({@code disciplina.deporte_id}) y, si tiene grados, una copia de los
 * {@link DeporteGrado} en su sistema ({@code grado.deporte_grado_id}). Solo lo escribe la plataforma.
 */
@Entity
@Table(name = "deporte")
public class Deporte {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	/** Mismo valor que {@code disciplina.codigo} en las escuelas. Fijo una vez creado. */
	@Column(nullable = false, length = 40, updatable = false)
	private String codigo;

	/** Nombre del catálogo (la escuela tiene su nombre visible en {@code disciplina.nombre}). */
	@Column(nullable = false, length = 100)
	private String nombre;

	@Column(name = "tiene_grados", nullable = false)
	private Boolean tieneGrados = Boolean.TRUE;

	@Column(name = "permite_competicion", nullable = false)
	private Boolean permiteCompeticion = Boolean.FALSE;

	@Column(name = "requiere_licencia", nullable = false)
	private Boolean requiereLicencia = Boolean.FALSE;

	/** Edad que se cumple en el año natural a partir de la cual el alumno es adulto (se copia al activar). */
	@JdbcTypeCode(SqlTypes.TINYINT)
	@Column(name = "edad_adulto", nullable = false)
	private Integer edadAdulto;

	@Column(nullable = false)
	private Integer orden = 0;

	/** Un deporte retirado del catálogo no se ofrece para activar. */
	@Column(nullable = false)
	private Boolean activo = Boolean.TRUE;

	@Column(name = "actualizado_en", nullable = false)
	private LocalDateTime actualizadoEn;

	public Long getId() {
		return id;
	}

	public String getCodigo() {
		return codigo;
	}

	public void setCodigo(String codigo) {
		this.codigo = codigo;
	}

	public String getNombre() {
		return nombre;
	}

	public void setNombre(String nombre) {
		this.nombre = nombre;
	}

	public Boolean getTieneGrados() {
		return tieneGrados;
	}

	public void setTieneGrados(Boolean tieneGrados) {
		this.tieneGrados = tieneGrados;
	}

	public Boolean getPermiteCompeticion() {
		return permiteCompeticion;
	}

	public void setPermiteCompeticion(Boolean permiteCompeticion) {
		this.permiteCompeticion = permiteCompeticion;
	}

	public Boolean getRequiereLicencia() {
		return requiereLicencia;
	}

	public void setRequiereLicencia(Boolean requiereLicencia) {
		this.requiereLicencia = requiereLicencia;
	}

	public Integer getEdadAdulto() {
		return edadAdulto;
	}

	public void setEdadAdulto(Integer edadAdulto) {
		this.edadAdulto = edadAdulto;
	}

	public Integer getOrden() {
		return orden;
	}

	public void setOrden(Integer orden) {
		this.orden = orden;
	}

	public Boolean getActivo() {
		return activo;
	}

	public void setActivo(Boolean activo) {
		this.activo = activo;
	}

	public LocalDateTime getActualizadoEn() {
		return actualizadoEn;
	}

	public void setActualizadoEn(LocalDateTime actualizadoEn) {
		this.actualizadoEn = actualizadoEn;
	}
}
