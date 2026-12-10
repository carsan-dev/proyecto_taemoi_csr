package com.taemoi.project.plataforma;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.taemoi.project.entities.Categoria;
import com.taemoi.project.entities.Deporte;
import com.taemoi.project.entities.Disciplina;
import com.taemoi.project.entities.Producto;
import com.taemoi.project.entities.Tarifa;
import com.taemoi.project.plataforma.deportes.CatalogoEnEscuela;
import com.taemoi.project.repositories.CategoriaRepository;
import com.taemoi.project.repositories.ProductoRepository;
import com.taemoi.project.repositories.TarifaRepository;

/**
 * Fase 4, pieza F4-2, con el catálogo común de deportes (d581, d588): escribe el catálogo de la escuela de la sesión
 * ACTUAL (la nueva: {@code organizacion_id} lo pone {@code @TenantId}), dentro de la transacción del alta.
 *
 * <ol>
 * <li>Activa cada deporte elegido desde el molde de la plataforma, en el orden del catálogo
 * ({@link CatalogoEnEscuela#activar}): disciplina y grados enlazados al molde, sin tarifas ni productos (d581).</li>
 * <li>Copia de la plantilla lo que no es de un deporte (d588): las categorías de competición (las de un deporte elegido,
 * enlazadas a su disciplina nueva), las tarifas sin disciplina DESACTIVADAS ({@code activa = false}, con los importes
 * de la plantilla como referencia) y los productos sin disciplina ni grado (conservan su precio: no tienen
 * interruptor).</li>
 * </ol>
 */
@Component
class CopiaCatalogo {

	private final CatalogoEnEscuela catalogo;
	private final ProductoRepository productos;
	private final CategoriaRepository categorias;
	private final TarifaRepository tarifas;

	CopiaCatalogo(CatalogoEnEscuela catalogo, ProductoRepository productos, CategoriaRepository categorias,
			TarifaRepository tarifas) {
		this.catalogo = catalogo;
		this.productos = productos;
		this.categorias = categorias;
		this.tarifas = tarifas;
	}

	/** @param deportes los deportes elegidos, en el orden del catálogo */
	@Transactional(propagation = Propagation.MANDATORY)
	public void copiar(List<Deporte> deportes, PlantillaCatalogo plantilla, PlantillaCatalogo.Seleccion seleccion) {
		Map<String, Disciplina> disciplinaPorCodigo = new HashMap<>();
		for (Deporte deporte : deportes) {
			disciplinaPorCodigo.put(deporte.getCodigo(), catalogo.activar(deporte).disciplina());
		}

		List<Categoria> categoriasNuevas = new ArrayList<>();
		for (PlantillaCatalogo.Categoria c : seleccion.categorias()) {
			Categoria nueva = new Categoria();
			nueva.setCodigo(c.codigo());
			nueva.setNombre(c.nombre());
			nueva.setDisciplina(c.disciplinaId() == null ? null
					: disciplinaPorCodigo.get(plantilla.codigoDeDisciplina(c.disciplinaId())));
			nueva.setEdadMin(c.edadMin());
			nueva.setEdadMax(c.edadMax());
			nueva.setOrden(c.orden());
			categoriasNuevas.add(nueva);
		}
		categorias.saveAll(categoriasNuevas);

		List<Tarifa> tarifasNuevas = new ArrayList<>();
		for (PlantillaCatalogo.Tarifa t : seleccion.tarifas()) {
			Tarifa nueva = new Tarifa();
			nueva.setCodigo(t.codigo());
			nueva.setNombre(t.nombre());
			nueva.setImporte(t.importe());
			nueva.setImporteAdulto(t.importeAdulto());
			nueva.setImporteMenor(t.importeMenor());
			nueva.setActiva(Boolean.FALSE);
			nueva.setOrden(t.orden());
			tarifasNuevas.add(nueva);
		}
		tarifas.saveAll(tarifasNuevas);

		for (PlantillaCatalogo.Producto p : seleccion.productos()) {
			Producto nuevo = new Producto();
			nuevo.setConcepto(p.concepto());
			nuevo.setPrecio(p.precio());
			nuevo.setCodigo(p.codigo());
			nuevo.setTipo(p.tipo());
			nuevo.setVendibleProfesor(p.vendibleProfesor());
			productos.save(nuevo);
		}
		tarifas.flush();
	}
}
