package com.taemoi.project.services;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;

import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import com.taemoi.project.dtos.response.RallasDTOs;
import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.entities.AsignacionProfesor;
import com.taemoi.project.entities.Disciplina;
import com.taemoi.project.entities.ReglaRallas;
import com.taemoi.project.entities.RolAsignacionProfesor;
import com.taemoi.project.organizacion.AlcanceActual;
import com.taemoi.project.organizacion.AlcanceSesion;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.AlumnoDeporteRepository;
import com.taemoi.project.repositories.AsignacionProfesorRepository;
import com.taemoi.project.services.AsistenciaService.Via;

import jakarta.persistence.EntityManager;

/**
 * Rallas hacia el examen (decisiones 510, 511 y 513; boceto docs/multi-escuela/boceto-rallas-cinturon.html).
 *
 * <p><b>Qué son.</b> Un contador de medias rallas por alumno y disciplina ({@code alumno_deporte.medias_rallas}, 0 a 10).
 * Se usan solo si la disciplina las tiene activas en la escuela, el alumno tiene grado y el grado no es PUM ni DAN
 * ({@link ReglaRallas}). Desactivar la disciplina no borra nada: dejan de verse y vuelven al reactivarla.
 *
 * <p><b>Quién las cambia</b> (siempre desde un grupo, en la disciplina del grupo): propietario y gestor (alcance total),
 * el responsable de la sede del grupo y el profesor TITULAR del grupo. El ayudante solo las ve (403). Por la ruta del
 * profesor el grupo tiene que ser suyo (403, como pasar lista); por la de gestión manda {@code @acceso.grupoEnSede}.
 *
 * <p><b>Pasos.</b> −2, −1, +1 o +2, cada uno guardado al momento. Un resultado fuera de 0 a 10 se rechaza (409), nunca
 * se recorta. Concurrencia: cada paso es UN {@code UPDATE} atómico con la condición dentro
 * ({@link AlumnoDeporteRepository#sumarMediasRallas}); dos profesores a la vez se aplican los dos, uno tras otro, y
 * ninguno sale de rango. La columna no se escribe desde la entidad, así que guardar la inscripción por otra ruta no
 * pisa un paso. Si el grado cambió entre la lectura y el paso, 409 sin cambiar nada.
 *
 * <p><b>Apto desde la hoja.</b> Solo con 10 medias: en una sentencia marca el apto de esa disciplina; las rallas se
 * quedan en 10. Si ya era apto, 200 sin cambiar nada. Marcar apto por otra vía no toca las rallas. Cambiar el grado las
 * deja en 0 ({@link #ponerACeroPorCambioDeGrado}).
 *
 * <p><b>Bajar desde las 10 medias</b> (−1 o −2 con 10): quita SIEMPRE el apto de esa disciplina (venga de donde venga) y,
 * en la misma transacción, borra sus pases sin cobrar y lo saca de sus convocatorias pendientes de esa disciplina
 * ({@link PendientesAlQuitarRallas}). Si había apto o algo que borrar, el cliente lo confirma con los ids exactos de
 * {@link #alQuitar} (si no, 409). Si algo no se puede borrar (cobros, encargo, pagado), 409 sin cambiar nada. Orden de
 * bloqueo, el común: cargos por id ascendente, inscripciones en convocatorias por id ascendente, la inscripción en la
 * disciplina, {@code UPDATE} y borrados; si mientras tanto apareció otro pendiente, 409. El pase de grado y el alta en
 * convocatoria también bloquean la inscripción antes de leer el apto. Desde menos de 10, el apto no se toca.
 *
 * <p>Cada cambio queda en el registro ({@link RegistroAccionesRallas}) en la misma transacción. Escuela: todo se acota
 * por {@code @TenantId} y las sentencias nativas llevan además {@code organizacion_id}.
 */
@Service
public class RallasService {

	public static final String PASO_NO_VALIDO = "El paso no es válido: −2, −1, +1 o +2.";
	public static final String SOLO_TITULAR = "Las rayas solo las cambian el titular del grupo y la escuela.";
	public static final String GRUPO_NO_EXISTE = AsistenciaService.GRUPO_NO_EXISTE;
	public static final String ALUMNO_NO_ES_DEL_GRUPO = AsistenciaService.ALUMNO_NO_ES_DEL_GRUPO;
	public static final String SIN_DISCIPLINA = "El alumno no tiene la disciplina de este grupo.";
	public static final String DESACTIVADAS = "Las rayas no están activas en esta disciplina.";
	public static final String SIN_GRADO = "El alumno no tiene grado en esta disciplina.";
	public static final String GRADO_SIN_RALLAS = "Su grado no lleva rayas.";
	public static final String NO_HAY_TANTAS = "No tiene tantas rayas para quitar.";
	public static final String NO_CABEN = "No caben más rayas: el máximo son 5.";
	public static final String SOLO_CON_CINCO = "Solo se marca apto desde aquí con las 5 rayas.";
	public static final String CAMBIO_A_LA_VEZ = "El grado ha cambiado mientras tanto. Vuelve a abrir la hoja.";
	public static final String DISCIPLINA_SIN_RALLAS = "La disciplina no existe o no tiene grados.";
	public static final String CONFIGURACION_VACIA = "Indica al menos una disciplina.";
	public static final String CONFIRMAR_QUITAR_APTO = "Al quitar rayas deja de estar apto para examen y se borra lo "
			+ "pendiente de su examen. Confírmalo para seguir.";
	public static final String PASES_CAMBIARON = PendientesAlQuitarRallas.PASES_CAMBIARON;
	public static final String PASE_NO_SE_BORRA = PendientesAlQuitarRallas.PASE_NO_SE_BORRA;
	public static final String CONVOCATORIA_NO_SE_QUITA = PendientesAlQuitarRallas.CONVOCATORIA_NO_SE_QUITA;

	private final EntityManager em;
	private final AlcanceActual alcanceActual;
	private final AsignacionProfesorRepository asignaciones;
	private final AlumnoDeporteRepository inscripciones;
	private final RegistroAccionesRallas registro;
	private final PendientesAlQuitarRallas pendientes;

	public RallasService(EntityManager em, AlcanceActual alcanceActual, AsignacionProfesorRepository asignaciones,
			AlumnoDeporteRepository inscripciones, RegistroAccionesRallas registro, PendientesAlQuitarRallas pendientes) {
		this.em = em;
		this.alcanceActual = alcanceActual;
		this.asignaciones = asignaciones;
		this.inscripciones = inscripciones;
		this.registro = registro;
		this.pendientes = pendientes;
	}

	// ------------------------------------------------------------------ pasos y apto desde la hoja

	/**
	 * Un paso de la hoja sobre el alumno del grupo, en la disciplina del grupo. Por orden: grupo ajeno (profesor) 403,
	 * grupo inexistente 404, sin permiso para cambiar (ayudante) 403, paso no válido 400, alumno fuera del grupo o de
	 * baja 404, sin la disciplina 404, rallas que no se usan (disciplina apagada, sin grado, PUM o DAN) 409, fuera de 0 a
	 * 10 o grado cambiado a la vez 409. Devuelve cómo queda.
	 *
	 * <p>Con paso negativo y 10 medias, «bajar desde las completas» (ver la clase): pendientes que no se pueden borrar
	 * 409 {@value #PASE_NO_SE_BORRA} / {@value #CONVOCATORIA_NO_SE_QUITA}; con apto o pendientes y sin
	 * {@code confirmarQuitarApto} 409 {@value #CONFIRMAR_QUITAR_APTO}; ids distintos de los de ahora 409
	 * {@value #PASES_CAMBIARON}. En los demás pasos, {@code confirmarQuitarApto}, {@code pasesABorrar} y
	 * {@code convocatoriasASalir} se ignoran.
	 */
	@Transactional(isolation = Isolation.READ_COMMITTED)
	public RallasDTOs.Estado paso(Via via, Long grupoId, Long alumnoId, Integer paso, Boolean confirmarQuitarApto,
			List<Long> pasesABorrar, List<Long> convocatoriasASalir) {
		GrupoDeLasRallas grupo = exigirGrupoQuePuedeCambiar(via, grupoId);
		if (paso == null || !(paso == -2 || paso == -1 || paso == 1 || paso == 2)) {
			throw new IllegalArgumentException(PASO_NO_VALIDO);
		}
		Inscripcion inscripcion = exigirInscripcionConRallas(grupo, grupoId, alumnoId);
		Long organizacion = TenantContext.get();
		if (paso < 0) {
			// Con 10 medias se deshace el apto y lo pendiente: sus cargos se bloquean antes que la inscripción (orden común).
			PendientesAlQuitarRallas.Bloqueados bloqueados = inscripcion.medias() == 10
					? pendientes.bloquear(inscripcion.id(), alumnoId, grupo.disciplina(), inscripcion.codigoGrado())
					: PendientesAlQuitarRallas.Bloqueados.NINGUNO;
			// El camino se decide con la inscripción ya bloqueada: las medias pudieron cambiar mientras se esperaba.
			if (inscripciones.bloquearFilaRallas(inscripcion.id(), organizacion).isEmpty()) {
				throw new NoSuchElementException(SIN_DISCIPLINA);
			}
			Object[] bloqueada = leer(inscripcion.id());
			if (!inscripcion.gradoId().equals(bloqueada[1])) {
				throw new IllegalStateException(CAMBIO_A_LA_VEZ);
			}
			if (((Number) bloqueada[0]).intValue() == 10) {
				return bajarDesdeCompletas(via, grupoId, alumnoId, paso, grupo, inscripcion, bloqueados,
						Boolean.TRUE.equals(bloqueada[2]), Boolean.TRUE.equals(confirmarQuitarApto), pasesABorrar,
						convocatoriasASalir);
			}
		}
		if (inscripciones.sumarMediasRallas(inscripcion.id(), organizacion, inscripcion.gradoId(), paso) == 0) {
			Object[] ahora = leer(inscripcion.id());
			if (!inscripcion.gradoId().equals(ahora[1])) {
				throw new IllegalStateException(CAMBIO_A_LA_VEZ);
			}
			throw new IllegalStateException(paso < 0 ? NO_HAY_TANTAS : NO_CABEN);
		}
		Object[] ahora = leer(inscripcion.id());
		int medias = ((Number) ahora[0]).intValue();
		Map<String, Object> valores = new LinkedHashMap<>();
		valores.put("alumno", alumnoId);
		valores.put("grupo", grupoId);
		valores.put("alumnoDeporte", inscripcion.id());
		valores.put("paso", paso);
		valores.put("medias", medias);
		registro.registrar(RegistroAccionesRallas.Accion.PASO, ruta(via, grupoId, alumnoId, ""), valores);
		return new RallasDTOs.Estado(alumnoId, grupo.disciplina(), medias, Boolean.TRUE.equals(ahora[2]));
	}

	/**
	 * «Marcar apto para examen» desde la hoja: con las 10 medias, en una sola sentencia, apto en la disciplina del grupo;
	 * las rallas se quedan en 10. Mismos códigos que {@link #paso}; con menos de 10 medias, 409 {@value #SOLO_CON_CINCO}
	 * sin cambiar nada. Si ya era apto, 200 con el estado y sin registro.
	 */
	@Transactional(isolation = Isolation.READ_COMMITTED)
	public RallasDTOs.Estado marcarApto(Via via, Long grupoId, Long alumnoId) {
		GrupoDeLasRallas grupo = exigirGrupoQuePuedeCambiar(via, grupoId);
		Inscripcion inscripcion = exigirInscripcionConRallas(grupo, grupoId, alumnoId);
		if (inscripciones.marcarAptoConRallasCompletas(inscripcion.id(), TenantContext.get(), inscripcion.gradoId()) == 0) {
			Object[] ahora = leer(inscripcion.id());
			if (!inscripcion.gradoId().equals(ahora[1])) {
				throw new IllegalStateException(CAMBIO_A_LA_VEZ);
			}
			int medias = ((Number) ahora[0]).intValue();
			if (medias < 10) {
				throw new IllegalStateException(SOLO_CON_CINCO);
			}
			if (Boolean.TRUE.equals(ahora[2])) {
				return new RallasDTOs.Estado(alumnoId, grupo.disciplina(), medias, true);
			}
			throw new IllegalStateException(CAMBIO_A_LA_VEZ);
		}
		Object[] ahora = leer(inscripcion.id());
		Map<String, Object> valores = new LinkedHashMap<>();
		valores.put("alumno", alumnoId);
		valores.put("grupo", grupoId);
		valores.put("alumnoDeporte", inscripcion.id());
		registro.registrar(RegistroAccionesRallas.Accion.APTO_DESDE_HOJA, ruta(via, grupoId, alumnoId, "/apto"), valores);
		return new RallasDTOs.Estado(alumnoId, grupo.disciplina(), ((Number) ahora[0]).intValue(),
				Boolean.TRUE.equals(ahora[2]));
	}

	/**
	 * {@code GET .../rallas/al-quitar}: qué pasaría al quitar rallas ahora. Mismos 403/404/409 que {@link #paso}. Con 10
	 * medias, los pases y convocatorias que se borrarían (409 si alguno no se puede); con menos, listas vacías. No
	 * bloquea ni cambia nada: el {@code POST} vuelve a comprobarlo todo con bloqueo.
	 */
	@Transactional(readOnly = true)
	public RallasDTOs.AlQuitar alQuitar(Via via, Long grupoId, Long alumnoId) {
		GrupoDeLasRallas grupo = exigirGrupoQuePuedeCambiar(via, grupoId);
		Inscripcion inscripcion = exigirInscripcionConRallas(grupo, grupoId, alumnoId);
		Object[] ahora = leer(inscripcion.id());
		int medias = ((Number) ahora[0]).intValue();
		boolean apto = Boolean.TRUE.equals(ahora[2]);
		if (medias != 10) {
			return new RallasDTOs.AlQuitar(alumnoId, grupo.disciplina(), medias, apto, List.of(), List.of());
		}
		PendientesAlQuitarRallas.Pendientes afectados = pendientes.buscar(inscripcion.id(), alumnoId, grupo.disciplina(),
				inscripcion.codigoGrado());
		pendientes.exigirQuitables(afectados);
		return new RallasDTOs.AlQuitar(alumnoId, grupo.disciplina(), medias, apto,
				afectados.pases().stream().map(pendientes::pase).toList(),
				afectados.convocatorias().stream().map(pendientes::convocatoria).toList());
	}

	/**
	 * Paso negativo con los pendientes y la inscripción bloqueados y 10 medias: comprobaciones, medias y apto en una
	 * sentencia, borrados y registro ({@code PASO} y, si había apto o pendientes, {@code APTO_QUITADO}).
	 */
	private RallasDTOs.Estado bajarDesdeCompletas(Via via, Long grupoId, Long alumnoId, int paso, GrupoDeLasRallas grupo,
			Inscripcion inscripcion, PendientesAlQuitarRallas.Bloqueados bloqueados, boolean aptoAntes, boolean confirmado,
			List<Long> pasesABorrar, List<Long> convocatoriasASalir) {
		PendientesAlQuitarRallas.Pendientes afectados = pendientes.leerBloqueados(bloqueados, inscripcion.id(), alumnoId,
				grupo.disciplina(), inscripcion.codigoGrado());
		pendientes.exigirQuitables(afectados);
		boolean pideConfirmar = aptoAntes || !afectados.vacios();
		if (pideConfirmar && !confirmado) {
			throw new IllegalStateException(CONFIRMAR_QUITAR_APTO);
		}
		PendientesAlQuitarRallas.exigirConfirmados(afectados, pasesABorrar, convocatoriasASalir);
		if (inscripciones.quitarDesdeCompletas(inscripcion.id(), TenantContext.get(), inscripcion.gradoId(), paso) == 0) {
			throw new IllegalStateException(CAMBIO_A_LA_VEZ);
		}
		String ruta = ruta(via, grupoId, alumnoId, "");
		PendientesAlQuitarRallas.Quitados quitados = pendientes.borrar(afectados, ruta);
		Object[] ahora = leer(inscripcion.id());
		int medias = ((Number) ahora[0]).intValue();
		Map<String, Object> valores = new LinkedHashMap<>();
		valores.put("alumno", alumnoId);
		valores.put("grupo", grupoId);
		valores.put("alumnoDeporte", inscripcion.id());
		valores.put("paso", paso);
		valores.put("medias", medias);
		registro.registrar(RegistroAccionesRallas.Accion.PASO, ruta, valores);
		if (pideConfirmar) {
			Map<String, Object> quitado = new LinkedHashMap<>();
			quitado.put("alumno", alumnoId);
			quitado.put("grupo", grupoId);
			quitado.put("alumnoDeporte", inscripcion.id());
			quitado.put("aptoAntes", aptoAntes);
			quitado.put("pasesBorrados", quitados.pases().size());
			quitado.put("convocatoriasSalidas", quitados.convocatorias().size());
			registro.registrar(RegistroAccionesRallas.Accion.APTO_QUITADO, ruta, quitado);
		}
		return new RallasDTOs.Estado(alumnoId, grupo.disciplina(), medias, Boolean.TRUE.equals(ahora[2]),
				quitados.pases(), quitados.convocatorias());
	}

	// ------------------------------------------------------------------ cambio de grado

	/**
	 * Cambio de grado de la inscripción (pase de examen o recompensa al cobrar, cambio manual, convocatoria: todo pasa
	 * por {@code AlumnoDeporteService.actualizarGradoPorCodigo}): si el grado es otro, las rallas vuelven a 0 (aunque hoy
	 * no se vean) y queda en el registro. Con el mismo grado, o si ya estaban en 0, nada. Debe llamarse dentro de la
	 * transacción del cambio; la inscripción ya existe.
	 */
	public void ponerACeroPorCambioDeGrado(AlumnoDeporte inscripcion, Long gradoAnterior, Long gradoNuevo) {
		if (inscripcion == null || inscripcion.getId() == null
				|| (gradoAnterior == null ? gradoNuevo == null : gradoAnterior.equals(gradoNuevo))) {
			return;
		}
		if (inscripciones.ponerMediasRallasACero(inscripcion.getId(), TenantContext.get()) == 0) {
			inscripcion.reflejarMediasRallas(0);
			return;
		}
		inscripcion.reflejarMediasRallas(0);
		Map<String, Object> valores = new LinkedHashMap<>();
		valores.put("alumno", inscripcion.getAlumno() == null ? null : inscripcion.getAlumno().getId());
		valores.put("alumnoDeporte", inscripcion.getId());
		valores.put("gradoAnterior", gradoAnterior);
		valores.put("gradoNuevo", gradoNuevo);
		String porDefecto = inscripcion.getAlumno() == null ? "/api/alumnos"
				: "/api/alumnos/" + inscripcion.getAlumno().getId() + "/deportes/" + inscripcion.getDeporte() + "/grado";
		registro.registrar(RegistroAccionesRallas.Accion.A_CERO_POR_GRADO, RegistroAccionesRallas.rutaActualO(porDefecto),
				valores);
	}

	// ------------------------------------------------------------------ lectura (pasar lista, listados)

	/**
	 * Quien hace la petición puede cambiar las rallas de los alumnos de este grupo: alcance total (propietario o gestor),
	 * responsable de la sede del grupo o profesor TITULAR del grupo. El ayudante, no. Sin sesión, no.
	 */
	public boolean puedeCambiar(Long grupoId, Long sedeId) {
		AlcanceSesion alcance = alcanceActual.obtener();
		if (alcance.total()) {
			return true;
		}
		if (sedeId != null && alcance.sedes().contains(sedeId)) {
			return true;
		}
		return esTitular(alcance, grupoId);
	}

	// ------------------------------------------------------------------ configuración

	/** Las disciplinas activas con sistema de grados de la escuela, por orden e id, con su interruptor. */
	@Transactional(readOnly = true)
	public List<RallasDTOs.Disciplina> configuracion() {
		return disciplinasConGrados().stream()
				.map(d -> new RallasDTOs.Disciplina(d.getCodigo(), d.getNombre(), Boolean.TRUE.equals(d.getRallasActivas())))
				.toList();
	}

	/**
	 * Cambia el interruptor de las disciplinas indicadas (código → activas). Todo o nada: vacío, una disciplina que no
	 * está en {@link #configuracion()} o un valor nulo, 400 sin cambiar nada. Cada cambio real queda en el registro;
	 * desactivar no borra las rallas de nadie. Devuelve la configuración completa.
	 */
	@Transactional
	public List<RallasDTOs.Disciplina> cambiarConfiguracion(Map<String, Boolean> cambios) {
		if (cambios == null || cambios.isEmpty()) {
			throw new IllegalArgumentException(CONFIGURACION_VACIA);
		}
		Map<String, Disciplina> porCodigo = new LinkedHashMap<>();
		for (Disciplina disciplina : disciplinasConGrados()) {
			porCodigo.put(disciplina.getCodigo(), disciplina);
		}
		for (Map.Entry<String, Boolean> cambio : cambios.entrySet()) {
			if (cambio.getKey() == null || cambio.getValue() == null || !porCodigo.containsKey(cambio.getKey())) {
				throw new IllegalArgumentException(DISCIPLINA_SIN_RALLAS);
			}
		}
		for (Map.Entry<String, Boolean> cambio : cambios.entrySet()) {
			Disciplina disciplina = porCodigo.get(cambio.getKey());
			boolean antes = Boolean.TRUE.equals(disciplina.getRallasActivas());
			boolean despues = cambio.getValue();
			if (antes == despues) {
				continue;
			}
			disciplina.setRallasActivas(despues);
			Map<String, Object> valores = new LinkedHashMap<>();
			valores.put("disciplina", disciplina.getId());
			registro.registrar(despues ? RegistroAccionesRallas.Accion.ACTIVADAS : RegistroAccionesRallas.Accion.DESACTIVADAS,
					"/api/admin/configuracion/rallas", valores);
		}
		em.flush();
		return configuracion();
	}

	// ------------------------------------------------------------------ apoyo

	/** Código de la disciplina del grupo y su sede. */
	private record GrupoDeLasRallas(String disciplina, Long sedeId) {
	}

	/**
	 * La inscripción del alumno en la disciplina del grupo, su grado, id y código (ya comprobado que lleva rallas), y sus
	 * medias, todo leído sin bloquear.
	 */
	private record Inscripcion(Long id, Long gradoId, String codigoGrado, int medias) {
	}

	/**
	 * Profesor: el grupo es de {@code alcance.grupos()} (403 de Spring Security). El grupo existe en la escuela activa
	 * (404). Quien llama puede cambiar las rallas en él ({@link #puedeCambiar}; si no, 403 con {@code {"mensaje"}}
	 * {@value #SOLO_TITULAR}: {@link SecurityException}, como el resto de errores del contrato).
	 */
	private GrupoDeLasRallas exigirGrupoQuePuedeCambiar(Via via, Long grupoId) {
		AlcanceSesion alcance = alcanceActual.obtener();
		if (via == Via.PROFESOR && (grupoId == null || !alcance.grupos().contains(grupoId))) {
			throw new AccessDeniedException("Acceso denegado.");
		}
		List<Object[]> filas = em
				.createQuery("SELECT d.codigo, g.sedeId FROM Grupo g LEFT JOIN g.disciplina d WHERE g.id = :grupo",
						Object[].class)
				.setParameter("grupo", grupoId).getResultList();
		if (filas.isEmpty()) {
			throw new NoSuchElementException(GRUPO_NO_EXISTE);
		}
		GrupoDeLasRallas grupo = new GrupoDeLasRallas((String) filas.get(0)[0], (Long) filas.get(0)[1]);
		if (!puedeCambiar(grupoId, grupo.sedeId())) {
			throw new SecurityException(SOLO_TITULAR);
		}
		return grupo;
	}

	/**
	 * El alumno está en el grupo y activo (404), tiene la disciplina del grupo activa (404) y sus rallas se usan: la
	 * disciplina las tiene activas, tiene grado y no es PUM ni DAN (409).
	 */
	private Inscripcion exigirInscripcionConRallas(GrupoDeLasRallas grupo, Long grupoId, Long alumnoId) {
		if (alumnoId == null) {
			throw new NoSuchElementException(ALUMNO_NO_ES_DEL_GRUPO);
		}
		Long enGrupo = em.createQuery("""
				SELECT COUNT(a.id) FROM Grupo g JOIN g.alumnos a
				WHERE g.id = :grupo AND a.id = :alumno AND a.activo = TRUE""", Long.class)
				.setParameter("grupo", grupoId).setParameter("alumno", alumnoId).getSingleResult();
		if (enGrupo == null || enGrupo == 0) {
			throw new NoSuchElementException(ALUMNO_NO_ES_DEL_GRUPO);
		}
		if (grupo.disciplina() == null) {
			throw new NoSuchElementException(SIN_DISCIPLINA);
		}
		List<Object[]> filas = em.createQuery("""
				SELECT ad.id, gr.id, gr.codigo, d.rallasActivas, ad.mediasRallas FROM AlumnoDeporte ad JOIN ad.disciplina d
				LEFT JOIN ad.grado gr
				WHERE ad.alumno.id = :alumno AND d.codigo = :disciplina AND ad.activo = TRUE""", Object[].class)
				.setParameter("alumno", alumnoId).setParameter("disciplina", grupo.disciplina()).getResultList();
		if (filas.isEmpty()) {
			throw new NoSuchElementException(SIN_DISCIPLINA);
		}
		Object[] fila = filas.get(0);
		if (!Boolean.TRUE.equals(fila[3])) {
			throw new IllegalStateException(DESACTIVADAS);
		}
		if (fila[1] == null) {
			throw new IllegalStateException(SIN_GRADO);
		}
		if (!ReglaRallas.gradoLlevaRallas((String) fila[2])) {
			throw new IllegalStateException(GRADO_SIN_RALLAS);
		}
		return new Inscripcion((Long) fila[0], (Long) fila[1], (String) fila[2],
				fila[4] == null ? 0 : ((Number) fila[4]).intValue());
	}

	/** {@code [medias, gradoId, apto]} confirmados de la inscripción. */
	private Object[] leer(Long inscripcionId) {
		List<Object[]> filas = inscripciones.leerRallas(inscripcionId);
		if (filas.isEmpty()) {
			throw new NoSuchElementException(SIN_DISCIPLINA);
		}
		return filas.get(0);
	}

	/** Titular del grupo: el grupo es de sus grupos (membresía PROFESOR activa) y su asignación es TITULAR. */
	private boolean esTitular(AlcanceSesion alcance, Long grupoId) {
		if (grupoId == null || !alcance.grupos().contains(grupoId)) {
			return false;
		}
		Long organizacion = TenantContext.get();
		Long usuario = CobroService.usuarioActualId();
		if (organizacion == null || usuario == null) {
			return false;
		}
		for (AsignacionProfesor asignacion : asignaciones.findByUsuarioIdAndOrganizacionId(usuario, organizacion)) {
			if (grupoId.equals(asignacion.getGrupoId()) && asignacion.getRol() == RolAsignacionProfesor.TITULAR) {
				return true;
			}
		}
		return false;
	}

	private List<Disciplina> disciplinasConGrados() {
		return new ArrayList<>(em.createQuery("""
				SELECT d FROM Disciplina d WHERE d.activa = TRUE AND d.sistemaGrados IS NOT NULL
				ORDER BY d.orden, d.id""", Disciplina.class).getResultList());
	}

	private static String ruta(Via via, Long grupoId, Long alumnoId, String sufijo) {
		String prefijo = via == Via.PROFESOR ? "/api/profesor/grupos/" : "/api/grupos/";
		return prefijo + grupoId + "/alumnos/" + alumnoId + "/rallas" + sufijo;
	}
}
