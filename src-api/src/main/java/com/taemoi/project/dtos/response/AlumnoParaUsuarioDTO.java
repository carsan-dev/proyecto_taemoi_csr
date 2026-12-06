package com.taemoi.project.dtos.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.RelacionUsuarioAlumno;

public class AlumnoParaUsuarioDTO {
	private Long id;
	private String nombre;
	private String apellidos;
	/**
	 * Área de familias (fase 3, H3): {@code "FEMENINO"} o {@code "MASCULINO"} de la ficha, para los textos con género.
	 * Solo lo rellena la lista de la cuenta ({@code GET /api/auth/user/alumnos}); sin dato, no sale.
	 */
	@JsonInclude(JsonInclude.Include.NON_NULL)
	private String genero;
	/**
	 * Área de familias (fase 3, H1): {@code "PROPIO"} o {@code "TUTOR"}, la relación de la cuenta de la sesión con la
	 * ficha ({@code usuario_alumno} en la escuela activa). Solo en la lista de la cuenta; si la cuenta ve la ficha sin
	 * fila (por el email, en la escuela con comportamiento heredado), se deduce por edad (regla D7: 18 años cumplidos →
	 * {@code PROPIO}; si no, {@code TUTOR}).
	 */
	@JsonInclude(JsonInclude.Include.NON_NULL)
	private String relacion;

	public AlumnoParaUsuarioDTO(Long id, String nombre, String apellidos) {
		super();
		this.id = id;
		this.nombre = nombre;
		this.apellidos = apellidos;
	}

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

	public String getApellidos() {
		return apellidos;
	}

	public void setApellidos(String apellidos) {
		this.apellidos = apellidos;
	}

	public String getGenero() {
		return genero;
	}

	public void setGenero(String genero) {
		this.genero = genero;
	}

	public String getRelacion() {
		return relacion;
	}

	public void setRelacion(String relacion) {
		this.relacion = relacion;
	}

	public static AlumnoParaUsuarioDTO deAlumno(Alumno alumno) {
		if (alumno == null) {
			return null;
		}

		return new AlumnoParaUsuarioDTO(alumno.getId(), alumno.getNombre(), alumno.getApellidos());
	}

	/**
	 * Para la lista de la cuenta ({@code GET /api/auth/user/alumnos}): lo de {@link #deAlumno} más el género de la
	 * ficha y la relación de la cuenta con ella (la de la fila o, sin fila, la deducida por edad; {@code null}, no sale).
	 */
	public static AlumnoParaUsuarioDTO paraLaCuenta(Alumno alumno, RelacionUsuarioAlumno relacion) {
		AlumnoParaUsuarioDTO dto = deAlumno(alumno);
		if (dto == null) {
			return null;
		}
		dto.setGenero(alumno.getGenero() == null ? null : alumno.getGenero().name());
		dto.setRelacion(relacion == null ? null : relacion.name());
		return dto;
	}
}
