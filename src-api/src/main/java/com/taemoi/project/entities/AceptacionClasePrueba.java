package com.taemoi.project.entities;

import java.time.LocalDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Asunción de responsabilidad aceptada al pedir una clase de prueba gratis desde la web pública (tabla
 * {@code aceptacion_clase_prueba} de V32_15). Su id es el «N.º» de la aceptación. Pertenece a la escuela de la petición
 * (Hibernate pone {@code organizacion_id} con la activa al insertar). Solo la crea y la borra
 * {@code AceptacionClasePruebaService}: se guarda al aceptar y se borra a los cinco años; nunca se modifica.
 *
 * <p>{@code aceptadaEn} es la hora del servidor al aceptarla, local de la escuela (Europe/Madrid), sin fracciones.
 */
@Entity
@Table(name = "aceptacion_clase_prueba")
public class AceptacionClasePrueba extends EntidadOrganizacion {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(nullable = false, length = 50, updatable = false)
	private String nombre;

	@Column(nullable = false, length = 160, updatable = false)
	private String contacto;

	/** {@code yo} o {@code peque}. */
	@Column(nullable = false, length = 5, updatable = false)
	private String quien;

	/** Nombre del hijo o hija; null si la clase es para quien escribe. */
	@Column(length = 50, updatable = false)
	private String participante;

	@Column(updatable = false)
	private Integer edad;

	/** Valor JSON de la clase ({@code tkd}, {@code pilates}…). */
	@Column(length = 20, updatable = false)
	private String clase;

	@Column(name = "version_texto", nullable = false, updatable = false)
	private Integer versionTexto;

	@Column(name = "aceptada_en", nullable = false, updatable = false)
	private LocalDateTime aceptadaEn;

	protected AceptacionClasePrueba() {
	}

	public AceptacionClasePrueba(String nombre, String contacto, String quien, String participante, Integer edad,
			String clase, Integer versionTexto, LocalDateTime aceptadaEn) {
		this.nombre = nombre;
		this.contacto = contacto;
		this.quien = quien;
		this.participante = participante;
		this.edad = edad;
		this.clase = clase;
		this.versionTexto = versionTexto;
		this.aceptadaEn = aceptadaEn;
	}

	public Long getId() {
		return id;
	}

	public String getNombre() {
		return nombre;
	}

	public String getContacto() {
		return contacto;
	}

	public String getQuien() {
		return quien;
	}

	public String getParticipante() {
		return participante;
	}

	public Integer getEdad() {
		return edad;
	}

	public String getClase() {
		return clase;
	}

	public Integer getVersionTexto() {
		return versionTexto;
	}

	public LocalDateTime getAceptadaEn() {
		return aceptadaEn;
	}
}
