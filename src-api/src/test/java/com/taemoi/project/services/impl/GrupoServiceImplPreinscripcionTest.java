package com.taemoi.project.services.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.mockito.ArgumentMatchers.anyCollection;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.taemoi.project.legado.Deporte;
import com.taemoi.project.entities.EstadoPreinscripcion;
import com.taemoi.project.entities.Grupo;
import com.taemoi.project.entities.Turno;
import com.taemoi.project.exceptions.GlobalExceptionHandler;
import com.taemoi.project.repositories.AlumnoDeporteRepository;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.AlumnoRepository.RecuentoAlumnos;
import com.taemoi.project.repositories.ClaseAsistenciaRepository;
import com.taemoi.project.repositories.GrupoRepository;
import com.taemoi.project.repositories.PreinscripcionRepository;
import com.taemoi.project.repositories.TurnoRepository;

@ExtendWith(MockitoExtension.class)
class GrupoServiceImplPreinscripcionTest {
	@Mock GrupoRepository grupoRepository;
	@Mock TurnoRepository turnoRepository;
	@Mock AlumnoRepository alumnoRepository;
	@Mock AlumnoDeporteRepository alumnoDeporteRepository;
	@Mock PreinscripcionRepository preinscripciones;
	@Mock ClaseAsistenciaRepository clasesAsistencia;
	@InjectMocks GrupoServiceImpl service;

	private static final Set<EstadoPreinscripcion> ACTIVAS = Set.of(EstadoPreinscripcion.PENDIENTE,
			EstadoPreinscripcion.EN_LISTA_ESPERA);
	private static final Set<EstadoPreinscripcion> ANTIGUAS = Set.of(EstadoPreinscripcion.FINALIZADA,
			EstadoPreinscripcion.CANCELADA);

	@Test
	void bloqueaDesvincularTurnoConPreinscripcionesActivas() {
		Grupo grupo = grupo(7L);
		Turno turno = turno(11L, grupo);
		grupo.getTurnos().add(turno);
		when(grupoRepository.findById(7L)).thenReturn(Optional.of(grupo));
		when(turnoRepository.findByIdForUpdate(11L)).thenReturn(Optional.of(turno));
		when(preinscripciones.countActivasByTurnoId(org.mockito.ArgumentMatchers.eq(11L), anyCollection()))
				.thenReturn(1L);

		IllegalStateException error = assertThrows(IllegalStateException.class,
				() -> service.eliminarTurnoDeGrupo(7L, 11L));

		assertTrue(error.getMessage().contains("preinscripciones activas"));
		assertEquals(grupo, turno.getGrupo());
		assertEquals(List.of(turno), grupo.getTurnos());
		verify(grupoRepository, never()).save(grupo);
	}

	@Test
	void permiteDesvincularTurnoSinPreinscripcionesActivas() {
		Grupo grupo = grupo(7L);
		Turno turno = turno(11L, grupo);
		grupo.getTurnos().add(turno);
		when(grupoRepository.findById(7L)).thenReturn(Optional.of(grupo));
		when(turnoRepository.findByIdForUpdate(11L)).thenReturn(Optional.of(turno));

		service.eliminarTurnoDeGrupo(7L, 11L);

		assertNull(turno.getGrupo());
		assertTrue(grupo.getTurnos().isEmpty());
		verify(grupoRepository).save(grupo);
	}

	@Test
	void bloqueaEliminarGrupoConTurnoUsadoPorPreinscripcionActiva() {
		grupoConTurno();
		when(preinscripciones.contarDelGrupo(7L, ACTIVAS)).thenReturn(1L);

		noSeElimina("No se puede eliminar el grupo porque existen preinscripciones activas asociadas.");
		// El recuento del grupo ya cubre sus turnos: no se pregunta turno a turno, que daría el texto de modificarlo.
		verify(preinscripciones, never()).countActivasByTurnoId(eq(11L), anyCollection());
	}

	@Test
	void bloqueaEliminarGrupoConPreinscripcionActivaSoloPorElGrupo() {
		grupoConTurno();
		when(preinscripciones.contarDelGrupo(7L, ACTIVAS)).thenReturn(1L);

		noSeElimina("No se puede eliminar el grupo porque existen preinscripciones activas asociadas.");
	}

	@Test
	void bloqueaEliminarGrupoConPreinscripcionesAntiguas() {
		grupoConTurno();
		when(preinscripciones.contarDelGrupo(7L, ACTIVAS)).thenReturn(0L);
		when(preinscripciones.contarDelGrupo(7L, ANTIGUAS)).thenReturn(3L);

		noSeElimina("No se puede eliminar el grupo porque aparece en 3 preinscripciones antiguas. Se conserva para no perder "
				+ "ese historial.");
	}

	@Test
	void bloqueaEliminarGrupoConAlumnos() {
		grupoConTurno();
		RecuentoAlumnos alumnos = alumnos(3, 2);
		when(alumnoRepository.contarDelGrupo(7L)).thenReturn(alumnos);

		noSeElimina("No se puede eliminar el grupo porque tiene 3 alumnos (1 de baja), en el grupo o en sus turnos. "
				+ "Quítalos antes de eliminarlo.");
	}

	@Test
	void noEliminaElGrupoSiSusTurnosCambiaronMientrasLosBloqueaba() {
		grupoConTurno();
		when(turnoRepository.findIdsDelGrupo(7L)).thenReturn(List.of(11L), List.of(11L, 12L));

		noSeElimina(GlobalExceptionHandler.MENSAJE_CONCURRENCIA);
	}

	/** Las preinscripciones y la asistencia toman el turno y después el grupo: al revés se interbloquearían. */
	@Test
	void eliminaElGrupoLibre_bloqueandoAntesLosTurnosQueElGrupo() {
		Grupo grupo = grupoConTurno();
		RecuentoAlumnos ninguno = alumnos(0, 0);
		when(alumnoRepository.contarDelGrupo(7L)).thenReturn(ninguno);

		service.eliminarGrupo(7L, null);

		InOrder orden = inOrder(turnoRepository, grupoRepository, preinscripciones, alumnoRepository,
				clasesAsistencia);
		orden.verify(turnoRepository).findAllByIdForUpdate(List.of(11L));
		orden.verify(grupoRepository).findByIdForUpdate(7L);
		orden.verify(preinscripciones).contarDelGrupo(7L, ACTIVAS);
		orden.verify(alumnoRepository).contarDelGrupo(7L);
		orden.verify(clasesAsistencia).countByGrupoId(7L);
		orden.verify(turnoRepository).delete(any(Turno.class));
		orden.verify(grupoRepository).delete(grupo);
	}

	@Test
	void eliminaUnGrupoSinTurnos_sinPedirBloqueosDeTurnos() {
		Grupo grupo = grupo(7L);
		when(turnoRepository.findIdsDelGrupo(7L)).thenReturn(List.of());
		when(grupoRepository.findByIdForUpdate(7L)).thenReturn(Optional.of(grupo));
		RecuentoAlumnos ninguno = alumnos(0, 0);
		when(alumnoRepository.contarDelGrupo(7L)).thenReturn(ninguno);

		service.eliminarGrupo(7L, null);

		verify(turnoRepository, never()).findAllByIdForUpdate(anyList());
		verify(grupoRepository).delete(grupo);
	}

	private Grupo grupoConTurno() {
		Grupo grupo = grupo(7L);
		when(turnoRepository.findIdsDelGrupo(7L)).thenReturn(List.of(11L));
		when(turnoRepository.findAllByIdForUpdate(List.of(11L))).thenReturn(List.of(turno(11L, grupo)));
		when(grupoRepository.findByIdForUpdate(7L)).thenReturn(Optional.of(grupo));
		return grupo;
	}

	private void noSeElimina(String mensaje) {
		assertEquals(mensaje, assertThrows(IllegalStateException.class, () -> service.eliminarGrupo(7L, null)).getMessage());
		verify(turnoRepository, never()).delete(any(Turno.class));
		verify(grupoRepository, never()).delete(any(Grupo.class));
	}

	static RecuentoAlumnos alumnos(long total, long activos) {
		return new RecuentoAlumnos() {
			@Override
			public long getTotal() {
				return total;
			}

			@Override
			public long getActivos() {
				return activos;
			}
		};
	}

	@Test
	void bloqueaReasignarTurnoActivoDesdeOtroGrupo() {
		Grupo origen = grupo(1L), destino = grupo(2L);
		Turno turno = turno(11L, origen);
		when(grupoRepository.findById(2L)).thenReturn(Optional.of(destino));
		when(turnoRepository.findByIdForUpdate(11L)).thenReturn(Optional.of(turno));
		when(preinscripciones.countActivasByTurnoId(org.mockito.ArgumentMatchers.eq(11L), anyCollection()))
				.thenReturn(1L);

		assertThrows(IllegalStateException.class, () -> service.agregarTurnoAGrupo(2L, 11L));

		assertEquals(origen, turno.getGrupo());
		assertTrue(destino.getTurnos().isEmpty());
	}

	private Grupo grupo(Long id) {
		Grupo grupo = new Grupo();
		grupo.setId(id);
		grupo.setNombre("Grupo " + id);
		grupo.setDisciplina(com.taemoi.project.catalogo.CatalogoTaemoiEnMemoria.disciplinaTaemoi(Deporte.TAEKWONDO.name()));
		grupo.setTurnos(new ArrayList<>());
		return grupo;
	}

	private Turno turno(Long id, Grupo grupo) {
		Turno turno = new Turno("Lunes", "18:00", "19:00", grupo);
		turno.setId(id);
		return turno;
	}
}
