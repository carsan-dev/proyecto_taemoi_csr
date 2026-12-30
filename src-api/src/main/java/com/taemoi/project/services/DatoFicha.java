package com.taemoi.project.services;

import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;

import com.taemoi.project.dtos.AlumnoDTO;
import com.taemoi.project.utils.EmailUtils;
import com.taemoi.project.utils.FechaUtils;
import com.taemoi.project.utils.NifUtils;
import com.taemoi.project.utils.ResponsableLegal;
import com.taemoi.project.utils.TelefonoUtils;

/**
 * Los datos que cambia la edición de la ficha ({@code PUT /api/alumnos/{id}}) y cómo se compara cada uno. Lo leído, lo
 * nuevo y lo que hay ahora se comparan como {@link AlumnoDTO}, la misma forma en que los lee la pantalla.
 */
public enum DatoFicha {

	NOMBRE("el nombre", SiEsNulo.SE_ESCRIBE, AlumnoDTO::getNombre, DatoFicha::texto, "nombre"),
	APELLIDOS("los apellidos", SiEsNulo.SE_ESCRIBE, AlumnoDTO::getApellidos, DatoFicha::texto, "apellidos"),
	DIRECCION("la dirección", SiEsNulo.SE_ESCRIBE, AlumnoDTO::getDireccion, DatoFicha::texto, "direccion"),
	FECHA_NACIMIENTO("la fecha de nacimiento", SiEsNulo.SE_ESCRIBE, AlumnoDTO::getFechaNacimiento, FechaUtils::aDia,
			"fechaNacimiento"),
	NIF("el DNI", SiEsNulo.SE_ESCRIBE, AlumnoDTO::getNif, NifUtils::normalizeForStorage, "nif"),
	EMAIL("el email", SiEsNulo.SE_ESCRIBE, AlumnoDTO::getEmail, email -> texto(EmailUtils.normalizeEmail(email)), "email"),
	TELEFONO("el teléfono", SiEsNulo.SE_ESCRIBE, AlumnoDTO::getTelefono, TelefonoUtils::normalizar, "telefono"),
	TELEFONO2("el teléfono secundario", SiEsNulo.SE_ESCRIBE, AlumnoDTO::getTelefono2, TelefonoUtils::normalizar,
			"telefono2"),
	GENERO("el género", SiEsNulo.NO_CAMBIA, AlumnoDTO::getGenero, Function.identity(), "genero"),
	LOCALIDAD("la localidad", SiEsNulo.NO_CAMBIA, AlumnoDTO::getLocalidad, DatoFicha::texto, "localidad"),
	CODIGO_POSTAL("el código postal", SiEsNulo.NO_CAMBIA, AlumnoDTO::getCodigoPostal, DatoFicha::texto, "codigoPostal"),
	/** Nombre y NIF van juntos: por separado se mezclaría el nombre de una persona con el NIF de otra. */
	RESPONSABLE_LEGAL("el responsable legal", SiEsNulo.SE_ESCRIBE,
			ficha -> new ResponsableLegal(ficha.getResponsableLegalNombre(), ficha.getResponsableLegalNif()),
			quien -> new ResponsableLegal(enUnaLinea(quien.nombre()), NifUtils.normalizeForStorage(quien.nif())),
			"responsableLegalNombre", "responsableLegalNif"),
	OBSERVACIONES("las observaciones", SiEsNulo.NO_CAMBIA, AlumnoDTO::getObservaciones, DatoFicha::texto, "observaciones"),
	FECHA_ALTA("la fecha de alta", SiEsNulo.NO_CAMBIA, AlumnoDTO::getFechaAlta, FechaUtils::aDia, "fechaAlta"),
	FECHA_ALTA_INICIAL("la fecha de alta inicial", SiEsNulo.NO_CAMBIA, AlumnoDTO::getFechaAltaInicial, FechaUtils::aDia,
			"fechaAltaInicial"),
	FECHA_BAJA("la fecha de baja", SiEsNulo.SE_ESCRIBE, AlumnoDTO::getFechaBaja, FechaUtils::aDia, "fechaBaja"),
	AUTORIZACION_WEB("la autorización web", SiEsNulo.SE_ESCRIBE, AlumnoDTO::getAutorizacionWeb, Function.identity(),
			"autorizacionWeb"),
	TIENE_DISCAPACIDAD("la discapacidad", SiEsNulo.NO_CAMBIA, AlumnoDTO::getTieneDiscapacidad, Function.identity(),
			"tieneDiscapacidad");

	/** Qué hace un nulo cuando la pantalla no envía lo que leyó. Enviándolo, un nulo es un dato vaciado. */
	private enum SiEsNulo {
		SE_ESCRIBE, NO_CAMBIA
	}

	private final String enPantalla;
	private final SiEsNulo siEsNulo;
	private final Function<AlumnoDTO, Object> valor;
	private final Function<AlumnoDTO, Object> comparable;
	private final List<String> campos;

	<T> DatoFicha(String enPantalla, SiEsNulo siEsNulo, Function<AlumnoDTO, T> valor, Function<T, ?> normalizar,
			String... campos) {
		this.enPantalla = enPantalla;
		this.siEsNulo = siEsNulo;
		this.valor = valor::apply;
		this.comparable = ficha -> normalizar.apply(valor.apply(ficha));
		this.campos = List.of(campos);
	}

	/** Lo que se escribe si la pantalla no envía lo que leyó: la ficha entera, salvo los nulos que son «sin cambios». */
	public static Set<DatoFicha> sinLoLeido(AlumnoDTO nuevo) {
		Set<DatoFicha> porGuardar = EnumSet.allOf(DatoFicha.class);
		porGuardar.removeIf(dato -> dato.siEsNulo == SiEsNulo.NO_CAMBIA && dato.valor.apply(nuevo) == null);
		return porGuardar;
	}

	/**
	 * Solo lo que la persona cambió y aún no está así.
	 *
	 * @param actual la ficha ya bloqueada y releída
	 * @throws com.taemoi.project.exceptions.EdicionSimultaneaException si otra persona cambió alguno de esos datos
	 */
	public static Set<DatoFicha> cambiados(AlumnoDTO leido, AlumnoDTO nuevo, AlumnoDTO actual) {
		Set<DatoFicha> porGuardar = EnumSet.noneOf(DatoFicha.class);
		DatoEditado.exigirSinConflictos(Arrays.stream(values()).map(dato -> {
			DatoEditado editado = dato.comparar(leido, nuevo, actual);
			if (editado.porGuardar()) {
				porGuardar.add(dato);
			}
			return editado;
		}).toList());
		return porGuardar;
	}

	/** Como {@link #cambiados}, con este dato solo: para los guardados que no llevan el resto de la ficha. */
	public boolean cambiado(AlumnoDTO leido, AlumnoDTO nuevo, AlumnoDTO actual) {
		DatoEditado editado = comparar(leido, nuevo, actual);
		DatoEditado.exigirSinConflictos(List.of(editado));
		return editado.porGuardar();
	}

	private DatoEditado comparar(AlumnoDTO leido, AlumnoDTO nuevo, AlumnoDTO actual) {
		Object antes = comparable.apply(leido);
		Object despues = comparable.apply(nuevo);
		Object ahora = comparable.apply(actual);
		if (this == TIENE_DISCAPACIDAD && despues == null) {
			// Se edita con la salud: un nulo nunca la borra desde la ficha.
			despues = antes;
		}
		if ((this == TELEFONO || this == TELEFONO2) && mismoSinPrefijo(antes, ahora)) {
			// Una pantalla que lo trate como número pierde el «+» al leerlo: sigue siendo el que leyó.
			ahora = antes;
		}
		return new DatoEditado(enPantalla, campos, antes, despues, ahora);
	}

	private static boolean mismoSinPrefijo(Object uno, Object otro) {
		return uno instanceof String a && otro instanceof String b
				&& Objects.equals(a.replaceFirst("^\\+", ""), b.replaceFirst("^\\+", ""));
	}

	/** Vacío y nulo son lo mismo, y los espacios de los extremos no cuentan. */
	private static String texto(String valor) {
		return valor == null || valor.isBlank() ? null : valor.strip().replace("\r\n", "\n");
	}

	private static String enUnaLinea(String valor) {
		String limpio = texto(valor);
		return limpio == null ? null : limpio.replaceAll("\\s+", " ");
	}
}
