package com.taemoi.project.services;

import java.util.List;
import java.util.Objects;

import com.taemoi.project.exceptions.EdicionSimultaneaException;

/**
 * Un dato que una pantalla envía junto con el valor que leyó, comparado con el que hay ahora en la base (la fila ya
 * bloqueada y releída). Los tres valores vienen normalizados por la misma función: el mismo dato escrito de otra forma no
 * es un cambio. Un bloque de datos que solo tienen sentido juntos es un único dato con varios {@code campos}.
 *
 * @param enPantalla cómo se llama en la pantalla, con su artículo («el teléfono»)
 * @param campos     sus nombres en la petición
 */
public record DatoEditado(String enPantalla, List<String> campos, Object leido, Object nuevo, Object actual) {

	/** La persona lo cambió. Lo que no cambió se queda como está en la base. */
	public boolean cambiado() {
		return !Objects.equals(leido, nuevo);
	}

	/** Lo cambió y aún no está así: si ya lo está, es un reintento o dos personas que escribieron lo mismo. */
	public boolean porGuardar() {
		return cambiado() && !Objects.equals(actual, nuevo);
	}

	/** No lo cambió, pero ya no es lo que leyó: lo cambió otra persona. */
	public boolean cambiadoPorOtra() {
		return !cambiado() && !Objects.equals(actual, leido);
	}

	private boolean enConflicto() {
		return porGuardar() && !Objects.equals(actual, leido);
	}

	/** {@link #exigirSinConflictos(List, String)} con los datos de un alumno. */
	public static void exigirSinConflictos(List<DatoEditado> datos) {
		exigirSinConflictos(datos, "de este alumno mientras lo tenías abierto");
	}

	/**
	 * 409 si otra persona cambió alguno de los datos que esta también cambió. El mensaje los llama por su nombre y nunca dice
	 * lo que valen. Va antes de escribir nada.
	 *
	 * @param deQue de qué son los datos, para el mensaje («de la tarifa «Adulto» mientras la tenías abierta»)
	 */
	public static void exigirSinConflictos(List<DatoEditado> datos, String deQue) {
		List<DatoEditado> enConflicto = datos.stream().filter(DatoEditado::enConflicto).toList();
		if (!enConflicto.isEmpty()) {
			throw new EdicionSimultaneaException(
					"Otra persona ha cambiado " + enumerar(enConflicto.stream().map(DatoEditado::enPantalla).toList())
							+ " " + deQue + ". No se ha guardado nada: copia lo que hayas escrito y recarga la página.",
					enConflicto.stream().flatMap(dato -> dato.campos().stream()).toList());
		}
	}

	private static String enumerar(List<String> nombres) {
		int ultimo = nombres.size() - 1;
		return ultimo == 0 ? nombres.get(0) : String.join(", ", nombres.subList(0, ultimo)) + " y " + nombres.get(ultimo);
	}

	/** Sin valores: pueden ser datos de salud o de contacto. */
	@Override
	public String toString() {
		return "DatoEditado" + campos;
	}
}
