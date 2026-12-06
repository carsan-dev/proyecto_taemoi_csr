package com.taemoi.project.services.impl;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.acceso.GestionPorSede;
import com.taemoi.project.dtos.response.GrupoConAlumnosDTO;
import com.taemoi.project.entities.Grupo;
import com.taemoi.project.repositories.GrupoRepository;

/**
 * «Mostrar plazas en la web» (V32_14) en el alta y la edición de un grupo: el campo de la petición es opcional. En el
 * PUT, sin él (los cuerpos que manda hoy el panel) se conserva el valor; en el alta, sin él, encendido.
 */
@ExtendWith(MockitoExtension.class)
class GrupoServiceImplMostrarPlazasWebTest {

	@Mock GrupoRepository grupoRepository;
	@Mock GestionPorSede gestionPorSede;
	@InjectMocks GrupoServiceImpl service;

	private final ObjectMapper json = new ObjectMapper();

	/** Los dos cuerpos del PUT del panel de hoy («Editar grupo» y «Rango de edad») no traen el campo: llega null. */
	@Test
	void cuerposDelPanel_sinElCampo_lleganANull() throws Exception {
		GrupoConAlumnosDTO editar = json.readValue(
				"{\"nombre\":\"Infantil\",\"rangoEdadMin\":null,\"rangoEdadMax\":null,\"sedeId\":3}",
				GrupoConAlumnosDTO.class);
		GrupoConAlumnosDTO rango = json.readValue(
				"{\"id\":7,\"nombre\":\"Infantil\",\"deporte\":\"TAEKWONDO\",\"rangoEdadMin\":6,\"rangoEdadMax\":12}",
				GrupoConAlumnosDTO.class);
		assertNull(editar.getMostrarPlazasWeb());
		assertNull(rango.getMostrarPlazasWeb());
	}

	@Test
	void put_sinElCampo_conservaApagado() {
		Grupo grupo = grupoApagado();
		when(grupoRepository.findById(7L)).thenReturn(Optional.of(grupo));
		when(grupoRepository.save(grupo)).thenReturn(grupo);

		GrupoConAlumnosDTO respuesta = service.actualizarGrupo(7L, cuerpo(null));

		assertFalse(grupo.isMostrarPlazasWeb());
		assertFalse(respuesta.getMostrarPlazasWeb());
	}

	@Test
	void put_sinElCampo_conservaEncendido() {
		Grupo grupo = grupoApagado();
		grupo.setMostrarPlazasWeb(true);
		when(grupoRepository.findById(7L)).thenReturn(Optional.of(grupo));
		when(grupoRepository.save(grupo)).thenReturn(grupo);

		assertTrue(service.actualizarGrupo(7L, cuerpo(null)).getMostrarPlazasWeb());
		assertTrue(grupo.isMostrarPlazasWeb());
	}

	@Test
	void put_conFalseLoApaga_yConTrueLoEnciende() {
		Grupo grupo = grupoApagado();
		grupo.setMostrarPlazasWeb(true);
		when(grupoRepository.findById(7L)).thenReturn(Optional.of(grupo));
		when(grupoRepository.save(grupo)).thenReturn(grupo);

		assertFalse(service.actualizarGrupo(7L, cuerpo(false)).getMostrarPlazasWeb());
		assertFalse(grupo.isMostrarPlazasWeb());
		assertTrue(service.actualizarGrupo(7L, cuerpo(true)).getMostrarPlazasWeb());
		assertTrue(grupo.isMostrarPlazasWeb());
	}

	@Test
	void alta_sinElCampo_encendida_yConFalse_apagada() {
		when(gestionPorSede.sedeDeAlta(3L, true)).thenReturn(3L);
		when(grupoRepository.save(any(Grupo.class))).thenAnswer(i -> i.getArgument(0));

		GrupoConAlumnosDTO sinCampo = cuerpo(null);
		assertTrue(service.crearGrupo(sinCampo).getMostrarPlazasWeb());

		GrupoConAlumnosDTO apagado = cuerpo(false);
		assertFalse(service.crearGrupo(apagado).getMostrarPlazasWeb());
	}

	@Test
	void entidadNueva_encendidaPorDefecto() {
		assertTrue(new Grupo().isMostrarPlazasWeb());
	}

	private static Grupo grupoApagado() {
		Grupo grupo = new Grupo();
		grupo.setId(7L);
		grupo.setNombre("Infantil");
		grupo.setSedeId(3L);
		grupo.setMostrarPlazasWeb(false);
		return grupo;
	}

	private static GrupoConAlumnosDTO cuerpo(Boolean mostrarPlazasWeb) {
		GrupoConAlumnosDTO dto = new GrupoConAlumnosDTO();
		dto.setNombre("Infantil");
		dto.setSedeId(3L);
		dto.setMostrarPlazasWeb(mostrarPlazasWeb);
		return dto;
	}
}
