package com.taemoi.project.services.impl;


import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.lang.NonNull;
import org.springframework.stereotype.Service;

import com.taemoi.project.acceso.GestionPorSede;
import com.taemoi.project.acceso.PredicadosAlcance;
import com.taemoi.project.dtos.response.AlumnoCortoDTO;
import com.taemoi.project.dtos.response.GrupoConAlumnosDTO;
import com.taemoi.project.dtos.response.GrupoResponseDTO;
import com.taemoi.project.dtos.response.GrupoResumenDTO;
import com.taemoi.project.dtos.response.TipoGrupoDTO;
import com.taemoi.project.dtos.response.TurnoDeGrupoResumenDTO;
import com.taemoi.project.dtos.response.TurnoCortoDTO;
import com.taemoi.project.dtos.response.TurnoDelAlumnoEnGrupoDTO;
import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.entities.EstadoPreinscripcion;
import com.taemoi.project.entities.Grupo;
import com.taemoi.project.entities.Sede;
import com.taemoi.project.entities.Turno;
import com.taemoi.project.exceptions.GlobalExceptionHandler;
import com.taemoi.project.exceptions.alumno.AlumnoNoEncontradoEnGrupoException;
import com.taemoi.project.exceptions.grupo.GrupoNoEncontradoException;
import com.taemoi.project.exceptions.turno.TurnoNoEncontradoException;
import com.taemoi.project.repositories.AlumnoDeporteRepository;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.ClaseAsistenciaRepository;
import com.taemoi.project.repositories.GrupoRepository;
import com.taemoi.project.repositories.PreinscripcionRepository;
import com.taemoi.project.repositories.SedeRepository;
import com.taemoi.project.repositories.TurnoRepository;
import com.taemoi.project.services.FichaBloqueada;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.TiposGrupoService;
import com.taemoi.project.utils.OrdenAlfabetico;

import jakarta.persistence.criteria.JoinType;
import jakarta.transaction.Transactional;

/**
 * Implementación del servicio para operaciones relacionadas con los grupos de
 * alumnos.
 */
@Service
public class GrupoServiceImpl implements GrupoService {

	/** Pieza 9-5: {@code POST /api/grupos} no admite id (ver {@link #crearGrupo}). */
	static final String ALTA_CON_ID = "Un grupo nuevo no lleva id.";

	/** E10-4: nombre ya usado en la sede (409); el hueco es el nombre de la sede. */
	static final String NOMBRE_REPETIDO_EN_SEDE = "Ya hay un grupo con ese nombre en %s. Elige otro nombre.";

	/**
	 * Inyección del repositorio de grupo.
	 */
	@Autowired
	private GrupoRepository grupoRepository;

	/**
	 * Inyección del repositorio de alumno.
	 */
	@Autowired
	private AlumnoRepository alumnoRepository;

	@Autowired
	private AlumnoDeporteRepository alumnoDeporteRepository;

	/**
	 * Inyección del repositorio de turno.
	 */
	@Autowired
	private TurnoRepository turnoRepository;

	@Autowired
	private PreinscripcionRepository preinscripcionRepository;

	@Autowired
	private ClaseAsistenciaRepository claseAsistenciaRepository;

	@Autowired
	private com.taemoi.project.services.CatalogoDisciplinasService catalogoDisciplinas;

	/** Entrega 6: alcance y comprobaciones del responsable de sede (sin efecto para la gestión). */
	@Autowired
	private GestionPorSede gestionPorSede;

	@Autowired
	private SedeRepository sedeRepository;

	@Autowired
	private TiposGrupoService tiposGrupoService;

	private static final Set<EstadoPreinscripcion> ESTADOS_PREINSCRIPCION_ACTIVA =
			Set.of(EstadoPreinscripcion.PENDIENTE, EstadoPreinscripcion.EN_LISTA_ESPERA);

	/**
	 * R2-P4: los grupos sin sus alumnos (responsable de sede: los grupos de sus sedes; gestión: todos), por id. Tres
	 * consultas, sin cargar alumnos: los grupos (con su disciplina), el número de alumnos de todos ellos y sus turnos.
	 */
	@Override
	public List<GrupoResumenDTO> obtenerResumenGrupos() {
		return obtenerResumenGrupos(null);
	}

	@Override
	public List<GrupoResumenDTO> obtenerResumenGrupos(Long sedeId) {
		gestionPorSede.exigirSedeDeFiltro(sedeId);
		Specification<Grupo> alcance = gestionPorSede.restriccion()
				.map(PredicadosAlcance::gruposDeSusSedes)
				.orElseGet(Specification::unrestricted);
		if (sedeId != null) {
			alcance = alcance.and(PredicadosAlcance.gruposEnSedes(Set.of(sedeId)));
		}
		Specification<Grupo> conDisciplina = (raiz, consulta, cb) -> {
			if (!Long.class.equals(consulta.getResultType())) {
				raiz.fetch("disciplina", JoinType.LEFT);
			}
			return null;
		};
		List<Grupo> grupos = grupoRepository.findAll(conDisciplina.and(alcance), Sort.by("id"));
		if (grupos.isEmpty()) {
			return List.of();
		}
		List<Long> ids = grupos.stream().map(Grupo::getId).toList();
		Map<Long, Long> alumnosPorGrupo = new HashMap<>();
		for (Object[] fila : grupoRepository.contarAlumnosPorGrupo(ids)) {
			alumnosPorGrupo.put((Long) fila[0], (Long) fila[1]);
		}
		Map<Long, List<TurnoDeGrupoResumenDTO>> turnosPorGrupo = new HashMap<>();
		for (Object[] fila : turnoRepository.findResumenPorGrupos(ids)) {
			turnosPorGrupo.computeIfAbsent((Long) fila[0], k -> new ArrayList<>()).add(new TurnoDeGrupoResumenDTO(
					(Long) fila[1], (String) fila[2], (String) fila[3], (String) fila[4]));
		}
		// Nombre de la sede de cada grupo (tarjeta de Grupos con varias sedes): una consulta para todas.
		Map<Long, String> nombresSede = new HashMap<>();
		Set<Long> sedes = grupos.stream().map(Grupo::getSedeId).filter(Objects::nonNull)
				.collect(Collectors.toSet());
		if (!sedes.isEmpty()) {
			sedeRepository.findByIdInOrderByIdAsc(sedes).forEach(s -> nombresSede.put(s.getId(), s.getNombre()));
		}
		return grupos.stream()
				.map(g -> new GrupoResumenDTO(g.getId(), g.getNombre(), g.getDeporte(), g.getRangoEdadMin(),
						g.getRangoEdadMax(), alumnosPorGrupo.getOrDefault(g.getId(), 0L),
						turnosPorGrupo.getOrDefault(g.getId(), List.of()), g.isMostrarPlazasWeb(),
						nombresSede.get(g.getSedeId())))
				.toList();
	}

	/**
	 * Obtiene un grupo con sus alumnos por su ID.
	 *
	 * @param id El ID del grupo a obtener.
	 * @return Un Optional que contiene el objeto GrupoConAlumnosDTO si se encuentra
	 *         el grupo; de lo contrario, un Optional vacío.
	 */
	@Override
	public Optional<GrupoConAlumnosDTO> obtenerGrupoConAlumnosPorId(@NonNull Long id) {
		Optional<Grupo> grupoOptional = grupoRepository.findById(id);
		return grupoOptional.map(this::convertirEntidadADTO);
	}

	@Override
	public boolean existeGrupo(@NonNull Long id) {
		return grupoRepository.existsById(id);
	}

	/**
	 * Crea un nuevo grupo.
	 *
	 * @param grupoDTO El objeto GrupoConAlumnosDTO con los datos del nuevo grupo.
	 * @return El objeto GrupoConAlumnosDTO que representa el grupo creado.
	 */
	@Override
	@Transactional
	public GrupoConAlumnosDTO crearGrupo(GrupoConAlumnosDTO grupoDTO) {
		// Pieza 9-5: un alta no lleva id. Con él, save haría merge sobre ese grupo sin pasar por el permiso del PUT.
		if (grupoDTO.getId() != null) {
			throw new IllegalArgumentException(ALTA_CON_ID);
		}
		Grupo grupo = convertirDTOAEntidad(grupoDTO);
		// D6-5: sede del cuerpo (de la escuela; del responsable, una de las suyas; activa, D6-17). Sin sede: la del
		// responsable si tiene una; para la gestión, la única sede activa; con varias, 400 (decisiones 368 y 377).
		grupo.setSedeId(gestionPorSede.sedeDeAlta(grupoDTO.getSedeId(), true));
		// E10-4: nombre repetido en la sede, 409 antes de guardar.
		if (grupoRepository.existsBySedeIdAndNombre(grupo.getSedeId(), grupo.getNombre())) {
			throw nombreRepetidoEn(grupo.getSedeId());
		}
		grupo = grupoRepository.save(grupo);
		return convertirEntidadADTO(grupo);
	}

	/**
	 * Actualiza un grupo existente.
	 *
	 * @param id       El ID del grupo a actualizar.
	 * @param grupoDTO El objeto GrupoConAlumnosDTO con los datos actualizados del
	 *                 grupo.
	 * @return El objeto GrupoConAlumnosDTO que representa el grupo actualizado, o
	 *         null si no se encuentra el grupo.
	 */
	@Override
	@Transactional
	public GrupoConAlumnosDTO actualizarGrupo(@NonNull Long id, GrupoConAlumnosDTO grupoDTO) {
		Optional<Grupo> grupoOptional = grupoRepository.findById(id);
		if (grupoOptional.isPresent()) {
			Grupo grupo = grupoOptional.get();
			// Sin sede en el cuerpo (o la misma), el grupo conserva la suya. Un cambio de sede se valida como un
			// alta: de la escuela, del responsable si lo es, y activa (D6-5, D6-17). Un grupo sin sede la recibe como
			// en el alta: con varias activas, 400 y la transacción se deshace entera (decisión 368). Cambiar la sede
			// de un grupo no mueve cargos ni cobros: un cargo va con la sede del alumno.
			Long sedeId = grupo.getSedeId();
			if (grupoDTO.getSedeId() != null && !Objects.equals(grupoDTO.getSedeId(), grupo.getSedeId())) {
				sedeId = gestionPorSede.sedeDeAlta(grupoDTO.getSedeId(), true);
			} else if (grupo.getSedeId() == null) {
				sedeId = gestionPorSede.sedeDeAlta(null, true);
			}
			// E10-4: nombre repetido en la sede, 409. Se comprueba antes de tocar la entidad (la consulta no vacía un
			// cambio pendiente) y solo si cambian el nombre o la sede: editar otra cosa de un grupo con un duplicado
			// heredado no falla.
			boolean cambiaNombreOSede = !Objects.equals(grupoDTO.getNombre(), grupo.getNombre())
					|| !Objects.equals(sedeId, grupo.getSedeId());
			if (cambiaNombreOSede
					&& grupoRepository.existsBySedeIdAndNombreAndIdNot(sedeId, grupoDTO.getNombre(), grupo.getId())) {
				throw nombreRepetidoEn(sedeId);
			}
			grupo.setNombre(grupoDTO.getNombre());
			grupo.setRangoEdadMin(grupoDTO.getRangoEdadMin());
			grupo.setRangoEdadMax(grupoDTO.getRangoEdadMax());
			grupo.setSedeId(sedeId);
			// V32_14: sin el campo (los PUT del panel que no lo conocen), el grupo conserva su valor.
			if (grupoDTO.getMostrarPlazasWeb() != null) {
				grupo.setMostrarPlazasWeb(grupoDTO.getMostrarPlazasWeb());
			}
			grupo = grupoRepository.save(grupo);

			return convertirEntidadADTO(grupo);
		} else {
			return null;
		}
	}

	private IllegalStateException nombreRepetidoEn(Long sedeId) {
		String sede = sedeRepository.buscarEnEscuelaActiva(sedeId).map(Sede::getNombre).orElse("la sede");
		return new IllegalStateException(String.format(NOMBRE_REPETIDO_EN_SEDE, sede));
	}

	@Override
	public long contarListasAsistencia(@NonNull Long id) {
		return claseAsistenciaRepository.countByGrupoId(id);
	}

	/**
	 * Elimina un grupo por su ID, con sus turnos, si no tienen alumnos ni aparecen en ninguna preinscripción. Si el grupo
	 * no existe, no hace nada.
	 *
	 * <p>Sus listas de asistencia se borran con él (en cascada): solo si {@code listas} dice cuántas son.
	 *
	 * <p>Bloquea los turnos y después el grupo, en el orden en que los toman las preinscripciones, la asistencia y
	 * {@link #agregarTurnoAGrupo}; así nadie más puede apuntarse ni guardar una lista. READ COMMITTED deja ver lo que se
	 * guardó mientras se esperaban los bloqueos.
	 *
	 * @param id     El ID del grupo a eliminar.
	 * @param listas Las listas de asistencia que quien borra ha confirmado perder; sin listas, no se mira.
	 * @throws IllegalStateException Si está en uso (409); no cambia nada.
	 */
	@Override
	@org.springframework.transaction.annotation.Transactional(
			isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
	public void eliminarGrupo(@NonNull Long id, Long listas) {
		List<Long> turnoIds = turnoRepository.findIdsDelGrupo(id);
		List<Turno> turnos = turnoIds.isEmpty() ? List.of() : turnoRepository.findAllByIdForUpdate(turnoIds);
		Optional<Grupo> grupo = grupoRepository.findByIdForUpdate(id);
		if (grupo.isEmpty()) {
			return;
		}
		// Con el grupo bloqueado ya no entran más turnos: si alguno llegó o se fue antes, no se borra a ciegas.
		if (!turnoRepository.findIdsDelGrupo(id).equals(turnos.stream().map(Turno::getId).toList())) {
			throw new IllegalStateException(GlobalExceptionHandler.MENSAJE_CONCURRENCIA);
		}

		if (preinscripcionRepository.contarDelGrupo(id, ESTADOS_PREINSCRIPCION_ACTIVA) > 0) {
			throw new IllegalStateException(
					"No se puede eliminar el grupo porque existen preinscripciones activas asociadas.");
		}
		MotivosDeNoBorrar.exigirSinAntiguas("el grupo",
				preinscripcionRepository.contarDelGrupo(id, MotivosDeNoBorrar.ANTIGUAS));
		MotivosDeNoBorrar.exigirSinAlumnos("el grupo", alumnoRepository.contarDelGrupo(id),
				", en el grupo o en sus turnos");
		MotivosDeNoBorrar.exigirListasConfirmadas(claseAsistenciaRepository.countByGrupoId(id), listas);

		for (Turno turno : turnos) {
			turno.setGrupo(null);
			turnoRepository.delete(turno);
		}
		grupoRepository.delete(grupo.get());
	}

	/**
	 * Agrega un alumno a un grupo.
	 *
	 * @param grupoId  El ID del grupo.
	 * @param alumnoId El ID del alumno.
	 * @throws GrupoNoEncontradoException Si el grupo o el alumno no existen.
	 */
	@org.springframework.transaction.annotation.Transactional(
			isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
	@Override
	public void agregarAlumnoAGrupo(@NonNull Long grupoId, @NonNull Long alumnoId) {
		// Bloquear y releer al alumno
		Optional<Alumno> alumnoOptional = FichaBloqueada.paraEditar(alumnoRepository, alumnoId);
		// Buscar el grupo por su ID
		Optional<Grupo> grupoOptional = grupoRepository.findById(grupoId);

		if (grupoOptional.isPresent() && alumnoOptional.isPresent()) {
			Grupo grupo = grupoOptional.get();
			Alumno alumno = alumnoOptional.get();

			// Verificar si el alumno ya está en el grupo
			if (!grupo.getAlumnos().contains(alumno)) {
				// Añadir el alumno al grupo
				grupo.addAlumno(alumno);

				// Obtener los turnos del grupo y añadir el alumno a esos turnos
				List<Turno> turnosDelGrupo = grupo.getTurnos();
				for (Turno turno : turnosDelGrupo) {
					if (!turno.getAlumnos().contains(alumno)) {
						// Añadir el alumno a cada turno del grupo
						turno.getAlumnos().add(alumno);
						alumno.getTurnos().add(turno);
					}
				}

				// Guardar el grupo y el alumno para actualizar las relaciones en la base de
				// datos
				grupoRepository.save(grupo);
				alumnoRepository.save(alumno);
			} else {
				throw new IllegalArgumentException("El alumno ya pertenece a este grupo");
			}
		} else {
			throw new GrupoNoEncontradoException("El grupo o el alumno no existen");
		}
	}

	@Override
	@org.springframework.transaction.annotation.Transactional(
			isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
	public void agregarAlumnosAGrupo(@NonNull Long grupoId, @NonNull List<Long> alumnosIds) {
		// D6-6: el responsable solo añade alumnos que ya están en su alcance (403 si alguno no).
		gestionPorSede.exigirAlumnosEnAlcance(alumnosIds);
		Optional<Grupo> grupoOptional = grupoRepository.findById(grupoId);

		if (grupoOptional.isPresent()) {
			Grupo grupo = grupoOptional.get();
			// Bloqueados por id ascendente, para que dos peticiones con los mismos alumnos no se crucen. 8b-3l bis
			// (decisión 287): un alumno eliminado anonimizando no se añade (409 antes de escribir nada).
			List<Alumno> alumnos = alumnosIds.stream().filter(Objects::nonNull).distinct().sorted()
					.map(id -> FichaBloqueada.paraEditar(alumnoRepository, id)).flatMap(Optional::stream).toList();

			for (Alumno alumno : alumnos) {
				// Añadir alumno al grupo si no está ya en el grupo
				if (!grupo.getAlumnos().contains(alumno)) {
					grupo.addAlumno(alumno);

					// Inscribir el alumno en todos los turnos del grupo
					for (Turno turno : grupo.getTurnos()) {
						if (!turno.getAlumnos().contains(alumno)) {
							turno.getAlumnos().add(alumno);
							alumno.getTurnos().add(turno);
						}
					}
				}
			}

			// Guardar el grupo y los alumnos con las nuevas relaciones
			grupoRepository.save(grupo);
			alumnoRepository.saveAll(alumnos);
		} else {
			throw new GrupoNoEncontradoException("El grupo con ID " + grupoId + " no existe.");
		}
	}

	/**
	 * Decisión P-6: un conteo por cada tipo de grupo de la escuela ({@link TiposGrupoService#opciones()}), en su orden.
	 * La disciplina cuenta sus inscripciones activas; «X Competición», las de competidor. {@code active}, además con el
	 * alumno activo. Las mismas consultas que con los cinco tipos fijos de antes, ahora por el código de cada disciplina.
	 */
	@Override
	public Map<String, Map<String, Long>> contarAlumnosPorGrupo() {
		Map<String, Map<String, Long>> conteoAlumnosPorGrupo = new LinkedHashMap<>();
		// Pieza 9-5: el responsable de sede cuenta solo los alumnos de su alcance (D9). Gestión: los COUNT de siempre.
		Optional<Set<Long>> alcance = gestionPorSede.idsAlumnosEnAlcance();

		for (TipoGrupoDTO tipo : tiposGrupoService.opciones()) {
			String deporte = tipo.disciplina();
			boolean esCompeticion = tipo.competicion();
			long totalCount;
			long activeCount;

			if (alcance.isPresent()) {
				// Hibernate 6 no admite una lista vacía en IN: sin alumnos en su alcance no se consulta.
				boolean sinAlumnos = alcance.get().isEmpty();
				totalCount = sinAlumnos ? 0
						: alumnoDeporteRepository.contarPorDeporteDeAlumnos(deporte, esCompeticion, false, alcance.get());
				activeCount = sinAlumnos ? 0
						: alumnoDeporteRepository.contarPorDeporteDeAlumnos(deporte, esCompeticion, true, alcance.get());
			} else if (esCompeticion) {
				totalCount = alumnoDeporteRepository.countCompetidoresByDeporte(deporte);
				activeCount = alumnoDeporteRepository.countCompetidoresActivosByDeporte(deporte);
			} else {
				totalCount = alumnoDeporteRepository.countByDeporteAndActivoTrue(deporte);
				activeCount = alumnoDeporteRepository.countActivosByDeporte(deporte);
			}

			Map<String, Long> counts = new HashMap<>();
			counts.put("active", activeCount);
			counts.put("total", totalCount);

			conteoAlumnosPorGrupo.put(tipo.nombre(), counts);
		}

		return conteoAlumnosPorGrupo;
	}

	/**
	 * Alumnos de un tipo de grupo de la escuela (decisión P-6; el texto, sin distinguir mayúsculas): las inscripciones
	 * activas de la disciplina o, con «X Competición», las de competidor. Un tipo que no es de la escuela, 404.
	 */
	@Override
	public List<AlumnoCortoDTO> obtenerAlumnosPorTipo(String tipo) {
		TipoGrupoDTO opcion = tiposGrupoService.buscar(tipo)
				.orElseThrow(() -> new GrupoNoEncontradoException("Deporte no válido: " + tipo));
		List<AlumnoDeporte> alumnosDeporte = opcion.competicion()
				? alumnoDeporteRepository.findCompetidoresByDeporteWithAlumno(opcion.disciplina())
				: alumnoDeporteRepository.findActivosByDeporteWithAlumno(opcion.disciplina());

		// Pieza 9-5: el responsable de sede ve solo los alumnos de su alcance (D9).
		Optional<Set<Long>> alcance = gestionPorSede.idsAlumnosEnAlcance();
		return alumnosDeporte.stream()
			.filter(ad -> ad.getAlumno() != null)
			.filter(ad -> alcance.isEmpty() || alcance.get().contains(ad.getAlumno().getId()))
			.map(AlumnoCortoDTO::deAlumnoDeporte)
			.collect(Collectors.toList());
	}

	@Override
	@org.springframework.transaction.annotation.Transactional(
			isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
	public void eliminarAlumnoDeGrupo(@NonNull Long grupoId, @NonNull Long alumnoId) {
		Optional<Alumno> alumnoOptional = FichaBloqueada.paraEditar(alumnoRepository, alumnoId);
		Optional<Grupo> grupoOptional = grupoRepository.findById(grupoId);

		if (grupoOptional.isPresent() && alumnoOptional.isPresent()) {
			Grupo grupo = grupoOptional.get();
			Alumno alumno = alumnoOptional.get();

			// Verificar si el alumno está en el grupo
			if (grupo.getAlumnos().contains(alumno)) {
				// Eliminar las relaciones del alumno con los turnos del grupo
				List<Turno> turnosDelGrupo = grupo.getTurnos();

				for (Turno turno : turnosDelGrupo) {
					if (alumno.getTurnos().contains(turno)) {
						alumno.getTurnos().remove(turno); // Eliminar relación en la tabla alumno_turno
						turno.getAlumnos().remove(alumno); // Eliminar relación en la entidad turno
					}
				}

				// Actualizar la relación del alumno con el grupo
				grupo.removeAlumno(alumno); // Remover el alumno del grupo
				grupoRepository.save(grupo); // Guardar el grupo actualizado
				alumnoRepository.save(alumno); // Guardar el alumno actualizado
			} else {
				throw new AlumnoNoEncontradoEnGrupoException("El alumno no pertenece al grupo.");
			}
		} else {
			throw new GrupoNoEncontradoException("El grupo o el alumno no existen.");
		}
	}

	/**
	 * Agrega un turno a un grupo.
	 *
	 * @param grupoId El ID del grupo.
	 * @param turnoId El ID del turno.
	 * @throws GrupoNoEncontradoException Si el grupo o el turno no existen.
	 */
	@Override
	@Transactional
	public void agregarTurnoAGrupo(@NonNull Long grupoId, @NonNull Long turnoId) {
		Optional<Grupo> grupoOptional = grupoRepository.findById(grupoId);
		Optional<Turno> turnoOptional = turnoRepository.findByIdForUpdate(turnoId);

		if (grupoOptional.isPresent() && turnoOptional.isPresent()) {
			Grupo grupo = grupoOptional.get();
			Turno turno = turnoOptional.get();
			if (turno.getGrupo() != null && !Objects.equals(turno.getGrupo().getId(), grupoId)) {
				validarSinPreinscripcionesActivas(turno);
			}
			grupo.getTurnos().add(turno);
			turno.setGrupo(grupo);
			grupoRepository.save(grupo);
		} else {
			throw new GrupoNoEncontradoException(
					"El grupo con ID " + grupoId + " o el turno con ID " + turnoId + " no existe.");
		}
	}

	/**
	 * Elimina un turno de un grupo.
	 *
	 * @param grupoId El ID del grupo.
	 * @param turnoId El ID del turno.
	 * @throws GrupoNoEncontradoException Si el grupo no existe.
	 * @throws TurnoNoEncontradoException Si el turno no está asignado al grupo.
	 */
	@Override
	@Transactional
	public void eliminarTurnoDeGrupo(@NonNull Long grupoId, @NonNull Long turnoId) {
		Optional<Grupo> grupoOptional = grupoRepository.findById(grupoId);

		if (grupoOptional.isPresent()) {
			Grupo grupo = grupoOptional.get();
			Optional<Turno> turnoOptional = turnoRepository.findByIdForUpdate(turnoId)
					.filter(turno -> turno.getGrupo() != null && Objects.equals(turno.getGrupo().getId(), grupoId));

			if (turnoOptional.isPresent()) {
				Turno turno = turnoOptional.get();
				validarSinPreinscripcionesActivas(turno);
				grupo.getTurnos().remove(turno);
				turno.setGrupo(null);
				grupoRepository.save(grupo);
			} else {
				throw new TurnoNoEncontradoException(
						"El turno con ID " + turnoId + " no está asignado al grupo con ID " + grupoId);
			}
		} else {
			throw new GrupoNoEncontradoException("El grupo con ID " + grupoId + " no existe.");
		}
	}

	/**
	 * Obtiene los turnos asignados a un grupo.
	 *
	 * @param grupoId El ID del grupo.
	 * @return Una lista de objetos TurnoDTO que representan los turnos del grupo.
	 */
	@Override
	public List<TurnoCortoDTO> obtenerTurnosDelGrupo(@NonNull Long grupoId) {
		Optional<Grupo> grupoOptional = grupoRepository.findById(grupoId);
		if (grupoOptional.isPresent()) {
			Grupo grupo = grupoOptional.get();
			// Convertir los turnos del grupo a TurnoCortoDTO
			List<TurnoCortoDTO> turnos = grupo.getTurnos().stream().map(TurnoCortoDTO::deTurno)
					.collect(Collectors.toList());
			// R2-P4s (decisión 124): para el responsable de sede, solo los alumnos de su alcance (criterio del listado
			// de alumnos, D9), con una consulta para todos los turnos. Gestión: la respuesta de siempre, sin consultas.
			gestionPorSede.idsAlumnosEnAlcance().ifPresent(visibles -> turnos.forEach(t -> t.soloAlumnos(visibles)));
			return turnos;
		}
		return Collections.emptyList();
	}

	/**
	 * Obtiene los grupos a los que pertenece un alumno.
	 *
	 * @param alumnoId El ID del alumno.
	 * @return Una lista de objetos GrupoResponseDTO que representan los grupos del
	 *         alumno.
	 */
	@Override
	public List<GrupoResponseDTO> obtenerGruposDelAlumno(@NonNull Long alumnoId) {
		Alumno alumno = alumnoRepository.findById(alumnoId).orElse(null);
		if (alumno != null) {
			// D2 (R2-P1): por nombre de grupo (Alumno.grupos es un Set sin orden).
			return alumno.getGrupos().stream().map(this::convertirGrupoADTO)
					.sorted(OrdenAlfabetico.porNombre(GrupoResponseDTO::getNombre, GrupoResponseDTO::getId))
					.collect(Collectors.toList());
		}
		return Collections.emptyList();
	}

	@Override
	public List<TurnoDelAlumnoEnGrupoDTO> obtenerTurnosDelAlumnoEnGrupo(Long grupoId, Long alumnoId) {
		Optional<Grupo> grupoOptional = grupoRepository.findById(grupoId);
		Optional<Alumno> alumnoOptional = alumnoRepository.findById(alumnoId);

		if (grupoOptional.isPresent() && alumnoOptional.isPresent()) {
			Alumno alumno = alumnoOptional.get();
			// Filtrar los turnos del grupo para los que el alumno está inscrito
			List<Turno> turnosAlumno = alumno.getTurnos().stream()
					.filter(turno -> turno.getGrupo().getId().equals(grupoId)).collect(Collectors.toList());

			// Convertir los turnos a DTO, sin los alumnos del turno (la familia del alumno también usa este endpoint)
			return turnosAlumno.stream().map(TurnoDelAlumnoEnGrupoDTO::deTurno).collect(Collectors.toList());
		}
		return Collections.emptyList();
	}

	/**
	 * Convierte una entidad Grupo a un DTO GrupoConAlumnosDTO.
	 *
	 * @param grupo La entidad Grupo a convertir.
	 * @return El objeto GrupoConAlumnosDTO que representa la entidad Grupo.
	 */
	@Override
	public GrupoConAlumnosDTO convertirEntidadADTO(Grupo grupo) {
		GrupoConAlumnosDTO grupoDTO = new GrupoConAlumnosDTO();
		grupoDTO.setId(grupo.getId());
		grupoDTO.setNombre(grupo.getNombre());
		grupoDTO.setDeporte(grupo.getDeporte() != null ? grupo.getDeporte() : null);
		grupoDTO.setRangoEdadMin(grupo.getRangoEdadMin());
		grupoDTO.setRangoEdadMax(grupo.getRangoEdadMax());
		grupoDTO.setSedeId(grupo.getSedeId());
		grupoDTO.setMostrarPlazasWeb(grupo.isMostrarPlazasWeb());

		String deporteGrupo = grupo.getDeporte();
		List<AlumnoCortoDTO> alumnosDTO = grupo.getAlumnos().stream()
				.filter(alumno -> Boolean.TRUE.equals(alumno.getActivo()))
				.map(alumno -> {
					if (deporteGrupo != null && alumno.getDeportes() != null && !alumno.getDeportes().isEmpty()) {
						AlumnoDeporte alumnoDeporte = alumno.getDeportes().stream()
								.filter(ad -> java.util.Objects.equals(ad.getDeporte(), deporteGrupo) && Boolean.TRUE.equals(ad.getActivo()))
								.findFirst()
								.orElse(null);
						if (alumnoDeporte != null) {
							return AlumnoCortoDTO.deAlumnoDeporte(alumnoDeporte);
						}
						return null;
					}
					return AlumnoCortoDTO.deAlumno(alumno);
				})
				.filter(Objects::nonNull)
				// D2 (R2-P1): por nombre y apellidos (Grupo.alumnos es un Set sin orden).
				.sorted(OrdenAlfabetico.porNombreYApellidos(AlumnoCortoDTO::getNombre, AlumnoCortoDTO::getApellidos,
						AlumnoCortoDTO::getId))
				.collect(Collectors.toList());
		grupoDTO.setAlumnos(alumnosDTO);

		return grupoDTO;
	}

	/**
	 * Convierte un DTO GrupoConAlumnosDTO a una entidad Grupo.
	 *
	 * @param grupoDTO El objeto GrupoConAlumnosDTO a convertir.
	 * @return La entidad Grupo que representa el objeto GrupoConAlumnosDTO.
	 */
	@Override
	public Grupo convertirDTOAEntidad(GrupoConAlumnosDTO grupoDTO) {
		Grupo grupo = new Grupo();
		grupo.setId(grupoDTO.getId());
		grupo.setNombre(grupoDTO.getNombre());
		grupo.setRangoEdadMin(grupoDTO.getRangoEdadMin());
		grupo.setRangoEdadMax(grupoDTO.getRangoEdadMax());
		// V32_14: sin el campo, encendida (el valor por defecto de la entidad).
		if (grupoDTO.getMostrarPlazasWeb() != null) {
			grupo.setMostrarPlazasWeb(grupoDTO.getMostrarPlazasWeb());
		}

		// Set deporte from DTO
		if (grupoDTO.getDeporte() != null && !grupoDTO.getDeporte().isEmpty()) {
			try {
				grupo.setDisciplina(catalogoDisciplinas.obtenerPorCodigo(
						catalogoDisciplinas.validarCodigo(grupoDTO.getDeporte())));
			} catch (IllegalArgumentException e) {
				// If invalid deporte, leave it null
			}
		}

		List<Alumno> alumnos = new ArrayList<>();
		if (grupoDTO.getAlumnos() != null) {
			alumnos = grupoDTO.getAlumnos().stream().map(alumnoGrupoDTO -> {
				Alumno alumno = new Alumno();
				alumno.setNombre(alumnoGrupoDTO.getNombre());
				alumno.setApellidos(alumnoGrupoDTO.getApellidos());
				alumno.setFotoAlumno(alumnoGrupoDTO.getFotoAlumno());
				return alumno;
			}).collect(Collectors.toList());
		}
		grupo.setAlumnos(alumnos);

		return grupo;
	}

	/**
	 * Convierte una entidad Grupo a un DTO GrupoResponseDTO.
	 *
	 * @param grupo La entidad Grupo a convertir.
	 * @return El objeto GrupoResponseDTO que representa la entidad Grupo.
	 */
	private GrupoResponseDTO convertirGrupoADTO(Grupo grupo) {
		GrupoResponseDTO grupoDTO = new GrupoResponseDTO();
		grupoDTO.setId(grupo.getId());
		grupoDTO.setNombre(grupo.getNombre());
		grupoDTO.setDeporte(grupo.getDeporte() != null ? grupo.getDeporte() : null);
		grupoDTO.setRangoEdadMin(grupo.getRangoEdadMin());
		grupoDTO.setRangoEdadMax(grupo.getRangoEdadMax());
		grupoDTO.setSedeId(grupo.getSedeId());
		return grupoDTO;
	}

	private void validarSinPreinscripcionesActivas(Turno turno) {
		if (preinscripcionRepository.countActivasByTurnoId(turno.getId(), ESTADOS_PREINSCRIPCION_ACTIVA) > 0) {
			throw new IllegalStateException(
					"No se puede modificar el turno porque existen preinscripciones activas asociadas.");
		}
	}
}
