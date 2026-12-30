package com.taemoi.project.services;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Objects;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import com.taemoi.project.dtos.response.TarifasEscuelaDTOs;
import com.taemoi.project.entities.AuditoriaAccion;
import com.taemoi.project.entities.Disciplina;
import com.taemoi.project.entities.Tarifa;
import com.taemoi.project.repositories.TarifaRepository;

import jakarta.persistence.EntityManager;

/**
 * Escuela › Tarifas (catálogo común de deportes, PR-C; d595, estados 12-15 del boceto): el propietario pone el precio
 * de cada tarifa y la activa. Solo las tarifas de los deportes que imparte la escuela (disciplina activa), agrupadas
 * por deporte en el orden del catálogo. Escuela activa por {@code @TenantId}.
 *
 * <p>Reglas (todo o nada; 400 sin cambiar nada):
 * <ul>
 * <li>Importes mayores o iguales que 0 (0 vale), con dos decimales como máximo y dentro de DECIMAL(8,2); nulo es «sin
 * precio».</li>
 * <li>Activa solo con precio: el general o, en las tarifas por rol ({@code PADRES_HIJOS}), los dos del rol (padre o
 * madre e hijo o hija), que son los que cobra {@link TarifasService#calcularImporte} a quien tiene rol. En esas, el
 * importe general (0,00 en Moiskimdo; sin precio en las escuelas nuevas) no se toca.</li>
 * <li>Desactivar una tarifa en uso se puede: sus alumnos la conservan (d593: solo se rechaza al asignarla).</li>
 * </ul>
 * Cambiar un precio NO toca la cuota de nadie: cada inscripción guarda la suya ({@code alumno_deporte.cuantia_tarifa});
 * el precio nuevo vale para las altas y los cambios de tarifa a partir de ahora. Aquí no se escribe nada más que
 * {@code tarifa}. Cada tarifa que cambia queda en el registro (id e importes de la tarifa; sin datos personales).
 */
@Service
public class TarifasEscuelaService {

	public static final String RUTA = "/api/admin/tarifas";
	public static final String MODULO_AUDITORIA = "tarifas";

	/** La tarifa familiar cuyo precio depende del rol (V24); por rol aunque aún no tenga precios (d593). */
	static final String CODIGO_POR_ROL = "PADRES_HIJOS";

	/** DECIMAL(8,2): hasta 999999.99. */
	private static final BigDecimal IMPORTE_MAXIMO = new BigDecimal("999999.99");

	public static final String NADA_QUE_GUARDAR = "No hay nada que guardar.";
	public static final String FALTA_ID = "Falta el id de una tarifa.";
	public static final String TARIFA_AJENA = "Hay una tarifa que no está en la lista de la escuela.";
	static final String TARIFA_REPETIDA = "La tarifa «%s» está repetida.";
	static final String ACTIVA_OBLIGATORIA = "Indica si la tarifa «%s» está activa.";
	static final String SIN_PRECIO = "Pon un precio para activar la tarifa «%s».";
	static final String SIN_PRECIOS_ROL = "Pon los dos precios para activar la tarifa «%s».";
	static final String NO_ES_POR_ROL = "La tarifa «%s» no tiene precios de padre o madre e hijo o hija.";
	static final String IMPORTE_NEGATIVO = "El precio de la tarifa «%s» no puede ser negativo.";
	static final String IMPORTE_NO_VALIDO = "El precio de la tarifa «%s» admite dos decimales y hasta 999.999,99 €.";

	/** 400 de una tarifa concreta: el cuerpo lleva su {@code id} y su {@code codigo} para señalarla en la pantalla. */
	public static class TarifaNoValidaException extends IllegalArgumentException {

		private static final long serialVersionUID = 1L;

		private final Long id;
		private final String codigo;

		TarifaNoValidaException(String plantilla, Tarifa tarifa) {
			super(String.format(plantilla, tarifa.getNombre()));
			this.id = tarifa.getId();
			this.codigo = tarifa.getCodigo();
		}

		public Long getId() {
			return id;
		}

		public String getCodigo() {
			return codigo;
		}
	}

	private final EntityManager em;
	private final TarifaRepository tarifas;
	private final AuditoriaService auditoria;

	public TarifasEscuelaService(EntityManager em, TarifaRepository tarifas, AuditoriaService auditoria) {
		this.em = em;
		this.tarifas = tarifas;
		this.auditoria = auditoria;
	}

	/** Los deportes que imparte la escuela, por orden, con sus tarifas por orden (también las desactivadas). */
	@Transactional(readOnly = true)
	public List<TarifasEscuelaDTOs.Deporte> listar() {
		List<Disciplina> disciplinas = disciplinasActivas();
		Map<Long, List<Tarifa>> porDisciplina = tarifasPorDisciplina(disciplinas);
		Map<Long, Long> alumnos = alumnosPorTarifa();
		List<TarifasEscuelaDTOs.Deporte> resultado = new ArrayList<>();
		for (Disciplina d : disciplinas) {
			List<TarifasEscuelaDTOs.Tarifa> suyas = porDisciplina.getOrDefault(d.getId(), List.of()).stream()
					.map(t -> aDto(t, alumnos.getOrDefault(t.getId(), 0L))).toList();
			resultado.add(new TarifasEscuelaDTOs.Deporte(d.getCodigo(), d.getNombre(), suyas));
		}
		return resultado;
	}

	/**
	 * Guarda el estado de las tarifas indicadas. Todo o nada: lista vacía, tarifa sin id, repetida o sin {@code activa},
	 * importe negativo, con más de dos decimales o fuera de DECIMAL(8,2), precios de rol en una tarifa que no es por rol
	 * o activa sin precio → 400 sin cambiar nada. Una tarifa de otra escuela, sin deporte o de un deporte que no imparte
	 * → 404. Las que no cambian no se escriben ni se registran. Devuelve la lista completa, como {@link #listar()}.
	 *
	 * <p>Las tarifas indicadas se bloquean por id y se releen antes de nada. Si una lleva lo que la pantalla leyó
	 * ({@code antes}), solo se guarda lo que la persona cambió, y las reglas valen para lo que queda; si otra persona cambió
	 * lo mismo, {@link com.taemoi.project.exceptions.EdicionSimultaneaException} (409) sin guardar ninguna.
	 */
	@Transactional(isolation = Isolation.READ_COMMITTED)
	public List<TarifasEscuelaDTOs.Deporte> guardar(List<TarifasEscuelaDTOs.TarifaRequest> cambios) {
		if (cambios == null || cambios.isEmpty()) {
			throw new IllegalArgumentException(NADA_QUE_GUARDAR);
		}
		Map<Long, Tarifa> visibles = new HashMap<>();
		tarifasPorDisciplina(disciplinasActivas()).values().forEach(l -> l.forEach(t -> visibles.put(t.getId(), t)));
		bloquearYReleer(cambios, visibles);

		// 1. Validar todo antes de escribir nada.
		Set<Long> vistas = new HashSet<>();
		List<Estado> estados = new ArrayList<>();
		for (TarifasEscuelaDTOs.TarifaRequest cambio : cambios) {
			if (cambio == null || cambio.id() == null) {
				throw new IllegalArgumentException(FALTA_ID);
			}
			Tarifa tarifa = visibles.get(cambio.id());
			if (tarifa == null) {
				throw new NoSuchElementException(TARIFA_AJENA);
			}
			if (!vistas.add(tarifa.getId())) {
				throw new TarifaNoValidaException(TARIFA_REPETIDA, tarifa);
			}
			if (cambio.activa() == null) {
				throw new TarifaNoValidaException(ACTIVA_OBLIGATORIA, tarifa);
			}
			Estado pedido;
			if (porRol(tarifa)) {
				BigDecimal padre = importe(cambio.importePadre(), tarifa);
				BigDecimal hijo = importe(cambio.importeHijo(), tarifa);
				pedido = new Estado(tarifa, tarifa.getImporte(), padre, hijo, cambio.activa());
			} else {
				if (cambio.importePadre() != null || cambio.importeHijo() != null) {
					throw new TarifaNoValidaException(NO_ES_POR_ROL, tarifa);
				}
				BigDecimal importe = importe(cambio.importe(), tarifa);
				pedido = new Estado(tarifa, importe, tarifa.getImporteAdulto(), tarifa.getImporteMenor(), cambio.activa());
			}
			Estado estado = cambio.antes() == null ? pedido : soloLoCambiado(pedido, cambio.antes());
			if (estado.activa() && porRol(tarifa) && (estado.importePadre() == null || estado.importeHijo() == null)) {
				throw new TarifaNoValidaException(SIN_PRECIOS_ROL, tarifa);
			}
			if (estado.activa() && !porRol(tarifa) && estado.importe() == null) {
				throw new TarifaNoValidaException(SIN_PRECIO, tarifa);
			}
			estados.add(estado);
		}

		// 2. Escribir y registrar solo lo que cambia (solo la fila de la tarifa: ninguna cuota de alumno).
		for (Estado e : estados) {
			Tarifa t = e.tarifa();
			StringBuilder resumen = new StringBuilder();
			if (!mismo(t.getImporte(), e.importe())) {
				resumen.append(" importe=").append(texto(t.getImporte())).append("->").append(texto(e.importe()));
				t.setImporte(e.importe());
			}
			if (!mismo(t.getImporteAdulto(), e.importePadre())) {
				resumen.append(" importePadre=").append(texto(t.getImporteAdulto())).append("->")
						.append(texto(e.importePadre()));
				t.setImporteAdulto(e.importePadre());
			}
			if (!mismo(t.getImporteMenor(), e.importeHijo())) {
				resumen.append(" importeHijo=").append(texto(t.getImporteMenor())).append("->")
						.append(texto(e.importeHijo()));
				t.setImporteMenor(e.importeHijo());
			}
			boolean antes = Boolean.TRUE.equals(t.getActiva());
			if (antes != e.activa()) {
				resumen.append(" activa=").append(antes ? "SI" : "NO").append("->").append(e.activa() ? "SI" : "NO");
				t.setActiva(e.activa());
			}
			if (!resumen.isEmpty()) {
				auditoria.registrarAccesoSensible(AuditoriaAccion.UPDATE, MODULO_AUDITORIA, RUTA, t.getId(),
						"TARIFA CONFIGURADA tarifa=#" + t.getId() + resumen);
			}
		}
		em.flush();
		return listar();
	}

	/** Lo que queda de una tarifa tras el cambio. */
	private record Estado(Tarifa tarifa, BigDecimal importe, BigDecimal importePadre, BigDecimal importeHijo,
			boolean activa) {
	}

	/**
	 * Bloquea por id las tarifas indicadas y las relee: la sesión de la petición tiene la copia de antes de esperar. La que
	 * ya no existe deja de estar en la lista.
	 */
	private void bloquearYReleer(List<TarifasEscuelaDTOs.TarifaRequest> cambios, Map<Long, Tarifa> visibles) {
		List<Long> ids = cambios.stream().filter(Objects::nonNull).map(TarifasEscuelaDTOs.TarifaRequest::id)
				.filter(visibles::containsKey).distinct().sorted().toList();
		for (Long id : ids) {
			if (tarifas.bloquearPorId(id).isPresent()) {
				em.refresh(visibles.get(id));
			} else {
				visibles.remove(id);
			}
		}
	}

	/**
	 * Lo que la persona cambió y, en lo demás, lo que hay ahora. 409 si otra persona cambió también alguno de esos datos. El
	 * importe que no se edita en esa tarifa llega ya como está, así que nunca cuenta como cambio.
	 */
	private static Estado soloLoCambiado(Estado pedido, TarifasEscuelaDTOs.TarifaLeida antes) {
		Tarifa t = pedido.tarifa();
		boolean estaActiva = Boolean.TRUE.equals(t.getActiva());
		DatoEditado importe = precio("el precio", "importe", antes.importe(), pedido.importe(), t.getImporte());
		DatoEditado padre = precio("el precio del padre o la madre", "importePadre", antes.importePadre(),
				pedido.importePadre(), t.getImporteAdulto());
		DatoEditado hijo = precio("el precio del hijo o la hija", "importeHijo", antes.importeHijo(), pedido.importeHijo(),
				t.getImporteMenor());
		DatoEditado activa = new DatoEditado("el estado", List.of("activa"), antes.activa(), pedido.activa(), estaActiva);
		DatoEditado.exigirSinConflictos(List.of(importe, padre, hijo, activa),
				"de la tarifa «" + t.getNombre() + "» mientras la tenías abierta");
		return new Estado(t, importe.porGuardar() ? pedido.importe() : t.getImporte(),
				padre.porGuardar() ? pedido.importePadre() : t.getImporteAdulto(),
				hijo.porGuardar() ? pedido.importeHijo() : t.getImporteMenor(),
				activa.porGuardar() ? pedido.activa() : estaActiva);
	}

	/** Los importes se comparan por valor: 15, 15.0 y 15.00 son el mismo. */
	private static DatoEditado precio(String enPantalla, String campo, BigDecimal leido, BigDecimal nuevo,
			BigDecimal actual) {
		return new DatoEditado(enPantalla, List.of(campo), comparable(leido), comparable(nuevo), comparable(actual));
	}

	private static BigDecimal comparable(BigDecimal importe) {
		return importe == null ? null : importe.stripTrailingZeros();
	}

	/**
	 * Por rol: {@code PADRES_HIJOS} (aunque aún no tenga precios, como la crea el alta) o cualquiera con precios de rol
	 * ({@link TarifasService#requiereRolFamiliar}).
	 */
	static boolean porRol(Tarifa t) {
		return CODIGO_POR_ROL.equals(t.getCodigo()) || t.getImporteAdulto() != null || t.getImporteMenor() != null;
	}

	/** Mayor o igual que 0, con dos decimales como máximo y dentro de DECIMAL(8,2); nulo es «sin precio». */
	private static BigDecimal importe(BigDecimal valor, Tarifa tarifa) {
		if (valor == null) {
			return null;
		}
		if (valor.signum() < 0) {
			throw new TarifaNoValidaException(IMPORTE_NEGATIVO, tarifa);
		}
		if (valor.stripTrailingZeros().scale() > 2 || valor.compareTo(IMPORTE_MAXIMO) > 0) {
			throw new TarifaNoValidaException(IMPORTE_NO_VALIDO, tarifa);
		}
		return valor.setScale(2);
	}

	private static boolean mismo(BigDecimal a, BigDecimal b) {
		return a == null ? b == null : b != null && a.compareTo(b) == 0;
	}

	private static String texto(BigDecimal importe) {
		return importe == null ? "sin precio" : importe.toPlainString();
	}

	private List<Disciplina> disciplinasActivas() {
		return em.createQuery("SELECT d FROM Disciplina d WHERE d.activa = TRUE ORDER BY d.orden, d.id", Disciplina.class)
				.getResultList();
	}

	/** Las tarifas de esas disciplinas, por disciplina y en el orden del catálogo (orden, id). */
	private Map<Long, List<Tarifa>> tarifasPorDisciplina(List<Disciplina> disciplinas) {
		Set<Long> ids = new HashSet<>();
		disciplinas.forEach(d -> ids.add(d.getId()));
		Map<Long, List<Tarifa>> porDisciplina = new LinkedHashMap<>();
		for (Tarifa t : tarifas.findAllByOrderByOrdenAscIdAsc()) {
			Long disciplina = t.getDisciplina() == null ? null : t.getDisciplina().getId();
			if (disciplina != null && ids.contains(disciplina)) {
				porDisciplina.computeIfAbsent(disciplina, k -> new ArrayList<>()).add(t);
			}
		}
		return porDisciplina;
	}

	/** Inscripciones activas de alumnos activos por tarifa (como los alumnos activos de un deporte, d578). */
	private Map<Long, Long> alumnosPorTarifa() {
		Map<Long, Long> cuenta = new HashMap<>();
		for (Object[] fila : em.createQuery("""
				SELECT ad.tarifa.id, COUNT(ad) FROM AlumnoDeporte ad
				WHERE ad.tarifa IS NOT NULL AND ad.activo = TRUE AND ad.alumno.activo = TRUE
				GROUP BY ad.tarifa.id""", Object[].class).getResultList()) {
			cuenta.put((Long) fila[0], (Long) fila[1]);
		}
		return cuenta;
	}

	private static TarifasEscuelaDTOs.Tarifa aDto(Tarifa t, long alumnos) {
		boolean porRol = porRol(t);
		return new TarifasEscuelaDTOs.Tarifa(t.getId(), t.getCodigo(), t.getNombre(), t.getImporte(),
				porRol ? t.getImporteAdulto() : null, porRol ? t.getImporteMenor() : null, porRol,
				Boolean.TRUE.equals(t.getActiva()), alumnos);
	}
}
