package com.taemoi.project.jobs;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.taemoi.project.organizacion.EjecutorPorOrganizacion;
import com.taemoi.project.services.AceptacionClasePruebaService;

/**
 * Cada noche borra las aceptaciones de responsabilidad de la clase de prueba con más de cinco años
 * ({@link AceptacionClasePruebaService#borrarCaducadas()}), escuela por escuela y en TODAS, también las desactivadas: una
 * escuela desactivada con dominio sigue recibiendo solicitudes ({@code ResolutorEscuelaPorHost} no mira si está activa)
 * y sus aceptaciones también caducan. En el log, solo la escuela y cuántas se borraron: ningún dato personal.
 *
 * <p>Hora de Madrid fija, a las 03:45: libre de las otras tareas nocturnas (apto por tiempo a las 02:30, retención de la
 * auditoría a las 03:15).
 */
@Component
public class AceptacionClasePruebaPurgaJob {

	private static final Logger logger = LoggerFactory.getLogger(AceptacionClasePruebaPurgaJob.class);

	private final AceptacionClasePruebaService servicio;
	private final EjecutorPorOrganizacion ejecutorPorOrganizacion;

	public AceptacionClasePruebaPurgaJob(AceptacionClasePruebaService servicio,
			EjecutorPorOrganizacion ejecutorPorOrganizacion) {
		this.servicio = servicio;
		this.ejecutorPorOrganizacion = ejecutorPorOrganizacion;
	}

	/** Una pasada por cada organización, activa o no, con su organización fijada. */
	@Scheduled(cron = "${clase-prueba.aceptacion.purga-cron:0 45 3 * * *}", zone = "Europe/Madrid")
	public void ejecutarPurga() {
		ejecutorPorOrganizacion.paraCadaOrganizacion("purga-aceptacion-clase-prueba", this::purgarOrganizacion);
	}

	/** La pasada de una organización (la activa del hilo), con el recuento en el log. */
	public void purgarOrganizacion(Long organizacionId) {
		int borradas = servicio.borrarCaducadas();
		logger.info("Purga de aceptaciones de clase de prueba finalizada. Organizacion: {}. Borradas: {}",
				organizacionId, borradas);
	}
}
