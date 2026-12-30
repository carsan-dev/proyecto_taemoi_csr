package com.taemoi.project.services.impl;

import java.util.Date;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.function.Predicate;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.taemoi.project.dtos.ConvocatoriaDTO;
import com.taemoi.project.dtos.response.AlumnoConvocatoriaDTO;
import com.taemoi.project.dtos.response.AlumnoConvocatoriaReporteDTO;
import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.AlumnoConvocatoria;
import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.entities.Convocatoria;
import com.taemoi.project.entities.OrigenCobro;
import com.taemoi.project.entities.ProductoAlumno;
import com.taemoi.project.exceptions.EdicionSimultaneaException;
import com.taemoi.project.repositories.AlumnoConvocatoriaRepository;
import com.taemoi.project.repositories.AlumnoDeporteRepository;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.ConvocatoriaRepository;
import com.taemoi.project.repositories.ProductoAlumnoRepository;
import com.taemoi.project.services.AscensosDeGrado;
import com.taemoi.project.services.CatalogoDisciplinasService;
import com.taemoi.project.services.CobroService;
import com.taemoi.project.services.ConvocatoriaService;
import com.taemoi.project.services.ProgresionGradosService;
import com.taemoi.project.utils.FechaUtils;
import com.taemoi.project.utils.ImporteCargo;

@Service
public class ConvocatoriaServiceImpl implements ConvocatoriaService {

	private static final Logger LOG = LoggerFactory.getLogger(ConvocatoriaServiceImpl.class);

	@Autowired
	private ConvocatoriaRepository convocatoriaRepository;

	@Autowired
	private AlumnoConvocatoriaRepository alumnoConvocatoriaRepository;

	@Autowired
	private ProductoAlumnoRepository productoAlumnoRepository;

	@Autowired
	private AlumnoRepository alumnoRepository;

	@Autowired
	private AlumnoDeporteRepository alumnoDeporteRepository;

	@Autowired
	private AscensosDeGrado ascensos;

	@Autowired
	private CatalogoDisciplinasService catalogo;

	@Autowired
	private ProgresionGradosService progresion;

	@Autowired
	private com.taemoi.project.services.AlumnoDeporteService alumnoDeporteService;

	/** Entrega 6-2 (D6-8): el responsable de sede ve dentro de cada convocatoria solo a sus alumnos (D9). */
	@Autowired
	private com.taemoi.project.acceso.GestionPorSede gestionPorSede;

	/** Pieza 6b-1: registro de cobros de la segunda puerta (el pago del examen se copia a su cargo). */
	@Autowired
	private CobroService cobros;

	/** Relectura de la inscripción tras bloquearla. */
	@jakarta.persistence.PersistenceContext
	private jakarta.persistence.EntityManager em;

	private static final String MOTIVO_REVERSION_CONVOCATORIA = "pago revertido desde la convocatoria";

	private static final String CUANTIA_CAMBIADA_POR_OTRA_PERSONA = "Otra persona ha cambiado la cuantía de este examen "
			+ "mientras lo tenías abierto. No se ha guardado nada: revisa la cuantía y vuelve a intentarlo.";

	private static final String PAGADO_POR_OTRA_PERSONA = "Otra persona ha marcado este examen como pagado mientras lo "
			+ "tenías abierto. No se ha cambiado la cuantía.";

	/** La inscripción ya no existe: al empezar el PUT o tras esperar el bloqueo del cargo o de la inscripción. */
	private static final String YA_NO_INSCRITO = "Este alumno ya no está en la convocatoria: otra persona lo ha quitado "
			+ "mientras la tenías abierta.";

	@Override
	public ConvocatoriaDTO crearConvocatoria(ConvocatoriaDTO convocatoriaDTO) {
		Convocatoria convocatoria = new Convocatoria();
		convocatoria.setFechaConvocatoria(convocatoriaDTO.getFechaConvocatoria());
		if (convocatoriaDTO.getDeporte() != null) {
			convocatoria.setDisciplina(catalogo.obtenerPorCodigo(convocatoriaDTO.getDeporte()));
		}
		Convocatoria convocatoriaGuardada = convocatoriaRepository.save(convocatoria);

		return convertirAConvocatoriaDTO(convocatoriaGuardada);
	}

	@Override
	public List<ConvocatoriaDTO> obtenerConvocatorias() {
		return convocatoriaRepository.findAll().stream().map(this::convertirAConvocatoriaDTO)
				.collect(Collectors.toList());
	}

	@Override
	public ConvocatoriaDTO obtenerConvocatoriaPorId(Long id) {
		Convocatoria convocatoria = convocatoriaRepository.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Convocatoria no encontrada con ID: " + id));

		return convertirAConvocatoriaDTO(convocatoria);
	}

	@Override
	public List<ConvocatoriaDTO> obtenerConvocatoriasDeAlumno(Long alumnoId) {
		List<AlumnoConvocatoria> relaciones = alumnoConvocatoriaRepository.findByAlumnoId(alumnoId);
		return relaciones.stream()
				.filter(ac -> !esConvocatoriaYaProcesada(ac))
				.map(ac -> convertirAConvocatoriaDTO(ac.getConvocatoria()))
				.collect(Collectors.toList());
	}

	@Override
	public Optional<ConvocatoriaDTO> obtenerConvocatoriaActualPorDeporte(String deporte) {
		return convocatoriaRepository.findConvocatoriaActualPorDeporte(deporte).map(this::convertirAConvocatoriaDTO);
	}

	@Override
	public List<ConvocatoriaDTO> obtenerConvocatoriasPorDeporte(String deporte) {
		return convocatoriaRepository.findByDeporte(deporte).stream().map(this::convertirAConvocatoriaDTO)
				.collect(Collectors.toList());
	}

	@Override
	public List<AlumnoConvocatoriaDTO> obtenerAlumnosDeConvocatoria(Long convocatoriaId) {
		return obtenerAlumnosDeConvocatoria(convocatoriaId, null);
	}

	@Override
	public List<AlumnoConvocatoriaDTO> obtenerAlumnosDeConvocatoria(Long convocatoriaId, Long sedeId) {
		gestionPorSede.exigirSedeDeFiltro(sedeId);
		Convocatoria convocatoria = convocatoriaRepository.findById(convocatoriaId).orElseThrow(
				() -> new IllegalArgumentException("Convocatoria no encontrada con ID: " + convocatoriaId));

		Predicate<AlumnoConvocatoria> enAlcance = sedeId == null ? enAlcanceDelResponsable()
				: enAlcanceDelResponsable().and(inscripcion -> inscripcion.getAlumno() != null
						&& sedeId.equals(inscripcion.getAlumno().getSedePrincipalId()));
		return convocatoria.getAlumnosConvocatoria().stream()
				.filter(enAlcance)
				.map(alumnoConvocatoria -> {
					AlumnoConvocatoriaDTO dto = new AlumnoConvocatoriaDTO(alumnoConvocatoria.getId(),
							alumnoConvocatoria.getAlumno().getId(), alumnoConvocatoria.getAlumno().getNombre(),
							alumnoConvocatoria.getAlumno().getApellidos(), alumnoConvocatoria.getCuantiaExamen(),
							alumnoConvocatoria.getGradoActual(), alumnoConvocatoria.getGradoSiguiente(),
							alumnoConvocatoria.getPagado());
					// La foto ya viene cargada con el alumno (fotoAlumno es EAGER): sin consulta por alumno.
					dto.setFotoAlumno(AlumnoConvocatoriaDTO.fotoDe(alumnoConvocatoria.getAlumno()));
					return dto;
				})
				.collect(Collectors.toList());
	}

	@Override
	public List<AlumnoConvocatoriaReporteDTO> obtenerReporteDeConvocatoria(Long convocatoriaId) {
		Convocatoria convocatoria = convocatoriaRepository.findById(convocatoriaId).orElseThrow(
				() -> new IllegalArgumentException("Convocatoria no encontrada con ID: " + convocatoriaId));

		Predicate<AlumnoConvocatoria> enAlcance = enAlcanceDelResponsable();
		return convocatoria.getAlumnosConvocatoria().stream()
				.filter(enAlcance)
				.map(alumnoConvocatoria -> {
					Alumno alumno = alumnoConvocatoria.getAlumno();
					String nombreCompleto = alumno.getNombre() + " " + alumno.getApellidos();
					Integer edad = FechaUtils.calcularEdad(alumno.getFechaNacimiento());
					// Get per-sport data from AlumnoDeporte
					AlumnoDeporte alumnoDeporte = alumnoConvocatoria.getAlumnoDeporte();
					if (alumnoDeporte == null && alumno != null) {
						alumnoDeporte = alumno.getDeportes().stream()
								.filter(ad -> java.util.Objects.equals(ad.getDeporte(), convocatoria.getDeporte()))
								.findFirst()
								.orElse(null);
					}
					String categoriaNombre = alumnoDeporte != null && alumnoDeporte.getCategoria() != null
							? alumnoDeporte.getCategoria().getNombre()
							: null;
					Integer numeroLicencia = alumnoDeporte != null ? alumnoDeporte.getNumeroLicencia() : null;
					Double peso = alumnoDeporte != null ? alumnoDeporte.getPeso() : null;

					return new AlumnoConvocatoriaReporteDTO(
							alumno.getId(),
							nombreCompleto,
							alumno.getNumeroExpediente(),
							numeroLicencia,
							edad,
							categoriaNombre,
							peso,
							alumnoConvocatoria.getPagado(),
							alumnoConvocatoria.getGradoActual(),
							alumnoConvocatoria.getGradoSiguiente()
					);
				})
				.collect(Collectors.toList());
	}

	/**
	 * Borra la convocatoria, sus inscripciones y los cargos de esos exámenes, todo en una transacción: o se borra entera o
	 * no se borra nada. El derecho a examen se quita después, fuera de ella, como en el PUT de la inscripción, para no
	 * retener a los alumnos con los cargos bloqueados. Si eso falla, la convocatoria ya está borrada: se registra y no se
	 * devuelve un error, porque repetir la petición ya no la encontraría.
	 */
	@Override
	public void eliminarConvocatoria(Long convocatoriaId) {
		List<Long> alumnoIds = cobros.enTransaccion(() -> borrarConvocatoria(convocatoriaId));
		if (alumnoIds.isEmpty()) {
			return;
		}
		try {
			cobros.enTransaccion(() -> alumnoRepository.quitarDerechoExamen(alumnoIds));
		} catch (RuntimeException error) {
			LOG.error("Convocatoria {} borrada, pero no se pudo quitar el derecho a examen a los alumnos {}",
					convocatoriaId, alumnoIds, error);
		}
	}

	/**
	 * Dentro de la transacción de {@link CobroService#enTransaccion}. Lo primero, antes de cargar nada, es bloquear los
	 * cargos, por id ascendente como las demás operaciones con varios: un cobro en marcha tiene bloqueado el suyo, así que
	 * aquí se le espera y su cobro se ve e impide borrar; el que llega después ya no encuentra el cargo. Sin esto se borraba
	 * el cargo de un cobro que aún no había confirmado, y ese cobro quedaba ACTIVO y sin cargo. Orden: cargos →
	 * inscripciones → cobros, el del PUT de la inscripción.
	 *
	 * <p>Decisión del propietario del 30/12/2026: con algún examen pagado, 409 y no se borra ni se anula nada; antes se
	 * anulaban sus cobros y el dinero recibido dejaba de contar. Un examen ya devuelto no lo impide: ese dinero ya salió, y
	 * su cobro y su devolución siguen activos, sin cargo.
	 *
	 * @return los ids de los alumnos que estaban inscritos
	 */
	private List<Long> borrarConvocatoria(Long convocatoriaId) {
		List<Long> bloqueados = alumnoConvocatoriaRepository.idsDeCargos(convocatoriaId);
		if (!bloqueados.isEmpty()) {
			productoAlumnoRepository.bloquearPorIdsEnOrden(bloqueados);
		}
		alumnoConvocatoriaRepository.bloquearDeConvocatoria(convocatoriaId);
		Convocatoria convocatoria = convocatoriaRepository.findById(convocatoriaId).orElseThrow(
				() -> new IllegalArgumentException("Convocatoria no encontrada con ID: " + convocatoriaId));
		List<AlumnoConvocatoria> inscripciones = List.copyOf(convocatoria.getAlumnosConvocatoria());

		List<ProductoAlumno> cargos = inscripciones.stream().map(AlumnoConvocatoria::getProductoAlumno)
				.filter(java.util.Objects::nonNull).toList();
		List<Long> cargoIds = cargos.stream().map(ProductoAlumno::getId).toList();
		if (!bloqueados.containsAll(cargoIds)) {
			// Se inscribió a alguien mientras se esperaba: su cargo no está bloqueado. 409, sin borrar nada.
			throw new org.springframework.dao.OptimisticLockingFailureException(
					"La convocatoria " + convocatoriaId + " cambió mientras se bloqueaban sus cargos");
		}
		long pagados = cargoIds.isEmpty() ? 0 : productoAlumnoRepository.contarPagados(cargoIds);
		if (pagados > 0) {
			throw hayExamenesPagados(pagados);
		}
		// Aquí no debería quedar ningún cobro que anular (los devueltos se conservan). Si lo hay, su devolución se anuló
		// después de contar (la caja no bloquea el cargo) y el examen vuelve a estar pagado: el 409 deshace también esa
		// anulación. Además, el 409 de un encargo con la devolución pendiente.
		int anulados = cobros.alBorrarCargos(cargoIds);
		if (anulados > 0) {
			throw hayExamenesPagados(anulados);
		}
		// La convocatoria arrastra sus inscripciones, que apuntan a los cargos: los cargos, después.
		convocatoriaRepository.delete(convocatoria);
		cargos.forEach(productoAlumnoRepository::delete);
		return inscripciones.stream().map(AlumnoConvocatoria::getAlumno).filter(java.util.Objects::nonNull)
				.map(Alumno::getId).distinct().toList();
	}

	/** El 409 que impide eliminar una convocatoria con exámenes pagados. */
	private static IllegalStateException hayExamenesPagados(long pagados) {
		return new IllegalStateException(pagados == 1
				? "No se puede eliminar: hay 1 examen pagado. Revierte antes ese pago."
				: "No se puede eliminar: hay " + pagados + " exámenes pagados. Revierte antes esos pagos.");
	}

	/**
	 * Cierra la convocatoria: sube a cada inscrito al grado de su examen ({@code grado_siguiente}) y le quita el derecho a
	 * examen que ha gastado. Se puede repetir: solo sube quien sigue en el grado con el que se inscribió
	 * ({@code grado_actual}). Cada inscrito va en su propia transacción; si uno falla, sale el error, los anteriores quedan
	 * hechos y otro cierre completa el resto.
	 */
	@Override
	public void actualizarGradosDeConvocatoria(Long convocatoriaId) {
		String deporte = convocatoriaRepository.findById(convocatoriaId)
				.orElseThrow(() -> new IllegalArgumentException("Convocatoria no encontrada")).getDeporte();
		for (Long inscripcionId : alumnoConvocatoriaRepository.idsDeConvocatoria(convocatoriaId)) {
			cobros.enTransaccion(() -> {
				cerrarInscripcion(inscripcionId, deporte);
				return null;
			});
		}
	}

	/**
	 * Dentro de la transacción de {@link CobroService#enTransaccion}: el grado, su subida y el derecho a examen, juntos.
	 * Bloquea en el orden común (inscripción → disciplina del alumno → alumno) y decide con lo leído después de bloquear. La
	 * sesión se vacía antes: con open-in-view podría tener el grado de antes de esperar. Lo pendiente se escribe primero, por
	 * si el llamador ya tenía una transacción.
	 */
	private void cerrarInscripcion(Long inscripcionId, String deporte) {
		em.flush();
		em.clear();
		AlumnoConvocatoriaRepository.GradosDeInscripcion inscripcion = alumnoConvocatoriaRepository
				.bloquearYLeerGrados(inscripcionId).orElse(null);
		if (inscripcion == null) {
			// Lo han quitado de la convocatoria mientras se cerraba.
			return;
		}
		Long alumnoDeporteId = inscripcion.getAlumnoDeporteId() != null ? inscripcion.getAlumnoDeporteId()
				: alumnoDeporteRepository.idPorAlumnoYDeporte(inscripcion.getAlumnoId(), deporte).orElse(null);
		if (alumnoDeporteId == null || ascensos.bloquear(alumnoDeporteId).isEmpty()) {
			return;
		}
		AlumnoDeporte alumnoDeporte = em.find(AlumnoDeporte.class, alumnoDeporteId);
		Long alumnoId = alumnoDeporte.getAlumno().getId();
		// 8b-3l bis (decisión 287): al alumno eliminado anonimizando no se le cambia nada.
		if (alumnoRepository.bloquearEstadoDeSede(alumnoId).filter(estado -> estado.getAnonimizadoEn() == null).isEmpty()) {
			return;
		}

		boolean sube = leTocaSubir(inscripcionId, inscripcion, alumnoDeporte);
		if (sube) {
			alumnoDeporteService.actualizarGradoPorCodigo(alumnoId, alumnoDeporte.getDeporte(),
					inscripcion.getGradoSiguiente());
		}
		// Si no sube, este cierre es repetido o ya subió por otro camino: su derecho puede ser de otra convocatoria.
		if (sube || !alumnoConvocatoriaRepository.tieneOtroExamenPagadoPorHacer(alumnoId, inscripcionId)) {
			alumnoRepository.fijarDerechoExamen(alumnoId, false);
		}
	}

	/** Si sigue en el grado con el que se inscribió y el de su examen existe en el sistema de grados de la disciplina. */
	private boolean leTocaSubir(Long inscripcionId, AlumnoConvocatoriaRepository.GradosDeInscripcion inscripcion,
			AlumnoDeporte alumnoDeporte) {
		if (inscripcion.getGradoActual() == null || inscripcion.getGradoSiguiente() == null) {
			LOG.warn("Cierre de convocatoria: la inscripción {} (disciplina del alumno {}) no tiene el grado actual o el "
					+ "siguiente; no se sube", inscripcionId, alumnoDeporte.getId());
			return false;
		}
		String grado = alumnoDeporte.getGrado() == null ? null : alumnoDeporte.getGrado().getCodigo();
		boolean sube = inscripcion.getGradoActual().equals(grado)
				&& progresion.buscarGrado(alumnoDeporte.getDeporte(), inscripcion.getGradoSiguiente()).isPresent();
		if (!sube) {
			LOG.info("Cierre de convocatoria: la inscripción {} no sube; grado actual {}, grado de la inscripción {}, grado "
					+ "siguiente {}", inscripcionId, grado, inscripcion.getGradoActual(), inscripcion.getGradoSiguiente());
		}
		return sube;
	}

	@Override
	public void actualizarAlumnoConvocatoria(Long alumnoConvocatoriaId, AlumnoConvocatoriaDTO alumnoConvocatoriaDTO) {
		AlumnoConvocatoria alumnoConvocatoria = alumnoConvocatoriaRepository.findById(alumnoConvocatoriaId)
				.orElseThrow(() -> new IllegalArgumentException(YA_NO_INSCRITO));
		// Pieza 9-5: la ruta mira al alumno, pero el dinero va por la sede del cargo: tras un cambio de sede el cargo y su
		// cobro siguen en la antigua (369). El responsable solo marca o desmarca el examen (154) si el cargo es de sus sedes.
		if (alumnoConvocatoria.getProductoAlumno() != null) {
			gestionPorSede.exigirSedePropia(alumnoConvocatoria.getProductoAlumno().getSedeId());
		}
		// 8b-3l bis (decisión 287): la inscripción de un alumno eliminado anonimizando no se modifica (409).
		if (alumnoConvocatoria.getAlumno() != null) {
			alumnoConvocatoria.getAlumno().exigirNoAnonimizado();
		}
		exigirPeticionCompleta(alumnoConvocatoriaDTO);
		// Pieza 6b-1: revertir el pago de un examen cuyo cobro ya va en una entrega de caja → 409 antes de cambiar nada.
		if (alumnoConvocatoria.getProductoAlumno() != null && cambiaElPago(alumnoConvocatoriaDTO)
				&& !alumnoConvocatoriaDTO.getPagado()) {
			cobros.exigirSinEntrega(alumnoConvocatoria.getProductoAlumno().getId());
		}

		// Pieza 6b-2: el cambio de pago de la inscripción va ENTERO en una transacción y con el orden de bloqueo de las
		// demás reversiones: primero el cargo (FOR UPDATE), después la inscripción y su cobro (registrar o anular, que
		// bloquea el cobro). Si una entrega de caja tomó el cobro entre la comprobación previa y el bloqueo, el 409
		// deshace todo y la inscripción queda como estaba. La fecha de grado y el derecho a examen se actualizan después,
		// como antes, solo si el pago se guardó.
		Long cargoId = alumnoConvocatoria.getProductoAlumno() == null ? null
				: alumnoConvocatoria.getProductoAlumno().getId();
		AlumnoConvocatoria guardada = cobros
				.enTransaccion(() -> guardarInscripcion(alumnoConvocatoriaId, cargoId, alumnoConvocatoriaDTO));

		// Ediciones simultáneas: si la persona no cambió el pago, nada de lo que sigue depende de su petición. Si lo
		// cambió, se hace aunque el pago ya constara: va fuera de la transacción del cobro, así que un reintento completa
		// lo que el primer intento pudo dejar a medias.
		if (cambiaElPago(alumnoConvocatoriaDTO)) {
			actualizarFechaDeGradoYDerecho(guardada);
		}
	}

	/** Lo enviado, completo: el pago nuevo siempre; lo leído ({@code antes}), si viene, entero. Si no, 400. */
	private static void exigirPeticionCompleta(AlumnoConvocatoriaDTO peticion) {
		if (peticion.getPagado() == null) {
			throw new IllegalArgumentException("Falta indicar si el examen está pagado.");
		}
		if (peticion.getAntes() != null && !peticion.getAntes().estaCompleto()) {
			throw new IllegalArgumentException("Faltan la cuantía o el pago que había en la pantalla.");
		}
	}

	/** Si la persona cambió el pago: lo nuevo difiere de lo leído. Sin lo leído (pantallas anteriores), siempre. */
	private static boolean cambiaElPago(AlumnoConvocatoriaDTO peticion) {
		return peticion.getAntes() == null || !peticion.getAntes().getPagado().equals(peticion.getPagado());
	}

	/** Como {@link #cambiaElPago}, con la cuantía. */
	private static boolean cambiaLaCuantia(AlumnoConvocatoriaDTO peticion) {
		return peticion.getAntes() == null
				|| !mismaCuantia(peticion.getCuantiaExamen(), peticion.getAntes().getCuantiaExamen());
	}

	/**
	 * Dentro de la transacción de {@link CobroService#enTransaccion}. Bloquea y relee el cargo (si tiene) y la
	 * inscripción, y aplica sobre lo que hay AHORA solo lo que la persona cambió (ediciones simultáneas, pieza 1): cambiar
	 * la cuantía no toca el pago, ni al revés. Se puede repetir: vuelve a leerlo todo.
	 */
	private AlumnoConvocatoria guardarInscripcion(Long inscripcionId, Long cargoId, AlumnoConvocatoriaDTO peticion) {
		ProductoAlumno cargo = null;
		if (cargoId != null) {
			// Pieza 6c-1: si el cargo ya no existe (otra petición sacó al alumno de la convocatoria mientras se esperaba el
			// bloqueo), 400 como si la inscripción no existiera, sin escribir nada.
			cargo = cobros.bloquearCargo(cargoId)
					.orElseThrow(() -> new IllegalArgumentException(YA_NO_INSCRITO));
			// Pieza 9-5: otra vez con la fila bloqueada: un cambio de sede pudo mover el cargo mientras se esperaba.
			gestionPorSede.exigirSedePropia(cargo.getSedeId());
		}
		AlumnoConvocatoria inscripcion = bloquearInscripcion(inscripcionId);

		// «Pagado» lo dice el cargo; solo una inscripción antigua sin cargo lo dice ella misma (decisiones 186 y 194).
		boolean pagadoActual = Boolean.TRUE.equals(cargo != null ? cargo.getPagado() : inscripcion.getPagado());
		Double cuantiaActual = inscripcion.getCuantiaExamen();
		boolean cambiaPago = cambiaElPago(peticion);
		boolean cambiaCuantia = cambiaLaCuantia(peticion);
		boolean pagado = cambiaPago ? peticion.getPagado() : pagadoActual;
		Double cuantia = cambiaCuantia ? peticion.getCuantiaExamen() : cuantiaActual;

		exigirPagoVisto(peticion, cuantiaActual, pagadoActual);
		exigirCuantiaVista(peticion, cuantiaActual, pagadoActual);
		if (!cambiaPago && !cambiaCuantia) {
			return inscripcion;
		}
		// Decisión del propietario del 13/12/2026: quitar el pago y cambiar la cuantía a la vez, no. Con lo leído cuenta lo
		// que la persona cambió; sin ello, lo que difiere de lo que hay.
		boolean otraCuantia = !mismaCuantia(cuantia, cuantiaActual);
		if (pagadoActual && !pagado && (peticion.getAntes() != null ? cambiaCuantia : otraCuantia)) {
			throw new IllegalStateException(CobroService.QUITAR_EL_PAGO_ANTES);
		}
		// Pieza 6c-1, decisión 194 (la 187 desde la convocatoria): con el examen pagado (con o sin cobro, también antes de
		// la 6b-1) y una cuantía distinta de la que se ve (la de la inscripción) → 409 y no se cambia nada.
		boolean siguePagado = pagadoActual && pagado;
		if (siguePagado && otraCuantia) {
			throw new IllegalStateException(CobroService.CUANTIA_EXAMEN_PAGADO);
		}

		Date ahora = new Date();
		if (cargo != null) {
			if (!siguePagado) {
				// Con la misma cuantía, el precio de un cargo que sigue pagado no se toca, aunque en el legado difiera.
				// Decisión 297 (ronda 2): la cuantía pasa a ser el precio del cargo; si cambia, con 2 decimales como mucho
				// y no negativa (400; la transacción se deshace y no se cambia nada).
				ImporteCargo.exigirPrecioValidoSiCambia(cuantia, cargo.getPrecio());
				cargo.setPrecio(cuantia);
				cargo.setFechaPago(pagado ? ahora : null);
			}
			cargo.setPagado(pagado);
			// Pieza 6b-1: su cobro se registra (si pasa a pagado) o se anula (si pasa a no pagado); sin cambio, nada.
			ProductoAlumno guardado = productoAlumnoRepository.save(cargo);
			cobros.alCambiarPago(guardado, pagadoActual, peticion.getMetodoPago(), OrigenCobro.CONVOCATORIA,
					MOTIVO_REVERSION_CONVOCATORIA);
		}
		inscripcion.setCuantiaExamen(cuantia);
		if (cambiaPago) {
			boolean yaConstabaPagada = Boolean.TRUE.equals(inscripcion.getPagado());
			inscripcion.setPagado(pagado);
			if (!pagado) {
				inscripcion.setFechaPago(null);
			} else if (!yaConstabaPagada) {
				// La del cargo: si ya estaba pagado (p. ej. por el PUT del cargo), la inscripción no dice hoy.
				inscripcion.setFechaPago(cargo != null && cargo.getFechaPago() != null
						? new Date(cargo.getFechaPago().getTime())
						: ahora);
			}
		}
		return alumnoConvocatoriaRepository.save(inscripcion);
	}

	/**
	 * 409 de edición simultánea si la persona cambia la cuantía de un examen que leyó sin pagar ({@code antes}) y ahora está
	 * pagado. No dice que revierta el cobro, como el aviso de siempre ({@link CobroService#CUANTIA_EXAMEN_PAGADO}): es el
	 * cobro correcto de otra persona. Si además otra persona cambió la cuantía, manda este aviso y no el de
	 * {@link #exigirCuantiaVista}: volver a intentarlo no puede salir bien. Si pide la cuantía que ya hay, no hay conflicto.
	 */
	private static void exigirPagoVisto(AlumnoConvocatoriaDTO peticion, Double cuantiaActual, boolean pagadoActual) {
		if (peticion.getAntes() != null && !peticion.getAntes().getPagado() && pagadoActual && cambiaLaCuantia(peticion)
				&& !mismaCuantia(peticion.getCuantiaExamen(), cuantiaActual)) {
			throw new EdicionSimultaneaException(PAGADO_POR_OTRA_PERSONA, List.of("pagado"));
		}
	}

	/**
	 * 409 de edición simultánea si otra persona cambió la cuantía que esta pantalla leyó ({@code antes}; sin él, nada que
	 * comparar) y guardar sería peligroso:
	 * <ul>
	 * <li>la persona la cambió también, y a otro valor: pisaría el cambio de la otra;</li>
	 * <li>la persona cobra: cobraría (o daría por cobrado) un importe que no vio;</li>
	 * <li>la persona quita un pago que sigue vivo: la cuantía de un examen pagado no se puede cambiar, así que ese cobro es
	 * otro, posterior al que vio.</li>
	 * </ul>
	 * El pago no puede dar conflicto por sí solo: solo tiene dos valores, y si cambió ya es el que la persona pide. Con un
	 * cambio de cuantía sí, y va antes: {@link #exigirPagoVisto}.
	 */
	private static void exigirCuantiaVista(AlumnoConvocatoriaDTO peticion, Double cuantiaActual, boolean pagadoActual) {
		if (peticion.getAntes() == null || mismaCuantia(cuantiaActual, peticion.getAntes().getCuantiaExamen())) {
			return;
		}
		boolean conflicto = cambiaLaCuantia(peticion) ? !mismaCuantia(cuantiaActual, peticion.getCuantiaExamen())
				: cambiaElPago(peticion) && (peticion.getPagado() || pagadoActual);
		if (conflicto) {
			throw new EdicionSimultaneaException(CUANTIA_CAMBIADA_POR_OTRA_PERSONA, List.of("cuantiaExamen"));
		}
	}

	private void actualizarFechaDeGradoYDerecho(AlumnoConvocatoria alumnoConvocatoria) {
		Alumno alumno = alumnoConvocatoria.getAlumno();
		AlumnoDeporte alumnoDeporte = alumnoConvocatoria.getAlumnoDeporte();
		if (alumnoDeporte == null && alumno != null) {
			alumnoDeporte = alumnoDeporteService.obtenerDeportesDelAlumno(alumno.getId()).stream()
					.filter(ad -> java.util.Objects.equals(ad.getDeporte(), alumnoConvocatoria.getConvocatoria().getDeporte()))
					.findFirst()
					.orElse(null);
		}

		if (alumnoDeporte != null && alumnoDeporte.getFechaGrado() == null) {
			alumnoDeporteService.actualizarFechaGrado(
					alumnoDeporte.getAlumno().getId(),
					alumnoDeporte.getDeporte(),
					new Date()
			);
		}

		if (alumno != null) {
			alumnoRepository.fijarDerechoExamen(alumno.getId(), Boolean.TRUE.equals(alumnoConvocatoria.getPagado()));
		}
	}

	/**
	 * Bloquea la inscripción (después del cargo) y la relee: la que la sesión cargó al empezar puede ser anterior a otro
	 * PUT que confirmó mientras se esperaba, y guardarla reescribiría todas sus columnas. Si ya no existe, 400 como al
	 * empezar.
	 */
	private AlumnoConvocatoria bloquearInscripcion(Long id) {
		AlumnoConvocatoria inscripcion = alumnoConvocatoriaRepository.bloquearPorId(id).isEmpty() ? null
				: em.find(AlumnoConvocatoria.class, id);
		if (inscripcion == null) {
			throw new IllegalArgumentException(YA_NO_INSCRITO);
		}
		em.refresh(inscripcion);
		return inscripcion;
	}

	/** Pieza 6c-1 (194): con {@link Double#compare}; null solo coincide con null. */
	private static boolean mismaCuantia(Double nueva, Double guardada) {
		if (nueva == null || guardada == null) {
			return nueva == null && guardada == null;
		}
		return Double.compare(nueva, guardada) == 0;
	}

	/**
	 * Entrega 6-2 (D6-8): para el responsable de sede, solo las inscripciones de alumnos de su alcance (D9). Para la
	 * gestión no filtra (mismos alumnos y mismo orden que antes).
	 */
	private Predicate<AlumnoConvocatoria> enAlcanceDelResponsable() {
		Optional<Set<Long>> ids = gestionPorSede.idsAlumnosEnAlcance();
		if (ids.isEmpty()) {
			return inscripcion -> true;
		}
		Set<Long> visibles = ids.get();
		return inscripcion -> inscripcion.getAlumno() != null && visibles.contains(inscripcion.getAlumno().getId());
	}

	private ConvocatoriaDTO convertirAConvocatoriaDTO(Convocatoria convocatoria) {
		ConvocatoriaDTO dto = new ConvocatoriaDTO();
		dto.setId(convocatoria.getId());
		dto.setFechaConvocatoria(convocatoria.getFechaConvocatoria());
		dto.setDeporte(convocatoria.getDeporte());
		return dto;
	}

	private boolean esConvocatoriaYaProcesada(AlumnoConvocatoria alumnoConvocatoria) {
		if (alumnoConvocatoria == null || alumnoConvocatoria.getGradoSiguiente() == null) {
			return false;
		}

		AlumnoDeporte alumnoDeporte = alumnoConvocatoria.getAlumnoDeporte();
		if (alumnoDeporte == null && alumnoConvocatoria.getAlumno() != null
				&& alumnoConvocatoria.getConvocatoria() != null) {
			String deporteConvocatoria = alumnoConvocatoria.getConvocatoria().getDeporte();
			alumnoDeporte = alumnoConvocatoria.getAlumno().getDeportes().stream()
					.filter(ad -> java.util.Objects.equals(ad.getDeporte(), deporteConvocatoria))
					.findFirst()
					.orElse(null);
		}

		if (alumnoDeporte == null || alumnoDeporte.getGrado() == null || alumnoDeporte.getGrado().getCodigo() == null) {
			return false;
		}

		// Ya procesada si el alumno tiene ya el grado al que se presentaba (por codigo, en su sistema)
		return alumnoDeporte.getGrado().getCodigo().equals(alumnoConvocatoria.getGradoSiguiente());
	}
}
