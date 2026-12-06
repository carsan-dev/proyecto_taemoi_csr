package com.taemoi.project.services;

public interface RecordatorioRachaService {

	/** Mensaje del 409 al activar el recordatorio en una escuela donde no se ofrece. */
	String NO_DISPONIBLE_EN_ESTA_ESCUELA = "El recordatorio del reto por correo no está disponible en esta escuela.";

	void enviarRecordatoriosSiCorresponde();

	/**
	 * Si la escuela activa ofrece el recordatorio del reto por correo. La escuela con comportamiento heredado
	 * (Moiskimdo, organización 1) no lo ofrece desde su área de familias nueva (fase 3, 05/12/2026): ni se envía ni se
	 * puede activar allí. Las demás, sí.
	 *
	 * @throws IllegalStateException si no hay organización activa en el hilo.
	 */
	boolean disponibleEnLaEscuelaActiva();
}
