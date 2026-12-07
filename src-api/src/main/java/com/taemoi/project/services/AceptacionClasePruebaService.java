package com.taemoi.project.services;

import java.time.Clock;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Objects;
import java.util.function.Consumer;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.taemoi.project.entities.AceptacionClasePrueba;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.AceptacionClasePruebaRepository;

/**
 * Asunción de responsabilidad de la clase de prueba gratis (decisión del propietario): se guarda al pedir la clase, en
 * la escuela activa de la petición, y se borra sola a los {@value #AÑOS_CONSERVACION} años
 * ({@code AceptacionClasePruebaPurgaJob}, en todas las escuelas). Sin DNI. La hora la pone el servidor (reloj de la
 * aplicación, Europe/Madrid). El correo a la escuela sale tras el commit ({@link #registrarYAvisar}).
 */
@Service
public class AceptacionClasePruebaService {

	/** Versión vigente del texto de responsabilidad; la petición debe traer esta. */
	public static final int VERSION_TEXTO_VIGENTE = 1;

	/** Años que se conserva cada aceptación. */
	public static final int AÑOS_CONSERVACION = 5;

	/**
	 * Lo aceptado, ya validado y limpio.
	 *
	 * @param quien  valor JSON ({@code yo} o {@code peque})
	 * @param clase  valor JSON de la clase
	 */
	public record NuevaAceptacion(String nombre, String contacto, String quien, String participante, Integer edad,
			String clase, int versionTexto) {
	}

	/**
	 * Aceptación guardada.
	 *
	 * @param numero     id de la fila
	 * @param aceptadaEn hora del servidor al aceptarla, con el desfase de ese instante (Europe/Madrid), sin fracciones;
	 *                   su hora local es la de la fila. Lleva el desfase tomado al aceptar porque la columna es local y,
	 *                   en la hora repetida de octubre, la hora local sola no dice cuál de las dos pasadas era.
	 */
	public record Aceptacion(long numero, OffsetDateTime aceptadaEn) {
	}

	private static final Logger logger = LoggerFactory.getLogger(AceptacionClasePruebaService.class);

	private final AceptacionClasePruebaRepository repositorio;
	private final Clock reloj;

	public AceptacionClasePruebaService(AceptacionClasePruebaRepository repositorio, Clock reloj) {
		this.repositorio = repositorio;
		this.reloj = reloj;
	}

	/**
	 * Guarda la aceptación en la escuela activa y ejecuta el aviso (el correo a la escuela) SOLO DESPUÉS DEL COMMIT: si
	 * la transacción se deshace, no sale nada (la escuela nunca recibe un N.º que no existe). La aceptación se guarda
	 * siempre: si el aviso falla (envío o cola del ejecutor llena), se apunta en el log sin datos personales y no cambia
	 * nada; quien la pidió ya tiene su número. El envío en sí sigue siendo asíncrono ({@code EmailService}).
	 */
	@Transactional
	public Aceptacion registrarYAvisar(NuevaAceptacion datos, Consumer<Aceptacion> aviso) {
		// DATETIME sin fracciones: se trunca aquí para que la respuesta y el correo digan lo mismo que la fila. El
		// desfase se toma ahora, con el instante: la columna guarda solo la hora local.
		OffsetDateTime ahora = OffsetDateTime.now(reloj).truncatedTo(ChronoUnit.SECONDS);
		AceptacionClasePrueba guardada = repositorio.saveAndFlush(new AceptacionClasePrueba(datos.nombre(),
				datos.contacto(), datos.quien(), datos.participante(), datos.edad(), datos.clase(),
				datos.versionTexto(), ahora.toLocalDateTime()));
		Aceptacion aceptacion = new Aceptacion(guardada.getId(), ahora);
		Runnable avisar = () -> avisarSinFallar(aviso, aceptacion);
		if (TransactionSynchronizationManager.isSynchronizationActive()) {
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCommit() {
					avisar.run();
				}
			});
		} else {
			// Sin transacción (no debería pasar: el método es transaccional), la fila ya está confirmada.
			avisar.run();
		}
		return aceptacion;
	}

	private static void avisarSinFallar(Consumer<Aceptacion> aviso, Aceptacion aceptacion) {
		try {
			aviso.accept(aceptacion);
		} catch (RuntimeException e) {
			// Sin el mensaje: puede citar el destinatario o lo que escribió el visitante.
			logger.error("Aviso de la aceptacion de clase de prueba {} no enviado: {}", aceptacion.numero(),
					e.getClass().getSimpleName());
		}
	}

	/**
	 * Borra las aceptaciones de la escuela activa con más de {@value #AÑOS_CONSERVACION} años: las aceptadas antes de
	 * ahora menos cinco años. Solo mira la fecha.
	 *
	 * @return filas borradas
	 */
	@Transactional
	public int borrarCaducadas() {
		Long organizacionId = Objects.requireNonNull(TenantContext.get(), "No hay escuela activa para el borrado");
		LocalDateTime limite = LocalDateTime.now(reloj).minusYears(AÑOS_CONSERVACION);
		return repositorio.borrarAceptadasAntesDe(organizacionId, limite);
	}
}
