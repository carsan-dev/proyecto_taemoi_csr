package com.taemoi.project.dtos.request;

import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Solicitud pública de clase de prueba gratis ({@code POST /api/mail/clase-prueba}). Se valida a mano en el
 * controlador, con mensajes fijos, para que ningún valor recibido acabe en un log ni en la respuesta.
 *
 * @param nombre   quien la pide (obligatorio, hasta 50 caracteres)
 * @param contacto teléfono español o correo (obligatorio, hasta 160); el servidor decide cuál es
 * @param quien    para quién es la clase
 * @param edad     edad del hijo o hija (3-17), solo con {@link Quien#PEQUE}; opcional
 * @param clase    clase que interesa
 * @param web      campo trampa: lo rellenan los bots, nunca una persona
 */
public record SolicitudClasePruebaRequest(String nombre, String contacto, Quien quien, Integer edad, Clase clase,
		String web) {

	public enum Quien {
		@JsonProperty("yo")
		YO,
		@JsonProperty("peque")
		PEQUE
	}

	public enum Clase {
		@JsonProperty("nose")
		NO_SABE("Aún no lo sabe"),
		@JsonProperty("tkd-inf")
		TAEKWONDO_INFANTIL("Taekwondo infantil"),
		@JsonProperty("tkd")
		TAEKWONDO("Taekwondo"),
		@JsonProperty("kick")
		KICKBOXING("Kickboxing Light"),
		@JsonProperty("pilates")
		PILATES("Pilates Balance"),
		@JsonProperty("dpf")
		DEFENSA_PERSONAL_FEMENINA("Defensa personal femenina");

		private final String texto;

		Clase(String texto) {
			this.texto = texto;
		}

		/** Nombre de la clase en el correo. */
		public String texto() {
			return texto;
		}
	}
}
