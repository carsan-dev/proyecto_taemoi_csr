package com.taemoi.project.servicios;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Date;
import java.util.function.Predicate;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria;
import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.services.CatalogoDisciplinasService;
import com.taemoi.project.services.impl.AlumnoDeporteServiceImpl;

/**
 * {@code esAptoParaExamen} sigue dando lo mismo tras extraer la regla a {@code cumpleTiempoEnGrado}: cada caso
 * lleva fijado el resultado de la regla anterior, y las dos entradas (y el evaluador con memoria) coinciden. Meses de
 * Taekwondo de Taemoi: NARANJA, menor 4 y adulto 6; ROJO_NEGRO_3_PUM, sin meses; PILATES, sin grados.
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
