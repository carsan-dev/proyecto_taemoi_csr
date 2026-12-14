package com.taemoi.project.services;

import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;

import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.taemoi.project.config.ValidacionRelojConfig;
import com.taemoi.project.dtos.response.RallasDTOs;
import com.taemoi.project.entities.AlumnoConvocatoria;
import com.taemoi.project.entities.ProductoAlumno;
import com.taemoi.project.repositories.AlumnoConvocatoriaRepository;
import com.taemoi.project.repositories.CobroRepository;
import com.taemoi.project.repositories.ProductoAlumnoRepository;
import com.taemoi.project.repositories.SolicitudRepository;
import com.taemoi.project.utils.ImporteCargo;

import jakarta.persistence.EntityManager;

/**
 * Lo que se deshace al bajar las rallas desde las 10 medias, además del apto de esa disciplina: los pases de grado sin
 * cobrar de esa inscripción y las convocatorias pendientes de esa disciplina a las que está apuntado (de ellas sale y su
 * cargo se borra). Lo usa {@link RallasService}; todo en SU transacción.
 *
 * <p><b>Pase pendiente</b> (el criterio de {@code ProfesorService#tienePasePendiente} y del cobro al subir el grado):
 * cargo de esa inscripción ({@code producto_alumno.alumno_deporte_id}) y de ese alumno, sin pagar ni cancelar, cuyo
 * producto concede grado ({@link ProductosCatalogoService#buscarCodigoGradoConcedido}). Los cargos de examen puestos a
 * mano y los de convocatoria no llevan inscripción: no son pases.
 *
 * <p><b>Convocatoria pendiente</b>: el modelo no tiene estado «cerrada»; vale la de la pantalla de convocatorias del
 * alumno ({@code ConvocatoriaServiceImpl#esConvocatoriaYaProcesada}: aún no tiene el grado al que se presentaba) y,
 * además, aún no celebrada: fecha de hoy (Europe/Madrid) o posterior. De la misma disciplina y del alumno (por
 * {@code alumno_id} o por la inscripción).
 *
 * <p><b>Qué se puede deshacer</b>: un pase sin ninguna fila en {@code cobro} (tampoco ANULADA), sin encargo en curso y
 * sin convocatoria; una convocatoria con la inscripción sin pagar y, si tiene cargo, el cargo sin pagar ni cancelar, sin
 * cobros y sin encargo en curso. Si algo no se puede, 409 y no se cambia nada: no se anulan cobros ni se tocan
 * devoluciones. El derecho a examen del alumno no se toca (un pase sin cobrar nunca lo dio).
 *
 * <p><b>Permisos</b> (decisión del propietario): titular y responsable de sede pueden borrar el pase o sacar de la
 * convocatoria aunque el cargo sea de otra sede (los mismos permisos que dar rallas).
 *
 * <p>Sin dependencias de {@code ProductoAlumnoService}, {@code AlumnoDeporteService} ni {@code AlumnoService}: hay un
 * ciclo de beans con {@link RallasService}.
 */
@Component
public class PendientesAlQuitarRallas {

	public static final String PASES_CAMBIARON = "Algo ha cambiado mientras tanto. Vuelve a abrir la hoja.";
	public static final String PASE_NO_SE_BORRA = "Tiene un pase de grado con cobros o con un encargo en curso. "
			+ "Primero hay que resolverlo desde gestión.";
	public static final String CONVOCATORIA_NO_SE_QUITA = "Está apuntado a una convocatoria con el examen pagado, con "
			+ "cobros o con un encargo en curso. Primero hay que resolverlo desde gestión.";

	/** Pases (cargos) y convocatorias (inscripciones en ellas) afectados, por id ascendente. */
	public record Pendientes(List<ProductoAlumno> pases, List<AlumnoConvocatoria> convocatorias) {

		public boolean vacios() {
			return pases.isEmpty() && convocatorias.isEmpty();
		}

		Set<Long> idsPases() {
			Set<Long> ids = new HashSet<>();
			pases.forEach(pase -> ids.add(pase.getId()));
			return ids;
		}

		Set<Long> idsConvocatorias() {
			Set<Long> ids = new HashSet<>();
			convocatorias.forEach(inscripcion -> ids.add(inscripcion.getConvocatoria().getId()));
			return ids;
		}
	}

	/** Ids de los pases y, en el mismo orden, de las inscripciones y sus cargos (nulo si no tiene), sin cargar entidades. */
	private record Ids(List<Long> pases, List<Long> inscripciones, List<Long> cargosDeInscripciones) {

		TreeSet<Long> cargos() {
			TreeSet<Long> ids = new TreeSet<>(pases);
			cargosDeInscripciones.stream().filter(java.util.Objects::nonNull).forEach(ids::add);
			return ids;
		}
	}

	/** Las filas que {@link #bloquear} dejó bloqueadas. */
	public record Bloqueados(Set<Long> cargos, Set<Long> inscripciones) {

		public static final Bloqueados NINGUNO = new Bloqueados(Set.of(), Set.of());
	}

	/** Lo borrado, como lo devuelve la API. */
	public record Quitados(List<RallasDTOs.PasePendiente> pases, List<RallasDTOs.ConvocatoriaPendiente> convocatorias) {
	}

	private static final String PASES = """
			 FROM ProductoAlumno pa
			WHERE pa.alumnoDeporte.id = :inscripcion AND (pa.alumno IS NULL OR pa.alumno.id = :alumno)
			AND (pa.pagado IS NULL OR pa.pagado = FALSE) AND pa.canceladoEn IS NULL
			ORDER BY pa.id""";
	private static final String CONVOCATORIAS = """
			 FROM AlumnoConvocatoria ac JOIN ac.convocatoria c JOIN c.disciplina d
			LEFT JOIN ac.alumno al LEFT JOIN ac.alumnoDeporte ad LEFT JOIN ac.productoAlumno pa
			WHERE (al.id = :alumno OR ad.id = :inscripcion) AND d.codigo = :disciplina
			AND c.fechaConvocatoria >= :hoy
			AND (ac.gradoSiguiente IS NULL OR ac.gradoSiguiente <> :grado)
			ORDER BY c.id, ac.id""";

	private final EntityManager em;
	private final Clock reloj;
	private final CobroService cobros;
	private final CobroRepository cobroRepository;
	private final ProductoAlumnoRepository productoAlumnoRepository;
	private final AlumnoConvocatoriaRepository alumnoConvocatoriaRepository;
	private final SolicitudRepository solicitudRepository;
	private final ProductosCatalogoService productosCatalogo;
	private final RegistroAccionesCargos registroCargos;

	public PendientesAlQuitarRallas(EntityManager em, Clock reloj, CobroService cobros, CobroRepository cobroRepository,
			ProductoAlumnoRepository productoAlumnoRepository, AlumnoConvocatoriaRepository alumnoConvocatoriaRepository,
			SolicitudRepository solicitudRepository, ProductosCatalogoService productosCatalogo,
			RegistroAccionesCargos registroCargos) {
		this.em = em;
		this.reloj = reloj;
		this.cobros = cobros;
		this.cobroRepository = cobroRepository;
		this.productoAlumnoRepository = productoAlumnoRepository;
		this.alumnoConvocatoriaRepository = alumnoConvocatoriaRepository;
		this.solicitudRepository = solicitudRepository;
		this.productosCatalogo = productosCatalogo;
		this.registroCargos = registroCargos;
	}

	/**
	 * Pases pendientes de la inscripción y convocatorias pendientes del alumno en la disciplina, sin bloquear.
	 * {@code codigoGrado}: el grado actual de la inscripción (una convocatoria con ese grado como siguiente ya se
	 * procesó).
	 */
	public Pendientes buscar(Long inscripcionId, Long alumnoId, String disciplina, String codigoGrado) {
		List<ProductoAlumno> pases = new ArrayList<>();
		for (ProductoAlumno cargo : deLosPases("SELECT pa", ProductoAlumno.class, inscripcionId, alumnoId)) {
			Long productoId = cargo.getProducto() == null ? null : cargo.getProducto().getId();
			if (productosCatalogo.buscarCodigoGradoConcedido(productoId, cargo.getConcepto()).isPresent()) {
				pases.add(cargo);
			}
		}
		return new Pendientes(pases, deLasConvocatorias("SELECT ac", AlumnoConvocatoria.class, inscripcionId, alumnoId,
				disciplina, codigoGrado));
	}

	/** Los mismos que {@link #buscar}, solo sus ids: lo leído sin bloquear no se queda en la sesión. */
	private Ids buscarIds(Long inscripcionId, Long alumnoId, String disciplina, String codigoGrado) {
		List<Long> pases = new ArrayList<>();
		for (Object[] cargo : deLosPases("SELECT pa.id, pa.producto.id, pa.concepto", Object[].class, inscripcionId,
				alumnoId)) {
			if (productosCatalogo.buscarCodigoGradoConcedido((Long) cargo[1], (String) cargo[2]).isPresent()) {
				pases.add((Long) cargo[0]);
			}
		}
		Ids ids = new Ids(pases, new ArrayList<>(), new ArrayList<>());
		for (Object[] inscripcion : deLasConvocatorias("SELECT ac.id, pa.id", Object[].class, inscripcionId, alumnoId,
				disciplina, codigoGrado)) {
			ids.inscripciones().add((Long) inscripcion[0]);
			ids.cargosDeInscripciones().add((Long) inscripcion[1]);
		}
		return ids;
	}

	private <T> List<T> deLosPases(String seleccion, Class<T> tipo, Long inscripcionId, Long alumnoId) {
		return em.createQuery(seleccion + PASES, tipo).setParameter("inscripcion", inscripcionId)
				.setParameter("alumno", alumnoId).getResultList();
	}

	private <T> List<T> deLasConvocatorias(String seleccion, Class<T> tipo, Long inscripcionId, Long alumnoId,
			String disciplina, String codigoGrado) {
		return em.createQuery(seleccion + CONVOCATORIAS, tipo).setParameter("alumno", alumnoId)
				.setParameter("inscripcion", inscripcionId).setParameter("disciplina", disciplina)
				.setParameter("hoy", java.sql.Date.valueOf(LocalDate.now(reloj)))
				.setParameter("grado", codigoGrado == null ? "" : codigoGrado).getResultList();
	}

	/** 409 si algún pase o convocatoria no se puede deshacer (ver la clase); no cambia nada. */
	public void exigirQuitables(Pendientes pendientes) {
		for (ProductoAlumno pase : pendientes.pases()) {
			Long id = pase.getId();
			if (!cobroRepository.findByProductoAlumnoIdOrderByIdAsc(id).isEmpty()
					|| solicitudRepository.existeEncargoEnCursoDeCargo(id) || tieneConvocatoria(id)) {
				throw new IllegalStateException(PASE_NO_SE_BORRA);
			}
		}
		for (AlumnoConvocatoria inscripcion : pendientes.convocatorias()) {
			if (Boolean.TRUE.equals(inscripcion.getPagado())) {
				throw new IllegalStateException(CONVOCATORIA_NO_SE_QUITA);
			}
			ProductoAlumno cargo = inscripcion.getProductoAlumno();
			if (cargo != null && (Boolean.TRUE.equals(cargo.getPagado()) || cargo.getCanceladoEn() != null
					|| !cobroRepository.findByProductoAlumnoIdOrderByIdAsc(cargo.getId()).isEmpty()
					|| solicitudRepository.existeEncargoEnCursoDeCargo(cargo.getId()))) {
				throw new IllegalStateException(CONVOCATORIA_NO_SE_QUITA);
			}
		}
	}

	/**
	 * Lo primero de la transacción (READ COMMITTED), ANTES de bloquear la disciplina: lee los pendientes sin bloquear y
	 * bloquea sus cargos, por id ascendente, y después sus inscripciones en convocatorias. Es el orden común (cargos →
	 * inscripciones → cobros → disciplinas → alumno): al revés se interbloqueaba con quien anonimiza o elimina al alumno. No
	 * comprueba nada: mientras se esperaba, todo ha podido cambiar. Con la disciplina ya bloqueada, {@link #leerBloqueados}.
	 */
	public Bloqueados bloquear(Long inscripcionId, Long alumnoId, String disciplina, String codigoGrado) {
		if (!TransactionSynchronizationManager.isActualTransactionActive()) {
			throw new IllegalStateException("Quitar los pendientes de las rayas exige una transacción en curso.");
		}
		Ids ids = buscarIds(inscripcionId, alumnoId, disciplina, codigoGrado);
		Set<Long> cargos = new HashSet<>(productoAlumnoRepository.bloquearPorIdsEnOrden(ids.cargos()));
		Set<Long> inscripciones = new HashSet<>();
		for (Long id : new TreeSet<>(ids.inscripciones())) {
			alumnoConvocatoriaRepository.bloquearPorId(id).ifPresent(inscripciones::add);
		}
		return new Bloqueados(cargos, inscripciones);
	}

	/**
	 * Los pendientes que hay ahora, releídos, con la disciplina ya bloqueada: el pase de grado y el alta en convocatoria la
	 * bloquean antes de crear nada, así que ya no aparecen más. Si hay alguno que {@link #bloquear} no bloqueó, 409
	 * {@value #PASES_CAMBIARON}: bloquearlo ahora rompería el orden. No cambia nada.
	 */
	public Pendientes leerBloqueados(Bloqueados bloqueados, Long inscripcionId, Long alumnoId, String disciplina,
			String codigoGrado) {
		Ids ids = buscarIds(inscripcionId, alumnoId, disciplina, codigoGrado);
		if (!bloqueados.cargos().containsAll(ids.cargos())
				|| !bloqueados.inscripciones().containsAll(ids.inscripciones())) {
			throw new IllegalStateException(PASES_CAMBIARON);
		}
		ids.cargos().forEach(id -> releer(ProductoAlumno.class, id));
		return new Pendientes(ids.pases().stream().map(id -> em.find(ProductoAlumno.class, id)).toList(),
				ids.inscripciones().stream().map(id -> releer(AlumnoConvocatoria.class, id)).toList());
	}

	private <T> T releer(Class<T> tipo, Long id) {
		T entidad = em.find(tipo, id);
		em.refresh(entidad);
		return entidad;
	}

	/**
	 * Con los pendientes de {@link #leerBloqueados}, ya comprobados: borra los pases y saca al alumno de las convocatorias
	 * (y borra su cargo), cada cargo borrado en el registro ({@code CARGO_BORRADO}, con {@code ruta}). Devuelve lo borrado.
	 */
	public Quitados borrar(Pendientes pendientes, String ruta) {
		List<RallasDTOs.PasePendiente> pases = new ArrayList<>();
		for (ProductoAlumno pase : pendientes.pases()) {
			pases.add(pase(pase));
			borrarCargo(pase, ruta);
		}
		List<RallasDTOs.ConvocatoriaPendiente> convocatorias = new ArrayList<>();
		for (AlumnoConvocatoria inscripcion : pendientes.convocatorias()) {
			convocatorias.add(convocatoria(inscripcion));
			ProductoAlumno cargo = inscripcion.getProductoAlumno();
			// Primero la inscripción (apunta al cargo) y, ya borrada, el cargo. Fuera también de las colecciones ya
			// cargadas de la convocatoria, la inscripción del alumno y el alumno: dos de ellas propagan la persistencia y,
			// al vaciar la sesión, la volverían a guardar.
			quitarDeColeccionCargada(inscripcion.getConvocatoria() == null ? null
					: inscripcion.getConvocatoria().getAlumnosConvocatoria(), inscripcion);
			quitarDeColeccionCargada(inscripcion.getAlumnoDeporte() == null ? null
					: inscripcion.getAlumnoDeporte().getConvocatorias(), inscripcion);
			quitarDeColeccionCargada(inscripcion.getAlumno() == null ? null : inscripcion.getAlumno().getConvocatorias(),
					inscripcion);
			em.remove(inscripcion);
			em.flush();
			if (cargo != null) {
				borrarCargo(cargo, ruta);
			}
		}
		em.flush();
		return new Quitados(pases, convocatorias);
	}

	public RallasDTOs.PasePendiente pase(ProductoAlumno cargo) {
		return new RallasDTOs.PasePendiente(cargo.getId(), cargo.getConcepto(), importe(cargo));
	}

	public RallasDTOs.ConvocatoriaPendiente convocatoria(AlumnoConvocatoria inscripcion) {
		ProductoAlumno cargo = inscripcion.getProductoAlumno();
		return new RallasDTOs.ConvocatoriaPendiente(inscripcion.getConvocatoria().getId(),
				fecha(inscripcion.getConvocatoria().getFechaConvocatoria()), cargo == null ? null : cargo.getId(),
				cargo == null ? null : cargo.getConcepto(), cargo == null ? null : importe(cargo));
	}

	// ------------------------------------------------------------------ apoyo

	private void borrarCargo(ProductoAlumno cargo, String ruta) {
		// Sin cobros (comprobado con el cargo bloqueado): no anula nada; red de seguridad, como el DELETE del cargo.
		cobros.alBorrarCargo(cargo);
		productoAlumnoRepository.delete(cargo);
		registroCargos.registrar(RegistroAccionesCargos.Accion.CARGO_BORRADO, ruta, cargo.getSedeId(), cargo.getId());
	}

	private static void quitarDeColeccionCargada(Collection<AlumnoConvocatoria> coleccion, AlumnoConvocatoria inscripcion) {
		if (coleccion != null && org.hibernate.Hibernate.isInitialized(coleccion)) {
			coleccion.remove(inscripcion);
		}
	}

	/** 409 {@value #PASES_CAMBIARON} si los pendientes no son EXACTAMENTE los que la persona confirmó; no cambia nada. */
	public static void exigirConfirmados(Pendientes pendientes, Collection<Long> pases, Collection<Long> convocatorias) {
		if (!pendientes.idsPases().equals(conjunto(pases))
				|| !pendientes.idsConvocatorias().equals(conjunto(convocatorias))) {
			throw new IllegalStateException(PASES_CAMBIARON);
		}
	}

	/** Los ids confirmados como conjunto; un id nulo nunca coincide. */
	private static Set<Long> conjunto(Collection<Long> ids) {
		Set<Long> conjunto = new HashSet<>();
		if (ids != null) {
			for (Long id : ids) {
				conjunto.add(id == null ? Long.MIN_VALUE : id);
			}
		}
		return conjunto;
	}

	private boolean tieneConvocatoria(Long cargoId) {
		return em.createQuery("SELECT COUNT(ac) FROM AlumnoConvocatoria ac WHERE ac.productoAlumno.id = :cargo", Long.class)
				.setParameter("cargo", cargoId).getSingleResult() > 0;
	}

	private static java.math.BigDecimal importe(ProductoAlumno cargo) {
		return cargo.getPrecio() == null ? null : ImporteCargo.de(cargo);
	}

	private static LocalDate fecha(Date fecha) {
		if (fecha == null) {
			return null;
		}
		if (fecha instanceof java.sql.Date dia) {
			return dia.toLocalDate();
		}
		return fecha.toInstant().atZone(ValidacionRelojConfig.ZONA).toLocalDate();
	}
}
