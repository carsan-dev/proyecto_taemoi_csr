package com.taemoi.project.services;

import java.time.Clock;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Objects;
import java.util.function.Consumer;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.taemoi.project.entities.AceptacionClasePrueba;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.AceptacionClasePruebaRepository;

/**
 * Asunción de responsabilidad de la clase de prueba gratis (decisión del propietario): se guarda al pedir la clase, en
 * la escuela activa de la petición, y se borra sola a los {@value #AÑOS_CONSERVACION} años
 * ({@code AceptacionClasePruebaPurgaJob}). Sin DNI. La hora la pone el servidor (reloj de la aplicación, Europe/Madrid).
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
	 * @param aceptadaEn hora local de la escuela (Europe/Madrid), sin fracciones
	 */
	public record Aceptacion(long numero, LocalDateTime aceptadaEn) {
	}

	private final AceptacionClasePruebaRepository repositorio;
	private final Clock reloj;

	public AceptacionClasePruebaService(AceptacionClasePruebaRepository repositorio, Clock reloj) {
		this.repositorio = repositorio;
		this.reloj = reloj;
	}

	/**
	 * Guarda la aceptación en la escuela activa y, en la misma transacción, ejecuta el aviso (el correo a la escuela).
	 * Si el aviso falla, la transacción se deshace: no queda la aceptación guardada.
	 */
	@Transactional
	public Aceptacion registrarYAvisar(NuevaAceptacion datos, Consumer<Aceptacion> aviso) {
		// DATETIME sin fracciones: se trunca aquí para que la respuesta y el correo digan lo mismo que la fila.
		LocalDateTime ahora = LocalDateTime.now(reloj).truncatedTo(ChronoUnit.SECONDS);
		AceptacionClasePrueba guardada = repositorio.saveAndFlush(new AceptacionClasePrueba(datos.nombre(),
				datos.contacto(), datos.quien(), datos.participante(), datos.edad(), datos.clase(),
				datos.versionTexto(), ahora));
		Aceptacion aceptacion = new Aceptacion(guardada.getId(), guardada.getAceptadaEn());
		aviso.accept(aceptacion);
		return aceptacion;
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
