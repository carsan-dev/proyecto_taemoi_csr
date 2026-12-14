package com.taemoi.project.services.impl;


import java.time.LocalDate;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.entities.Categoria;
import com.taemoi.project.entities.Disciplina;
import com.taemoi.project.entities.Grado;
import com.taemoi.project.entities.ProductoAlumno;
import com.taemoi.project.entities.RolFamiliar;
import com.taemoi.project.repositories.AlumnoConvocatoriaRepository;
import com.taemoi.project.repositories.AlumnoConvocatoriaRepository.InscripcionConCargo;
import com.taemoi.project.repositories.AlumnoDeporteRepository;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.CategoriaRepository;
import com.taemoi.project.services.AlumnoDeporteService;
import com.taemoi.project.services.CatalogoCategoriasService;
import com.taemoi.project.services.CatalogoDisciplinasService;
import com.taemoi.project.services.CobroService;
import com.taemoi.project.services.FichaBloqueada;
import com.taemoi.project.services.PlazoGrado;
import com.taemoi.project.services.ProgresionGradosService;
import com.taemoi.project.services.TarifasService;
import com.taemoi.project.utils.FechaUtils;
import com.taemoi.project.utils.ImporteCargo;

@Service
@Transactional
public class AlumnoDeporteServiceImpl implements AlumnoDeporteService {

	@Autowired
	private AlumnoDeporteRepository alumnoDeporteRepository;

	@Autowired
	private AlumnoRepository alumnoRepository;

	@Autowired
	private CategoriaRepository categoriaRepository;

	@Autowired
	private CatalogoDisciplinasService catalogo;

	@Autowired
	private ProgresionGradosService progresion;

	@Autowired
	private TarifasService tarifas;

	@Autowired
	private CatalogoCategoriasService categorias;

	/** Rallas hacia el examen: a 0 al cambiar el grado (V32_8). */
	@Autowired
	private com.taemoi.project.services.RallasService rallas;

	/** Subidas de grado para el área de familias (V32_22). */
	@Autowired
	private com.taemoi.project.services.AscensosDeGrado ascensos;

	/** Entrega 6: alcance del responsable de sede (sin efecto para la gestión). */
	@Autowired
	private com.taemoi.project.acceso.GestionPorSede gestionPorSede;

	/** Disciplina de la organización activa con el código del deporte. */
	private Disciplina disciplinaDe(String deporte) {
		if (deporte == null) {
			throw new IllegalArgumentException("El deporte es obligatorio");
		}
		return catalogo.obtenerPorCodigo(deporte);
	}

	/** Grado con ese código en el sistema de grados de la disciplina. */
	private Grado resolverGrado(String deporte, String codigoGrado) {
		if (!progresion.tieneProgresion(deporte)) {
			throw new IllegalArgumentException("El deporte " + deporte + " no tiene sistema de grados");
		}
		return progresion.buscarGrado(deporte, codigoGrado)
				.orElseThrow(() -> new IllegalArgumentException("Grado no encontrado: " + codigoGrado));
	}

	@Override
	@Transactional(isolation = Isolation.READ_COMMITTED)
	public AlumnoDeporte agregarDeporteAAlumno(Long alumnoId, String deporte, String gradoInicial, Date fechaAlta,
			Date fechaAltaInicial, Date fechaGrado) {
		Alumno alumno = bloquearAlumno(alumnoId);

		// Verificar que no tenga ya ese deporte activo
		Optional<AlumnoDeporte> existente = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte);
		if (existente.isPresent() && Boolean.TRUE.equals(existente.get().getActivo())) {
			throw new IllegalArgumentException(
					"El alumno ya tiene asignado el deporte: " + deporte);
		}

		// If there's an inactive record, suggest using activate instead
		if (existente.isPresent() && Boolean.FALSE.equals(existente.get().getActivo())) {
			throw new IllegalArgumentException(
					"El alumno ya tiene un registro inactivo de este deporte. Use activar en lugar de agregar.");
		}

		// Crear nuevo AlumnoDeporte
		AlumnoDeporte alumnoDeporte = new AlumnoDeporte();
		alumnoDeporte.setAlumno(alumno);
		alumnoDeporte.setDisciplina(disciplinaDe(deporte));
		alumnoDeporte.setActivo(true);
		// Use provided fechaAlta or default to current date
		Date fechaAltaFinal = fechaAlta != null ? fechaAlta : new Date();
		alumnoDeporte.setFechaAlta(fechaAltaFinal);
		// Use provided fechaAltaInicial or default to fechaAlta
		Date fechaAltaInicialFinal = fechaAltaInicial != null ? fechaAltaInicial : fechaAltaFinal;
		alumnoDeporte.setFechaAltaInicial(fechaAltaInicialFinal);
		alumnoDeporte.setAptoParaExamen(false);

		// Asignar grado si se proporcionó (deportes como Pilates no tienen grado)
		if (gradoInicial != null) {
			Grado grado = resolverGrado(deporte, gradoInicial);
			alumnoDeporte.setGrado(grado);
			// Use provided fechaGrado or default to current date
			alumnoDeporte.setFechaGrado(fechaGrado != null ? fechaGrado : new Date());
		}

		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	/** La ficha, para añadirle una disciplina: si la eliminaron anonimizando, 409 y no vuelve a tener ninguna activa. */
	private Alumno bloquearAlumno(Long alumnoId) {
		return FichaBloqueada.paraEditar(alumnoRepository, alumnoId)
				.orElseThrow(() -> new IllegalArgumentException("Alumno no encontrado con ID: " + alumnoId));
	}

	@Override
	@Transactional(isolation = Isolation.READ_COMMITTED)
	public AlumnoDeporte agregarDeporteAAlumnoCompleto(Long alumnoId, String deporte, String gradoInicial,
			Date fechaAlta, Date fechaAltaInicial, Date fechaGrado, String codigoTarifa, Double cuantiaTarifa,
			String rolFamiliar, String grupoFamiliar, String categoria, Boolean competidor,
			Date fechaAltaCompeticion, Date fechaAltaCompetidorInicial, Double peso,
			Date fechaPeso, Boolean tieneLicencia, Integer numeroLicencia, Date fechaLicencia) {
		return agregarDeporteAAlumnoCompleto(bloquearAlumno(alumnoId), deporte, gradoInicial, fechaAlta, fechaAltaInicial,
				fechaGrado, codigoTarifa, cuantiaTarifa, rolFamiliar, grupoFamiliar, categoria, competidor,
				fechaAltaCompeticion, fechaAltaCompetidorInicial, peso, fechaPeso, tieneLicencia, numeroLicencia,
				fechaLicencia);
	}

	@Override
	public AlumnoDeporte agregarDeporteAAlumnoCompleto(Alumno alumno, String deporte, String gradoInicial,
			Date fechaAlta, Date fechaAltaInicial, Date fechaGrado, String codigoTarifa, Double cuantiaTarifa,
			String rolFamiliar, String grupoFamiliar, String categoria, Boolean competidor,
			Date fechaAltaCompeticion, Date fechaAltaCompetidorInicial, Double peso,
			Date fechaPeso, Boolean tieneLicencia, Integer numeroLicencia, Date fechaLicencia) {
		Long alumnoId = alumno.getId();
		// Decisión 297 (ronda 3): la cuantía pasa tal cual al precio de las mensualidades; 2 decimales como mucho (400).
		ImporteCargo.exigirPrecioValido(cuantiaTarifa);

		// Verificar que no tenga ya ese deporte activo
		Optional<AlumnoDeporte> existente = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte);
		if (existente.isPresent() && Boolean.TRUE.equals(existente.get().getActivo())) {
			throw new IllegalArgumentException(
					"El alumno ya tiene asignado el deporte: " + deporte);
		}

		// If there's an inactive record, suggest using activate instead
		if (existente.isPresent() && Boolean.FALSE.equals(existente.get().getActivo())) {
			throw new IllegalArgumentException(
					"El alumno ya tiene un registro inactivo de este deporte. Use activar en lugar de agregar.");
		}

		// Crear nuevo AlumnoDeporte
		AlumnoDeporte alumnoDeporte = new AlumnoDeporte();
		alumnoDeporte.setAlumno(alumno);
		alumnoDeporte.setDisciplina(disciplinaDe(deporte));
		alumnoDeporte.setActivo(true);
		// Use provided fechaAlta or default to current date
		Date fechaAltaFinal = fechaAlta != null ? fechaAlta : new Date();
		alumnoDeporte.setFechaAlta(fechaAltaFinal);
		// Use provided fechaAltaInicial or default to fechaAlta
		Date fechaAltaInicialFinal = fechaAltaInicial != null ? fechaAltaInicial : fechaAltaFinal;
		alumnoDeporte.setFechaAltaInicial(fechaAltaInicialFinal);
		alumnoDeporte.setAptoParaExamen(false);

		// Asignar grado si se proporcionó (deportes como Pilates no tienen grado)
		if (gradoInicial != null) {
			Grado grado = resolverGrado(deporte, gradoInicial);
			alumnoDeporte.setGrado(grado);
			// Use provided fechaGrado or default to current date
			alumnoDeporte.setFechaGrado(fechaGrado != null ? fechaGrado : new Date());
		}

		// Set rolFamiliar and grupoFamiliar if provided
		if (rolFamiliar != null && !rolFamiliar.isEmpty()) {
			alumnoDeporte.setRolFamiliar(RolFamiliar.valueOf(rolFamiliar));
		}
		// tarifa_id del catálogo; d593: activa y con precio para el rol del alumno (400 si no)
		tarifas.asignarTarifa(alumnoDeporte, codigoTarifa, alumnoDeporte.getRolFamiliar());
		// d597: la cuantía enviada; personalizada si no es el precio de la tarifa con el rol
		tarifas.fijarCuantia(alumnoDeporte, cuantiaTarifa);
		alumnoDeporte.setGrupoFamiliar(grupoFamiliar);

		// License must be set before competitor
		alumnoDeporte.setTieneLicencia(tieneLicencia != null ? tieneLicencia : false);
		alumnoDeporte.setNumeroLicencia(numeroLicencia);
		alumnoDeporte.setFechaLicencia(fechaLicencia);

		// Validate and set competitor status
		boolean esCompetidor = competidor != null ? competidor : false;
		if (esCompetidor && !Boolean.TRUE.equals(alumnoDeporte.getTieneLicencia())) {
			throw new IllegalArgumentException(
					"El alumno debe tener una licencia federativa activa para ser marcado como competidor");
		}
		alumnoDeporte.setCompetidor(esCompetidor);
		if (esCompetidor) {
			Date fechaCompeticionFinal = fechaAltaCompeticion != null ? fechaAltaCompeticion : fechaAltaFinal;
			Date fechaCompetidorInicialFinal = fechaAltaCompetidorInicial != null
					? fechaAltaCompetidorInicial
					: fechaAltaInicialFinal;
			alumnoDeporte.setFechaAltaCompeticion(fechaCompeticionFinal);
			alumnoDeporte.setFechaAltaCompetidorInicial(fechaCompetidorInicialFinal);
		} else {
			alumnoDeporte.setFechaAltaCompeticion(null);
			alumnoDeporte.setFechaAltaCompetidorInicial(null);
		}

		if (categoria != null && !categoria.isBlank()) {
			Categoria categoriaEntity = categoriaRepository.findByNombre(categoria.trim());
			if (categoriaEntity == null) {
				throw new IllegalArgumentException("Categoria no encontrada: " + categoria);
			}
			alumnoDeporte.setCategoria(categoriaEntity);
		} else if (esCompetidor && categorias.asignaCategoriaPorEdad(deporte)) {
			int edad = FechaUtils.calcularEdad(alumno.getFechaNacimiento());
			Categoria categoriaEntity = asignarCategoriaSegunEdad(deporte, edad);
			alumnoDeporte.setCategoria(categoriaEntity);
		}

		alumnoDeporte.setPeso(peso);
		alumnoDeporte.setFechaPeso(fechaPeso);

		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte establecerDeportePrincipal(Long alumnoId, String deporte) {
		List<AlumnoDeporte> deportesDelAlumno = alumnoDeporteRepository.findByAlumnoId(alumnoId);
		if (deportesDelAlumno.isEmpty()) {
			throw new IllegalArgumentException("El alumno no tiene deportes asignados");
		}

		AlumnoDeporte deportePrincipal = deportesDelAlumno.stream()
				.filter(ad -> java.util.Objects.equals(ad.getDeporte(), deporte))
				.findFirst()
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		if (Boolean.FALSE.equals(deportePrincipal.getActivo())) {
			throw new IllegalArgumentException("No se puede marcar como principal un deporte inactivo");
		}

		for (AlumnoDeporte alumnoDeporte : deportesDelAlumno) {
			alumnoDeporte.setPrincipal(java.util.Objects.equals(alumnoDeporte.getDeporte(), deporte));
		}
		alumnoDeporteRepository.saveAll(deportesDelAlumno);

		return deportePrincipal;
	}

	@Override
	public void desactivarDeporteDeAlumno(Long alumnoId, String deporte) {
		// Verificar que el alumno tiene más de un deporte activo
		long deportesActivos = alumnoDeporteRepository.countByAlumnoIdAndActivoTrue(alumnoId);
		if (deportesActivos <= 1) {
			throw new IllegalArgumentException(
					"No se puede desactivar el último deporte del alumno. Debe practicar al menos un deporte.");
		}

		// Buscar el AlumnoDeporte
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		// Verificar que está activo
		if (Boolean.FALSE.equals(alumnoDeporte.getActivo())) {
			throw new IllegalArgumentException("El deporte ya está inactivo");
		}

		// Marcar como inactivo (mantiene todos los datos: grado, fechaGrado, aptoParaExamen, etc.)
		alumnoDeporte.setActivo(false);
		alumnoDeporte.setPrincipal(false);
		alumnoDeporte.setFechaBaja(new Date());
		alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	@Transactional(isolation = Isolation.READ_COMMITTED)
	public void activarDeporteDeAlumno(Long alumnoId, String deporte) {
		Optional<Alumno> ficha = FichaBloqueada.paraEditarConDisciplinas(alumnoRepository, alumnoId);
		// Buscar el AlumnoDeporte
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		// Verificar que está inactivo
		if (Boolean.TRUE.equals(alumnoDeporte.getActivo())) {
			throw new IllegalArgumentException("El deporte ya está activo");
		}

		Date fechaAltaHoy = new Date();

		// Reactivar (preserva todos los datos: grado, fechaGrado, aptoParaExamen, etc.)
		alumnoDeporte.setActivo(true);
		alumnoDeporte.setFechaBaja(null);
		alumnoDeporte.setFechaAlta(fechaAltaHoy); // Actualizar fecha de alta a hoy
		// fechaAltaInicial se mantiene sin cambios (conserva la fecha original de alta)
		// NO se resetea aptoParaExamen ni grado - se mantienen como estaban
		alumnoDeporteRepository.save(alumnoDeporte);

		// También actualizar el alumno para mantener consistencia
		Alumno alumno = ficha
				.orElseThrow(() -> new IllegalArgumentException("Alumno no encontrado: " + alumnoId));
		alumno.setActivo(true);
		alumno.setFechaBaja(null);
		alumno.setFechaAlta(fechaAltaHoy);
		// fechaAltaInicial del alumno se mantiene sin cambios
		alumnoRepository.save(alumno);
	}

	@Autowired
	private com.taemoi.project.repositories.ProductoAlumnoRepository productoAlumnoRepository;

	@Autowired
	private AlumnoConvocatoriaRepository alumnoConvocatoriaRepository;

	@Autowired
	private CobroService cobros;

	private static final String NO_TIENE_EL_DEPORTE = "El alumno no tiene asignado el deporte: ";

	/** Decisión del propietario del 13/12/2026: 409 al eliminar una disciplina con un examen pagado y no devuelto. */
	public static final String DISCIPLINA_CON_EXAMEN_PAGADO = "Esta disciplina tiene un examen pagado y no se ha "
			+ "eliminado. Puedes desactivarla, o devolver o revertir antes el cobro.";

	/**
	 * Ver la interfaz. Con cada inscripción suya en una convocatoria, también pasada, la regla de quitar al alumno de ella
	 * ({@code AlumnoServiceImpl#eliminarAlumnoDeConvocatoria}): sin pagar, se borran la inscripción y su cargo; pagada y
	 * devuelta, se borra la inscripción y se conservan el cargo, su cobro y la devolución; pagada, 409 y no se cambia nada.
	 * Los demás cargos de la disciplina se conservan, pagados o no: solo dejan de apuntar a ella.
	 *
	 * <p>Abre ella la transacción (ni el controlador ni {@code AlumnoServiceImpl} tienen una), en READ COMMITTED: tras
	 * esperar un bloqueo se lee lo último confirmado. Orden: cargos, uno a uno por id → inscripciones → disciplinas del
	 * alumno. Con todo bloqueado se vuelve a leer la lista; si apareció algo que no está bloqueado, 409 y se deshace. Las
	 * disciplinas se bloquean todas, también para que dos peticiones a la vez no quiten las dos últimas, y tener bloqueada
	 * la que se elimina impide que aparezcan cargos o inscripciones nuevos que apunten a ella.
	 */
	@Override
	@Transactional(isolation = Isolation.READ_COMMITTED)
	public void removerDeporteDeAlumno(Long alumnoId, String deporte) {
		exigirOtroDeporteActivo(alumnoDeporteRepository.countByAlumnoIdAndActivoTrue(alumnoId));
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(NO_TIENE_EL_DEPORTE + deporte));
		Long id = alumnoDeporte.getId();
		Long disciplinaId = alumnoDeporte.getDisciplina().getId();

		List<InscripcionConCargo> leidas = alumnoConvocatoriaRepository.deLaDisciplina(id, alumnoId, disciplinaId);
		Set<Long> cargosDeExamen = cargosDe(leidas);
		Set<Long> cargos = new TreeSet<>(cargosDeExamen);
		cargos.addAll(productoAlumnoRepository.idsDeDisciplina(id));
		// Un cargo o una inscripción que ya no estén los borró otra petición mientras se esperaba: no hay nada que hacer.
		Map<Long, ProductoAlumno> examenes = new HashMap<>();
		for (Long cargo : cargos) {
			if (cargosDeExamen.contains(cargo)) {
				cobros.bloquearCargo(cargo).ifPresent(bloqueado -> examenes.put(cargo, bloqueado));
			} else {
				productoAlumnoRepository.bloquearPorId(cargo);
			}
		}
		Map<Long, Boolean> pagadas = new HashMap<>();
		for (InscripcionConCargo inscripcion : leidas) {
			alumnoConvocatoriaRepository.bloquearYLeerPagado(inscripcion.getId())
					.ifPresent(pagada -> pagadas.put(inscripcion.getId(), pagada));
		}
		exigirOtroDeporteActivo(bloquearDisciplinasYContarActivas(alumnoId, id, deporte));

		List<InscripcionConCargo> inscripciones = alumnoConvocatoriaRepository.deLaDisciplina(id, alumnoId, disciplinaId);
		if (!inscripciones.stream().allMatch(inscripcion -> pagadas.containsKey(inscripcion.getId()))
				|| !examenes.keySet().containsAll(cargosDe(inscripciones))
				|| !cargos.containsAll(productoAlumnoRepository.idsDeDisciplina(id))) {
			throw new OptimisticLockingFailureException(
					"La disciplina " + id + " cambió mientras se bloqueaban sus cargos y sus exámenes");
		}

		Set<Long> cargosQueSeBorran = new TreeSet<>();
		for (InscripcionConCargo inscripcion : inscripciones) {
			ProductoAlumno cargo = examenes.get(inscripcion.getCargoId());
			if (cargo != null) {
				// Como al quitarlo de la convocatoria: el cargo puede seguir en una sede que no es del responsable.
				gestionPorSede.exigirSedePropia(cargo.getSedeId());
			}
			if (!Boolean.TRUE.equals(cargo != null ? cargo.getPagado() : pagadas.get(inscripcion.getId()))) {
				if (cargo != null) {
					cargosQueSeBorran.add(cargo.getId());
				}
			} else if (cargo == null || cobros.bloquearDevolucionDeCargo(cargo.getId()).isEmpty()) {
				throw new IllegalStateException(DISCIPLINA_CON_EXAMEN_PAGADO);
			}
		}

		// Todo por sentencias: delete(entidad) se puede cancelar sin avisar según lo que haya cargado la sesión.
		cobros.alBorrarCargos(cargosQueSeBorran);
		inscripciones.forEach(inscripcion -> exigirBorrada(alumnoConvocatoriaRepository.borrarPorId(inscripcion.getId())));
		cargosQueSeBorran.forEach(cargo -> exigirBorrada(productoAlumnoRepository.borrarPorId(cargo)));
		productoAlumnoRepository.desvincularDeDisciplina(id, alumnoId);
		exigirBorrada(alumnoDeporteRepository.borrarPorId(id));
	}

	private static void exigirOtroDeporteActivo(long activos) {
		if (activos <= 1) {
			throw new IllegalArgumentException(
					"No se puede eliminar el último deporte del alumno. Debe practicar al menos un deporte.");
		}
	}

	private static Set<Long> cargosDe(List<InscripcionConCargo> inscripciones) {
		return inscripciones.stream().map(InscripcionConCargo::getCargoId).filter(Objects::nonNull)
				.collect(Collectors.toSet());
	}

	/** Bloquea las disciplinas del alumno, por id, y cuenta las activas; si ya no tiene la que se elimina, 400. */
	private long bloquearDisciplinasYContarActivas(Long alumnoId, Long alumnoDeporteId, String deporte) {
		Map<Long, Boolean> activas = new HashMap<>();
		for (Long id : alumnoDeporteRepository.idsDelAlumno(alumnoId)) {
			alumnoDeporteRepository.bloquearYLeerActivo(id).ifPresent(activa -> activas.put(id, activa));
		}
		if (!activas.containsKey(alumnoDeporteId)) {
			throw new IllegalArgumentException(NO_TIENE_EL_DEPORTE + deporte);
		}
		return activas.values().stream().filter(Boolean.TRUE::equals).count();
	}

	/** Las filas están bloqueadas: si la sentencia no borró la suya, se deshace todo (409). */
	private static void exigirBorrada(int filas) {
		if (filas != 1) {
			throw new OptimisticLockingFailureException("No se borró una fila bloqueada al eliminar la disciplina");
		}
	}

	@Override
	public List<AlumnoDeporte> obtenerDeportesDelAlumno(Long alumnoId) {
		return alumnoDeporteRepository.findByAlumnoIdWithGrado(alumnoId);
	}

	@Override
	public List<AlumnoDeporte> obtenerDeportesActivosDelAlumno(Long alumnoId) {
		return alumnoDeporteRepository.findByAlumnoIdWithGrado(alumnoId).stream()
				.filter(AlumnoDeporte::getActivo)
				.toList();
	}

	@Override
	public Optional<AlumnoDeporte> obtenerAlumnoDeporte(Long alumnoId, String deporte) {
		return alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte);
	}

	@Override
	@Transactional(readOnly = true)
	public Map<String, Long> obtenerDistribucionActivaPorDeporte() {
		Map<String, Long> distribucion = new LinkedHashMap<>();
		java.util.Optional<java.util.Set<Long>> enAlcance = gestionPorSede.idsAlumnosEnAlcance();
		if (enAlcance.isPresent()) {
			// Responsable de sede: solo sus alumnos (D9), mismo orden y mismas claves que la gestión.
			Map<Long, Long> porDisciplina = new java.util.HashMap<>();
			if (!enAlcance.get().isEmpty()) {
				for (Object[] fila : alumnoDeporteRepository.contarActivosPorDisciplinaDeAlumnos(enAlcance.get())) {
					porDisciplina.put((Long) fila[0], (Long) fila[1]);
				}
			}
			for (Disciplina disciplina : catalogo.listarTodas()) {
				long total = porDisciplina.getOrDefault(disciplina.getId(), 0L);
				if (total > 0) {
					distribucion.put(disciplina.getCodigo(), total);
				}
			}
			return distribucion;
		}
		for (Disciplina disciplina : catalogo.listarTodas()) {
			long total = alumnoDeporteRepository.countByDisciplinaIdAndActivoTrue(disciplina.getId());
			if (total > 0) {
				distribucion.put(disciplina.getCodigo(), total);
			}
		}
		return distribucion;
	}

	@Override
	@Transactional(isolation = Isolation.READ_COMMITTED)
	public AlumnoDeporte actualizarGradoPorDeporte(Long alumnoId, String deporte, String nuevoGrado) {
		return actualizarGradoPorCodigo(alumnoId, deporte, nuevoGrado);
	}

	/**
	 * El único sitio que cambia el grado de una inscripción que ya existe: guarda la subida si lo es. En READ COMMITTED,
	 * como el resto de operaciones que bloquean: tras esperar a otro cambio de grado se lee lo último confirmado.
	 */
	@Override
	@Transactional(isolation = Isolation.READ_COMMITTED)
	public AlumnoDeporte actualizarGradoPorCodigo(Long alumnoId, String deporte, String nuevoGrado) {
		// Buscar el AlumnoDeporte
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		// Validar que el deporte admite grados (sin sistema de grados: Pilates, Defensa Personal)
		// y buscar el grado en el sistema de su disciplina
		Grado grado = resolverGrado(deporte, nuevoGrado);
		com.taemoi.project.repositories.AlumnoDeporteRepository.GradoConfirmado antes = ascensos
				.bloquear(alumnoDeporte.getId())
				.orElseThrow(() -> new IllegalArgumentException(NO_TIENE_EL_DEPORTE + deporte));

		// Actualizar grado y fecha
		Long gradoAnterior = alumnoDeporte.getGrado() == null ? null : alumnoDeporte.getGrado().getId();
		alumnoDeporte.setGrado(grado);
		alumnoDeporte.setFechaGrado(new Date());
		// Rallas hacia el examen (decisión 510): con otro grado vuelven a 0, por cualquier ruta que llegue aquí.
		rallas.ponerACeroPorCambioDeGrado(alumnoDeporte, gradoAnterior, grado == null ? null : grado.getId());

		// «Apto quitado a mano» (V32_11): solo un grado distinto lo limpia (con el mismo, como un cambio de fecha).
		// Con otro grado tampoco se arrastra el apto del anterior: se decide de nuevo por la regla automática.
		if (!java.util.Objects.equals(gradoAnterior, grado == null ? null : grado.getId())) {
			alumnoDeporte.setAptoQuitadoAMano(false);
			alumnoDeporte.setAptoParaExamen(false);
		}
		// Recalcular aptitud para examen
		recalcularAptoAutomatico(alumnoDeporte);

		// Con el grado ya escrito: la subida apunta a la inscripción.
		AlumnoDeporte guardado = alumnoDeporteRepository.saveAndFlush(alumnoDeporte);
		ascensos.alCambiar(guardado, antes, grado);
		return guardado;
	}

	@Override
	public AlumnoDeporte actualizarAptoParaExamen(Long alumnoId, String deporte, Boolean aptoParaExamen) {
		// Buscar el AlumnoDeporte
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		// Una persona decide el apto: quitarlo deja el indicador (V32_11) para que la tarea nocturna no lo vuelva a
		// poner hasta el siguiente cambio de grado; ponerlo lo limpia. Los dos campos van en el mismo UPDATE.
		if (Boolean.TRUE.equals(aptoParaExamen)) {
			alumnoDeporte.ponerAptoAMano();
		} else if (Boolean.FALSE.equals(aptoParaExamen)) {
			alumnoDeporte.quitarAptoAMano();
		} else {
			// Como antes: null no es válido y lo rechaza la validación de la entidad (los llamantes ya lo filtran).
			alumnoDeporte.setAptoParaExamen(null);
		}

		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte actualizarFechaGrado(Long alumnoId, String deporte, java.util.Date fechaGrado) {
		// Buscar el AlumnoDeporte
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		// Validar que el deporte admite grados
		if (!progresion.tieneProgresion(deporte)) {
			throw new IllegalArgumentException(
					"El deporte " + deporte + " no tiene sistema de grados");
		}

		// Actualizar fecha de grado
		alumnoDeporte.setFechaGrado(fechaGrado);

		// Recalcular aptitud para examen basado en la nueva fecha; si una persona lo quitó (V32_11), sigue sin apto
		recalcularAptoAutomatico(alumnoDeporte);

		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte actualizarFechaAlta(Long alumnoId, String deporte, java.util.Date fechaAlta) {
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		alumnoDeporte.setFechaAlta(fechaAlta);
		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte actualizarFechaBaja(Long alumnoId, String deporte, java.util.Date fechaBaja) {
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		alumnoDeporte.setFechaBaja(fechaBaja);
		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte actualizarFechaAltaInicial(Long alumnoId, String deporte, java.util.Date fechaAltaInicial) {
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		alumnoDeporte.setFechaAltaInicial(fechaAltaInicial);
		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte actualizarTipoTarifa(Long alumnoId, String deporte, String tipoTarifa) {
		return actualizarTarifa(alumnoId, deporte, tipoTarifa == null ? null : tipoTarifa);
	}

	@Override
	public AlumnoDeporte actualizarTarifa(Long alumnoId, String deporte, String codigoTarifa) {
		if (codigoTarifa != null) {
			// Código que no es de la organización: el mismo error que daba TipoTarifa.valueOf
			tarifas.validarCodigo(codigoTarifa);
		}
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		tarifas.asignarTarifa(alumnoDeporte, codigoTarifa);
		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte actualizarCuantiaTarifa(Long alumnoId, String deporte, Double cuantiaTarifa) {
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		// Decisión 297 (ronda 3): una cuantía nueva, con 2 decimales como mucho y no negativa (400 sin guardar nada).
		ImporteCargo.exigirPrecioValidoSiCambia(cuantiaTarifa, alumnoDeporte.getCuantiaTarifa());
		// d597: cuantía a mano; personalizada si no es el precio de su tarifa con su rol (la misma, sin cambios)
		tarifas.fijarCuantia(alumnoDeporte, cuantiaTarifa);
		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte actualizarRolFamiliar(Long alumnoId, String deporte, String rolFamiliar) {
	    AlumnoDeporte alumnoDeporte = alumnoDeporteRepository
	            .findByAlumnoIdAndDeporte(alumnoId, deporte)
	            .orElseThrow(() -> new IllegalArgumentException(
	                    "El alumno no tiene asignado el deporte: " + deporte));

	    if (rolFamiliar == null || rolFamiliar.isBlank()) {
	        throw new IllegalArgumentException("rolFamiliar no puede ser nulo o vacío");
	    }

	    RolFamiliar rolEnum;
	    try {
	        rolEnum = RolFamiliar.valueOf(rolFamiliar.trim().toUpperCase(Locale.ROOT));
	    } catch (IllegalArgumentException e) {
	        throw new IllegalArgumentException("rolFamiliar inválido: " + rolFamiliar, e);
	    }

	    // d597: con otro rol, la marca se decide con el precio de la tarifa para el rol nuevo
	    tarifas.cambiarRolFamiliar(alumnoDeporte, rolEnum);
	    return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte actualizarGrupoFamiliar(Long alumnoId, String deporte, String grupoFamiliar) {
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		alumnoDeporte.setGrupoFamiliar(grupoFamiliar);
		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte actualizarTieneLicencia(Long alumnoId, String deporte, Boolean tieneLicencia) {
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		alumnoDeporte.setTieneLicencia(tieneLicencia);
		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte actualizarNumeroLicencia(Long alumnoId, String deporte, Integer numeroLicencia) {
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		alumnoDeporte.setNumeroLicencia(numeroLicencia);
		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte actualizarFechaLicencia(Long alumnoId, String deporte, java.util.Date fechaLicencia) {
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		alumnoDeporte.setFechaLicencia(fechaLicencia);
		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte actualizarCompetidor(Long alumnoId, String deporte, Boolean competidor) {
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		// Check if student has license before allowing them to become a competitor
		if (Boolean.TRUE.equals(competidor) && !Boolean.TRUE.equals(alumnoDeporte.getTieneLicencia())) {
			throw new IllegalArgumentException(
					"El alumno debe tener una licencia federativa activa para ser marcado como competidor");
		}

		alumnoDeporte.setCompetidor(competidor);

		// Categoría por edad si la disciplina tiene categorías (en Taemoi, solo taekwondo)
		if (Boolean.TRUE.equals(competidor) && categorias.asignaCategoriaPorEdad(deporte)) {
			Alumno alumno = alumnoDeporte.getAlumno();
			int edad = FechaUtils.calcularEdad(alumno.getFechaNacimiento());
			Categoria categoria = asignarCategoriaSegunEdad(deporte, edad);
			alumnoDeporte.setCategoria(categoria);
		} else if (Boolean.FALSE.equals(competidor)) {
			// If unmarking as competitor, remove categoria
			alumnoDeporte.setCategoria(null);
		}

		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	/**
	 * Categoría de la disciplina según la edad del competidor (catálogo de categorías, V28); null si la
	 * disciplina no tiene ninguna para esa edad.
	 */
	private Categoria asignarCategoriaSegunEdad(String deporte, int edad) {
		return categorias.categoriaPorEdad(deporte, edad).orElse(null);
	}

	@Override
	public AlumnoDeporte actualizarPeso(Long alumnoId, String deporte, Double peso) {
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		alumnoDeporte.setPeso(peso);
		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte actualizarFechaPeso(Long alumnoId, String deporte, java.util.Date fechaPeso) {
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		alumnoDeporte.setFechaPeso(fechaPeso);
		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte actualizarFechaAltaCompeticion(Long alumnoId, String deporte, java.util.Date fechaAltaCompeticion) {
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		alumnoDeporte.setFechaAltaCompeticion(fechaAltaCompeticion);
		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte actualizarFechaAltaCompetidorInicial(Long alumnoId, String deporte, java.util.Date fechaAltaCompetidorInicial) {
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		alumnoDeporte.setFechaAltaCompetidorInicial(fechaAltaCompetidorInicial);
		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte actualizarCategoria(Long alumnoId, String deporte, String categoriaNombre) {
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		// Validate categoria name is provided
		if (categoriaNombre == null || categoriaNombre.isBlank()) {
			throw new IllegalArgumentException("El nombre de la categoría no puede ser nulo o vacío");
		}

		// Look up categoria by name
		Categoria categoria = categoriaRepository.findByNombre(categoriaNombre.trim());
		if (categoria == null) {
			throw new IllegalArgumentException("Categoría no encontrada: " + categoriaNombre);
		}

		// Update categoria
		alumnoDeporte.setCategoria(categoria);
		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public AlumnoDeporte actualizarDatosCompetidor(Long alumnoId, String deporte, Boolean competidor,
			java.util.Date fechaAltaCompeticion, java.util.Date fechaAltaCompetidorInicial,
			String categoriaNombre, Double peso, java.util.Date fechaPeso) {
		AlumnoDeporte alumnoDeporte = alumnoDeporteRepository.findByAlumnoIdAndDeporte(alumnoId, deporte)
				.orElseThrow(() -> new IllegalArgumentException(
						"El alumno no tiene asignado el deporte: " + deporte));

		// Validar que tiene licencia antes de marcar como competidor
		if (Boolean.TRUE.equals(competidor) && !Boolean.TRUE.equals(alumnoDeporte.getTieneLicencia())) {
			throw new IllegalArgumentException(
					"El alumno debe tener una licencia federativa activa para ser marcado como competidor");
		}

		// Actualizar todos los campos en una sola transacción
		if (competidor != null) {
			alumnoDeporte.setCompetidor(competidor);

			// Categoría por edad si la disciplina tiene categorías (en Taemoi, solo taekwondo)
			if (Boolean.TRUE.equals(competidor) && categorias.asignaCategoriaPorEdad(deporte) && categoriaNombre == null) {
				Alumno alumno = alumnoDeporte.getAlumno();
				int edad = FechaUtils.calcularEdad(alumno.getFechaNacimiento());
				Categoria categoria = asignarCategoriaSegunEdad(deporte, edad);
				alumnoDeporte.setCategoria(categoria);
			} else if (Boolean.FALSE.equals(competidor)) {
				// If unmarking as competitor, remove categoria
				alumnoDeporte.setCategoria(null);
			}
		}

		if (fechaAltaCompeticion != null) {
			alumnoDeporte.setFechaAltaCompeticion(fechaAltaCompeticion);
		}

		if (fechaAltaCompetidorInicial != null) {
			alumnoDeporte.setFechaAltaCompetidorInicial(fechaAltaCompetidorInicial);
		}

		if (categoriaNombre != null && !categoriaNombre.isBlank()) {
			Categoria categoria = categoriaRepository.findByNombre(categoriaNombre.trim());
			if (categoria == null) {
				throw new IllegalArgumentException("Categoría no encontrada: " + categoriaNombre);
			}
			alumnoDeporte.setCategoria(categoria);
		}

		if (peso != null) {
			alumnoDeporte.setPeso(peso);
		}

		if (fechaPeso != null) {
			alumnoDeporte.setFechaPeso(fechaPeso);
		}

		Boolean competidorFinal = competidor != null ? competidor : alumnoDeporte.getCompetidor();
		if (Boolean.TRUE.equals(competidorFinal)
				&& categorias.asignaCategoriaPorEdad(deporte)
				&& alumnoDeporte.getCategoria() == null) {
			int edad = FechaUtils.calcularEdad(alumnoDeporte.getAlumno().getFechaNacimiento());
			Categoria categoria = asignarCategoriaSegunEdad(deporte, edad);
			alumnoDeporte.setCategoria(categoria);
		}

		return alumnoDeporteRepository.save(alumnoDeporte);
	}

	@Override
	public String calcularSiguienteGrado(AlumnoDeporte alumnoDeporte) {
		// Validar que tiene grado actual
		if (alumnoDeporte.getGrado() == null) {
			return null;
		}

		String disciplina = alumnoDeporte.getDeporte();

		// Grupo de edad por disciplina.edad_adulto (año natural)
		boolean esMenor = catalogo.esMenorPorAnioNatural(alumnoDeporte.getAlumno().getFechaNacimiento(), disciplina);

		// Siguiente grado del sistema de la disciplina (orden + aplica_a), con los códigos de cada escuela
		return progresion.obtenerSiguienteGrado(disciplina, esMenor, alumnoDeporte.getGrado().getCodigo())
				.map(Grado::getCodigo)
				.orElse(null);
	}

	@Override
	public boolean esAptoParaExamen(AlumnoDeporte alumnoDeporte) {
		return cumpleTiempoEnGrado(alumnoDeporte) && alumnoDeporte.permiteAptoAutomatico();
	}

	/**
	 * Recálculo del apto sin una persona (cambio de grado o de fecha): la misma regla que {@link #esAptoParaExamen},
	 * sin quitar el apto que puso una persona cuando lo único que falta es lo de las rallas o el grado es PUM o DAN
	 * ({@link AlumnoDeporte#recalcularApto(boolean, boolean)}).
	 */
	private void recalcularAptoAutomatico(AlumnoDeporte alumnoDeporte) {
		alumnoDeporte.recalcularApto(cumpleTiempoEnGrado(alumnoDeporte), alumnoDeporte.permiteAptoAutomatico());
	}

	@Override
	public boolean cumpleTiempoEnGrado(AlumnoDeporte alumnoDeporte) {
		return evaluadorCumpleTiempoEnGrado().test(alumnoDeporte);
	}

	@Override
	public java.util.function.Predicate<AlumnoDeporte> evaluadorCumpleTiempoEnGrado() {
		// Una sola regla: la de evaluadorTiempoEnGrado; donde no se puede medir, no cumple.
		java.util.function.Function<AlumnoDeporte, java.util.Optional<TiempoEnGrado>> tiempo = evaluadorTiempoEnGrado();
		return alumnoDeporte -> tiempo.apply(alumnoDeporte).map(TiempoEnGrado::cumple).orElse(false);
	}

	@Override
	public java.util.function.Function<AlumnoDeporte, java.util.Optional<TiempoEnGrado>> evaluadorTiempoEnGrado() {
		java.util.Map<String, Boolean> conProgresion = new java.util.HashMap<>();
		java.util.Map<String, Long> meses = new java.util.HashMap<>();
		// edad_adulto una sola vez por disciplina en cada evaluador (uno por petición; sin caché compartida)
		java.util.Map<String, Integer> edadesAdulto = new java.util.HashMap<>();
		int anioActual = LocalDate.now().getYear();
		return alumnoDeporte -> {
			// Deportes sin grados no tienen exámenes
			String disciplina = alumnoDeporte.getDeporte();
			if (disciplina == null || !conProgresion.computeIfAbsent(disciplina, progresion::tieneProgresion)) {
				return java.util.Optional.empty();
			}

			// Verificar que tiene grado y fecha de grado
			if (alumnoDeporte.getGrado() == null || alumnoDeporte.getFechaGrado() == null) {
				return java.util.Optional.empty();
			}

			// Convertir fecha grado a LocalDate (manejar java.sql.Date que no soporta toInstant())
			LocalDate fechaGrado = PlazoGrado.comoLocalDate(alumnoDeporte.getFechaGrado());

			// Grupo de edad por disciplina.edad_adulto (año natural); meses del grado en su sistema
			Date fechaNacimiento = alumnoDeporte.getAlumno().getFechaNacimiento();
			boolean esMenor = fechaNacimiento == null
					|| com.taemoi.project.services.CatalogoDisciplinasService.esMenorPorAnioNatural(fechaNacimiento,
							edadesAdulto.computeIfAbsent(disciplina, catalogo::obtenerEdadAdulto), anioActual);
			String codigoGrado = alumnoDeporte.getGrado().getCodigo();
			long mesesRequeridos = meses.computeIfAbsent(disciplina + "|" + codigoGrado + "|" + esMenor,
					k -> progresion.obtenerMesesRequeridos(disciplina, codigoGrado, esMenor));

			// Sin periodo definido (Long.MAX_VALUE), nunca; si no, el día en que se cumplen ya cuenta.
			// Misma regla que la tarea nocturna «apto por tiempo» (AptoExamenPorTiempoService).
			if (mesesRequeridos == Long.MAX_VALUE) {
				return java.util.Optional.empty();
			}
			LocalDate hoy = LocalDate.now();
			return java.util.Optional.of(new TiempoEnGrado(PlazoGrado.cumplido(fechaGrado, mesesRequeridos, hoy),
					PlazoGrado.mesesQueFaltan(fechaGrado, mesesRequeridos, hoy)));
		};
	}

	@Override
	public void actualizarAptitudParaExamen(Long alumnoId) {
		List<AlumnoDeporte> deportes = alumnoDeporteRepository.findByAlumnoId(alumnoId);

		for (AlumnoDeporte alumnoDeporte : deportes) {
			if (alumnoDeporte.getActivo()) {
				// Mismo recálculo que el cambio de fecha: si una persona lo quitó (V32_11), sigue sin apto
				recalcularAptoAutomatico(alumnoDeporte);
				alumnoDeporteRepository.save(alumnoDeporte);
			}
		}
	}

	@Override
	public List<AlumnoDeporte> obtenerAptosParaExamenPorDeporte(String deporte) {
		return alumnoDeporteRepository.findAptosParaExamenPorDeporte(deporte);
	}

	@Override
	public boolean alumnoTieneDeporte(Long alumnoId, String deporte) {
		return alumnoDeporteRepository.existsByAlumnoIdAndDeporte(alumnoId, deporte);
	}

	@Override
	public long contarDeportesActivos(Long alumnoId) {
		return alumnoDeporteRepository.countByAlumnoIdAndActivoTrue(alumnoId);
	}

	@Override
	public Optional<AlumnoDeporte> obtenerPorIdConRelaciones(Long id) {
		return alumnoDeporteRepository.findByIdWithRelaciones(id);
	}
}
