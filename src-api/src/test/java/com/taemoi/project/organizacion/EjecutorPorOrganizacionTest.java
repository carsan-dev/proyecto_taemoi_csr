package com.taemoi.project.organizacion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.taemoi.project.repositories.OrganizacionRepository;

/**
 * {@link EjecutorPorOrganizacion#paraCadaOrganizacion}: recorre TODAS las organizaciones (también las desactivadas),
 * cada una con la suya fijada; el fallo de una no impide las demás y el hilo queda sin organización al terminar.
 */
class EjecutorPorOrganizacionTest {

	private final OrganizacionRepository organizaciones = mock(OrganizacionRepository.class);
	private final EjecutorPorOrganizacion ejecutor = new EjecutorPorOrganizacion(organizaciones,
			new ResolutorOrganizacion(1L));

	@Test
	void todas_cadaUnaConLaSuya_sinPararPorUnFallo() {
		when(organizaciones.idsDeTodas()).thenReturn(List.of(1L, 5L, 9L));
		List<Long> vistas = new ArrayList<>();

		int correctas = ejecutor.paraCadaOrganizacion("prueba", id -> {
			vistas.add(TenantContext.get());
			if (id == 5L) {
				throw new IllegalStateException("fallo de la 5");
			}
		});

		assertThat(vistas).containsExactly(1L, 5L, 9L);
		assertThat(correctas).isEqualTo(2);
		assertThat(TenantContext.get()).isNull();
		verify(organizaciones, never()).findByActivaTrueOrderByIdAsc();
	}
}
