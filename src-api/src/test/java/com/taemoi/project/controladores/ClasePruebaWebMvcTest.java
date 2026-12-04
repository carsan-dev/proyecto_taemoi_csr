package com.taemoi.project.controladores;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.LinkedHashMap;
import java.util.Map;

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

	@BeforeEach
	void buzonDeLaEscuela() {
		when(marcaEscuela.buzonDeActiva()).thenReturn(DESTINO);
		when(marcaEscuela.deActiva()).thenReturn(MarcaEscuelaPruebas.moiskimdoSinLogos());
	}

	/** La plantilla del correo de contacto de Moiskimdo (logo externo y pie de siempre) con el cuerpo de la solicitud. */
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
				+ "<div class='footer'>Atentamente,<br>La aplicación de mensajería del Club Moiskimdo Taekwondo</div>"
				+ "</div>" + "</body>" + "</html>";
	}

	// --- Envío correcto ---

	@Test
	void moiskimdo_conTelefono_plantillaDeSiempreYSinRemitentePropio() throws Exception {
		enviar(solicitud("Lucía", "612 345 678", "yo", null, "tkd")).andExpect(status().isOk());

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
			"pilates,Pilates Balance", "dpf,Defensa personal femenina" })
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
		rechazada(solicitud(null, "612345678", "yo", null, "tkd"));
		rechazada(solicitud("", "612345678", "yo", null, "tkd"));
		rechazada(solicitud("   ", "612345678", "yo", null, "tkd"));
		rechazada(solicitud("A".repeat(51), "612345678", "yo", null, "tkd"));
		verifyNoInteractions(emailService);
	}

	@Test
	void nombreDe50_seEnvia() throws Exception {
		enviar(solicitud("A".repeat(50), "612345678", "yo", null, "tkd")).andExpect(status().isOk());
		verify(emailService).sendEmail(eq(DESTINO), anyString(), anyString());
	}

	@ParameterizedTest
	@ValueSource(strings = { "", "   ", "512345678", "61234567", "6123456789", "+44 7911 123456", "0044612345678",
			"+346123456789", "612345678a", "llámame", "34612345678" })
	void contactoNoValido_400(String contacto) throws Exception {
		rechazada(solicitud("Ana", contacto, "yo", null, "tkd"));
		verifyNoInteractions(emailService);
	}

	@Test
	void contactoAusente_400() throws Exception {
		rechazada(solicitud("Ana", null, "yo", null, "tkd"));
		verifyNoInteractions(emailService);
	}

	@ParameterizedTest
	@ValueSource(strings = { "ana@", "@example.com", "ana@example", "ana@@example.com", "ana @example.com",
			"ana@exa mple.com", "<script>@example.com", "ana@example.com\r\nBcc: x@example.com" })
	void correoMalFormado_400(String correo) throws Exception {
		rechazada(solicitud("Ana", correo, "yo", null, "tkd"));
		verifyNoInteractions(emailService);
	}

	@Test
	void contactoDeMasDe160_400() throws Exception {
		String correo = "a".repeat(60) + "@" + "b".repeat(50) + "." + "c".repeat(50) + ".com";
		assertThat(correo.length()).isGreaterThan(160);
		rechazada(solicitud("Ana", correo, "yo", null, "tkd"));
		verifyNoInteractions(emailService);
	}

	@Test
	void quienAusenteODesconocido_400() throws Exception {
		rechazada(solicitud("Ana", "612345678", null, null, "tkd"));
		rechazada(solicitud("Ana", "612345678", "otro", null, "tkd"));
		rechazada(solicitud("Ana", "612345678", "YO", null, "tkd"));
		verifyNoInteractions(emailService);
	}

	@Test
	void edadFueraDeRango_400() throws Exception {
		rechazada(solicitud("Ana", "612345678", "peque", 2, "tkd-inf"));
		rechazada(solicitud("Ana", "612345678", "peque", 18, "tkd-inf"));
		rechazada(solicitud("Ana", "612345678", "peque", -1, "tkd-inf"));
		verifyNoInteractions(emailService);
	}

	@Test
	void edadConQuienYo_400() throws Exception {
		rechazada(solicitud("Ana", "612345678", "yo", 30, "tkd"));
		rechazada(solicitud("Ana", "612345678", "yo", 10, "tkd"));
		verifyNoInteractions(emailService);
	}

	@Test
	void claseAusenteODesconocida_400() throws Exception {
		rechazada(solicitud("Ana", "612345678", "yo", null, null));
		rechazada(solicitud("Ana", "612345678", "yo", null, "boxeo"));
		rechazada(solicitud("Ana", "612345678", "yo", null, "TKD"));
		verifyNoInteractions(emailService);
	}

	@Test
	void cuerpoMalFormadoOVacio_400() throws Exception {
		rechazadaCruda("{\"nombre\": \"Ana\", ");
		rechazadaCruda("");
		rechazadaCruda("[]");
		rechazadaCruda("{\"nombre\":\"Ana\",\"contacto\":\"612345678\",\"quien\":\"peque\",\"edad\":\"siete\",\"clase\":\"tkd\"}");
		verifyNoInteractions(emailService);
	}

	// --- Campo trampa ---

	@Test
	void honeypotLleno_200SinEnviar() throws Exception {
		Map<String, Object> cuerpo = solicitud("Ana", "612345678", "yo", null, "tkd");
		cuerpo.put("web", "https://spam.example");
		enviar(cuerpo).andExpect(status().isOk());
		verifyNoInteractions(emailService);
	}

	@Test
	void honeypotLleno_conDatosNoValidos_tambien200SinEnviar() throws Exception {
		Map<String, Object> cuerpo = solicitud("", "no", "otro", 99, "boxeo");
		cuerpo.put("web", "x");
		enviar(cuerpo).andExpect(status().isOk());
		verifyNoInteractions(emailService);
	}

	@Test
	void honeypotLleno_sinBuzon_200SinEnviar() throws Exception {
		when(marcaEscuela.buzonDeActiva()).thenReturn(null);
		Map<String, Object> cuerpo = solicitud("Ana", "612345678", "yo", null, "tkd");
		cuerpo.put("web", "x");
		enviar(cuerpo).andExpect(status().isOk());
		verifyNoInteractions(emailService);
	}

	@Test
	void honeypotLleno_conJsonDeOtroTipo_tambien200SinEnviar() throws Exception {
		Map<String, Object> cuerpo = solicitud("Ana", "612345678", "yo", null, "tkd");
		cuerpo.put("web", 1);
		enviar(cuerpo).andExpect(status().isOk());
		verifyNoInteractions(emailService);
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

		verifyNoInteractions(emailService);
	}

	// --- Logs ---

	@Test
	void ningunDatoPersonalEnLosLogs(CapturedOutput salida) throws Exception {
		String nombre = "Nombrezqx";
		String telefono = "699887766";
		String correo = "correozqx@example.com";
		enviar(solicitud(nombre, telefono, "peque", 9, "tkd-inf")).andExpect(status().isOk());
		enviar(solicitud(nombre, correo, "yo", null, "tkd")).andExpect(status().isOk());
		rechazada(solicitud(nombre + "A".repeat(50), telefono, "yo", null, "tkd"));
		rechazada(solicitud(nombre, "699887766x", "yo", null, "tkd"));
		rechazada(solicitud(nombre, telefono, "yo", 9, "tkd"));
		rechazada(solicitud(nombre, telefono, "Nombrezqx", null, "Nombrezqx"));
		rechazadaCruda("{\"nombre\": Nombrezqx, \"contacto\": 699887766}");
		Map<String, Object> trampa = solicitud(nombre, telefono, "yo", null, "tkd");
		trampa.put("web", "x");
		enviar(trampa).andExpect(status().isOk());

		// La captura funciona: las líneas sin datos sí están.
		assertThat(salida.getAll()).contains("Solicitud de clase de prueba enviada")
				.contains("Solicitud de clase de prueba descartada por honeypot");
		assertThat(salida.getAll()).doesNotContain("zqx").doesNotContain("699887766");
	}

	private String htmlEnviado() {
		ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
		verify(emailService).sendEmail(eq(DESTINO), anyString(), html.capture());
		return html.getValue();
	}

	private void rechazada(Map<String, Object> cuerpo) throws Exception {
		enviar(cuerpo).andExpect(status().isBadRequest()).andExpect(jsonPath("$.mensaje").isString());
	}

	private void rechazadaCruda(String json) throws Exception {
		mockMvc.perform(post(RUTA).contentType(MediaType.APPLICATION_JSON).content(json))
				.andExpect(status().isBadRequest()).andExpect(jsonPath("$.mensaje").isString());
	}

	private ResultActions enviar(Map<String, Object> cuerpo) throws Exception {
		return mockMvc.perform(post(RUTA)
				.contentType(MediaType.APPLICATION_JSON)
				.content(objectMapper.writeValueAsString(cuerpo)));
	}

	private static Map<String, Object> solicitud(String nombre, String contacto, String quien, Integer edad,
			String clase) {
		Map<String, Object> cuerpo = new LinkedHashMap<>();
		cuerpo.put("nombre", nombre);
		cuerpo.put("contacto", contacto);
		cuerpo.put("quien", quien);
		if (edad != null) {
			cuerpo.put("edad", edad);
		}
		cuerpo.put("clase", clase);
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
