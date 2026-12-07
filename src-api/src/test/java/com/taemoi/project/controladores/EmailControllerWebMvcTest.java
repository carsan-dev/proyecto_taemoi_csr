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
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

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
 * Formulario de contacto público ({@code POST /api/mail/enviar}): el texto del visitante llega escapado al
 * HTML del correo, sin saltos de línea en el asunto, y los límites de tamaño devuelven 400. Decisión 391: el correo va
 * al buzón de la escuela de la petición ({@code organizacion.email_contacto}); sin buzón no sale nada y responde 409.
 */
@WebMvcTest(controllers = EmailController.class)
@Import({ SecurityConfiguration.class, MethodSecurityCompatibilityConfig.class,
		EmailControllerWebMvcTest.FilterTestConfig.class })
@TestPropertySource(properties = {
		"app.base.url=http://localhost:8080",
		"cors.allowed.origin=http://localhost:4200"
})
class EmailControllerWebMvcTest {

	private static final String DESTINO = "buzon@escuela-contacto.example";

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

	/** Lo usa solo la solicitud de clase de prueba (mismo controlador); el contacto no guarda nada. */
	@MockitoBean
	private AceptacionClasePruebaService aceptaciones;

	@BeforeEach
	void buzonDeLaEscuela() {
		when(marcaEscuela.buzonDeActiva()).thenReturn(DESTINO);
		when(marcaEscuela.deActiva()).thenReturn(MarcaEscuelaPruebas.moiskimdoSinLogos());
	}

	/** El HTML que salía antes de la pieza 4 (fase 4), literal, para Moiskimdo. */
	private static String htmlDeSiempre(String nombre, String apellidos, String email, String asunto, String mensaje) {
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
				+ "<div class='header'>Nuevo mensaje de " + nombre + " " + apellidos
				+ "</div>" + "<div class='content'><label>Nombre:</label> <div>" + nombre
				+ "</div></div>" + "<div class='content'><label>Apellidos:</label> <div>" + apellidos
				+ "</div></div>" + "<div class='content'><label>Correo electrónico:</label> <div>"
				+ email + "</div></div>" + "<div class='content'><label>Asunto:</label> <div>"
				+ asunto + "</div></div>" + "<div class='content'><label>Mensaje:</label> <div>"
				+ mensaje + "</div></div>"
				+ "<div class='footer'>Atentamente,<br>La aplicación de mensajería del Club Moiskimdo Taekwondo</div>"
				+ "</div>" + "</body>" + "</html>";
	}

	@Test
	void moiskimdo_correoIdenticoByteAByteAlDeSiempre_ySinRemitentePropio() throws Exception {
		enviar(payload("Lucía", "Pérez", "lucia@example.com", "Información", "Hola\nque tal"))
				.andExpect(status().isOk());

		ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
		verify(emailService).sendEmail(eq(DESTINO), eq("Nuevo mensaje de Lucía Pérez"), html.capture());
		assertThat(html.getValue()).isEqualTo(
				htmlDeSiempre("Lucía", "Pérez", "lucia@example.com", "Información", "Hola<br>que tal"));
		verify(emailService, never()).sendEmail(anyString(), anyString(), anyString(), anyString());
		verify(emailService, never()).sendEmailConImagen(anyString(), anyString(), anyString(), anyString(), any(),
				anyString(), any());
	}

	@Test
	void otraEscuela_conSuLogoEnLineaSuNombreYSuRemitente() throws Exception {
		byte[] logo = { (byte) 0x89, 'P', 'N', 'G' };
		when(marcaEscuela.deActiva()).thenReturn(new MarcaEscuela(7L, false, "Club Sierra <Sur>", "", "", logo, null,
				"Sierra Sur Taekwondo"));

		enviar(payload("Ana", "Ruiz", "ana@example.com", "Asunto", "Mensaje")).andExpect(status().isOk());

		ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
		verify(emailService).sendEmailConImagen(eq(DESTINO), eq("Nuevo mensaje de Ana Ruiz"), html.capture(),
				eq("logo-escuela"), eq(logo), eq("image/png"), eq("Sierra Sur Taekwondo"));
		assertThat(html.getValue())
				.contains("<img src='cid:logo-escuela' alt='Logo'>")
				.contains("La aplicación de mensajería del Club Sierra &lt;Sur&gt;</div>")
				.doesNotContain("Moiskimdo").doesNotContain("globalum");
		verify(emailService, never()).sendEmail(anyString(), anyString(), anyString());
	}

	@Test
	void otraEscuela_sinLogo_sinImagenYConSuRemitente() throws Exception {
		when(marcaEscuela.deActiva()).thenReturn(new MarcaEscuela(7L, false, "Club Sierra Sur", "", "", null, null,
				null));

		enviar(payload("Ana", "Ruiz", "ana@example.com", "Asunto", "Mensaje")).andExpect(status().isOk());

		ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
		verify(emailService).sendEmail(eq(DESTINO), eq("Nuevo mensaje de Ana Ruiz"), html.capture(),
				eq("Club Sierra Sur"));
		assertThat(html.getValue()).doesNotContain("<img").doesNotContain("<div class='logo'>")
				.contains("mensajería del Club Sierra Sur</div>").doesNotContain("Moiskimdo");
	}

	@Test
	void mensajeNormalLlegaIgualConSaltosDeLineaComoBr() throws Exception {
		enviar(payload("Lucía", "Pérez Gómez", "lucia@example.com", "Información clases",
				"Hola, quería información.\nDeportes de interes: Taekwondo"))
				.andExpect(status().isOk());

		ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
		verify(emailService).sendEmail(eq(DESTINO), eq("Nuevo mensaje de Lucía Pérez Gómez"), html.capture());
		assertThat(html.getValue())
				.contains("Nuevo mensaje de Lucía Pérez Gómez")
				.contains("<div>Lucía</div>")
				.contains("<div>Pérez Gómez</div>")
				.contains("<div>lucia@example.com</div>")
				.contains("<div>Información clases</div>")
				.contains("<div>Hola, quería información.<br>Deportes de interes: Taekwondo</div>");
	}

	@Test
	void htmlDelVisitanteLlegaEscapado() throws Exception {
		enviar(payload("<b>Ana</b>", "<script>alert(1)</script>", "ana@example.com",
				"<img src=x onerror=alert(1)>",
				"Pulsa <a href=\"https://malo.example\">aquí</a> & 'ya'\r\n<script>robar()</script>"))
				.andExpect(status().isOk());

		ArgumentCaptor<String> asunto = ArgumentCaptor.forClass(String.class);
		ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
		verify(emailService).sendEmail(eq(DESTINO), asunto.capture(), html.capture());

		assertThat(html.getValue())
				.doesNotContain("<a href")
				.doesNotContain("<script>")
				.doesNotContain("<img src=x")
				.doesNotContain("<b>Ana</b>")
				.contains("&lt;b&gt;Ana&lt;/b&gt;")
				.contains("&lt;script&gt;alert(1)&lt;/script&gt;")
				.contains("&lt;img src=x onerror=alert(1)&gt;")
				.contains("Pulsa &lt;a href=&quot;https://malo.example&quot;&gt;aquí&lt;/a&gt; &amp; &#39;ya&#39;<br>"
						+ "&lt;script&gt;robar()&lt;/script&gt;");
		// El asunto es texto plano (cabecera): sin escapar, pero sin saltos de línea.
		assertThat(asunto.getValue()).isEqualTo("Nuevo mensaje de <b>Ana</b> <script>alert(1)</script>");
	}

	@Test
	void saltosDeLineaEnCamposDeUnaLineaNoLleganALaCabecera() throws Exception {
		enviar(payload("Ana\r\nBcc: victima@example.com", "Ruiz\nX-Inyectada: si", "ana@example.com",
				"Asunto\r\nBcc: otra@example.com", "Mensaje"))
				.andExpect(status().isOk());

		ArgumentCaptor<String> asunto = ArgumentCaptor.forClass(String.class);
		ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
		verify(emailService).sendEmail(eq(DESTINO), asunto.capture(), html.capture());

		assertThat(asunto.getValue())
				.doesNotContain("\r").doesNotContain("\n")
				.isEqualTo("Nuevo mensaje de Ana Bcc: victima@example.com Ruiz X-Inyectada: si");
		assertThat(html.getValue())
				.contains("<div>Asunto Bcc: otra@example.com</div>")
				.doesNotContain("Asunto\r\n");
	}

	@Test
	void camposDemasiadoLargosDevuelven400() throws Exception {
		enviar(payload("A".repeat(51), "Ruiz", "ana@example.com", "Asunto", "Mensaje"))
				.andExpect(status().isBadRequest());
		enviar(payload("Ana", "R".repeat(51), "ana@example.com", "Asunto", "Mensaje"))
				.andExpect(status().isBadRequest());
		enviar(payload("Ana", "Ruiz", "a".repeat(60) + "@" + "b".repeat(60) + "." + "c".repeat(60) + ".com", "Asunto", "Mensaje"))
				.andExpect(status().isBadRequest());
		enviar(payload("Ana", "Ruiz", "ana@example.com", "S".repeat(101), "Mensaje"))
				.andExpect(status().isBadRequest());
		enviar(payload("Ana", "Ruiz", "ana@example.com", "Asunto", "M".repeat(501)))
				.andExpect(status().isBadRequest());
		enviar(payload("Ana", "Ruiz", "no-es-un-email", "Asunto", "Mensaje"))
				.andExpect(status().isBadRequest());

		verifyNoInteractions(emailService);
	}

	@Test
	void sigueSiendoPublico() throws Exception {
		enviar(payload("Ana", "Ruiz", "ana@example.com", "Asunto", "Mensaje"))
				.andExpect(status().isOk());
		verify(emailService).sendEmail(eq(DESTINO), anyString(), anyString());
	}

	@Test
	void vaAlBuzonDeLaEscuelaDeLaPeticionYNoAlDeSiempre() throws Exception {
		enviar(payload("Ana", "Ruiz", "ana@example.com", "Asunto", "Mensaje"))
				.andExpect(status().isOk());

		verify(marcaEscuela).buzonDeActiva();
		verify(emailService).sendEmail(eq(DESTINO), anyString(), anyString());
		verify(emailService, never()).sendEmail(eq("moiskimdotaekwondo@gmail.com"), anyString(), anyString());
	}

	@Test
	void escuelaSinBuzonNoEnviaNadaYDevuelve409() throws Exception {
		when(marcaEscuela.buzonDeActiva()).thenReturn(null);

		enviar(payload("Ana", "Ruiz", "ana@example.com", "Asunto", "Mensaje"))
				.andExpect(status().isConflict())
				.andExpect(jsonPath("$.mensaje").value("La escuela no tiene un correo de contacto configurado."));

		verifyNoInteractions(emailService);
	}

	private org.springframework.test.web.servlet.ResultActions enviar(Map<String, String> cuerpo) throws Exception {
		return mockMvc.perform(post("/api/mail/enviar")
				.contentType(MediaType.APPLICATION_JSON)
				.content(objectMapper.writeValueAsString(cuerpo)));
	}

	private static Map<String, String> payload(String nombre, String apellidos, String email, String asunto,
			String mensaje) {
		Map<String, String> cuerpo = new LinkedHashMap<>();
		cuerpo.put("nombre", nombre);
		cuerpo.put("apellidos", apellidos);
		cuerpo.put("email", email);
		cuerpo.put("asunto", asunto);
		cuerpo.put("mensaje", mensaje);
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
