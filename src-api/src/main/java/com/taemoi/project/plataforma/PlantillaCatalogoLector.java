package com.taemoi.project.plataforma;

import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Component;

import com.taemoi.project.entities.Disciplina;
import com.taemoi.project.entities.Grado;
import com.taemoi.project.organizacion.TransaccionEnEscuela;
import com.taemoi.project.repositories.CategoriaRepository;
import com.taemoi.project.repositories.DisciplinaRepository;
import com.taemoi.project.repositories.ProductoRepository;
import com.taemoi.project.repositories.TarifaRepository;

/**
 * Fase 4, pieza F4-2: lee la foto de lo que el alta copia de la escuela plantilla (ver {@link PlantillaCatalogo}) en una
 * transacción de solo lectura CON ESA ESCUELA fijada ({@link TransaccionEnEscuela#leer}): los repositorios de siempre,
 * con su filtro {@code @TenantId}, sin SQL nativo. Solo se lee: la plantilla no cambia.
 */
@Component
class PlantillaCatalogoLector {

	private static final Sort POR_ID = Sort.by("id");

	private final TransaccionEnEscuela enEscuela;
	private final DisciplinaRepository disciplinas;
	private final CategoriaRepository categorias;
	private final TarifaRepository tarifas;
	private final ProductoRepository productos;

	PlantillaCatalogoLector(TransaccionEnEscuela enEscuela, DisciplinaRepository disciplinas,
			CategoriaRepository categorias, TarifaRepository tarifas, ProductoRepository productos) {
		this.enEscuela = enEscuela;
		this.disciplinas = disciplinas;
		this.categorias = categorias;
		this.tarifas = tarifas;
		this.productos = productos;
	}

	PlantillaCatalogo leer(Long plantillaId) {
		return enEscuela.leer(plantillaId, () -> new PlantillaCatalogo(
				disciplinas.findAllByOrderByOrdenAscIdAsc().stream()
						.map(d -> new PlantillaCatalogo.Disciplina(d.getId(), d.getCodigo())).toList(),
				categorias.findAll(POR_ID).stream()
						.map(c -> new PlantillaCatalogo.Categoria(c.getId(), c.getCodigo(), c.getNombre(),
								id(c.getDisciplina()), c.getEdadMin(), c.getEdadMax(), c.getOrden()))
						.toList(),
				tarifas.findAll(POR_ID).stream()
						.map(t -> new PlantillaCatalogo.Tarifa(t.getId(), id(t.getDisciplina()), t.getCodigo(),
								t.getNombre(), t.getImporte(), t.getImporteAdulto(), t.getImporteMenor(), t.getOrden()))
						.toList(),
				productos.findAll(POR_ID).stream()
						.map(p -> new PlantillaCatalogo.Producto(p.getId(), p.getConcepto(), p.getPrecio(), p.getCodigo(),
								p.getTipo(), id(p.getDisciplina()), id(p.getGrado()), p.getVendibleProfesor()))
						.toList()));
	}

	private static Long id(Disciplina disciplina) {
		return disciplina == null ? null : disciplina.getId();
	}

	private static Long id(Grado grado) {
		return grado == null ? null : grado.getId();
	}
}
