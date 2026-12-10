package com.taemoi.project.services;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.taemoi.project.dtos.response.ConfiguracionDeportesDTOs;
import com.taemoi.project.entities.AuditoriaAccion;
import com.taemoi.project.entities.DeporteGrado;
import com.taemoi.project.entities.Disciplina;
import com.taemoi.project.entities.Grado;
import com.taemoi.project.repositories.GradoRepository;

import jakarta.persistence.EntityManager;

/**
 * Configuración de los deportes de la escuela (catálogo común de deportes, d576; estado 11 del boceto): por disciplina
 * activa, el nombre visible, el interruptor de rayas (solo con grados, como {@code /api/admin/configuracion/rallas}) y
 * los meses mínimos de cada grado, con los de la federación (los del catálogo) al lado. Los grados, su orden, sus
 * colores y {@code aplica_a} son de la plataforma: aquí solo se leen. Escuela activa por {@code @TenantId}.
 *
 * <p>Los meses son los que usan «Cumple tiempo» ({@link FiltroCumpleTiempo}) y el apto automático
 * ({@link AptoExamenPorTiempoService}): cambiarlos cambia quién cumple, que es lo esperado (d576). Un mes nulo es «sin
 * plazo definido» (nunca cumple), como hoy. «Restablecer los de la federación» es la pantalla copiando los valores
 * {@code federacion*} antes de guardar.
 */
@Service
public class ConfiguracionDeportesService {

	public static final String RUTA = "/api/admin/configuracion/deportes";
	public static final String MODULO_AUDITORIA = "deportes";
	public static final int MAX_MESES = 120;

	public static final String CONFIGURACION_VACIA = "No hay nada que guardar.";
	public static final String DEPORTE_AJENO = "Hay un deporte que la escuela no imparte.";
	public static final String DEPORTE_REPETIDO = "Hay deportes repetidos.";
	public static final String NOMBRE_OBLIGATORIO = "Indica el nombre visible de cada deporte.";
	public static final String NOMBRE_LARGO = "El nombre visible admite hasta 100 caracteres.";
	public static final String RALLAS_SIN_GRADOS = "Las rayas solo se pueden usar en deportes con grados.";
	public static final String GRADO_AJENO = "Hay un grado que no es de ese deporte.";
	public static final String GRADO_REPETIDO = "Hay grados repetidos.";
	public static final String MESES_FUERA = "Los meses van de 0 a " + MAX_MESES + ".";

	private final EntityManager em;
	private final GradoRepository grados;
	private final RegistroAccionesRallas registroRallas;
	private final AuditoriaService auditoria;

	public ConfiguracionDeportesService(EntityManager em, GradoRepository grados, RegistroAccionesRallas registroRallas,
			AuditoriaService auditoria) {
		this.em = em;
		this.grados = grados;
		this.registroRallas = registroRallas;
		this.auditoria = auditoria;
	}

	/** Las disciplinas activas de la escuela, por orden e id, con sus grados por orden. */
	@Transactional(readOnly = true)
	public List<ConfiguracionDeportesDTOs.Deporte> configuracion() {
		return activas().stream().map(this::aDto).toList();
	}

	/**
	 * Guarda lo indicado. Todo o nada: si algo no vale (lista vacía, deporte que no imparte o repetido, nombre vacío o de
	 * más de 100, rayas en un deporte sin grados, grado de otro deporte o repetido, meses fuera de 0..120, meses que no
	 * aplican al grado: {@link MesesQueAplican}, d591), 400 sin cambiar nada. Las disciplinas y grados que no vienen no cambian. Cada cambio real queda en el registro (solo ids y
	 * cuentas). Devuelve la configuración completa.
	 */
	@Transactional
	public List<ConfiguracionDeportesDTOs.Deporte> guardar(List<ConfiguracionDeportesDTOs.DeporteRequest> cambios) {
		if (cambios == null || cambios.isEmpty()) {
			throw new IllegalArgumentException(CONFIGURACION_VACIA);
		}
		Map<String, Disciplina> porCodigo = new LinkedHashMap<>();
		for (Disciplina d : activas()) {
			porCodigo.put(d.getCodigo(), d);
		}

		// 1. Validar todo antes de escribir nada.
		Set<String> vistos = new HashSet<>();
		Map<String, Map<Long, Grado>> gradosPorDisciplina = new HashMap<>();
		for (ConfiguracionDeportesDTOs.DeporteRequest cambio : cambios) {
			if (cambio == null || cambio.codigo() == null || !porCodigo.containsKey(cambio.codigo())) {
				throw new IllegalArgumentException(DEPORTE_AJENO);
			}
			if (!vistos.add(cambio.codigo())) {
				throw new IllegalArgumentException(DEPORTE_REPETIDO);
			}
			Disciplina disciplina = porCodigo.get(cambio.codigo());
			String nombre = cambio.nombreVisible() == null ? "" : cambio.nombreVisible().strip();
			if (nombre.isEmpty()) {
				throw new IllegalArgumentException(NOMBRE_OBLIGATORIO);
			}
			if (nombre.length() > 100) {
				throw new IllegalArgumentException(NOMBRE_LARGO);
			}
			boolean conGrados = disciplina.getSistemaGrados() != null;
			if (!conGrados && Boolean.TRUE.equals(cambio.rallasActivas())) {
				throw new IllegalArgumentException(RALLAS_SIN_GRADOS);
			}
			Map<Long, Grado> suyos = new HashMap<>();
			if (conGrados) {
				for (Grado g : grados.findBySistemaGradosIdOrderByOrdenAscIdAsc(disciplina.getSistemaGrados().getId())) {
					suyos.put(g.getId(), g);
				}
			}
			gradosPorDisciplina.put(cambio.codigo(), suyos);
			if (cambio.grados() != null) {
				Set<Long> gradosVistos = new HashSet<>();
				for (ConfiguracionDeportesDTOs.MesesRequest m : cambio.grados()) {
					if (m == null || m.id() == null || !suyos.containsKey(m.id())) {
						throw new IllegalArgumentException(GRADO_AJENO);
					}
					if (!gradosVistos.add(m.id())) {
						throw new IllegalArgumentException(GRADO_REPETIDO);
					}
					if (fuera(m.mesesMinimosMenor()) || fuera(m.mesesMinimosAdulto())) {
						throw new IllegalArgumentException(MESES_FUERA);
					}
					// d591: el aplica_a es el de la escuela (no cambia aquí); los heredados iguales se aceptan.
					Grado grado = suyos.get(m.id());
					MesesQueAplican.exigir(grado.getAplicaA(), m.mesesMinimosMenor(), m.mesesMinimosAdulto(),
							grado.getAplicaA(), grado.getMesesMinimosMenor(), grado.getMesesMinimosAdulto());
				}
			}
		}

		// 2. Escribir y registrar.
		for (ConfiguracionDeportesDTOs.DeporteRequest cambio : cambios) {
			Disciplina disciplina = porCodigo.get(cambio.codigo());
			String nombre = cambio.nombreVisible().strip();
			boolean nombreCambiado = !nombre.equals(disciplina.getNombre());
			if (nombreCambiado) {
				disciplina.setNombre(nombre);
			}
			int mesesCambiados = 0;
			if (cambio.grados() != null) {
				Map<Long, Grado> suyos = gradosPorDisciplina.get(cambio.codigo());
				for (ConfiguracionDeportesDTOs.MesesRequest m : cambio.grados()) {
					Grado grado = suyos.get(m.id());
					if (!Objects.equals(grado.getMesesMinimosMenor(), m.mesesMinimosMenor())
							|| !Objects.equals(grado.getMesesMinimosAdulto(), m.mesesMinimosAdulto())) {
						grado.setMesesMinimosMenor(m.mesesMinimosMenor());
						grado.setMesesMinimosAdulto(m.mesesMinimosAdulto());
						mesesCambiados++;
					}
				}
			}
			if (nombreCambiado || mesesCambiados > 0) {
				auditoria.registrarAccesoSensible(AuditoriaAccion.UPDATE, MODULO_AUDITORIA, RUTA, disciplina.getId(),
						"DEPORTES CONFIGURADOS disciplina=#" + disciplina.getId() + " nombre=" + (nombreCambiado ? "SI" : "NO")
								+ " gradosConMesesCambiados=" + mesesCambiados);
			}
			if (cambio.rallasActivas() != null && disciplina.getSistemaGrados() != null) {
				boolean antes = Boolean.TRUE.equals(disciplina.getRallasActivas());
				boolean despues = cambio.rallasActivas();
				if (antes != despues) {
					disciplina.setRallasActivas(despues);
					Map<String, Object> valores = new LinkedHashMap<>();
					valores.put("disciplina", disciplina.getId());
					registroRallas.registrar(despues ? RegistroAccionesRallas.Accion.ACTIVADAS
							: RegistroAccionesRallas.Accion.DESACTIVADAS, RUTA, valores);
				}
			}
		}
		em.flush();
		return configuracion();
	}

	private static boolean fuera(Integer meses) {
		return meses != null && (meses < 0 || meses > MAX_MESES);
	}

	private List<Disciplina> activas() {
		return new ArrayList<>(em.createQuery("""
				SELECT d FROM Disciplina d LEFT JOIN FETCH d.deporte WHERE d.activa = TRUE ORDER BY d.orden, d.id""",
				Disciplina.class).getResultList());
	}

	private ConfiguracionDeportesDTOs.Deporte aDto(Disciplina d) {
		boolean conGrados = d.getSistemaGrados() != null;
		List<ConfiguracionDeportesDTOs.Grado> suyos = conGrados
				? grados.findBySistemaGradosIdOrderByOrdenAscIdAsc(d.getSistemaGrados().getId()).stream()
						.map(ConfiguracionDeportesService::aDto).toList()
				: List.of();
		return new ConfiguracionDeportesDTOs.Deporte(d.getCodigo(), d.getDeporte() == null ? null : d.getDeporte().getNombre(),
				d.getNombre(), conGrados, Boolean.TRUE.equals(d.getRallasActivas()), suyos);
	}

	private static ConfiguracionDeportesDTOs.Grado aDto(Grado g) {
		DeporteGrado molde = g.getDeporteGrado();
		return new ConfiguracionDeportesDTOs.Grado(g.getId(), g.getCodigo(), g.getNombre(), g.getOrden(), g.getColor1(),
				g.getColor2(), g.getAplicaA(), g.getMesesMinimosMenor(), g.getMesesMinimosAdulto(),
				molde == null ? null : molde.getMesesMinimosMenor(), molde == null ? null : molde.getMesesMinimosAdulto());
	}
}
