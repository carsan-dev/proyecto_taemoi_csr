package com.taemoi.project.services;

import java.io.IOException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.Period;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.function.Predicate;

import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import com.taemoi.project.dtos.response.AlumnoSaludDTO;
import com.taemoi.project.dtos.response.ProfesorDTOs;
import com.taemoi.project.dtos.response.TurnoDeGrupoResumenDTO;
import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.entities.AsignacionProfesor;
import com.taemoi.project.entities.Disciplina;
import com.taemoi.project.entities.Grado;
import com.taemoi.project.entities.Imagen;
import com.taemoi.project.entities.ProductoAlumno;
import com.taemoi.project.entities.ReglaRallas;
import com.taemoi.project.entities.RolAsignacionProfesor;
import com.taemoi.project.entities.Tutor;
import com.taemoi.project.organizacion.AlcanceActual;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.AlumnoDeporteRepository;
import com.taemoi.project.repositories.AsignacionProfesorRepository;
import com.taemoi.project.repositories.TurnoRepository;
import com.taemoi.project.repositories.TutorRepository;
import com.taemoi.project.utils.ImporteCargo;

import jakarta.persistence.EntityManager;

/**
 * Lectura del profesor con sus grupos (entrega 7, pieza E7-1; fase3-e7-profesor.md D7-9 a D7-13).
 *
 * <p><b>Filtro único: {@code alcance.grupos()}</b> (D7-11), como {@code CajaService.alumnosDeMisGrupos}. Nunca
 * {@code GestionPorSede.restriccion()} (no restringe al profesor), {@code PredicadosAlcance.alumnos(alcance)} ni
 * {@code AccesoRecursos.alumno/grupo(id, 'LEER')}, que también conceden por las sedes del responsable: en la sesión
 * R+Pr (decisión 371) las sedes no abren nada aquí. Pieza E8-1 (decisión 217, D8-15): P o G con PROFESOR tienen alcance
 * total y sus grupos; aquí cuentan solo los grupos (sin asignaciones, lista vacía o 403), nunca el total. El
 * {@code @PreAuthorize} del controlador ya filtra; el servicio lo vuelve a comprobar.
 *
 * <p>Escuela: Grupo, Alumno, AlumnoDeporte, Tutor y Sede se acotan por {@code @TenantId};
 * {@code asignacion_profesor} no es {@code EntidadOrganizacion} y se consulta con {@code organizacion_id} explícito.
 * Solo alumnos activos (D7-13): un alumno de baja de su grupo da 404. Las respuestas son {@link ProfesorDTOs}, sin datos
 * de más (D7-12).
 */
@Service
public class ProfesorService {

	private static final String GRADO_ROJO = CatalogoLegadoTaemoi.GRADO_ROJO;

	/** D7-17: 409 en la ruta del profesor si el deporte ya tiene un cargo de pase sin pagar ni cancelar. */
	public static final String PASE_PENDIENTE = "Ya hay un pase pendiente de cobro para este deporte";

	private final EntityManager em;
	private final AlcanceActual alcanceActual;
	private final AsignacionProfesorRepository asignaciones;
	private final TutorRepository tutores;
	private final ProgresionGradosService progresionGrados;
	private final CatalogoDisciplinasService catalogoDisciplinas;
	private final ComportamientoLegadoService comportamientoLegado;
	private final AlumnoSaludService alumnoSalud;
	private final PDFService pdf;
	private final AlumnoDeporteService alumnoDeportes;
	private final AlumnoService alumnos;
	private final AlumnoDeporteRepository inscripciones;
	private final ProductosCatalogoService productosCatalogo;
	private final RegistroAccionesProfesor registro;
	private final TurnoRepository turnos;
	private final RallasService rallas;
	private final PendienteVencidoService pagos;

	public ProfesorService(EntityManager em, AlcanceActual alcanceActual, AsignacionProfesorRepository asignaciones,
			TutorRepository tutores, ProgresionGradosService progresionGrados,
			CatalogoDisciplinasService catalogoDisciplinas, ComportamientoLegadoService comportamientoLegado,
			AlumnoSaludService alumnoSalud, PDFService pdf, AlumnoDeporteService alumnoDeportes, AlumnoService alumnos,
			AlumnoDeporteRepository inscripciones, ProductosCatalogoService productosCatalogo,
			RegistroAccionesProfesor registro, TurnoRepository turnos, RallasService rallas,
			PendienteVencidoService pagos) {
		this.em = em;
		this.alcanceActual = alcanceActual;
		this.asignaciones = asignaciones;
		this.tutores = tutores;
		this.progresionGrados = progresionGrados;
		this.catalogoDisciplinas = catalogoDisciplinas;
		this.comportamientoLegado = comportamientoLegado;
		this.alumnoSalud = alumnoSalud;
		this.pdf = pdf;
		this.alumnoDeportes = alumnoDeportes;
		this.alumnos = alumnos;
		this.inscripciones = inscripciones;
		this.productosCatalogo = productosCatalogo;
		this.registro = registro;
		this.turnos = turnos;
		this.rallas = rallas;
		this.pagos = pagos;
	}

	/**
	 * Sus grupos (§5.1), por nombre: sede, su rol, disciplina, nº de alumnos activos y sus turnos (pieza 8b-3o: los de
	 * todos sus grupos en una consulta, la misma que el resumen de gestión). Sin grupos, lista vacía.
	 * Cuenta como Grupos en gestión (decisión 310): alumno activo que, si tiene alguna inscripción, la tiene activa en la
	 * disciplina del grupo (sin ninguna inscripción, entra).
	 */
	@Transactional(readOnly = true)
	public List<ProfesorDTOs.Grupo> misGrupos() {
		Set<Long> grupos = gruposDelProfesor();
		if (grupos.isEmpty()) {
			return List.of();
		}
		Map<Long, RolAsignacionProfesor> roles = rolesEnSusGrupos(grupos);
		Map<Long, Long> activos = new HashMap<>();
		for (Object[] f : em.createQuery("""
				SELECT g.id, COUNT(DISTINCT a.id) FROM Grupo g JOIN g.alumnos a
				WHERE g.id IN :grupos AND a.activo = TRUE AND (NOT EXISTS (SELECT ad.id FROM AlumnoDeporte ad
				WHERE ad.alumno = a) OR EXISTS (SELECT ad2.id FROM AlumnoDeporte ad2 WHERE ad2.alumno = a
				AND ad2.activo = TRUE AND ad2.disciplina.codigo = g.disciplina.codigo)) GROUP BY g.id""", Object[].class)
				.setParameter("grupos", grupos).getResultList()) {
			activos.put((Long) f[0], (Long) f[1]);
		}
		Map<Long, List<TurnoDeGrupoResumenDTO>> turnosPorGrupo = new HashMap<>();
		for (Object[] f : turnos.findResumenPorGrupos(grupos)) {
			turnosPorGrupo.computeIfAbsent((Long) f[0], k -> new ArrayList<>())
					.add(new TurnoDeGrupoResumenDTO((Long) f[1], (String) f[2], (String) f[3], (String) f[4]));
		}
		List<ProfesorDTOs.Grupo> resultado = new ArrayList<>();
		for (Object[] f : em.createQuery("""
				SELECT g.id, g.nombre, g.sedeId, s.nombre, d.codigo, d.nombre
				FROM Grupo g LEFT JOIN g.disciplina d LEFT JOIN Sede s ON s.id = g.sedeId
				WHERE g.id IN :grupos ORDER BY g.nombre, g.id""", Object[].class)
				.setParameter("grupos", grupos).getResultList()) {
			Long id = (Long) f[0];
			resultado.add(new ProfesorDTOs.Grupo(id, (String) f[1], sede((Long) f[2], (String) f[3]), roles.get(id),
					activos.getOrDefault(id, 0L), f[4] == null ? null
							: new ProfesorDTOs.Disciplina((String) f[4], (String) f[5]),
					List.copyOf(turnosPorGrupo.getOrDefault(id, List.of()))));
		}
		return resultado;
	}

	/**
	 * Alumnos ACTIVOS de un grupo suyo (§5.2), por nombre, apellidos e id (el orden de Pasar lista), cada uno con el id
	 * de su foto y sus deportes activos (grado con nombre, fecha de grado y apto). Sin N+1. Grupo que no
	 * es suyo → 403. La condición del {@code LEFT JOIN} solo quita el id de la foto de un anonimizado: no cambia quién
	 * sale en la lista. Mismo criterio que Grupos en gestión (decisión 310): sale el alumno activo que, si tiene alguna
	 * inscripción, la tiene activa en la disciplina del grupo (sin ninguna inscripción, sale). {@code cumpleTiempo}: un
	 * evaluador por petición, como el listado de Alumnos (recuerda progresión, meses y edad adulta: las consultas crecen
	 * con los grados distintos, no con los alumnos); la fecha de nacimiento solo se usa para medir, no sale.
	 * {@code pagosVencidos}: una consulta para todos.
	 */
	@Transactional(readOnly = true)
	public List<ProfesorDTOs.AlumnoDeGrupo> alumnosDelGrupo(Long grupoId) {
		if (grupoId == null || !gruposDelProfesor().contains(grupoId)) {
			throw new AccessDeniedException("Acceso denegado.");
		}
		List<String> disciplinaDelGrupo = em.createQuery(
				"SELECT d.codigo FROM Grupo g LEFT JOIN g.disciplina d WHERE g.id = :grupo", String.class)
				.setParameter("grupo", grupoId).getResultList();
		if (disciplinaDelGrupo.isEmpty()) {
			throw new AccessDeniedException("Acceso denegado.");
		}
		String disciplina = disciplinaDelGrupo.get(0);
		Map<Long, ProfesorDTOs.AlumnoDeGrupo> porAlumno = new LinkedHashMap<>();
		for (Object[] f : em.createQuery("""
				SELECT a.id, a.nombre, a.apellidos, foto.id, a.genero FROM Grupo g JOIN g.alumnos a
				LEFT JOIN a.fotoAlumno foto ON a.anonimizadoEn IS NULL
				WHERE g.id = :grupo AND a.activo = TRUE AND (NOT EXISTS (SELECT ad.id FROM AlumnoDeporte ad
				WHERE ad.alumno = a) OR EXISTS (SELECT ad2.id FROM AlumnoDeporte ad2 WHERE ad2.alumno = a
				AND ad2.activo = TRUE AND ad2.disciplina.codigo = g.disciplina.codigo))
				ORDER BY a.nombre, a.apellidos, a.id""", Object[].class)
				.setParameter("grupo", grupoId).getResultList()) {
			porAlumno.put((Long) f[0], new ProfesorDTOs.AlumnoDeGrupo((Long) f[0], (String) f[1], (String) f[2],
					(Long) f[3], new ArrayList<>(), genero(f[4]), null));
		}
		Predicate<AlumnoDeporte> cumpleTiempo = alumnoDeportes.evaluadorCumpleTiempoEnGrado();
		for (FilaDeporte d : deportesActivos(porAlumno.keySet())) {
			porAlumno.get(d.alumnoId()).deportes().add(new ProfesorDTOs.DeporteEnLista(d.codigo(), d.nombre(),
					grado(d.grado()), d.fechaGrado(), d.apto(), d.codigo().equals(disciplina), d.mediasRallas(),
					d.aplicaRallas(), cumpleTiempo.test(paraMedirTiempo(d))));
		}
		Map<Long, List<String>> vencidos = pagos.tiposVencidosDeAlumnos(porAlumno.keySet());
		return porAlumno.values().stream().map(a -> new ProfesorDTOs.AlumnoDeGrupo(a.id(), a.nombre(), a.apellidos(),
				a.fotoId(), List.copyOf(a.deportes()), a.genero(), vencidos.get(a.id()))).toList();
	}

	/**
	 * Foto de un alumno de sus grupos. Si no comparte ningún grupo → 403, sin revelar si existe ni si tiene foto; de baja
	 * (D7-13), anonimizado o sin foto → {@code null}, que la ruta responde con 404. Anonimizar ya borra la foto: la
	 * condición es una defensa extra.
	 */
	@Transactional(readOnly = true)
	public Imagen fotoDelAlumno(Long alumnoId) {
		Set<Long> grupos = gruposDelProfesor();
		if (alumnoId == null || grupos.isEmpty()) {
			throw new AccessDeniedException("Acceso denegado.");
		}
		Long compartidos = em.createQuery(
				"SELECT COUNT(g.id) FROM Grupo g JOIN g.alumnos a WHERE a.id = :alumno AND g.id IN :grupos", Long.class)
				.setParameter("alumno", alumnoId).setParameter("grupos", grupos).getSingleResult();
		if (compartidos == null || compartidos == 0) {
			throw new AccessDeniedException("Acceso denegado.");
		}
		return em.createQuery("""
				SELECT foto FROM Alumno a JOIN a.fotoAlumno foto
				WHERE a.id = :alumno AND a.activo = TRUE AND a.anonimizadoEn IS NULL""", Imagen.class)
				.setParameter("alumno", alumnoId).getResultStream().findFirst().orElse(null);
	}

	/**
	 * Ficha reducida de un alumno de sus grupos (§5.3): edad, los grupos que comparte con él, teléfonos de contacto
	 * (D7-2) y deportes con grado, fecha, apto e indicadores de pase. Si no comparte ningún grupo → 403; de baja → 404.
	 */
	@Transactional(readOnly = true)
	public ProfesorDTOs.Ficha ficha(Long alumnoId) {
		Set<Long> grupos = gruposDelProfesor();
		if (alumnoId == null || grupos.isEmpty()) {
			throw new AccessDeniedException("Acceso denegado.");
		}
		List<ProfesorDTOs.GrupoCompartido> compartidos = new ArrayList<>();
		Set<String> disciplinasCompartidas = new HashSet<>();
		for (Object[] f : em.createQuery("""
				SELECT g.id, g.nombre, g.sedeId, s.nombre, d.codigo
				FROM Grupo g JOIN g.alumnos a LEFT JOIN g.disciplina d LEFT JOIN Sede s ON s.id = g.sedeId
				WHERE a.id = :alumno AND g.id IN :grupos ORDER BY g.nombre, g.id""", Object[].class)
				.setParameter("alumno", alumnoId).setParameter("grupos", grupos).getResultList()) {
			compartidos.add(new ProfesorDTOs.GrupoCompartido((Long) f[0], (String) f[1], sede((Long) f[2], (String) f[3]),
					(String) f[4], rallas.puedeCambiar((Long) f[0], (Long) f[2])));
			if (f[4] != null) {
				disciplinasCompartidas.add((String) f[4]);
			}
		}
		if (compartidos.isEmpty()) {
			throw new AccessDeniedException("Acceso denegado.");
		}
		List<Object[]> datos = em.createQuery("""
				SELECT a.nombre, a.apellidos, a.fechaNacimiento, a.telefono, a.telefono2, a.genero
				FROM Alumno a WHERE a.id = :alumno AND a.activo = TRUE""", Object[].class)
				.setParameter("alumno", alumnoId).getResultList();
		if (datos.isEmpty()) {
			throw new NoSuchElementException("El alumno no existe o está de baja.");
		}
		Object[] alumno = datos.get(0);
		String nombre = (String) alumno[0];
		String apellidos = (String) alumno[1];
		Date nacimiento = (Date) alumno[2];

		List<ProfesorDTOs.Contacto> contacto = new ArrayList<>();
		for (Object telefono : new Object[] { alumno[3], alumno[4] }) {
			String t = telefono == null ? "" : telefono.toString().strip();
			if (!t.isEmpty()) {
				contacto.add(new ProfesorDTOs.Contacto("ALUMNO", nombre, apellidos, null, t));
			}
		}
		for (Tutor tutor : tutores.findByAlumnoIdOrderByOrdenAscIdAsc(alumnoId)) {
			String t = tutor.getTelefono() == null ? "" : tutor.getTelefono().strip();
			if (!t.isEmpty()) {
				contacto.add(new ProfesorDTOs.Contacto("TUTOR", tutor.getNombre(), tutor.getApellidos(),
						tutor.getParentesco(), t));
			}
		}

		boolean legado = comportamientoLegado.activo();
		Predicate<AlumnoDeporte> cumpleTiempo = alumnoDeportes.evaluadorCumpleTiempoEnGrado();
		List<ProfesorDTOs.DeporteDelAlumno> deportes = new ArrayList<>();
		for (FilaDeporte d : deportesActivos(List.of(alumnoId))) {
			boolean deMisGrupos = disciplinasCompartidas.contains(d.codigo());
			Grado siguiente = siguienteGrado(d);
			deportes.add(new ProfesorDTOs.DeporteDelAlumno(d.codigo(), d.nombre(), grado(d.grado()), d.fechaGrado(),
					d.apto(), deMisGrupos, deMisGrupos && siguiente != null, grado(siguiente),
					pideRojoBordado(legado, siguiente == null ? null : siguiente.getCodigo()), d.mediasRallas(),
					d.aplicaRallas(), cumpleTiempo.test(paraMedirTiempo(d))));
		}
		return new ProfesorDTOs.Ficha(alumnoId, nombre, apellidos, edad(aLocalDate(nacimiento)), List.copyOf(compartidos),
				List.copyOf(contacto), List.copyOf(deportes), genero(alumno[5]),
				pagos.tiposVencidosDeAlumnos(List.of(alumnoId)).get(alumnoId));
	}

	/** {@code "FEMENINO"}, {@code "MASCULINO"} o {@code null} (decisión 513 d), como en Pasar lista. */
	private static String genero(Object genero) {
		return genero instanceof Enum<?> valor ? valor.name() : null;
	}

	/**
	 * Salud de un alumno de sus grupos, a petición (pieza E7-2, D7-14). Se comprueba antes de leer que el alumno está en
	 * alguno de sus grupos (403) y activo (404, D7-13); la lectura la registra {@link AlumnoSaludService#obtenerComoProfesor}
	 * en esta misma transacción (de escritura: el evento se inserta aquí; si no se puede registrar, no se lee). Un 403/404
	 * no deja evento de salud.
	 */
	@Transactional
	public AlumnoSaludDTO salud(Long alumnoId) {
		Set<Long> grupos = gruposDelProfesor();
		if (alumnoId == null || grupos.isEmpty()) {
			throw new AccessDeniedException("Acceso denegado.");
		}
		Long compartidos = em.createQuery(
				"SELECT COUNT(g.id) FROM Grupo g JOIN g.alumnos a WHERE a.id = :alumno AND g.id IN :grupos", Long.class)
				.setParameter("alumno", alumnoId).setParameter("grupos", grupos).getSingleResult();
		if (compartidos == null || compartidos == 0) {
			throw new AccessDeniedException("Acceso denegado.");
		}
		List<Boolean> activo = em.createQuery("SELECT a.activo FROM Alumno a WHERE a.id = :alumno", Boolean.class)
				.setParameter("alumno", alumnoId).getResultList();
		if (activo.isEmpty() || !Boolean.TRUE.equals(activo.get(0))) {
			throw new NoSuchElementException("El alumno no existe o está de baja.");
		}
		return alumnoSalud.obtenerComoProfesor(alumnoId);
	}

	/** Años admitidos en la hoja de asistencia (400 fuera de ellos). */
	static final int ANIO_MINIMO = 1900;
	static final int ANIO_MAXIMO = 2999;

	/**
	 * Hoja de asistencia de un grupo suyo para un mes (pieza E7-2, D7-15): los turnos de ESE grupo por id (nunca por
	 * nombre ni por día) y solo sus alumnos activos ({@link PDFService#generarListadoAsistenciaPorTurnos}). Grupo que no es
	 * suyo → 403; año o mes fuera de rango → 400. Sin datos de salud.
	 */
	@Transactional(readOnly = true)
	public byte[] asistencia(Long grupoId, int year, int month) throws IOException {
		return asistencia(grupoId, year, month, false);
	}

	/** Como {@link #asistencia(Long, int, int)}; con {@code marcada}, la rejilla sale con lo guardado en «pasar lista». */
	@Transactional(readOnly = true)
	public byte[] asistencia(Long grupoId, int year, int month, boolean marcada) throws IOException {
		if (grupoId == null || !gruposDelProfesor().contains(grupoId)) {
			throw new AccessDeniedException("Acceso denegado.");
		}
		if (year < ANIO_MINIMO || year > ANIO_MAXIMO || month < 1 || month > 12) {
			throw new IllegalArgumentException("El año o el mes no son válidos.");
		}
		List<Long> turnos = em.createQuery("SELECT t.id FROM Turno t WHERE t.grupo.id = :grupo ORDER BY t.id", Long.class)
				.setParameter("grupo", grupoId).getResultList();
		return marcada ? pdf.generarListadoAsistenciaPorTurnos(year, month, turnos, true)
				: pdf.generarListadoAsistenciaPorTurnos(year, month, turnos);
	}

	// ------------------------------------------------------------------ grados (pieza E7-3)

	/**
	 * Marca o quita el apto de un alumno de sus grupos en un deporte de sus grupos (D7-16): el servicio de gestión
	 * ({@link AlumnoDeporteService#actualizarAptoParaExamen}), con su registro {@code APTO_CAMBIADO}. Ver
	 * {@link #exigirDeporteDeMisGrupos} para el 403/404.
	 */
	@Transactional
	public ProfesorDTOs.DeporteDelAlumno actualizarApto(Long alumnoId, String deporte, Boolean aptoParaExamen) {
		exigirDeporteDeMisGrupos(alumnoId, deporte);
		if (aptoParaExamen == null) {
			throw new IllegalArgumentException("El campo aptoParaExamen es requerido");
		}
		AlumnoDeporte inscripcion = alumnoDeportes.actualizarAptoParaExamen(alumnoId, deporte, aptoParaExamen);
		Map<String, Object> valores = new LinkedHashMap<>();
		valores.put("alumno", alumnoId);
		valores.put("alumnoDeporte", inscripcion.getId());
		valores.put("apto", Boolean.TRUE.equals(inscripcion.getAptoParaExamen()));
		registro.registrar(RegistroAccionesProfesor.Accion.APTO_CAMBIADO, ruta(alumnoId, deporte, "apto"), valores);
		return deporteDelAlumno(inscripcion);
	}

	/**
	 * Corrige la fecha de grado ({@code yyyy-MM-dd}) con el servicio de gestión
	 * ({@link AlumnoDeporteService#actualizarFechaGrado}, que recalcula el apto), con su registro
	 * {@code FECHA_GRADO_CAMBIADA} (sin la fecha: solo ids y el apto resultante).
	 */
	@Transactional
	public ProfesorDTOs.DeporteDelAlumno actualizarFechaGrado(Long alumnoId, String deporte, String fechaGrado) {
		exigirDeporteDeMisGrupos(alumnoId, deporte);
		if (fechaGrado == null) {
			throw new IllegalArgumentException("La fecha de grado es requerida");
		}
		LocalDate fecha;
		try {
			fecha = LocalDate.parse(fechaGrado.strip());
		} catch (DateTimeParseException ex) {
			throw new IllegalArgumentException("La fecha de grado no es válida");
		}
		AlumnoDeporte inscripcion = alumnoDeportes.actualizarFechaGrado(alumnoId, deporte, java.sql.Date.valueOf(fecha));
		Map<String, Object> valores = new LinkedHashMap<>();
		valores.put("alumno", alumnoId);
		valores.put("alumnoDeporte", inscripcion.getId());
		valores.put("apto", Boolean.TRUE.equals(inscripcion.getAptoParaExamen()));
		registro.registrar(RegistroAccionesProfesor.Accion.FECHA_GRADO_CAMBIADA, ruta(alumnoId, deporte, "fecha-grado"),
				valores);
		return deporteDelAlumno(inscripcion);
	}

	/**
	 * Pase con derecho de examen o por recompensa (D7-16, D7-17): crea el cargo pendiente con el mismo código que
	 * gestión ({@link AlumnoService#crearCargoDePase}) y NO cambia el grado (sube al cobrar el cargo).
	 *
	 * <p>Doble pase: READ COMMITTED y, antes de nada más, la fila de {@code alumno_deporte} bloqueada
	 * ({@link AlumnoDeporteRepository#bloquearPorId}); con ella bloqueada, si el deporte ya tiene un cargo de pase sin
	 * pagar ni cancelar → 409 {@link #PASE_PENDIENTE} y no se crea nada. Una segunda petición simultánea espera al
	 * bloqueo y ve el cargo ya confirmado (con REPEATABLE READ vería la foto de antes de esperar). La inscripción no se
	 * carga en esta sesión antes del bloqueo (las comprobaciones son consultas escalares), así que su estado es el
	 * confirmado. Registro {@code PASE_EXAMEN} / {@code PASE_RECOMPENSA} con el cargo creado.
	 */
	@Transactional(isolation = Isolation.READ_COMMITTED)
	public ProfesorDTOs.PaseCreado pasarGrado(Long alumnoId, String deporte, boolean rojoBordado, boolean porRecompensa) {
		exigirDeporteDeMisGrupos(alumnoId, deporte);
		List<Long> ids = em.createQuery(
				"SELECT ad.id FROM AlumnoDeporte ad WHERE ad.alumno.id = :alumno AND ad.disciplina.codigo = :deporte",
				Long.class).setParameter("alumno", alumnoId).setParameter("deporte", deporte).getResultList();
		if (!ids.isEmpty()) {
			inscripciones.bloquearPorId(ids.get(0));
			if (tienePasePendiente(ids.get(0))) {
				throw new IllegalStateException(PASE_PENDIENTE);
			}
		}
		// Sin inscripción en el deporte, el servicio de gestión da su 400 («El alumno no tiene asignado el deporte»).
		ProductoAlumno cargo = alumnos.crearCargoDePase(alumnoId, deporte, rojoBordado, porRecompensa);
		AlumnoDeporte inscripcion = cargo.getAlumnoDeporte();
		Long productoId = cargo.getProducto() == null ? null : cargo.getProducto().getId();
		Long gradoSiguiente = productosCatalogo.buscarCodigoGradoConcedido(productoId, cargo.getConcepto())
				.flatMap(codigo -> progresionGrados.buscarGrado(deporte, codigo)).map(Grado::getId).orElse(null);
		Map<String, Object> valores = new LinkedHashMap<>();
		valores.put("alumno", alumnoId);
		valores.put("alumnoDeporte", inscripcion.getId());
		valores.put("gradoActual", inscripcion.getGrado() == null ? null : inscripcion.getGrado().getId());
		valores.put("gradoSiguiente", gradoSiguiente);
		valores.put("cargo", cargo.getId());
		registro.registrar(porRecompensa ? RegistroAccionesProfesor.Accion.PASE_RECOMPENSA
				: RegistroAccionesProfesor.Accion.PASE_EXAMEN,
				ruta(alumnoId, deporte, porRecompensa ? "pase-recompensa" : "pase-examen"), valores);
		BigDecimal importe = cargo.getPrecio() == null ? null : ImporteCargo.de(cargo);
		return new ProfesorDTOs.PaseCreado(deporteDelAlumno(inscripcion),
				new ProfesorDTOs.CargoDelPase(cargo.getId(), cargo.getConcepto(), importe));
	}

	/**
	 * Comprobación de las rutas de grados, además del {@code @acceso.alumnoDeMisGruposAsignados} del controlador, por
	 * este orden: el alumno está en alguno de sus grupos (403, sin revelar si existe), está activo (404, D7-13) y el
	 * deporte es el de la disciplina de alguno de esos grupos compartidos (403; el criterio de {@code deMisGrupos} en la
	 * ficha, §11 pregunta 2). Solo {@code alcance.grupos()}: nunca por sede ni por el alcance total.
	 */
	private void exigirDeporteDeMisGrupos(Long alumnoId, String deporte) {
		Set<Long> grupos = gruposDelProfesor();
		if (alumnoId == null || grupos.isEmpty()) {
			throw new AccessDeniedException("Acceso denegado.");
		}
		List<Object[]> compartidos = em.createQuery("""
				SELECT g.id, d.codigo FROM Grupo g JOIN g.alumnos a LEFT JOIN g.disciplina d
				WHERE a.id = :alumno AND g.id IN :grupos""", Object[].class)
				.setParameter("alumno", alumnoId).setParameter("grupos", grupos).getResultList();
		if (compartidos.isEmpty()) {
			throw new AccessDeniedException("Acceso denegado.");
		}
		List<Boolean> activo = em.createQuery("SELECT a.activo FROM Alumno a WHERE a.id = :alumno", Boolean.class)
				.setParameter("alumno", alumnoId).getResultList();
		if (activo.isEmpty() || !Boolean.TRUE.equals(activo.get(0))) {
			throw new NoSuchElementException("El alumno no existe o está de baja.");
		}
		boolean deSusGrupos = deporte != null && compartidos.stream().anyMatch(f -> deporte.equals(f[1]));
		if (!deSusGrupos) {
			throw new AccessDeniedException("Acceso denegado.");
		}
	}

	/**
	 * D7-17: cargo de pase pendiente de esa inscripción = {@code producto_alumno} del mismo {@code alumno_deporte_id}, sin
	 * pagar ni cancelar (el criterio de «Por cobrar»), cuyo producto concede grado
	 * ({@link ProductosCatalogoService#buscarCodigoGradoConcedido}, lo que mira el cobro para subir el grado).
	 */
	private boolean tienePasePendiente(Long alumnoDeporteId) {
		for (Object[] f : em.createQuery("""
				SELECT p.id, pa.concepto FROM ProductoAlumno pa LEFT JOIN pa.producto p
				WHERE pa.alumnoDeporte.id = :inscripcion AND (pa.pagado IS NULL OR pa.pagado = FALSE)
				AND pa.canceladoEn IS NULL""", Object[].class)
				.setParameter("inscripcion", alumnoDeporteId).getResultList()) {
			if (productosCatalogo.buscarCodigoGradoConcedido((Long) f[0], (String) f[1]).isPresent()) {
				return true;
			}
		}
		return false;
	}

	/** El deporte como lo pinta la ficha, recalculado tras el cambio (el deporte es de sus grupos: ya comprobado). */
	private ProfesorDTOs.DeporteDelAlumno deporteDelAlumno(AlumnoDeporte inscripcion) {
		FilaDeporte d = new FilaDeporte(inscripcion.getAlumno().getId(), inscripcion.getDisciplina().getCodigo(),
				inscripcion.getDisciplina().getNombre(), inscripcion.getGrado(), aLocalDate(inscripcion.getFechaGrado()),
				Boolean.TRUE.equals(inscripcion.getAptoParaExamen()), inscripcion.mediasRallasVisibles(),
				inscripcion.aplicaRallas(), inscripcion.getAlumno().getFechaNacimiento());
		Grado siguiente = siguienteGrado(d);
		return new ProfesorDTOs.DeporteDelAlumno(d.codigo(), d.nombre(), grado(d.grado()), d.fechaGrado(), d.apto(), true,
				siguiente != null, grado(siguiente),
				pideRojoBordado(comportamientoLegado.activo(), siguiente == null ? null : siguiente.getCodigo()),
				d.mediasRallas(), d.aplicaRallas(), alumnoDeportes.cumpleTiempoEnGrado(inscripcion));
	}

	private static String ruta(Long alumnoId, String deporte, String accion) {
		return "/api/profesor/alumnos/" + alumnoId + "/deportes/" + deporte + "/" + accion;
	}

	/**
	 * Misma regla que gestión ({@code esSiguienteGradoRojo} del frontend, D11): el pase pide elegir «Rojo» o «Rojo
	 * bordado» solo con el comportamiento de Taemoi y cuando el siguiente grado es {@code ROJO}.
	 */
	static boolean pideRojoBordado(boolean legado, String codigoSiguienteGrado) {
		return legado && GRADO_ROJO.equals(codigoSiguienteGrado);
	}

	// ------------------------------------------------------------------ apoyo

	/** {@code mediasRallas}: las visibles (nulas si las rallas no se usan); {@code aplicaRallas}: {@link ReglaRallas}; {@code nacimiento}: solo para medir, no sale. */
	private record FilaDeporte(Long alumnoId, String codigo, String nombre, Grado grado, LocalDate fechaGrado,
			boolean apto, Integer mediasRallas, boolean aplicaRallas, Date nacimiento) {
	}

	/** Deportes activos de esos alumnos (escuela activa por {@code @TenantId}): principal primero y por id. */
	private List<FilaDeporte> deportesActivos(Collection<Long> alumnos) {
		if (alumnos.isEmpty()) {
			return List.of();
		}
		List<FilaDeporte> filas = new ArrayList<>();
		for (Object[] f : em.createQuery("""
				SELECT ad.alumno.id, d.codigo, d.nombre, gr, ad.fechaGrado, ad.aptoParaExamen, ad.mediasRallas,
				       d.rallasActivas, al.fechaNacimiento
				FROM AlumnoDeporte ad JOIN ad.alumno al JOIN ad.disciplina d LEFT JOIN ad.grado gr
				WHERE ad.alumno.id IN :alumnos AND ad.activo = TRUE
				ORDER BY ad.alumno.id, ad.principal DESC, ad.id""", Object[].class)
				.setParameter("alumnos", alumnos).getResultList()) {
			Grado grado = (Grado) f[3];
			boolean aplica = ReglaRallas.aplica((Boolean) f[7], grado == null ? null : grado.getCodigo());
			Integer medias = aplica ? (f[6] == null ? 0 : ((Number) f[6]).intValue()) : null;
			filas.add(new FilaDeporte((Long) f[0], (String) f[1], (String) f[2], grado, aLocalDate((Date) f[4]),
					Boolean.TRUE.equals(f[5]), medias, aplica, (Date) f[8]));
		}
		return filas;
	}

	/**
	 * Inscripción en memoria (nunca se guarda) con lo que mira {@code evaluadorCumpleTiempoEnGrado}: disciplina, grado,
	 * fecha de grado y nacimiento. Así la lista sigue leyendo solo las columnas que usa, sin cargar las entidades.
	 */
	private static AlumnoDeporte paraMedirTiempo(FilaDeporte d) {
		Disciplina disciplina = new Disciplina();
		disciplina.setCodigo(d.codigo());
		Alumno alumno = new Alumno();
		alumno.setFechaNacimiento(d.nacimiento());
		AlumnoDeporte inscripcion = new AlumnoDeporte();
		inscripcion.setDisciplina(disciplina);
		inscripcion.setAlumno(alumno);
		inscripcion.setGrado(d.grado());
		inscripcion.setFechaGrado(d.fechaGrado() == null ? null : java.sql.Date.valueOf(d.fechaGrado()));
		return inscripcion;
	}

	/**
	 * Siguiente grado como en {@code AlumnoServiceImpl.pasarGradoInterno}: disciplina con grados y grado actual; grupo de
	 * edad por {@code disciplina.edad_adulto} (año natural). Sin siguiente (último grado o código fuera del sistema de la
	 * disciplina), {@code null}.
	 */
	private Grado siguienteGrado(FilaDeporte d) {
		if (d.grado() == null || !progresionGrados.tieneProgresion(d.codigo())) {
			return null;
		}
		boolean esMenor = catalogoDisciplinas.esMenorPorAnioNatural(d.nacimiento(), d.codigo());
		try {
			return progresionGrados.obtenerSiguienteGrado(d.codigo(), esMenor, d.grado().getCodigo()).orElse(null);
		} catch (IllegalArgumentException e) {
			return null;
		}
	}

	private ProfesorDTOs.Grado grado(Grado grado) {
		return grado == null ? null
				: new ProfesorDTOs.Grado(grado.getCodigo(), progresionGrados.obtenerNombreVisible(grado), grado.getColor1(),
						grado.getColor2());
	}

	/** Su rol en cada uno de sus grupos; {@code asignacion_profesor} con {@code organizacion_id} explícito. */
	private Map<Long, RolAsignacionProfesor> rolesEnSusGrupos(Set<Long> grupos) {
		Long organizacion = TenantContext.get();
		Long usuario = CobroService.usuarioActualId();
		Map<Long, RolAsignacionProfesor> roles = new HashMap<>();
		if (organizacion == null || usuario == null) {
			return roles;
		}
		for (AsignacionProfesor asignacion : asignaciones.findByUsuarioIdAndOrganizacionId(usuario, organizacion)) {
			if (grupos.contains(asignacion.getGrupoId())) {
				roles.put(asignacion.getGrupoId(), asignacion.getRol());
			}
		}
		return roles;
	}

	/**
	 * Decisión 324: deportes activos de esos alumnos por alumno, con la misma forma que {@link #alumnosDelGrupo}, para la
	 * lista de una clase. Pública porque esta clase va con proxy; quien llama ya ha comprobado el grupo. Un evaluador del
	 * tiempo por petición: las consultas crecen con los grados distintos, no con los alumnos.
	 */
	public Map<Long, List<ProfesorDTOs.DeporteEnLista>> deportesEnLista(Collection<Long> alumnos, String disciplina) {
		Map<Long, List<ProfesorDTOs.DeporteEnLista>> porAlumno = new HashMap<>();
		Predicate<AlumnoDeporte> cumpleTiempo = alumnoDeportes.evaluadorCumpleTiempoEnGrado();
		for (FilaDeporte d : deportesActivos(alumnos)) {
			porAlumno.computeIfAbsent(d.alumnoId(), k -> new ArrayList<>()).add(new ProfesorDTOs.DeporteEnLista(d.codigo(),
					d.nombre(), grado(d.grado()), d.fechaGrado(), d.apto(), d.codigo().equals(disciplina), d.mediasRallas(),
					d.aplicaRallas(), cumpleTiempo.test(paraMedirTiempo(d))));
		}
		return porAlumno;
	}

	/** Solo {@code alcance.grupos()}, también con alcance total (P o G con PROFESOR, E8-1): nunca un atajo por total. */
	private Set<Long> gruposDelProfesor() {
		return alcanceActual.obtener().grupos();
	}

	private static ProfesorDTOs.Sede sede(Long id, String nombre) {
		return id == null ? null : new ProfesorDTOs.Sede(id, nombre == null ? "Sede " + id : nombre);
	}

	private static Integer edad(LocalDate nacimiento) {
		return nacimiento == null ? null : Period.between(nacimiento, LocalDate.now()).getYears();
	}

	/** Como {@code FechaUtils}: {@code java.sql.Date} sin zona horaria. */
	private static LocalDate aLocalDate(Date fecha) {
		if (fecha == null) {
			return null;
		}
		if (fecha instanceof java.sql.Date fechaSql) {
			return fechaSql.toLocalDate();
		}
		return fecha.toInstant().atZone(ZoneId.systemDefault()).toLocalDate();
	}
}
