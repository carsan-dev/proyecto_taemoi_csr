package com.taemoi.project.controladores;

import static com.taemoi.project.controllers.EmailController.ACEPTACION_OBLIGATORIA;
import static com.taemoi.project.controllers.EmailController.CLASE_OBLIGATORIA;
import static com.taemoi.project.controllers.EmailController.CONTACTO_LARGO;
import static com.taemoi.project.controllers.EmailController.CONTACTO_OBLIGATORIO;
import static com.taemoi.project.controllers.EmailController.CORREO_NO_VALIDO;
import static com.taemoi.project.controllers.EmailController.EDAD_FUERA_DE_RANGO;
import static com.taemoi.project.controllers.EmailController.EDAD_SOLO_PEQUE;
import static com.taemoi.project.controllers.EmailController.NOMBRE_LARGO;
import static com.taemoi.project.controllers.EmailController.NOMBRE_OBLIGATORIO;
import static com.taemoi.project.controllers.EmailController.PARTICIPANTE_LARGO;
import static com.taemoi.project.controllers.EmailController.PARTICIPANTE_OBLIGATORIO;
import static com.taemoi.project.controllers.EmailController.QUIEN_OBLIGATORIO;
import static com.taemoi.project.controllers.EmailController.SOLICITUD_NO_VALIDA;
import static com.taemoi.project.controllers.EmailController.TELEFONO_NO_VALIDO;
import static com.taemoi.project.controllers.EmailController.VERSION_NO_VIGENTE;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Consumer;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.config.AuditoriaRequestFilter;
import com.taemoi.project.config.JwtAuthenticationFilter;
import com.taemoi.project.config.MethodSecurityCompatibilityConfig;
import com.taemoi.project.config.OAuth2AuthenticationSuccessHandler;
import com.taemoi.project.config.SecurityConfiguration;
import com.taemoi.project.controllers.EmailController;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.AceptacionClasePruebaService;
import com.taemoi.project.services.AceptacionClasePruebaService.Aceptacion;
import com.taemoi.project.services.AceptacionClasePruebaService.NuevaAceptacion;
import com.taemoi.project.services.AuditoriaPayloadSanitizer;
import com.taemoi.project.services.AuditoriaService;
import com.taemoi.project.services.EmailService;
import com.taemoi.project.services.JwtService;
import com.taemoi.project.services.MarcaEscuela;
import com.taemoi.project.services.MarcaEscuelaPruebas;
import com.taemoi.project.services.MarcaEscuelaService;
import com.taemoi.project.services.MembresiaService;
import com.taemoi.project.services.UsuarioService;

/**
 * Solicitud pública de clase de prueba ({@code POST /api/mail/clase-prueba}): va al mismo buzón que el contacto
 * (decisión 391; sin buzón, 409), con la misma plantilla y marca. El servidor decide si el contacto es un teléfono
 * español o un correo; el campo trampa {@code web} lleno responde 200 sin enviar nada. Ningún dato personal en los logs.
 *
 * <p>Asunción de responsabilidad (versión 1): casilla obligatoria, versión vigente y, para un hijo o hija, el nombre del
 * participante. Orden: validar, buzón (409), guardar ({@link AceptacionClasePruebaService}, aquí simulado: ejecuta el
 * aviso como el real tras el commit) y responder el número y la hora con su desfase. Que el correo salga solo tras el
 * commit y que un fallo del envío no quite la aceptación ni cambie la respuesta lo prueban
 * {@code AceptacionClasePruebaServiceTest} y {@code ClasePruebaAceptacionIntegrationTest} (contra MySQL).
 */
@WebMvcTest(controllers = EmailController.class)
@Import({ SecurityConfiguration.class, MethodSecurityCompatibilityConfig.class,
		ClasePruebaWebMvcTest.FilterTestConfig.class })
@TestPropertySource(properties = {
		"app.base.url=http://localhost:8080",
		"cors.allowed.origin=http://localhost:4200"
})
@ExtendWith(OutputCaptureExtension.class)
class ClasePruebaWebMvcTest {

	private static final String DESTINO = "buzon@escuela-contacto.example";
	private static final String RUTA = "/api/mail/clase-prueba";
	private static final long NUMERO = 42L;
	/** 14/03/2026 18:05:09 en Madrid (CET, +01:00). */
	private static final OffsetDateTime ACEPTADA_EN = OffsetDateTime.parse("2026-03-14T18:05:09+01:00");
	private static final String LINEA_RESPONSABILIDAD = "Responsabilidad aceptada por %s el 14/03/2026 a las 18:05 "
			+ "(versión 1) · N.º %s";

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private ObjectMapper objectMapper;

	@MockitoBean
	private EmailService emailService;

	@MockitoBean
	private UsuarioService usuarioService;

	@MockitoBean
	private UsuarioRepository usuarioRepository;

	@MockitoBean
	private AlumnoRepository alumnoRepository;

	@MockitoBean
	private JwtService jwtService;

	@MockitoBean
	private AuditoriaService auditoriaService;

	@MockitoBean
	private AuditoriaPayloadSanitizer auditoriaPayloadSanitizer;

	@MockitoBean
	private PasswordEncoder passwordEncoder;

	@MockitoBean
	private OAuth2AuthenticationSuccessHandler oauth2SuccessHandler;

	@MockitoBean
	private MembresiaService membresiaService;

	@MockitoBean
	private MarcaEscuelaService marcaEscuela;

	@MockitoBean
	private AceptacionClasePruebaService aceptaciones;

	@BeforeEach
	void buzonDeLaEscuela() {
		when(marcaEscuela.buzonDeActiva()).thenReturn(DESTINO);
		when(marcaEscuela.deActiva()).thenReturn(MarcaEscuelaPruebas.moiskimdoSinLogos());
		registraConNumero(NUMERO);
	}

	/** Como el servicio real tras el commit: «guarda» con ese número y ejecuta el aviso. */
	@SuppressWarnings("unchecked")
	private void registraConNumero(long numero) {
		doAnswer(invocacion -> {
			Aceptacion aceptacion = new Aceptacion(numero, ACEPTADA_EN);
			((Consumer<Aceptacion>) invocacion.getArgument(1)).accept(aceptacion);
			return aceptacion;
		}).when(aceptaciones).registrarYAvisar(any(), any());
	}

	/**
	 * La plantilla del correo de contacto de Moiskimdo (logo externo y pie de siempre) con el cuerpo de la solicitud; sin
	 * participante (clase para quien escribe) y con el número {@link #NUMERO}.
	 */
	private static String htmlMoiskimdo(String nombre, String contacto, String para, String clase) {
		return "<!DOCTYPE html>" + "<html>" + "<head>" + "<style>"
				+ "body {font-family: Arial, sans-serif; background-color: #f9f9f9; margin: 0; padding: 20px;}"
				+ ".container {max-width: 600px; margin: auto; background-color: #ffffff; border-radius: 10px; box-shadow: 0 0 10px rgba(0,0,0,0.1); padding: 20px;}"
				+ ".header {font-size: 24px; font-weight: bold; color: #333; margin-bottom: 20px; text-align: center;}"
				+ ".content {margin-bottom: 15px;}"
				+ ".content label {font-weight: bold; color: #555; display: block; margin-bottom: 5px;}"
				+ ".footer {margin-top: 30px; font-size: 14px; color: #777; text-align: center;}"
				+ ".logo {text-align: center; margin-bottom: 20px;}" + ".logo img {max-width: 150px;}" + "</style>"
				+ "</head>" + "<body>" + "<div class='container'>"
				+ "<div class='logo'><img src='https://promociones.globalum.es/wp-content/uploads/2020/06/Mois-Kim-Do-Escuela-de-Taekwondo-Umbrete.jpg' alt='Logo'></div>"
				+ "<div class='header'>Solicitud de clase de prueba gratis</div>"
				+ "<div class='content'><label>Nombre:</label> <div>" + nombre + "</div></div>"
				+ "<div class='content'><label>Contacto:</label> <div>" + contacto + "</div></div>"
				+ "<div class='content'><label>Para:</label> <div>" + para + "</div></div>"
				+ "<div class='content'><label>Clase:</label> <div>" + clase + "</div></div>"
				+ "<div class='content'>" + String.format(LINEA_RESPONSABILIDAD, nombre, "0042") + "</div>"
				+ "<div class='footer'>Atentamente,<br>La aplicación de mensajería del Club Moiskimdo Taekwondo</div>"
				+ "</div>" + "</body>" + "</html>";
	}

	// --- Envío correcto ---

	@Test
	void moiskimdo_conTelefono_plantillaDeSiempreYSinRemitentePropio() throws Exception {
		enviar(solicitud("Lucía", "612 345 678", "yo", null, "tkd")).andExpect(status().isOk())
				.andExpect(jsonPath("$.numero").value(NUMERO))
				.andExpect(jsonPath("$.aceptadaEn").value("2026-03-14T18:05:09+01:00"));

		ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
		verify(emailService).sendEmail(eq(DESTINO), eq("Solicitud de clase de prueba: Lucía"), html.capture());
		assertThat(html.getValue()).isEqualTo(
				htmlMoiskimdo("Lucía", "612 345 678 (teléfono)", "quien escribe", "Taekwondo"));
		verify(emailService, never()).sendEmail(anyString(), anyString(), anyString(), anyString());
		verify(emailService, never()).sendEmailConImagen(anyString(), anyString(), anyString(), anyString(), any(),
				anyString(), any());
	}

	@ParameterizedTest
	@ValueSource(strings = { "612345678", "+34612345678", "+34 612 34 56 78", "0034 712-345-678", "(+34) 912.345.678",
			" 812 345 678 " })
	void telefonosEspanoles_seEnvian(String telefono) throws Exception {
		enviar(solicitud("Ana", telefono, "yo", null, "kick")).andExpect(status().isOk());

		ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
		verify(emailService).sendEmail(eq(DESTINO), eq("Solicitud de clase de prueba: Ana"), html.capture());
		assertThat(html.getValue()).contains("<label>Contacto:</label> <div>" + telefono.strip() + " (teléfono)</div>");
	}

	@Test
	void conCorreo_seEnviaYLoMarcaComoCorreo() throws Exception {
		enviar(solicitud("Ana", "ana.ruiz@example.com", "yo", null, "pilates")).andExpect(status().isOk());

		ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
		verify(emailService).sendEmail(eq(DESTINO), eq("Solicitud de clase de prueba: Ana"), html.capture());
		assertThat(html.getValue()).contains("<label>Contacto:</label> <div>ana.ruiz@example.com (correo)</div>");
	}

	@Test
	void paraQuienEscribe() throws Exception {
		enviar(solicitud("Ana", "612345678", "yo", null, "tkd")).andExpect(status().isOk());
		assertThat(htmlEnviado()).contains("<label>Para:</label> <div>quien escribe</div>");
	}

	@Test
	void paraSuHijoConEdad() throws Exception {
		enviar(solicitud("Ana", "612345678", "peque", 7, "tkd-inf")).andExpect(status().isOk());
		assertThat(htmlEnviado()).contains("<label>Para:</label> <div>su hijo o hija (7 años)</div>");
	}

	@Test
	void paraSuHijoSinEdad() throws Exception {
		enviar(solicitud("Ana", "612345678", "peque", null, "tkd-inf")).andExpect(status().isOk());
		assertThat(htmlEnviado()).contains("<label>Para:</label> <div>su hijo o hija (edad sin indicar)</div>");
	}

	@ParameterizedTest
	@ValueSource(ints = { 3, 17 })
	void edadEnLosLimites_seEnvia(int edad) throws Exception {
		enviar(solicitud("Ana", "612345678", "peque", edad, "tkd-inf")).andExpect(status().isOk());
		assertThat(htmlEnviado()).contains("su hijo o hija (" + edad + " años)");
	}

	@ParameterizedTest
	@CsvSource({ "nose,Aún no lo sabe", "tkd-inf,Taekwondo infantil", "tkd,Taekwondo", "kick,Kickboxing Light",
			"pilates,Pilates Balance", "acondicionamiento,Acondicionamiento físico",
			"dpf,Defensa personal femenina" })
	void cadaClaseConSuNombre(String clase, String texto) throws Exception {
		enviar(solicitud("Ana", "612345678", "yo", null, clase)).andExpect(status().isOk());
		assertThat(htmlEnviado()).contains("<label>Clase:</label> <div>" + texto + "</div>");
	}

	@Test
	void otraEscuela_conSuLogoEnLineaSuNombreYSuRemitente() throws Exception {
		byte[] logo = { (byte) 0x89, 'P', 'N', 'G' };
		when(marcaEscuela.deActiva()).thenReturn(new MarcaEscuela(7L, false, "Club Sierra <Sur>", "", "", logo, null,
				"Sierra Sur Taekwondo"));

		enviar(solicitud("Ana", "612345678", "yo", null, "tkd")).andExpect(status().isOk());

		ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
		verify(emailService).sendEmailConImagen(eq(DESTINO), eq("Solicitud de clase de prueba: Ana"), html.capture(),
				eq("logo-escuela"), eq(logo), eq("image/png"), eq("Sierra Sur Taekwondo"));
		assertThat(html.getValue())
				.contains("<img src='cid:logo-escuela' alt='Logo'>")
				.contains("La aplicación de mensajería del Club Sierra &lt;Sur&gt;</div>")
				.doesNotContain("Moiskimdo").doesNotContain("globalum");
	}

	// --- Saneado ---

	@Test
	void asuntoSinSaltosDeLineaAunqueElNombreLosTraiga() throws Exception {
		enviar(solicitud("Ana\r\nBcc: x", "612345678", "yo", null, "tkd")).andExpect(status().isOk());

		ArgumentCaptor<String> asunto = ArgumentCaptor.forClass(String.class);
		verify(emailService).sendEmail(eq(DESTINO), asunto.capture(), anyString());
		assertThat(asunto.getValue()).doesNotContain("\r").doesNotContain("\n")
				.isEqualTo("Solicitud de clase de prueba: Ana Bcc: x");
	}

	@Test
	void htmlDelVisitanteLlegaEscapado_enElNombreYEnElContacto() throws Exception {
		enviar(solicitud("<script>alert(1)</script>", "\"<script>x</script>\"@example.com", "yo", null, "tkd"))
				.andExpect(status().isOk());

		ArgumentCaptor<String> asunto = ArgumentCaptor.forClass(String.class);
		ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
		verify(emailService).sendEmail(eq(DESTINO), asunto.capture(), html.capture());
		assertThat(html.getValue())
				.doesNotContain("<script>")
				.contains("<label>Nombre:</label> <div>&lt;script&gt;alert(1)&lt;/script&gt;</div>")
				.contains("<div>&quot;&lt;script&gt;x&lt;/script&gt;&quot;@example.com (correo)</div>");
		// El asunto es texto plano (cabecera): sin escapar, como en el contacto.
		assertThat(asunto.getValue()).isEqualTo("Solicitud de clase de prueba: <script>alert(1)</script>");
	}

	@Test
	void comillasYAmpersandDelCorreoSeEscapan() throws Exception {
		enviar(solicitud("Ana", "o'brien&co@example.com", "yo", null, "tkd")).andExpect(status().isOk());
		assertThat(htmlEnviado()).contains("<div>o&#39;brien&amp;co@example.com (correo)</div>");
	}

	// --- 400 ---

	@Test
	void nombreVacioOLargo_400() throws Exception {
		rechazada(solicitud(null, "612345678", "yo", null, "tkd"), NOMBRE_OBLIGATORIO);
		rechazada(solicitud("", "612345678", "yo", null, "tkd"), NOMBRE_OBLIGATORIO);
		rechazada(solicitud("   ", "612345678", "yo", null, "tkd"), NOMBRE_OBLIGATORIO);
		rechazada(solicitud("A".repeat(51), "612345678", "yo", null, "tkd"), NOMBRE_LARGO);
	}

	@Test
	void nombreDe50_seEnvia() throws Exception {
		enviar(solicitud("A".repeat(50), "612345678", "yo", null, "tkd")).andExpect(status().isOk());
		verify(emailService).sendEmail(eq(DESTINO), anyString(), anyString());
	}

	/** Un nombre hecho solo de espacios raros, caracteres de formato o signos no dice quién escribe. */
	@ParameterizedTest
	@ValueSource(strings = { " ", "   ", "​", "﻿", "  ", "‎‏",
			"　", " ​﻿ \t", "...", "​- " })
	void nombreSinLetrasNiDigitos_400(String nombre) throws Exception {
		rechazada(solicitud(nombre, "612345678", "yo", null, "tkd"), NOMBRE_OBLIGATORIO);
	}

	@Test
	void caracteresInvisiblesEnLosExtremos_seRecortanDelNombreYDelContacto() throws Exception {
		enviar(solicitud("​ Ana﻿", "﻿ 612 345 678​", "yo", null, "tkd"))
				.andExpect(status().isOk());

		ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
		verify(emailService).sendEmail(eq(DESTINO), eq("Solicitud de clase de prueba: Ana"), html.capture());
		assertThat(html.getValue()).contains("<label>Nombre:</label> <div>Ana</div>")
				.contains("<label>Contacto:</label> <div>612 345 678 (teléfono)</div>");
	}

	@ParameterizedTest
	@ValueSource(strings = { "512345678", "61234567", "6123456789", "+44 7911 123456", "0044612345678",
			"+346123456789", "612345678a", "llámame", "34612345678" })
	void telefonoNoValido_400(String contacto) throws Exception {
		rechazada(solicitud("Ana", contacto, "yo", null, "tkd"), TELEFONO_NO_VALIDO);
	}

	@ParameterizedTest
	@ValueSource(strings = { "", "   ", " ", "​﻿" })
	void contactoVacioOInvisible_400(String contacto) throws Exception {
		rechazada(solicitud("Ana", contacto, "yo", null, "tkd"), CONTACTO_OBLIGATORIO);
	}

	@Test
	void contactoAusente_400() throws Exception {
		rechazada(solicitud("Ana", null, "yo", null, "tkd"), CONTACTO_OBLIGATORIO);
	}

	@ParameterizedTest
	@ValueSource(strings = { "ana@", "@example.com", "ana@example", "ana@@example.com", "ana @example.com",
			"ana@exa mple.com", "<script>@example.com", "ana@example.com\r\nBcc: x@example.com" })
	void correoMalFormado_400(String correo) throws Exception {
		rechazada(solicitud("Ana", correo, "yo", null, "tkd"), CORREO_NO_VALIDO);
	}

	@Test
	void contactoDeMasDe160_400() throws Exception {
		String correo = "a".repeat(60) + "@" + "b".repeat(50) + "." + "c".repeat(50) + ".com";
		assertThat(correo.length()).isGreaterThan(160);
		rechazada(solicitud("Ana", correo, "yo", null, "tkd"), CONTACTO_LARGO);
	}

	@Test
	void quienAusenteODesconocido_400() throws Exception {
		rechazada(solicitud("Ana", "612345678", null, null, "tkd"), QUIEN_OBLIGATORIO);
		rechazada(solicitud("Ana", "612345678", "otro", null, "tkd"), SOLICITUD_NO_VALIDA);
		rechazada(solicitud("Ana", "612345678", "YO", null, "tkd"), SOLICITUD_NO_VALIDA);
	}

	@Test
	void edadFueraDeRango_400() throws Exception {
		rechazada(solicitud("Ana", "612345678", "peque", 2, "tkd-inf"), EDAD_FUERA_DE_RANGO);
		rechazada(solicitud("Ana", "612345678", "peque", 18, "tkd-inf"), EDAD_FUERA_DE_RANGO);
		rechazada(solicitud("Ana", "612345678", "peque", -1, "tkd-inf"), EDAD_FUERA_DE_RANGO);
	}

	@Test
	void edadConQuienYo_400() throws Exception {
		rechazada(solicitud("Ana", "612345678", "yo", 30, "tkd"), EDAD_SOLO_PEQUE);
		rechazada(solicitud("Ana", "612345678", "yo", 10, "tkd"), EDAD_SOLO_PEQUE);
	}

	@Test
	void edadNulaExplicita_esSinIndicar() throws Exception {
		enviarCruda(conCampo("edad", "null")).andExpect(status().isOk());
		assertThat(htmlEnviado()).contains("<label>Para:</label> <div>su hijo o hija (edad sin indicar)</div>");
	}

	@Test
	void claseAusenteODesconocida_400() throws Exception {
		rechazada(solicitud("Ana", "612345678", "yo", null, null), CLASE_OBLIGATORIA);
		rechazada(solicitud("Ana", "612345678", "yo", null, "boxeo"), SOLICITUD_NO_VALIDA);
		rechazada(solicitud("Ana", "612345678", "yo", null, "TKD"), SOLICITUD_NO_VALIDA);
	}

	/**
	 * Sin conversiones de Jackson: los textos tienen que llegar como texto, la edad como entero JSON que quepa en un
	 * int, y {@code quien}/{@code clase} solo casan con su valor JSON exacto (ni índices, ni nombres de constante, ni
	 * mayúsculas). La base es válida ({@code peque}, edad ausente); solo cambia el campo indicado.
	 */
	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			"clase|2", "clase|\"2\"", "clase|0", "clase|\"0\"", "clase|true", "clase|{}", "clase|[\"tkd\"]",
			"clase|\"TKD\"", "clase|\"TAEKWONDO\"", "clase|\"TAEKWONDO_INFANTIL\"", "clase|\"Tkd\"", "clase|\" tkd\"",
			"quien|0", "quien|1", "quien|\"0\"", "quien|\"1\"", "quien|\"YO\"", "quien|\"PEQUE\"", "quien|true",
			"edad|5.7", "edad|5.0", "edad|\"5\"", "edad|1e20", "edad|99999999999", "edad|-99999999999",
			"edad|123456789012345678901234567890", "edad|true", "edad|\"siete\"", "edad|{}", "edad|[5]",
			"nombre|123", "nombre|true", "nombre|{}", "nombre|[\"Ana\"]",
			"contacto|612345678", "contacto|true", "contacto|{}",
			"participante|123", "participante|true", "participante|{}", "participante|[\"Leo\"]",
			"aceptaResponsabilidad|\"true\"", "aceptaResponsabilidad|1", "aceptaResponsabilidad|\"si\"",
			"aceptaResponsabilidad|{}", "versionTexto|\"1\"", "versionTexto|1.0", "versionTexto|1.5",
			"versionTexto|true", "versionTexto|99999999999", "versionTexto|{}" })
	void tipoOValorNoAdmitido_400(String campo, String literal) throws Exception {
		rechazadaCruda(conCampo(campo, literal), SOLICITUD_NO_VALIDA);
	}

	@Test
	void cuerpoMalFormadoOVacio_400() throws Exception {
		rechazadaCruda("{\"nombre\": \"Ana\", ", SOLICITUD_NO_VALIDA);
		rechazadaCruda("", SOLICITUD_NO_VALIDA);
		rechazadaCruda("[]", SOLICITUD_NO_VALIDA);
		rechazadaCruda("{\"nombre\":\"Ana\",\"contacto\":\"612345678\",\"quien\":\"peque\",\"edad\":\"siete\",\"clase\":\"tkd\"}",
				SOLICITUD_NO_VALIDA);
	}

	@Test
	void cuerpoDe4096Caracteres_seEnvia() throws Exception {
		String json = objectMapper.writeValueAsString(solicitud("Ana", "612345678", "yo", null, "tkd"));
		String cuerpo = json + " ".repeat(4096 - json.length());
		assertThat(cuerpo).hasSize(4096);
		enviarCruda(cuerpo).andExpect(status().isOk());
		verify(emailService).sendEmail(eq(DESTINO), anyString(), anyString());
	}

	@Test
	void cuerpoDeMasDe4096Caracteres_400() throws Exception {
		String json = objectMapper.writeValueAsString(solicitud("Ana", "612345678", "yo", null, "tkd"));
		rechazadaCruda(json + " ".repeat(4097 - json.length()), SOLICITUD_NO_VALIDA);

		Map<String, Object> conRelleno = solicitud("Ana", "612345678", "yo", null, "tkd");
		conRelleno.put("relleno", "x".repeat(5000));
		rechazada(conRelleno, SOLICITUD_NO_VALIDA);
	}

	// --- Campo trampa ---

	/** Sin guardar nada y con el cuerpo vacío (sin número): el frontend lo trata como un envío correcto sin número. */
	@Test
	void honeypotLleno_200SinEnviar() throws Exception {
		Map<String, Object> cuerpo = solicitud("Ana", "612345678", "yo", null, "tkd");
		cuerpo.put("web", "https://spam.example");
		enviar(cuerpo).andExpect(status().isOk()).andExpect(content().string(""));
		verifyNoInteractions(emailService, aceptaciones);
	}

	@Test
	void honeypotLleno_conDatosNoValidos_tambien200SinEnviar() throws Exception {
		Map<String, Object> cuerpo = solicitud("", "no", "otro", 99, "boxeo");
		cuerpo.put("web", "x");
		enviar(cuerpo).andExpect(status().isOk());
		verifyNoInteractions(emailService, aceptaciones);
	}

	@Test
	void honeypotLleno_sinBuzon_200SinEnviar() throws Exception {
		when(marcaEscuela.buzonDeActiva()).thenReturn(null);
		Map<String, Object> cuerpo = solicitud("Ana", "612345678", "yo", null, "tkd");
		cuerpo.put("web", "x");
		enviar(cuerpo).andExpect(status().isOk());
		verifyNoInteractions(emailService, aceptaciones);
	}

	@Test
	void honeypotLleno_conJsonDeOtroTipo_tambien200SinEnviar() throws Exception {
		Map<String, Object> cuerpo = solicitud("Ana", "612345678", "yo", null, "tkd");
		cuerpo.put("web", 1);
		enviar(cuerpo).andExpect(status().isOk());
		verifyNoInteractions(emailService, aceptaciones);
	}

	@Test
	void honeypotVacioOEnBlanco_seEnvia() throws Exception {
		Map<String, Object> cuerpo = solicitud("Ana", "612345678", "yo", null, "tkd");
		cuerpo.put("web", "  ");
		enviar(cuerpo).andExpect(status().isOk());
		verify(emailService).sendEmail(eq(DESTINO), anyString(), anyString());
	}

	// --- Buzón ---

	@Test
	void escuelaSinBuzonNoEnviaNadaYDevuelve409() throws Exception {
		when(marcaEscuela.buzonDeActiva()).thenReturn(null);

		enviar(solicitud("Ana", "612345678", "yo", null, "tkd"))
				.andExpect(status().isConflict())
				.andExpect(jsonPath("$.mensaje").value("La escuela no tiene un correo de contacto configurado."));

		verifyNoInteractions(emailService, aceptaciones);
	}

	// --- Asunción de responsabilidad ---

	@Test
	void sinCasillaOSinMarcar_400() throws Exception {
		Map<String, Object> sinCasilla = solicitud("Ana", "612345678", "yo", null, "tkd");
		sinCasilla.remove("aceptaResponsabilidad");
		rechazada(sinCasilla, ACEPTACION_OBLIGATORIA);
		rechazada(con(solicitud("Ana", "612345678", "yo", null, "tkd"), "aceptaResponsabilidad", false),
				ACEPTACION_OBLIGATORIA);
		rechazada(con(solicitud("Ana", "612345678", "peque", 7, "tkd-inf"), "aceptaResponsabilidad", null),
				ACEPTACION_OBLIGATORIA);
		assertThat(ACEPTACION_OBLIGATORIA).isEqualTo("Hay que aceptar la asunción de responsabilidad.");
	}

	@ParameterizedTest
	@ValueSource(ints = { 0, 2, -1, 100 })
	void versionDistintaDeLaVigente_400(int version) throws Exception {
		rechazada(con(solicitud("Ana", "612345678", "yo", null, "tkd"), "versionTexto", version), VERSION_NO_VIGENTE);
	}

	@Test
	void sinVersion_400() throws Exception {
		Map<String, Object> sinVersion = solicitud("Ana", "612345678", "yo", null, "tkd");
		sinVersion.remove("versionTexto");
		rechazada(sinVersion, VERSION_NO_VIGENTE);
		rechazada(con(solicitud("Ana", "612345678", "yo", null, "tkd"), "versionTexto", null), VERSION_NO_VIGENTE);
	}

	@Test
	void menorSinParticipante_400() throws Exception {
		Map<String, Object> sinParticipante = solicitud("Ana", "612345678", "peque", 7, "tkd-inf");
		sinParticipante.remove("participante");
		rechazada(sinParticipante, PARTICIPANTE_OBLIGATORIO);
		for (String vacio : new String[] { "", "   ", "\u200B\uFEFF", "...", "\u00A0-\u3000" }) {
			rechazada(con(solicitud("Ana", "612345678", "peque", 7, "tkd-inf"), "participante", vacio),
					PARTICIPANTE_OBLIGATORIO);
		}
		rechazada(con(solicitud("Ana", "612345678", "peque", 7, "tkd-inf"), "participante", null),
				PARTICIPANTE_OBLIGATORIO);
	}

	@Test
	void participanteDeMasDe50_400_yDe50SeAcepta() throws Exception {
		rechazada(con(solicitud("Ana", "612345678", "peque", 7, "tkd-inf"), "participante", "L".repeat(51)),
				PARTICIPANTE_LARGO);
		enviar(con(solicitud("Ana", "612345678", "peque", 7, "tkd-inf"), "participante", " " + "L".repeat(50) + "\u200B"))
				.andExpect(status().isOk());
		assertThat(registrada().participante()).isEqualTo("L".repeat(50));
	}

	/** Lo pedido y la hora del servidor se guardan; la respuesta da el número (el id) y la hora con su desfase. */
	@Test
	void menorConParticipante_seGuardaYRespondeNumeroYHora() throws Exception {
		enviar(con(solicitud(" Ana ", " 612345678 ", "peque", 7, "tkd-inf"), "participante", "\u200B Leo Ruiz "))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.numero").value(NUMERO))
				.andExpect(jsonPath("$.aceptadaEn").value("2026-03-14T18:05:09+01:00"))
				.andExpect(jsonPath("$.length()").value(2));

		assertThat(registrada()).isEqualTo(new NuevaAceptacion("Ana", "612345678", "peque", "Leo Ruiz", 7, "tkd-inf",
				AceptacionClasePruebaService.VERSION_TEXTO_VIGENTE));
		assertThat(htmlEnviado())
				.contains("<label>Para:</label> <div>su hijo o hija (7 años)</div></div>"
						+ "<div class='content'><label>Participante:</label> <div>Leo Ruiz</div></div>"
						+ "<div class='content'><label>Clase:</label>")
				.contains("<div class='content'>" + String.format(LINEA_RESPONSABILIDAD, "Ana", "0042") + "</div>");
	}

	/** Para quien escribe, el participante no se pide: llegue lo que llegue, ni se guarda ni sale en el correo. */
	@ParameterizedTest
	@ValueSource(strings = { "", "Leo" })
	void adultoConParticipante_seIgnora(String participante) throws Exception {
		enviar(con(solicitud("Ana", "612345678", "yo", null, "tkd"), "participante", participante))
				.andExpect(status().isOk()).andExpect(jsonPath("$.numero").value(NUMERO));

		assertThat(registrada().participante()).isNull();
		assertThat(registrada().quien()).isEqualTo("yo");
		assertThat(htmlEnviado()).doesNotContain("Participante");
	}

	@Test
	void adultoSinEdadNiParticipante_seGuardaConNulos() throws Exception {
		enviar(solicitud("Ana", "ana@example.com", "yo", null, "pilates")).andExpect(status().isOk());
		assertThat(registrada()).isEqualTo(new NuevaAceptacion("Ana", "ana@example.com", "yo", null, null, "pilates",
				AceptacionClasePruebaService.VERSION_TEXTO_VIGENTE));
	}

	@Test
	void numeroDeMasDeCuatroCifras_sinRecortar() throws Exception {
		registraConNumero(123456L);
		enviar(solicitud("Ana", "612345678", "yo", null, "tkd")).andExpect(status().isOk())
				.andExpect(jsonPath("$.numero").value(123456));
		assertThat(htmlEnviado()).contains(String.format(LINEA_RESPONSABILIDAD, "Ana", "123456"));
	}

	@Test
	void horaDeVerano_conSuDesfase() throws Exception {
		doReturn(new Aceptacion(7L, OffsetDateTime.parse("2026-07-01T09:00:00+02:00"))).when(aceptaciones)
				.registrarYAvisar(any(), any());
		enviar(solicitud("Ana", "612345678", "yo", null, "tkd")).andExpect(status().isOk())
				.andExpect(jsonPath("$.numero").value(7))
				.andExpect(jsonPath("$.aceptadaEn").value("2026-07-01T09:00:00+02:00"));
	}

	/**
	 * Segunda pasada de la hora repetida de octubre (01:30 UTC): la respuesta lleva el desfase con el que se aceptó
	 * (+01:00), no el primero que da la hora local; el correo dice la hora local.
	 */
	@Test
	@SuppressWarnings("unchecked")
	void horaRepetidaDeOctubre_conElDesfaseConElQueSeAcepto() throws Exception {
		doAnswer(invocacion -> {
			Aceptacion aceptacion = new Aceptacion(8L, OffsetDateTime.parse("2026-10-25T02:30:00+01:00"));
			((Consumer<Aceptacion>) invocacion.getArgument(1)).accept(aceptacion);
			return aceptacion;
		}).when(aceptaciones).registrarYAvisar(any(), any());

		enviar(solicitud("Ana", "612345678", "yo", null, "tkd")).andExpect(status().isOk())
				.andExpect(jsonPath("$.aceptadaEn").value("2026-10-25T02:30:00+01:00"));
		assertThat(htmlEnviado()).contains("Responsabilidad aceptada por Ana el 25/10/2026 a las 02:30 (versión 1)");
	}

	@Test
	void participanteYNombreEscapadosEnElCorreo() throws Exception {
		enviar(con(solicitud("<b>Ana</b>", "612345678", "peque", null, "tkd-inf"), "participante", "<i>Leo</i>&"))
				.andExpect(status().isOk());
		assertThat(htmlEnviado()).doesNotContain("<i>").doesNotContain("<b>")
				.contains("<label>Participante:</label> <div>&lt;i&gt;Leo&lt;/i&gt;&amp;</div>")
				.contains("Responsabilidad aceptada por &lt;b&gt;Ana&lt;/b&gt; el ");
	}

	/**
	 * El correo solo sale desde el aviso, que el servicio ejecuta tras el commit: si aún no lo ha ejecutado (o el envío
	 * falló y el servicio lo apuntó en el log), el controlador no envía nada por su cuenta y responde 200 con el número.
	 */
	@Test
	void elCorreoSoloSaleDelAviso_laRespuestaNoDependeDelEnvio() throws Exception {
		doReturn(new Aceptacion(9L, ACEPTADA_EN)).when(aceptaciones).registrarYAvisar(any(), any());

		enviar(solicitud("Ana", "612345678", "yo", null, "tkd")).andExpect(status().isOk())
				.andExpect(jsonPath("$.numero").value(9))
				.andExpect(jsonPath("$.aceptadaEn").value("2026-03-14T18:05:09+01:00"));
		verifyNoInteractions(emailService);
	}

	/** Sin buzón no se llega a guardar: 409 antes de llamar al servicio. */
	@Test
	void sinBuzon_noSeGuarda() throws Exception {
		when(marcaEscuela.buzonDeActiva()).thenReturn(null);
		enviar(solicitud("Ana", "612345678", "peque", 7, "tkd-inf")).andExpect(status().isConflict());
		verifyNoInteractions(aceptaciones, emailService);
	}

	// --- Logs ---

	@Test
	void ningunDatoPersonalEnLosLogs(CapturedOutput salida) throws Exception {
		String nombre = "Nombrezqx";
		String telefono = "699887766";
		String correo = "correozqx@example.com";
		enviar(con(solicitud(nombre, telefono, "peque", 9, "tkd-inf"), "participante", "Participantezqx"))
				.andExpect(status().isOk());
		enviar(solicitud(nombre, correo, "yo", null, "tkd")).andExpect(status().isOk());
		rechazada(con(solicitud(nombre, telefono, "peque", 9, "tkd-inf"), "participante", "Pzqx".repeat(20)),
				PARTICIPANTE_LARGO);
		rechazada(con(solicitud(nombre, telefono, "yo", null, "tkd"), "aceptaResponsabilidad", false),
				ACEPTACION_OBLIGATORIA);
		rechazada(solicitud(nombre + "A".repeat(50), telefono, "yo", null, "tkd"), NOMBRE_LARGO);
		rechazada(solicitud(nombre, "699887766x", "yo", null, "tkd"), TELEFONO_NO_VALIDO);
		rechazada(solicitud(nombre, telefono, "yo", 9, "tkd"), EDAD_SOLO_PEQUE);
		rechazada(solicitud(nombre, telefono, "Nombrezqx", null, "Nombrezqx"), SOLICITUD_NO_VALIDA);
		rechazadaCruda("{\"nombre\": Nombrezqx, \"contacto\": 699887766}", SOLICITUD_NO_VALIDA);
		rechazadaCruda("{\"nombre\": \"Nombrezqx\", \"contacto\": 699887766, \"quien\": \"yo\", \"clase\": \"tkd\"}",
				SOLICITUD_NO_VALIDA);
		Map<String, Object> trampa = solicitud(nombre, telefono, "yo", null, "tkd");
		trampa.put("web", "x");
		enviar(trampa).andExpect(status().isOk());

		// La captura funciona: las líneas sin datos sí están.
		assertThat(salida.getAll()).contains("Solicitud de clase de prueba enviada")
				.contains("Solicitud de clase de prueba descartada por honeypot");
		assertThat(salida.getAll()).doesNotContain("zqx").doesNotContain("699887766");
	}

	private NuevaAceptacion registrada() {
		ArgumentCaptor<NuevaAceptacion> datos = ArgumentCaptor.forClass(NuevaAceptacion.class);
		verify(aceptaciones).registrarYAvisar(datos.capture(), any());
		return datos.getValue();
	}

	private static Map<String, Object> con(Map<String, Object> cuerpo, String campo, Object valor) {
		cuerpo.put(campo, valor);
		return cuerpo;
	}

	private String htmlEnviado() {
		ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
		verify(emailService).sendEmail(eq(DESTINO), anyString(), html.capture());
		return html.getValue();
	}

	/** 400 con el mensaje fijo esperado, sin guardar nada y sin ningún envío de correo en esa petición. */
	private void rechazada(Map<String, Object> cuerpo, String mensaje) throws Exception {
		rechazadaCruda(objectMapper.writeValueAsString(cuerpo), mensaje);
	}

	private void rechazadaCruda(String json, String mensaje) throws Exception {
		clearInvocations(emailService, aceptaciones);
		mockMvc.perform(post(RUTA).contentType(MediaType.APPLICATION_JSON).content(json))
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.mensaje").value(mensaje));
		verifyNoInteractions(emailService);
		verify(aceptaciones, never()).registrarYAvisar(any(), any());
	}

	private ResultActions enviar(Map<String, Object> cuerpo) throws Exception {
		return enviarCruda(objectMapper.writeValueAsString(cuerpo));
	}

	private ResultActions enviarCruda(String json) throws Exception {
		return mockMvc.perform(post(RUTA).contentType(MediaType.APPLICATION_JSON).content(json));
	}

	/** Solicitud válida para un hijo o hija (sin edad) con un campo sustituido por un literal JSON tal cual. */
	private static String conCampo(String campo, String literal) {
		Map<String, String> campos = new LinkedHashMap<>();
		campos.put("nombre", "\"Ana\"");
		campos.put("contacto", "\"612345678\"");
		campos.put("quien", "\"peque\"");
		campos.put("participante", "\"Leo\"");
		campos.put("clase", "\"tkd-inf\"");
		campos.put("aceptaResponsabilidad", "true");
		campos.put("versionTexto", "1");
		campos.put(campo, literal);
		StringBuilder json = new StringBuilder("{");
		campos.forEach((clave, valor) -> json.append(json.length() > 1 ? "," : "").append('"').append(clave)
				.append("\":").append(valor));
		return json.append('}').toString();
	}

	/** Solicitud con la responsabilidad aceptada en la versión vigente; para un hijo o hija, con participante «Leo». */
	private static Map<String, Object> solicitud(String nombre, String contacto, String quien, Integer edad,
			String clase) {
		Map<String, Object> cuerpo = new LinkedHashMap<>();
		cuerpo.put("nombre", nombre);
		cuerpo.put("contacto", contacto);
		cuerpo.put("quien", quien);
		if ("peque".equals(quien)) {
			cuerpo.put("participante", "Leo");
		}
		if (edad != null) {
			cuerpo.put("edad", edad);
		}
		cuerpo.put("clase", clase);
		cuerpo.put("aceptaResponsabilidad", true);
		cuerpo.put("versionTexto", 1);
		return cuerpo;
	}

	@TestConfiguration
	static class FilterTestConfig {

		@Bean
		JwtAuthenticationFilter jwtAuthenticationFilter() {
			return new JwtAuthenticationFilter();
		}

		@Bean
		AuditoriaRequestFilter auditoriaRequestFilter(
				AuditoriaService auditoriaService,
				AuditoriaPayloadSanitizer auditoriaPayloadSanitizer) {
			return new AuditoriaRequestFilter(auditoriaService, auditoriaPayloadSanitizer);
		}
	}
}
