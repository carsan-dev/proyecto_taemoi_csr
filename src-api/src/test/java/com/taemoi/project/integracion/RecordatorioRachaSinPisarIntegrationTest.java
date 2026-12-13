package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

import javax.sql.DataSource;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.util.ReflectionTestUtils;

import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.services.EmailService;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.RecordatorioRachaService;

/**
 * Pendiente 357: el recordatorio de racha guarda solo su fecha. Antes guardaba la cuenta entera, contraseña incluida, con lo
 * leído antes de enviar los correos. Aquí la persona cambia su cuenta mientras sale el suyo. Datos inventados.
 */
@SpringBootTest
class RecordatorioRachaSinPisarIntegrationTest extends MySqlIntegrationTest {

	private static final ZoneId MADRID = ZoneId.of("Europe/Madrid");
	private static final LocalDate HOY = LocalDate.of(2026, 2, 17);

	@Autowired JdbcTemplate jdbc;
	@Autowired DataSource dataSource;
	@Autowired UsuarioRepository usuarios;
	@Autowired GrupoService grupoService;
	@Autowired RecordatorioRachaService recordatorio;

	@MockitoBean EmailService correo;

	private EscuelaConSedesDePrueba e;
	private Object servicio;
	private Clock reloj;

	@BeforeEach
	void preparar() {
		e = EscuelaConSedesDePrueba.crear(jdbc, grupoService, usuarios, "it-racha");
		servicio = AopTestUtils.getUltimateTargetObject(recordatorio);
		reloj = (Clock) ReflectionTestUtils.getField(servicio, "clock");
		ReflectionTestUtils.setField(servicio, "streakReminderEnabled", true);
		ReflectionTestUtils.setField(servicio, "clock", Clock.fixed(HOY.atTime(22, 30).atZone(MADRID).toInstant(), MADRID));
	}

	@AfterEach
	void sinFugas() {
		ReflectionTestUtils.setField(servicio, "streakReminderEnabled", false);
		ReflectionTestUtils.setField(servicio, "clock", reloj);
		assertNull(TenantContext.get(), "El test dejó una organización fijada en el hilo");
	}

	@Test
	void cambiarElPerfilOLaContrasenaMientrasSaleElCorreo_seConserva() {
		long cuenta = familiaEnRiesgo("uno");
		alEnviar(email -> assertTrue(enOtraConexion("UPDATE usuario SET nombre = 'Nuevo', contrasena = "
				+ "'otra-Password-456', recordatorio_racha_email_habilitado = 0 WHERE id = " + cuenta)));

		TenantContext.ejecutarCon(e.org, recordatorio::enviarRecordatoriosSiCorresponde);

		Map<String, Object> despues = jdbc.queryForMap("SELECT * FROM usuario WHERE id = ?", cuenta);
		assertEquals("Nuevo", despues.get("nombre"));
		assertEquals("otra-Password-456", despues.get("contrasena"));
		assertEquals(Boolean.FALSE, despues.get("recordatorio_racha_email_habilitado"));
		assertEquals(HOY.plusDays(1).toString(), despues.get("ultimo_recordatorio_racha_reset").toString());
	}

	/** Con muchos correos, quien ya recibió el suyo puede cambiar su cuenta sin esperar a que acaben los demás. */
	@Test
	void trasElCorreoDeUnaCuenta_esaCuentaNoQuedaBloqueada() {
		List<Long> cuentas = List.of(familiaEnRiesgo("uno"), familiaEnRiesgo("dos"));
		List<String> enviados = new ArrayList<>();
		List<String> bloqueadas = new ArrayList<>();
		alEnviar(email -> {
			enviados.stream().filter(otra -> !puedeCambiarseLaContrasena(otra)).forEach(bloqueadas::add);
			enviados.add(email);
		});

		TenantContext.ejecutarCon(e.org, recordatorio::enviarRecordatoriosSiCorresponde);

		assertEquals(2, enviados.size());
		assertEquals(List.of(), bloqueadas);
		for (long cuenta : cuentas) {
			assertEquals(HOY.plusDays(1).toString(), jdbc.queryForObject(
					"SELECT ultimo_recordatorio_racha_reset FROM usuario WHERE id = ?", String.class, cuenta));
		}
	}

	private long familiaEnRiesgo(String nombre) {
		long cuenta = e.cuentaFamilia(usuarios, nombre);
		jdbc.update("UPDATE usuario SET recordatorio_racha_email_habilitado = 1 WHERE id = ?", cuenta);
		jdbc.update("UPDATE alumno SET racha_reto_diario = 5, fecha_reto_diario_completado = ? WHERE id = "
				+ "(SELECT alumno_id FROM usuario_alumno WHERE usuario_id = ?)", HOY.minusDays(1).toString(), cuenta);
		return cuenta;
	}

	private void alEnviar(Consumer<String> accion) {
		doAnswer(llamada -> {
			accion.accept(llamada.getArgument(0));
			return null;
		}).when(correo).sendEmail(any(), any(), any(), any());
	}

	private boolean puedeCambiarseLaContrasena(String email) {
		return enOtraConexion("UPDATE usuario SET contrasena = 'tercera-Password-789' WHERE email = '" + email + "'");
	}

	/** Otra persona escribe y confirma, sin la transacción del recordatorio; {@code false} si la fila está bloqueada. */
	private boolean enOtraConexion(String sql) {
		try (Connection otra = dataSource.getConnection(); Statement s = otra.createStatement()) {
			otra.setAutoCommit(true);
			s.execute("SET SESSION innodb_lock_wait_timeout = 1");
			try {
				return s.executeUpdate(sql) == 1;
			} catch (SQLException bloqueada) {
				return false;
			} finally {
				s.execute("SET SESSION innodb_lock_wait_timeout = DEFAULT");
			}
		} catch (SQLException ex) {
			throw new IllegalStateException(ex);
		}
	}
}
