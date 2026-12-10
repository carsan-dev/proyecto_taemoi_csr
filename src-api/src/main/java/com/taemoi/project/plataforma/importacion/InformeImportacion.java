package com.taemoi.project.plataforma.importacion;

import java.util.List;

/**
 * Informe de un ensayo o de una carga de alumnos. Sin nombres, apellidos, DNI, teléfonos ni correos.
 *
 * <p>Una fila es una inscripción (una persona en una disciplina); las filas de una misma persona se agrupan en un solo
 * alumno (PR-D del catálogo de deportes).
 *
 * @param filas         filas de datos leídas (las totalmente vacías no cuentan)
 * @param listas        filas sin error que se escribirían (las ya cargadas no cuentan)
 * @param creados       alumnos nuevos creados: solo en una carga confirmada; en el ensayo, 0. Las inscripciones
 *                      añadidas a alumnos que ya estaban en la escuela (d589) no cuentan aquí
 * @param yaCargados    filas saltadas porque esa persona ya tiene esa disciplina en la escuela
 * @param errores       lo que impide la carga, por fila
 * @param avisos        lo que no la impide, por fila
 * @param yaCargadas    las filas que se saltan por ya cargadas (plan §4.3), solo con su fila, su número de federación y
 *                      su disciplina
 * @param personas      personas distintas con alguna fila lista (nuevas o que ya estaban en la escuela)
 * @param inscripciones inscripciones que se escriben: una por fila lista
 */
public record InformeImportacion(int filas, int listas, int creados, int yaCargados, List<Incidencia> errores,
		List<Incidencia> avisos, List<FilaYaCargada> yaCargadas, int personas, int inscripciones) {

	/**
	 * Una fila ya cargada: no se toca.
	 *
	 * @param fila             número de fila de Excel
	 * @param numeroFederacion su número de federación, o {@code null} si no lleva (no federado)
	 * @param disciplina       código de su disciplina
	 */
	public record FilaYaCargada(int fila, Integer numeroFederacion, String disciplina) {

		/** Sin disciplina (la forma de antes de la PR-D). */
		public FilaYaCargada(int fila, Integer numeroFederacion) {
			this(fila, numeroFederacion, null);
		}
	}

	public InformeImportacion {
		errores = List.copyOf(errores);
		avisos = List.copyOf(avisos);
		yaCargadas = List.copyOf(yaCargadas);
	}

	/** Sin recuentos de personas (la forma de antes de la PR-D): una persona y una inscripción por fila lista. */
	public InformeImportacion(int filas, int listas, int creados, int yaCargados, List<Incidencia> errores,
			List<Incidencia> avisos, List<FilaYaCargada> yaCargadas) {
		this(filas, listas, creados, yaCargados, errores, avisos, yaCargadas, listas, listas);
	}

	boolean conErrores() {
		return !errores.isEmpty();
	}

	InformeImportacion conCreados(int creados) {
		return new InformeImportacion(filas, listas, creados, yaCargados, errores, avisos, yaCargadas, personas,
				inscripciones);
	}

	InformeImportacion conError(Incidencia error) {
		List<Incidencia> todos = new java.util.ArrayList<>(errores);
		todos.add(error);
		todos.sort(java.util.Comparator.comparingInt(Incidencia::fila));
		return new InformeImportacion(filas, listas, 0, yaCargados, todos, avisos, yaCargadas, personas, inscripciones);
	}
}
