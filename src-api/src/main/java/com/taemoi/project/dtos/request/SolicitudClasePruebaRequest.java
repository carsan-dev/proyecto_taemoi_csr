package com.taemoi.project.dtos.request;

import com.fasterxml.jackson.annotation.JsonValue;

/**
 * Solicitud pública de clase de prueba gratis ({@code POST /api/mail/clase-prueba}). Se lee y se valida a mano en el
 * controlador, con mensajes fijos, para que ningún valor recibido acabe en un log ni en la respuesta, y sin las
 * conversiones de Jackson (números a texto, índices a enum, decimales a entero).
 *
 * @param nombre   quien la pide (obligatorio, hasta 50 caracteres)
 * @param contacto teléfono español o correo (obligatorio, hasta 160); el servidor decide cuál es
 * @param quien    para quién es la clase
 * @param edad     edad del hijo o hija (3-17), solo con {@link Quien#PEQUE}; opcional
 * @param clase    clase que interesa
 * @param participante          nombre del hijo o hija (obligatorio con {@link Quien#PEQUE}, hasta 50); con
 *                              {@link Quien#YO} se ignora
 * @param aceptaResponsabilidad casilla de asunción de responsabilidad: tiene que llegar a {@code true}
 * @param versionTexto          versión del texto de responsabilidad aceptado: tiene que ser la vigente
 * @param web      campo trampa: lo rellenan los bots, nunca una persona
 */
public record SolicitudClasePruebaRequest(String nombre, String contacto, Quien quien, Integer edad, Clase clase,
		String participante, Boolean aceptaResponsabilidad, Integer versionTexto, String web) {

	public enum Quien {
		YO("yo"),
		PEQUE("peque");

		private final String valor;

		Quien(String valor) {
			this.valor = valor;
		}

		/** Valor en el JSON. */
		@JsonValue
		public String valor() {
			return valor;
		}

		/** El que tiene exactamente ese valor JSON (sin índices, nombres de constante ni mayúsculas); si no, null. */
		public static Quien desdeValor(String valor) {
			for (Quien quien : values()) {
				if (quien.valor.equals(valor)) {
					return quien;
				}
			}
			return null;
		}
	}

	public enum Clase {
		NO_SABE("nose", "Aún no lo sabe"),
		TAEKWONDO_INFANTIL("tkd-inf", "Taekwondo infantil"),
		TAEKWONDO("tkd", "Taekwondo"),
		KICKBOXING("kick", "Kickboxing Light"),
		PILATES("pilates", "Pilates Balance"),
		ACONDICIONAMIENTO("acondicionamiento", "Acondicionamiento físico"),
		DEFENSA_PERSONAL_FEMENINA("dpf", "Defensa personal femenina");

		private final String valor;
		private final String texto;

		Clase(String valor, String texto) {
			this.valor = valor;
			this.texto = texto;
		}

		/** Valor en el JSON. */
		@JsonValue
		public String valor() {
			return valor;
		}

		/** Nombre de la clase en el correo. */
		public String texto() {
			return texto;
		}

		/** La que tiene exactamente ese valor JSON (sin índices, nombres de constante ni mayúsculas); si no, null. */
		public static Clase desdeValor(String valor) {
			for (Clase clase : values()) {
				if (clase.valor.equals(valor)) {
					return clase;
				}
			}
			return null;
		}
	}
}
