package com.taemoi.project.repositories;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import com.taemoi.project.entities.AlumnoDeporte;

import jakarta.persistence.LockModeType;

/**
 * Inscripciones por disciplina. Desde V28 el «deporte» de los parámetros es el código de la disciplina
 * ({@code ad.disciplina.codigo}); la columna heredada {@code deporte} ya no existe.
 */
@Repository
public interface AlumnoDeporteRepository extends JpaRepository<AlumnoDeporte, Long> {

	/**
	 * Encuentra todos los deportes de un alumno específico
	 */
	List<AlumnoDeporte> findByAlumnoId(Long alumnoId);

	/**
	 * Encuentra un deporte específico de un alumno
	 */
	@Query("SELECT ad FROM AlumnoDeporte ad WHERE ad.alumno.id = :alumnoId AND ad.disciplina.codigo = :deporte")
	Optional<AlumnoDeporte> findByAlumnoIdAndDeporte(@Param("alumnoId") Long alumnoId, @Param("deporte") String deporte);

	/** Como {@link #findByAlumnoIdAndDeporte}, solo el id: sin cargar la entidad antes de bloquear su fila. */
	@Query("SELECT ad.id FROM AlumnoDeporte ad WHERE ad.alumno.id = :alumnoId AND ad.disciplina.codigo = :deporte")
	Optional<Long> idPorAlumnoYDeporte(@Param("alumnoId") Long alumnoId, @Param("deporte") String deporte);

	/**
	 * Bloquea (SELECT ... FOR UPDATE) la inscripción por id, sin joins (no bloquea la disciplina ni el alumno). Solo en
	 * transacción; pieza E7-3 (D7-17): el pase del profesor la bloquea antes de buscar un pase pendiente.
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT ad FROM AlumnoDeporte ad WHERE ad.id = :id")
	Optional<AlumnoDeporte> bloquearPorId(@Param("id") Long id);

	/** Ids de las disciplinas del alumno, activas o no, ascendentes y sin cargar las entidades. */
	@Query("SELECT ad.id FROM AlumnoDeporte ad WHERE ad.alumno.id = :alumnoId ORDER BY ad.id")
	List<Long> idsDelAlumno(@Param("alumnoId") Long alumnoId);

	/**
	 * Bloquea (SELECT ... FOR UPDATE) la fila sin cargar la entidad y devuelve si está activa, leído ya con el bloqueo.
	 * Solo en transacción. Vacío si no existe en la escuela activa.
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT ad.activo FROM AlumnoDeporte ad WHERE ad.id = :id")
	Optional<Boolean> bloquearYLeerActivo(@Param("id") Long id);

	/**
	 * Las inscripciones activas de la escuela activa con su alumno y la foto de este, por id y en una sola sentencia: las
	 * generaciones de mensualidades recorren la lista poco a poco, y cargar después a un alumno que otra persona ya ha
	 * eliminado daría un error.
	 */
	@Query("SELECT ad FROM AlumnoDeporte ad JOIN FETCH ad.alumno a LEFT JOIN FETCH a.fotoAlumno WHERE ad.activo = true "
			+ "ORDER BY ad.id")
	List<AlumnoDeporte> activasConAlumno();

	/** El grado y el estado confirmados de una inscripción. */
	interface GradoConfirmado {
		Long getGradoId();

		Boolean getActivo();
	}

	/**
	 * Como {@link #bloquearYLeerActivo}, con el id de su grado ({@code null} si no tiene): antes de cambiárselo. Sin joins:
	 * no bloquea el grado.
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT ad.grado.id AS gradoId, ad.activo AS activo FROM AlumnoDeporte ad WHERE ad.id = :id")
	Optional<GradoConfirmado> bloquearYLeerGrado(@Param("id") Long id);

	/**
	 * Borra la disciplina del alumno con una sentencia y vacía la sesión. No actúan los cascade de JPA: quien la llama ya
	 * ha borrado o desvinculado lo que apunta a ella (inscripciones en convocatorias y cargos). Devuelve las filas
	 * borradas.
	 */
	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("DELETE FROM AlumnoDeporte ad WHERE ad.id = :id")
	int borrarPorId(@Param("id") Long id);

	// ------------------------------------------------------------------ rallas hacia el examen (V32_8)
	// Sentencias atómicas (la columna medias_rallas no se escribe desde la entidad): cada una es UN UPDATE de UNA fila,
	// con la condición dentro, así que dos pasos a la vez se aplican los dos, uno tras otro (bloqueo de fila de InnoDB),
	// y ninguno deja el valor fuera de 0 a 10. Nativas y con organizacion_id explícito: el id ya viene de una consulta
	// acotada por @TenantId y la condición lo vuelve a comprobar. Devuelven las filas cambiadas (0 o 1).

	/**
	 * Suma {@code paso} (−2, −1, +1 o +2) si la inscripción sigue en el grado leído y el resultado queda de 0 a 10. 0
	 * filas: fuera de rango o el grado cambió entre medias.
	 */
	@Modifying
	@Query(value = """
			UPDATE alumno_deporte SET medias_rallas = medias_rallas + :paso
			WHERE id = :id AND organizacion_id = :organizacion AND grado_id = :grado
			  AND medias_rallas + :paso BETWEEN 0 AND 10""", nativeQuery = true)
	int sumarMediasRallas(@Param("id") Long id, @Param("organizacion") Long organizacion, @Param("grado") Long grado,
			@Param("paso") int paso);

	/**
	 * «Marcar apto» desde la hoja: apto, sin tocar las rallas (se quedan en 10), solo si tiene las 10 medias, sigue en
	 * ese grado y aún no era apto. 0 filas: grado cambiado, menos de 10 medias o ya apto. Lo pone una persona: limpia el
	 * «apto quitado a mano» (V32_11) en la misma sentencia.
	 */
	@Modifying
	@Query(value = """
			UPDATE alumno_deporte SET apto_para_examen = TRUE, apto_quitado_a_mano = FALSE
			WHERE id = :id AND organizacion_id = :organizacion AND grado_id = :grado AND medias_rallas = 10
			  AND apto_para_examen = FALSE""",
			nativeQuery = true)
	int marcarAptoConRallasCompletas(@Param("id") Long id, @Param("organizacion") Long organizacion,
			@Param("grado") Long grado);

	/**
	 * Bajar desde las 10 medias ({@code paso} −1 o −2): medias {@code 10 + paso} y sin apto a la vez, solo si sigue con
	 * 10 medias y en ese grado. Las asignaciones no leen {@code medias_rallas} (MySQL las evalúa de izquierda a derecha
	 * con el valor ya cambiado). 0 filas: grado o medias cambiados. Es una persona quitando el apto: marca el «apto
	 * quitado a mano» (V32_11) en la misma sentencia, para que la tarea nocturna no lo vuelva a poner.
	 */
	@Modifying
	@Query(value = """
			UPDATE alumno_deporte SET apto_para_examen = FALSE, apto_quitado_a_mano = TRUE, medias_rallas = 10 + :paso
			WHERE id = :id AND organizacion_id = :organizacion AND grado_id = :grado AND medias_rallas = 10
			  AND :paso IN (-1, -2)""",
			nativeQuery = true)
	int quitarDesdeCompletas(@Param("id") Long id, @Param("organizacion") Long organizacion, @Param("grado") Long grado,
			@Param("paso") int paso);

	/**
	 * Bloquea (SELECT ... FOR UPDATE) la fila de la inscripción sin cargar la entidad (rallas: antes de bajar desde las
	 * 10 medias). Solo en transacción. Vacía si no existe en esa escuela.
	 */
	@Query(value = "SELECT id FROM alumno_deporte WHERE id = :id AND organizacion_id = :organizacion FOR UPDATE",
			nativeQuery = true)
	List<Long> bloquearFilaRallas(@Param("id") Long id, @Param("organizacion") Long organizacion);

	/**
	 * Bloquea (SELECT ... FOR UPDATE) la fila de la inscripción y devuelve su apto confirmado (una lectura con bloqueo
	 * lee lo último confirmado, también en REPEATABLE READ). Pase de grado y alta en convocatoria: lo llaman antes de
	 * comprobar el apto, así que bajar las rallas desde las 10 (que bloquea la inscripción primero y quita el apto) no
	 * puede colarse entre la comprobación y el cargo. Solo en transacción; dentro de la misma transacción, bloquear otra
	 * vez la misma fila no espera. Vacía si no existe en esa escuela.
	 */
	@Query(value = "SELECT apto_para_examen FROM alumno_deporte WHERE id = :id AND organizacion_id = :organizacion "
			+ "FOR UPDATE", nativeQuery = true)
	List<Object> bloquearYLeerApto(@Param("id") Long id, @Param("organizacion") Long organizacion);

	/** Rallas a 0 (cambio de grado). 0 filas: ya estaban en 0. */
	@Modifying
	@Query(value = """
			UPDATE alumno_deporte SET medias_rallas = 0
			WHERE id = :id AND organizacion_id = :organizacion AND medias_rallas <> 0""", nativeQuery = true)
	int ponerMediasRallasACero(@Param("id") Long id, @Param("organizacion") Long organizacion);

	/** Medias rallas, grado y apto confirmados de la inscripción (escuela activa). */
	@Query("SELECT ad.mediasRallas, g.id, ad.aptoParaExamen FROM AlumnoDeporte ad LEFT JOIN ad.grado g WHERE ad.id = :id")
	List<Object[]> leerRallas(@Param("id") Long id);

	// ------------------------------------------------------------------ apto por tiempo (tarea nocturna)

	/** Lo que la tarea «apto por tiempo» necesita de cada inscripción candidata, sin cargar la entidad. */
	interface CandidataAptoPorTiempo {
		Long getId();

		Long getGradoId();

		String getCodigoGrado();

		java.util.Date getFechaGrado();

		java.util.Date getFechaNacimiento();

		String getDisciplina();

		Boolean getRallasActivas();

		Integer getMediasRallas();
	}

	/**
	 * Inscripciones de la escuela activa que podrían pasar a apto por tiempo: activas, aún no aptas, sin el apto quitado a
	 * mano (V32_11), con grado y fecha de grado. Una sola consulta (sin entidades, sin N+1); los meses de cada grado y la
	 * regla de rallas, PUM y DAN los decide el servicio.
	 */
	@Query("""
			SELECT ad.id AS id, g.id AS gradoId, g.codigo AS codigoGrado, ad.fechaGrado AS fechaGrado,
			       a.fechaNacimiento AS fechaNacimiento, d.codigo AS disciplina, d.rallasActivas AS rallasActivas,
			       ad.mediasRallas AS mediasRallas
			FROM AlumnoDeporte ad JOIN ad.alumno a JOIN ad.disciplina d JOIN ad.grado g
			WHERE ad.activo = TRUE AND ad.aptoParaExamen = FALSE AND ad.aptoQuitadoAMano = FALSE
			  AND ad.fechaGrado IS NOT NULL
			ORDER BY ad.id""")
	List<CandidataAptoPorTiempo> buscarCandidatasAptoPorTiempo();

	/**
	 * Apto por tiempo: solo pone {@code TRUE}, y solo si la inscripción sigue en el grado y la fecha de grado leídos, aún
	 * no era apta y nadie le quitó el apto a mano (V32_11). Además, con lo que hay en la base al escribir, la regla del
	 * apto automático ({@code ReglaRallas#permiteAptoAutomatico}, decisión del 29/11): el grado no es PUM ni DAN (por su
	 * código, como {@code ReglaRallas}: {@code PUM}, {@code DAN} o acabado en {@code _PUM} / {@code _DAN}, sin distinguir
	 * mayúsculas ni espacios de los extremos) y, si la disciplina tiene las rallas activas y el grado las lleva, las 10
	 * medias. Así un cambio de grado o de fecha, un apto puesto a mano, una retirada, una bajada de medias o un cambio de
	 * las rallas de la disciplina hecho entre la lectura y la escritura no se pisa: 0 filas. Las medias rallas y el
	 * indicador no se tocan. Nativa y con {@code organizacion_id} explícito, como las de rallas.
	 */
	@Modifying
	@Query(value = """
			UPDATE alumno_deporte SET apto_para_examen = TRUE
			WHERE id = :id AND organizacion_id = :organizacion AND grado_id = :grado AND fecha_grado = :fechaGrado
			  AND activo = TRUE AND apto_para_examen = FALSE AND apto_quitado_a_mano = FALSE
			  AND EXISTS (
			    SELECT 1 FROM grado g JOIN disciplina d ON d.id = alumno_deporte.disciplina_id
			    WHERE g.id = alumno_deporte.grado_id
			      AND UPPER(TRIM(g.codigo)) NOT IN ('PUM', 'DAN')
			      AND UPPER(TRIM(g.codigo)) NOT LIKE '%!_PUM' ESCAPE '!'
			      AND UPPER(TRIM(g.codigo)) NOT LIKE '%!_DAN' ESCAPE '!'
			      AND (d.rallas_activas = FALSE OR TRIM(g.codigo) = '' OR alumno_deporte.medias_rallas = 10))""",
			nativeQuery = true)
	int marcarAptoPorTiempo(@Param("id") Long id, @Param("organizacion") Long organizacion, @Param("grado") Long grado,
			@Param("fechaGrado") java.time.LocalDate fechaGrado);

	/**
	 * Encuentra todos los alumnos que practican un deporte específico
	 */
	@Query("SELECT ad FROM AlumnoDeporte ad WHERE ad.disciplina.codigo = :deporte")
	List<AlumnoDeporte> findByDeporte(@Param("deporte") String deporte);

	/**
	 * Fase 4, importador de alumnos (PR-D del catálogo de deportes): las inscripciones de la escuela activa (filtrada por
	 * {@code @TenantId}), activas o no, con su alumno, el código de su disciplina y su número de licencia (o
	 * {@code null}). Una persona que ya tiene esa disciplina, o una fila con un número que ya es una licencia de la
	 * disciplina, ya está cargada.
	 */
	@Query("SELECT ad.alumno.id AS alumnoId, ad.disciplina.codigo AS disciplina, ad.numeroLicencia AS numeroLicencia "
			+ "FROM AlumnoDeporte ad")
	List<InscripcionParaImportar> inscripcionesParaImportar();

	/** Proyección de {@link #inscripcionesParaImportar()}. */
	interface InscripcionParaImportar {
		Long getAlumnoId();

		String getDisciplina();

		Integer getNumeroLicencia();
	}

	@Query("SELECT COUNT(ad) > 0 FROM AlumnoDeporte ad " +
	       "WHERE ad.alumno.id = :alumnoId AND ad.disciplina.codigo = :deporte AND ad.activo = true")
	boolean existsByAlumnoIdAndDeporteAndActivoTrue(@Param("alumnoId") Long alumnoId, @Param("deporte") String deporte);

	/**
	 * Encuentra todos los deportes de un alumno con grado y categoria cargados (evita N+1)
	 */
	@Query("SELECT ad FROM AlumnoDeporte ad " +
		   "LEFT JOIN FETCH ad.grado " +
		   "LEFT JOIN FETCH ad.categoria " +
		   "WHERE ad.alumno.id = :alumnoId")
	List<AlumnoDeporte> findByAlumnoIdWithGrado(@Param("alumnoId") Long alumnoId);

	/**
	 * Encuentra deportes de un alumno con grado, alumno y categoria cargados (para conversión a DTO)
	 */
	@Query("SELECT ad FROM AlumnoDeporte ad " +
		   "LEFT JOIN FETCH ad.grado " +
		   "LEFT JOIN FETCH ad.alumno " +
		   "LEFT JOIN FETCH ad.categoria " +
		   "WHERE ad.alumno.id = :alumnoId")
	List<AlumnoDeporte> findByAlumnoIdWithRelaciones(@Param("alumnoId") Long alumnoId);

	/**
	 * Encuentra todos los alumnos aptos para examen en un deporte con todas las relaciones
	 */
	@Query("SELECT ad FROM AlumnoDeporte ad " +
		   "LEFT JOIN FETCH ad.grado " +
		   "LEFT JOIN FETCH ad.alumno " +
		   "LEFT JOIN FETCH ad.categoria " +
		   "WHERE ad.disciplina.codigo = :deporte AND ad.aptoParaExamen = true AND ad.activo = true")
	List<AlumnoDeporte> findAptosParaExamenPorDeporte(@Param("deporte") String deporte);

	/**
	 * Cuenta alumnos por deporte con deporte activo
	 */
	@Query("SELECT COUNT(ad) FROM AlumnoDeporte ad WHERE ad.disciplina.codigo = :deporte AND ad.activo = true")
	long countByDeporteAndActivoTrue(@Param("deporte") String deporte);

	long countByDisciplinaIdAndActivoTrue(Long disciplinaId);

	/**
	 * Como {@link #countByDisciplinaIdAndActivoTrue}, solo para esos alumnos (alcance del responsable de sede,
	 * entrega 6-1c). Una fila por disciplina con inscripciones activas: {@code [disciplinaId, total]}.
	 */
	@Query("SELECT ad.disciplina.id, COUNT(ad) FROM AlumnoDeporte ad WHERE ad.activo = true AND ad.alumno.id IN :alumnos"
			+ " GROUP BY ad.disciplina.id")
	List<Object[]> contarActivosPorDisciplinaDeAlumnos(@Param("alumnos") java.util.Collection<Long> alumnos);

	/**
	 * Pieza 9-5: inscripciones activas en el deporte, solo de esos alumnos (alcance del responsable de sede). Con
	 * {@code soloCompetidores}, las de competidor; con {@code soloAlumnoActivo}, las de alumnos activos. {@code alumnos} no
	 * puede estar vacío.
	 */
	@Query("SELECT COUNT(ad) FROM AlumnoDeporte ad JOIN ad.alumno a "
			+ "WHERE ad.disciplina.codigo = :deporte AND ad.activo = true AND a.id IN :alumnos "
			+ "AND (:soloCompetidores = false OR ad.competidor = true) "
			+ "AND (:soloAlumnoActivo = false OR a.activo = true)")
	long contarPorDeporteDeAlumnos(@Param("deporte") String deporte, @Param("soloCompetidores") boolean soloCompetidores,
			@Param("soloAlumnoActivo") boolean soloAlumnoActivo, @Param("alumnos") java.util.Collection<Long> alumnos);

	/**
	 * Cuenta alumnos activos por deporte (deporte activo y alumno activo)
	 */
	@Query("SELECT COUNT(ad) FROM AlumnoDeporte ad JOIN ad.alumno a " +
	       "WHERE ad.disciplina.codigo = :deporte AND ad.activo = true AND a.activo = true")
	long countActivosByDeporte(@Param("deporte") String deporte);

	/**
	 * Cuenta competidores por deporte (solo deporte activo)
	 */
	@Query("SELECT COUNT(ad) FROM AlumnoDeporte ad " +
	       "WHERE ad.disciplina.codigo = :deporte AND ad.activo = true AND ad.competidor = true")
	long countCompetidoresByDeporte(@Param("deporte") String deporte);

	/**
	 * Cuenta competidores activos por deporte (deporte activo y alumno activo)
	 */
	@Query("SELECT COUNT(ad) FROM AlumnoDeporte ad JOIN ad.alumno a " +
	       "WHERE ad.disciplina.codigo = :deporte AND ad.activo = true AND ad.competidor = true AND a.activo = true")
	long countCompetidoresActivosByDeporte(@Param("deporte") String deporte);

	/**
	 * Encuentra deportes activos por deporte con alumno cargado
	 */
	@Query("SELECT ad FROM AlumnoDeporte ad " +
	       "LEFT JOIN FETCH ad.alumno a " +
	       "WHERE ad.disciplina.codigo = :deporte AND ad.activo = true")
	List<AlumnoDeporte> findActivosByDeporteWithAlumno(@Param("deporte") String deporte);

	@Query("SELECT ad FROM AlumnoDeporte ad " +
	       "JOIN FETCH ad.alumno a " +
	       "WHERE ad.disciplina.codigo = :deporte AND ad.activo = true AND a.activo = true")
	List<AlumnoDeporte> findActivosConAlumnoActivoByDeporte(@Param("deporte") String deporte);

	/**
	 * Encuentra competidores activos por deporte con alumno cargado
	 */
	@Query("SELECT ad FROM AlumnoDeporte ad " +
	       "LEFT JOIN FETCH ad.alumno a " +
	       "WHERE ad.disciplina.codigo = :deporte AND ad.activo = true AND ad.competidor = true")
	List<AlumnoDeporte> findCompetidoresByDeporteWithAlumno(@Param("deporte") String deporte);

	/**
	 * Encuentra un AlumnoDeporte específico con todas las relaciones cargadas
	 */
	@Query("SELECT ad FROM AlumnoDeporte ad " +
		   "LEFT JOIN FETCH ad.grado " +
		   "LEFT JOIN FETCH ad.alumno " +
		   "LEFT JOIN FETCH ad.categoria " +
		   "WHERE ad.id = :id")
	Optional<AlumnoDeporte> findByIdWithRelaciones(@Param("id") Long id);

	/**
	 * Cuenta cuántos deportes activos tiene un alumno
	 */
	long countByAlumnoIdAndActivoTrue(Long alumnoId);

	/**
	 * Verifica si un alumno ya tiene asignado un deporte
	 */
	@Query("SELECT COUNT(ad) > 0 FROM AlumnoDeporte ad WHERE ad.alumno.id = :alumnoId AND ad.disciplina.codigo = :deporte")
	boolean existsByAlumnoIdAndDeporte(@Param("alumnoId") Long alumnoId, @Param("deporte") String deporte);

	/**
	 * Encuentra todos los alumnos con grado en deportes específicos (para informes)
	 */
	@Query("SELECT ad FROM AlumnoDeporte ad " +
		   "LEFT JOIN FETCH ad.grado " +
		   "LEFT JOIN FETCH ad.alumno " +
		   "LEFT JOIN FETCH ad.categoria " +
		   "WHERE ad.grado IS NOT NULL AND ad.disciplina.codigo IN :deportes AND ad.activo = true")
	List<AlumnoDeporte> findByGradoNotNullAndDeporteIn(@Param("deportes") List<String> deportes);

	/**
	 * Encuentra todos los alumnos activos en deportes específicos con relaciones cargadas
	 */
	@Query("SELECT ad FROM AlumnoDeporte ad " +
		   "LEFT JOIN FETCH ad.grado " +
		   "LEFT JOIN FETCH ad.alumno a " +
		   "WHERE ad.disciplina.codigo IN :deportes AND ad.activo = true AND a.activo = true " +
		   "ORDER BY a.nombre, a.apellidos")
	List<AlumnoDeporte> findActivosByDeporteIn(@Param("deportes") List<String> deportes);

	/**
	 * Inscripciones de esos alumnos en esas disciplinas, activas o no y con el alumno activo o no, con el grado y el
	 * alumno cargados. Para el listado de asistencia marcado: los alumnos con lista guardada que ya no están en el turno.
	 */
	@Query("SELECT ad FROM AlumnoDeporte ad " +
		   "LEFT JOIN FETCH ad.grado " +
		   "JOIN FETCH ad.alumno a " +
		   "WHERE a.id IN :alumnos AND ad.disciplina.codigo IN :deportes")
	List<AlumnoDeporte> inscripcionesDeAlumnosEnDisciplinas(@Param("alumnos") java.util.Collection<Long> alumnoIds,
			@Param("deportes") java.util.Collection<String> deportes);

	/**
	 * Encuentra todos los competidores activos en deportes específicos con relaciones cargadas
	 */
	@Query("SELECT ad FROM AlumnoDeporte ad " +
		   "LEFT JOIN FETCH ad.grado " +
		   "LEFT JOIN FETCH ad.alumno a " +
		   "LEFT JOIN FETCH ad.categoria " +
		   "WHERE ad.disciplina.codigo IN :deportes AND ad.activo = true AND a.activo = true AND ad.competidor = true " +
		   "ORDER BY ad.disciplina.codigo, a.nombre, a.apellidos")
	List<AlumnoDeporte> findCompetidoresActivosByDeporteIn(@Param("deportes") List<String> deportes);
}
