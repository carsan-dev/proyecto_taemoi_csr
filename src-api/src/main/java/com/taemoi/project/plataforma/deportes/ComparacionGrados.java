package com.taemoi.project.plataforma.deportes;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

import com.taemoi.project.entities.AplicaGrado;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.CambioGrado;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.CampoCambiado;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.ResumenCambios;
import com.taemoi.project.plataforma.deportes.DeportesDTOs.TipoCambio;
import com.taemoi.project.services.MesesQueAplican;

/**
 * «Revisar y aplicar» (d575, d583, d585; plan §3.3): comparación EN VIVO, por {@code deporte_grado_id}, entre los grados
 * del molde de un deporte y la copia de una escuela. Sin histórico de versiones. Sin acceso a datos: la regla, probada
 * en {@code ComparacionGradosTest}.
 *
 * <ul>
 * <li><b>Nuevo</b>: grado del molde no retirado sin copia en la escuela. Se aplica, salvo que la escuela ya tenga en el
 * sistema un grado (sin vínculo) con ese código ({@value #CODIGO_OCUPADO}).</li>
 * <li><b>Cambiado</b>: copia de un grado no retirado con nombre, orden, colores, {@code aplica_a} o
 * {@code requiere_examen} distintos (en Java, {@code equals}: bytes, no intercalación). Nunca toca meses, bloque del
 * temario ni productos. Se aplica, salvo que el {@code aplica_a} nuevo deje en la escuela meses que ya no aplican
 * ({@value #MESES_NO_APLICABLES}, d591: la escuela los vacía antes en su configuración).</li>
 * <li><b>Quitado</b>: copia de un grado retirado del molde. Con alumnos en ese grado (activos o no) no se aplica
 * ({@value #CON_ALUMNOS}, d583); sin alumnos pero con productos enlazados en la escuela, tampoco
 * ({@value #CON_PRODUCTOS}, d585).</li>
 * </ul>
 * Las copias sin vínculo con el molde no se comparan.
 */
public final class ComparacionGrados {

	public static final String CON_ALUMNOS = "CON_ALUMNOS";
	public static final String CON_PRODUCTOS = "CON_PRODUCTOS";
	public static final String CODIGO_OCUPADO = "CODIGO_OCUPADO";
	public static final String MESES_NO_APLICABLES = "MESES_NO_APLICABLES";

	/** Un grado del molde (retirados incluidos). */
	public record Molde(Long id, String codigo, String nombre, Integer orden, String color1, String color2,
			AplicaGrado aplicaA, Boolean requiereExamen, boolean retirado) {
	}

	/**
	 * Un grado de la escuela en el sistema de la disciplina. {@code moldeId}: su {@code deporte_grado_id} (null sin
	 * vínculo). {@code alumnos}: inscripciones con ese grado, activas o no. {@code conProductos}: algún producto lo
	 * enlaza (el grado lo apunta como examen o recompensa, o el producto apunta al grado). {@code mesesMenor} y
	 * {@code mesesAdulto}: los meses mínimos de la escuela en ese grado.
	 */
	public record Copia(Long id, Long moldeId, String codigo, String nombre, Integer orden, String color1, String color2,
			AplicaGrado aplicaA, Boolean requiereExamen, long alumnos, boolean conProductos, Integer mesesMenor,
			Integer mesesAdulto) {

		/** Sin meses. */
		public Copia(Long id, Long moldeId, String codigo, String nombre, Integer orden, String color1, String color2,
				AplicaGrado aplicaA, Boolean requiereExamen, long alumnos, boolean conProductos) {
			this(id, moldeId, codigo, nombre, orden, color1, color2, aplicaA, requiereExamen, alumnos, conProductos,
					null, null);
		}
	}

	private ComparacionGrados() {
	}

	/** Los cambios, en el orden del molde (los quitados, en el orden de la escuela, al final). */
	public static List<CambioGrado> comparar(List<Molde> molde, List<Copia> copias) {
		List<Molde> ordenado = new ArrayList<>(molde);
		ordenado.sort(Comparator.comparing((Molde m) -> m.orden() == null ? Integer.MAX_VALUE : m.orden())
				.thenComparing(Molde::id));
		Map<Long, Copia> copiaPorMolde = new HashMap<>();
		for (Copia c : copias) {
			if (c.moldeId() != null) {
				copiaPorMolde.put(c.moldeId(), c);
			}
		}

		List<CambioGrado> cambios = new ArrayList<>();
		String anterior = null;
		for (Molde m : ordenado) {
			if (m.retirado()) {
				continue;
			}
			Copia copia = copiaPorMolde.get(m.id());
			if (copia == null) {
				boolean ocupado = copias.stream().anyMatch(c -> c.moldeId() == null && c.codigo() != null
						&& c.codigo().toUpperCase(Locale.ROOT).equals(m.codigo().toUpperCase(Locale.ROOT)));
				cambios.add(new CambioGrado(TipoCambio.NUEVO, m.id(), null, m.codigo(), m.nombre(), anterior, List.of(), 0,
						false, !ocupado, ocupado ? CODIGO_OCUPADO : null));
			} else {
				List<CampoCambiado> campos = new ArrayList<>();
				comparar(campos, "nombre", copia.nombre(), m.nombre());
				comparar(campos, "orden", copia.orden(), m.orden());
				comparar(campos, "color1", copia.color1(), m.color1());
				comparar(campos, "color2", copia.color2(), m.color2());
				comparar(campos, "aplicaA", copia.aplicaA(), m.aplicaA());
				comparar(campos, "requiereExamen", copia.requiereExamen(), m.requiereExamen());
				if (!campos.isEmpty()) {
					// d591: el aplica_a nuevo dejaría en la escuela meses que ya no aplican; los meses no se tocan aquí.
					boolean mesesNoAplicables = !Objects.equals(copia.aplicaA(), m.aplicaA())
							&& !MesesQueAplican.aplican(m.aplicaA(), copia.mesesMenor(), copia.mesesAdulto());
					cambios.add(new CambioGrado(TipoCambio.CAMBIADO, m.id(), copia.id(), m.codigo(), m.nombre(), null,
							List.copyOf(campos), 0, false, !mesesNoAplicables,
							mesesNoAplicables ? MESES_NO_APLICABLES : null));
				}
			}
			anterior = m.nombre();
		}

		List<Copia> quitadas = new ArrayList<>();
		for (Molde m : ordenado) {
			Copia copia = copiaPorMolde.get(m.id());
			if (m.retirado() && copia != null) {
				quitadas.add(copia);
			}
		}
		quitadas.sort(Comparator.comparing((Copia c) -> c.orden() == null ? Integer.MAX_VALUE : c.orden())
				.thenComparing(Copia::id));
		for (Copia c : quitadas) {
			String motivo = c.alumnos() > 0 ? CON_ALUMNOS : c.conProductos() ? CON_PRODUCTOS : null;
			cambios.add(new CambioGrado(TipoCambio.QUITADO, c.moldeId(), c.id(), c.codigo(), c.nombre(), null, List.of(),
					c.alumnos(), c.conProductos(), motivo == null, motivo));
		}
		return List.copyOf(cambios);
	}

	/** Recuento para la tarjeta de la escuela. */
	public static ResumenCambios resumir(List<CambioGrado> cambios) {
		int nuevos = 0, nombres = 0, ordenes = 0, colores = 0, aplicaA = 0, examen = 0, quitados = 0, noAplicables = 0;
		for (CambioGrado c : cambios) {
			if (!c.seAplica()) {
				noAplicables++;
			}
			switch (c.tipo()) {
			case NUEVO -> nuevos++;
			case QUITADO -> quitados++;
			case CAMBIADO -> {
				boolean color = false;
				for (CampoCambiado campo : c.campos()) {
					switch (campo.campo()) {
					case "nombre" -> nombres++;
					case "orden" -> ordenes++;
					case "color1", "color2" -> color = true;
					case "aplicaA" -> aplicaA++;
					case "requiereExamen" -> examen++;
					default -> throw new IllegalStateException(campo.campo());
					}
				}
				if (color) {
					colores++;
				}
			}
			}
		}
		return new ResumenCambios(nuevos, nombres, ordenes, colores, aplicaA, examen, quitados, noAplicables);
	}

	private static void comparar(List<CampoCambiado> campos, String campo, Object enLaEscuela, Object enElMolde) {
		if (!Objects.equals(enLaEscuela, enElMolde)) {
			campos.add(new CampoCambiado(campo, texto(enLaEscuela), texto(enElMolde)));
		}
	}

	private static String texto(Object valor) {
		if (valor == null) {
			return null;
		}
		return valor instanceof Enum<?> e ? e.name() : String.valueOf(valor);
	}
}
