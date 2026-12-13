package com.taemoi.project.exceptions;

import java.util.List;

/**
 * Otra persona cambió un dato entre que la pantalla lo leyó y lo guardó (409, {@value #CODIGO}). {@code campos}: los
 * nombres de esos datos en la petición, nunca sus valores (la pantalla los relee por su ruta, con sus permisos).
 */
public class EdicionSimultaneaException extends RuntimeException {

	private static final long serialVersionUID = 1L;

	public static final String CODIGO = "EDICION_SIMULTANEA";

	private final List<String> campos;

	public EdicionSimultaneaException(String mensaje, List<String> campos) {
		super(mensaje);
		this.campos = List.copyOf(campos);
	}

	public List<String> getCampos() {
		return campos;
	}
}
