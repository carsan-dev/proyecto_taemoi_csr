package com.taemoi.project.services;

import java.time.LocalDateTime;
import java.util.Objects;
import java.util.Optional;

import org.springframework.stereotype.Service;

import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.entities.AscensoGrado;
import com.taemoi.project.entities.Grado;
import com.taemoi.project.repositories.AlumnoDeporteRepository;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.AscensoGradoRepository;
import com.taemoi.project.repositories.GradoRepository;

/**
 * Guarda las subidas de grado para celebrarlas en el área de familias ({@code ascenso_grado}, V32_22). Lo usa el único
 * punto que cambia el grado de una inscripción que ya existe, {@code AlumnoDeporteServiceImpl#actualizarGradoPorCodigo},
 * en su misma transacción: si el cambio se deshace, la subida también.
 *
 * <p><b>Subida</b>: pasar de un grado a otro de {@code orden} mayor en el mismo sistema de grados. No importa el grupo de
 * edad ({@code aplica_a}): cuentan los medios cinturones de menores, pasar de uno de ellos al siguiente de adulto y de PUM
 * a DAN en taekwondo, porque los DAN van después. No lo son bajar, repetir el mismo grado ni tener grado por primera vez;
 * las altas, las preinscripciones y la importación no pasan por aquí.
 *
 * <p><b>Corrección</b>: si se baja a un grado intermedio de la última subida (de A a C, corregido a B), esa subida pasa a
 * ser de A a B. Solo si es de los últimos {@value #DIAS_PARA_CORREGIR} días: bajar a alguien meses después no es corregir
 * aquella subida. Las demás bajadas no tocan nada: al leer solo vale una subida hasta el grado actual.
 *
 * <p>Bloqueos: la inscripción va primero y, solo si está inactiva, después el alumno; es el orden común (cargos →
 * inscripciones en convocatorias → cobros → disciplinas → alumno). La fila de la subida va siempre al final.
 */
@Service
public class AscensosDeGrado {

	static final int DIAS_PARA_CORREGIR = 30;

	private final AscensoGradoRepository ascensos;
	private final AlumnoDeporteRepository alumnoDeportes;
	private final AlumnoRepository alumnos;
	private final GradoRepository grados;

	public AscensosDeGrado(AscensoGradoRepository ascensos, AlumnoDeporteRepository alumnoDeportes,
			AlumnoRepository alumnos, GradoRepository grados) {
		this.ascensos = ascensos;
		this.alumnoDeportes = alumnoDeportes;
		this.alumnos = alumnos;
		this.grados = grados;
	}

	/**
	 * Bloquea la inscripción antes de cambiarle el grado y devuelve el que tiene confirmado: la entidad de la sesión puede
	 * ser anterior a otro cambio. Así la misma subida dos veces a la vez se guarda una sola. Vacío si ya no existe.
	 */
	public Optional<AlumnoDeporteRepository.GradoConfirmado> bloquear(Long alumnoDeporteId) {
		return alumnoDeportes.bloquearYLeerGrado(alumnoDeporteId);
	}

	/** Después de escribir el grado nuevo: el {@code INSERT} bloquea la inscripción, que ya es de esta transacción. */
	public void alCambiar(AlumnoDeporte inscripcion, AlumnoDeporteRepository.GradoConfirmado antes, Grado nuevo) {
		Grado anterior = antes.getGradoId() == null ? null : grados.findById(antes.getGradoId()).orElse(null);
		if (!comparables(anterior, nuevo)) {
			return;
		}
		if (nuevo.getOrden() > anterior.getOrden()) {
			if (!esDeAnonimizado(inscripcion, antes)) {
				ascensos.save(new AscensoGrado(inscripcion.getId(), anterior.getId(), nuevo.getId(), LocalDateTime.now()));
			}
		} else if (nuevo.getOrden() < anterior.getOrden()) {
			ascensos.ultimoDe(inscripcion.getId()).filter(ultimo -> seCorrige(nuevo.getOrden(), ultimo))
					.ifPresent(ultimo -> ascensos.corregirGradoNuevo(ultimo.getId(), nuevo.getId()));
		}
	}

	private static boolean comparables(Grado anterior, Grado nuevo) {
		return anterior != null && nuevo != null && anterior.getOrden() != null && nuevo.getOrden() != null
				&& anterior.getSistemaGrados() != null && nuevo.getSistemaGrados() != null
				&& Objects.equals(anterior.getSistemaGrados().getId(), nuevo.getSistemaGrados().getId());
	}

	private static boolean seCorrige(int orden, AscensoGradoRepository.UltimoAscenso ultimo) {
		return ultimo.getMomento().isAfter(LocalDateTime.now().minusDays(DIAS_PARA_CORREGIR))
				&& ultimo.getOrdenAnterior() != null && ultimo.getOrdenNuevo() != null && ultimo.getOrdenAnterior() < orden
				&& orden < ultimo.getOrdenNuevo();
	}

	/**
	 * Anonimizar borra las subidas del alumno: una que estaba en marcha no puede volver a dejarle una. Anonimizar también
	 * deja inactivas todas sus inscripciones, así que con la inscripción activa y bloqueada no hace falta mirar la ficha.
	 */
	private boolean esDeAnonimizado(AlumnoDeporte inscripcion, AlumnoDeporteRepository.GradoConfirmado antes) {
		return !Boolean.TRUE.equals(antes.getActivo()) && alumnos.bloquearEstadoDeSede(inscripcion.getAlumno().getId())
				.map(estado -> estado.getAnonimizadoEn() != null).orElse(true);
	}
}
