package com.taemoi.project.dtos.request;

/**
 * Las observaciones de un alumno. {@code antes} (opcional): el mismo campo con lo que la pantalla leyó. Con él, si otra
 * persona las cambió mientras tanto, 409; sus observaciones nulas o ausentes son «se leyó vacío». Sin él (pantallas
 * viejas), sustituye lo guardado.
 */
public class AlumnoObservacionesDTO {
	private String observaciones;
	private AlumnoObservacionesDTO antes;

	public AlumnoObservacionesDTO() {
	}

	public String getObservaciones() {
		return observaciones;
	}

	public void setObservaciones(String observaciones) {
		this.observaciones = observaciones;
	}

	public AlumnoObservacionesDTO getAntes() {
		return antes;
	}

	public void setAntes(AlumnoObservacionesDTO antes) {
		this.antes = antes;
	}
}
