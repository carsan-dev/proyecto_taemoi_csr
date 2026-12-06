package com.taemoi.project.dtos.response;

import java.util.List;

public class GrupoConAlumnosDTO {
	private Long id;
	private String nombre;
	private String deporte; // Deporte del grupo (TAEKWONDO, KICKBOXING, PILATES, etc.)
	private Integer rangoEdadMin;
	private Integer rangoEdadMax;
	/** Sede del grupo (entrega 6-1b, D6-5; aditivo). NULL: grupo sin sede (escuela con varias sedes). */
	private Long sedeId;
	/**
	 * V32_14, «Mostrar plazas en la web». En la respuesta, siempre el valor del grupo. En la petición es opcional:
	 * {@code null} (sin el campo) conserva el valor en el PUT y lo deja encendido en el alta.
	 */
	private Boolean mostrarPlazasWeb;
	private List<AlumnoCortoDTO> alumnos;

	public Long getId() {
		return id;
	}

	public void setId(Long id) {
		this.id = id;
	}

	public String getNombre() {
		return nombre;
	}

	public void setNombre(String nombre) {
		this.nombre = nombre;
	}

	public String getDeporte() {
		return deporte;
	}

	public void setDeporte(String deporte) {
		this.deporte = deporte;
	}

	public Integer getRangoEdadMin() {
		return rangoEdadMin;
	}

	public void setRangoEdadMin(Integer rangoEdadMin) {
		this.rangoEdadMin = rangoEdadMin;
	}

	public Integer getRangoEdadMax() {
		return rangoEdadMax;
	}

	public void setRangoEdadMax(Integer rangoEdadMax) {
		this.rangoEdadMax = rangoEdadMax;
	}

	public List<AlumnoCortoDTO> getAlumnos() {
		return alumnos;
	}

	public void setAlumnos(List<AlumnoCortoDTO> alumnos) {
		this.alumnos = alumnos;
	}

	public Long getSedeId() {
		return sedeId;
	}

	public void setSedeId(Long sedeId) {
		this.sedeId = sedeId;
	}

	public Boolean getMostrarPlazasWeb() {
		return mostrarPlazasWeb;
	}

	public void setMostrarPlazasWeb(Boolean mostrarPlazasWeb) {
		this.mostrarPlazasWeb = mostrarPlazasWeb;
	}

}
