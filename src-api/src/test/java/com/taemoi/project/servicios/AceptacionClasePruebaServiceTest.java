package com.taemoi.project.servicios;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.core.task.TaskRejectedException;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionSynchronizationUtils;

import com.taemoi.project.entities.AceptacionClasePrueba;
import com.taemoi.project.repositories.AceptacionClasePruebaRepository;
import com.taemoi.project.services.AceptacionClasePruebaService;
import com.taemoi.project.services.AceptacionClasePruebaService.Aceptacion;
import com.taemoi.project.services.AceptacionClasePruebaService.NuevaAceptacion;

/**
 * El aviso (el correo a la escuela) de {@link AceptacionClasePruebaService#registrarYAvisar} sale solo DESPUÉS del
 * commit: nunca antes, nunca si la transacción se deshace, y si falla no cambia nada (la aceptación ya está guardada).
 * La hora se toma con su desfase real en el momento de aceptar, también en la hora repetida de octubre. La transacción
 * se simula con la sincronización de Spring; contra MySQL lo prueba {@code ClasePruebaAceptacionIntegrationTest}.
 */
@ExtendWith(OutputCaptureExtension.class)
class AceptacionClasePruebaServiceTest {

	private static final ZoneId MADRID = ZoneId.of("Europe/Madrid");
	private static final NuevaAceptacion DATOS = new NuevaAceptacion("Nombrezqx", "612345678", "peque",
			"Participantezqx", 7, "tkd-inf", 1);

	private final AceptacionClasePruebaRepository repositorio = mock(AceptacionClasePruebaRepository.class);
	private final List<AceptacionClasePrueba> guardadas = new ArrayList<>();
	private final List<Aceptacion> avisos = new ArrayList<>();

	AceptacionClasePruebaServiceTest() {
		when(repositorio.saveAndFlush(any())).thenAnswer(invocacion -> {
			AceptacionClasePrueba fila = invocacion.getArgument(0);
			ReflectionTestUtils.setField(fila, "id", 42L);
			guardadas.add(fila);
			return fila;
		});
	}

	@AfterEach
	void limpiarSincronizacion() {
		if (TransactionSynchronizationManager.isSynchronizationActive()) {
			TransactionSynchronizationManager.clearSynchronization();
		}
	}

	private AceptacionClasePruebaService servicio(Instant ahora) {
		return new AceptacionClasePruebaService(repositorio, Clock.fixed(ahora, MADRID));
	}

	@Test
	void elAvisoNoSaleAntesDelCommit_ySaleUnaVezTrasElCommit() {
		TransactionSynchronizationManager.initSynchronization();

		Aceptacion aceptacion = servicio(Instant.parse("2026-03-14T17:05:09Z")).registrarYAvisar(DATOS, avisos::add);

		assertThat(guardadas).hasSize(1);
		assertThat(avisos).as("antes del commit no sale nada").isEmpty();
		TransactionSynchronizationUtils.triggerAfterCommit();
		assertThat(avisos).containsExactly(aceptacion);
		assertThat(aceptacion.numero()).isEqualTo(42L);
	}

	@Test
	void transaccionDeshecha_elAvisoNoSale() {
		TransactionSynchronizationManager.initSynchronization();

		servicio(Instant.parse("2026-03-14T17:05:09Z")).registrarYAvisar(DATOS, avisos::add);
		List<TransactionSynchronization> registradas = TransactionSynchronizationManager.getSynchronizations();
		TransactionSynchronizationUtils.invokeAfterCompletion(registradas, TransactionSynchronization.STATUS_ROLLED_BACK);

		assertThat(avisos).isEmpty();
	}

	@Test
	void avisoQueFallaTrasElCommit_noLanza_yElLogNoLlevaDatosPersonales(CapturedOutput salida) {
		TransactionSynchronizationManager.initSynchronization();
		AceptacionClasePruebaService servicio = servicio(Instant.parse("2026-03-14T17:05:09Z"));
		servicio.registrarYAvisar(DATOS, a -> {
			throw new IllegalStateException("No se pudo enviar el correo a Nombrezqx");
		});
		servicio.registrarYAvisar(DATOS, a -> {
			throw new TaskRejectedException("cola llena");
		});

		assertThatCode(TransactionSynchronizationUtils::triggerAfterCommit).doesNotThrowAnyException();
		assertThat(salida.getAll()).contains("IllegalStateException").contains("TaskRejectedException")
				.doesNotContain("zqx").doesNotContain("612345678");
	}

	/** Sin transacción (no debería pasar: el método es transaccional), la fila ya está confirmada: se avisa al momento. */
	@Test
	void sinTransaccion_avisaAlMomento_ySinLanzarSiFalla() {
		servicio(Instant.parse("2026-03-14T17:05:09Z")).registrarYAvisar(DATOS, avisos::add);
		assertThat(avisos).hasSize(1);

		assertThatCode(() -> servicio(Instant.parse("2026-03-14T17:05:09Z")).registrarYAvisar(DATOS, a -> {
			throw new IllegalStateException("fallo");
		})).doesNotThrowAnyException();
	}

	@Test
	void horaRepetidaDeOctubre_segundaPasada_conDesfaseDeInvierno() {
		Aceptacion aceptacion = servicio(Instant.parse("2026-10-25T01:30:00Z")).registrarYAvisar(DATOS, avisos::add);

		assertThat(aceptacion.aceptadaEn()).isEqualTo(OffsetDateTime.of(2026, 10, 25, 2, 30, 0, 0, ZoneOffset.ofHours(1)));
		assertThat(guardadas.get(0).getAceptadaEn()).isEqualTo(LocalDateTime.of(2026, 10, 25, 2, 30, 0));
	}

	@Test
	void horaRepetidaDeOctubre_primeraPasada_conDesfaseDeVerano() {
		Aceptacion aceptacion = servicio(Instant.parse("2026-10-25T00:30:00Z")).registrarYAvisar(DATOS, avisos::add);

		assertThat(aceptacion.aceptadaEn()).isEqualTo(OffsetDateTime.of(2026, 10, 25, 2, 30, 0, 0, ZoneOffset.ofHours(2)));
		assertThat(guardadas.get(0).getAceptadaEn()).isEqualTo(LocalDateTime.of(2026, 10, 25, 2, 30, 0));
	}

	@Test
	void sinFraccionesDeSegundo_laRespuestaYLaFilaDicenLoMismo() {
		Aceptacion aceptacion = servicio(Instant.parse("2026-03-14T17:05:09.987654Z")).registrarYAvisar(DATOS,
				avisos::add);

		assertThat(aceptacion.aceptadaEn()).isEqualTo(OffsetDateTime.parse("2026-03-14T18:05:09+01:00"));
		assertThat(guardadas.get(0).getAceptadaEn()).isEqualTo(aceptacion.aceptadaEn().toLocalDateTime());
	}
}
