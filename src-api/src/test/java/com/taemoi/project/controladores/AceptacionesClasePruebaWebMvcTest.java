package com.taemoi.project.controladores;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.config.AuditoriaRequestFilter;
import com.taemoi.project.config.JwtAuthenticationFilter;
import com.taemoi.project.config.MethodSecurityCompatibilityConfig;
import com.taemoi.project.config.OAuth2AuthenticationSuccessHandler;
import com.taemoi.project.config.SecurityConfiguration;
import com.taemoi.project.controllers.AceptacionClasePruebaController;
import com.taemoi.project.dtos.response.AceptacionClasePruebaPanelResponse;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.services.AceptacionClasePruebaService;
import com.taemoi.project.services.AuditoriaPayloadSanitizer;
import com.taemoi.project.services.AuditoriaService;
import com.taemoi.project.services.JwtService;
import com.taemoi.project.services.UsuarioService;

/**
 * Aceptaciones de la clase gratis para el panel ({@code GET /api/clase-prueba/aceptaciones}): solo propietario
 * ({@code ROLE_ADMIN}) y administrador ({@code ROLE_MANAGER}); el resto, 401 o 403 sin llegar al servicio. Mismos
 * parámetros que el registro de acciones ({@code page} desde 1, {@code size}); un rango cruzado es 400. La forma del
 * JSON es la del contrato de {@code aceptaciones-clase-gratis.service.ts}. Que solo salgan las filas de la escuela
 * activa y la búsqueda lo prueba {@code AceptacionesClasePruebaPanelIntegrationTest} contra MySQL. Datos inventados.
 */
@WebMvcTest(controllers = AceptacionClasePruebaController.class)
@Import({ SecurityConfiguration.class, MethodSecurityCompatibilityConfig.class,
		AceptacionesClasePruebaWebMvcTest.FilterTestConfig.class })
@TestPropertySource(properties = {
		"app.base.url=http://localhost:8080",
		"cors.allowed.origin=http://localhost:4200"
})
class AceptacionesClasePruebaWebMvcTest {

	private static final String RUTA = "/api/clase-prueba/aceptaciones";

	@Autowired MockMvc mockMvc;
	@Autowired ObjectMapper json;

	@MockitoBean AceptacionClasePruebaService servicio;
	@MockitoBean UsuarioService usuarios;
	@MockitoBean AlumnoRepository alumnos;
	@MockitoBean JwtService jwtService;
	@MockitoBean AuditoriaService auditoriaService;
	@MockitoBean AuditoriaPayloadSanitizer auditoriaPayloadSanitizer;
	@MockitoBean PasswordEncoder passwordEncoder;
	@MockitoBean OAuth2AuthenticationSuccessHandler oauth2SuccessHandler;

	// ------------------------------------------------------------------ permisos

	@Test
	void anonimo_401() throws Exception {
		mockMvc.perform(get(RUTA)).andExpect(status().isUnauthorized());
		verifyNoInteractions(servicio);
	}

	@ParameterizedTest
	@ValueSource(strings = { "ROLE_USER", "ROLE_RESPONSABLE_SEDE", "ROLE_PROFESOR", "ROLE_ADMIN_PLATAFORMA" })
	void sinGestion_403(String autoridad) throws Exception {
		mockMvc.perform(get(RUTA).with(user("alguien@example.test").authorities(() -> autoridad)))
				.andExpect(status().isForbidden());
		mockMvc.perform(head(RUTA).with(user("alguien@example.test").authorities(() -> autoridad)))
				.andExpect(status().isForbidden());
		verifyNoInteractions(servicio);
	}

	/** Responsable de sede que además es profesor o familia: tampoco. */
	@Test
	void responsableConOtrosRoles_403() throws Exception {
		mockMvc.perform(get(RUTA).with(user("r@example.test").authorities(() -> "ROLE_RESPONSABLE_SEDE",
				() -> "ROLE_PROFESOR", () -> "ROLE_USER")))
				.andExpect(status().isForbidden());
		verifyNoInteractions(servicio);
	}

	@ParameterizedTest
	@ValueSource(strings = { "ROLE_ADMIN", "ROLE_MANAGER" })
	void propietarioYAdministrador_200(String autoridad) throws Exception {
		when(servicio.listar(any(), any(), any(), any(), any())).thenReturn(new PageImpl<>(List.of(),
				PageRequest.of(0, 25), 0));

		mockMvc.perform(get(RUTA).with(user("gestion@example.test").authorities(() -> autoridad)))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.totalElements").value(0));
	}

	/** Segunda barrera: aunque se reabriera la ruta en la cadena de filtros, el método sigue protegido. */
	@Test
	void handlerExigeGestion() throws Exception {
		PreAuthorize regla = AceptacionClasePruebaController.class.getMethod("listar", String.class,
				LocalDate.class, LocalDate.class, Integer.class, Integer.class).getAnnotation(PreAuthorize.class);
		assertThat(regla).isNotNull();
		assertThat(regla.value()).isEqualTo("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER')");
	}

	// ------------------------------------------------------------------ parámetros

	@Test
	void sinParametros_page1Size25() throws Exception {
		when(servicio.listar(any(), any(), any(), any(), any())).thenReturn(new PageImpl<>(List.of(),
				PageRequest.of(0, 25), 0));

		mockMvc.perform(get(RUTA).with(gestor())).andExpect(status().isOk());

		verify(servicio).listar(isNull(), isNull(), isNull(), eq(1), eq(25));
	}

	@Test
	void parametros_llegan_alServicio() throws Exception {
		when(servicio.listar(any(), any(), any(), any(), any())).thenReturn(new PageImpl<>(List.of(),
				PageRequest.of(1, 10), 0));

		mockMvc.perform(get(RUTA).param("page", "2").param("size", "10").param("texto", "Lucía")
				.param("desde", "2027-03-01").param("hasta", "2027-03-31").with(gestor()))
				.andExpect(status().isOk());

		verify(servicio).listar("Lucía", LocalDate.of(2027, 3, 1), LocalDate.of(2027, 3, 31), 2, 10);
	}

	@Test
	void mismoDia_desdeIgualHasta_200() throws Exception {
		when(servicio.listar(any(), any(), any(), any(), any())).thenReturn(new PageImpl<>(List.of(),
				PageRequest.of(0, 25), 0));

		mockMvc.perform(get(RUTA).param("desde", "2027-03-28").param("hasta", "2027-03-28").with(gestor()))
				.andExpect(status().isOk());
	}

	@Test
	void rangoCruzado_400_sinLlegarAlServicio() throws Exception {
		mockMvc.perform(get(RUTA).param("desde", "2027-03-02").param("hasta", "2027-03-01").with(gestor()))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.mensaje").value(AceptacionClasePruebaController.RANGO_CRUZADO));
		verifyNoInteractions(servicio);
	}

	@ParameterizedTest
	@ValueSource(strings = { "page=uno", "size=muchos", "page=1.5", "desde=2027-13-01", "hasta=ayer",
			"desde=01/03/2027" })
	void parametrosMalFormados_400(String parametro) throws Exception {
		String[] par = parametro.split("=");
		mockMvc.perform(get(RUTA).param(par[0], par[1]).with(gestor())).andExpect(status().isBadRequest());
		verifyNoInteractions(servicio);
	}

	// ------------------------------------------------------------------ forma del JSON

	@Test
	void respuesta_conLaFormaDelContrato() throws Exception {
		AceptacionClasePruebaPanelResponse peque = new AceptacionClasePruebaPanelResponse(37L,
				"2027-03-15T10:30:00+01:00", "Ana Pérez Ruiz", "688000898", "peque", "Lucía Pérez", 8, "tkd-inf", 1);
		AceptacionClasePruebaPanelResponse yo = new AceptacionClasePruebaPanelResponse(36L,
				"2027-03-14T19:05:09+01:00", "Luis Gómez", "luis@example.test", "yo", null, null, null, 1);
		when(servicio.listar(any(), any(), any(), any(), any())).thenReturn(new PageImpl<>(List.of(peque, yo),
				PageRequest.of(1, 25), 27));

		MvcResult r = mockMvc.perform(get(RUTA).param("page", "2").with(gestor())).andExpect(status().isOk())
				.andReturn();

		JsonNode cuerpo = json.readTree(r.getResponse().getContentAsString());
		assertThat(cuerpo.path("totalElements").asLong()).isEqualTo(27);
		assertThat(cuerpo.path("totalPages").asInt()).isEqualTo(2);
		assertThat(cuerpo.path("size").asInt()).isEqualTo(25);
		assertThat(cuerpo.path("number").asInt()).isEqualTo(1);
		assertThat(cuerpo.path("content")).isEqualTo(json.readTree("""
				[
				  {"numero":37,"aceptadaEn":"2027-03-15T10:30:00+01:00","nombre":"Ana Pérez Ruiz",
				   "contacto":"688000898","quien":"peque","participante":"Lucía Pérez","edad":8,"clase":"tkd-inf",
				   "versionTexto":1},
				  {"numero":36,"aceptadaEn":"2027-03-14T19:05:09+01:00","nombre":"Luis Gómez",
				   "contacto":"luis@example.test","quien":"yo","participante":null,"edad":null,"clase":null,
				   "versionTexto":1}
				]"""));
	}

	private static org.springframework.test.web.servlet.request.RequestPostProcessor gestor() {
		return user("gestor@example.test").authorities(() -> "ROLE_MANAGER");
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
