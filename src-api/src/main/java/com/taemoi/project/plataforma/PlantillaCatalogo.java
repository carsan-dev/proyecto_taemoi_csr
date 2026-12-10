package com.taemoi.project.plataforma;

import java.math.BigDecimal;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import com.taemoi.project.entities.TipoProducto;

/**
 * Fase 4, pieza F4-2, con el catálogo común de deportes (d581 y d588 sobre la decisión 392): foto de lo que el alta sigue
 * copiando de la escuela plantilla y regla de qué se copia. Los deportes elegidos ya no salen de la plantilla: se
 * activan desde el molde de la plataforma ({@code CatalogoEnEscuela}), sin tarifas ni productos. Sin acceso a datos: la
 * lee {@link PlantillaCatalogoLector}; aquí solo la regla (probada en {@code PlantillaCatalogoTest}).
 *
 * <p>Se copia lo que NO es de un deporte:
 * <ul>
 * <li>las tarifas sin disciplina (el alta las deja desactivadas);</li>
 * <li>los productos sin disciplina ni grado (mensualidad, reserva de plaza, licencia federativa genérica…);</li>
 * <li>las categorías de competición (d588): las que no tienen disciplina y las de una disciplina cuyo código es el de un
 * deporte elegido (se enlazan a la disciplina nueva de ese deporte).</li>
 * </ul>
 * Nada más: ni tarifas o productos de una disciplina, ni productos de examen o recompensa, ni plantillas de
 * preinscripción, tarifas por sede, grupos, turnos, alumnos, configuración o contadores.
 */
final class PlantillaCatalogo {

	record Disciplina(Long id, String codigo) {
	}

	record Categoria(Long id, String codigo, String nombre, Long disciplinaId, Integer edadMin, Integer edadMax,
			Integer orden) {
	}

	record Tarifa(Long id, Long disciplinaId, String codigo, String nombre, BigDecimal importe,
			BigDecimal importeAdulto, BigDecimal importeMenor, Integer orden) {
	}

	record Producto(Long id, String concepto, Double precio, String codigo, TipoProducto tipo, Long disciplinaId,
			Long gradoId, Boolean vendibleProfesor) {
	}

	/** Lo que se copia, en el orden de la plantilla (por id). */
	record Seleccion(List<Categoria> categorias, List<Tarifa> tarifas, List<Producto> productos) {
	}

	private final Map<Long, String> codigoDeDisciplina = new HashMap<>();
	private final List<Categoria> categorias;
	private final List<Tarifa> tarifas;
	private final List<Producto> productos;

	/** Cada lista en el orden de la plantilla (por id). */
	PlantillaCatalogo(List<Disciplina> disciplinas, List<Categoria> categorias, List<Tarifa> tarifas,
			List<Producto> productos) {
		for (Disciplina d : disciplinas) {
			codigoDeDisciplina.put(d.id(), d.codigo());
		}
		this.categorias = List.copyOf(categorias);
		this.tarifas = List.copyOf(tarifas);
		this.productos = List.copyOf(productos);
	}

	/** Lo que se copia para esos deportes (códigos exactos, ya validados contra el molde). */
	Seleccion seleccionar(Collection<String> codigosDeportes) {
		Set<String> elegidos = new HashSet<>(codigosDeportes);
		return new Seleccion(
				categorias.stream()
						.filter(c -> c.disciplinaId() == null || elegidos.contains(codigoDeDisciplina.get(c.disciplinaId())))
						.toList(),
				tarifas.stream().filter(t -> t.disciplinaId() == null).toList(),
				productos.stream().filter(PlantillaCatalogo::esComun).toList());
	}

	/** El código de una disciplina de la plantilla ({@code null} si no existe). */
	String codigoDeDisciplina(Long disciplinaId) {
		return disciplinaId == null ? null : codigoDeDisciplina.get(disciplinaId);
	}

	/** Producto común: sin disciplina ni grado. */
	static boolean esComun(Producto p) {
		return p.disciplinaId() == null && p.gradoId() == null;
	}
}
