package com.taemoi.project.services;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import org.springframework.stereotype.Service;

import com.taemoi.project.dtos.response.TipoGrupoDTO;
import com.taemoi.project.entities.Disciplina;
import com.taemoi.project.repositories.DisciplinaRepository;

/**
 * Tipos de grupo de la escuela activa (decisión P-6, todas las escuelas): cada disciplina activa en su orden y, si
 * permite competición, «X Competición» justo detrás. Una sola fuente para el panel (Grupos y el alta de turno), el
 * conteo y la lista de alumnos por tipo y la validación del tipo al crear un turno con grupo.
 */
@Service
public class TiposGrupoService {

	static final String COMPETICION = " Competición";

	private final DisciplinaRepository disciplinaRepository;

	public TiposGrupoService(DisciplinaRepository disciplinaRepository) {
		this.disciplinaRepository = disciplinaRepository;
	}

	public List<TipoGrupoDTO> opciones() {
		List<TipoGrupoDTO> opciones = new ArrayList<>();
		for (Disciplina disciplina : disciplinaRepository.findByActivaTrueOrderByOrdenAscIdAsc()) {
			opciones.add(new TipoGrupoDTO(disciplina.getNombre(), disciplina.getCodigo(), false));
			if (Boolean.TRUE.equals(disciplina.getPermiteCompeticion())) {
				opciones.add(new TipoGrupoDTO(disciplina.getNombre() + COMPETICION, disciplina.getCodigo(), true));
			}
		}
		return opciones;
	}

	/** La opción de la escuela con ese texto, sin distinguir mayúsculas ni espacios de los extremos. */
	public Optional<TipoGrupoDTO> buscar(String tipo) {
		if (tipo == null || tipo.isBlank()) {
			return Optional.empty();
		}
		String buscado = tipo.trim();
		return opciones().stream().filter(o -> o.nombre().equalsIgnoreCase(buscado)).findFirst();
	}
}
