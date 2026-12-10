package com.taemoi.project.plataforma.importacion;

import java.text.Normalizer;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.BiFunction;
import java.util.function.Predicate;

import com.taemoi.project.entities.AplicaGrado;

/**
 * Lo que la validación necesita de la escuela destino, leído DENTRO de su transacción (filtrado por {@code @TenantId}):
 * nada de otra escuela cuenta como existente.
 *
 * @param disciplinaPorDefecto código de la disciplina de las filas sin ella (el parámetro de la carga o la única
 *                             activa), o {@code null} si la escuela tiene varias y no se ha dicho cuál
 * @param disciplinas          disciplinas ACTIVAS de la escuela
 * @param sedes                sedes ACTIVAS de la escuela
 * @param grupos               grupos de la escuela (con su sede y su disciplina)
 * @param tarifas              tarifas de la escuela
 * @param grado                a quién aplica un código de grado en el sistema de grados de una disciplina
 *                             ({@code (disciplina, código)}), o {@code null} si no existe
 * @param alumnos              alumnos de la escuela (sin los eliminados anonimizando), para reconocer a las personas que
 *                             ya están (DNI, o nombre, apellidos y fecha de nacimiento)
 * @param licencias            números de licencia ya guardados en la escuela, por disciplina, con su alumno
 * @param esEmail              la misma regla {@code @Email} que la ficha del alumno
 */
record ContextoEscuela(String disciplinaPorDefecto, List<DisciplinaRef> disciplinas, List<SedeRef> sedes,
		List<GrupoRef> grupos, List<TarifaRef> tarifas, BiFunction<String, String, AplicaGrado> grado,
		List<AlumnoRef> alumnos, Map<Licencia, Long> licencias, Predicate<String> esEmail) {

	/**
	 * Una disciplina activa de la escuela.
	 *
	 * @param nombre     nombre visible de la escuela (d576)
	 * @param conGrados  si tiene sistema de grados
	 * @param edadAdulto edad adulta de la disciplina (d584: DAN o PUM)
	 */
	record DisciplinaRef(String codigo, String nombre, boolean conGrados, int edadAdulto) {
	}

	record SedeRef(Long id, String nombre) {
	}

	/** Un grupo: su sede y el código de su disciplina ({@code grupo.disciplina_id}). */
	record GrupoRef(Long id, String nombre, Long sedeId, String disciplina) {
	}

	/**
	 * Una tarifa de la escuela.
	 *
	 * @param disciplina código de la disciplina de la tarifa, o {@code null} si vale para cualquiera
	 * @param activa     si la escuela la tiene activada
	 * @param familiar   si es familiar: pide rol familiar ({@code TarifasService#requiereRolFamiliar}, importes por rol)
	 *                   o grupo familiar ({@code TarifasService#requiereGrupoFamiliar}); el importador no los rellena
	 * @param conPrecio  si tiene importe general (el que toma el importador, sin rol); d593: sin precio no se carga
	 */
	record TarifaRef(String codigo, String nombre, String disciplina, boolean activa, boolean familiar,
			boolean conPrecio) {

		/** Tarifa con precio (la forma de antes de V32_18). */
		TarifaRef(String codigo, String nombre, String disciplina, boolean activa, boolean familiar) {
			this(codigo, nombre, disciplina, activa, familiar, true);
		}
	}

	/**
	 * Un alumno que ya está en la escuela. Solo vive en memoria durante la petición.
	 *
	 * @param nif         en forma canónica ({@code NifUtils#normalizeForComparison}), o {@code null}
	 * @param activo      si no está de baja
	 * @param disciplinas códigos de las disciplinas en las que ya tiene inscripción (activa o no)
	 */
	record AlumnoRef(Long id, String nif, String nombre, String apellidos, LocalDate fechaNacimiento, boolean activo,
			Set<String> disciplinas) {
	}

	/** Un número de licencia en una disciplina. */
	record Licencia(String disciplina, int numero) {
	}

	/**
	 * Clave para comparar nombres de catálogo: sin distinguir mayúsculas ni espacios sobrantes (extremos y repetidos).
	 * Las tildes SÍ cuentan: sin aproximaciones.
	 */
	static String clave(String valor) {
		return valor == null ? "" : CeldaExcel.limpiar(valor).replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
	}

	/**
	 * Clave sin tildes: la de {@link #clave} sin las marcas diacríticas. Para las disciplinas (código o nombre visible)
	 * y para reconocer a una persona por su nombre y apellidos (d582).
	 */
	static String claveSinTildes(String valor) {
		return Normalizer.normalize(clave(valor), Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
	}
}
