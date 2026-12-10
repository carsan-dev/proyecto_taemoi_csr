package com.taemoi.project.servicios;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.entities.RolFamiliar;
import com.taemoi.project.entities.Tarifa;
import com.taemoi.project.entities.TarifaSede;
import com.taemoi.project.services.ResolutorCuantiaMensualidad;
import com.taemoi.project.services.TarifasService;
import com.taemoi.project.services.impl.TarifasServiceImpl;

/**
 * d593: el código que lee {@code tarifa.importe} tolera una tarifa sin precio (importe NULL, V32_18): el cálculo da NULL
 * sin fallar, la mensualidad cobra la cuantía de la inscripción y una tarifa sin precio no se puede asignar.
 */
class TarifaSinPrecioNullSafetyTest {

	private final TarifasService tarifas = new TarifasServiceImpl(null);

	@Test
	void calcularImporte_sinPrecio_daNull_conCualquierRol() {
		Tarifa sinPrecio = tarifa(7L, null, null, null);
		for (RolFamiliar rol : new RolFamiliar[] { null, RolFamiliar.NINGUNO, RolFamiliar.PADRE, RolFamiliar.HIJA }) {
			assertNull(tarifas.calcularImporte(sinPrecio, rol), String.valueOf(rol));
		}
		assertFalse(tarifas.requiereRolFamiliar(sinPrecio), "sin importes por rol no pide rol");
	}

	@Test
	void mensualidad_conTarifaSinPrecioYExcepcionDeSede_cobraLaCuantiaDeLaInscripcion() {
		Tarifa sinPrecio = tarifa(7L, null, null, null);
		TarifaSede deLaSede = new TarifaSede();
		deLaSede.setTarifaId(7L);
		deLaSede.setSedeId(3L);
		deLaSede.setImporte(new BigDecimal("20.00"));
		deLaSede.setVigenteDesde(LocalDate.of(2041, 1, 1));
		ResolutorCuantiaMensualidad resolutor = new ResolutorCuantiaMensualidad(List.of(deLaSede), tarifas);

		Alumno alumno = new Alumno();
		alumno.setSedePrincipalId(3L);
		AlumnoDeporte inscripcion = new AlumnoDeporte();
		inscripcion.setAlumno(alumno);
		inscripcion.setTarifa(sinPrecio);
		inscripcion.setCuantiaTarifa(45.0);

		assertEquals(45.0, resolutor.cuantiaMensualidad(inscripcion, YearMonth.of(2041, 5)));
		assertEquals(List.of(), resolutor.personalizadasSuperiores());
	}

	@Test
	void exigirAsignable_sinPrecioODesactivada_rechaza_yConPrecioActivaNo() {
		IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
				() -> tarifas.exigirAsignable(tarifa(1L, null, null, null), RolFamiliar.NINGUNO));
		assertEquals("La tarifa «T» no tiene precio: ponle precio antes de asignarla.", error.getMessage());
		Tarifa apagada = tarifa(2L, new BigDecimal("30.00"), null, null);
		apagada.setActiva(false);
		error = assertThrows(IllegalArgumentException.class, () -> tarifas.exigirAsignable(apagada, null));
		assertEquals("La tarifa «T» está desactivada en esta escuela: actívala antes de asignarla.", error.getMessage());
		Tarifa soloProgenitor = tarifa(3L, null, new BigDecimal("28.00"), null);
		error = assertThrows(IllegalArgumentException.class,
				() -> tarifas.exigirAsignable(soloProgenitor, RolFamiliar.HIJO));
		assertEquals("La tarifa «T» no tiene precio para ese rol familiar: ponle precio antes de asignarla.",
				error.getMessage());
		tarifas.exigirAsignable(soloProgenitor, RolFamiliar.MADRE);
		// Como PADRES_HIJOS de Moiskimdo: importe general 0,00 y por rol; sin rol vale (0,00), como hoy.
		tarifas.exigirAsignable(tarifa(4L, new BigDecimal("0.00"), new BigDecimal("28.00"), new BigDecimal("26.00")),
				null);
	}

	private static Tarifa tarifa(Long id, BigDecimal importe, BigDecimal adulto, BigDecimal menor) {
		Tarifa t = new Tarifa();
		ReflectionTestUtils.setField(t, "id", id);
		t.setCodigo("T" + id);
		t.setNombre("T");
		t.setImporte(importe);
		t.setImporteAdulto(adulto);
		t.setImporteMenor(menor);
		return t;
	}
}
