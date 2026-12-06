package com.taemoi.project.controladores;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;
import java.util.function.Function;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import com.taemoi.project.controllers.AlumnoController;
import com.taemoi.project.dtos.AlumnoDeporteDTO;
import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.services.AlumnoDeporteService;
import com.taemoi.project.services.AlumnoDeporteService.TiempoEnGrado;

/**
 * Tiempo en el grado de {@code GET /api/alumnos/{id}/deportes} (área de familias, H5, arreglos A y B de la revisión
 * A1): se calcula para cualquiera que lea los deportes (sin mirar si es panel o familia) y, si el cálculo falla, los
 * deportes salen igual, sin {@code cumpleTiempo} ni {@code mesesParaCumplirTiempo}.
 */
@ExtendWith(MockitoExtension.class)
class AlumnoControllerDeportesTiempoTest {

	@Mock
	private AlumnoDeporteService alumnoDeporteService;

	@InjectMocks
	private AlumnoController alumnoController;

	@Test
	void calculaElTiempoSiempre_sinPreguntarSiLoLeeElPanel() {
		AlumnoDeporte activa = inscripcion(1L, true);
		AlumnoDeporte deBaja = inscripcion(2L, false);
		when(alumnoDeporteService.obtenerDeportesDelAlumno(7L)).thenReturn(List.of(activa, deBaja));
		when(alumnoDeporteService.evaluadorTiempoEnGrado())
				.thenReturn(ad -> Optional.of(new TiempoEnGrado(false, 3)));

		List<AlumnoDeporteDTO> deportes = ok(alumnoController.obtenerDeportesDelAlumno(7L));

		assertEquals(2, deportes.size());
		assertEquals(Boolean.FALSE, deportes.get(0).getCumpleTiempo());
		assertEquals(3, deportes.get(0).getMesesParaCumplirTiempo());
		assertNull(deportes.get(1).getCumpleTiempo(), "de baja: sin tiempo");
		assertNull(deportes.get(1).getMesesParaCumplirTiempo());
	}

	@Test
	void siElCalculoFallaAMitad_salenLosDeportesSinTiempoEnNinguno() {
		AlumnoDeporte primera = inscripcion(1L, true);
		AlumnoDeporte segunda = inscripcion(2L, true);
		when(alumnoDeporteService.obtenerDeportesDelAlumno(7L)).thenReturn(List.of(primera, segunda));
		Function<AlumnoDeporte, Optional<TiempoEnGrado>> evaluador = ad -> {
			if (ad == segunda) {
				throw new ArithmeticException("integer overflow");
			}
			return Optional.of(new TiempoEnGrado(true, 0));
		};
		when(alumnoDeporteService.evaluadorTiempoEnGrado()).thenReturn(evaluador);

		List<AlumnoDeporteDTO> deportes = ok(alumnoController.obtenerDeportesDelAlumno(7L));

		assertEquals(List.of(1L, 2L), deportes.stream().map(AlumnoDeporteDTO::getId).toList());
		for (AlumnoDeporteDTO d : deportes) {
			assertNull(d.getCumpleTiempo(), "un fallo no deja medio dato");
			assertNull(d.getMesesParaCumplirTiempo());
		}
	}

	@Test
	void siNoSePuedeCrearElEvaluador_salenLosDeportesSinTiempo() {
		when(alumnoDeporteService.obtenerDeportesDelAlumno(7L)).thenReturn(List.of(inscripcion(1L, true)));
		when(alumnoDeporteService.evaluadorTiempoEnGrado()).thenThrow(new IllegalStateException("catálogo"));

		List<AlumnoDeporteDTO> deportes = ok(alumnoController.obtenerDeportesDelAlumno(7L));

		assertEquals(1, deportes.size());
		assertEquals(1L, deportes.get(0).getId());
		assertNull(deportes.get(0).getCumpleTiempo());
		assertNull(deportes.get(0).getMesesParaCumplirTiempo());
	}

	private static List<AlumnoDeporteDTO> ok(ResponseEntity<List<AlumnoDeporteDTO>> respuesta) {
		assertEquals(HttpStatus.OK, respuesta.getStatusCode());
		return respuesta.getBody();
	}

	private static AlumnoDeporte inscripcion(Long id, boolean activa) {
		AlumnoDeporte ad = new AlumnoDeporte();
		ad.setId(id);
		ad.setActivo(activa);
		return ad;
	}
}
