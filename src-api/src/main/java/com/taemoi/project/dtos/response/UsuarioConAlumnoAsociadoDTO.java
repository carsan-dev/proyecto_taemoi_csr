package com.taemoi.project.dtos.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.taemoi.project.entities.Usuario;

public class UsuarioConAlumnoAsociadoDTO {
	private Long id;
	private String email;
	private AlumnoParaUsuarioDTO alumnoDTO;
	/**
	 * Área de familias (fase 3, H2): nombre corto de la cuenta de la sesión, para el menú «Cuenta»: el preferido
	 * ({@code nombre_preferido}) y, si no tiene, su nombre; sin espacios alrededor. Si los dos están vacíos, no sale.
	 */
	@JsonInclude(JsonInclude.Include.NON_NULL)
	private String nombreCorto;

	public Long getId() {
		return id;
	}

	public void setId(Long id) {
		this.id = id;
	}

	public String getEmail() {
		return email;
	}

	public void setEmail(String email) {
		this.email = email;
	}

	public AlumnoParaUsuarioDTO getAlumnoDTO() {
		return alumnoDTO;
	}

	public void setAlumnoDTO(AlumnoParaUsuarioDTO alumnoDTO) {
		this.alumnoDTO = alumnoDTO;
	}

	public String getNombreCorto() {
		return nombreCorto;
	}

	public void setNombreCorto(String nombreCorto) {
		this.nombreCorto = nombreCorto;
	}

	/** {@link #nombreCorto} de la cuenta: el preferido y, si no, el nombre; {@code null} si los dos están vacíos. */
	public static String nombreCortoDe(Usuario usuario) {
		if (usuario == null) {
			return null;
		}
		String preferido = usuario.getNombrePreferido();
		if (preferido != null && !preferido.isBlank()) {
			return preferido.strip();
		}
		String nombre = usuario.getNombre();
		return nombre == null || nombre.isBlank() ? null : nombre.strip();
	}
}
