package com.taemoi.project.plataforma.deportes;

import java.time.LocalDateTime;
import java.util.List;

import com.taemoi.project.entities.AplicaGrado;

/**
 * Contrato de la API de plataforma del catálogo común de deportes (docs/multi-escuela/fase4-catalogo-deportes-plan.md
 * §3.3 y §8 PR-B; boceto aprobado, estados 2-10). Sin datos personales: escuelas por id y nombre, recuentos y valores del
 * catálogo.
 */
public final class DeportesDTOs {

	private DeportesDTOs() {
	}

	// ------------------------------------------------------------------ molde (estados 2-5)

	/** Una escuela que imparte un deporte (para «Lo imparten»). */
	public record EscuelaRef(Long id, String nombre) {
	}

	/** Fila de la lista del catálogo (estado 2). {@code grados}: los vigentes del molde. */
	public record DeporteResumen(Long id, String codigo, String nombre, boolean tieneGrados, int grados,
			boolean activo, int orden, List<EscuelaRef> escuelas) {
	}

	/** Grado vigente del molde en la ficha (estados 3-5). */
	public record GradoMolde(Long id, String codigo, String nombre, Integer orden, String color1, String color2,
			AplicaGrado aplicaA, boolean requiereExamen, Integer mesesMinimosMenor, Integer mesesMinimosAdulto) {
	}

	/** Ficha de un deporte del molde (estados 3-5), con sus grados vigentes en orden y las escuelas que lo imparten. */
	public record FichaDeporte(Long id, String codigo, String nombre, boolean tieneGrados, Integer edadAdulto,
			boolean permiteCompeticion, boolean requiereLicencia, boolean activo, LocalDateTime actualizadoEn,
			List<GradoMolde> grados, List<EscuelaRef> escuelas) {
	}

	/**
	 * Cuerpo de {@code POST} y {@code PUT /api/plataforma/deportes…}: la ficha entera (todo o nada). {@code grados}, en el
	 * orden deseado; un grado con {@code id} es uno vigente del molde, sin {@code id} es nuevo; uno vigente que no viene se
	 * quita (retirado si alguna escuela lo tiene copiado; si no, borrado). {@code requiereExamen} nulo: el que tenía (o
	 * sí, si es nuevo).
	 */
	public record FichaDeporteRequest(String nombre, Boolean tieneGrados, Integer edadAdulto,
			Boolean permiteCompeticion, Boolean requiereLicencia, List<GradoMoldeRequest> grados) {
	}

	public record GradoMoldeRequest(Long id, String nombre, String color1, String color2, AplicaGrado aplicaA,
			Boolean requiereExamen, Integer mesesMinimosMenor, Integer mesesMinimosAdulto) {
	}

	// ------------------------------------------------------------------ escuelas (estados 6-10)

	/** Estado de los grados de una disciplina frente al molde. */
	public enum EstadoGrados {
		/** Sus grados coinciden con el catálogo. */
		AL_DIA,
		/** Hay al menos un cambio (aplicable o no). */
		HAY_CAMBIOS,
		/** El deporte no tiene grados. */
		SIN_GRADOS
	}

	/** Recuento de cambios para la tarjeta («1 grado nuevo, 1 color cambiado y 1 grado quitado»). */
	public record ResumenCambios(int nuevos, int nombres, int ordenes, int colores, int aplicaA, int requiereExamen,
			int quitados, int noAplicables) {

		public static final ResumenCambios NINGUNO = new ResumenCambios(0, 0, 0, 0, 0, 0, 0, 0);

		public int total() {
			return nuevos + nombres + ordenes + colores + aplicaA + requiereExamen + quitados;
		}
	}

	/** Deporte que la escuela imparte (tarjeta del estado 7). */
	public record DeporteDeEscuela(Long deporteId, String codigo, String nombre, String nombreVisible,
			boolean tieneGrados, long alumnosActivos, long grupos, int grados, EstadoGrados estado, ResumenCambios cambios,
			LocalDateTime gradosSincronizadosEn) {
	}

	/** Deporte del catálogo que la escuela no imparte (sección «No imparte» del estado 7). */
	public record DeporteDisponible(Long deporteId, String codigo, String nombre, boolean tieneGrados, int grados) {
	}

	/** {@code GET /api/plataforma/escuelas/{organizacionId}/deportes} (estado 7). */
	public record DeportesDeEscuela(Long organizacionId, String nombre, List<DeporteDeEscuela> imparte,
			List<DeporteDisponible> noImparte) {
	}

	/** Deporte de una escuela en el resumen (estado 6). */
	public record DeporteEnResumen(Long deporteId, String codigo, String nombre, EstadoGrados estado) {
	}

	/** Fila del resumen de escuelas (estado 6): qué imparte y en cuántos hay cambios. */
	public record EscuelaConDeportes(Long organizacionId, String nombre, List<DeporteEnResumen> deportes,
			int deportesConCambios) {
	}

	// ------------------------------------------------------------------ revisar y aplicar (estado 10)

	public enum TipoCambio {
		NUEVO, CAMBIADO, QUITADO
	}

	/** Un campo distinto entre el molde y la copia: {@code nombre}, {@code orden}, {@code color1}, {@code color2}, {@code aplicaA} o {@code requiereExamen}. */
	public record CampoCambiado(String campo, String antes, String despues) {
	}

	/**
	 * Un cambio de un grado. {@code despuesDe}: en un grado nuevo, el nombre del grado vigente del molde que lo precede
	 * (null si va el primero). {@code alumnos} y {@code conProductos}: en un grado quitado, los alumnos con ese grado
	 * (activos o no, d583) y si tiene productos enlazados en la escuela (d585). {@code seAplica}: si «Aplicar» lo aplica;
	 * si no, {@code motivo} dice por qué.
	 */
	public record CambioGrado(TipoCambio tipo, Long deporteGradoId, Long gradoId, String codigo, String nombre,
			String despuesDe, List<CampoCambiado> campos, long alumnos, boolean conProductos, boolean seAplica,
			String motivo) {
	}

	/** {@code GET …/deportes/{deporteId}/cambios}. */
	public record CambiosDeDeporte(Long deporteId, String nombre, LocalDateTime gradosSincronizadosEn,
			List<CambioGrado> cambios) {
	}

	/** {@code POST …/deportes/{deporteId}/cambios}: qué se aplicó y qué no. */
	public record ResultadoSincronizacion(Long deporteId, LocalDateTime gradosSincronizadosEn,
			List<CambioGrado> aplicados, List<CambioGrado> noAplicados) {
	}
}
