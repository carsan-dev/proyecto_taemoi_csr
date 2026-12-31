package com.taemoi.project.repositories;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.taemoi.project.dtos.AlumnoDTO;
import com.taemoi.project.entities.Alumno;

import jakarta.persistence.LockModeType;

/**
 * Repositorio para la entidad Alumno. Proporciona métodos para realizar
 * operaciones de persistencia y consulta relacionadas con los alumnos en la
 * base de datos.
 */
@Repository
public interface AlumnoRepository
		extends JpaRepository<Alumno, Long>, JpaSpecificationExecutor<Alumno>, AlumnoIdsRepository,
		AlumnoBloqueoRepository {

	/**
	 * Guarda un objeto AlumnoDTO en la base de datos.
	 *
	 * @param alumno El objeto AlumnoDTO a guardar.
	 * @return El objeto AlumnoDTO guardado.
	 */
	AlumnoDTO save(AlumnoDTO alumno);

	/**
	 * Busca un alumno por su número de identificación fiscal (NIF).
	 *
	 * @param nif El NIF del alumno a buscar.
	 * @return Un Optional que contiene el alumno encontrado, o vacío si no se
	 *         encuentra ningún alumno con el NIF especificado.
	 */
	Optional<Alumno> findByNif(String nif);

	List<Alumno> findByFechaNacimiento(java.util.Date fechaNacimiento);

	boolean existsByNif(String nif);

	boolean existsByNifAndIdNot(String nif, Long id);

	/**
	 * Busca una página de alumnos cuyo nombre contenga la cadena especificada,
	 * ignorando mayúsculas y minúsculas.
	 *
	 * @param nombre   La cadena a buscar en el nombre de los alumnos.
	 * @param pageable Objeto Pageable para la paginación de resultados.
	 * @return Una página de objetos Alumno que cumplen con el criterio de búsqueda.
	 */
	Page<Alumno> findByNombreContainingIgnoreCase(String nombre, Pageable pageable);

	/**
	 * Busca una lista de alumnos cuyo nombre contenga la cadena especificada,
	 * ignorando mayúsculas y minúsculas.
	 *
	 * @param nombre La cadena a buscar en el nombre de los alumnos.
	 * @return Una lista de objetos Alumno que cumplen con el criterio de búsqueda.
	 */
	List<Alumno> findByNombreContainingIgnoreCase(String nombre);

	// DEPRECATED: Categoria is now per-sport (in AlumnoDeporte, not Alumno)
	// /**
	//  * Busca una página de alumnos por el ID de la categoría especificada.
	//  *
	//  * @param categoriaId El ID de la categoría de los alumnos a buscar.
	//  * @param pageable    Objeto Pageable para la paginación de resultados.
	//  * @return Una página de objetos Alumno que pertenecen a la categoría
	//  *         especificada.
	//  */
	// Page<Alumno> findByCategoriaId(Long categoriaId, Pageable pageable);

	// /**
	//  * Busca una lista de alumnos por el ID de la categoría especificada.
	//  *
	//  * @param categoriaId El ID de la categoría de los alumnos a buscar.
	//  * @return Una lista de objetos Alumno que pertenecen a la categoría
	//  *         especificada.
	//  */
	// List<Alumno> findByCategoriaId(Long categoriaId);

	// DEPRECATED: Categoria is now per-sport (in AlumnoDeporte, not Alumno)
	// /**
	//  * Busca una página de alumnos cuyo nombre contenga la cadena especificada y que
	//  * pertenezcan a la categoría con el ID especificado.
	//  *
	//  * @param nombre      La cadena a buscar en el nombre de los alumnos.
	//  * @param categoriaId El ID de la categoría de los alumnos a buscar.
	//  * @param pageable    Objeto Pageable para la paginación de resultados.
	//  * @return Una página de objetos Alumno que cumplen con los criterios de
	//  *         búsqueda.
	//  */
	// Page<Alumno> findByNombreContainingIgnoreCaseAndCategoriaId(String nombre, Long categoriaId, Pageable pageable);

	// /**
	//  * Busca una lista de alumnos cuyo nombre contenga la cadena especificada y que
	//  * pertenezcan a la categoría con el ID especificado.
	//  *
	//  * @param nombre      La cadena a buscar en el nombre de los alumnos.
	//  * @param categoriaId El ID de la categoría de los alumnos a buscar.
	//  * @return Una lista de objetos Alumno que cumplen con los criterios de
	//  *         búsqueda.
	//  */
	// List<Alumno> findByNombreContainingIgnoreCaseAndCategoriaId(String nombre, Long categoriaId);

	// DEPRECATED: Categoria is now per-sport (in AlumnoDeporte, not Alumno)
	// /**
	//  * Busca una página de alumnos que pertenecen tanto al grado con el ID
	//  * especificado como a la categoría con el ID especificado.
	//  *
	//  * @param gradoId     El ID del grado de los alumnos a buscar.
	//  * @param categoriaId El ID de la categoría de los alumnos a buscar.
	//  * @param pageable    Objeto Pageable para la paginación de resultados.
	//  * @return Una página de objetos Alumno que cumplen con los criterios de
	//  *         búsqueda.
	//  */
	// Page<Alumno> findByGradoIdAndCategoriaId(Long gradoId, Long categoriaId, Pageable pageable);

	// /**
	//  * Busca una lista de alumnos que pertenecen tanto al grado con el ID
	//  * especificado como a la categoría con el ID especificado.
	//  *
	//  * @param gradoId     El ID del grado de los alumnos a buscar.
	//  * @param categoriaId El ID de la categoría de los alumnos a buscar.
	//  * @return Una lista de objetos Alumno que cumplen con los criterios de
	//  *         búsqueda.
	//  */
	// List<Alumno> findByGradoIdAndCategoriaId(Long gradoId, Long categoriaId);

	// DEPRECATED: Categoria is now per-sport (in AlumnoDeporte, not Alumno)
	// /**
	//  * Busca una página de alumnos cuyo nombre contenga la cadena especificada y que
	//  * pertenezcan tanto al grado con el ID especificado como a la categoría con el
	//  * ID especificado.
	//  *
	//  * @param nombre      La cadena a buscar en el nombre de los alumnos.
	//  * @param gradoId     El ID del grado de los alumnos a buscar.
	//  * @param categoriaId El ID de la categoría de los alumnos a buscar.
	//  * @param pageable    Objeto Pageable para la paginación de resultados.
	//  * @return Una página de objetos Alumno que cumplen con los criterios de
	//  *         búsqueda.
	//  */
	// Page<Alumno> findByNombreContainingIgnoreCaseAndGradoIdAndCategoriaId(String nombre, Long gradoId, Long categoriaId,
	// 		Pageable pageable);

	// /**
	//  * Busca una lista de alumnos cuyo nombre contenga la cadena especificada y que
	//  * pertenezcan tanto al grado con el ID especificado como a la categoría con el
	//  * ID especificado.
	//  *
	//  * @param nombre      La cadena a buscar en el nombre de los alumnos.
	//  * @param gradoId     El ID del grado de los alumnos a buscar.
	//  * @param categoriaId El ID de la categoría de los alumnos a buscar.
	//  * @return Una lista de objetos Alumno que cumplen con los criterios de
	//  *         búsqueda.
	//  */
	// List<Alumno> findByNombreContainingIgnoreCaseAndGradoIdAndCategoriaId(String nombre, Long gradoId,
	// 		Long categoriaId);

	boolean existsByEmail(String email);

	Optional<Alumno> findByEmail(String email);

	boolean existsByEmailIgnoreCase(String email);

	Optional<Alumno> findByEmailIgnoreCase(String email);

	/**
	 * Busca todos los alumnos con un email específico.
	 * Útil para casos donde múltiples alumnos (ej. familia) comparten el mismo email.
	 *
	 * @param email El email a buscar.
	 * @return Lista de alumnos con ese email.
	 */
	List<Alumno> findAllByEmail(String email);

	List<Alumno> findAllByEmailIgnoreCase(String email);

	boolean existsByIdAndEmailIgnoreCase(Long id, String email);

	List<Alumno> findAllByEmailIgnoreCaseAndActivoTrue(String email);

	boolean existsByEmailIgnoreCaseAndActivoTrue(String email);

	/**
	 * Regla ÚNICA del acceso de familia (fase3-sedes-permisos.md §5 y D6; fase 3, entrega 2a): alumnos de la
	 * organización {@code :organizacionId} que la cuenta {@code :usuarioId} puede ver como familia. Solo la usan
	 * las consultas de abajo, y estas solo {@code AccesoFamiliaService}.
	 *
	 * <p>Es la única consulta nativa permitida sobre {@code alumno}: se usa también al iniciar sesión, cambiar de
	 * escuela y verificar el JWT, antes de fijar la escuela o con una sesión de Hibernate (open-in-view) de otra.
	 * Por eso NO depende de {@code @TenantId}: filtra explícitamente {@code organizacion_id} en el alumno, en la
	 * membresía y en {@code usuario_alumno}.
	 *
	 * <p>Alumno ACTIVO de la escuela, cuenta con alguna membresía ACTIVA en ella (sin ella no hay sesión), y:
	 * <ul>
	 * <li>(a) fila en {@code usuario_alumno} que cuenta: {@code MANUAL} siempre; {@code REGISTRO} (altas por
	 * registro o Google, entrega 2b) siempre en las escuelas sin la marca; cualquier fila cuyo alumno tenga el email
	 * de la cuenta; y, solo en escuelas sin la marca, cualquier fila mientras la cuenta tenga una membresía de
	 * gestión ACTIVA, PROPIETARIO o ADMINISTRADOR (D5-3: RESPONSABLE_SEDE y PROFESOR no cuentan. Una fila
	 * {@code MIGRACION} de otro email solo la pudo crear R1 para un gestor; el «gestor
	 * degradado» de §5 deja de verla). En Taemoi (D6) las filas {@code REGISTRO} y {@code MIGRACION} solo cuentan
	 * con el email coincidente, así que cambiar o vaciar el email del alumno le quita el acceso como antes;</li>
	 * <li>(b) solo con {@code organizacion.comportamiento_legado_taemoi}: el email del alumno es el de la cuenta,
	 * exactamente como antes ({@code LOWER(email) = LOWER(:email)}, email del alumno sin recortar).</li>
	 * </ul>
	 * {@code :email} es el email de la cuenta normalizado ({@code EmailUtils.normalizeEmail}) o {@code ''} si no
	 * puede vincular ({@code EmailUtils.puedeVincularAlumnos}): un email en blanco nunca coincide.
	 */
	String ACCESO_FAMILIA = """
			FROM alumno a
			JOIN organizacion o ON o.id = a.organizacion_id
			WHERE a.organizacion_id = :organizacionId
			  AND a.activo = TRUE
			  AND EXISTS (SELECT 1 FROM membresia m
			              WHERE m.usuario_id = :usuarioId
			                AND m.organizacion_id = a.organizacion_id
			                AND m.activa = TRUE)
			  AND ((o.comportamiento_legado_taemoi = TRUE
			        AND :email <> '' AND LOWER(a.email) = LOWER(:email))
			       OR EXISTS (SELECT 1 FROM usuario_alumno ua
			                  WHERE ua.usuario_id = :usuarioId
			                    AND ua.alumno_id = a.id
			                    AND ua.organizacion_id = a.organizacion_id
			                    AND (ua.origen = 'MANUAL'
			                         OR (ua.origen = 'REGISTRO' AND o.comportamiento_legado_taemoi = FALSE)
			                         OR (:email <> '' AND LOWER(a.email) = LOWER(:email))
			                         OR (o.comportamiento_legado_taemoi = FALSE
			                             AND EXISTS (SELECT 1 FROM membresia g
			                                         WHERE g.usuario_id = :usuarioId
			                                           AND g.organizacion_id = a.organizacion_id
			                                           AND g.activa = TRUE
			                                           AND g.rol IN ('PROPIETARIO', 'ADMINISTRADOR'))))))
			""";

	/** Ids de {@link #ACCESO_FAMILIA}, en orden ascendente. Usar {@code AccesoFamiliaService}. */
	@Query(value = "SELECT a.id " + ACCESO_FAMILIA + " ORDER BY a.id", nativeQuery = true)
	List<Long> idsAccesiblesComoFamilia(@Param("usuarioId") Long usuarioId, @Param("email") String email,
			@Param("organizacionId") Long organizacionId);

	/** Número de alumnos de {@link #ACCESO_FAMILIA}. Usar {@code AccesoFamiliaService}. */
	@Query(value = "SELECT COUNT(*) " + ACCESO_FAMILIA, nativeQuery = true)
	long contarAccesiblesComoFamilia(@Param("usuarioId") Long usuarioId, @Param("email") String email,
			@Param("organizacionId") Long organizacionId);

	/** 1 si el alumno cumple {@link #ACCESO_FAMILIA}, 0 si no. Usar {@code AccesoFamiliaService}. */
	@Query(value = "SELECT COUNT(*) " + ACCESO_FAMILIA + " AND a.id = :alumnoId", nativeQuery = true)
	long contarAlumnoAccesibleComoFamilia(@Param("usuarioId") Long usuarioId, @Param("email") String email,
			@Param("organizacionId") Long organizacionId, @Param("alumnoId") Long alumnoId);

	/**
	 * Decisión 437 (pieza E10-2): número de fichas de la organización, distintas de {@code :alumnoId} y no
	 * anonimizadas (activas o de baja), vinculadas a la cuenta: con una fila suya en {@code usuario_alumno} de esa
	 * organización o, solo en las escuelas con {@code comportamiento_legado_taemoi} (decisión 427), con el email de la
	 * cuenta (mismo criterio que {@link #ACCESO_FAMILIA}). No mira si la membresía está activa. {@code :email} es el
	 * de la cuenta normalizado o {@code ''} si no puede vincular. Con {@code :conEmail} distinto de {@code ''}, solo
	 * las fichas con ese email ({@code LOWER}). Lo usan el borrado y la anonimización de una ficha (sin filtro de email)
	 * y el cambio de email de una ficha (decisión 436, con el email viejo).
	 */
	@Query("""
			SELECT COUNT(a) FROM Alumno a
			WHERE a.organizacionId = :organizacionId
			  AND a.id <> :alumnoId
			  AND a.anonimizadoEn IS NULL
			  AND (:conEmail = '' OR LOWER(a.email) = LOWER(:conEmail))
			  AND (EXISTS (SELECT 1 FROM UsuarioAlumno ua
			               WHERE ua.usuarioId = :usuarioId
			                 AND ua.alumnoId = a.id
			                 AND ua.organizacionId = :organizacionId)
			       OR (:email <> '' AND LOWER(a.email) = LOWER(:email)
			           AND EXISTS (SELECT 1 FROM Organizacion o
			                       WHERE o.id = :organizacionId AND o.comportamientoLegadoTaemoi = TRUE)))
			""")
	long contarOtrasFichasVinculadas(@Param("usuarioId") Long usuarioId, @Param("email") String email,
			@Param("organizacionId") Long organizacionId, @Param("alumnoId") Long alumnoId,
			@Param("conEmail") String conEmail);

	/**
	 * Carga por id como consulta (filtrada por la organización activa). A diferencia de
	 * {@code findById}, si ya hay un proxy sin inicializar de otra organización en el contexto de
	 * persistencia devuelve vacío en lugar de intentar inicializarlo.
	 */
	@Query("SELECT a FROM Alumno a WHERE a.id = :id")
	Optional<Alumno> buscarPorIdEnOrganizacionActiva(@Param("id") Long id);

	/** 8b-3l bis (decisión 287): si el alumno de la escuela activa se eliminó anonimizando (solo lectura). */
	boolean existsByIdAndAnonimizadoEnIsNotNull(Long id);

	/**
	 * Ids de los alumnos de la escuela activa (solo activos salvo {@code incluirInactivos}), en orden ascendente:
	 * los mismos y en el mismo orden que el listado sin paginar ({@code GET /api/alumnos}), sin cargar las fichas.
	 */
	@Query("SELECT a.id FROM Alumno a WHERE (:incluirInactivos = TRUE OR a.activo = TRUE) AND a.anonimizadoEn IS NULL "
			+ "ORDER BY a.id")
	List<Long> buscarIdsEnOrganizacionActiva(@Param("incluirInactivos") boolean incluirInactivos);

	/**
	 * Cambia la sede principal de un alumno de la escuela activa (entrega 6-1b). Es la ÚNICA escritura posterior al
	 * alta: el mapeo de la entidad es {@code updatable = false}. Devuelve las filas cambiadas (0 si el alumno no es de
	 * la escuela activa).
	 */
	@Transactional
	@Modifying(clearAutomatically = true, flushAutomatically = true)
	@Query("UPDATE Alumno a SET a.sedePrincipalId = :sedeId WHERE a.id = :alumnoId")
	int asignarSedePrincipal(@Param("alumnoId") Long alumnoId, @Param("sedeId") Long sedeId);

	/**
	 * Quita el derecho a examen a los alumnos indicados de la escuela activa. Solo escribe esa columna: ni valida la ficha
	 * ni pisa lo que otra persona haya guardado en ella, ni toca a los eliminados anonimizando. Devuelve las filas
	 * encontradas.
	 */
	@Transactional
	@Modifying(clearAutomatically = true, flushAutomatically = true)
	@Query("UPDATE Alumno a SET a.tieneDerechoExamen = FALSE WHERE a.id IN :ids AND a.anonimizadoEn IS NULL")
	int quitarDerechoExamen(@Param("ids") Collection<Long> ids);

	/**
	 * Da o quita el derecho a examen: solo escribe esa columna y solo si el alumno no está eliminado anonimizando, así que
	 * cobrar o revertir su examen no toca su ficha. No devuelve el recuento a propósito: 0 filas no es un error (está
	 * anonimizado o, con {@code useAffectedRows=true}, ya tenía ese valor). La ficha que la sesión tuviera cargada conserva
	 * el valor anterior: quien la responda después tiene que releerla.
	 */
	@Transactional
	@Modifying
	@Query("UPDATE Alumno a SET a.tieneDerechoExamen = :derecho WHERE a.id = :id AND a.anonimizadoEn IS NULL")
	void fijarDerechoExamen(@Param("id") Long id, @Param("derecho") boolean derecho);

	/** Pieza 9-1: la sede del alumno y si está anonimizado, leídos con la fila ya bloqueada. */
	interface EstadoSedeAlumno {
		Long getSedePrincipalId();

		java.time.LocalDateTime getAnonimizadoEn();
	}

	/**
	 * Pieza 9-1: bloquea (SELECT ... FOR UPDATE) el alumno de la escuela activa y devuelve su estado confirmado, sin
	 * cargar la entidad (una consulta con bloqueo no refresca la instancia que la sesión ya tuviera). También serializa
	 * guardar la salud y eliminar anonimizando; para escribir en la ficha, {@link #releerBloqueado}.
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT a.sedePrincipalId AS sedePrincipalId, a.anonimizadoEn AS anonimizadoEn FROM Alumno a WHERE a.id = :id")
	Optional<EstadoSedeAlumno> bloquearEstadoDeSede(@Param("id") Long id);

	/** Alumnos de la escuela activa con algún NIF guardado (informe de DNIs compartidos). */
	@Query("SELECT a FROM Alumno a WHERE a.nif IS NOT NULL AND a.nif <> '' ORDER BY a.id")
	List<Alumno> buscarConNifEnOrganizacionActiva();

	/**
	 * Fase 4, importador de alumnos (PR-D del catálogo de deportes): los alumnos de la escuela activa sin los eliminados
	 * anonimizando, solo con lo que reconoce a una persona (DNI, o nombre, apellidos y fecha de nacimiento) y si está de
	 * baja, sin cargar las fichas.
	 */
	@Query("SELECT a.id AS id, a.nif AS nif, a.nombre AS nombre, a.apellidos AS apellidos, "
			+ "a.fechaNacimiento AS fechaNacimiento, a.activo AS activo FROM Alumno a WHERE a.anonimizadoEn IS NULL")
	List<PersonaParaImportar> personasParaImportar();

	/** Proyección de {@link #personasParaImportar()}. */
	interface PersonaParaImportar {
		Long getId();

		String getNif();

		String getNombre();

		String getApellidos();

		java.util.Date getFechaNacimiento();

		Boolean getActivo();
	}

	@Query("SELECT a FROM Alumno a WHERE a.grupos IS EMPTY")
	List<Alumno> findAlumnosSinGrupo();

	@Query("SELECT MAX(a.numeroExpediente) FROM Alumno a")
	Integer findMaxNumeroExpediente();

	/** Alumnos distintos, y cuántos de ellos no están de baja. */
	interface RecuentoAlumnos {
		long getTotal();

		long getActivos();
	}

	/** Todos los alumnos del turno, también los de baja. */
	@Query("SELECT COUNT(DISTINCT a.id) AS total, COUNT(DISTINCT CASE WHEN a.activo = true THEN a.id END) AS activos "
			+ "FROM Alumno a JOIN a.turnos t WHERE t.id = :turnoId")
	RecuentoAlumnos contarDelTurno(@Param("turnoId") Long turnoId);

	/** Todos los alumnos que están en el grupo o en alguno de sus turnos, también los de baja; cada uno, una vez. */
	@Query("SELECT COUNT(DISTINCT a.id) AS total, COUNT(DISTINCT CASE WHEN a.activo = true THEN a.id END) AS activos "
			+ "FROM Alumno a LEFT JOIN a.grupos g LEFT JOIN a.turnos t WHERE g.id = :grupoId OR t.grupo.id = :grupoId")
	RecuentoAlumnos contarDelGrupo(@Param("grupoId") Long grupoId);

	@Query("SELECT COUNT(a) FROM Alumno a JOIN a.grupos g WHERE g.nombre = :nombreGrupo")
	Long contarAlumnosPorGrupo(@Param("nombreGrupo") String nombreGrupo);

	// Método para obtener todos los alumnos activos aptos para examen en al menos un deporte
	@Query("SELECT DISTINCT a FROM Alumno a JOIN a.deportes ad " +
		   "WHERE a.activo = true AND ad.activo = true AND ad.aptoParaExamen = true")
	List<Alumno> findAlumnosAptosParaExamen();

	// Mゼtodo para obtener alumnos activos aptos para examen por deporte (multi-deporte)
	@Query("SELECT DISTINCT a FROM Alumno a JOIN a.deportes ad " +
		   "WHERE a.activo = true AND ad.activo = true AND ad.aptoParaExamen = true AND ad.disciplina.codigo = :deporte")
	List<Alumno> findAlumnosAptosParaExamenPorDeporte(@Param("deporte") String deporte);

	List<Alumno> findByActivoTrue();
}
