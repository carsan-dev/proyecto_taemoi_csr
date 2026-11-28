package com.taemoi.project.jobs;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.taemoi.project.organizacion.EjecutorPorOrganizacion;
import com.taemoi.project.services.AptoExamenPorTiempoService;

/**
 * Cada noche, apto para examen a quien ya cumple los meses de su grado ({@link AptoExamenPorTiempoService}): solo
 * añade apto, nunca lo quita. Sin esto, el apto solo se calculaba al cambiar el grado o la fecha de grado (y entonces
 * salía siempre que no), así que nadie pasaba a apto por tiempo.
 *
 * <p>Hora de Madrid fija (los meses se cuentan por días naturales); a las 02:30 la fecha es la misma en Madrid y en UTC.
 */
@Component
public class AptoExamenPorTiempoJob {

	private static final Logger logger = LoggerFactory.getLogger(AptoExamenPorTiempoJob.class);

	private final AptoExamenPorTiempoService servicio;
	private final EjecutorPorOrganizacion ejecutorPorOrganizacion;

	public AptoExamenPorTiempoJob(AptoExamenPorTiempoService servicio, EjecutorPorOrganizacion ejecutorPorOrganizacion) {
		this.servicio = servicio;
		this.ejecutorPorOrganizacion = ejecutorPorOrganizacion;
	}

	/** Una pasada por cada organización activa, con su organización fijada. */
	@Scheduled(cron = "${examen.apto.recalculo-cron:0 30 2 * * *}", zone = "Europe/Madrid")
	public void ejecutarRecalculoApto() {
		ejecutorPorOrganizacion.paraCadaOrganizacionActiva("apto-examen-por-tiempo", this::recalcularOrganizacion);
	}

	/** La pasada de una organización, con el recuento en el log. */
	public void recalcularOrganizacion(Long organizacionId) {
		AptoExamenPorTiempoService.Resultado resultado = servicio.marcarAptosPorTiempo(organizacionId);
		logger.info("Apto por tiempo finalizado. Organizacion: {}. Candidatas: {}. Marcadas aptas: {}", organizacionId,
				resultado.candidatas(), resultado.marcadas());
	}
}
