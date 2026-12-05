package com.taemoi.project.servicios;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.LocalDate;

import org.junit.jupiter.api.Test;

import com.taemoi.project.services.PlazoGrado;

/**
 * Meses que faltan para cumplir el plazo del grado (área de familias, H5): meses naturales redondeados hacia arriba,
 * 0 exactamente cuando {@link PlazoGrado#cumplido} es cierto.
 */
class PlazoGradoMesesQueFaltanTest {

	private static final LocalDate HOY = LocalDate.of(2026, 12, 5);

	@Test
	void cumplidoElMismoDiaODespues_cero() {
		assertEquals(0, PlazoGrado.mesesQueFaltan(LocalDate.of(2026, 6, 5), 6, HOY));
		assertEquals(0, PlazoGrado.mesesQueFaltan(LocalDate.of(2020, 1, 1), 6, HOY));
	}

	@Test
	void faltaUnDia_unMes() {
		assertEquals(1, PlazoGrado.mesesQueFaltan(LocalDate.of(2026, 6, 6), 6, HOY));
	}

	@Test
	void mesesJustos_yParciales_haciaArriba() {
		assertEquals(2, PlazoGrado.mesesQueFaltan(LocalDate.of(2026, 8, 5), 6, HOY), "cumple el 5/2/2027");
		assertEquals(3, PlazoGrado.mesesQueFaltan(LocalDate.of(2026, 8, 6), 6, HOY), "cumple el 6/2/2027");
		assertEquals(6, PlazoGrado.mesesQueFaltan(HOY, 6, HOY));
	}

	@Test
	void finDeMes() {
		// 31/8 + 6 meses = 28/2/2027; desde el 31/12/2026 faltan 2 meses (31/12 + 2 = 28/2).
		assertEquals(2, PlazoGrado.mesesQueFaltan(LocalDate.of(2026, 8, 31), 6, LocalDate.of(2026, 12, 31)));
	}

	@Test
	void ceroSiYSoloSiCumplido() {
		for (int dias = -400; dias <= 400; dias += 7) {
			LocalDate fecha = HOY.plusDays(dias);
			assertEquals(PlazoGrado.cumplido(fecha, 4, HOY), PlazoGrado.mesesQueFaltan(fecha, 4, HOY) == 0,
					fecha.toString());
		}
	}

	@Test
	void sinPlazoDefinido_noSePuedeCalcular() {
		assertThrows(IllegalArgumentException.class, () -> PlazoGrado.mesesQueFaltan(HOY, Long.MAX_VALUE, HOY));
	}
}
