package com.taemoi.project.config;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.nio.charset.StandardCharsets;
import java.util.Map;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import com.taemoi.project.services.AuditoriaPayloadSanitizer;
import com.taemoi.project.services.AuditoriaService;

import jakarta.servlet.http.HttpServletResponse;

/**
 * Solicitud pública de clase de prueba: el cuerpo lleva el nombre y el teléfono o el correo de quien la pide. La fila de
 * auditoría se apunta con su estado, pero nunca guarda el cuerpo ni los parámetros de la URL, responda lo que responda.
 */
class AuditoriaRequestFilterClasePruebaTest {

	private static final String CUERPO = "{\"nombre\":\"Nombrezqx\",\"contacto\":\"699887766\",\"quien\":\"yo\",\"clase\":\"tkd\"}";

	private final AuditoriaService auditoria = mock(AuditoriaService.class);
	private final AuditoriaPayloadSanitizer saneador = mock(AuditoriaPayloadSanitizer.class);
	private final AuditoriaRequestFilter filtro = new AuditoriaRequestFilter(auditoria, saneador);

	private void pasar(String ruta, int estado) throws Exception {
		MockHttpServletRequest peticion = new MockHttpServletRequest("POST", ruta);
		peticion.setContentType("application/json");
		peticion.setContent(CUERPO.getBytes(StandardCharsets.UTF_8));
		peticion.setQueryString("nombre=Nombrezqx");
		peticion.addParameter("nombre", "Nombrezqx");
		MockHttpServletResponse respuesta = new MockHttpServletResponse();
		when(saneador.truncarSiSuperaLimite(any(), anyInt())).thenAnswer(i -> i.getArgument(0));
		when(saneador.sanitizarPayload(any(), any())).thenAnswer(i -> i.getArgument(0));
		when(saneador.serializarQueryParams(any())).thenAnswer(i -> i.getArgument(0, Map.class).keySet().toString());
		filtro.doFilter(peticion, respuesta, (req, res) -> {
			req.getInputStream().readAllBytes();
			((HttpServletResponse) res).setStatus(estado);
		});
	}

	@ParameterizedTest
	@ValueSource(ints = { 200, 400, 409, 500 })
	void seApuntaSinCuerpoNiParametros(int estado) throws Exception {
		pasar("/api/mail/clase-prueba", estado);

		verify(saneador, never()).sanitizarPayload(anyString(), any());
		verify(saneador, never()).redactarClaves(any(), any());
		verify(auditoria).registrarEvento(any(), eq("POST"), eq("/api/mail/clase-prueba"), eq("[]"),
				eq(AuditoriaRequestFilter.PAYLOAD_OMITIDO_CLASE_PRUEBA), anyBoolean(), eq(estado), any(), any());
		verify(auditoria, never()).registrarEvento(any(), any(), any(), argThat(p -> p != null && p.contains("zqx")),
				any(), anyBoolean(), anyInt(), any(), any());
		verify(auditoria, never()).registrarEvento(any(), any(), any(), any(),
				argThat(p -> p != null && p.contains("zqx")), anyBoolean(), anyInt(), any(), any());
	}

	@ParameterizedTest
	@ValueSource(strings = { "/api/mail/clase-prueba", "/api/mail/clase-prueba/", "/api/mail/Clase-Prueba",
			"/api//mail/clase-prueba", "/api/mail/clase%2Dprueba", "/api/mail;x=1/clase-prueba" })
	void reconoceLaRutaComoLaLlevaSpring(String ruta) {
		assertTrue(AuditoriaRequestFilter.esSolicitudClasePrueba(ruta), ruta);
	}

	@ParameterizedTest
	@ValueSource(strings = { "/api/mail/enviar", "/api/mail/clase-prueba/x", "/api/clase-prueba", "/api/mail" })
	void noReconoceOtrasRutas(String ruta) {
		assertFalse(AuditoriaRequestFilter.esSolicitudClasePrueba(ruta), ruta);
	}

	/** El contacto se sigue apuntando como hasta ahora (fuera del alcance de esta pieza). */
	@ParameterizedTest
	@ValueSource(ints = { 200 })
	void elContactoNoCambia(int estado) throws Exception {
		pasar("/api/mail/enviar", estado);

		verify(saneador).sanitizarPayload(eq(CUERPO), any());
	}
}
