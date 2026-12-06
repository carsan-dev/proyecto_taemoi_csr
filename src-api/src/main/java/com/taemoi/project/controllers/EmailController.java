package com.taemoi.project.controllers;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.HtmlUtils;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.validation.Valid;
import jakarta.validation.Validator;
import jakarta.validation.constraints.Email;

import com.taemoi.project.config.ValidacionRelojConfig;
import com.taemoi.project.dtos.request.EmailRequest;
import com.taemoi.project.dtos.request.SolicitudClasePruebaRequest;
import com.taemoi.project.dtos.response.AceptacionClasePruebaResponse;
import com.taemoi.project.services.AceptacionClasePruebaService;
import com.taemoi.project.services.AceptacionClasePruebaService.Aceptacion;
import com.taemoi.project.services.AceptacionClasePruebaService.NuevaAceptacion;
import com.taemoi.project.services.EmailService;
import com.taemoi.project.services.InvitacionCorreo;
import com.taemoi.project.services.MarcaEscuela;
import com.taemoi.project.services.MarcaEscuelaService;

@RestController
@RequestMapping("/api/mail")
public class EmailController {

	private static final Logger logger = LoggerFactory.getLogger(EmailController.class);

	private static final Pattern SALTOS_DE_LINEA = Pattern.compile("[\\r\\n]+");
	private static final Pattern SALTO_DE_LINEA = Pattern.compile("\\r\\n|\\r|\\n");

	static final int NOMBRE_MAXIMO = 50;
	static final int CONTACTO_MAXIMO = 160;
	static final int EDAD_MINIMA = 3;
	static final int EDAD_MAXIMA = 17;
	/** Tope del cuerpo de la solicitud de clase de prueba, en caracteres; una solicitud real ocupa unos cientos. */
	static final int CUERPO_MAXIMO = 4096;
	/** Separadores que se toleran al escribir un teléfono: espacios, puntos, guiones y paréntesis. */
	private static final Pattern SEPARADORES_TELEFONO = Pattern.compile("[\\s.()\\-]");
	/** Móvil o fijo español, con o sin prefijo internacional. */
	private static final Pattern TELEFONO_ESPANOL = Pattern.compile("^(?:\\+34|0034)?[6-9]\\d{8}$");

	// Mensajes fijos: nunca llevan el valor recibido (ni en la respuesta ni en un log).
	public static final String SOLICITUD_NO_VALIDA = "La solicitud no es válida.";
	public static final String NOMBRE_OBLIGATORIO = "El nombre es obligatorio.";
	public static final String NOMBRE_LARGO = "El nombre no puede tener más de " + NOMBRE_MAXIMO + " caracteres.";
	public static final String CONTACTO_OBLIGATORIO = "El teléfono o correo es obligatorio.";
	public static final String CONTACTO_LARGO = "El teléfono o correo no puede tener más de " + CONTACTO_MAXIMO
			+ " caracteres.";
	public static final String CORREO_NO_VALIDO = "El correo electrónico debe ser válido.";
	public static final String TELEFONO_NO_VALIDO = "El teléfono debe ser un número español válido.";
	public static final String QUIEN_OBLIGATORIO = "Indica para quién es la clase.";
	public static final String EDAD_SOLO_PEQUE = "La edad solo se indica si la clase es para un hijo o hija.";
	public static final String EDAD_FUERA_DE_RANGO = "La edad debe estar entre " + EDAD_MINIMA + " y " + EDAD_MAXIMA
			+ " años.";
	public static final String CLASE_OBLIGATORIA = "Indica la clase.";
	public static final String PARTICIPANTE_OBLIGATORIO = "El nombre del hijo o hija es obligatorio.";
	public static final String PARTICIPANTE_LARGO = "El nombre del hijo o hija no puede tener más de " + NOMBRE_MAXIMO
			+ " caracteres.";
	public static final String ACEPTACION_OBLIGATORIA = "Hay que aceptar la asunción de responsabilidad.";
	public static final String VERSION_NO_VIGENTE = "La versión del texto de responsabilidad no es la vigente.";

	private static final DateTimeFormatter FECHA_CORREO = DateTimeFormatter.ofPattern("dd/MM/yyyy");
	private static final DateTimeFormatter HORA_CORREO = DateTimeFormatter.ofPattern("HH:mm");

	@Autowired
	private EmailService emailService;

	@Autowired
	private MarcaEscuelaService marcaEscuela;

	@Autowired
	private ObjectMapper objectMapper;

	@Autowired
	private Validator validador;

	@Autowired
	private AceptacionClasePruebaService aceptaciones;

	@PostMapping("/enviar")
	public void sendEmail(@Valid @RequestBody EmailRequest emailRequest) {
		// Decisión 391: al buzón (email_contacto) de la escuela de la petición, la misma que resuelve el alta pública
		// de preinscripción (OrganizacionRequestFilter). Sin buzón no sale nada: 409 (IllegalStateException).
		String buzon = buzonDeLaEscuela();
		// Texto del visitante: los campos de una línea, sin CR/LF (nombre y apellidos van en la cabecera
		// Subject), y todo escapado antes de entrar en el HTML; los saltos del mensaje pasan a <br> tras escapar.
		String nombre = unaLinea(emailRequest.getNombre());
		String apellidos = unaLinea(emailRequest.getApellidos());
		String nombreHtml = html(nombre);
		String apellidosHtml = html(apellidos);
		String emailHtml = html(unaLinea(emailRequest.getEmail()));
		String asuntoHtml = html(unaLinea(emailRequest.getAsunto()));
		String mensajeHtml = conSaltosDeLinea(html(emailRequest.getMensaje()));

		// Pieza 4 (fase 4, dominio): logo y nombre de la escuela de la petición. Moiskimdo (legado), EXACTAMENTE lo de
		// siempre: su imagen externa, su pie y el remitente por defecto.
		MarcaEscuela marca = marcaEscuela.deActiva();

		String htmlMsg = documento(marca,
				"<div class='header'>Nuevo mensaje de " + nombreHtml + " " + apellidosHtml
				+ "</div>" + "<div class='content'><label>Nombre:</label> <div>" + nombreHtml
				+ "</div></div>" + "<div class='content'><label>Apellidos:</label> <div>" + apellidosHtml
				+ "</div></div>" + "<div class='content'><label>Correo electrónico:</label> <div>"
				+ emailHtml + "</div></div>" + "<div class='content'><label>Asunto:</label> <div>"
				+ asuntoHtml + "</div></div>" + "<div class='content'><label>Mensaje:</label> <div>"
				+ mensajeHtml + "</div></div>");

		String asunto = "Nuevo mensaje de " + nombre + " " + apellidos;
		enviarConMarca(buzon, asunto, htmlMsg, marca);
	}

	/**
	 * Solicitud de clase de prueba gratis de la web pública: al mismo buzón que el contacto, con su misma plantilla y
	 * marca. El cuerpo se lee a mano y se valida con mensajes fijos (400 con {@code {"mensaje": …}}): así ningún valor
	 * recibido (nombre, teléfono, correo, edad, participante) acaba en un log, tampoco si el JSON llega mal formado.
	 *
	 * <p>Asunción de responsabilidad (decisión del propietario): la casilla {@code aceptaResponsabilidad} tiene que llegar
	 * a {@code true} con la versión vigente del texto ({@code versionTexto}) y, para un hijo o hija, el nombre del
	 * participante; para quien escribe, {@code participante} se ignora. Orden: validar, buzón (sin él, 409 sin guardar
	 * nada), guardar la aceptación en la escuela de la petición y enviar el correo en la misma transacción (si el envío
	 * falla, no queda guardada y el error es el de siempre). Responde {@code {"numero", "aceptadaEn"}}.
	 *
	 * <p>Con el campo trampa {@code web} lleno responde 200 con el cuerpo vacío, sin validar, guardar ni enviar nada.
	 */
	@PostMapping("/clase-prueba")
	public ResponseEntity<AceptacionClasePruebaResponse> solicitarClasePrueba(
			@RequestBody(required = false) String cuerpo) {
		JsonNode arbol = leerArbol(cuerpo);
		// El campo trampa manda antes que cualquier validación: un bot no aprende nada de un 400.
		JsonNode web = arbol.get("web");
		if (web != null && !web.isNull() && !web.asText("").isBlank()) {
			logger.info("Solicitud de clase de prueba descartada por honeypot");
			return ResponseEntity.ok().build();
		}
		SolicitudClasePruebaRequest solicitud = leerSolicitud(arbol);
		String nombre = nombreValido(solicitud.nombre());
		String contacto = recortado(solicitud.contacto());
		boolean esCorreo = contactoEsCorreo(contacto);
		String para = paraQuien(solicitud.quien(), solicitud.edad());
		String participante = participanteValido(solicitud.quien(), solicitud.participante());
		if (solicitud.clase() == null) {
			throw new IllegalArgumentException(CLASE_OBLIGATORIA);
		}
		if (!Boolean.TRUE.equals(solicitud.aceptaResponsabilidad())) {
			throw new IllegalArgumentException(ACEPTACION_OBLIGATORIA);
		}
		if (solicitud.versionTexto() == null
				|| solicitud.versionTexto() != AceptacionClasePruebaService.VERSION_TEXTO_VIGENTE) {
			throw new IllegalArgumentException(VERSION_NO_VIGENTE);
		}

		String buzon = buzonDeLaEscuela();
		MarcaEscuela marca = marcaEscuela.deActiva();
		String nombreUnaLinea = unaLinea(nombre);
		String cabecera = "<div class='header'>Solicitud de clase de prueba gratis</div>"
				+ "<div class='content'><label>Nombre:</label> <div>" + html(nombreUnaLinea) + "</div></div>"
				+ "<div class='content'><label>Contacto:</label> <div>" + html(unaLinea(contacto))
				+ (esCorreo ? " (correo)" : " (teléfono)") + "</div></div>"
				+ "<div class='content'><label>Para:</label> <div>" + para + "</div></div>"
				+ (participante == null ? ""
						: "<div class='content'><label>Participante:</label> <div>" + html(unaLinea(participante))
								+ "</div></div>")
				+ "<div class='content'><label>Clase:</label> <div>" + solicitud.clase().texto() + "</div></div>";

		NuevaAceptacion datos = new NuevaAceptacion(nombre, contacto, solicitud.quien().valor(), participante,
				solicitud.edad(), solicitud.clase().valor(), AceptacionClasePruebaService.VERSION_TEXTO_VIGENTE);
		// Guardar y enviar van juntos: si el envío lanza, el servicio deshace el guardado.
		Aceptacion aceptacion = aceptaciones.registrarYAvisar(datos,
				guardada -> enviarConMarca(buzon, "Solicitud de clase de prueba: " + nombreUnaLinea,
						documento(marca, cabecera + lineaResponsabilidad(nombreUnaLinea, datos.versionTexto(), guardada)),
						marca));
		logger.info("Solicitud de clase de prueba enviada");
		return ResponseEntity.ok(new AceptacionClasePruebaResponse(aceptacion.numero(),
				DateTimeFormatter.ISO_OFFSET_DATE_TIME.format(aceptacion.aceptadaEn().atZone(ValidacionRelojConfig.ZONA))));
	}

	/** «Responsabilidad aceptada por … el dd/MM/yyyy a las HH:mm (versión N) · N.º 0042», con el nombre escapado. */
	private static String lineaResponsabilidad(String nombreUnaLinea, int versionTexto, Aceptacion aceptacion) {
		LocalDateTime en = aceptacion.aceptadaEn();
		return "<div class='content'>Responsabilidad aceptada por " + html(nombreUnaLinea) + " el "
				+ FECHA_CORREO.format(en) + " a las " + HORA_CORREO.format(en) + " (versión " + versionTexto
				+ ") · N.º " + String.format("%04d", aceptacion.numero()) + "</div>";
	}

	/**
	 * Nombre del hijo o hija, con las mismas reglas que el nombre (recortado, con alguna letra o dígito, hasta 50); para
	 * quien escribe no se pide y se ignora lo que llegue ({@code null}).
	 */
	private static String participanteValido(SolicitudClasePruebaRequest.Quien quien, String valor) {
		if (quien != SolicitudClasePruebaRequest.Quien.PEQUE) {
			return null;
		}
		String participante = recortado(valor);
		if (!tieneLetraODigito(participante)) {
			throw new IllegalArgumentException(PARTICIPANTE_OBLIGATORIO);
		}
		if (participante.length() > NOMBRE_MAXIMO) {
			throw new IllegalArgumentException(PARTICIPANTE_LARGO);
		}
		return participante;
	}

	// En los dos pasos, sin registrar la excepción: su mensaje puede citar lo que escribió el visitante.
	private JsonNode leerArbol(String cuerpo) {
		if (cuerpo == null || cuerpo.isBlank() || cuerpo.length() > CUERPO_MAXIMO) {
			throw new IllegalArgumentException(SOLICITUD_NO_VALIDA);
		}
		JsonNode arbol;
		try {
			arbol = objectMapper.readTree(cuerpo);
		} catch (JsonProcessingException e) {
			throw new IllegalArgumentException(SOLICITUD_NO_VALIDA);
		}
		if (arbol == null || !arbol.isObject()) {
			throw new IllegalArgumentException(SOLICITUD_NO_VALIDA);
		}
		return arbol;
	}

	/**
	 * Lee los campos del árbol sin las conversiones de Jackson: los textos deben llegar como texto JSON, la edad y la
	 * versión del texto como entero JSON que quepa en un int, la casilla como booleano JSON, y {@code quien}/{@code clase}
	 * solo casan con su valor JSON exacto. Un campo ausente o null sigue su propia validación de obligatorio; cualquier
	 * otro tipo o valor, {@link #SOLICITUD_NO_VALIDA}.
	 */
	private static SolicitudClasePruebaRequest leerSolicitud(JsonNode arbol) {
		String quien = texto(arbol, "quien");
		String clase = texto(arbol, "clase");
		return new SolicitudClasePruebaRequest(texto(arbol, "nombre"), texto(arbol, "contacto"),
				quien == null ? null : conocido(SolicitudClasePruebaRequest.Quien.desdeValor(quien)), entero(arbol, "edad"),
				clase == null ? null : conocido(SolicitudClasePruebaRequest.Clase.desdeValor(clase)),
				texto(arbol, "participante"), booleano(arbol, "aceptaResponsabilidad"), entero(arbol, "versionTexto"),
				null);
	}

	private static Boolean booleano(JsonNode arbol, String campo) {
		JsonNode nodo = arbol.get(campo);
		if (nodo == null || nodo.isNull()) {
			return null;
		}
		if (!nodo.isBoolean()) {
			throw new IllegalArgumentException(SOLICITUD_NO_VALIDA);
		}
		return nodo.booleanValue();
	}

	private static String texto(JsonNode arbol, String campo) {
		JsonNode nodo = arbol.get(campo);
		if (nodo == null || nodo.isNull()) {
			return null;
		}
		if (!nodo.isTextual()) {
			throw new IllegalArgumentException(SOLICITUD_NO_VALIDA);
		}
		return nodo.textValue();
	}

	private static Integer entero(JsonNode arbol, String campo) {
		JsonNode nodo = arbol.get(campo);
		if (nodo == null || nodo.isNull()) {
			return null;
		}
		if (!nodo.isIntegralNumber() || !nodo.canConvertToInt()) {
			throw new IllegalArgumentException(SOLICITUD_NO_VALIDA);
		}
		return nodo.intValue();
	}

	private static <T> T conocido(T valor) {
		if (valor == null) {
			throw new IllegalArgumentException(SOLICITUD_NO_VALIDA);
		}
		return valor;
	}

	private static String nombreValido(String valor) {
		String nombre = recortado(valor);
		if (!tieneLetraODigito(nombre)) {
			throw new IllegalArgumentException(NOMBRE_OBLIGATORIO);
		}
		if (nombre.length() > NOMBRE_MAXIMO) {
			throw new IllegalArgumentException(NOMBRE_LARGO);
		}
		return nombre;
	}

	/**
	 * Decide el tipo del contacto (no se fía del cliente): con arroba, un correo válido con punto en el dominio; sin
	 * ella, un teléfono español una vez quitados espacios, puntos, guiones y paréntesis.
	 *
	 * @return {@code true} si es un correo, {@code false} si es un teléfono
	 */
	private boolean contactoEsCorreo(String contacto) {
		if (contacto.isEmpty()) {
			throw new IllegalArgumentException(CONTACTO_OBLIGATORIO);
		}
		if (contacto.length() > CONTACTO_MAXIMO) {
			throw new IllegalArgumentException(CONTACTO_LARGO);
		}
		if (contacto.indexOf('@') >= 0) {
			String dominio = contacto.substring(contacto.lastIndexOf('@') + 1);
			if (!dominio.contains(".") || !validador.validate(new Correo(contacto)).isEmpty()) {
				throw new IllegalArgumentException(CORREO_NO_VALIDO);
			}
			return true;
		}
		if (!TELEFONO_ESPANOL.matcher(SEPARADORES_TELEFONO.matcher(contacto).replaceAll("")).matches()) {
			throw new IllegalArgumentException(TELEFONO_NO_VALIDO);
		}
		return false;
	}

	private static String paraQuien(SolicitudClasePruebaRequest.Quien quien, Integer edad) {
		if (quien == null) {
			throw new IllegalArgumentException(QUIEN_OBLIGATORIO);
		}
		if (quien == SolicitudClasePruebaRequest.Quien.YO) {
			if (edad != null) {
				throw new IllegalArgumentException(EDAD_SOLO_PEQUE);
			}
			return "quien escribe";
		}
		if (edad == null) {
			return "su hijo o hija (edad sin indicar)";
		}
		if (edad < EDAD_MINIMA || edad > EDAD_MAXIMA) {
			throw new IllegalArgumentException(EDAD_FUERA_DE_RANGO);
		}
		return "su hijo o hija (" + edad + " años)";
	}

	/** Mismo criterio de correo que el formulario de contacto ({@code @Email}). */
	private record Correo(@Email String valor) {
	}

	/** Buzón de la escuela de la petición (decisión 391); sin buzón, 409 y no sale nada. */
	private String buzonDeLaEscuela() {
		String buzon = marcaEscuela.buzonDeActiva();
		if (buzon == null) {
			throw new IllegalStateException("La escuela no tiene un correo de contacto configurado.");
		}
		return buzon;
	}

	private static boolean conLogoEnLinea(MarcaEscuela marca) {
		return !marca.legado() && marca.logoCertificado() != null && marca.logoCertificado().length > 0;
	}

	/** Plantilla común del correo: estilos, logo de la marca, el contenido dado y el pie con el nombre de la escuela. */
	private static String documento(MarcaEscuela marca, String contenido) {
		String logoHtml = marca.legado()
				? "<div class='logo'><img src='https://promociones.globalum.es/wp-content/uploads/2020/06/Mois-Kim-Do-Escuela-de-Taekwondo-Umbrete.jpg' alt='Logo'></div>"
				: conLogoEnLinea(marca) ? "<div class='logo'><img src='cid:" + InvitacionCorreo.CID_LOGO + "' alt='Logo'></div>"
						: "";

		return "<!DOCTYPE html>" + "<html>" + "<head>" + "<style>"
				+ "body {font-family: Arial, sans-serif; background-color: #f9f9f9; margin: 0; padding: 20px;}"
				+ ".container {max-width: 600px; margin: auto; background-color: #ffffff; border-radius: 10px; box-shadow: 0 0 10px rgba(0,0,0,0.1); padding: 20px;}"
				+ ".header {font-size: 24px; font-weight: bold; color: #333; margin-bottom: 20px; text-align: center;}"
				+ ".content {margin-bottom: 15px;}"
				+ ".content label {font-weight: bold; color: #555; display: block; margin-bottom: 5px;}"
				+ ".footer {margin-top: 30px; font-size: 14px; color: #777; text-align: center;}"
				+ ".logo {text-align: center; margin-bottom: 20px;}" + ".logo img {max-width: 150px;}" + "</style>"
				+ "</head>" + "<body>" + "<div class='container'>"
				+ logoHtml
				+ contenido
				+ "<div class='footer'>Atentamente,<br>La aplicación de mensajería del " + marca.clubCorreoCuentaHtml() + "</div>"
				+ "</div>" + "</body>" + "</html>";
	}

	/** Con logo propio, en línea; si no, el envío de siempre. El remitente es el de la marca (null en Moiskimdo). */
	private void enviarConMarca(String buzon, String asunto, String htmlMsg, MarcaEscuela marca) {
		if (conLogoEnLinea(marca)) {
			emailService.sendEmailConImagen(buzon, asunto, htmlMsg, InvitacionCorreo.CID_LOGO, marca.logoCertificado(),
					"image/png", marca.remitente());
		} else {
			EmailService.enviar(emailService, buzon, asunto, htmlMsg, marca.remitente());
		}
	}

	/**
	 * Quita de los extremos los espacios (también los que {@link String#strip()} no ve, como U+00A0 o U+3000) y los
	 * caracteres de formato invisibles (U+200B, U+FEFF, marcas de dirección…).
	 */
	private static String recortado(String valor) {
		if (valor == null) {
			return "";
		}
		int inicio = 0;
		int fin = valor.length();
		while (inicio < fin && invisible(valor.codePointAt(inicio))) {
			inicio += Character.charCount(valor.codePointAt(inicio));
		}
		while (fin > inicio && invisible(valor.codePointBefore(fin))) {
			fin -= Character.charCount(valor.codePointBefore(fin));
		}
		return valor.substring(inicio, fin);
	}

	private static boolean invisible(int puntoDeCodigo) {
		return Character.isWhitespace(puntoDeCodigo) || Character.isSpaceChar(puntoDeCodigo)
				|| Character.getType(puntoDeCodigo) == Character.FORMAT;
	}

	private static boolean tieneLetraODigito(String texto) {
		return texto.codePoints().anyMatch(Character::isLetterOrDigit);
	}

	/** Sustituye cada secuencia de CR/LF por un espacio: impide inyectar cabeceras de correo. */
	private static String unaLinea(String texto) {
		return texto == null ? "" : SALTOS_DE_LINEA.matcher(texto).replaceAll(" ");
	}

	/** Escapa {@code & < > " '}; el resto de caracteres (acentos, eñes) se mantiene tal cual. */
	private static String html(String texto) {
		return texto == null ? "" : HtmlUtils.htmlEscape(texto, StandardCharsets.UTF_8.name());
	}

	/** Convierte los saltos de línea de un texto YA escapado en {@code <br>}. */
	private static String conSaltosDeLinea(String textoEscapado) {
		return SALTO_DE_LINEA.matcher(textoEscapado).replaceAll("<br>");
	}
}
