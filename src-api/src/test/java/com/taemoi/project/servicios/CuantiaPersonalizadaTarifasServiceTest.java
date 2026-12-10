package com.taemoi.project.servicios;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.entities.RolFamiliar;
import com.taemoi.project.entities.Tarifa;
import com.taemoi.project.repositories.TarifaRepository;
import com.taemoi.project.services.impl.TarifasServiceImpl;

/**
 * d597: cómo escribe {@link TarifasServiceImpl} la marca {@code cuantia_personalizada} de una inscripción. Asignar o
 * cambiar la tarifa pone su precio y FALSE; la misma tarifa no toca nada; la cuantía a mano se marca si no es el precio
 * con el rol; el rol nuevo vuelve a decidirla solo si cambia el precio; sin cambios, la marca se queda. Sin base de datos.
 */
class CuantiaPersonalizadaTarifasServiceTest {

	private final TarifaRepository repositorio = mock(TarifaRepository.class);
	private final TarifasServiceImpl tarifas = new TarifasServiceImpl(repositorio);
	private final Tarifa cuota = tarifa(1L, "CUOTA", "45.00", null, null, true);
	private final Tarifa otra = tarifa(2L, "OTRA", "38.00", null, null, true);
	private final Tarifa padresHijos = tarifa(3L, "PH", "0.00", "28.00", "26.00", true);
	private final Tarifa sinPrecio = tarifa(4L, "SIN_PRECIO", null, null, null, true);

	@Test
	void esCuantiaPersonalizada_laRegla() {
		assertFalse(tarifas.esCuantiaPersonalizada(null, null, 45.0), "sin tarifa");
		assertFalse(tarifas.esCuantiaPersonalizada(cuota, null, null), "sin cuantía");
		assertFalse(tarifas.esCuantiaPersonalizada(cuota, null, 45.0));
		assertFalse(tarifas.esCuantiaPersonalizada(cuota, RolFamiliar.PADRE, 45.004), "redondeada a 2 decimales");
		assertTrue(tarifas.esCuantiaPersonalizada(cuota, null, 45.005), "45,005 redondea a 45,01");
		assertTrue(tarifas.esCuantiaPersonalizada(cuota, null, 40.0));
		assertFalse(tarifas.esCuantiaPersonalizada(padresHijos, RolFamiliar.HIJA, 26.0));
		assertTrue(tarifas.esCuantiaPersonalizada(padresHijos, RolFamiliar.MADRE, 26.0));
		assertFalse(tarifas.esCuantiaPersonalizada(padresHijos, RolFamiliar.NINGUNO, 0.0));
		assertTrue(tarifas.esCuantiaPersonalizada(sinPrecio, null, 30.0), "sin importe: no puede venir de la tarifa");
	}

	@Test
	void asignarTarifa_nuevaOCambio_ponSuPrecioYNoPersonalizada() {
		when(repositorio.findByCodigo("PH")).thenReturn(Optional.of(padresHijos));
		when(repositorio.findByCodigo("OTRA")).thenReturn(Optional.of(otra));
		AlumnoDeporte ad = new AlumnoDeporte();
		ad.setCuantiaTarifa(20.0);
		ad.setCuantiaPersonalizada(true);

		tarifas.asignarTarifa(ad, "PH", RolFamiliar.HIJO);
		assertEquals(26.0, ad.getCuantiaTarifa());
		assertEquals(Boolean.FALSE, ad.getCuantiaPersonalizada());

		ad.setCuantiaPersonalizada(true);
		tarifas.asignarTarifa(ad, "OTRA", null);
		assertEquals(38.0, ad.getCuantiaTarifa());
		assertEquals(Boolean.FALSE, ad.getCuantiaPersonalizada());
	}

	@Test
	void asignarTarifa_laMisma_noTocaNiCuantiaNiMarca_aunqueHayaCambiadoSuPrecio() {
		when(repositorio.findByCodigo("CUOTA")).thenReturn(Optional.of(cuota));
		AlumnoDeporte ad = inscripcion(cuota, 40.0, null, true);
		tarifas.asignarTarifa(ad, "CUOTA");
		assertEquals(40.0, ad.getCuantiaTarifa());
		assertEquals(Boolean.TRUE, ad.getCuantiaPersonalizada());

		AlumnoDeporte desfasada = inscripcion(cuota, 42.0, null, false);
		tarifas.asignarTarifa(desfasada, "CUOTA");
		assertEquals(42.0, desfasada.getCuantiaTarifa());
		assertEquals(Boolean.FALSE, desfasada.getCuantiaPersonalizada());
	}

	@Test
	void asignarTarifa_noAsignable_noTocaNada() {
		when(repositorio.findByCodigo("SIN_PRECIO")).thenReturn(Optional.of(sinPrecio));
		AlumnoDeporte ad = inscripcion(cuota, 40.0, null, true);
		assertThrows(IllegalArgumentException.class, () -> tarifas.asignarTarifa(ad, "SIN_PRECIO"));
		assertEquals(cuota, ad.getTarifa());
		assertEquals(40.0, ad.getCuantiaTarifa());
		assertEquals(Boolean.TRUE, ad.getCuantiaPersonalizada());
	}

	@Test
	void asignarTarifa_sinCodigo_quitaLaTarifa_conservaLaCuantia_yNoPersonalizada() {
		AlumnoDeporte ad = inscripcion(cuota, 40.0, null, true);
		tarifas.asignarTarifa(ad, null);
		assertNull(ad.getTarifa());
		assertEquals(40.0, ad.getCuantiaTarifa());
		assertEquals(Boolean.FALSE, ad.getCuantiaPersonalizada());
	}

	@Test
	void fijarCuantia_cambia_seDecideConSuTarifaYRol_laMisma_noTocaLaMarca() {
		AlumnoDeporte ad = inscripcion(padresHijos, 26.0, RolFamiliar.HIJO, false);
		tarifas.fijarCuantia(ad, 20.0);
		assertEquals(20.0, ad.getCuantiaTarifa());
		assertEquals(Boolean.TRUE, ad.getCuantiaPersonalizada());
		tarifas.fijarCuantia(ad, 26.0);
		assertEquals(Boolean.FALSE, ad.getCuantiaPersonalizada());
		tarifas.fijarCuantia(ad, null);
		assertNull(ad.getCuantiaTarifa());
		assertEquals(Boolean.FALSE, ad.getCuantiaPersonalizada());

		// La misma cuantía tras subir el precio de la tarifa: la marca se queda como estaba.
		AlumnoDeporte desfasada = inscripcion(padresHijos, 25.0, RolFamiliar.HIJO, false);
		tarifas.fijarCuantia(desfasada, 25.0);
		assertEquals(Boolean.FALSE, desfasada.getCuantiaPersonalizada());
		AlumnoDeporte marcada = inscripcion(padresHijos, 26.0, RolFamiliar.HIJO, true);
		tarifas.fijarCuantia(marcada, 26.0);
		assertEquals(Boolean.TRUE, marcada.getCuantiaPersonalizada());
	}

	@Test
	void cambiarRolFamiliar_otroRol_vuelveADecidir_elMismo_noToca() {
		AlumnoDeporte ad = inscripcion(padresHijos, 26.0, RolFamiliar.NINGUNO, true);
		tarifas.cambiarRolFamiliar(ad, RolFamiliar.HIJA);
		assertEquals(RolFamiliar.HIJA, ad.getRolFamiliar());
		assertEquals(26.0, ad.getCuantiaTarifa(), "la cuantía no cambia");
		assertEquals(Boolean.FALSE, ad.getCuantiaPersonalizada());
		tarifas.cambiarRolFamiliar(ad, RolFamiliar.PADRE);
		assertEquals(Boolean.TRUE, ad.getCuantiaPersonalizada());

		AlumnoDeporte desfasada = inscripcion(padresHijos, 25.0, RolFamiliar.HIJO, false);
		tarifas.cambiarRolFamiliar(desfasada, RolFamiliar.HIJO);
		assertEquals(Boolean.FALSE, desfasada.getCuantiaPersonalizada());
	}

	@Test
	void cambiarRolFamiliar_tarifaSinPrecioPorRol_noTocaLaMarca_aunqueHayaSubidoSuPrecio() {
		// La tarifa subió de 45 a 55: el alumno conserva 45 sin marca (cobra el precio de la sede). Cambiar solo el rol
		// no cambia el precio de la tarifa, así que la marca no se recalcula (si no, pasaría a cobrar sus 45).
		Tarifa subida = tarifa(5L, "SUBIDA", "55.00", null, null, true);
		AlumnoDeporte ad = inscripcion(subida, 45.0, RolFamiliar.NINGUNO, false);
		tarifas.cambiarRolFamiliar(ad, RolFamiliar.HIJO);
		assertEquals(RolFamiliar.HIJO, ad.getRolFamiliar());
		assertEquals(Boolean.FALSE, ad.getCuantiaPersonalizada());

		AlumnoDeporte marcada = inscripcion(cuota, 45.0, RolFamiliar.NINGUNO, true);
		tarifas.cambiarRolFamiliar(marcada, RolFamiliar.PADRE);
		assertEquals(Boolean.TRUE, marcada.getCuantiaPersonalizada(), "una marca puesta tampoco se quita");
	}

	@Test
	void cambiarRolFamiliar_padresHijos_elPrecioDelRolCambia_recalculaLaMarca() {
		AlumnoDeporte ad = inscripcion(padresHijos, 26.0, RolFamiliar.HIJO, false);
		tarifas.cambiarRolFamiliar(ad, RolFamiliar.MADRE);
		assertEquals(Boolean.TRUE, ad.getCuantiaPersonalizada(), "26 no es el precio de adulto (28)");

		AlumnoDeporte adulto = inscripcion(padresHijos, 26.0, RolFamiliar.PADRE, true);
		tarifas.cambiarRolFamiliar(adulto, RolFamiliar.HIJA);
		assertEquals(Boolean.FALSE, adulto.getCuantiaPersonalizada(), "26 es el precio de menor");

		// Mismo precio entre roles de menor: no se recalcula.
		AlumnoDeporte menor = inscripcion(padresHijos, 26.0, RolFamiliar.HIJO, true);
		tarifas.cambiarRolFamiliar(menor, RolFamiliar.HIJA);
		assertEquals(Boolean.TRUE, menor.getCuantiaPersonalizada());
	}

	private static AlumnoDeporte inscripcion(Tarifa tarifa, Double cuantia, RolFamiliar rol, boolean personalizada) {
		AlumnoDeporte ad = new AlumnoDeporte();
		ad.setTarifa(tarifa);
		ad.setCuantiaTarifa(cuantia);
		ad.setRolFamiliar(rol);
		ad.setCuantiaPersonalizada(personalizada);
		return ad;
	}

	private static Tarifa tarifa(Long id, String codigo, String importe, String adulto, String menor, boolean activa) {
		Tarifa t = new Tarifa();
		ReflectionTestUtils.setField(t, "id", id);
		t.setCodigo(codigo);
		t.setNombre(codigo);
		t.setImporte(importe == null ? null : new BigDecimal(importe));
		t.setImporteAdulto(adulto == null ? null : new BigDecimal(adulto));
		t.setImporteMenor(menor == null ? null : new BigDecimal(menor));
		t.setActiva(activa);
		return t;
	}
}
