package com.taemoi.project.dtos.response;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.taemoi.project.entities.ParentescoTutor;
import com.taemoi.project.entities.RolAsignacionProfesor;

/**
 * Respuestas de las rutas del profesor ({@code /api/profesor/**}, entrega 7, fase3-e7-profesor.md D7-12). Reducidas a
 * lo que pintan las pantallas §5.1-§5.3, con los nombres de grado ya resueltos (el catálogo sigue cerrado al profesor).
 * <b>Nunca</b> NIF, email, dirección, observaciones, tarifa, cobros ni fecha de nacimiento: un campo nuevo aquí se
 * revisa contra esa lista ({@code ProfesorGruposIntegrationTest.fichaSinNifEmailDireccion} comprueba las claves). De los
 * cobros, solo {@code pagosVencidos}: qué tipo de pago tiene vencido, sin importe, concepto, mes ni id del cargo.
 * De la foto, nunca la ruta ni la URL: el listado lleva solo su id ({@code fotoId}) y la imagen sale únicamente por
 * {@code GET /api/profesor/alumnos/{alumnoId}/imagen}, que comprueba sus grupos.
 * Las fechas de grado salen como {@code "yyyy-MM-dd"} (no como el array por defecto de la aplicación).
 */
public final class ProfesorDTOs {

	private ProfesorDTOs() {
	}

	public record Sede(Long id, String nombre) {
	}

	public record Disciplina(String codigo, String nombre) {
	}

	/**
	 * Grado con su nombre visible y sus colores del catálogo (V30): {@code color1} el color base (mitad de abajo),
	 * {@code color2} el de arriba o {@code null} si es de un solo color. Los dos nulos si la escuela no los ha rellenado.
	 */
	public record Grado(String codigo, String nombre, String color1, String color2) {
	}

	/**
	 * Un grupo del profesor (§5.1). {@code sede} nula si el grupo no tiene sede; {@code rol} es el suyo en el grupo
	 * (titular y ayudante tienen los mismos permisos, D7-4); {@code alumnosActivos} no cuenta los dados de baja.
	 * {@code turnos} (pieza 8b-3o): los del grupo, por id y con la misma forma que en {@code GET /api/grupos/resumen}
	 * (día y horas, sin alumnos), para el «Horario» del panel nuevo; sin turnos, lista vacía.
	 */
	public record Grupo(Long id, String nombre, Sede sede, RolAsignacionProfesor rol, long alumnosActivos,
			Disciplina disciplina, List<TurnoDeGrupoResumenDTO> turnos) {
	}

	/**
	 * Un alumno activo del grupo (§5.2), con sus deportes activos. {@code fotoId} nulo si no tiene foto. {@code genero}:
	 * {@code "FEMENINO"}, {@code "MASCULINO"} o {@code null}, como en Pasar lista (decisión 513 d: «listo/lista para
	 * examen»). {@code pagosVencidos}: los tipos de pago vencidos hoy ({@code "MENSUALIDAD"} y {@code "EXAMEN"}, en ese
	 * orden), con la regla de {@code PendienteVencidoService}; vacía, al día; {@code null}, no se sabe. Es del alumno, no
	 * de la disciplina, y solo avisa: no impide nada.
	 */
	public record AlumnoDeGrupo(Long id, String nombre, String apellidos, Long fotoId, List<DeporteEnLista> deportes,
			String genero, List<String> pagosVencidos) {
	}

	/**
	 * Un deporte activo del alumno en la lista del grupo. {@code grado} nulo si no tiene; {@code delGrupo}: es la
	 * disciplina del grupo. Rallas hacia el examen (decisión 510), solo lectura: {@code aplicaRallas} si se usan (la
	 * disciplina las tiene activas, hay grado y no es PUM ni DAN) y {@code mediasRallas} de 0 a 10, o {@code null} si no
	 * se usan. {@code cumpleTiempo}: ya lleva los meses mínimos en su grado, con la regla del listado de Alumnos
	 * ({@code AlumnoDeporteService.evaluadorCumpleTiempoEnGrado}); {@code false} si no se puede medir (sin grado…). Es
	 * el de hoy, también en la lista de una clase pasada.
	 */
	public record DeporteEnLista(String deporte, String deporteNombre, Grado grado,
			@JsonFormat(shape = JsonFormat.Shape.STRING, pattern = "yyyy-MM-dd") LocalDate fechaGrado, boolean apto,
			boolean delGrupo, Integer mediasRallas, boolean aplicaRallas, boolean cumpleTiempo) {
	}

	/**
	 * Ficha reducida (§5.3). {@code edad} en años cumplidos (nula sin fecha de nacimiento); {@code grupos}: solo los que
	 * comparte con el profesor. {@code genero} y {@code pagosVencidos}: como en {@link AlumnoDeGrupo}.
	 */
	public record Ficha(Long id, String nombre, String apellidos, Integer edad, List<GrupoCompartido> grupos,
			List<Contacto> contacto, List<DeporteDelAlumno> deportes, String genero,
			List<String> pagosVencidos) {
	}

	/**
	 * Un grupo que comparte con el profesor. {@code deporte}: código de la disciplina del grupo (nulo si no tiene);
	 * {@code puedeCambiarRallas}: quien pide puede dar rallas en ese grupo (decisión 514), con la misma regla que Pasar
	 * lista (propietario, gestión, responsable de la sede o titular; el ayudante, no).
	 */
	public record GrupoCompartido(Long id, String nombre, Sede sede, String deporte, boolean puedeCambiarRallas) {
	}

	/**
	 * Un teléfono de contacto (D7-2): del alumno ({@code tipo} {@code ALUMNO}, sin parentesco) o de un tutor
	 * ({@code TUTOR}, con nombre, apellidos y parentesco).
	 */
	public record Contacto(String tipo, String nombre, String apellidos, ParentescoTutor parentesco, String telefono) {
	}

	/**
	 * Un deporte activo del alumno en la ficha. {@code deMisGrupos}: la disciplina es la de algún grupo que comparte con
	 * el profesor (§11, pregunta 2). {@code admitePases}: además la disciplina tiene grados, hay grado actual y siguiente
	 * grado (el apto va aparte). {@code siguienteGrado} nulo si no lo hay. {@code pideRojoBordado}: el pase pide elegir
	 * «Rojo» o «Rojo bordado», como en gestión. {@code mediasRallas}, {@code aplicaRallas} y {@code cumpleTiempo}: como en
	 * {@link DeporteEnLista}, solo lectura.
	 */
	public record DeporteDelAlumno(String deporte, String deporteNombre, Grado grado,
			@JsonFormat(shape = JsonFormat.Shape.STRING, pattern = "yyyy-MM-dd") LocalDate fechaGrado, boolean apto,
			boolean deMisGrupos, boolean admitePases, Grado siguienteGrado, boolean pideRojoBordado,
			Integer mediasRallas, boolean aplicaRallas, boolean cumpleTiempo) {
	}

	/**
	 * Respuesta de un pase (pieza E7-3): el deporte como queda (el grado NO cambia hasta cobrar el cargo) y el cargo
	 * pendiente creado, el que sale en «Por cobrar» de Mi caja.
	 */
	public record PaseCreado(DeporteDelAlumno deporte, CargoDelPase cargo) {
	}

	/** Cargo pendiente creado por el pase: id, concepto (el del producto con el deporte) e importe. */
	public record CargoDelPase(Long id, String concepto, BigDecimal importe) {
	}
}
