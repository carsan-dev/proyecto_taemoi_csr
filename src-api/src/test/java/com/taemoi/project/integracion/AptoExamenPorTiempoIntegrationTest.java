package com.taemoi.project.integracion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.sql.Date;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import com.taemoi.project.jobs.AptoExamenPorTiempoJob;
import com.taemoi.project.organizacion.EjecutorPorOrganizacion;
import com.taemoi.project.organizacion.TransaccionEnEscuela;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.AlumnoDeporteRepository;
import com.taemoi.project.services.AlumnoDeporteService;
import com.taemoi.project.services.AptoExamenPorTiempoService;

/**
 * Tarea nocturna «apto por tiempo» contra MySQL: solo añade apto a las inscripciones activas que ya cumplen los meses de
 * su grado (misma regla que {@code AlumnoDeporteServiceImpl#esAptoParaExamen}), nunca en PUM ni DAN y, con rallas
 * activas, solo con las 10 medias (decisión del 29/11). Nunca lo quita, no toca las medias rallas, cada organización con
 * la suya y sin pisar un cambio de grado, de fecha, de medias o de rallas hecho entre la lectura y la escritura.
 *
 * <p>Dos escuelas sintéticas (A y B) con el mismo sistema de grados que la organización 1 en lo que importa aquí
 * (NARANJA 4/6, NARANJA_VERDE 4/—, ROJO 12/12) y un grado sin meses. «Hoy» es el día real: la tarea usa
 * {@code LocalDate.now()} como la regla de siempre. Datos inventados.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AptoExamenPorTiempoIntegrationTest extends MySqlIntegrationTest {

	@Autowired JdbcTemplate jdbc;
	@Autowired AptoExamenPorTiempoJob job;
	@Autowired AptoExamenPorTiempoService servicio;
	@Autowired AlumnoDeporteRepository inscripciones;
	@Autowired TransaccionEnEscuela transacciones;
	@Autowired AlumnoDeporteService alumnoDeportes;

	@MockitoBean JavaMailSender mailSender;

	Escuela a;
	Escuela b;
	LocalDate hoy;
	LocalDate nacidoMenor;
	LocalDate nacidoAdulto;

	@BeforeAll
	void preparar() {
		a = escuela("it-apto-a");
		b = escuela("it-apto-b");
		hoy = LocalDate.now();
		// Edad adulta 14 por año natural: 8 años es menor y 30 adulto todo el año.
		nacidoMenor = LocalDate.of(hoy.getYear() - 8, 1, 1);
		nacidoAdulto = LocalDate.of(hoy.getYear() - 30, 1, 1);
	}

	@AfterEach
	void sinFugas() {
		assertNull(TenantContext.get(), "El test dejó una organización fijada en el hilo");
	}

	// ------------------------------------------------------------------ regla de meses

	@Test
	void menorEnNaranjaVerde_conCuatroMesesYUnDia_pasaAApto() {
		long ad = inscripcion(a, nacidoMenor, a.naranjaVerde, hoy.minusMonths(4).minusDays(1));
		job.recalcularOrganizacion(a.org);
		assertTrue(apto(ad));
	}

	@Test
	void menorEnNaranjaVerde_conTresMeses_sigueSinApto() {
		long ad = inscripcion(a, nacidoMenor, a.naranjaVerde, hoy.minusMonths(3));
		job.recalcularOrganizacion(a.org);
		assertFalse(apto(ad));
	}

	@Test
	void elDiaJustoEnQueSeCumplen_pasaAApto_yElDiaAnteriorNo() {
		LocalDate justo = hoy.minusMonths(4);
		assumeTrue(justo.plusMonths(4).equals(hoy), "Hoy no es el día exacto de ningún plazo de 4 meses (fin de mes)");
		long cumple = inscripcion(a, nacidoMenor, a.naranjaVerde, justo);
		long faltaUnDia = inscripcion(a, nacidoMenor, a.naranjaVerde, justo.plusDays(1));
		job.recalcularOrganizacion(a.org);
		assertTrue(apto(cumple));
		assertFalse(apto(faltaUnDia));
	}

	@Test
	void adultoEnNaranja_conCincoMesesNo_conSeisSi() {
		long cinco = inscripcion(a, nacidoAdulto, a.naranja, hoy.minusMonths(5));
		long seis = inscripcion(a, nacidoAdulto, a.naranja, hoy.minusMonths(6));
		job.recalcularOrganizacion(a.org);
		assertFalse(apto(cinco));
		assertTrue(apto(seis));
	}

	@Test
	void menorEnNaranja_usaLosMesesDeMenores() {
		long ad = inscripcion(a, nacidoMenor, a.naranja, hoy.minusMonths(5));
		job.recalcularOrganizacion(a.org);
		assertTrue(apto(ad), "NARANJA en menores pide 4 meses, no los 6 de adultos");
	}

	@Test
	void rojoSinLosDoceMeses_oGradoSinMeses_noPasaAApto() {
		long rojo = inscripcion(a, nacidoAdulto, a.rojo, hoy.minusMonths(11));
		long sinMeses = inscripcion(a, nacidoMenor, a.sinMeses, hoy.minusYears(5));
		long adultoEnNaranjaVerde = inscripcion(a, nacidoAdulto, a.naranjaVerde, hoy.minusYears(5));
		job.recalcularOrganizacion(a.org);
		assertFalse(apto(rojo));
		assertFalse(apto(sinMeses));
		assertFalse(apto(adultoEnNaranjaVerde), "NARANJA_VERDE no tiene meses de adulto: nunca");
	}

	// ------------------------------------------------------------------ solo añade

	@Test
	void yaApto_aManoOPorRallas_sinCumplirLosMeses_sigueApto() {
		long aMano = inscripcion(a, nacidoMenor, a.naranjaVerde, hoy);
		long porRallas = inscripcion(a, nacidoMenor, a.naranjaVerde, hoy.minusMonths(1));
		jdbc.update("UPDATE alumno_deporte SET apto_para_examen = TRUE WHERE id = ?", aMano);
		jdbc.update("UPDATE alumno_deporte SET apto_para_examen = TRUE, medias_rallas = 10 WHERE id = ?", porRallas);
		job.recalcularOrganizacion(a.org);
		assertTrue(apto(aMano));
		assertTrue(apto(porRallas));
		assertEquals(10, medias(porRallas));
	}

	@Test
	void alMarcarApto_noTocaLasMediasRallasNiElGradoNiLaFecha() {
		LocalDate fecha = hoy.minusMonths(7);
		long ad = inscripcion(a, nacidoAdulto, a.naranja, fecha);
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 6 WHERE id = ?", ad);
		job.recalcularOrganizacion(a.org);
		assertTrue(apto(ad));
		assertEquals(6, medias(ad));
		assertEquals(a.naranja, jdbc.queryForObject("SELECT grado_id FROM alumno_deporte WHERE id = ?", Long.class, ad));
		assertEquals(fecha, jdbc.queryForObject("SELECT fecha_grado FROM alumno_deporte WHERE id = ?", Date.class, ad)
				.toLocalDate());
	}

	@Test
	void inactiva_sinFechaDeGrado_oDisciplinaSinGrados_noCambian() {
		long inactiva = inscripcion(a, nacidoMenor, a.naranjaVerde, hoy.minusYears(1));
		jdbc.update("UPDATE alumno_deporte SET activo = FALSE WHERE id = ?", inactiva);
		long sinFecha = inscripcion(a, nacidoMenor, a.naranjaVerde, null);
		// Dato incoherente a propósito: grado con meses en una disciplina sin sistema de grados.
		long sinGrados = inscripcion(a, a.pilates, nacidoMenor, a.naranjaVerde, hoy.minusYears(1));
		job.recalcularOrganizacion(a.org);
		assertFalse(apto(inactiva));
		assertFalse(apto(sinFecha));
		assertFalse(apto(sinGrados));
	}

	@Test
	void segundaPasada_noMarcaNadaMas_yCuentaLasMarcadas() {
		Escuela c = escuela("it-apto-c");
		long uno = inscripcion(c, nacidoMenor, c.naranjaVerde, hoy.minusMonths(5));
		long dos = inscripcion(c, nacidoAdulto, c.naranja, hoy.minusMonths(6));
		inscripcion(c, nacidoMenor, c.naranjaVerde, hoy.minusMonths(1));

		AptoExamenPorTiempoService.Resultado primera = servicio.marcarAptosPorTiempo(c.org);
		assertEquals(3, primera.candidatas());
		assertEquals(2, primera.marcadas());
		assertTrue(apto(uno));
		assertTrue(apto(dos));

		AptoExamenPorTiempoService.Resultado segunda = servicio.marcarAptosPorTiempo(c.org);
		assertEquals(1, segunda.candidatas());
		assertEquals(0, segunda.marcadas());
	}

	// ------------------------------------------------------------------ organizaciones

	@Test
	void cadaOrganizacionSoloLaSuya() {
		long deA = inscripcion(a, nacidoMenor, a.naranjaVerde, hoy.minusMonths(5));
		long deB = inscripcion(b, nacidoMenor, b.naranjaVerde, hoy.minusMonths(5));

		job.recalcularOrganizacion(a.org);
		assertTrue(apto(deA));
		assertFalse(apto(deB), "Ejecutar para A no toca B");

		job.recalcularOrganizacion(b.org);
		assertTrue(apto(deB));
	}

	/**
	 * La tarea programada pasa por cada organización que le da el ejecutor, con la suya fijada. Ejecutor falso con solo
	 * escuelas de este test: el real recorrería todas las del contenedor compartido y tocaría datos de otras clases.
	 */
	@Test
	void laTareaProgramada_recorreLasOrganizacionesDelEjecutor_yNoOtras() {
		Escuela d = escuela("it-apto-d");
		Escuela f = escuela("it-apto-f");
		Escuela control = escuela("it-apto-control");
		long deD = inscripcion(d, nacidoMenor, d.naranjaVerde, hoy.minusMonths(5));
		long deF = inscripcion(f, nacidoAdulto, f.naranja, hoy.minusMonths(6));
		long deControl = inscripcion(control, nacidoMenor, control.naranjaVerde, hoy.minusMonths(5));
		List<Long> vistas = new ArrayList<>();
		EjecutorPorOrganizacion soloDelTest = new EjecutorPorOrganizacion(null, null) {
			@Override
			public int paraCadaOrganizacionActiva(String tarea, Consumer<Long> accion) {
				for (Long id : List.of(d.org, f.org)) {
					TenantContext.ejecutarCon(id, () -> {
						vistas.add(TenantContext.get());
						accion.accept(id);
					});
				}
				return 2;
			}
		};

		new AptoExamenPorTiempoJob(servicio, soloDelTest).ejecutarRecalculoApto();

		assertEquals(List.of(d.org, f.org), vistas);
		assertTrue(apto(deD));
		assertTrue(apto(deF));
		assertFalse(apto(deControl), "Una organización que el ejecutor no da no se toca");
		assertNull(TenantContext.get());
	}

	// ------------------------------------------------------------------ escritura condicional

	@Test
	void laEscritura_noPisaUnCambioDeGradoODeFechaHechoEntreMedias() {
		LocalDate leida = hoy.minusMonths(5);
		long ad = inscripcion(a, nacidoMenor, a.naranjaVerde, leida);

		// Grado cambiado entre la lectura y la escritura (p. ej. un pase): 0 filas.
		jdbc.update("UPDATE alumno_deporte SET grado_id = ?, fecha_grado = ? WHERE id = ?", a.rojo, Date.valueOf(hoy), ad);
		assertEquals(0, marcar(a.org, ad, a.naranjaVerde, leida));
		assertFalse(apto(ad));

		// Solo la fecha de grado cambiada: 0 filas.
		jdbc.update("UPDATE alumno_deporte SET grado_id = ?, fecha_grado = ? WHERE id = ?", a.naranjaVerde,
				Date.valueOf(hoy), ad);
		assertEquals(0, marcar(a.org, ad, a.naranjaVerde, leida));
		assertFalse(apto(ad));

		// Otra organización con el mismo id: 0 filas.
		jdbc.update("UPDATE alumno_deporte SET fecha_grado = ? WHERE id = ?", Date.valueOf(leida), ad);
		assertEquals(0, marcar(b.org, ad, a.naranjaVerde, leida));
		assertFalse(apto(ad));

		// Lo leído sigue igual: 1 fila; ya apto: 0 filas.
		assertEquals(1, marcar(a.org, ad, a.naranjaVerde, leida));
		assertTrue(apto(ad));
		assertEquals(0, marcar(a.org, ad, a.naranjaVerde, leida));
	}

	// ------------------------------------------------------------------ apto quitado a mano (V32_11)

	@Test
	void quitarAMano_marcaElIndicador_yLaTareaNoVuelveAPonerlo() {
		Escuela x = escuela("it-apto-quitado");
		long ad = inscripcion(x, nacidoMenor, x.naranjaVerde, hoy.minusMonths(5));
		jdbc.update("UPDATE alumno_deporte SET apto_para_examen = TRUE WHERE id = ?", ad);

		transacciones.escribir(x.org, () -> alumnoDeportes.actualizarAptoParaExamen(alumnoDe(ad), "TAEKWONDO", false));
		assertFalse(apto(ad));
		assertTrue(quitado(ad));

		AptoExamenPorTiempoService.Resultado r = servicio.marcarAptosPorTiempo(x.org);
		assertEquals(0, r.candidatas(), "quitado a mano: ni siquiera es candidata");
		assertEquals(0, r.marcadas());
		assertFalse(apto(ad), "cumple los meses, pero lo quitó una persona");
	}

	@Test
	void bajarRallasDesde10_marcaElIndicador_yLaTareaNoVuelveAPonerlo() {
		long ad = inscripcion(a, nacidoMenor, a.naranjaVerde, hoy.minusMonths(5));
		jdbc.update("UPDATE alumno_deporte SET apto_para_examen = TRUE, medias_rallas = 10 WHERE id = ?", ad);

		assertEquals(1, transacciones.escribir(a.org,
				() -> inscripciones.quitarDesdeCompletas(ad, a.org, a.naranjaVerde, -1)));
		assertEquals(9, medias(ad), "las medias bajan como antes");
		assertFalse(apto(ad));
		assertTrue(quitado(ad));

		job.recalcularOrganizacion(a.org);
		assertFalse(apto(ad));
		assertEquals(9, medias(ad));
	}

	@Test
	void bajarRallasDesde10_conElGradoCambiado_noTocaNada() {
		long ad = inscripcion(a, nacidoMenor, a.naranjaVerde, hoy.minusMonths(5));
		jdbc.update("UPDATE alumno_deporte SET apto_para_examen = TRUE, medias_rallas = 10 WHERE id = ?", ad);
		assertEquals(0, transacciones.escribir(a.org,
				() -> inscripciones.quitarDesdeCompletas(ad, a.org, a.naranja, -1)));
		assertTrue(apto(ad));
		assertFalse(quitado(ad));
		assertEquals(10, medias(ad));
	}

	@Test
	void cambioDeGradoTrasQuitarlo_limpiaElIndicador_yConLosMesesDelNuevoLaTareaLoPone() {
		long ad = inscripcion(a, nacidoMenor, a.naranjaVerde, hoy.minusMonths(5));
		long alumno = alumnoDe(ad);
		transacciones.escribir(a.org, () -> alumnoDeportes.actualizarAptoParaExamen(alumno, "TAEKWONDO", false));
		assertTrue(quitado(ad));

		transacciones.escribir(a.org, () -> alumnoDeportes.actualizarGradoPorCodigo(alumno, "TAEKWONDO", "NARANJA"));
		assertFalse(quitado(ad), "el cambio de grado limpia el indicador");
		assertFalse(apto(ad), "grado nuevo de hoy: aún no");

		job.recalcularOrganizacion(a.org);
		assertFalse(apto(ad));

		// Pasan los 4 meses de menores en NARANJA.
		jdbc.update("UPDATE alumno_deporte SET fecha_grado = ? WHERE id = ?", Date.valueOf(hoy.minusMonths(5)), ad);
		job.recalcularOrganizacion(a.org);
		assertTrue(apto(ad));
		assertFalse(quitado(ad));
	}

	@Test
	void cambioAlMismoGradoTrasQuitarlo_noEsUnCambio_conservaElIndicador_yLaTareaNoLoPone() {
		long ad = inscripcion(a, nacidoMenor, a.naranjaVerde, hoy.minusMonths(5));
		long alumno = alumnoDe(ad);
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 6 WHERE id = ?", ad);
		transacciones.escribir(a.org, () -> alumnoDeportes.actualizarAptoParaExamen(alumno, "TAEKWONDO", false));
		assertTrue(quitado(ad));

		// Mismo grado (NARANJA_VERDE): la fecha se reinicia, pero no cambia el grado, así que el indicador se queda.
		transacciones.escribir(a.org,
				() -> alumnoDeportes.actualizarGradoPorCodigo(alumno, "TAEKWONDO", "NARANJA_VERDE"));
		assertTrue(quitado(ad), "mismo grado: no limpia el indicador");
		assertFalse(apto(ad));
		assertEquals(6, medias(ad), "mismo grado: las rayas tampoco se tocan");

		// Aunque pasen los meses, la tarea sigue sin ponerlo hasta un cambio real de grado.
		jdbc.update("UPDATE alumno_deporte SET fecha_grado = ? WHERE id = ?", Date.valueOf(hoy.minusMonths(5)), ad);
		job.recalcularOrganizacion(a.org);
		assertFalse(apto(ad));
		assertTrue(quitado(ad));
	}

	@Test
	void aptoPuestoAManoOPorRallasTrasQuitarlo_limpiaElIndicador() {
		long aMano = inscripcion(a, nacidoMenor, a.naranjaVerde, hoy.minusMonths(1));
		transacciones.escribir(a.org, () -> alumnoDeportes.actualizarAptoParaExamen(alumnoDe(aMano), "TAEKWONDO", false));
		assertTrue(quitado(aMano));
		transacciones.escribir(a.org, () -> alumnoDeportes.actualizarAptoParaExamen(alumnoDe(aMano), "TAEKWONDO", true));
		assertTrue(apto(aMano));
		assertFalse(quitado(aMano));

		long porRallas = inscripcion(a, nacidoMenor, a.naranjaVerde, hoy.minusMonths(1));
		jdbc.update("UPDATE alumno_deporte SET apto_para_examen = TRUE, medias_rallas = 10 WHERE id = ?", porRallas);
		assertEquals(1, transacciones.escribir(a.org,
				() -> inscripciones.quitarDesdeCompletas(porRallas, a.org, a.naranjaVerde, -1)));
		assertTrue(quitado(porRallas));
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 10 WHERE id = ?", porRallas);
		assertEquals(1, transacciones.escribir(a.org,
				() -> inscripciones.marcarAptoConRallasCompletas(porRallas, a.org, a.naranjaVerde)));
		assertTrue(apto(porRallas));
		assertFalse(quitado(porRallas));
		assertEquals(10, medias(porRallas));
	}

	@Test
	void cambioDeFechaDeGrado_conElIndicador_sigueSinApto_ySinElRecalculaComoAntes() {
		long quitada = inscripcion(a, nacidoMenor, a.naranjaVerde, hoy.minusMonths(1));
		long alumnoQuitada = alumnoDe(quitada);
		transacciones.escribir(a.org, () -> alumnoDeportes.actualizarAptoParaExamen(alumnoQuitada, "TAEKWONDO", false));
		transacciones.escribir(a.org, () -> alumnoDeportes.actualizarFechaGrado(alumnoQuitada, "TAEKWONDO",
				Date.valueOf(hoy.minusMonths(5))));
		assertFalse(apto(quitada), "cumple los meses con la fecha nueva, pero lo quitó una persona");
		assertTrue(quitado(quitada), "la fecha no limpia el indicador");

		long normal = inscripcion(a, nacidoMenor, a.naranjaVerde, hoy.minusMonths(1));
		long alumnoNormal = alumnoDe(normal);
		transacciones.escribir(a.org, () -> alumnoDeportes.actualizarFechaGrado(alumnoNormal, "TAEKWONDO",
				Date.valueOf(hoy.minusMonths(5))));
		assertTrue(apto(normal));
		transacciones.escribir(a.org,
				() -> alumnoDeportes.actualizarFechaGrado(alumnoNormal, "TAEKWONDO", Date.valueOf(hoy)));
		assertFalse(apto(normal), "como antes: la fecha nueva recalcula y quita el apto");
		assertFalse(quitado(normal), "recalcular no es una persona quitándolo");
	}

	@Test
	void laEscritura_noPisaUnaRetiradaHechaEntreLaLecturaYLaEscritura() {
		LocalDate leida = hoy.minusMonths(5);
		long ad = inscripcion(a, nacidoMenor, a.naranjaVerde, leida);
		jdbc.update("UPDATE alumno_deporte SET apto_quitado_a_mano = TRUE WHERE id = ?", ad);
		assertEquals(0, marcar(a.org, ad, a.naranjaVerde, leida));
		assertFalse(apto(ad));
		jdbc.update("UPDATE alumno_deporte SET apto_quitado_a_mano = FALSE WHERE id = ?", ad);
		assertEquals(1, marcar(a.org, ad, a.naranjaVerde, leida));
		assertTrue(apto(ad));
	}

	// ------------------------------------------------------------------ rallas, PUM y DAN (decisión del 29/11)
	// Sin persona, el apto solo se pone si además de cumplir el tiempo: nunca en PUM ni DAN; con rallas activas (y grado
	// que las lleva), solo con las 10 medias; sin rallas, basta el tiempo.

	@Test
	void conRallasActivas_tiempoCumplido_conNueveMediasNo_yConDiezSi() {
		Escuela r = escuela("it-apto-rallas");
		rallas(r, true);
		long nueve = inscripcion(r, nacidoMenor, r.naranjaVerde, hoy.minusMonths(5));
		long diez = inscripcion(r, nacidoMenor, r.naranjaVerde, hoy.minusMonths(5));
		long diezSinTiempo = inscripcion(r, nacidoMenor, r.naranjaVerde, hoy.minusMonths(1));
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 9 WHERE id = ?", nueve);
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 10 WHERE id IN (?, ?)", diez, diezSinTiempo);

		AptoExamenPorTiempoService.Resultado res = servicio.marcarAptosPorTiempo(r.org);
		assertEquals(3, res.candidatas());
		assertEquals(1, res.marcadas());
		assertFalse(apto(nueve), "9 medias: el tiempo no basta");
		assertEquals(9, medias(nueve));
		assertFalse(quitado(nueve));
		assertTrue(apto(diez));
		assertEquals(10, medias(diez), "las medias no se tocan");
		assertFalse(apto(diezSinTiempo), "10 medias sin el tiempo: no");
	}

	@Test
	void conRallasInactivas_bastaElTiempo_aunqueNoTengaMedias() {
		Escuela r = escuela("it-apto-sin-rallas");
		rallas(r, false);
		long ad = inscripcion(r, nacidoMenor, r.naranjaVerde, hoy.minusMonths(5));
		assertEquals(1, servicio.marcarAptosPorTiempo(r.org).marcadas());
		assertTrue(apto(ad));
		assertEquals(0, medias(ad));
	}

	@Test
	void pumYDan_conElTiempoCumplido_nuncaAutomatico_conRallasActivasOInactivas() {
		Escuela p = escuela("it-apto-pum-dan");
		long pum = inscripcion(p, nacidoMenor, p.pum, hoy.minusMonths(30));
		long dan = inscripcion(p, nacidoAdulto, p.dan, hoy.minusMonths(30));
		long danConDiez = inscripcion(p, nacidoAdulto, p.dan, hoy.minusMonths(30));
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 10 WHERE id = ?", danConDiez);
		long control = inscripcion(p, nacidoMenor, p.naranjaVerde, hoy.minusMonths(5));

		AptoExamenPorTiempoService.Resultado sinRallas = servicio.marcarAptosPorTiempo(p.org);
		assertEquals(4, sinRallas.candidatas());
		assertEquals(1, sinRallas.marcadas());
		assertTrue(apto(control), "control: grado de color sin rayas, basta el tiempo");
		assertFalse(apto(pum), "1º PUM sin rayas");
		assertFalse(apto(dan), "1º DAN sin rayas");
		assertFalse(apto(danConDiez), "1º DAN sin rayas, con 10 medias guardadas");

		rallas(p, true);
		AptoExamenPorTiempoService.Resultado conRallas = servicio.marcarAptosPorTiempo(p.org);
		assertEquals(3, conRallas.candidatas());
		assertEquals(0, conRallas.marcadas());
		assertFalse(apto(pum), "1º PUM con rayas");
		assertFalse(apto(dan), "1º DAN con rayas");
		assertFalse(apto(danConDiez), "1º DAN con rayas y 10 medias");
		assertFalse(quitado(pum));
	}

	@Test
	void laEscritura_noPisaUnaBajadaDeMediasNiUnCambioDeRallasHechoEntreMedias() {
		Escuela g = escuela("it-apto-guarda-rallas");
		rallas(g, true);
		LocalDate leida = hoy.minusMonths(5);

		// Leída con 10 medias; baja a 9 antes de escribir: 0 filas. Vuelve a 10: 1 fila.
		long ad = inscripcion(g, nacidoMenor, g.naranjaVerde, leida);
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 9 WHERE id = ?", ad);
		assertEquals(0, marcar(g.org, ad, g.naranjaVerde, leida));
		assertFalse(apto(ad));
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 10 WHERE id = ?", ad);
		assertEquals(1, marcar(g.org, ad, g.naranjaVerde, leida));
		assertTrue(apto(ad));

		// Leída con las rallas apagadas (bastaba el tiempo) y encendidas antes de escribir, con 9 medias: 0 filas.
		long otra = inscripcion(g, nacidoMenor, g.naranjaVerde, leida);
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 9 WHERE id = ?", otra);
		assertEquals(0, marcar(g.org, otra, g.naranjaVerde, leida));
		assertFalse(apto(otra));
		rallas(g, false);
		assertEquals(1, marcar(g.org, otra, g.naranjaVerde, leida));
		assertTrue(apto(otra));
	}

	@Test
	void laEscritura_nuncaPoneAptoEnPumODan_niSiElGradoPasaASerloEntreMedias() {
		Escuela g = escuela("it-apto-guarda-pum");
		LocalDate leida = hoy.minusMonths(30);
		long pum = inscripcion(g, nacidoMenor, g.pum, leida);
		long dan = inscripcion(g, nacidoAdulto, g.dan, leida);
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 10 WHERE id IN (?, ?)", pum, dan);
		assertEquals(0, marcar(g.org, pum, g.pum, leida), "PUM sin rayas");
		assertEquals(0, marcar(g.org, dan, g.dan, leida), "DAN sin rayas");
		rallas(g, true);
		assertEquals(0, marcar(g.org, pum, g.pum, leida), "PUM con rayas y 10 medias");
		assertEquals(0, marcar(g.org, dan, g.dan, leida), "DAN con rayas y 10 medias");
		assertFalse(apto(pum));
		assertFalse(apto(dan));
		rallas(g, false);

		// El código del grado cambia en el catálogo entre la lectura y la escritura (en minúsculas o no): 0 filas.
		LocalDate leidaRojo = hoy.minusMonths(13);
		long rojo = inscripcion(g, nacidoAdulto, g.rojo, leidaRojo);
		jdbc.update("UPDATE grado SET codigo = 'rojo_negro_9_pum' WHERE id = ?", g.rojo);
		assertEquals(0, marcar(g.org, rojo, g.rojo, leidaRojo));
		jdbc.update("UPDATE grado SET codigo = 'NEGRO_9_DAN' WHERE id = ?", g.rojo);
		assertEquals(0, marcar(g.org, rojo, g.rojo, leidaRojo));
		assertFalse(apto(rojo));
		jdbc.update("UPDATE grado SET codigo = 'ROJO' WHERE id = ?", g.rojo);
		assertEquals(1, marcar(g.org, rojo, g.rojo, leidaRojo));
		assertTrue(apto(rojo));
	}

	@Test
	void cambioDeFechaDeGrado_aplicaLaMismaRegla_sinQuitarElAptoPuestoAMano() {
		Escuela f = escuela("it-apto-fecha");
		// 1º PUM sin rallas: la fecha nueva cumple el tiempo, pero el apto no se pone solo.
		long pum = inscripcion(f, nacidoMenor, f.pum, hoy.minusMonths(1));
		long alumnoPum = alumnoDe(pum);
		fechaGrado(f, alumnoPum, hoy.minusMonths(30));
		assertFalse(apto(pum));
		// Puesto a mano: otra fecha que cumple el tiempo no lo quita.
		transacciones.escribir(f.org, () -> alumnoDeportes.actualizarAptoParaExamen(alumnoPum, "TAEKWONDO", true));
		fechaGrado(f, alumnoPum, hoy.minusMonths(31));
		assertTrue(apto(pum), "no quita el apto puesto por una persona");
		// Una fecha sin el tiempo lo quita, como siempre.
		fechaGrado(f, alumnoPum, hoy);
		assertFalse(apto(pum));
		assertFalse(quitado(pum), "recalcular no es una persona quitándolo");

		// Rallas activas: el tiempo con 9 medias no lo pone; con 10, sí.
		rallas(f, true);
		long nv = inscripcion(f, nacidoMenor, f.naranjaVerde, hoy.minusMonths(1));
		long alumnoNv = alumnoDe(nv);
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 9 WHERE id = ?", nv);
		fechaGrado(f, alumnoNv, hoy.minusMonths(5));
		assertFalse(apto(nv), "9 medias");
		jdbc.update("UPDATE alumno_deporte SET medias_rallas = 10 WHERE id = ?", nv);
		fechaGrado(f, alumnoNv, hoy.minusMonths(6));
		assertTrue(apto(nv), "10 medias y el tiempo");
		assertEquals(10, medias(nv));
	}

	@Test
	void cambioDeGrado_aDanConElTiempoCumplido_noArrastraElApto_niLoPoneSolo() {
		Escuela c = escuela("it-apto-grado");
		long ad = inscripcion(c, nacidoMenor, c.naranjaVerde, hoy.minusMonths(5));
		long alumno = alumnoDe(ad);
		jdbc.update("UPDATE alumno_deporte SET apto_para_examen = TRUE WHERE id = ?", ad);
		// DAN de prueba con 0 meses: el tiempo se cumple el mismo día del cambio.
		transacciones.escribir(c.org,
				() -> alumnoDeportes.actualizarGradoPorCodigo(alumno, "TAEKWONDO", "PRUEBA_CERO_DAN"));
		assertFalse(apto(ad), "en DAN el apto lo pone una persona");

		// Control: grado de color con 0 meses, sin rallas: sí, como antes.
		transacciones.escribir(c.org, () -> alumnoDeportes.actualizarGradoPorCodigo(alumno, "TAEKWONDO", "CERO_MESES"));
		assertTrue(apto(ad));
	}

	// ------------------------------------------------------------------ datos

	private void rallas(Escuela x, boolean activas) {
		jdbc.update("UPDATE disciplina SET rallas_activas = ? WHERE id = ?", activas, x.taekwondo);
	}

	private void fechaGrado(Escuela x, long alumno, LocalDate fecha) {
		transacciones.escribir(x.org,
				() -> alumnoDeportes.actualizarFechaGrado(alumno, "TAEKWONDO", Date.valueOf(fecha)));
	}

	private boolean quitado(long id) {
		return Boolean.TRUE.equals(
				jdbc.queryForObject("SELECT apto_quitado_a_mano FROM alumno_deporte WHERE id = ?", Boolean.class, id));
	}

	private long alumnoDe(long alumnoDeporte) {
		return jdbc.queryForObject("SELECT alumno_id FROM alumno_deporte WHERE id = ?", Long.class, alumnoDeporte);
	}

	private int marcar(long org, long id, long grado, LocalDate fecha) {
		return transacciones.escribir(org, () -> inscripciones.marcarAptoPorTiempo(id, org, grado, fecha));
	}

	private boolean apto(long id) {
		return Boolean.TRUE.equals(
				jdbc.queryForObject("SELECT apto_para_examen FROM alumno_deporte WHERE id = ?", Boolean.class, id));
	}

	private int medias(long id) {
		return jdbc.queryForObject("SELECT medias_rallas FROM alumno_deporte WHERE id = ?", Integer.class, id);
	}

	private long inscripcion(Escuela x, LocalDate nacimiento, long grado, LocalDate fechaGrado) {
		return inscripcion(x, x.taekwondo, nacimiento, grado, fechaGrado);
	}

	/** Alumno activo nuevo de la escuela con una inscripción activa, no apta, en esa disciplina y grado. */
	private long inscripcion(Escuela x, long disciplina, LocalDate nacimiento, long grado, LocalDate fechaGrado) {
		long expediente = jdbc.queryForObject("SELECT COALESCE(MAX(numero_expediente), 70000) + 1 FROM alumno",
				Long.class);
		jdbc.update("""
				INSERT INTO alumno (activo, apellidos, autorizacion_web, direccion, fecha_nacimiento, nombre,
				  numero_expediente, telefono, tiene_derecho_examen, organizacion_id, sede_principal_id)
				VALUES (TRUE, 'PRUEBA', 1, 'Calle 1', ?, 'APTO TIEMPO', ?, '600000000', 0, ?, NULL)""",
				Date.valueOf(nacimiento), expediente, x.org);
		long alumno = jdbc.queryForObject("SELECT id FROM alumno WHERE numero_expediente = ? AND organizacion_id = ?",
				Long.class, expediente, x.org);
		jdbc.update("""
				INSERT INTO alumno_deporte (activo, apto_para_examen, alumno_id, competidor, principal, tiene_licencia,
				  organizacion_id, fecha_alta, fecha_alta_inicial, disciplina_id, grado_id, fecha_grado)
				VALUES (TRUE, FALSE, ?, 0, 1, 0, ?, '2023-09-01', '2023-09-01', ?, ?, ?)""", alumno, x.org, disciplina,
				grado, fechaGrado == null ? null : Date.valueOf(fechaGrado));
		return jdbc.queryForObject("SELECT id FROM alumno_deporte WHERE alumno_id = ? AND disciplina_id = ?", Long.class,
				alumno, disciplina);
	}

	/** Escuela con TAEKWONDO (edad adulta 14) y su sistema de grados, y PILATES sin grados. */
	private Escuela escuela(String prefijo) {
		Escuela x = new Escuela();
		String slug = prefijo + "-" + UUID.randomUUID().toString().substring(0, 8);
		jdbc.update("INSERT INTO organizacion (slug, nombre) VALUES (?, 'Escuela IT apto por tiempo')", slug);
		x.org = jdbc.queryForObject("SELECT id FROM organizacion WHERE slug = ?", Long.class, slug);
		jdbc.update("INSERT INTO sistema_grados (organizacion_id, nombre, plantilla_origen) VALUES (?, 'Sistema IT apto', NULL)",
				x.org);
		long sistema = jdbc.queryForObject("SELECT MAX(id) FROM sistema_grados WHERE organizacion_id = ?", Long.class,
				x.org);
		// Vínculo con el molde (NOT NULL desde V32_20): SIN_MESES, CERO_MESES y PRUEBA_CERO_DAN no están en el molde y se
		// enlazan a grados de taekwondo que este sistema no usa.
		jdbc.update("""
				INSERT INTO grado (organizacion_id, sistema_grados_id, codigo, nombre, orden, aplica_a,
				  meses_minimos_menor, meses_minimos_adulto, deporte_grado_id)
				VALUES (?, ?, 'NARANJA', 'Naranja IT', 1, 'TODOS', 4, 6,
				         (SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'NARANJA')),
				       (?, ?, 'NARANJA_VERDE', 'Naranja-verde IT', 2, 'MENORES', 4, NULL,
				         (SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'NARANJA_VERDE')),
				       (?, ?, 'ROJO', 'Rojo IT', 3, 'TODOS', 12, 12,
				         (SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'ROJO')),
				       (?, ?, 'SIN_MESES', 'Sin meses IT', 4, 'TODOS', NULL, NULL,
				         (SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'VERDE')),
				       (?, ?, 'ROJO_NEGRO_1_PUM', '1º PUM IT', 5, 'TODOS', 24, 24,
				         (SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'ROJO_NEGRO_1_PUM')),
				       (?, ?, 'NEGRO_1_DAN', '1º DAN IT', 6, 'TODOS', 24, 24,
				         (SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'NEGRO_1_DAN')),
				       (?, ?, 'CERO_MESES', 'Cero meses IT', 7, 'TODOS', 0, 0,
				         (SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'VERDE_AZUL')),
				       (?, ?, 'PRUEBA_CERO_DAN', 'DAN cero meses IT', 8, 'TODOS', 0, 0,
				         (SELECT dg.id FROM deporte_grado dg JOIN deporte p ON p.id = dg.deporte_id WHERE p.codigo = 'TAEKWONDO' AND dg.codigo = 'NEGRO_2_DAN'))""",
				x.org, sistema, x.org, sistema, x.org, sistema, x.org, sistema, x.org, sistema, x.org, sistema, x.org,
				sistema, x.org, sistema);
		jdbc.update("""
				INSERT INTO disciplina (organizacion_id, codigo, nombre, sistema_grados_id, edad_adulto, orden, deporte_id)
				VALUES (?, 'TAEKWONDO', 'Taekwondo IT', ?, 14, 1, (SELECT id FROM deporte WHERE codigo = 'TAEKWONDO')), (?, 'PILATES', 'Pilates IT', NULL, 14, 2, (SELECT id FROM deporte WHERE codigo = 'PILATES'))""",
				x.org, sistema, x.org);
		x.taekwondo = jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ? AND codigo = 'TAEKWONDO'",
				Long.class, x.org);
		x.pilates = jdbc.queryForObject("SELECT id FROM disciplina WHERE organizacion_id = ? AND codigo = 'PILATES'",
				Long.class, x.org);
		x.naranja = grado(sistema, "NARANJA");
		x.naranjaVerde = grado(sistema, "NARANJA_VERDE");
		x.rojo = grado(sistema, "ROJO");
		x.sinMeses = grado(sistema, "SIN_MESES");
		x.pum = grado(sistema, "ROJO_NEGRO_1_PUM");
		x.dan = grado(sistema, "NEGRO_1_DAN");
		return x;
	}

	private long grado(long sistema, String codigo) {
		return jdbc.queryForObject("SELECT id FROM grado WHERE sistema_grados_id = ? AND codigo = ?", Long.class, sistema,
				codigo);
	}

	static final class Escuela {
		long org, taekwondo, pilates, naranja, naranjaVerde, rojo, sinMeses, pum, dan;
	}
}
