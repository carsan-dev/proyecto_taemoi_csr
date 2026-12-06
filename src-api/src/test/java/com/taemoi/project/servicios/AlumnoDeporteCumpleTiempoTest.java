package com.taemoi.project.servicios;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import java.util.function.Function;
import java.util.function.Predicate;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria;
import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.services.AlumnoDeporteService;
import com.taemoi.project.services.CatalogoDisciplinasService;
import com.taemoi.project.services.impl.AlumnoDeporteServiceImpl;

/**
 * {@code esAptoParaExamen} sigue dando lo mismo tras extraer la regla a {@code cumpleTiempoEnGrado}: cada caso
 * lleva fijado el resultado de la regla anterior, y las dos entradas (y el evaluador con memoria) coinciden. Meses de
 * Taekwondo de Taemoi: NARANJA, menor 4 y adulto 6; ROJO_NEGRO_3_PUM, sin meses; PILATES, sin grados. Desde la
 * decisión del 29/11, {@code esAptoParaExamen} añade la regla del apto automático (PUM, DAN y rallas): sus casos van
 * al final; en los de {@code comprobar} (sin rallas, sin PUM ni DAN con meses) los tres siguen coincidiendo.
 */
class AlumnoDeporteCumpleTiempoTest {

	private final CatalogoTaemoiEnMemoria catalogo = new CatalogoTaemoiEnMemoria();
	private final AlumnoDeporteServiceImpl servicio = new AlumnoDeporteServiceImpl();

	@BeforeEach
	void montar() {
		ReflectionTestUtils.setField(servicio, "catalogo", catalogo.catalogo());
		ReflectionTestUtils.setField(servicio, "progresion", catalogo.progresion());
	}

	@Test
	void adultoConElPlazoCumplidoEsApto() {
		comprobar(true, inscripcion("TAEKWONDO", "NARANJA", 1990, hoy().minusMonths(6)));
	}

	@Test
	void adultoUnDiaAntesDeCumplirNoLoEs() {
		comprobar(false, inscripcion("TAEKWONDO", "NARANJA", 1990, hoy().minusMonths(6).plusDays(1)));
	}

	@Test
	void menorConLosMesesDelMenor() {
		int menor = LocalDate.now().getYear() - 10;
		comprobar(true, inscripcion("TAEKWONDO", "NARANJA", menor, hoy().minusMonths(4)));
		comprobar(false, inscripcion("TAEKWONDO", "NARANJA", menor, hoy().minusMonths(4).plusDays(1)));
	}

	@Test
	void mismaFechaAdultoNoYMenorSi() {
		LocalDate cincoMeses = hoy().minusMonths(5);
		comprobar(false, inscripcion("TAEKWONDO", "NARANJA", 1990, cincoMeses));
		comprobar(true, inscripcion("TAEKWONDO", "NARANJA", LocalDate.now().getYear() - 10, cincoMeses));
	}

	@Test
	void gradoSinMesesNuncaCumple() {
		comprobar(false,
				inscripcion("TAEKWONDO", "ROJO_NEGRO_3_PUM", LocalDate.now().getYear() - 10, hoy().minusYears(20)));
	}

	@Test
	void sinGradoOSinFechaNuncaCumple() {
		comprobar(false, inscripcion("TAEKWONDO", null, 1990, hoy().minusYears(5)));
		comprobar(false, inscripcion("TAEKWONDO", "NARANJA", 1990, null));
	}

	@Test
	void disciplinaSinGradosNuncaCumple() {
		comprobar(false, inscripcion("PILATES", null, 1990, hoy().minusYears(5)));
	}

	@Test
	void elEvaluadorUsadoVariasVecesDaLoMismoQueCadaLlamadaSuelta() {
		Predicate<AlumnoDeporte> evaluador = servicio.evaluadorCumpleTiempoEnGrado();
		AlumnoDeporte uno = inscripcion("TAEKWONDO", "NARANJA", 1990, hoy().minusMonths(7));
		AlumnoDeporte otro = inscripcion("TAEKWONDO", "NARANJA", 1990, hoy().minusMonths(2));
		for (int i = 0; i < 3; i++) {
			assertEquals(true, evaluador.test(uno));
			assertEquals(false, evaluador.test(otro));
		}
	}

	@Test
	void elEvaluadorConsultaEdadAdultoUnaVezPorDisciplinaYSuResultadoNoCambia() {
		CatalogoDisciplinasService espia = spy(catalogo.catalogo());
		ReflectionTestUtils.setField(servicio, "catalogo", espia);
		int menor = LocalDate.now().getYear() - 10;
		AlumnoDeporte adulto = inscripcion("TAEKWONDO", "NARANJA", 1990, hoy().minusMonths(6));
		AlumnoDeporte adultoAun = inscripcion("TAEKWONDO", "NARANJA", 1990, hoy().minusMonths(2));
		AlumnoDeporte joven = inscripcion("TAEKWONDO", "NARANJA", menor, hoy().minusMonths(4));
		AlumnoDeporte kick = inscripcion("KICKBOXING", "NARANJA", 1990, hoy().minusYears(5));
		Predicate<AlumnoDeporte> evaluador = servicio.evaluadorCumpleTiempoEnGrado();
		for (int i = 0; i < 3; i++) {
			assertEquals(true, evaluador.test(adulto));
			assertEquals(false, evaluador.test(adultoAun));
			assertEquals(true, evaluador.test(joven));
			evaluador.test(kick);
		}
		verify(espia, times(1)).obtenerEdadAdulto("TAEKWONDO");
		verify(espia, times(1)).obtenerEdadAdulto("KICKBOXING");
	}

	// ------------------------------------------------------------------ tiempo en el grado (área de familias, H5)
	// La misma regla que «cumple tiempo», con los meses que faltan: vacío donde «cumple tiempo» da false sin poder
	// medir (sin grados, sin grado, sin fecha, grado sin meses).

	@Test
	void tiempoEnGrado_cumplido_ceroMeses() {
		AlumnoDeporte ad = inscripcion("TAEKWONDO", "NARANJA", 1990, hoy().minusMonths(6));
		assertEquals(new AlumnoDeporteService.TiempoEnGrado(true, 0), tiempo(ad));
		AlumnoDeporte pasado = inscripcion("TAEKWONDO", "NARANJA", 1990, hoy().minusYears(3));
		assertEquals(new AlumnoDeporteService.TiempoEnGrado(true, 0), tiempo(pasado));
	}

	@Test
	void tiempoEnGrado_faltan_mesesRedondeadosHaciaArriba() {
		// Adulto, 6 meses: con 2 meses hechos faltan 4; un día antes de cumplir, 1.
		assertEquals(new AlumnoDeporteService.TiempoEnGrado(false, 4),
				tiempo(inscripcion("TAEKWONDO", "NARANJA", 1990, hoy().minusMonths(2))));
		assertEquals(new AlumnoDeporteService.TiempoEnGrado(false, 1),
				tiempo(inscripcion("TAEKWONDO", "NARANJA", 1990, hoy().minusMonths(6).plusDays(1))));
		assertEquals(new AlumnoDeporteService.TiempoEnGrado(false, 6),
				tiempo(inscripcion("TAEKWONDO", "NARANJA", 1990, hoy())));
		// Menor: 4 meses.
		int menor = LocalDate.now().getYear() - 10;
		assertEquals(new AlumnoDeporteService.TiempoEnGrado(false, 3),
				tiempo(inscripcion("TAEKWONDO", "NARANJA", menor, hoy().minusMonths(1))));
	}

	@Test
	void tiempoEnGrado_sinPoderMedir_vacio() {
		assertEquals(Optional.empty(), servicio.evaluadorTiempoEnGrado()
				.apply(inscripcion("TAEKWONDO", "ROJO_NEGRO_3_PUM", 1990, hoy().minusYears(20))));
		assertEquals(Optional.empty(), servicio.evaluadorTiempoEnGrado()
				.apply(inscripcion("TAEKWONDO", null, 1990, hoy().minusYears(5))));
		assertEquals(Optional.empty(), servicio.evaluadorTiempoEnGrado()
				.apply(inscripcion("TAEKWONDO", "NARANJA", 1990, null)));
		assertEquals(Optional.empty(), servicio.evaluadorTiempoEnGrado()
				.apply(inscripcion("PILATES", null, 1990, hoy().minusYears(5))));
	}

	@Test
	void tiempoEnGrado_yCumpleTiempo_danLoMismo() {
		int menor = LocalDate.now().getYear() - 10;
		List<AlumnoDeporte> casos = List.of(
				inscripcion("TAEKWONDO", "NARANJA", 1990, hoy().minusMonths(6)),
				inscripcion("TAEKWONDO", "NARANJA", 1990, hoy().minusMonths(6).plusDays(1)),
				inscripcion("TAEKWONDO", "NARANJA", menor, hoy().minusMonths(4)),
				inscripcion("TAEKWONDO", "NARANJA", menor, hoy().minusMonths(4).plusDays(1)),
				inscripcion("TAEKWONDO", "ROJO_NEGRO_3_PUM", menor, hoy().minusYears(20)),
				inscripcion("TAEKWONDO", "ROJO_NEGRO_1_PUM", menor, hoy().minusMonths(30)),
				inscripcion("TAEKWONDO", null, 1990, hoy().minusYears(5)),
				inscripcion("PILATES", null, 1990, hoy().minusYears(5)));
		Function<AlumnoDeporte, Optional<AlumnoDeporteService.TiempoEnGrado>> tiempo = servicio.evaluadorTiempoEnGrado();
		Predicate<AlumnoDeporte> cumple = servicio.evaluadorCumpleTiempoEnGrado();
		for (AlumnoDeporte ad : casos) {
			Optional<AlumnoDeporteService.TiempoEnGrado> t = tiempo.apply(ad);
			assertEquals(cumple.test(ad), t.map(AlumnoDeporteService.TiempoEnGrado::cumple).orElse(false));
			t.ifPresent(x -> assertEquals(x.cumple(), x.mesesQueFaltan() == 0, x.toString()));
		}
	}

	private AlumnoDeporteService.TiempoEnGrado tiempo(AlumnoDeporte ad) {
		return servicio.evaluadorTiempoEnGrado().apply(ad).orElseThrow();
	}

	// ------------------------------------------------------------------ apto automático (decisión del 29/11)
	// esAptoParaExamen es lo que pondría el apto sin una persona (alta, cambio de grado o de fecha); «cumple el tiempo»
	// sigue midiendo solo el tiempo.

	@Test
	void pumYDanConElTiempoCumplido_cumplenElTiempo_peroNoSonAptosAutomaticos() {
		int menor = LocalDate.now().getYear() - 10;
		AlumnoDeporte pum = inscripcion("TAEKWONDO", "ROJO_NEGRO_1_PUM", menor, hoy().minusMonths(30));
		AlumnoDeporte dan = inscripcion("TAEKWONDO", "NEGRO_1_DAN", 1990, hoy().minusMonths(30));
		for (AlumnoDeporte ad : new AlumnoDeporte[] { pum, dan }) {
			assertTrue(servicio.cumpleTiempoEnGrado(ad), ad.getGrado().getCodigo());
			assertFalse(servicio.esAptoParaExamen(ad), ad.getGrado().getCodigo() + " sin rallas");
			ad.getDisciplina().setRallasActivas(true);
			ad.reflejarMediasRallas(10);
			assertTrue(servicio.cumpleTiempoEnGrado(ad), ad.getGrado().getCodigo());
			assertFalse(servicio.esAptoParaExamen(ad), ad.getGrado().getCodigo() + " con rallas y 10 medias");
			ad.getDisciplina().setRallasActivas(false);
		}
	}

	@Test
	void conRallasActivas_elTiempoNoBasta_hacenFaltaLasDiezMedias() {
		AlumnoDeporte ad = inscripcion("TAEKWONDO", "NARANJA", 1990, hoy().minusMonths(7));
		ad.getDisciplina().setRallasActivas(true);
		ad.reflejarMediasRallas(9);
		assertTrue(servicio.cumpleTiempoEnGrado(ad), "cumple el tiempo no mira las rallas");
		assertFalse(servicio.esAptoParaExamen(ad), "9 medias");
		ad.reflejarMediasRallas(10);
		assertTrue(servicio.esAptoParaExamen(ad), "10 medias y el tiempo");

		AlumnoDeporte sinTiempo = inscripcion("TAEKWONDO", "NARANJA", 1990, hoy().minusMonths(2));
		sinTiempo.reflejarMediasRallas(10);
		assertFalse(servicio.esAptoParaExamen(sinTiempo), "10 medias sin el tiempo");
	}

	@Test
	void sinRallas_bastaElTiempo_aunqueNoTengaMedias() {
		AlumnoDeporte ad = inscripcion("TAEKWONDO", "NARANJA", 1990, hoy().minusMonths(7));
		ad.getDisciplina().setRallasActivas(false);
		ad.reflejarMediasRallas(0);
		assertTrue(servicio.esAptoParaExamen(ad));
	}

	private void comprobar(boolean esperado, AlumnoDeporte ad) {
		assertEquals(esperado, servicio.esAptoParaExamen(ad), "esAptoParaExamen");
		assertEquals(esperado, servicio.cumpleTiempoEnGrado(ad), "cumpleTiempoEnGrado");
		assertEquals(esperado, servicio.evaluadorCumpleTiempoEnGrado().test(ad), "evaluador");
	}

	private static LocalDate hoy() {
		return LocalDate.now();
	}

	private AlumnoDeporte inscripcion(String disciplina, String grado, int anioNacimiento, LocalDate fechaGrado) {
		Alumno alumno = new Alumno();
		alumno.setFechaNacimiento(java.sql.Date.valueOf(LocalDate.of(anioNacimiento, 1, 1)));
		AlumnoDeporte ad = new AlumnoDeporte();
		ad.setAlumno(alumno);
		ad.setDisciplina(catalogo.disciplina(disciplina));
		if (grado != null) {
			ad.setGrado(catalogo.grado(disciplina, grado));
		}
		if (fechaGrado != null) {
			ad.setFechaGrado(Date.from(fechaGrado.atTime(12, 0).atZone(ZoneId.systemDefault()).toInstant()));
		}
		return ad;
	}
}
