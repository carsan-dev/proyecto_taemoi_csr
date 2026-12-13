package com.taemoi.project.services;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Objects;
import java.util.Set;
import java.util.function.Supplier;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import com.taemoi.project.acceso.PredicadosAlcance;
import com.taemoi.project.dtos.request.CajaRequests;
import com.taemoi.project.dtos.response.CajaDTOs;
import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.Cobro;
import com.taemoi.project.entities.EntregaCaja;
import com.taemoi.project.entities.EstadoCobro;
import com.taemoi.project.entities.EstadoEntregaCaja;
import com.taemoi.project.entities.EstadoMovimientoCaja;
import com.taemoi.project.entities.MetodoPago;
import com.taemoi.project.entities.MovimientoCaja;
import com.taemoi.project.entities.OrigenCobro;
import com.taemoi.project.entities.TipoMovimientoCaja;
import com.taemoi.project.organizacion.AlcanceActual;
import com.taemoi.project.organizacion.AlcanceSesion;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.CobroRepository;
import com.taemoi.project.repositories.EntregaCajaRepository;
import com.taemoi.project.repositories.MovimientoCajaRepository;
import com.taemoi.project.repositories.SedeRepository;
import com.taemoi.project.repositories.SolicitudRepository;
import com.taemoi.project.utils.ImporteCargo;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;

/**
 * Caja de sede (pieza 6b-2, docs/multi-escuela/entrega6-plan.md §7 y fase3-sedes-permisos.md D4).
 *
 * <p><b>Flujo.</b> El profesor cobra en efectivo cargos pendientes de alumnos de sus grupos (origen PROFESOR): ese
 * dinero queda PENDIENTE DE ENTREGA hasta que quien lo recibe (responsable de la sede, gestor o propietario) registra
 * una entrega con los cobros, lo declarado (Σ de sus importes) y lo contado. Lo que cobran el responsable, el gestor o el
 * propietario entra en la caja al momento (decisión 1). Una diferencia entre contado y declarado crea su movimiento
 * SOBRANTE o FALTANTE automático (decisión 5). El propietario anula entregas (sus cobros vuelven a pendientes y su
 * movimiento automático se anula) y movimientos sueltos (decisión 4).
 *
 * <p><b>Saldo de caja de una sede</b> (estado actual):
 *
 * <pre>
 * saldo = Σ cobro.importe  [ACTIVO, metodo EFECTIVO, sede, y (origen ≠ PROFESOR o entrega_caja_id NOT NULL)]
 *       + Σ movimiento.importe [ACTIVO, metodo EFECTIVO, sede, cualquier tipo]
 * </pre>
 *
 * Una entrega ANULADA libera sus cobros (vuelven a pendientes, dejan de sumar) y anula su movimiento automático (deja
 * de sumar): la caja deja de contarla. El SOBRANTE o FALTANTE automático hace que lo entregado sume lo CONTADO.
 *
 * <p><b>Concurrencia</b> (READ_COMMITTED, como {@link CobroService}): registrar una entrega bloquea sus cobros con
 * SELECT ... FOR UPDATE en orden de id ANTES de validarlos; anular una entrega bloquea la entrega y después sus cobros
 * (en orden de id); la reversión de un cobro (PUT del cargo, convocatoria, deshacer del profesor) bloquea el cargo y
 * después el cobro ({@link CobroService#anular}). Estas vías no bloquean un cobro y después un cargo o una entrega.
 * Borrar una convocatoria bloquea antes todos sus cargos, por id. Excepción: borrar un alumno anula los cobros de sus
 * cargos con un UPDATE masivo
 * ({@link CobroService#alBorrarCargos}) ANTES de borrar los cargos (cobro → cargo); su cruce con una reversión puede
 * producir un interbloqueo que InnoDB detecta: la víctima recibe 409 (concurrencia) y su transacción se deshace entera.
 * {@code @Version} en las tres entidades como red de seguridad. Pieza 6c-3: aceptar una solicitud bloquea antes la fila
 * de la solicitud y después lo de siempre (A7: entrega → cobros; A9: el movimiento); deshacer un cobro ya entregado
 * (decisión 193) bloquea cargo → entrega → cobro.
 *
 * <p><b>Devolución enlazada</b> (pieza 6c-6, decisión 153): un movimiento DEVOLUCION por −importe del cobro, con
 * {@code cobro_id}, el cargo, el alumno y el método del cobro; el cobro no se anula. La registra quien tiene el dinero
 * (195): la sede ({@link #devolverEnSede}, o {@link #crearMovimiento} con {@code cobroId}) si ya está en su caja; el
 * profesor que aún lo lleva encima ({@link #devolverDelProfesor}, D6c-10), con una entrega de ese cobro con contado 0
 * cuya diferencia es la DEVOLUCION (saldo igual). El saldo suma solo los movimientos EFECTIVO (D6c-13). Si se anula
 * una devolución de un encargo (con su entrega, A7, o suelta, A9), el encargo vuelve a tenerla pendiente.
 *
 * <p>Toda escritura queda en el registro de acciones ({@link RegistroAccionesCaja}) en su misma transacción.
 */
@Service
public class CajaService {

	/** Zona de la escuela para el período por defecto y la fecha de entregas y movimientos. */
	public static final ZoneId ZONA = ZoneId.of("Europe/Madrid");

	private static final int MAX_TEXTO = 500;
	private static final int TAMANO_PAGINA_MAXIMO = 100;
	/** Pieza 6c-4 (D6c-14): «Entregados recientes» = los últimos 30 días, 50 como mucho. */
	static final int DIAS_ENTREGADOS_RECIENTES = 30;
	static final int MAX_ENTREGADOS_RECIENTES = 50;

	static final String NOTA_OBLIGATORIA_DIFERENCIA = "Lo contado no coincide con lo declarado: la nota es obligatoria.";
	static final String COBRO_YA_ENTREGADO = "Algún cobro ya está incluido en una entrega de caja.";
	static final String COBRO_NO_ACTIVO = "Algún cobro ya no está activo.";
	/** Pieza 6c-6: la devolución de un cobro que aún lleva el profesor encima la registra él (D6c-10). */
	public static final String DINERO_LO_LLEVA_EL_PROFESOR = "El profesor aún lleva el dinero encima: la devolución la "
			+ "registra él desde Mi caja.";
	static final String SOLO_DEVOLUCION_ENLAZADA = "Solo una devolución se enlaza a un cobro.";
	static final String DEVOLUCION_IMPORTE_ENTERO = "Una devolución enlazada es por el importe entero del cobro.";
	static final String DEVOLUCION_OTRO_ALUMNO = "El alumno no es el del cobro.";
	static final String DEVOLUCION_COBRO_OTRA_SEDE = "El cobro no es de esta sede.";
	static final String DEVOLUCION_COBRO_NO_ACTIVO = "El cobro ya no está activo.";
	static final String DEVOLUCION_COBRO_SIN_SEDE = "El cobro no tiene sede: no hay caja en la que apuntar la "
			+ "devolución.";
	static final String DEVOLUCION_COBRO_CAMBIADO = "El cobro ha cambiado mientras se registraba la devolución: "
			+ "vuelve a intentarlo.";
	static final String DEVOLUCION_DESDE_EL_ENCARGO = "El cobro es de un encargo con la devolución pendiente: "
			+ "regístrala desde el encargo.";
	/** Nombre de la clave única de V31_8 («una DEVOLUCION ACTIVA por cobro», D6c-11). */
	static final String CLAVE_DEVOLUCION_ACTIVA = "uk_movimiento_caja_cobro_devuelto_activo";

	private final CobroRepository cobros;
	private final EntregaCajaRepository entregas;
	private final MovimientoCajaRepository movimientos;
	private final SedeRepository sedes;
	private final AlumnoRepository alumnos;
	private final AlcanceActual alcanceActual;
	private final ProductoAlumnoService productosAlumno;
	private final RegistroAccionesCaja registro;
	private final SolicitudRepository solicitudes;
	private final CobroService cobroService;
	private final PendienteVencidoService pendienteVencido;
	private final TransactionTemplate transaccion;

	@PersistenceContext
	private EntityManager em;

	public CajaService(CobroRepository cobros, EntregaCajaRepository entregas, MovimientoCajaRepository movimientos,
			SedeRepository sedes, AlumnoRepository alumnos, AlcanceActual alcanceActual,
			ProductoAlumnoService productosAlumno, RegistroAccionesCaja registro, SolicitudRepository solicitudes,
			CobroService cobroService, PendienteVencidoService pendienteVencido,
			PlatformTransactionManager transacciones) {
		this.cobros = cobros;
		this.entregas = entregas;
		this.movimientos = movimientos;
		this.sedes = sedes;
		this.alumnos = alumnos;
		this.alcanceActual = alcanceActual;
		this.productosAlumno = productosAlumno;
		this.registro = registro;
		this.solicitudes = solicitudes;
		this.cobroService = cobroService;
		this.pendienteVencido = pendienteVencido;
		this.transaccion = new TransactionTemplate(transacciones);
		this.transaccion.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
	}

	// ------------------------------------------------------------------ profesor (filas; solo sus propios totales)

	/**
	 * Cargos PENDIENTES (pagado falso o nulo) de los alumnos de los grupos del profesor de la sesión, de cualquier tipo.
	 * Una consulta con los datos que se muestran (sin cargar entidades). Solo cargos con {@code alumno_id} (los que el
	 * profesor puede cobrar) y no cancelados (pieza 6b-2c). Sin grupos en el alcance (o con alcance total), lista vacía.
	 * Pieza 8b-3p: cada cargo dice si está vencido y lleva los grupos del profesor en los que está el alumno, con dos
	 * consultas más por lote (no por alumno). Decisión 516: esos {@code grupos} solo incluyen aquellos en cuya disciplina
	 * el alumno tiene la inscripción activa (mismo criterio que {@link #alumnosDeMisGrupos()}); qué cargos se listan no
	 * cambia, y si el alumno ya no está activo en ninguna disciplina de sus grupos, el cargo sale con {@code grupos} vacío.
	 */
	public List<CajaDTOs.CargoPendienteProfesor> cargosPendientesDelProfesor() {
		Set<Long> grupos = gruposDelProfesor();
		if (grupos.isEmpty()) {
			return List.of();
		}
		List<Object[]> filas = em.createQuery("""
				SELECT pa.id, a.id, a.nombre, a.apellidos, pa.concepto, pa.precio, pa.fechaAsignacion, pa.sedeId, s.nombre,
				  pa.cantidad
				FROM ProductoAlumno pa JOIN pa.alumno a LEFT JOIN Sede s ON s.id = pa.sedeId
				WHERE (pa.pagado IS NULL OR pa.pagado = FALSE) AND pa.canceladoEn IS NULL
				  AND EXISTS (SELECT g.id FROM Grupo g JOIN g.alumnos m WHERE m.id = a.id AND g.id IN :grupos)
				ORDER BY a.apellidos, a.nombre, pa.fechaAsignacion, pa.id""", Object[].class)
				.setParameter("grupos", grupos).getResultList();
		if (filas.isEmpty()) {
			return List.of();
		}
		Set<Long> alumnosConCargos = new LinkedHashSet<>();
		for (Object[] f : filas) {
			alumnosConCargos.add((Long) f[1]);
		}
		Map<Long, List<String>> gruposPorAlumno = nombresDeGrupos(grupos, alumnosConCargos);
		Set<Long> vencidos = pendienteVencido.cargosVencidosDeAlumnos(alumnosConCargos);
		List<CajaDTOs.CargoPendienteProfesor> resultado = new ArrayList<>(filas.size());
		for (Object[] f : filas) {
			resultado.add(new CajaDTOs.CargoPendienteProfesor((Long) f[0], (Long) f[1], (String) f[2], (String) f[3],
					(String) f[4], ImporteCargo.de((Double) f[5], (Integer) f[9]), (Date) f[6], (Long) f[7],
					(String) f[8], vencidos.contains(f[0]), gruposPorAlumno.getOrDefault(f[1], List.of())));
		}
		return resultado;
	}

	/**
	 * Por alumno, los nombres de los grupos indicados en los que está. Decisión 516: solo cuentan los grupos cuya
	 * disciplina tiene el alumno con inscripción activa; si no tiene ninguna inscripción, cuentan todos (criterio de las
	 * decisiones 310 y 515, por cada par alumno-grupo). No filtra por {@code Alumno#activo}. Una consulta con los datos
	 * que se muestran (sin cargar entidades ni turnos). El filtro por escuela de {@code @TenantId} lo aplican
	 * {@code Grupo} y {@code Alumno}.
	 */
	private Map<Long, List<String>> nombresDeGrupos(Set<Long> grupos, Set<Long> alumnosConCargos) {
		Map<Long, List<String>> porAlumno = new HashMap<>();
		for (Object[] f : em.createQuery("""
				SELECT a.id, g.nombre
				FROM Grupo g JOIN g.alumnos a
				WHERE g.id IN :grupos AND a.id IN :alumnos
				  AND (NOT EXISTS (SELECT ad.id FROM AlumnoDeporte ad WHERE ad.alumno = a) OR EXISTS (SELECT ad2.id
				  FROM AlumnoDeporte ad2 WHERE ad2.alumno = a AND ad2.activo = TRUE
				  AND ad2.disciplina.codigo = g.disciplina.codigo))
				ORDER BY g.nombre, g.id""", Object[].class)
				.setParameter("grupos", grupos).setParameter("alumnos", alumnosConCargos).getResultList()) {
			porAlumno.computeIfAbsent((Long) f[0], id -> new ArrayList<>()).add((String) f[1]);
		}
		return porAlumno;
	}

	/**
	 * Pieza 6b-3b-1: alumnos ACTIVOS de los grupos del profesor de la sesión en la escuela activa (el filtro por escuela
	 * lo pone {@code @TenantId} en Grupo y Alumno), sin duplicados, por apellidos, nombre e id; cada uno con los nombres
	 * de SUS grupos (los del profesor) en los que está, por nombre. Mismo criterio que Mis grupos y Grupos en gestión
	 * (decisiones 310 y 515): un alumno cuenta en un grupo si está activo y, si tiene alguna inscripción, la tiene activa
	 * en la disciplina del grupo (sin ninguna inscripción, cuenta). El criterio se aplica por cada par alumno-grupo: sus
	 * {@code grupos} y {@code sedes} solo incluyen los grupos donde se cumple, y quien no cumple en ninguno no sale. Una
	 * consulta con los datos que se muestran (sin cargar entidades). Sin grupos en el alcance (o con alcance total), lista vacía.
	 */
	public List<CajaDTOs.AlumnoDeMisGrupos> alumnosDeMisGrupos() {
		Set<Long> grupos = gruposDelProfesor();
		if (grupos.isEmpty()) {
			return List.of();
		}
		// Pieza 6c-8: en la misma consulta, la sede de cada grupo (D6c-9: las distintas y no nulas, como al pedir).
		List<Object[]> filas = em.createQuery("""
				SELECT a.id, a.nombre, a.apellidos, g.nombre, g.sedeId, s.nombre
				FROM Grupo g JOIN g.alumnos a LEFT JOIN Sede s ON s.id = g.sedeId
				WHERE g.id IN :grupos AND a.activo = TRUE AND (NOT EXISTS (SELECT ad.id FROM AlumnoDeporte ad
				WHERE ad.alumno = a) OR EXISTS (SELECT ad2.id FROM AlumnoDeporte ad2 WHERE ad2.alumno = a
				AND ad2.activo = TRUE AND ad2.disciplina.codigo = g.disciplina.codigo))
				ORDER BY a.apellidos, a.nombre, a.id, g.nombre, g.id""", Object[].class)
				.setParameter("grupos", grupos).getResultList();
		Map<Long, CajaDTOs.AlumnoDeMisGrupos> porAlumno = new LinkedHashMap<>();
		Map<Long, Map<Long, String>> sedesPorAlumno = new HashMap<>();
		for (Object[] f : filas) {
			CajaDTOs.AlumnoDeMisGrupos alumno = porAlumno.computeIfAbsent((Long) f[0],
					id -> new CajaDTOs.AlumnoDeMisGrupos(id, (String) f[1], (String) f[2], new ArrayList<>()));
			String grupo = (String) f[3];
			if (grupo != null && !alumno.grupos().contains(grupo)) {
				alumno.grupos().add(grupo);
			}
			Long sede = (Long) f[4];
			if (sede != null) {
				sedesPorAlumno.computeIfAbsent(alumno.alumnoId(), id -> new HashMap<>()).putIfAbsent(sede,
						f[5] == null ? "Sede " + sede : (String) f[5]);
			}
		}
		return porAlumno.values().stream().map(a -> new CajaDTOs.AlumnoDeMisGrupos(a.alumnoId(), a.nombre(),
				a.apellidos(), List.copyOf(a.grupos()), sedesPorAlumno.getOrDefault(a.alumnoId(), Map.of()).entrySet()
						.stream().map(e -> new CajaDTOs.SedeDeGrupo(e.getKey(), e.getValue()))
						.sorted(Comparator.comparing(CajaDTOs.SedeDeGrupo::nombre)
								.thenComparing(CajaDTOs.SedeDeGrupo::id))
						.toList())).toList();
	}

	/** Cobra en efectivo un cargo de sus grupos (ver {@link ProductoAlumnoService#cobrarEnEfectivoComoProfesor}). */
	public CajaDTOs.CobroCaja cobrarComoProfesor(Long cargoId) {
		Cobro cobro = productosAlumno.cobrarEnEfectivoComoProfesor(cargoId);
		return filasDeCobros(List.of(cobro)).get(0);
	}

	/** Deshace su cobro (ver {@link ProductoAlumnoService#deshacerCobroDeProfesor}). */
	public void deshacerCobroDelProfesor(Long cobroId) {
		deshacerCobroDelProfesor(cobroId, null);
	}

	/** Pieza 6b-2c: deshace su cobro con su motivo ({@code null} = AUN_NO_PAGADO, como en la 6b-2). */
	public void deshacerCobroDelProfesor(Long cobroId, CajaRequests.MotivoDeshacer motivo) {
		productosAlumno.deshacerCobroDeProfesor(cobroId, CobroService.usuarioActualId(), motivo);
	}

	/** Productos que el profesor puede apuntar y cobrar (la lista blanca de {@link ProductoAlumnoService}). */
	public List<CajaDTOs.ProductoVendible> productosVendiblesPorProfesor() {
		return productosAlumno.productosVendiblesPorProfesor().stream()
				.map(p -> new CajaDTOs.ProductoVendible(p.getId(), p.getConcepto(), importe(p.getPrecio()))).toList();
	}

	/** Apunta y cobra un producto (ver {@link ProductoAlumnoService#apuntarYCobrarProductoComoProfesor}). */
	public CajaDTOs.CobroCaja apuntarYCobrarProductoComoProfesor(Long alumnoId, Long productoId) {
		Cobro cobro = productosAlumno.apuntarYCobrarProductoComoProfesor(alumnoId, productoId);
		return filasDeCobros(List.of(cobro)).get(0);
	}

	/**
	 * Sus cobros pendientes de entrega, con SUS totales (número e importe): lo que lleva encima. Nunca totales de sede,
	 * caja, escuela ni de otros profesores.
	 */
	public CajaDTOs.MisCobrosPendientes cobrosPendientesDeEntregaDelProfesor() {
		Long usuarioId = CobroService.usuarioActualId();
		List<CajaDTOs.CobroCaja> filas = usuarioId == null ? List.of()
				: filasDeCobros(cobros.pendientesDeEntregaDelProfesor(usuarioId));
		BigDecimal total = dosDecimales(
				filas.stream().map(CajaDTOs.CobroCaja::importe).reduce(BigDecimal.ZERO, BigDecimal::add));
		return new CajaDTOs.MisCobrosPendientes(filas.size(), total, filas);
	}

	/**
	 * Pieza 6c-4 (D6c-14): sus cobros ya entregados a la sede (origen PROFESOR, cobrados por él, ACTIVOS, en una entrega
	 * ACTIVA con fecha en los últimos {@value #DIAS_ENTREGADOS_RECIENTES} días), {@value #MAX_ENTREGADOS_RECIENTES} como
	 * mucho, de la entrega más reciente a la más antigua. Cada fila dice si tiene su solicitud de deshacer pendiente y,
	 * si ya no se puede pedir, por qué (la misma comprobación que {@link SolicitudService#pedirDeshacer}). Una consulta
	 * para las filas y consultas fijas para toda la lista (sin N+1). Las dos entidades llevan {@code @TenantId}.
	 */
	public List<CajaDTOs.CobroEntregadoReciente> cobrosEntregadosRecientesDelProfesor() {
		Long usuarioId = CobroService.usuarioActualId();
		if (usuarioId == null) {
			return List.of();
		}
		List<Object[]> filas = em.createQuery("""
				SELECT c, e.fecha FROM Cobro c, EntregaCaja e
				WHERE e.id = c.entregaCajaId AND c.cobradoPorUsuarioId = :usuario
				  AND c.origen = com.taemoi.project.entities.OrigenCobro.PROFESOR
				  AND c.estado = com.taemoi.project.entities.EstadoCobro.ACTIVO
				  AND e.estado = com.taemoi.project.entities.EstadoEntregaCaja.ACTIVA AND e.fecha >= :desde
				ORDER BY e.fecha DESC, c.id DESC""", Object[].class).setParameter("usuario", usuarioId)
				.setParameter("desde", LocalDateTime.now(ZONA).minusDays(DIAS_ENTREGADOS_RECIENTES))
				.setMaxResults(MAX_ENTREGADOS_RECIENTES).getResultList();
		if (filas.isEmpty()) {
			return List.of();
		}
		List<Cobro> lista = filas.stream().map(f -> (Cobro) f[0]).toList();
		List<Long> cobroIds = lista.stream().map(Cobro::getId).toList();
		List<Long> cargoIds = lista.stream().map(Cobro::getProductoAlumnoId).filter(Objects::nonNull).distinct()
				.toList();
		Map<Long, String[]> nombres = nombresDeAlumnos(lista.stream().map(Cobro::getAlumnoId).filter(Objects::nonNull)
				.collect(java.util.stream.Collectors.toCollection(LinkedHashSet::new)));
		Map<Long, String> nombresDeSedes = new HashMap<>();
		List<Long> sedeIds = lista.stream().map(Cobro::getSedeId).filter(Objects::nonNull).distinct().toList();
		if (!sedeIds.isEmpty()) {
			for (Object[] f : em.createQuery("SELECT s.id, s.nombre FROM Sede s WHERE s.id IN :ids", Object[].class)
					.setParameter("ids", sedeIds).getResultList()) {
				nombresDeSedes.put((Long) f[0], (String) f[1]);
			}
		}
		Set<Long> ventas = productosAlumno.cobrosQueSonVentaDelProfesor(lista);
		// Solicitudes PENDIENTES de esos cobros: la suya de deshacer (para retirarla) u otra que impide pedir.
		Map<Long, Object[]> pendientes = new HashMap<>();
		for (Object[] f : em.createQuery("SELECT s.cobroId, s.id, s.tipo, s.solicitadoPorUsuarioId FROM Solicitud s "
				+ "WHERE s.cobroId IN :ids AND s.estado = com.taemoi.project.entities.EstadoSolicitud.PENDIENTE",
				Object[].class).setParameter("ids", cobroIds).getResultList()) {
			pendientes.put((Long) f[0], f);
		}
		Set<Long> conDevolucion = new java.util.HashSet<>(em.createQuery("SELECT m.cobroId FROM MovimientoCaja m "
				+ "WHERE m.cobroId IN :ids AND m.tipo = com.taemoi.project.entities.TipoMovimientoCaja.DEVOLUCION "
				+ "AND m.estado = com.taemoi.project.entities.EstadoMovimientoCaja.ACTIVO", Long.class)
				.setParameter("ids", cobroIds).getResultList());
		Set<Long> conDevolucionPendiente = cargoIds.isEmpty() ? Set.of()
				: new java.util.HashSet<>(em.createQuery("SELECT s.productoAlumnoId FROM Solicitud s "
						+ "WHERE s.productoAlumnoId IN :ids AND s.tipo = com.taemoi.project.entities.TipoSolicitud.ENCARGO "
						+ "AND s.devolucionPendiente = TRUE", Long.class).setParameter("ids", cargoIds).getResultList());
		Set<Long> cargosNoPagados = cargoIds.isEmpty() ? Set.of()
				: new java.util.HashSet<>(em.createQuery("SELECT pa.id FROM ProductoAlumno pa WHERE pa.id IN :ids "
						+ "AND (pa.pagado IS NULL OR pa.pagado = FALSE)", Long.class).setParameter("ids", cargoIds)
						.getResultList());
		List<CajaDTOs.CobroEntregadoReciente> resultado = new ArrayList<>(filas.size());
		for (Object[] f : filas) {
			Cobro c = (Cobro) f[0];
			Object[] pendiente = pendientes.get(c.getId());
			Long suyaPendiente = pendiente != null
					&& pendiente[2] == com.taemoi.project.entities.TipoSolicitud.DESHACER_COBRO_ENTREGADO
					&& usuarioId.equals(pendiente[3]) ? (Long) pendiente[1] : null;
			String noSePuedePedir;
			if (c.getProductoAlumnoId() == null) {
				noSePuedePedir = SolicitudService.CARGO_DEL_COBRO_NO_EXISTE;
			} else if (conDevolucion.contains(c.getId())) {
				noSePuedePedir = EjecucionSolicitud.CON_DEVOLUCION;
			} else if (conDevolucionPendiente.contains(c.getProductoAlumnoId())) {
				noSePuedePedir = EjecucionSolicitud.DEVOLUCION_PENDIENTE;
			} else if (cargosNoPagados.contains(c.getProductoAlumnoId())) {
				noSePuedePedir = EjecucionSolicitud.CARGO_NO_PAGADO;
			} else if (pendiente != null) {
				noSePuedePedir = SolicitudService.YA_PENDIENTE;
			} else {
				noSePuedePedir = null;
			}
			String[] nombre = nombres.getOrDefault(c.getAlumnoId(), new String[2]);
			resultado.add(new CajaDTOs.CobroEntregadoReciente(c.getId(), c.getProductoAlumnoId(), c.getAlumnoId(),
					nombre[0], nombre[1], c.getConcepto(), dosDecimales(c.getImporte()), c.getFechaCobro(),
					c.getEntregaCajaId(), (LocalDateTime) f[1], c.getSedeId(), nombresDeSedes.get(c.getSedeId()),
					ventas.contains(c.getId()), suyaPendiente, noSePuedePedir));
		}
		return resultado;
	}

	// ------------------------------------------------------------------ caja de sede: lectura

	/**
	 * Resumen de la caja de la sede para [{@code desde}, {@code hasta}] (fechas de Europe/Madrid, ambas incluidas; por
	 * defecto, el mes en curso). Fórmulas en {@link CajaDTOs.ResumenCajaSede} y en la cabecera.
	 */
	public CajaDTOs.ResumenCajaSede resumen(Long sedeId, LocalDate desde, LocalDate hasta) {
		exigirSede(sedeId);
		LocalDate hoy = LocalDate.now(ZONA);
		LocalDate inicio = desde != null ? desde : hoy.withDayOfMonth(1);
		LocalDate fin = hasta != null ? hasta : hoy.withDayOfMonth(hoy.lengthOfMonth());
		if (fin.isBefore(inicio)) {
			throw new IllegalArgumentException("La fecha final es anterior a la inicial.");
		}
		LocalDateTime desdeHora = inicio.atStartOfDay();
		LocalDateTime hastaHora = fin.plusDays(1).atStartOfDay();
		BigDecimal pendiente = dosDecimales(cobros.sumarPendienteDeEntregaEnSede(sedeId));
		BigDecimal recibido = dosDecimales(entregas.sumarContadoActivas(sedeId, desdeHora, hastaHora));
		BigDecimal diferencias = dosDecimales(movimientos.sumarDiferenciasActivas(sedeId, desdeHora, hastaHora));
		BigDecimal saldo = dosDecimales(
				cobros.sumarEfectivoEnCajaDeSede(sedeId).add(movimientos.sumarActivos(sedeId)));
		return new CajaDTOs.ResumenCajaSede(sedeId, inicio, fin, pendiente, recibido, diferencias, saldo);
	}

	/**
	 * Lo pendiente de entregar en la sede agrupado por cobrador (profesor): número de cobros, importe, cobro más antiguo y
	 * la lista. Del cobro más antiguo al más nuevo. Tres consultas (cobros, alumnos y cuentas).
	 */
	public List<CajaDTOs.PendienteCobrador> pendientePorCobrador(Long sedeId) {
		exigirSede(sedeId);
		List<Cobro> pendientes = cobros.pendientesDeEntregaEnSede(sedeId);
		List<CajaDTOs.CobroCaja> filas = filasDeCobros(pendientes);
		Map<Long, List<CajaDTOs.CobroCaja>> porCobrador = new LinkedHashMap<>();
		for (int i = 0; i < pendientes.size(); i++) {
			porCobrador.computeIfAbsent(pendientes.get(i).getCobradoPorUsuarioId(), k -> new ArrayList<>())
					.add(filas.get(i));
		}
		Map<Long, String> nombres = nombresDeCuentas(porCobrador.keySet());
		List<CajaDTOs.PendienteCobrador> resultado = new ArrayList<>();
		porCobrador.forEach((usuarioId, suyos) -> {
			BigDecimal total = dosDecimales(
					suyos.stream().map(CajaDTOs.CobroCaja::importe).reduce(BigDecimal.ZERO, BigDecimal::add));
			Date masAntiguo = suyos.stream().map(CajaDTOs.CobroCaja::fechaCobro).filter(Objects::nonNull)
					.min(Comparator.naturalOrder()).orElse(null);
			resultado.add(new CajaDTOs.PendienteCobrador(usuarioId, nombres.get(usuarioId), suyos.size(), total,
					masAntiguo, suyos));
		});
		resultado.sort(Comparator.comparing(CajaDTOs.PendienteCobrador::cobroMasAntiguo,
				Comparator.nullsLast(Comparator.naturalOrder())));
		return resultado;
	}

	/** Historial de entregas de la sede (paginado desde 1, de la más reciente a la más antigua). */
	public Page<CajaDTOs.EntregaCaja> historialDeEntregas(Long sedeId, int pagina, int tamano) {
		exigirSede(sedeId);
		if (pagina < 1 || tamano < 1) {
			throw new IllegalArgumentException("Página y tamaño deben ser mayores que cero.");
		}
		Page<EntregaCaja> encontradas = entregas.historialDeSede(sedeId,
				PageRequest.of(pagina - 1, Math.min(tamano, TAMANO_PAGINA_MAXIMO)));
		return new PageImpl<>(dtosDeEntregas(encontradas.getContent()), encontradas.getPageable(),
				encontradas.getTotalElements());
	}

	/** Movimientos de la sede con fecha en [desde, hasta] (por defecto, el mes en curso), del más reciente al más antiguo. */
	public List<CajaDTOs.MovimientoCaja> movimientosDeSede(Long sedeId, LocalDate desde, LocalDate hasta) {
		exigirSede(sedeId);
		LocalDate hoy = LocalDate.now(ZONA);
		LocalDate inicio = desde != null ? desde : hoy.withDayOfMonth(1);
		LocalDate fin = hasta != null ? hasta : hoy.withDayOfMonth(hoy.lengthOfMonth());
		if (fin.isBefore(inicio)) {
			throw new IllegalArgumentException("La fecha final es anterior a la inicial.");
		}
		return dtosConNombreDeAlumno(
				movimientos.deSedeEnPeriodo(sedeId, inicio.atStartOfDay(), fin.plusDays(1).atStartOfDay()));
	}

	// ------------------------------------------------------------------ caja de sede: escritura

	/**
	 * Registra la entrega del profesor {@code entregadoPorUsuarioId} en la sede: recibe el usuario de la sesión.
	 * Bloquea los cobros (FOR UPDATE, en orden de id) ANTES de validarlos: dos entregas a la vez con un cobro común, una
	 * gana y la otra 409 sin efectos. Cada cobro: existe en la escuela (si no, 400), ACTIVO y sin entrega (si no, 409),
	 * EFECTIVO de origen PROFESOR, cobrado por quien entrega y de esa sede (si no, 400). Declarado = Σ importes; contado
	 * &gt;= 0; si difieren, nota obligatoria y movimiento SOBRANTE (contado &gt; declarado) o FALTANTE automático.
	 */
	public CajaDTOs.EntregaCaja registrarEntrega(Long sedeId, CajaRequests.RegistrarEntrega peticion) {
		if (peticion == null) {
			throw new IllegalArgumentException("Faltan los datos de la entrega.");
		}
		exigirSede(sedeId);
		Long recibe = usuarioDeLaSesion();
		Long entregadoPor = peticion.entregadoPorUsuarioId();
		if (entregadoPor == null) {
			throw new IllegalArgumentException("Indica quién entrega el dinero.");
		}
		List<Long> ids = peticion.cobroIds() == null ? List.of()
				: peticion.cobroIds().stream().filter(Objects::nonNull).distinct().toList();
		if (ids.isEmpty() || ids.size() != peticion.cobroIds().size()) {
			throw new IllegalArgumentException("Indica los cobros que se entregan (sin repetir).");
		}
		BigDecimal contado = importeValido(peticion.importeContado(), "El importe contado");
		if (contado.signum() < 0) {
			throw new IllegalArgumentException("El importe contado no puede ser negativo.");
		}
		String nota = texto(peticion.nota(), "La nota");

		return enTransaccion(() -> {
			List<Cobro> bloqueados = cobros.bloquearPorIdsEnOrden(ids).stream().map(this::releer).toList();
			if (bloqueados.size() != ids.size()) {
				throw new IllegalArgumentException("Algún cobro no existe.");
			}
			for (Cobro cobro : bloqueados) {
				if (cobro.getEstado() != EstadoCobro.ACTIVO) {
					throw new IllegalStateException(COBRO_NO_ACTIVO);
				}
				if (cobro.getEntregaCajaId() != null) {
					throw new IllegalStateException(COBRO_YA_ENTREGADO);
				}
				if (cobro.getOrigen() != OrigenCobro.PROFESOR || cobro.getMetodo() != MetodoPago.EFECTIVO) {
					throw new IllegalArgumentException("Solo se entregan cobros en efectivo de un profesor.");
				}
				if (!entregadoPor.equals(cobro.getCobradoPorUsuarioId())) {
					throw new IllegalArgumentException("Algún cobro no lo cobró quien entrega.");
				}
				if (!sedeId.equals(cobro.getSedeId())) {
					throw new IllegalArgumentException("Algún cobro no es de esta sede.");
				}
			}
			BigDecimal declarado = dosDecimales(
					bloqueados.stream().map(Cobro::getImporte).reduce(BigDecimal.ZERO, BigDecimal::add));
			BigDecimal diferencia = contado.subtract(declarado);
			if (diferencia.signum() != 0 && nota == null) {
				throw new IllegalArgumentException(NOTA_OBLIGATORIA_DIFERENCIA);
			}
			LocalDateTime ahora = LocalDateTime.now(ZONA);
			EntregaCaja nueva = new EntregaCaja();
			nueva.setSedeId(sedeId);
			nueva.setEntregadoPorUsuarioId(entregadoPor);
			nueva.setRecibidoPorUsuarioId(recibe);
			nueva.setImporteDeclarado(declarado);
			nueva.setImporteContado(contado);
			nueva.setFecha(ahora);
			nueva.setNota(nota);
			nueva.setEstado(EstadoEntregaCaja.ACTIVA);
			EntregaCaja guardada = entregas.save(nueva);
			for (Cobro cobro : bloqueados) {
				cobro.setEntregaCajaId(guardada.getId());
				cobros.save(cobro);
			}
			Long movimientoId = null;
			if (diferencia.signum() != 0) {
				MovimientoCaja automatico = new MovimientoCaja();
				automatico.setSedeId(sedeId);
				automatico.setTipo(diferencia.signum() > 0 ? TipoMovimientoCaja.SOBRANTE : TipoMovimientoCaja.FALTANTE);
				automatico.setImporte(diferencia);
				automatico.setEntregaCajaId(guardada.getId());
				automatico.setNota(nota);
				automatico.setCreadoPorUsuarioId(recibe);
				automatico.setFecha(ahora);
				automatico.setEstado(EstadoMovimientoCaja.ACTIVO);
				movimientoId = movimientos.save(automatico).getId();
			}
			Map<String, Object> implicados = new LinkedHashMap<>();
			implicados.put("entrega", guardada.getId());
			implicados.put("cobros", ids.stream().sorted().toList());
			if (movimientoId != null) {
				implicados.put("movimiento", movimientoId);
			}
			implicados.put("entregadoPor", entregadoPor);
			// Autoentrega (decisión del propietario): quien recibe es quien entrega (responsable de la sede que además es
			// profesor). Se permite y queda con su propio tipo de acción.
			registro.registrar(entregadoPor.equals(recibe) ? RegistroAccionesCaja.Accion.AUTOENTREGA_REGISTRADA
					: RegistroAccionesCaja.Accion.ENTREGA_REGISTRADA, "/api/caja/sedes/" + sedeId + "/entregas", sedeId,
					implicados);
			em.flush();
			return dtosDeEntregas(List.of(guardada)).get(0);
		});
	}

	/**
	 * Solo el propietario: anula la entrega (motivo obligatorio). La entrega pasa a ANULADA, sus cobros vuelven a
	 * pendientes de entrega ({@code entrega_caja_id} NULL) y su movimiento automático, si lo tiene, se anula. Un cobro
	 * cuyo cargo se borró mientras estaba entregado ({@code producto_alumno_id} NULL) no vuelve a pendiente: pasa a
	 * ANULADO con motivo «cargo borrado», como los cobros no entregados de un cargo borrado (6b-1). Bloquea la entrega y
	 * después sus cobros. Ya anulada → 409; no existe en la escuela → 404.
	 */
	public CajaDTOs.EntregaCaja anularEntrega(Long entregaId, CajaRequests.Anulacion peticion) {
		String motivo = motivoObligatorio(peticion);
		Long usuario = usuarioDeLaSesion();
		return enTransaccion(() -> {
			EntregaCaja entrega = entregas.bloquearPorId(entregaId).map(this::releer)
					.orElseThrow(() -> new NoSuchElementException("La entrega no existe."));
			if (entrega.getEstado() == EstadoEntregaCaja.ANULADA) {
				throw new IllegalStateException("La entrega ya está anulada.");
			}
			anularEntregaBloqueada(entrega, usuario, motivo, "/api/caja/entregas/" + entregaId + "/anular", null);
			em.flush();
			return dtosDeEntregas(List.of(entrega)).get(0);
		});
	}

	/**
	 * Pieza 6c-3: anula la entrega de una solicitud aceptada (tipo 3), DENTRO de la transacción de quien acepta (con la
	 * solicitud ya bloqueada; después, entrega → cobros como A7). Revalida sin lanzar: no existe o ya está anulada →
	 * no aplica y no toca nada. Si aplica, lo mismo que A7 con el motivo «Solicitud #n: {motivo}» y {@code solicitud=#n}
	 * en {@code ENTREGA_ANULADA}.
	 */
	public EjecucionSolicitud anularEntregaPorSolicitud(Long entregaId, long solicitudId, String motivo) {
		Long usuario = usuarioDeLaSesion();
		return enTransaccion(() -> {
			EntregaCaja entrega = entregaId == null ? null
					: entregas.bloquearPorId(entregaId).map(this::releer).orElse(null);
			if (entrega == null) {
				return EjecucionSolicitud.noAplica(EjecucionSolicitud.ENTREGA_NO_EXISTE);
			}
			if (entrega.getEstado() == EstadoEntregaCaja.ANULADA) {
				return EjecucionSolicitud.noAplica(EjecucionSolicitud.ENTREGA_ANULADA);
			}
			anularEntregaBloqueada(entrega, usuario, motivoDeSolicitud(solicitudId, motivo),
					"/api/solicitudes/" + solicitudId + "/aceptar", solicitudId);
			return EjecucionSolicitud.hecha();
		});
	}

	/**
	 * Cuerpo común de A7 y del tipo 3 aceptado, con la entrega ya bloqueada y ACTIVA: la anula, libera sus cobros
	 * (bloqueados en orden de id), anula sus movimientos ACTIVOS y lo registra ({@code solicitud=#n} al final si viene
	 * de una solicitud).
	 */
	private void anularEntregaBloqueada(EntregaCaja entrega, Long usuario, String motivo, String endpoint,
			Long solicitudId) {
		Long entregaId = entrega.getId();
		LocalDateTime ahora = LocalDateTime.now(ZONA);
		entrega.setEstado(EstadoEntregaCaja.ANULADA);
		entrega.setAnuladaPorUsuarioId(usuario);
		entrega.setAnuladaEn(ahora);
		entrega.setMotivoAnulacion(motivo);
		entregas.save(entrega);
		List<Long> liberados = new ArrayList<>();
		List<Long> sinCargo = new ArrayList<>();
		for (Cobro cobro : cobros.bloquearDeEntregaEnOrden(entregaId).stream().map(this::releer).toList()) {
			cobro.setEntregaCajaId(null);
			if (cobro.getProductoAlumnoId() == null && cobro.getEstado() == EstadoCobro.ACTIVO) {
				// Su cargo se borró mientras estaba entregado (6b-1: siguió ACTIVO sin cargo). Al anular la entrega no
				// vuelve a pendiente: se anula como los cobros no entregados de un cargo borrado.
				cobro.setEstado(EstadoCobro.ANULADO);
				cobro.setAnuladoPorUsuarioId(usuario);
				cobro.setAnuladoEn(LocalDateTime.now());
				cobro.setMotivoAnulacion(CobroService.MOTIVO_CARGO_BORRADO);
				sinCargo.add(cobro.getId());
			} else {
				liberados.add(cobro.getId());
			}
			cobros.save(cobro);
		}
		List<Long> anulados = new ArrayList<>();
		List<Long> devoluciones = new ArrayList<>();
		for (MovimientoCaja movimiento : movimientos.findByEntregaCajaIdInOrderByIdAsc(List.of(entregaId))) {
			if (movimiento.getEstado() == EstadoMovimientoCaja.ACTIVO) {
				anularMovimiento(movimiento, usuario, ahora, motivo);
				anulados.add(movimiento.getId());
				if (esDevolucionEnlazada(movimiento)) {
					devoluciones.add(movimiento.getId());
				}
			}
		}
		// Pieza 6c-6: la entrega de la devolución del profesor (D6c-10) vuelve atrás entera: el cobro, a «Llevas
		// encima»; la devolución, anulada; y su encargo, con la devolución pendiente otra vez.
		devolucionAnulada(devoluciones);
		Map<String, Object> implicados = new LinkedHashMap<>();
		implicados.put("entrega", entregaId);
		implicados.put("cobros", liberados);
		if (!sinCargo.isEmpty()) {
			implicados.put("cobrosAnuladosSinCargo", sinCargo);
		}
		implicados.put("movimientos", anulados);
		if (solicitudId != null) {
			implicados.put("solicitud", solicitudId);
		}
		registro.registrar(RegistroAccionesCaja.Accion.ENTREGA_ANULADA, endpoint, entrega.getSedeId(), implicados);
	}

	/**
	 * Apunta un movimiento de caja en la sede (decisión 5): importe distinto de cero con dos decimales y nota
	 * obligatoria. DEVOLUCION: negativo y con alumno; SOBRANTE: positivo y sin alumno; FALTANTE: negativo y sin alumno;
	 * ERROR y OTRO: cualquier signo, alumno opcional. El alumno, si lo hay, debe ser de esa sede (D9: sede principal o
	 * grupo de la sede), que para el responsable es una de las suyas. Pieza 6c-6: con {@code cobroId}, la devolución
	 * enlazada a ese cobro ({@link #crearDevolucionEnlazada}).
	 */
	public CajaDTOs.MovimientoCaja crearMovimiento(Long sedeId, CajaRequests.CrearMovimiento peticion) {
		if (peticion == null || peticion.tipo() == null) {
			throw new IllegalArgumentException("Indica el tipo de movimiento.");
		}
		exigirSede(sedeId);
		Long usuario = usuarioDeLaSesion();
		if (peticion.cobroId() != null) {
			return crearDevolucionEnlazada(sedeId, peticion, usuario);
		}
		BigDecimal importe = importeValido(peticion.importe(), "El importe");
		String nota = texto(peticion.nota(), "La nota");
		if (nota == null) {
			throw new IllegalArgumentException("La nota es obligatoria.");
		}
		TipoMovimientoCaja tipo = peticion.tipo();
		Long alumnoId = peticion.alumnoId();
		if (importe.signum() == 0) {
			throw new IllegalArgumentException("El importe no puede ser cero.");
		}
		switch (tipo) {
		case DEVOLUCION -> {
			if (importe.signum() > 0) {
				throw new IllegalArgumentException("Una devolución tiene importe negativo.");
			}
			if (alumnoId == null) {
				throw new IllegalArgumentException("Una devolución necesita el alumno.");
			}
		}
		case SOBRANTE, FALTANTE -> {
			if (tipo == TipoMovimientoCaja.SOBRANTE && importe.signum() < 0) {
				throw new IllegalArgumentException("Un sobrante tiene importe positivo.");
			}
			if (tipo == TipoMovimientoCaja.FALTANTE && importe.signum() > 0) {
				throw new IllegalArgumentException("Un faltante tiene importe negativo.");
			}
			if (alumnoId != null) {
				throw new IllegalArgumentException("Un sobrante o un faltante no lleva alumno.");
			}
		}
		case ERROR, OTRO -> {
			// Cualquier signo; alumno opcional.
		}
		}
		if (alumnoId != null) {
			Specification<Alumno> porId = (root, query, cb) -> cb.equal(root.get("id"), alumnoId);
			if (!alumnos.exists(porId.and(PredicadosAlcance.alumnosEnSedes(Set.of(sedeId))))) {
				throw new IllegalArgumentException("El alumno no es de esta sede.");
			}
		}
		return enTransaccion(() -> {
			MovimientoCaja movimiento = new MovimientoCaja();
			movimiento.setSedeId(sedeId);
			movimiento.setTipo(tipo);
			movimiento.setImporte(importe);
			movimiento.setAlumnoId(alumnoId);
			movimiento.setNota(nota);
			movimiento.setCreadoPorUsuarioId(usuario);
			movimiento.setFecha(LocalDateTime.now(ZONA));
			movimiento.setEstado(EstadoMovimientoCaja.ACTIVO);
			MovimientoCaja guardado = movimientos.save(movimiento);
			Map<String, Object> implicados = new LinkedHashMap<>();
			implicados.put("movimiento", guardado.getId());
			if (alumnoId != null) {
				implicados.put("alumno", alumnoId);
			}
			registro.registrar(RegistroAccionesCaja.Accion.MOVIMIENTO_CREADO,
					"/api/caja/sedes/" + sedeId + "/movimientos", sedeId, implicados);
			em.flush();
			return dto(guardado);
		});
	}

	// ------------------------------------------------------------------ pieza 6c-6: devolución enlazada (153)

	/**
	 * La devolución enlazada de la API de la caja de sede (§6.4): solo DEVOLUCION (400); el cobro, de la escuela (404),
	 * de esa sede (400), ACTIVO (409), con el dinero en la sede (409: si el profesor aún lo lleva encima, devuelve él),
	 * sin otra devolución activa (409) y sin un encargo en curso o con la devolución pendiente sobre su cargo (409: la
	 * devolución de un encargo se registra desde el encargo cuando cae, que la cierra). Importe y alumno, los del cobro
	 * (si llegan distintos, 400). Nota obligatoria. Bloquea el cargo y después el cobro (el orden de A1 y de los
	 * encargos: un encargo que cae a la vez se ordena con esta devolución por el cargo); registro
	 * {@code MOVIMIENTO_CREADO} con el cobro y el cargo.
	 */
	private CajaDTOs.MovimientoCaja crearDevolucionEnlazada(Long sedeId, CajaRequests.CrearMovimiento peticion,
			Long usuario) {
		if (peticion.tipo() != TipoMovimientoCaja.DEVOLUCION) {
			throw new IllegalArgumentException(SOLO_DEVOLUCION_ENLAZADA);
		}
		BigDecimal importe = peticion.importe() == null ? null : importeValido(peticion.importe(), "El importe");
		String nota = texto(peticion.nota(), "La nota");
		if (nota == null) {
			throw new IllegalArgumentException("La nota es obligatoria.");
		}
		Long cobroId = peticion.cobroId();
		Long alumnoId = peticion.alumnoId();
		String endpoint = "/api/caja/sedes/" + sedeId + "/movimientos";
		return conClaveDeDevolucion(() -> enTransaccion(() -> {
			// Orden cargo → cobro: el cargo del cobro se lee sin bloqueo, se bloquea y se comprueba con el cobro bloqueado.
			Long cargoId = em.createQuery("SELECT c.productoAlumnoId FROM Cobro c WHERE c.id = :id", Long.class)
					.setParameter("id", cobroId).getResultStream().filter(Objects::nonNull).findFirst().orElse(null);
			if (cargoId != null) {
				cobroService.bloquearCargo(cargoId);
			}
			Cobro cobro = cobros.bloquearPorId(cobroId).map(this::releer)
					.orElseThrow(() -> new NoSuchElementException("El cobro no existe."));
			if (!Objects.equals(cargoId, cobro.getProductoAlumnoId())) {
				throw new IllegalStateException(DEVOLUCION_COBRO_CAMBIADO);
			}
			if (!sedeId.equals(cobro.getSedeId())) {
				throw new IllegalArgumentException(DEVOLUCION_COBRO_OTRA_SEDE);
			}
			if (importe != null && importe.compareTo(dosDecimales(cobro.getImporte()).negate()) != 0) {
				throw new IllegalArgumentException(DEVOLUCION_IMPORTE_ENTERO);
			}
			if (alumnoId != null && !alumnoId.equals(cobro.getAlumnoId())) {
				throw new IllegalArgumentException(DEVOLUCION_OTRO_ALUMNO);
			}
			exigirDineroEnLaSede(cobro);
			if (cargoId != null && solicitudes.existeEncargoEnCursoDeCargo(cargoId)) {
				throw new IllegalStateException(EncargoService.ENCARGO_EN_CURSO);
			}
			if (cargoId != null && solicitudes.existeDevolucionPendienteDeCargo(cargoId)) {
				throw new IllegalStateException(DEVOLUCION_DESDE_EL_ENCARGO);
			}
			MovimientoCaja devolucion = devolucionDelCobroBloqueado(cobro, usuario, nota, null);
			Map<String, Object> implicados = new LinkedHashMap<>();
			implicados.put("movimiento", devolucion.getId());
			if (devolucion.getAlumnoId() != null) {
				implicados.put("alumno", devolucion.getAlumnoId());
			}
			implicados.put("cobro", cobro.getId());
			if (cobro.getProductoAlumnoId() != null) {
				implicados.put("cargo", cobro.getProductoAlumnoId());
			}
			registro.registrar(RegistroAccionesCaja.Accion.MOVIMIENTO_CREADO, endpoint, sedeId, implicados);
			em.flush();
			return dto(devolucion);
		}));
	}

	/**
	 * Pieza 6c-6 (195): la sede registra la devolución del cobro de un encargo, DENTRO de la transacción de quien llama
	 * (con la solicitud, el cargo y el cobro ya bloqueados, en ese orden). El dinero debe estar en la sede (si no,
	 * 409 {@link #DINERO_LO_LLEVA_EL_PROFESOR}); sale de la caja de la sede del COBRO (nota F2 de la 6c-5). Registro
	 * {@code CAJA DEVOLUCION_CREADA} con el cobro, el cargo y la solicitud (solo ids).
	 *
	 * @return la DEVOLUCION apuntada
	 */
	public MovimientoCaja devolverEnSede(Cobro cobro, Long usuario, String nota, long solicitudId, String endpoint) {
		exigirDineroEnLaSede(cobro);
		MovimientoCaja devolucion = devolucionDelCobroBloqueado(cobro, usuario, nota, null);
		Map<String, Object> implicados = new LinkedHashMap<>();
		implicados.put("movimiento", devolucion.getId());
		implicados.put("cobro", cobro.getId());
		if (cobro.getProductoAlumnoId() != null) {
			implicados.put("cargo", cobro.getProductoAlumnoId());
		}
		implicados.put("solicitud", solicitudId);
		registro.registrar(RegistroAccionesCaja.Accion.DEVOLUCION_CREADA, endpoint, cobro.getSedeId(), implicados);
		return devolucion;
	}

	/**
	 * Pieza 6c-6 (D6c-10): el profesor que aún lleva encima el cobro de su encargo caído lo devuelve, DENTRO de la
	 * transacción de quien llama (solicitud, cargo y cobro ya bloqueados; quien llama ya comprobó que el cobro es suyo,
	 * de origen PROFESOR, EFECTIVO, ACTIVO y sin entrega). Una entrega de ese único cobro con quien entrega = quien
	 * recibe = el profesor, declarado = importe y contado = 0, cuyo movimiento automático es la DEVOLUCION (−importe,
	 * con la entrega) en vez del FALTANTE: el saldo de la sede no cambia (+importe −importe) y el cobro sale de «Llevas
	 * encima». Si el propietario anula esa entrega, cobro y devolución vuelven atrás juntos. Registro
	 * {@code CAJA DEVOLUCION_PROFESOR}.
	 *
	 * @return la DEVOLUCION apuntada
	 */
	public MovimientoCaja devolverDelProfesor(Cobro cobro, Long profesor, String nota, long solicitudId,
			String endpoint) {
		if (cobro.getSedeId() == null) {
			throw new IllegalStateException(DEVOLUCION_COBRO_SIN_SEDE);
		}
		EntregaCaja entrega = new EntregaCaja();
		entrega.setSedeId(cobro.getSedeId());
		entrega.setEntregadoPorUsuarioId(profesor);
		entrega.setRecibidoPorUsuarioId(profesor);
		entrega.setImporteDeclarado(dosDecimales(cobro.getImporte()));
		entrega.setImporteContado(dosDecimales(BigDecimal.ZERO));
		entrega.setFecha(LocalDateTime.now(ZONA));
		entrega.setNota(nota);
		entrega.setEstado(EstadoEntregaCaja.ACTIVA);
		EntregaCaja guardada = entregas.save(entrega);
		cobro.setEntregaCajaId(guardada.getId());
		cobros.save(cobro);
		MovimientoCaja devolucion = devolucionDelCobroBloqueado(cobro, profesor, nota, guardada.getId());
		Map<String, Object> implicados = new LinkedHashMap<>();
		implicados.put("entrega", guardada.getId());
		implicados.put("movimiento", devolucion.getId());
		implicados.put("cobro", cobro.getId());
		if (cobro.getProductoAlumnoId() != null) {
			implicados.put("cargo", cobro.getProductoAlumnoId());
		}
		implicados.put("solicitud", solicitudId);
		registro.registrar(RegistroAccionesCaja.Accion.DEVOLUCION_PROFESOR, endpoint, cobro.getSedeId(), implicados);
		return devolucion;
	}

	/**
	 * Pieza 6c-6: la DEVOLUCION del cobro ya bloqueado (153): ACTIVO (409), con sede (409) y sin otra devolución activa
	 * (409, D6c-11; la clave única de V31_8 es la red). Importe −importe del cobro; alumno, cargo y método, los del
	 * cobro. {@code entregaId}: la entrega de la devolución del profesor (D6c-10), o {@code null}.
	 */
	private MovimientoCaja devolucionDelCobroBloqueado(Cobro cobro, Long usuario, String nota, Long entregaId) {
		if (cobro.getEstado() != EstadoCobro.ACTIVO) {
			throw new IllegalStateException(DEVOLUCION_COBRO_NO_ACTIVO);
		}
		if (cobro.getSedeId() == null) {
			throw new IllegalStateException(DEVOLUCION_COBRO_SIN_SEDE);
		}
		if (movimientos.existsByCobroIdAndTipoAndEstado(cobro.getId(), TipoMovimientoCaja.DEVOLUCION,
				EstadoMovimientoCaja.ACTIVO)) {
			throw new IllegalStateException(EjecucionSolicitud.CON_DEVOLUCION);
		}
		MovimientoCaja devolucion = new MovimientoCaja();
		devolucion.setSedeId(cobro.getSedeId());
		devolucion.setTipo(TipoMovimientoCaja.DEVOLUCION);
		devolucion.setImporte(dosDecimales(cobro.getImporte()).negate());
		devolucion.setAlumnoId(cobro.getAlumnoId());
		devolucion.setEntregaCajaId(entregaId);
		devolucion.setCobroId(cobro.getId());
		devolucion.setProductoAlumnoId(cobro.getProductoAlumnoId());
		devolucion.setMetodo(cobro.getMetodo() != null ? cobro.getMetodo() : MetodoPago.SIN_INDICAR);
		devolucion.setNota(nota);
		devolucion.setCreadoPorUsuarioId(usuario);
		devolucion.setFecha(LocalDateTime.now(ZONA));
		devolucion.setEstado(EstadoMovimientoCaja.ACTIVO);
		return movimientos.save(devolucion);
	}

	/** Pieza 6c-6: el dinero del cobro está en la caja de la sede (origen distinto de PROFESOR, o ya entregado). */
	private static void exigirDineroEnLaSede(Cobro cobro) {
		if (cobro.getOrigen() == OrigenCobro.PROFESOR && cobro.getEntregaCajaId() == null) {
			throw new IllegalStateException(DINERO_LO_LLEVA_EL_PROFESOR);
		}
	}

	/**
	 * Pieza 6c-6: si dos devoluciones del mismo cobro se cuelan a la vez, la clave única de V31_8 salta al confirmar:
	 * 409 {@link EjecucionSolicitud#CON_DEVOLUCION} en lugar de un 500. Otras violaciones suben tal cual.
	 */
	public static <T> T conClaveDeDevolucion(Supplier<T> accion) {
		try {
			return accion.get();
		} catch (DataIntegrityViolationException | jakarta.persistence.PersistenceException error) {
			for (Throwable causa = error; causa != null; causa = causa.getCause()) {
				if (causa.getMessage() != null && causa.getMessage().contains(CLAVE_DEVOLUCION_ACTIVA)) {
					throw new IllegalStateException(EjecucionSolicitud.CON_DEVOLUCION, error);
				}
				if (causa.getCause() == causa) {
					break;
				}
			}
			throw error;
		}
	}

	/** Pieza 6c-6: DEVOLUCION enlazada a un cobro (la de un encargo, la de la API de movimientos o la del profesor). */
	private static boolean esDevolucionEnlazada(MovimientoCaja movimiento) {
		return movimiento.getTipo() == TipoMovimientoCaja.DEVOLUCION && movimiento.getCobroId() != null;
	}

	/**
	 * Pieza 6c-6: se anularon esas devoluciones; el encargo que las tenía como {@code movimiento_devolucion_id} vuelve a
	 * tener la devolución pendiente (195), en la misma transacción. Bloquea su fila después de la entrega o del
	 * movimiento: el cruce con registrar la devolución del mismo encargo puede acabar en un interbloqueo que InnoDB
	 * resuelve (409, se deshace entero).
	 */
	private void devolucionAnulada(List<Long> devoluciones) {
		if (!devoluciones.isEmpty()) {
			solicitudes.devolucionAnulada(devoluciones);
		}
	}

	/**
	 * Solo el propietario: anula un movimiento suelto (motivo obligatorio). El automático de una entrega no se anula
	 * suelto (409: se anula la entrega). Ya anulado → 409; no existe en la escuela → 404.
	 */
	public CajaDTOs.MovimientoCaja anularMovimiento(Long movimientoId, CajaRequests.Anulacion peticion) {
		String motivo = motivoObligatorio(peticion);
		Long usuario = usuarioDeLaSesion();
		return enTransaccion(() -> {
			MovimientoCaja movimiento = movimientos.bloquearPorId(movimientoId).map(this::releer)
					.orElseThrow(() -> new NoSuchElementException("El movimiento no existe."));
			if (movimiento.getEntregaCajaId() != null) {
				throw new IllegalStateException(
						"Es la diferencia automática de una entrega: se anula anulando la entrega.");
			}
			if (movimiento.getEstado() == EstadoMovimientoCaja.ANULADO) {
				throw new IllegalStateException("El movimiento ya está anulado.");
			}
			anularMovimiento(movimiento, usuario, LocalDateTime.now(ZONA), motivo);
			if (esDevolucionEnlazada(movimiento)) {
				devolucionAnulada(List.of(movimientoId));
			}
			registro.registrar(RegistroAccionesCaja.Accion.MOVIMIENTO_ANULADO,
					"/api/caja/movimientos/" + movimientoId + "/anular", movimiento.getSedeId(),
					Map.of("movimiento", movimientoId));
			em.flush();
			return dto(movimiento);
		});
	}

	/**
	 * Pieza 6c-3: anula el movimiento de una solicitud aceptada (tipo 3), DENTRO de la transacción de quien acepta (con
	 * la solicitud ya bloqueada; después, el movimiento como A9). Revalida sin lanzar: no existe, es el automático de una
	 * entrega o ya está anulado → no aplica y no toca nada. Si aplica, lo mismo que A9 con el motivo «Solicitud #n:
	 * {motivo}» y {@code solicitud=#n} en {@code MOVIMIENTO_ANULADO}.
	 */
	public EjecucionSolicitud anularMovimientoPorSolicitud(Long movimientoId, long solicitudId, String motivo) {
		Long usuario = usuarioDeLaSesion();
		return enTransaccion(() -> {
			MovimientoCaja movimiento = movimientoId == null ? null
					: movimientos.bloquearPorId(movimientoId).map(this::releer).orElse(null);
			if (movimiento == null) {
				return EjecucionSolicitud.noAplica(EjecucionSolicitud.MOVIMIENTO_NO_EXISTE);
			}
			if (movimiento.getEntregaCajaId() != null) {
				return EjecucionSolicitud.noAplica(EjecucionSolicitud.razonMovimientoDeEntrega(movimiento.getTipo()));
			}
			if (movimiento.getEstado() == EstadoMovimientoCaja.ANULADO) {
				return EjecucionSolicitud.noAplica(EjecucionSolicitud.MOVIMIENTO_ANULADO);
			}
			anularMovimiento(movimiento, usuario, LocalDateTime.now(ZONA), motivoDeSolicitud(solicitudId, motivo));
			if (esDevolucionEnlazada(movimiento)) {
				devolucionAnulada(List.of(movimientoId));
			}
			Map<String, Object> implicados = new LinkedHashMap<>();
			implicados.put("movimiento", movimientoId);
			implicados.put("solicitud", solicitudId);
			registro.registrar(RegistroAccionesCaja.Accion.MOVIMIENTO_ANULADO,
					"/api/solicitudes/" + solicitudId + "/aceptar", movimiento.getSedeId(), implicados);
			return EjecucionSolicitud.hecha();
		});
	}

	// ------------------------------------------------------------------ utilidades

	/** Pieza 6c-3: «Solicitud #n: {motivo}», recortado a 500 caracteres (la columna de la anulación). */
	private static String motivoDeSolicitud(long solicitudId, String motivo) {
		String texto = "Solicitud #" + solicitudId + ": " + (motivo == null ? "" : motivo.trim());
		return texto.length() > MAX_TEXTO ? texto.substring(0, MAX_TEXTO) : texto;
	}

	private void anularMovimiento(MovimientoCaja movimiento, Long usuario, LocalDateTime ahora, String motivo) {
		movimiento.setEstado(EstadoMovimientoCaja.ANULADO);
		movimiento.setAnuladoPorUsuarioId(usuario);
		movimiento.setAnuladoEn(ahora);
		movimiento.setMotivoAnulacion(motivo);
		movimientos.save(movimiento);
	}

	private <T> T enTransaccion(Supplier<T> accion) {
		return transaccion.execute(estado -> accion.get());
	}

	/** Relee de la base una entidad ya bloqueada (una consulta con bloqueo no refresca la instancia de la sesión). */
	private <T> T releer(T entidad) {
		if (em.contains(entidad)) {
			em.refresh(entidad);
		}
		return entidad;
	}

	private Set<Long> gruposDelProfesor() {
		AlcanceSesion alcance = alcanceActual.obtener();
		return alcance.total() ? Set.of() : alcance.grupos();
	}

	private void exigirSede(Long sedeId) {
		if (sedeId == null || sedes.buscarEnEscuelaActiva(sedeId).isEmpty()) {
			throw new NoSuchElementException("La sede no existe en la escuela.");
		}
	}

	private static Long usuarioDeLaSesion() {
		Long usuario = CobroService.usuarioActualId();
		if (usuario == null) {
			throw new AccessDeniedException("Acceso denegado.");
		}
		return usuario;
	}

	private static String motivoObligatorio(CajaRequests.Anulacion peticion) {
		String motivo = texto(peticion == null ? null : peticion.motivo(), "El motivo");
		if (motivo == null) {
			throw new IllegalArgumentException("El motivo es obligatorio.");
		}
		return motivo;
	}

	/** Texto recortado; {@code null} si está vacío; más de 500 caracteres → 400. */
	private static String texto(String valor, String campo) {
		if (valor == null || valor.isBlank()) {
			return null;
		}
		String limpio = valor.trim();
		if (limpio.length() > MAX_TEXTO) {
			throw new IllegalArgumentException(campo + " no puede superar " + MAX_TEXTO + " caracteres.");
		}
		return limpio;
	}

	/** Importe obligatorio con como mucho dos decimales, devuelto con escala 2. */
	private static BigDecimal importeValido(BigDecimal valor, String campo) {
		if (valor == null) {
			throw new IllegalArgumentException(campo + " es obligatorio.");
		}
		try {
			BigDecimal escalado = valor.setScale(2, RoundingMode.UNNECESSARY);
			if (escalado.abs().compareTo(new BigDecimal("99999999.99")) > 0) {
				throw new IllegalArgumentException(campo + " es demasiado grande.");
			}
			return escalado;
		} catch (ArithmeticException e) {
			throw new IllegalArgumentException(campo + " admite como mucho dos decimales.");
		}
	}

	private static BigDecimal dosDecimales(BigDecimal valor) {
		return (valor == null ? BigDecimal.ZERO : valor).setScale(2, RoundingMode.HALF_UP);
	}

	private static BigDecimal importe(Double precio) {
		return BigDecimal.valueOf(precio != null ? precio : 0.0).setScale(2, RoundingMode.HALF_UP);
	}

	/** Filas de cobros con el nombre del alumno (una consulta para todos los alumnos). */
	private List<CajaDTOs.CobroCaja> filasDeCobros(List<Cobro> lista) {
		Map<Long, String[]> nombres = nombresDeAlumnos(
				lista.stream().map(Cobro::getAlumnoId).filter(Objects::nonNull).collect(
						java.util.stream.Collectors.toCollection(LinkedHashSet::new)));
		// Pieza 6b-3b-1: qué cobros son venta del profesor que los cobró (consultas fijas, sin N+1).
		Set<Long> ventas = productosAlumno.cobrosQueSonVentaDelProfesor(lista);
		List<CajaDTOs.CobroCaja> filas = new ArrayList<>(lista.size());
		for (Cobro c : lista) {
			String[] nombre = nombres.getOrDefault(c.getAlumnoId(), new String[2]);
			filas.add(new CajaDTOs.CobroCaja(c.getId(), c.getProductoAlumnoId(), c.getAlumnoId(), nombre[0], nombre[1],
					c.getConcepto(), dosDecimales(c.getImporte()), c.getFechaCobro(), c.getSedeId(),
					ventas.contains(c.getId())));
		}
		return filas;
	}

	private Map<Long, String[]> nombresDeAlumnos(Collection<Long> ids) {
		Map<Long, String[]> nombres = new HashMap<>();
		if (ids.isEmpty()) {
			return nombres;
		}
		for (Object[] f : em.createQuery("SELECT a.id, a.nombre, a.apellidos FROM Alumno a WHERE a.id IN :ids",
				Object[].class).setParameter("ids", ids).getResultList()) {
			nombres.put((Long) f[0], new String[] { (String) f[1], (String) f[2] });
		}
		return nombres;
	}

	/** Nombre visible (nombre y apellidos) de esas cuentas, con una consulta. */
	private Map<Long, String> nombresDeCuentas(Collection<Long> ids) {
		Map<Long, String> nombres = new HashMap<>();
		List<Long> distintos = ids.stream().filter(Objects::nonNull).distinct().toList();
		if (distintos.isEmpty()) {
			return nombres;
		}
		for (Object[] f : em.createQuery("SELECT u.id, u.nombre, u.apellidos FROM Usuario u WHERE u.id IN :ids",
				Object[].class).setParameter("ids", distintos).getResultList()) {
			String nombre = ((f[1] == null ? "" : f[1]) + " " + (f[2] == null ? "" : f[2])).trim();
			nombres.put((Long) f[0], nombre);
		}
		return nombres;
	}

	/** DTOs de entregas: cobros, movimientos automáticos y nombres con tres consultas para toda la lista. */
	private List<CajaDTOs.EntregaCaja> dtosDeEntregas(List<EntregaCaja> lista) {
		if (lista.isEmpty()) {
			return List.of();
		}
		List<Long> ids = lista.stream().map(EntregaCaja::getId).toList();
		Map<Long, List<Long>> cobrosPorEntrega = new HashMap<>();
		for (Cobro c : cobros.deEntregas(ids)) {
			cobrosPorEntrega.computeIfAbsent(c.getEntregaCajaId(), k -> new ArrayList<>()).add(c.getId());
		}
		Map<Long, Long> movimientoPorEntrega = new HashMap<>();
		Map<Long, List<CajaDTOs.MovimientoDeEntrega>> deCobroPorEntrega = new HashMap<>();
		for (MovimientoCaja m : movimientos.findByEntregaCajaIdInOrderByIdAsc(ids)) {
			// Solo la diferencia automática: el ERROR de un cobro deshecho ya entregado (6c-3, decisión 193) también
			// va en la entrega, pero no es su SOBRANTE o FALTANTE.
			if (m.getTipo() == TipoMovimientoCaja.SOBRANTE || m.getTipo() == TipoMovimientoCaja.FALTANTE) {
				movimientoPorEntrega.putIfAbsent(m.getEntregaCajaId(), m.getId());
			} else if (m.getCobroId() != null) {
				// Pieza 6c-6: el ERROR de la 193 y la DEVOLUCION de la D6c-10, para que «declarado» cuadre a la vista.
				deCobroPorEntrega.computeIfAbsent(m.getEntregaCajaId(), k -> new ArrayList<>())
						.add(new CajaDTOs.MovimientoDeEntrega(m.getId(), m.getTipo().name(),
								dosDecimales(m.getImporte()), m.getCobroId(), m.getEstado().name()));
			}
		}
		Set<Long> cuentas = new LinkedHashSet<>();
		lista.forEach(e -> {
			cuentas.add(e.getEntregadoPorUsuarioId());
			cuentas.add(e.getRecibidoPorUsuarioId());
		});
		Map<Long, String> nombres = nombresDeCuentas(cuentas);
		List<CajaDTOs.EntregaCaja> dtos = new ArrayList<>(lista.size());
		for (EntregaCaja e : lista) {
			dtos.add(new CajaDTOs.EntregaCaja(e.getId(), e.getSedeId(), e.getEntregadoPorUsuarioId(),
					nombres.get(e.getEntregadoPorUsuarioId()), e.getRecibidoPorUsuarioId(),
					nombres.get(e.getRecibidoPorUsuarioId()), dosDecimales(e.getImporteDeclarado()),
					dosDecimales(e.getImporteContado()), dosDecimales(e.getDiferencia()), e.getFecha(), e.getNota(),
					e.getEstado().name(), cobrosPorEntrega.getOrDefault(e.getId(), List.of()),
					movimientoPorEntrega.get(e.getId()), e.getAnuladaPorUsuarioId(), e.getAnuladaEn(),
					e.getMotivoAnulacion(), e.getEntregadoPorUsuarioId() != null
							&& e.getEntregadoPorUsuarioId().equals(e.getRecibidoPorUsuarioId()),
					deCobroPorEntrega.getOrDefault(e.getId(), List.of())));
		}
		return dtos;
	}

	private static CajaDTOs.MovimientoCaja dto(MovimientoCaja m) {
		return dto(m, null);
	}

	private static CajaDTOs.MovimientoCaja dto(MovimientoCaja m, String alumnoNombre) {
		return new CajaDTOs.MovimientoCaja(m.getId(), m.getSedeId(), m.getTipo().name(), dosDecimales(m.getImporte()),
				m.getAlumnoId(), m.getEntregaCajaId(), m.getNota(), m.getCreadoPorUsuarioId(), m.getFecha(),
				m.getEstado().name(), m.getAnuladoPorUsuarioId(), m.getAnuladoEn(), m.getMotivoAnulacion(),
				m.getCobroId(), m.getProductoAlumnoId(),
				m.getCobroId() == null || m.getMetodo() == null ? null : m.getMetodo().name(), alumnoNombre);
	}

	/**
	 * Movimientos del listado con el nombre del alumno («nombre apellidos», como lo compone la pantalla), con UNA
	 * consulta para todos los alumnos ({@link #nombresDeAlumnos}). Sin alumno, o si ya no existe, {@code null}. El
	 * eliminado anonimizando conserva su ficha con nombre y apellidos neutros: sale como «Alumno eliminado».
	 */
	private List<CajaDTOs.MovimientoCaja> dtosConNombreDeAlumno(List<MovimientoCaja> lista) {
		Map<Long, String[]> nombres = nombresDeAlumnos(lista.stream().map(MovimientoCaja::getAlumnoId)
				.filter(Objects::nonNull).collect(java.util.stream.Collectors.toCollection(LinkedHashSet::new)));
		List<CajaDTOs.MovimientoCaja> dtos = new ArrayList<>(lista.size());
		for (MovimientoCaja m : lista) {
			String[] nombre = m.getAlumnoId() == null ? null : nombres.get(m.getAlumnoId());
			dtos.add(dto(m, nombre == null ? null : nombreVisible(m.getAlumnoId(), nombre)));
		}
		return dtos;
	}

	/** «nombre apellidos» recortado; vacío, «Alumno {id}» (lo que enseñaba la pantalla). */
	private static String nombreVisible(Long alumnoId, String[] nombre) {
		String texto = ((nombre[0] == null ? "" : nombre[0]) + " " + (nombre[1] == null ? "" : nombre[1])).trim();
		return texto.isEmpty() ? "Alumno " + alumnoId : texto;
	}
}
