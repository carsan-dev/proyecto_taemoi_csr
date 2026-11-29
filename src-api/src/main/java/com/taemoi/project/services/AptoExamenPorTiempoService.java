package com.taemoi.project.services;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.springframework.stereotype.Service;

import com.taemoi.project.entities.ReglaRallas;
import com.taemoi.project.organizacion.TransaccionEnEscuela;
import com.taemoi.project.repositories.AlumnoDeporteRepository;
import com.taemoi.project.repositories.AlumnoDeporteRepository.CandidataAptoPorTiempo;

/**
 * «Apto por tiempo» (tarea nocturna, {@code AptoExamenPorTiempoJob}): pone apto para examen las inscripciones activas
 * de una escuela que ya cumplen los meses de su grado y aún no son aptas, salvo en PUM y DAN (ahí lo pone siempre una
 * persona) y, si la disciplina usa las rallas y el grado las lleva, solo con las 10 medias (decisión del 29/11). Solo
 * AÑADE apto: nunca lo quita, así que el puesto a mano o por rallas se respeta. Si una persona lo quitó (interruptor a
 * no o bajar desde las 10 medias, V32_11 {@code apto_quitado_a_mano}), no se vuelve a poner hasta el siguiente cambio de
 * grado, aunque cumpla los meses.
 *
 * <p>Regla: la de {@code AlumnoDeporteServiceImpl#esAptoParaExamen}. Disciplina con progresión, grado y fecha de grado,
 * menor o adulto por {@link CatalogoDisciplinasService#esMenorPorAnioNatural} y meses de
 * {@link ProgresionGradosService#obtenerMesesRequeridos}, comparados con {@link PlazoGrado#cumplido}, y además
 * {@link ReglaRallas#permiteAptoAutomatico}.
 *
 * <p>Lectura: una consulta con las candidatas y, dentro de la misma transacción de solo lectura, cada pregunta al
 * catálogo se hace una vez por valor distinto (disciplina; disciplina y fecha de nacimiento; disciplina, grado y grupo
 * de edad), no una por inscripción. Escritura: un {@code UPDATE} condicional por inscripción, cada uno en su propia
 * transacción corta ({@link AlumnoDeporteRepository#marcarAptoPorTiempo}), que no hace nada si el grado, la fecha de
 * grado o el apto cambiaron, si alguien quitó el apto a mano o si la regla de rallas, PUM y DAN ya no lo permite, entre
 * medias. Sin auditoría ni avisos: el recuento lo registra la tarea.
 */
@Service
public class AptoExamenPorTiempoService {

	/** Inscripciones revisadas (activas, no aptas, con grado y fecha) y cuántas pasaron a apto en esta pasada. */
	public record Resultado(int candidatas, int marcadas) {
	}

	private record AMarcar(Long id, Long gradoId, LocalDate fechaGrado) {
	}

	private record ClaveEdad(String disciplina, Date fechaNacimiento) {
	}

	private record ClaveMeses(String disciplina, String codigoGrado, boolean esMenor) {
	}

	private final AlumnoDeporteRepository inscripciones;
	private final CatalogoDisciplinasService catalogo;
	private final ProgresionGradosService progresion;
	private final TransaccionEnEscuela transacciones;

	public AptoExamenPorTiempoService(AlumnoDeporteRepository inscripciones, CatalogoDisciplinasService catalogo,
			ProgresionGradosService progresion, TransaccionEnEscuela transacciones) {
		this.inscripciones = inscripciones;
		this.catalogo = catalogo;
		this.progresion = progresion;
		this.transacciones = transacciones;
	}

	/**
	 * Una pasada sobre la escuela {@code organizacionId} (explícita: lectura y escritura van con ella, sea cual sea la
	 * del hilo). No debe llamarse dentro de una transacción ajena: cada parte abre la suya.
	 */
	public Resultado marcarAptosPorTiempo(Long organizacionId) {
		Objects.requireNonNull(organizacionId, "organizacionId");
		LocalDate hoy = LocalDate.now();
		int[] candidatas = new int[1];
		List<AMarcar> aMarcar = transacciones.leer(organizacionId, () -> {
			List<CandidataAptoPorTiempo> leidas = inscripciones.buscarCandidatasAptoPorTiempo();
			candidatas[0] = leidas.size();
			return queCumplen(leidas, hoy);
		});
		int marcadas = 0;
		for (AMarcar m : aMarcar) {
			marcadas += transacciones.escribir(organizacionId,
					() -> inscripciones.marcarAptoPorTiempo(m.id(), organizacionId, m.gradoId(), m.fechaGrado()));
		}
		return new Resultado(candidatas[0], marcadas);
	}

	private List<AMarcar> queCumplen(List<CandidataAptoPorTiempo> leidas, LocalDate hoy) {
		Map<String, Boolean> conProgresion = new HashMap<>();
		Map<ClaveEdad, Boolean> menores = new HashMap<>();
		Map<ClaveMeses, Long> meses = new HashMap<>();
		List<AMarcar> cumplen = new ArrayList<>();
		for (CandidataAptoPorTiempo c : leidas) {
			String disciplina = c.getDisciplina();
			// Mismo orden que esAptoParaExamen: sin grados, nunca; grado y fecha ya vienen no nulos de la consulta.
			if (!conProgresion.computeIfAbsent(disciplina, progresion::tieneProgresion)) {
				continue;
			}
			LocalDate fechaGrado = PlazoGrado.comoLocalDate(c.getFechaGrado());
			boolean esMenor = menores.computeIfAbsent(new ClaveEdad(disciplina, c.getFechaNacimiento()),
					k -> catalogo.esMenorPorAnioNatural(k.fechaNacimiento(), k.disciplina()));
			long mesesRequeridos = meses.computeIfAbsent(new ClaveMeses(disciplina, c.getCodigoGrado(), esMenor),
					k -> progresion.obtenerMesesRequeridos(k.disciplina(), k.codigoGrado(), k.esMenor()));
			// Además del tiempo, la regla del apto automático (decisión del 29/11): nunca en PUM ni DAN y, con rallas,
			// solo con las 10 medias. La misma que esAptoParaExamen; la guarda del UPDATE la vuelve a comprobar.
			if (PlazoGrado.cumplido(fechaGrado, mesesRequeridos, hoy)
					&& ReglaRallas.permiteAptoAutomatico(c.getRallasActivas(), c.getCodigoGrado(), c.getMediasRallas())) {
				cumplen.add(new AMarcar(c.getId(), c.getGradoId(), fechaGrado));
			}
		}
		return cumplen;
	}
}
