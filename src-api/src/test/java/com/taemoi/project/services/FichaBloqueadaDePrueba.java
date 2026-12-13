package com.taemoi.project.services;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.Optional;

import com.taemoi.project.entities.Alumno;
import com.taemoi.project.repositories.AlumnoRepository;

/** El repositorio simulado devuelve la ficha como {@link FichaBloqueada}: bloqueada, sin anonimizar y releída. */
public final class FichaBloqueadaDePrueba {

	private FichaBloqueadaDePrueba() {
	}

	public static void es(AlumnoRepository alumnos, Long id, Alumno ficha) {
		AlumnoRepository.EstadoSedeAlumno estado = mock(AlumnoRepository.EstadoSedeAlumno.class);
		when(alumnos.bloquearEstadoDeSede(id)).thenReturn(Optional.of(estado));
		when(alumnos.releerBloqueado(id)).thenReturn(Optional.of(ficha));
	}
}
