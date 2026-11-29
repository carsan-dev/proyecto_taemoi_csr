package com.taemoi.project.services;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import org.springframework.data.jpa.domain.Specification;

import com.taemoi.project.config.FuncionesSqlContributor;
import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.entities.Disciplina;
import com.taemoi.project.entities.Grado;

import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;

/**
 * Filtro «Cumple tiempo» del listado de alumnos: alumnos con alguna inscripción ACTIVA que ya lleva en su grado los
 * meses mínimos para examinarse, sean aptos o no (el apto no cuenta). Es la regla de
 * {@code AlumnoDeporteServiceImpl#cumpleTiempoEnGrado} escrita en SQL para que el listado pagine en la base:
 * <ul>
 * <li>la disciplina tiene sistema de grados ({@code Disciplina#tieneGrados});</li>
 * <li>grado y fecha de grado no nulos;</li>
 * <li>los meses son los del grado con ese código EXACTO en el sistema de la disciplina
 * ({@code ProgresionGradosService#buscarGrado}): los de menores si es menor por año natural
 * ({@code YEAR(nacimiento) + edad_adulto > YEAR(hoy)}, nacimiento nulo = menor, como
 * {@code CatalogoDisciplinasService#esMenorPorAnioNatural}), si no los de adultos; nulos, nunca cumple;</li>
 * <li>cumple si {@code fecha_grado + meses <= hoy} ({@code !hoy.isBefore(fecha.plusMonths(m))}; {@code DATE_ADD}
 * recorta a fin de mes igual que {@code plusMonths}).</li>
 * </ul>
 * Con disciplina, solo cuenta la inscripción de esa disciplina (código exacto). La organización la pone el filtro
 * {@code @TenantId} de cada entidad, como el resto del listado.
 */
public final class FiltroCumpleTiempo {

	private FiltroCumpleTiempo() {
	}

	/**
	 * @param hoy     día de referencia (el servicio pasa {@code LocalDate.now()}, como la regla de Java)
	 * @param deporte código de la disciplina, o {@code null}/en blanco para cualquiera
	 */
	public static Specification<Alumno> de(LocalDate hoy, String deporte) {
		final java.sql.Date dia = java.sql.Date.valueOf(hoy);
		final int anio = hoy.getYear();
		final boolean conDeporte = deporte != null && !deporte.isBlank();
		return (root, query, cb) -> {
			Subquery<Long> sub = query.subquery(Long.class);
			Root<AlumnoDeporte> ad = sub.from(AlumnoDeporte.class);
			Join<AlumnoDeporte, Disciplina> disciplina = ad.join("disciplina");
			Join<AlumnoDeporte, Grado> grado = ad.join("grado");
			// Grado del sistema de la disciplina con el código de la inscripción (buscarGrado): sus meses mandan.
			Root<Grado> delSistema = sub.from(Grado.class);
			Expression<String> codigo = grado.get("codigo");
			Expression<String> codigoDelSistema = delSistema.get("codigo");

			Expression<java.util.Date> nacimiento = root.get("fechaNacimiento");
			Expression<Integer> anioNacimiento = cb.function("year", Integer.class, nacimiento);
			Predicate esMenor = cb.or(cb.isNull(nacimiento),
					cb.greaterThan(cb.sum(anioNacimiento, disciplina.<Integer>get("edadAdulto")), anio));
			Expression<Integer> meses = cb.<Integer>selectCase()
					.when(esMenor, delSistema.<Integer>get("mesesMinimosMenor"))
					.otherwise(delSistema.<Integer>get("mesesMinimosAdulto"));
			Expression<java.util.Date> plazo = cb.function(FuncionesSqlContributor.SUMAR_MESES, java.util.Date.class,
					ad.get("fechaGrado"), meses);

			List<Predicate> condiciones = new ArrayList<>();
			condiciones.add(cb.equal(ad.get("alumno"), root));
			condiciones.add(cb.equal(ad.get("activo"), true));
			condiciones.add(cb.isNotNull(disciplina.get("sistemaGrados")));
			condiciones.add(cb.equal(delSistema.get("sistemaGrados"), disciplina.get("sistemaGrados")));
			condiciones.add(cb.equal(codigoDelSistema, codigo));
			condiciones.add(cb.equal(cb.function(FuncionesSqlContributor.UTF8MB4_BIN, String.class, codigoDelSistema),
					cb.function(FuncionesSqlContributor.UTF8MB4_BIN, String.class, codigo)));
			condiciones.add(cb.isNotNull(ad.get("fechaGrado")));
			// Meses nulos: DATE_ADD da nulo y la comparación no se cumple (Long.MAX_VALUE en Java: nunca).
			condiciones.add(cb.lessThanOrEqualTo(plazo, dia));
			if (conDeporte) {
				Expression<String> codigoDisciplina = disciplina.get("codigo");
				condiciones.add(cb.equal(codigoDisciplina, deporte));
				condiciones.add(cb.equal(cb.function(FuncionesSqlContributor.UTF8MB4_BIN, String.class, codigoDisciplina),
						deporte));
			}
			sub.select(ad.get("id")).where(condiciones.toArray(new Predicate[0]));
			return cb.exists(sub);
		};
	}
}
