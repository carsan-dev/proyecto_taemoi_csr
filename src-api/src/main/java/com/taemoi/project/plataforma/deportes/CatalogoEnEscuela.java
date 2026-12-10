package com.taemoi.project.plataforma.deportes;

import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.taemoi.project.entities.Deporte;
import com.taemoi.project.entities.DeporteGrado;
import com.taemoi.project.entities.Disciplina;
import com.taemoi.project.entities.Grado;
import com.taemoi.project.entities.SistemaGrados;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.CambioGrado;
import com.taemoi.project.repositories.DeporteGradoRepository;
import com.taemoi.project.repositories.DisciplinaRepository;
import com.taemoi.project.repositories.GradoRepository;
import com.taemoi.project.repositories.SistemaGradosRepository;

import jakarta.persistence.EntityManager;

/**
 * El catálogo de deportes DENTRO de una escuela (plan §3.3 «Activar», «Quitar», «Revisar y aplicar»): trabaja en la
 * escuela de la transacción en curso ({@code @TenantId}), que abre quien llama con
 * {@code TransaccionEnEscuela.escribir/leer(organizacionId, …)} (la plataforma) o la del alta. Solo escribe catálogo:
 * disciplina, sistema y grados. Nunca tarifas, productos, categorías ni plantillas de preinscripción (d581), ni meses,
 * bloque del temario o productos de un grado que ya existe (d576).
 */
@Component
public class CatalogoEnEscuela {

	/** Mensaje del 409 de activar un código que ya usa una disciplina de la escuela sin vínculo (plan §3.3). */
	static final String CODIGO_OCUPADO = "La escuela ya tiene una disciplina con ese código sin enlazar al catálogo.";

	private final EntityManager em;
	private final DisciplinaRepository disciplinas;
	private final SistemaGradosRepository sistemas;
	private final GradoRepository grados;
	private final DeporteGradoRepository gradosMolde;

	public CatalogoEnEscuela(EntityManager em, DisciplinaRepository disciplinas, SistemaGradosRepository sistemas,
			GradoRepository grados, DeporteGradoRepository gradosMolde) {
		this.em = em;
		this.disciplinas = disciplinas;
		this.sistemas = sistemas;
		this.grados = grados;
		this.gradosMolde = gradosMolde;
	}

	/** La disciplina de la escuela enlazada al deporte (activa o no). */
	@Transactional(propagation = Propagation.MANDATORY, readOnly = true)
	public Optional<Disciplina> disciplinaDe(Long deporteId) {
		return em.createQuery("SELECT d FROM Disciplina d WHERE d.deporte.id = :deporte", Disciplina.class)
				.setParameter("deporte", deporteId).getResultStream().findFirst();
	}

	/** Las disciplinas de la escuela enlazadas al molde, por orden e id. */
	@Transactional(propagation = Propagation.MANDATORY, readOnly = true)
	public List<Disciplina> enlazadas() {
		return em.createQuery("SELECT d FROM Disciplina d JOIN FETCH d.deporte ORDER BY d.orden, d.id", Disciplina.class)
				.getResultList();
	}

	/**
	 * Activa el deporte en la escuela. Si ya tenía su disciplina (quitada antes), solo vuelve a estar activa: sus grados
	 * quedan como estaban. Si no, crea la disciplina (código, nombre, competición, licencia y edad adulta del deporte;
	 * al final del orden; sin rayas) y, si el deporte tiene grados, su sistema con una copia enlazada de cada grado
	 * vigente del molde (meses y bloque del molde, equivalente adulto por código). Sin tarifas, productos de examen,
	 * recompensa, licencia ni competidor, categorías ni plantilla de preinscripción (d581).
	 *
	 * @return la disciplina y si se creó (false = reactivada)
	 * @throws IllegalStateException (409) ya lo imparte, o un código ocupado por una disciplina sin vínculo
	 */
	@Transactional(propagation = Propagation.MANDATORY)
	public Activacion activar(Deporte deporte) {
		Optional<Disciplina> existente = disciplinaDe(deporte.getId());
		if (existente.isPresent()) {
			Disciplina d = existente.get();
			if (Boolean.TRUE.equals(d.getActiva())) {
				throw new IllegalStateException(DeportesEscuelaService.YA_LO_IMPARTE);
			}
			d.setActiva(Boolean.TRUE);
			disciplinas.flush();
			return new Activacion(d, false, 0);
		}
		if (disciplinas.findAll().stream().anyMatch(d -> deporte.getCodigo().equals(d.getCodigo()))) {
			throw new IllegalStateException(CODIGO_OCUPADO);
		}
		int orden = disciplinas.findAll().stream().map(Disciplina::getOrden).filter(o -> o != null)
				.max(Integer::compare).orElse(0) + 1;
		Disciplina nueva = new Disciplina();
		nueva.setCodigo(deporte.getCodigo());
		nueva.setNombre(deporte.getNombre());
		nueva.setPermiteCompeticion(Boolean.TRUE.equals(deporte.getPermiteCompeticion()));
		nueva.setRequiereLicencia(Boolean.TRUE.equals(deporte.getRequiereLicencia()));
		nueva.setEdadAdulto(deporte.getEdadAdulto());
		nueva.setOrden(orden);
		nueva.setActiva(Boolean.TRUE);
		nueva.setRallasActivas(Boolean.FALSE);
		nueva.setDeporte(deporte);
		int copiados = 0;
		if (Boolean.TRUE.equals(deporte.getTieneGrados())) {
			SistemaGrados sistema = nuevoSistema(deporte);
			nueva.setSistemaGrados(sistema);
			Map<Long, Grado> copiaPorMolde = new HashMap<>();
			List<DeporteGrado> vigentes = gradosMolde.vigentes(deporte.getId());
			for (DeporteGrado dg : vigentes) {
				copiaPorMolde.put(dg.getId(), grados.save(copiar(dg, sistema)));
				copiados++;
			}
			for (DeporteGrado dg : vigentes) {
				if (dg.getEquivalenteAdulto() != null) {
					copiaPorMolde.get(dg.getId()).setEquivalenteAdulto(copiaPorMolde.get(dg.getEquivalenteAdulto().getId()));
				}
			}
			nueva.setGradosSincronizadosEn(ahora());
		}
		disciplinas.save(nueva);
		disciplinas.flush();
		return new Activacion(nueva, true, copiados);
	}

	/** Resultado de {@link #activar}. */
	public record Activacion(Disciplina disciplina, boolean creada, int gradosCopiados) {
	}

	/** Alumnos activos (alumno e inscripción activos) y grupos de la disciplina (los grupos no tienen estado). */
	@Transactional(propagation = Propagation.MANDATORY, readOnly = true)
	public long[] alumnosActivosYGrupos(Disciplina d) {
		Long alumnos = em.createQuery("""
				SELECT COUNT(ad) FROM AlumnoDeporte ad
				WHERE ad.disciplina.id = :d AND ad.activo = TRUE AND ad.alumno.activo = TRUE""", Long.class)
				.setParameter("d", d.getId()).getSingleResult();
		Long grupos = em.createQuery("SELECT COUNT(g) FROM Grupo g WHERE g.disciplina.id = :d", Long.class)
				.setParameter("d", d.getId()).getSingleResult();
		return new long[] { alumnos == null ? 0 : alumnos, grupos == null ? 0 : grupos };
	}

	/** Grados del sistema de la disciplina (0 sin sistema). */
	@Transactional(propagation = Propagation.MANDATORY, readOnly = true)
	public int numeroDeGrados(Disciplina d) {
		return d.getSistemaGrados() == null ? 0 : gradosDelSistema(d.getSistemaGrados().getId()).size();
	}

	/** Los cambios entre el molde y la copia de la escuela (vacío si el deporte no tiene grados). */
	@Transactional(propagation = Propagation.MANDATORY, readOnly = true)
	public List<CambioGrado> cambios(Disciplina d) {
		Deporte deporte = d.getDeporte();
		if (deporte == null || !Boolean.TRUE.equals(deporte.getTieneGrados())) {
			return List.of();
		}
		List<ComparacionGrados.Molde> molde = gradosMolde.deTodos(deporte.getId()).stream()
				.map(g -> new ComparacionGrados.Molde(g.getId(), g.getCodigo(), g.getNombre(), g.getOrden(),
						g.getColor1(), g.getColor2(), g.getAplicaA(), g.getRequiereExamen(),
						Boolean.TRUE.equals(g.getRetirado())))
				.toList();
		List<Grado> copias = d.getSistemaGrados() == null ? List.of() : gradosDelSistema(d.getSistemaGrados().getId());
		Map<Long, Long> alumnos = alumnosPorGrado(copias);
		Set<Long> conProductos = conProductos(copias);
		List<ComparacionGrados.Copia> enLaEscuela = copias.stream()
				.map(g -> new ComparacionGrados.Copia(g.getId(),
						g.getDeporteGrado() == null ? null : g.getDeporteGrado().getId(), g.getCodigo(), g.getNombre(),
						g.getOrden(), g.getColor1(), g.getColor2(), g.getAplicaA(), g.getRequiereExamen(),
						alumnos.getOrDefault(g.getId(), 0L), conProductos.contains(g.getId()), g.getMesesMinimosMenor(),
						g.getMesesMinimosAdulto()))
				.toList();
		return ComparacionGrados.comparar(molde, enLaEscuela);
	}

	/**
	 * Aplica los cambios aplicables, todos o ninguno (la transacción de quien llama), y pone la fecha de sincronización
	 * si aplicó alguno. Nunca toca meses, bloque del temario ni productos de un grado que ya existe.
	 *
	 * @return los cambios calculados (los aplicados son los de {@code seAplica})
	 */
	@Transactional(propagation = Propagation.MANDATORY)
	public List<CambioGrado> aplicar(Disciplina d) {
		List<CambioGrado> cambios = cambios(d);
		if (cambios.stream().noneMatch(CambioGrado::seAplica)) {
			return cambios;
		}
		Deporte deporte = d.getDeporte();
		SistemaGrados sistema = d.getSistemaGrados();
		if (sistema == null) {
			sistema = nuevoSistema(deporte);
			d.setSistemaGrados(sistema);
		}
		Map<Long, Grado> porId = new HashMap<>();
		for (Grado g : gradosDelSistema(sistema.getId())) {
			porId.put(g.getId(), g);
		}
		Map<Long, DeporteGrado> moldePorId = new HashMap<>();
		for (DeporteGrado dg : gradosMolde.deTodos(deporte.getId())) {
			moldePorId.put(dg.getId(), dg);
		}

		List<Grado> quitar = new ArrayList<>();
		List<DeporteGrado> nuevos = new ArrayList<>();
		for (CambioGrado c : cambios) {
			if (!c.seAplica()) {
				continue;
			}
			DeporteGrado dg = moldePorId.get(c.deporteGradoId());
			switch (c.tipo()) {
			case NUEVO -> nuevos.add(dg);
			case CAMBIADO -> {
				Grado g = porId.get(c.gradoId());
				g.setNombre(dg.getNombre());
				g.setOrden(dg.getOrden());
				g.setColor1(dg.getColor1());
				g.setColor2(dg.getColor2());
				g.setAplicaA(dg.getAplicaA());
				g.setRequiereExamen(dg.getRequiereExamen());
			}
			case QUITADO -> quitar.add(porId.get(c.gradoId()));
			}
		}
		for (DeporteGrado dg : nuevos) {
			Grado g = grados.save(copiar(dg, sistema));
			porId.put(g.getId(), g);
		}
		// Equivalente adulto de los nuevos, por el vínculo con el molde.
		for (DeporteGrado dg : nuevos) {
			if (dg.getEquivalenteAdulto() != null) {
				Grado nuevo = porVinculo(porId, dg.getId());
				nuevo.setEquivalenteAdulto(porVinculo(porId, dg.getEquivalenteAdulto().getId()));
			}
		}
		if (!quitar.isEmpty()) {
			Set<Long> ids = new HashSet<>();
			quitar.forEach(g -> ids.add(g.getId()));
			for (Grado g : porId.values()) {
				if (g.getEquivalenteAdulto() != null && ids.contains(g.getEquivalenteAdulto().getId())) {
					g.setEquivalenteAdulto(null);
				}
			}
			grados.flush();
			grados.deleteAll(quitar);
		}
		d.setGradosSincronizadosEn(ahora());
		grados.flush();
		disciplinas.flush();
		return cambios;
	}

	// ------------------------------------------------------------------ apoyo

	private SistemaGrados nuevoSistema(Deporte deporte) {
		Set<String> usados = new HashSet<>();
		sistemas.findAll().forEach(s -> usados.add(s.getNombre() == null ? "" : s.getNombre().toLowerCase()));
		String nombre = deporte.getNombre();
		for (int n = 2; usados.contains(nombre.toLowerCase()); n++) {
			nombre = deporte.getNombre() + " " + n;
		}
		SistemaGrados sistema = new SistemaGrados();
		sistema.setNombre(nombre);
		sistema.setPlantillaOrigen(deporte.getCodigo());
		return sistemas.save(sistema);
	}

	private static Grado copiar(DeporteGrado dg, SistemaGrados sistema) {
		Grado g = new Grado();
		g.setSistemaGrados(sistema);
		g.setDeporteGrado(dg);
		g.setCodigo(dg.getCodigo());
		g.setNombre(dg.getNombre());
		g.setOrden(dg.getOrden());
		g.setColor1(dg.getColor1());
		g.setColor2(dg.getColor2());
		g.setAplicaA(dg.getAplicaA());
		g.setRequiereExamen(dg.getRequiereExamen());
		g.setMesesMinimosMenor(dg.getMesesMinimosMenor());
		g.setMesesMinimosAdulto(dg.getMesesMinimosAdulto());
		g.setBloqueTemario(dg.getBloqueTemario());
		return g;
	}

	private static Grado porVinculo(Map<Long, Grado> porId, Long deporteGradoId) {
		return porId.values().stream()
				.filter(g -> g.getDeporteGrado() != null && deporteGradoId.equals(g.getDeporteGrado().getId()))
				.findFirst().orElse(null);
	}

	private List<Grado> gradosDelSistema(Long sistemaId) {
		return em.createQuery("SELECT g FROM Grado g WHERE g.sistemaGrados.id = :s ORDER BY g.orden, g.id", Grado.class)
				.setParameter("s", sistemaId).getResultList();
	}

	/** Inscripciones (activas o no) por grado (d583). */
	private Map<Long, Long> alumnosPorGrado(List<Grado> copias) {
		Map<Long, Long> porGrado = new HashMap<>();
		if (copias.isEmpty()) {
			return porGrado;
		}
		List<Long> ids = copias.stream().map(Grado::getId).toList();
		for (Object[] fila : em.createQuery("""
				SELECT ad.grado.id, COUNT(ad) FROM AlumnoDeporte ad WHERE ad.grado.id IN :ids GROUP BY ad.grado.id""",
				Object[].class).setParameter("ids", ids).getResultList()) {
			porGrado.put((Long) fila[0], (Long) fila[1]);
		}
		return porGrado;
	}

	/**
	 * Grados con productos enlazados en la escuela (d585): el grado apunta a su producto de examen o de recompensa, o
	 * algún producto apunta al grado (sea del tipo que sea: borrar el grado lo dejaría colgando).
	 */
	private Set<Long> conProductos(List<Grado> copias) {
		Set<Long> ids = new HashSet<>();
		if (copias.isEmpty()) {
			return ids;
		}
		for (Grado g : copias) {
			if (g.getProductoExamen() != null || g.getProductoRecompensa() != null) {
				ids.add(g.getId());
			}
		}
		List<Long> todos = copias.stream().map(Grado::getId).toList();
		ids.addAll(em.createQuery("SELECT DISTINCT p.grado.id FROM Producto p WHERE p.grado.id IN :ids", Long.class)
				.setParameter("ids", todos).getResultList());
		return ids;
	}

	private static LocalDateTime ahora() {
		return LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS);
	}
}
