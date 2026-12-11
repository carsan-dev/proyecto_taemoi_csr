package com.taemoi.project.services;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.taemoi.project.dtos.response.TipoGrupoDTO;
import com.taemoi.project.entities.Disciplina;
import com.taemoi.project.repositories.DisciplinaRepository;

/**
 * Decisión P-6: el tipo de grupo sale de las disciplinas activas de la escuela, en su orden, con «X Competición» justo
 * detrás de las que permiten competición.
 */
@ExtendWith(MockitoExtension.class)
class TiposGrupoServiceTest {

	@Mock DisciplinaRepository disciplinas;
	@InjectMocks TiposGrupoService service;

	@Test
	void opciones_cadaDisciplinaActiva_yLaDeCompeticionDetras() {
		when(disciplinas.findByActivaTrueOrderByOrdenAscIdAsc()).thenReturn(List.of(
				disciplina("TAEKWONDO", "Taekwondo", true), disciplina("PILATES", "Pilates", false),
				disciplina("GIMNASIA", "Gimnasia acrobática", null)));

		List<TipoGrupoDTO> opciones = service.opciones();

		assertEquals(List.of(new TipoGrupoDTO("Taekwondo", "TAEKWONDO", false),
				new TipoGrupoDTO("Taekwondo Competición", "TAEKWONDO", true), new TipoGrupoDTO("Pilates", "PILATES", false),
				new TipoGrupoDTO("Gimnasia acrobática", "GIMNASIA", false)), opciones);
	}

	@Test
	void buscar_sinDistinguirMayusculasNiEspacios_devuelveLaOpcionDeLaEscuela() {
		when(disciplinas.findByActivaTrueOrderByOrdenAscIdAsc()).thenReturn(List.of(
				disciplina("DEFENSA_PERSONAL_FEMENINA", "Defensa personal femenina", false),
				disciplina("TAEKWONDO", "Taekwondo", true)));

		assertEquals("Defensa personal femenina",
				service.buscar(" Defensa Personal Femenina ").orElseThrow().nombre());
		assertEquals(new TipoGrupoDTO("Taekwondo Competición", "TAEKWONDO", true),
				service.buscar("taekwondo competición").orElseThrow());
		assertTrue(service.buscar("Taekwondo Infantil").isEmpty());
		assertTrue(service.buscar(null).isEmpty());
	}

	private static Disciplina disciplina(String codigo, String nombre, Boolean competicion) {
		Disciplina d = new Disciplina();
		d.setCodigo(codigo);
		d.setNombre(nombre);
		d.setPermiteCompeticion(competicion);
		return d;
	}
}
