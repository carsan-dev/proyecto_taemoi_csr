package com.taemoi.project.servicios;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Date;
import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.RolMembresia;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.entities.Usuario;
import com.taemoi.project.services.AccesoFamiliaService;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.EmailService;
import com.taemoi.project.services.impl.RecordatorioRachaServiceImpl;

@ExtendWith(MockitoExtension.class)
class RecordatorioRachaServiceImplTest {

	@Mock
	private UsuarioRepository usuarioRepository;

	@Mock
	private AccesoFamiliaService accesoFamilia;

	@Mock
	private EmailService emailService;

	/** Pieza E7-7a: el recordatorio sale con la marca de la escuela del job (aquí, la de Moiskimdo). */
	@Mock
	private com.taemoi.project.services.MarcaEscuelaService marcaEscuela;

	/**
	 * Escuela con comportamiento heredado (Moiskimdo): sin recordatorio (área de familias, fase 3). Sin stub, false:
	 * los demás casos son los de cualquier otra escuela.
	 */
	@Mock
	private com.taemoi.project.services.ComportamientoLegadoService comportamientoLegado;

	@org.mockito.Spy
	private com.taemoi.project.organizacion.UrlsEscuela urls =
			com.taemoi.project.organizacion.UrlsEscuelaPruebas.soloGlobal("https://moiskimdo.es");

	@InjectMocks
	private RecordatorioRachaServiceImpl recordatorioRachaService;

	private static final Long ORGANIZACION = 1L;

	private ZoneId zoneId;

	@AfterEach
	void limpiarOrganizacion() {
		TenantContext.clear();
	}

	@BeforeEach
	void setUp() {
		// El job fija la organización (EjecutorPorOrganizacion); aquí se simula.
		TenantContext.set(ORGANIZACION);
		org.mockito.Mockito.lenient().when(marcaEscuela.de(ORGANIZACION))
				.thenReturn(com.taemoi.project.services.MarcaEscuelaPruebas.moiskimdoSinLogos());
		zoneId = ZoneId.of("Europe/Madrid");
		ReflectionTestUtils.setField(recordatorioRachaService, "streakReminderEnabled", true);
		ReflectionTestUtils.setField(recordatorioRachaService, "streakReminderWindowHours", 3);
	}

	@Test
	void enviarRecordatoriosSiCorresponde_enviaEmailCuandoHayRachaEnRiesgo() {
		fijarHora("2026-02-17T22:30:00");
		Usuario usuario = crearUsuario("familia@example.com", true, null);
		usuario.setId(9L);
		when(usuarioRepository.findConRecordatorioRachaYMembresiaActiva(ORGANIZACION, RolMembresia.FAMILIA))
				.thenReturn(List.of(usuario));
		when(accesoFamilia.alumnosAccesiblesEnOrganizacionActiva(usuario))
				.thenReturn(List.of(crearAlumno("Ana", "Activa", "familia@example.com", 5, LocalDate.of(2026, 2, 16))));

		recordatorioRachaService.enviarRecordatoriosSiCorresponde();

		verify(emailService).sendEmail(eq("familia@example.com"), any(String.class), any(String.class));
		verify(usuarioRepository).guardarRecordatorioRacha(usuario.getId(), LocalDate.of(2026, 2, 18));
		verify(usuarioRepository, never()).save(any(Usuario.class));
	}

	@Test
	void enviarRecordatoriosSiCorresponde_noEnviaFueraDeVentana() {
		fijarHora("2026-02-17T18:00:00");

		recordatorioRachaService.enviarRecordatoriosSiCorresponde();

		verify(usuarioRepository, never()).findConRecordatorioRachaYMembresiaActiva(any(), any());
		verify(emailService, never()).sendEmail(any(), any(), any());
	}

	@Test
	void enviarRecordatoriosSiCorresponde_noEnviaSiToggleDesactivado() {
		fijarHora("2026-02-17T22:30:00");
		Usuario usuario = crearUsuario("familia@example.com", false, null);
		when(usuarioRepository.findConRecordatorioRachaYMembresiaActiva(ORGANIZACION, RolMembresia.FAMILIA))
				.thenReturn(List.of(usuario));

		recordatorioRachaService.enviarRecordatoriosSiCorresponde();

		verify(emailService, never()).sendEmail(any(), any(), any());
		verify(usuarioRepository, never()).save(any(Usuario.class));
		verify(usuarioRepository, never()).guardarRecordatorioRacha(any(), any());
	}

	@Test
	void enviarRecordatoriosSiCorresponde_noEnviaSiNoHayRachaMantenible() {
		fijarHora("2026-02-17T22:30:00");
		Usuario usuario = crearUsuario("familia@example.com", true, null);
		when(usuarioRepository.findConRecordatorioRachaYMembresiaActiva(ORGANIZACION, RolMembresia.FAMILIA))
				.thenReturn(List.of(usuario));
		when(accesoFamilia.alumnosAccesiblesEnOrganizacionActiva(usuario))
				.thenReturn(List.of(
						crearAlumno("Ana", "Hoy", "familia@example.com", 6, LocalDate.of(2026, 2, 17)),
						crearAlumno("Beto", "Perdida", "familia@example.com", 6, LocalDate.of(2026, 2, 15))));

		recordatorioRachaService.enviarRecordatoriosSiCorresponde();

		verify(emailService, never()).sendEmail(any(), any(), any());
		verify(usuarioRepository, never()).save(any(Usuario.class));
		verify(usuarioRepository, never()).guardarRecordatorioRacha(any(), any());
	}

	@Test
	void enviarRecordatoriosSiCorresponde_deduplicaPorResetObjetivo() {
		fijarHora("2026-02-17T22:30:00");
		Usuario usuario = crearUsuario("familia@example.com", true, LocalDate.of(2026, 2, 18));
		when(usuarioRepository.findConRecordatorioRachaYMembresiaActiva(ORGANIZACION, RolMembresia.FAMILIA))
				.thenReturn(List.of(usuario));

		recordatorioRachaService.enviarRecordatoriosSiCorresponde();

		verify(emailService, never()).sendEmail(any(), any(), any());
		verify(usuarioRepository, never()).save(any(Usuario.class));
		verify(usuarioRepository, never()).guardarRecordatorioRacha(any(), any());
	}

	@Test
	void enviarRecordatoriosSiCorresponde_agrupaVariosAlumnosEnUnSoloCorreo() {
		fijarHora("2026-02-17T22:30:00");
		Usuario usuario = crearUsuario("familia@example.com", true, null);
		when(usuarioRepository.findConRecordatorioRachaYMembresiaActiva(ORGANIZACION, RolMembresia.FAMILIA))
				.thenReturn(List.of(usuario));
		when(accesoFamilia.alumnosAccesiblesEnOrganizacionActiva(usuario))
				.thenReturn(List.of(
						crearAlumno("Ana", "Activa", "familia@example.com", 7, LocalDate.of(2026, 2, 16)),
						crearAlumno("Beto", "Activo", "familia@example.com", 4, LocalDate.of(2026, 2, 16))));

		recordatorioRachaService.enviarRecordatoriosSiCorresponde();

		ArgumentCaptor<String> htmlCaptor = ArgumentCaptor.forClass(String.class);
		verify(emailService).sendEmail(eq("familia@example.com"), any(String.class), htmlCaptor.capture());
		String html = htmlCaptor.getValue();
		assertTrue(html.contains("Ana Activa"));
		assertTrue(html.contains("Beto Activo"));
	}

	@Test
	void enviarRecordatoriosSiCorresponde_enLaEscuelaConComportamientoHeredado_noEnviaNada() {
		fijarHora("2026-02-17T22:30:00");
		when(comportamientoLegado.activo()).thenReturn(true);

		recordatorioRachaService.enviarRecordatoriosSiCorresponde();

		verify(usuarioRepository, never()).findConRecordatorioRachaYMembresiaActiva(any(), any());
		verify(emailService, never()).sendEmail(any(), any(), any());
		verify(usuarioRepository, never()).save(any(Usuario.class));
		verify(usuarioRepository, never()).guardarRecordatorioRacha(any(), any());
	}

	private void fijarHora(String localDateTimeIso) {
		LocalDateTime localDateTime = LocalDateTime.parse(localDateTimeIso);
		Instant instant = ZonedDateTime.of(localDateTime, zoneId).toInstant();
		Clock fixedClock = Clock.fixed(instant, zoneId);
		ReflectionTestUtils.setField(recordatorioRachaService, "clock", fixedClock);
	}

	private Usuario crearUsuario(String email, boolean habilitado, LocalDate ultimoReset) {
		Usuario usuario = new Usuario();
		usuario.setEmail(email);
		usuario.setNombre("Familia");
		usuario.setRecordatorioRachaEmailHabilitado(habilitado);
		usuario.setUltimoRecordatorioRachaReset(ultimoReset);
		return usuario;
	}

	private Alumno crearAlumno(String nombre, String apellidos, String email, int racha, LocalDate fechaCompletado) {
		Alumno alumno = new Alumno();
		alumno.setNombre(nombre);
		alumno.setApellidos(apellidos);
		alumno.setEmail(email);
		alumno.setActivo(true);
		alumno.setRachaRetoDiario(racha);
		alumno.setFechaRetoDiarioCompletado(toDate(fechaCompletado));
		return alumno;
	}

	private Date toDate(LocalDate fecha) {
		return Date.from(fecha.atStartOfDay(zoneId).toInstant());
	}
}
