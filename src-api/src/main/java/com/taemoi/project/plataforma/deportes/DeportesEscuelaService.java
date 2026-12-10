package com.taemoi.project.plataforma.deportes;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Set;

import org.springframework.stereotype.Service;

import com.taemoi.project.entities.AuditoriaAccion;
import com.taemoi.project.entities.Deporte;
import com.taemoi.project.entities.Disciplina;
import com.taemoi.project.entities.Organizacion;
import com.taemoi.project.organizacion.TransaccionEnEscuela;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.CambioGrado;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.CambiosDeDeporte;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.DeporteDeEscuela;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.DeporteDisponible;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.DeporteEnResumen;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.DeportesDeEscuela;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.EscuelaConDeportes;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.EstadoGrados;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.ResultadoSincronizacion;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.ResumenCambios;
import com.taemoi.project.repositories.DeporteGradoRepository;
import com.taemoi.project.repositories.DeporteRepository;
import com.taemoi.project.repositories.OrganizacionRepository;
import com.taemoi.project.services.AuditoriaService;

/**
 * Los deportes de cada escuela vistos y gestionados por la plataforma (estados 6-10 del boceto; d575, d577, d578, d581,
 * d583, d585). Solo la plataforma activa, quita y sincroniza (d577). Cada operación corre en una transacción con la
 * escuela DESTINO fijada ({@link TransaccionEnEscuela}), como el logo o la web: lo que se escribe y su registro de
 * auditoría quedan en esa escuela, y nada se escribe en otra. El deporte del molde se bloquea mientras dura, para no
 * cruzarse con un guardado de su ficha.
 */
@Service
public class DeportesEscuelaService {

	static final String MODULO_AUDITORIA = "plataforma";

	static final String ESCUELA_NO_EXISTE = "La escuela no existe.";
	static final String DEPORTE_NO_EXISTE = "El deporte no existe.";
	static final String NO_LO_IMPARTE = "La escuela no imparte ese deporte.";
	static final String YA_LO_IMPARTE = "La escuela ya imparte ese deporte.";
	static final String DEPORTE_RETIRADO = "Ese deporte no se ofrece en el catálogo.";
	static final String CON_ALUMNOS_O_GRUPOS = "No se puede quitar: tiene alumnos activos o grupos.";

	/** 409 de quitar (d578): con cuántos alumnos activos y grupos. */
	public static class DeporteEnUsoException extends IllegalStateException {
		private static final long serialVersionUID = 1L;
		private final long alumnosActivos;
		private final long grupos;

		DeporteEnUsoException(long alumnosActivos, long grupos) {
			super(CON_ALUMNOS_O_GRUPOS);
			this.alumnosActivos = alumnosActivos;
			this.grupos = grupos;
		}

		public long getAlumnosActivos() {
			return alumnosActivos;
		}

		public long getGrupos() {
			return grupos;
		}
	}

	private final TransaccionEnEscuela enEscuela;
	private final OrganizacionRepository organizaciones;
	private final DeporteRepository deportes;
	private final DeporteGradoRepository gradosMolde;
	private final CatalogoEnEscuela catalogo;
	private final AuditoriaService auditoria;

	public DeportesEscuelaService(TransaccionEnEscuela enEscuela, OrganizacionRepository organizaciones,
			DeporteRepository deportes, DeporteGradoRepository gradosMolde, CatalogoEnEscuela catalogo,
			AuditoriaService auditoria) {
		this.enEscuela = enEscuela;
		this.organizaciones = organizaciones;
		this.deportes = deportes;
		this.gradosMolde = gradosMolde;
		this.catalogo = catalogo;
		this.auditoria = auditoria;
	}

	/** Estado 6: cada escuela, por nombre, con los deportes que imparte y en cuántos hay cambios. */
	public List<EscuelaConDeportes> resumen() {
		List<Organizacion> escuelas = new ArrayList<>(organizaciones.findAll());
		escuelas.sort(Comparator.comparing((Organizacion o) -> o.getNombre() == null ? "" : o.getNombre())
				.thenComparing(Organizacion::getId));
		List<EscuelaConDeportes> resumen = new ArrayList<>();
		for (Organizacion o : escuelas) {
			resumen.add(enEscuela.leer(o.getId(), () -> {
				List<DeporteEnResumen> deportesEscuela = new ArrayList<>();
				int conCambios = 0;
				for (Disciplina d : catalogo.enlazadas()) {
					if (!Boolean.TRUE.equals(d.getActiva())) {
						continue;
					}
					EstadoGrados estado = estado(d, catalogo.cambios(d));
					if (estado == EstadoGrados.HAY_CAMBIOS) {
						conCambios++;
					}
					deportesEscuela.add(new DeporteEnResumen(d.getDeporte().getId(), d.getDeporte().getCodigo(),
							d.getDeporte().getNombre(), estado));
				}
				return new EscuelaConDeportes(o.getId(), o.getNombre(), deportesEscuela, conCambios);
			}));
		}
		return resumen;
	}

	/** Estado 7: lo que imparte (con alumnos activos, grupos, grados y estado) y lo que no. 404 sin escuela. */
	public DeportesDeEscuela deportesDe(Long organizacionId) {
		Organizacion escuela = escuela(organizacionId);
		return enEscuela.leer(organizacionId, () -> {
			List<DeporteDeEscuela> imparte = new ArrayList<>();
			Set<Long> impartidos = new HashSet<>();
			for (Disciplina d : catalogo.enlazadas()) {
				if (!Boolean.TRUE.equals(d.getActiva())) {
					continue;
				}
				impartidos.add(d.getDeporte().getId());
				imparte.add(tarjeta(d));
			}
			List<DeporteDisponible> noImparte = new ArrayList<>();
			for (Deporte p : deportes.findByActivoTrueOrderByOrdenAscIdAsc()) {
				if (!impartidos.contains(p.getId())) {
					noImparte.add(new DeporteDisponible(p.getId(), p.getCodigo(), p.getNombre(),
							Boolean.TRUE.equals(p.getTieneGrados()), gradosMolde.vigentes(p.getId()).size()));
				}
			}
			return new DeportesDeEscuela(escuela.getId(), escuela.getNombre(), imparte, noImparte);
		});
	}

	/**
	 * Activa el deporte en la escuela (estado 8; plan §3.3 «Activar»; d581).
	 *
	 * @throws NoSuchElementException (404) escuela o deporte que no existen
	 * @throws IllegalStateException  (409) ya lo imparte, deporte retirado del catálogo, o código ocupado
	 */
	public DeporteDeEscuela activar(Long organizacionId, Long deporteId) {
		escuela(organizacionId);
		return enEscuela.escribir(organizacionId, () -> {
			Deporte deporte = deportes.findParaEscribir(deporteId)
					.orElseThrow(() -> new NoSuchElementException(DEPORTE_NO_EXISTE));
			if (!Boolean.TRUE.equals(deporte.getActivo())
					&& catalogo.disciplinaDe(deporteId).filter(d -> !Boolean.TRUE.equals(d.getActiva())).isEmpty()) {
				throw new IllegalStateException(DEPORTE_RETIRADO);
			}
			CatalogoEnEscuela.Activacion activacion = catalogo.activar(deporte);
			registrar(AuditoriaAccion.CREATE, organizacionId, deporte, activacion.disciplina(),
					"DEPORTE_ACTIVADO", " creada=" + (activacion.creada() ? "SI" : "NO") + " grados="
							+ activacion.gradosCopiados());
			return tarjeta(activacion.disciplina());
		});
	}

	/**
	 * Quita el deporte (estado 9; d578): con alumnos activos o grupos, 409 con los dos números y nada cambia; si no, la
	 * disciplina deja de estar activa. No se borra nada.
	 *
	 * @throws NoSuchElementException (404) escuela o deporte que no existen, o la escuela no lo imparte
	 * @throws DeporteEnUsoException  (409) con alumnos activos o grupos
	 */
	public void quitar(Long organizacionId, Long deporteId) {
		escuela(organizacionId);
		enEscuela.escribir(organizacionId, () -> {
			Deporte deporte = deportes.findParaEscribir(deporteId)
					.orElseThrow(() -> new NoSuchElementException(DEPORTE_NO_EXISTE));
			Disciplina d = impartida(deporteId);
			long[] uso = catalogo.alumnosActivosYGrupos(d);
			if (uso[0] > 0 || uso[1] > 0) {
				throw new DeporteEnUsoException(uso[0], uso[1]);
			}
			d.setActiva(Boolean.FALSE);
			registrar(AuditoriaAccion.DELETE, organizacionId, deporte, d, "DEPORTE_QUITADO", "");
			return null;
		});
	}

	/** Estado 10: los cambios entre el molde y la escuela. 404 si no existen o no lo imparte. */
	public CambiosDeDeporte cambios(Long organizacionId, Long deporteId) {
		escuela(organizacionId);
		return enEscuela.leer(organizacionId, () -> {
			Deporte deporte = deportes.findById(deporteId)
					.orElseThrow(() -> new NoSuchElementException(DEPORTE_NO_EXISTE));
			Disciplina d = impartida(deporteId);
			return new CambiosDeDeporte(deporte.getId(), deporte.getNombre(), d.getGradosSincronizadosEn(),
					catalogo.cambios(d));
		});
	}

	/**
	 * «Aplicar» (estado 10; d575, d583, d585): aplica todos los cambios aplicables o ninguno y dice qué se aplicó y qué
	 * no. 404 si no existen o no lo imparte.
	 */
	public ResultadoSincronizacion aplicar(Long organizacionId, Long deporteId) {
		escuela(organizacionId);
		return enEscuela.escribir(organizacionId, () -> {
			Deporte deporte = deportes.findParaEscribir(deporteId)
					.orElseThrow(() -> new NoSuchElementException(DEPORTE_NO_EXISTE));
			Disciplina d = impartida(deporteId);
			List<CambioGrado> cambios = catalogo.aplicar(d);
			List<CambioGrado> aplicados = cambios.stream().filter(CambioGrado::seAplica).toList();
			List<CambioGrado> noAplicados = cambios.stream().filter(c -> !c.seAplica()).toList();
			if (!aplicados.isEmpty()) {
				ResumenCambios r = ComparacionGrados.resumir(aplicados);
				registrar(AuditoriaAccion.UPDATE, organizacionId, deporte, d, "GRADOS_SINCRONIZADOS",
						" aplicados=" + aplicados.size() + " nuevos=" + r.nuevos() + " quitados=" + r.quitados()
								+ " noAplicados=" + noAplicados.size());
			}
			return new ResultadoSincronizacion(deporte.getId(), d.getGradosSincronizadosEn(), aplicados, noAplicados);
		});
	}

	// ------------------------------------------------------------------ apoyo

	private Organizacion escuela(Long organizacionId) {
		return organizaciones.findById(organizacionId).orElseThrow(() -> new NoSuchElementException(ESCUELA_NO_EXISTE));
	}

	/** La disciplina activa de la escuela enlazada al deporte (404 si no lo imparte). */
	private Disciplina impartida(Long deporteId) {
		return catalogo.disciplinaDe(deporteId).filter(d -> Boolean.TRUE.equals(d.getActiva()))
				.orElseThrow(() -> new NoSuchElementException(NO_LO_IMPARTE));
	}

	private DeporteDeEscuela tarjeta(Disciplina d) {
		Deporte p = d.getDeporte();
		long[] uso = catalogo.alumnosActivosYGrupos(d);
		List<CambioGrado> cambios = catalogo.cambios(d);
		return new DeporteDeEscuela(p.getId(), p.getCodigo(), p.getNombre(), d.getNombre(),
				Boolean.TRUE.equals(p.getTieneGrados()), uso[0], uso[1], catalogo.numeroDeGrados(d), estado(d, cambios),
				ComparacionGrados.resumir(cambios), d.getGradosSincronizadosEn());
	}

	private static EstadoGrados estado(Disciplina d, List<CambioGrado> cambios) {
		if (!Boolean.TRUE.equals(d.getDeporte().getTieneGrados())) {
			return EstadoGrados.SIN_GRADOS;
		}
		return cambios.isEmpty() ? EstadoGrados.AL_DIA : EstadoGrados.HAY_CAMBIOS;
	}

	/** En la escuela destino y en su transacción; solo ids, sí/no y recuentos. */
	private void registrar(AuditoriaAccion accion, Long organizacionId, Deporte deporte, Disciplina d, String tipo,
			String extra) {
		auditoria.registrarAccesoSensible(accion, MODULO_AUDITORIA,
				"/api/plataforma/escuelas/" + organizacionId + "/deportes/" + deporte.getId(), d.getId(),
				"PLATAFORMA " + tipo + " deporte=#" + deporte.getId() + " disciplina=#" + d.getId() + extra);
	}
}
