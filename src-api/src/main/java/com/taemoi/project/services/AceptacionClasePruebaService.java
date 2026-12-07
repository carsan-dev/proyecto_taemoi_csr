package com.taemoi.project.services;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.taemoi.project.config.ValidacionRelojConfig;
import com.taemoi.project.dtos.response.AceptacionClasePruebaPanelResponse;
import com.taemoi.project.entities.AceptacionClasePrueba;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.AceptacionClasePruebaRepository;

import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Predicate;

/**
 * Asunción de responsabilidad de la clase de prueba gratis (decisión del propietario): se guarda al pedir la clase, en
 * la escuela activa de la petición, y se borra sola a los {@value #AÑOS_CONSERVACION} años
 * ({@code AceptacionClasePruebaPurgaJob}). Sin DNI. La hora la pone el servidor (reloj de la aplicación, Europe/Madrid).
 * El panel las lista con {@link #listar} (solo lectura).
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
	 * Aceptaciones de la escuela activa para el panel, de la más reciente a la más antigua ({@code aceptada_en} y, a
	 * igualdad, {@code id}, descendentes). La escuela la pone el filtro de Hibernate de {@code EntidadOrganizacion}
	 * (Criteria): sin escuela activa, falla. Página y tamaño como el registro de acciones: {@code page} desde 1 (menor,
	 * la primera), {@code size} por defecto {@value #TAMANO_POR_DEFECTO} y entre 1 y {@value #TAMANO_MAXIMO}.
	 *
	 * <p>Búsqueda ({@code texto}, recortado; en blanco, sin búsqueda), sin tildes ni mayúsculas por la collation de la
	 * tabla ({@code utf8mb4_0900_ai_ci}):
	 * <ul>
	 * <li>sin un prefijo «N.º», «Nº», «N.» o «N» y sin espacios, de 1 a 4 cifras: SOLO el N.º (el id);</li>
	 * <li>si no, contiene el texto en el nombre, el participante o el contacto ({@code %}, {@code _} y {@code !} se
	 * buscan tal cual); y si sin espacios son 5 cifras o más, también el contacto sin espacios (el teléfono).</li>
	 * </ul>
	 * {@code desde} y {@code hasta}: días de Europe/Madrid, los dos incluidos; {@code aceptada_en} ya es la hora local de
	 * Madrid, así que el día va de las 00:00 a las 00:00 del siguiente, también el del cambio de hora.
	 *
	 * @param desde no posterior a {@code hasta} (lo comprueba el controlador)
	 */
	@Transactional(readOnly = true)
	public Page<AceptacionClasePruebaPanelResponse> listar(String texto, LocalDate desde, LocalDate hasta,
			Integer page, Integer size) {
		int pagina = page == null || page < 1 ? 1 : page;
		int tamano = size == null ? TAMANO_POR_DEFECTO : Math.max(1, Math.min(size, TAMANO_MAXIMO));
		Pageable pageable = PageRequest.of(pagina - 1, tamano,
				Sort.by(Sort.Order.desc("aceptadaEn"), Sort.Order.desc("id")));
		Specification<AceptacionClasePrueba> filtro = Specification.<AceptacionClasePrueba>unrestricted()
				.and(desde(desde))
				.and(hasta(hasta))
				.and(busqueda(texto));
		return repositorio.findAll(filtro, pageable).map(AceptacionClasePruebaService::aPanel);
	}

	/** Tamaño de página por defecto y máximo (los del registro de acciones). */
	static final int TAMANO_POR_DEFECTO = 25;
	static final int TAMANO_MAXIMO = 200;

	/** Sin espacios: un prefijo opcional «N», «N.», «Nº», «N.º» (también «n.º», «N°») y de 1 a 4 cifras. */
	private static final Pattern NUMERO = Pattern.compile("^(?:[Nn]\\.?[º°]?\\.?)?(\\d{1,4})$");
	private static final Pattern CIFRAS_TELEFONO = Pattern.compile("^\\d{5,}$");
	private static final Pattern ESPACIOS = Pattern.compile("[\\s\\u00A0]+");
	private static final char ESCAPE_LIKE = '!';

	private static Specification<AceptacionClasePrueba> desde(LocalDate desde) {
		if (desde == null) {
			return null;
		}
		LocalDateTime inicio = desde.atStartOfDay();
		return (root, query, cb) -> cb.greaterThanOrEqualTo(root.get("aceptadaEn"), inicio);
	}

	private static Specification<AceptacionClasePrueba> hasta(LocalDate hasta) {
		if (hasta == null) {
			return null;
		}
		LocalDateTime finExclusivo = hasta.plusDays(1).atStartOfDay();
		return (root, query, cb) -> cb.lessThan(root.get("aceptadaEn"), finExclusivo);
	}

	private static Specification<AceptacionClasePrueba> busqueda(String texto) {
		String limpio = texto == null ? "" : texto.strip();
		if (limpio.isEmpty()) {
			return null;
		}
		String sinEspacios = ESPACIOS.matcher(limpio).replaceAll("");
		Matcher numero = NUMERO.matcher(sinEspacios);
		if (numero.matches()) {
			long id = Long.parseLong(numero.group(1));
			return (root, query, cb) -> cb.equal(root.get("id"), id);
		}
		String patron = "%" + escaparLike(limpio) + "%";
		String cifras = CIFRAS_TELEFONO.matcher(sinEspacios).matches() ? "%" + sinEspacios + "%" : null;
		return (root, query, cb) -> {
			List<Predicate> alguno = new ArrayList<>();
			alguno.add(cb.like(root.get("nombre"), patron, ESCAPE_LIKE));
			alguno.add(cb.like(root.get("participante"), patron, ESCAPE_LIKE));
			alguno.add(cb.like(root.get("contacto"), patron, ESCAPE_LIKE));
			if (cifras != null) {
				Expression<String> contactoSinEspacios = cb.function("replace", String.class, root.get("contacto"),
						cb.literal(" "), cb.literal(""));
				alguno.add(cb.like(contactoSinEspacios, cifras, ESCAPE_LIKE));
			}
			return cb.or(alguno.toArray(Predicate[]::new));
		};
	}

	/** El texto se busca tal cual: {@code !} (el escape), {@code %} y {@code _} dejan de ser comodines. */
	static String escaparLike(String texto) {
		StringBuilder escapado = new StringBuilder(texto.length() + 8);
		for (char c : texto.toCharArray()) {
			if (c == ESCAPE_LIKE || c == '%' || c == '_') {
				escapado.append(ESCAPE_LIKE);
			}
			escapado.append(c);
		}
		return escapado.toString();
	}

	private static AceptacionClasePruebaPanelResponse aPanel(AceptacionClasePrueba a) {
		return new AceptacionClasePruebaPanelResponse(a.getId(),
				DateTimeFormatter.ISO_OFFSET_DATE_TIME.format(a.getAceptadaEn().atZone(ValidacionRelojConfig.ZONA)),
				a.getNombre(), a.getContacto(), a.getQuien(), a.getParticipante(), a.getEdad(), a.getClase(),
				a.getVersionTexto());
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
