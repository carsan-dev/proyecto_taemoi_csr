package com.taemoi.project.plataforma.deportes;

import java.text.Normalizer;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.taemoi.project.entities.AuditoriaAccion;
import com.taemoi.project.entities.Deporte;
import com.taemoi.project.entities.DeporteGrado;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.DeporteResumen;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.EscuelaRef;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.FichaDeporte;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.FichaDeporteRequest;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.GradoMolde;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.GradoMoldeRequest;
import com.taemoi.project.repositories.DeporteGradoRepository;
import com.taemoi.project.repositories.DeporteRepository;
import com.taemoi.project.services.AuditoriaService;
import com.taemoi.project.services.MesesQueAplican;

/**
 * El molde de la plataforma (estados 2-5 del boceto; plan §3.3 «Molde», d576, d586, d587, d590): lista, ficha, alta y
 * guardado de un deporte con sus grados. Solo la plataforma ({@code /api/plataforma/**}). El molde es global; un cambio
 * no llega a ninguna escuela hasta que se sincroniza (d575).
 *
 * <p>Guardar es TODO O NADA. Un grado vigente que no viene se quita: si alguna escuela lo tiene copiado se marca
 * {@code retirado} (sus copias siguen enlazadas, d583); si no, se borra. El código de un grado o deporte nuevo se deriva
 * del nombre y queda fijo. Cambiar «Tiene grados» con alguna escuela enlazada al deporte (lo imparta o lo tuviera): 409.
 * El orden: los grados que siguen conservan su {@code orden} si la lista lo permite (así quitar o añadir al final no
 * cambia el orden de los demás); si no, se renumeran del 1 en adelante.
 */
@Service
public class CatalogoDeportesService {

	static final String MODULO_AUDITORIA = "plataforma";
	static final String RUTA = "/api/plataforma/deportes";

	static final String NO_EXISTE = "El deporte no existe.";
	static final String NOMBRE_OBLIGATORIO = "El nombre del deporte es obligatorio.";
	static final String NOMBRE_LARGO = "El nombre del deporte no puede pasar de 100 caracteres.";
	static final String TIENE_GRADOS_OBLIGATORIO = "Indica si el deporte tiene grados.";
	static final String EDAD_ADULTA = "La edad adulta debe estar entre 1 y 99 años.";
	static final String COMPETICION_OBLIGATORIA = "Indica si el deporte tiene competición.";
	static final String LICENCIA_OBLIGATORIA = "Indica si el deporte requiere licencia federativa.";
	static final String SIN_GRADOS = "Un deporte con grados necesita al menos un grado.";
	static final String GRADOS_SIN_GRADOS = "Un deporte sin grados no puede llevar grados.";
	static final String GRADO_AJENO = "Hay un grado que no es de este deporte.";
	static final String GRADO_REPETIDO = "Hay un grado repetido.";
	static final String NOMBRE_GRADO_OBLIGATORIO = "Cada grado necesita un nombre.";
	static final String NOMBRE_GRADO_LARGO = "El nombre de un grado no puede pasar de 100 caracteres.";
	static final String NOMBRE_GRADO_REPETIDO = "Hay dos grados con el mismo nombre.";
	static final String COLOR_OBLIGATORIO = "Cada grado necesita su color (abajo) en formato #RRGGBB.";
	static final String COLOR_NO_VALIDO = "El color de arriba debe ir en formato #RRGGBB o vacío.";
	static final String APLICA_OBLIGATORIO = "Indica a quién aplica cada grado.";
	static final String MESES_NO_VALIDOS = "Los meses deben estar entre 0 y 120, o vacíos.";
	static final String CAMBIO_DE_GRADOS_CON_ESCUELAS =
			"No se puede cambiar «Tiene grados»: hay escuelas con este deporte.";

	static final int MAXIMO_NOMBRE = 100;
	static final int MAXIMO_MESES = 120;
	private static final Pattern COLOR = Pattern.compile("^#[0-9A-Fa-f]{6}$");

	private final DeporteRepository deportes;
	private final DeporteGradoRepository gradosMolde;
	private final ConsultasDeportesPlataforma consultas;
	private final AuditoriaService auditoria;

	public CatalogoDeportesService(DeporteRepository deportes, DeporteGradoRepository gradosMolde,
			ConsultasDeportesPlataforma consultas, AuditoriaService auditoria) {
		this.deportes = deportes;
		this.gradosMolde = gradosMolde;
		this.consultas = consultas;
		this.auditoria = auditoria;
	}

	/** Estado 2: todos los deportes del molde, por orden, con sus grados vigentes y las escuelas que los imparten. */
	@Transactional(readOnly = true)
	public List<DeporteResumen> listar() {
		Map<Long, List<EscuelaRef>> imparten = consultas.escuelasQueImparten();
		return deportes.findAllByOrderByOrdenAscIdAsc().stream()
				.map(d -> new DeporteResumen(d.getId(), d.getCodigo(), d.getNombre(),
						Boolean.TRUE.equals(d.getTieneGrados()), gradosMolde.vigentes(d.getId()).size(),
						Boolean.TRUE.equals(d.getActivo()), d.getOrden(), imparten.getOrDefault(d.getId(), List.of())))
				.toList();
	}

	/** Estados 3-5: la ficha. 404 si no existe. */
	@Transactional(readOnly = true)
	public FichaDeporte ficha(Long id) {
		Deporte deporte = deportes.findById(id).orElseThrow(() -> new NoSuchElementException(NO_EXISTE));
		return ficha(deporte);
	}

	/**
	 * «Nuevo deporte»: la ficha vacía guardada. Código derivado del nombre (fijo), al final del catálogo, activo.
	 *
	 * @throws IllegalArgumentException (400) datos que no valen
	 */
	@Transactional
	public FichaDeporte crear(FichaDeporteRequest solicitud) {
		Datos datos = validar(solicitud);
		Deporte deporte = new Deporte();
		deporte.setCodigo(CodigoCatalogo.libre(datos.nombre(), c -> deportes.findByCodigo(c).isPresent()));
		deporte.setOrden(deportes.ordenMaximo() + 1);
		deporte.setActivo(Boolean.TRUE);
		aplicarDatos(deporte, datos);
		deporte = deportes.saveAndFlush(deporte);
		Recuento recuento = guardarGrados(deporte, datos, Map.of());
		registrar(AuditoriaAccion.CREATE, deporte, "DEPORTE_CREADO", recuento);
		return ficha(deporte);
	}

	/**
	 * Guarda la ficha entera (todo o nada).
	 *
	 * @throws NoSuchElementException   (404) el deporte no existe
	 * @throws IllegalArgumentException (400) datos que no valen
	 * @throws IllegalStateException    (409) cambia «Tiene grados» con escuelas enlazadas
	 */
	@Transactional
	public FichaDeporte guardar(Long id, FichaDeporteRequest solicitud) {
		Deporte deporte = deportes.findParaEscribir(id).orElseThrow(() -> new NoSuchElementException(NO_EXISTE));
		Datos datos = validar(solicitud);
		if (datos.tieneGrados() != Boolean.TRUE.equals(deporte.getTieneGrados())
				&& consultas.disciplinasEnlazadas(deporte.getId()) > 0) {
			throw new IllegalStateException(CAMBIO_DE_GRADOS_CON_ESCUELAS);
		}
		aplicarDatos(deporte, datos);
		Recuento recuento = guardarGrados(deporte, datos, consultas.copiasPorGrado(deporte.getId()));
		deportes.flush();
		registrar(AuditoriaAccion.UPDATE, deporte, "DEPORTE_GUARDADO", recuento);
		return ficha(deporte);
	}

	// ------------------------------------------------------------------ escritura

	private record Recuento(int vigentes, int nuevos, int retirados, int borrados) {
	}

	private void aplicarDatos(Deporte deporte, Datos datos) {
		deporte.setNombre(datos.nombre());
		deporte.setTieneGrados(datos.tieneGrados());
		deporte.setEdadAdulto(datos.edadAdulto());
		deporte.setPermiteCompeticion(datos.permiteCompeticion());
		deporte.setRequiereLicencia(datos.requiereLicencia());
		deporte.setActualizadoEn(LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS));
	}

	private Recuento guardarGrados(Deporte deporte, Datos datos, Map<Long, Long> copias) {
		List<DeporteGrado> todos = deporte.getId() == null ? List.of() : gradosMolde.deTodos(deporte.getId());
		Map<Long, DeporteGrado> vigentes = new HashMap<>();
		Set<String> codigos = new HashSet<>();
		for (DeporteGrado g : todos) {
			codigos.add(g.getCodigo());
			if (!Boolean.TRUE.equals(g.getRetirado())) {
				vigentes.put(g.getId(), g);
			}
		}
		for (GradoMoldeRequest g : datos.grados()) {
			if (g.id() != null && !vigentes.containsKey(g.id())) {
				throw new IllegalArgumentException(GRADO_AJENO);
			}
			// d591: antes de escribir nada.
			DeporteGrado guardado = g.id() == null ? null : vigentes.get(g.id());
			MesesQueAplican.exigir(g.aplicaA(), g.mesesMinimosMenor(), g.mesesMinimosAdulto(),
					guardado == null ? null : guardado.getAplicaA(),
					guardado == null ? null : guardado.getMesesMinimosMenor(),
					guardado == null ? null : guardado.getMesesMinimosAdulto());
		}

		// Los que no vienen: retirados si alguna escuela los tiene copiados; si no, borrados.
		Set<Long> siguen = new HashSet<>();
		datos.grados().stream().filter(g -> g.id() != null).forEach(g -> siguen.add(g.id()));
		int retirados = 0;
		int borrados = 0;
		List<DeporteGrado> aBorrar = new ArrayList<>();
		for (DeporteGrado g : vigentes.values()) {
			if (siguen.contains(g.getId())) {
				continue;
			}
			if (copias.getOrDefault(g.getId(), 0L) > 0) {
				g.setRetirado(Boolean.TRUE);
				retirados++;
			} else {
				aBorrar.add(g);
			}
		}
		if (!aBorrar.isEmpty()) {
			Set<Long> idsBorrar = new HashSet<>();
			aBorrar.forEach(g -> idsBorrar.add(g.getId()));
			for (DeporteGrado g : todos) {
				if (g.getEquivalenteAdulto() != null && idsBorrar.contains(g.getEquivalenteAdulto().getId())) {
					g.setEquivalenteAdulto(null);
				}
			}
			gradosMolde.flush();
			gradosMolde.deleteAll(aBorrar);
			gradosMolde.flush();
			borrados = aBorrar.size();
		}

		// Los que vienen, en su orden.
		List<Integer> ordenes = ordenes(datos.grados(), vigentes);
		int nuevos = 0;
		for (int i = 0; i < datos.grados().size(); i++) {
			GradoMoldeRequest pedido = datos.grados().get(i);
			DeporteGrado grado;
			if (pedido.id() == null) {
				grado = new DeporteGrado();
				grado.setDeporte(deporte);
				String codigo = CodigoCatalogo.libre(pedido.nombre(), codigos::contains);
				codigos.add(codigo);
				grado.setCodigo(codigo);
				grado.setRequiereExamen(pedido.requiereExamen() != null ? pedido.requiereExamen() : Boolean.TRUE);
				grado.setRetirado(Boolean.FALSE);
				nuevos++;
			} else {
				grado = vigentes.get(pedido.id());
				if (pedido.requiereExamen() != null) {
					grado.setRequiereExamen(pedido.requiereExamen());
				}
			}
			// Sin cambio real (espacios de los extremos, mayúsculas del color), se queda el valor guardado: guardar la
			// ficha tal cual no debe dar «Hay cambios» en ninguna escuela.
			grado.setNombre(mismoTexto(grado.getNombre(), pedido.nombre()) ? grado.getNombre() : pedido.nombre());
			grado.setOrden(ordenes.get(i));
			grado.setColor1(mismoColor(grado.getColor1(), pedido.color1()) ? grado.getColor1() : pedido.color1());
			grado.setColor2(mismoColor(grado.getColor2(), pedido.color2()) ? grado.getColor2() : pedido.color2());
			grado.setAplicaA(pedido.aplicaA());
			grado.setMesesMinimosMenor(pedido.mesesMinimosMenor());
			grado.setMesesMinimosAdulto(pedido.mesesMinimosAdulto());
			gradosMolde.save(grado);
		}
		gradosMolde.flush();
		return new Recuento(datos.grados().size(), nuevos, retirados, borrados);
	}

	/**
	 * El orden de cada grado pedido: los que siguen conservan el suyo si sus valores ya van en orden creciente y cada
	 * hueco admite a los nuevos que caen en él; si no, 1, 2, 3…
	 */
	static List<Integer> ordenes(List<GradoMoldeRequest> pedidos, Map<Long, DeporteGrado> vigentes) {
		List<Integer> resultado = new ArrayList<>();
		Integer ultimo = null;
		boolean vale = true;
		for (int i = 0; i < pedidos.size() && vale; i++) {
			GradoMoldeRequest pedido = pedidos.get(i);
			if (pedido.id() != null) {
				Integer actual = vigentes.get(pedido.id()).getOrden();
				if (actual == null || (ultimo != null && actual <= ultimo)) {
					vale = false;
				} else {
					resultado.add(actual);
					ultimo = actual;
				}
			} else {
				int candidato = ultimo == null ? 1 : ultimo + 1;
				Integer siguiente = siguienteExistente(pedidos, i, vigentes);
				if (siguiente != null && candidato >= siguiente) {
					vale = false;
				} else {
					resultado.add(candidato);
					ultimo = candidato;
				}
			}
		}
		if (vale) {
			return resultado;
		}
		List<Integer> renumerado = new ArrayList<>();
		for (int i = 0; i < pedidos.size(); i++) {
			renumerado.add(i + 1);
		}
		return renumerado;
	}

	private static Integer siguienteExistente(List<GradoMoldeRequest> pedidos, int desde,
			Map<Long, DeporteGrado> vigentes) {
		for (int j = desde + 1; j < pedidos.size(); j++) {
			if (pedidos.get(j).id() != null) {
				return vigentes.get(pedidos.get(j).id()).getOrden();
			}
		}
		return null;
	}

	private void registrar(AuditoriaAccion accion, Deporte deporte, String tipo, Recuento r) {
		// Solo ids y recuentos: ni nombres ni colores.
		auditoria.registrarAccesoSensible(accion, MODULO_AUDITORIA, RUTA + "/" + deporte.getId(), deporte.getId(),
				"PLATAFORMA " + tipo + " deporte=#" + deporte.getId() + " grados=" + r.vigentes() + " nuevos="
						+ r.nuevos() + " retirados=" + r.retirados() + " borrados=" + r.borrados());
	}

	// ------------------------------------------------------------------ lectura

	private FichaDeporte ficha(Deporte d) {
		List<GradoMolde> grados = gradosMolde.vigentes(d.getId()).stream()
				.map(g -> new GradoMolde(g.getId(), g.getCodigo(), g.getNombre(), g.getOrden(), g.getColor1(),
						g.getColor2(), g.getAplicaA(), Boolean.TRUE.equals(g.getRequiereExamen()),
						g.getMesesMinimosMenor(), g.getMesesMinimosAdulto()))
				.toList();
		return new FichaDeporte(d.getId(), d.getCodigo(), d.getNombre(), Boolean.TRUE.equals(d.getTieneGrados()),
				d.getEdadAdulto(), Boolean.TRUE.equals(d.getPermiteCompeticion()),
				Boolean.TRUE.equals(d.getRequiereLicencia()), Boolean.TRUE.equals(d.getActivo()), d.getActualizadoEn(),
				grados, consultas.escuelasQueImparten().getOrDefault(d.getId(), List.of()));
	}

	// ------------------------------------------------------------------ validación

	private record Datos(String nombre, boolean tieneGrados, int edadAdulto, boolean permiteCompeticion,
			boolean requiereLicencia, List<GradoMoldeRequest> grados) {
	}

	private static Datos validar(FichaDeporteRequest s) {
		if (s == null) {
			throw new IllegalArgumentException(NOMBRE_OBLIGATORIO);
		}
		String nombre = recortado(s.nombre());
		if (nombre.isEmpty()) {
			throw new IllegalArgumentException(NOMBRE_OBLIGATORIO);
		}
		if (largo(nombre) > MAXIMO_NOMBRE) {
			throw new IllegalArgumentException(NOMBRE_LARGO);
		}
		if (s.tieneGrados() == null) {
			throw new IllegalArgumentException(TIENE_GRADOS_OBLIGATORIO);
		}
		if (s.edadAdulto() == null || s.edadAdulto() < 1 || s.edadAdulto() > 99) {
			throw new IllegalArgumentException(EDAD_ADULTA);
		}
		if (s.permiteCompeticion() == null) {
			throw new IllegalArgumentException(COMPETICION_OBLIGATORIA);
		}
		if (s.requiereLicencia() == null) {
			throw new IllegalArgumentException(LICENCIA_OBLIGATORIA);
		}
		List<GradoMoldeRequest> grados = s.grados() == null ? List.of() : s.grados();
		if (s.tieneGrados() && grados.isEmpty()) {
			throw new IllegalArgumentException(SIN_GRADOS);
		}
		if (!s.tieneGrados() && !grados.isEmpty()) {
			throw new IllegalArgumentException(GRADOS_SIN_GRADOS);
		}
		List<GradoMoldeRequest> limpios = new ArrayList<>();
		Set<Long> ids = new HashSet<>();
		Set<String> nombres = new HashSet<>();
		for (GradoMoldeRequest g : grados) {
			if (g == null) {
				throw new IllegalArgumentException(NOMBRE_GRADO_OBLIGATORIO);
			}
			if (g.id() != null && !ids.add(g.id())) {
				throw new IllegalArgumentException(GRADO_REPETIDO);
			}
			String nombreGrado = recortado(g.nombre());
			if (nombreGrado.isEmpty()) {
				throw new IllegalArgumentException(NOMBRE_GRADO_OBLIGATORIO);
			}
			if (largo(nombreGrado) > MAXIMO_NOMBRE) {
				throw new IllegalArgumentException(NOMBRE_GRADO_LARGO);
			}
			if (!nombres.add(clave(nombreGrado))) {
				throw new IllegalArgumentException(NOMBRE_GRADO_REPETIDO);
			}
			String color1 = recortado(g.color1());
			if (!COLOR.matcher(color1).matches()) {
				throw new IllegalArgumentException(COLOR_OBLIGATORIO);
			}
			String color2 = recortado(g.color2());
			if (!color2.isEmpty() && !COLOR.matcher(color2).matches()) {
				throw new IllegalArgumentException(COLOR_NO_VALIDO);
			}
			if (g.aplicaA() == null) {
				throw new IllegalArgumentException(APLICA_OBLIGATORIO);
			}
			if (!mesesValidos(g.mesesMinimosMenor()) || !mesesValidos(g.mesesMinimosAdulto())) {
				throw new IllegalArgumentException(MESES_NO_VALIDOS);
			}
			limpios.add(new GradoMoldeRequest(g.id(), nombreGrado, color1, color2.isEmpty() ? null : color2, g.aplicaA(),
					g.requiereExamen(), g.mesesMinimosMenor(), g.mesesMinimosAdulto()));
		}
		return new Datos(nombre, s.tieneGrados(), s.edadAdulto(), s.permiteCompeticion(), s.requiereLicencia(),
				List.copyOf(limpios));
	}

	private static boolean mismoTexto(String guardado, String pedido) {
		return guardado != null && guardado.strip().equals(pedido);
	}

	private static boolean mismoColor(String guardado, String pedido) {
		return guardado == null ? pedido == null : pedido != null && guardado.strip().equalsIgnoreCase(pedido);
	}

	static boolean mesesValidos(Integer meses) {
		return meses == null || (meses >= 0 && meses <= MAXIMO_MESES);
	}

	private static String recortado(String valor) {
		return valor == null ? "" : valor.strip();
	}

	private static int largo(String valor) {
		return valor.codePointCount(0, valor.length());
	}

	/** Sin tildes, sin mayúsculas y sin espacios de los extremos. */
	private static String clave(String nombre) {
		return Normalizer.normalize(nombre, Normalizer.Form.NFD).replaceAll("\\p{M}+", "").strip()
				.toLowerCase(Locale.ROOT);
	}
}
