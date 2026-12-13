package com.taemoi.project.services;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import com.taemoi.project.entities.AlumnoDeporte;

public interface AlumnoDeporteService {

	/**
	 * Agrega un deporte a un alumno existente
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a agregar
	 * @param gradoInicial Grado inicial del alumno en ese deporte (puede ser null para deportes sin grado)
	 * @param fechaAlta Fecha de alta en el deporte (puede ser null, se asigna fecha actual)
	 * @param fechaGrado Fecha de grado (puede ser null, se asigna fecha actual)
	 * @return AlumnoDeporte creado
	 */
	AlumnoDeporte agregarDeporteAAlumno(Long alumnoId, String deporte, String gradoInicial,
			java.util.Date fechaAlta, java.util.Date fechaAltaInicial, java.util.Date fechaGrado);

	/**
	 * Agrega un deporte a un alumno existente con todos los campos per-sport
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a agregar
	 * @param gradoInicial Grado inicial del alumno en ese deporte (puede ser null para deportes sin grado)
	 * @param fechaAlta Fecha de alta en el deporte (puede ser null, se asigna fecha actual)
	 * @param fechaAltaInicial Fecha de alta inicial para calcular antigüedad (puede ser null, se usa fechaAlta)
	 * @param fechaGrado Fecha de grado (puede ser null, se asigna fecha actual)
	 * @param codigoTarifa Código de la tarifa de la organización para este deporte (puede ser null);
	 *        escribe {@code tarifa_id}
	 * @param cuantiaTarifa Cuantía de la tarifa (puede ser null)
	 * @param rolFamiliar Rol familiar para tarifas PADRES_HIJOS (puede ser null)
	 * @param grupoFamiliar Grupo familiar para tarifa HERMANOS (puede ser null)
	 * @param categoria Categoria para competidores (puede ser null)
	 * @param competidor Si es competidor en este deporte (puede ser null, default false)
	 * @param fechaAltaCompeticion Fecha de alta en competicion (puede ser null)
	 * @param fechaAltaCompetidorInicial Fecha de alta inicial como competidor (puede ser null)
	 * @param peso Peso del alumno si es competidor (puede ser null)
	 * @param fechaPeso Fecha de medición del peso (puede ser null)
	 * @param tieneLicencia Si tiene licencia federativa para este deporte (puede ser null, default false)
	 * @param numeroLicencia Número de licencia (puede ser null)
	 * @param fechaLicencia Fecha de la licencia (puede ser null)
	 * @return AlumnoDeporte creado
	 */
	AlumnoDeporte agregarDeporteAAlumnoCompleto(Long alumnoId, String deporte, String gradoInicial,
		java.util.Date fechaAlta, java.util.Date fechaAltaInicial, java.util.Date fechaGrado, String codigoTarifa, Double cuantiaTarifa,
		String rolFamiliar, String grupoFamiliar, String categoria, Boolean competidor,
		java.util.Date fechaAltaCompeticion, java.util.Date fechaAltaCompetidorInicial,
		Double peso, java.util.Date fechaPeso, Boolean tieneLicencia, Integer numeroLicencia, java.util.Date fechaLicencia);

	/**
	 * Lo mismo para el alta: el alumno se acaba de crear en esta transacción, así que no se bloquea ni se vuelve a leer, y
	 * las instancias que ya tiene quien llama siguen valiendo.
	 */
	AlumnoDeporte agregarDeporteAAlumnoCompleto(com.taemoi.project.entities.Alumno alumno, String deporte, String gradoInicial,
		java.util.Date fechaAlta, java.util.Date fechaAltaInicial, java.util.Date fechaGrado, String codigoTarifa, Double cuantiaTarifa,
		String rolFamiliar, String grupoFamiliar, String categoria, Boolean competidor,
		java.util.Date fechaAltaCompeticion, java.util.Date fechaAltaCompetidorInicial,
		Double peso, java.util.Date fechaPeso, Boolean tieneLicencia, Integer numeroLicencia, java.util.Date fechaLicencia);

	/**
	 * Marca un deporte como principal para un alumno (desmarca el resto).
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a marcar como principal
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte establecerDeportePrincipal(Long alumnoId, String deporte);

	/**
	 * Desactiva un deporte de un alumno (marca como inactivo pero mantiene todos los datos)
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a desactivar
	 */
	void desactivarDeporteDeAlumno(Long alumnoId, String deporte);

	/**
	 * Activa un deporte de un alumno que estaba inactivo (preserva todos los datos)
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a activar
	 */
	void activarDeporteDeAlumno(Long alumnoId, String deporte);

	/**
	 * Remueve completamente un deporte de un alumno (eliminación física del registro)
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a remover
	 */
	void removerDeporteDeAlumno(Long alumnoId, String deporte);

	/**
	 * Obtiene todos los deportes de un alumno (activos e inactivos)
	 *
	 * @param alumnoId ID del alumno
	 * @return Lista de AlumnoDeporte
	 */
	List<AlumnoDeporte> obtenerDeportesDelAlumno(Long alumnoId);

	/**
	 * Obtiene solo los deportes activos de un alumno
	 *
	 * @param alumnoId ID del alumno
	 * @return Lista de AlumnoDeporte activos
	 */
	List<AlumnoDeporte> obtenerDeportesActivosDelAlumno(Long alumnoId);

	/**
	 * Obtiene un deporte específico de un alumno
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a buscar
	 * @return Optional con AlumnoDeporte si existe
	 */
	Optional<AlumnoDeporte> obtenerAlumnoDeporte(Long alumnoId, String deporte);

	/**
	 * Obtiene la distribucion de inscripciones activas por deporte.
	 * La clave del mapa es el nombre del deporte (enum.name()).
	 *
	 * @return mapa deporte -> cantidad de inscripciones activas
	 */
	Map<String, Long> obtenerDistribucionActivaPorDeporte();

	/**
	 * Actualiza el grado de un alumno en un deporte específico
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param nuevoGrado Nuevo grado
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarGradoPorDeporte(Long alumnoId, String deporte, String nuevoGrado);

	/**
	 * Igual que {@link #actualizarGradoPorDeporte(Long, String, String)}: el código de grado se resuelve en
	 * el sistema de grados de la disciplina de la inscripción (sirve para escuelas con sistemas propios).
	 *
	 * @throws IllegalArgumentException si la disciplina no tiene grados o no tiene ese código.
	 */
	AlumnoDeporte actualizarGradoPorCodigo(Long alumnoId, String deporte, String codigoGrado);

	/**
	 * Actualiza el estado de aptitud para examen de un alumno en un deporte específico. Es una persona decidiendo: con
	 * {@code false} marca el «apto quitado a mano» (V32_11) y la tarea nocturna no lo vuelve a poner hasta el siguiente
	 * cambio de grado; con {@code true} lo limpia.
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param aptoParaExamen Nuevo estado de aptitud
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarAptoParaExamen(Long alumnoId, String deporte, Boolean aptoParaExamen);

	/**
	 * Actualiza la fecha de grado de un alumno en un deporte específico y recalcula el apto; si una persona lo quitó
	 * (V32_11), sigue sin apto.
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param fechaGrado Nueva fecha de grado
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarFechaGrado(Long alumnoId, String deporte, java.util.Date fechaGrado);

	/**
	 * Actualiza la fecha de alta de un alumno en un deporte especifico
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param fechaAlta Nueva fecha de alta
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarFechaAlta(Long alumnoId, String deporte, java.util.Date fechaAlta);

	/**
	 * Actualiza la fecha de baja de un alumno en un deporte especifico
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param fechaBaja Nueva fecha de baja (puede ser null para limpiar)
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarFechaBaja(Long alumnoId, String deporte, java.util.Date fechaBaja);

	/**
	 * Actualiza la fecha de alta inicial de un alumno en un deporte específico
	 * Esta fecha se usa para calcular la antigüedad en el deporte
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param fechaAltaInicial Nueva fecha de alta inicial
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarFechaAltaInicial(Long alumnoId, String deporte, java.util.Date fechaAltaInicial);

	/**
	 * Actualiza el tipo de tarifa de un alumno en un deporte específico
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param tipoTarifa Nuevo tipo de tarifa
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarTipoTarifa(Long alumnoId, String deporte, String tipoTarifa);

	/**
	 * Cambia la tarifa de un alumno en un deporte por su código (el de la tarifa de la organización):
	 * escribe {@code tarifa_id}.
	 *
	 * @throws IllegalArgumentException si la organización no tiene esa tarifa (con el texto de
	 *         {@code TipoTarifa.valueOf}, antes que comprobar la inscripción, como hacía el controlador).
	 */
	AlumnoDeporte actualizarTarifa(Long alumnoId, String deporte, String codigoTarifa);

	/**
	 * Actualiza la cuantía de tarifa de un alumno en un deporte específico
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param cuantiaTarifa Nueva cuantía de tarifa
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarCuantiaTarifa(Long alumnoId, String deporte, Double cuantiaTarifa);

	/**
	 * Actualiza el rol familiar de un alumno en un deporte específico
	 * Usado para tarifas tipo PADRES_HIJOS
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param rolFamiliar Nuevo rol familiar (PADRE, MADRE, HIJO, HIJA, NINGUNO)
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarRolFamiliar(Long alumnoId, String deporte, String rolFamiliar);

	/**
	 * Actualiza el grupo familiar de un alumno en un deporte específico
	 * Usado para tarifas tipo HERMANOS
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param grupoFamiliar Nuevo grupo familiar
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarGrupoFamiliar(Long alumnoId, String deporte, String grupoFamiliar);

	/**
	 * Actualiza si el alumno tiene licencia federativa en un deporte específico
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param tieneLicencia Si tiene licencia o no
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarTieneLicencia(Long alumnoId, String deporte, Boolean tieneLicencia);

	/**
	 * Actualiza el número de licencia de un alumno en un deporte específico
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param numeroLicencia Nuevo número de licencia
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarNumeroLicencia(Long alumnoId, String deporte, Integer numeroLicencia);

	/**
	 * Actualiza la fecha de licencia de un alumno en un deporte específico
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param fechaLicencia Nueva fecha de licencia
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarFechaLicencia(Long alumnoId, String deporte, java.util.Date fechaLicencia);

	/**
	 * Actualiza si el alumno es competidor en un deporte específico
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param competidor Si es competidor o no
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarCompetidor(Long alumnoId, String deporte, Boolean competidor);

	/**
	 * Actualiza el peso de un alumno en un deporte específico
	 * Usado para competidores
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param peso Nuevo peso
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarPeso(Long alumnoId, String deporte, Double peso);

	/**
	 * Actualiza la fecha de peso de un alumno en un deporte específico
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param fechaPeso Nueva fecha de peso
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarFechaPeso(Long alumnoId, String deporte, java.util.Date fechaPeso);

	/**
	 * Actualiza la fecha de alta como competidor de un alumno en un deporte específico
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param fechaAltaCompeticion Nueva fecha de alta como competidor
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarFechaAltaCompeticion(Long alumnoId, String deporte, java.util.Date fechaAltaCompeticion);

	/**
	 * Actualiza la fecha de alta inicial como competidor de un alumno en un deporte específico
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param fechaAltaCompetidorInicial Nueva fecha de alta inicial como competidor
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarFechaAltaCompetidorInicial(Long alumnoId, String deporte, java.util.Date fechaAltaCompetidorInicial);

	/**
	 * Actualiza la categoría de un alumno competidor en un deporte específico
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param categoriaNombre Nombre de la nueva categoría (INFANTIL, PRECADETE, CADETE, JUNIOR, SENIOR)
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarCategoria(Long alumnoId, String deporte, String categoriaNombre);

	/**
	 * Actualiza todos los datos de competidor en una sola transacción.
	 * Evita condiciones de carrera cuando se actualizan múltiples campos.
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a actualizar
	 * @param competidor Si es competidor o no (puede ser null para no cambiar)
	 * @param fechaAltaCompeticion Fecha de alta como competidor (puede ser null)
	 * @param fechaAltaCompetidorInicial Fecha de alta inicial como competidor (puede ser null)
	 * @param categoriaNombre Nombre de la categoría (puede ser null)
	 * @param peso Peso del competidor (puede ser null)
	 * @param fechaPeso Fecha de medición del peso (puede ser null)
	 * @return AlumnoDeporte actualizado
	 */
	AlumnoDeporte actualizarDatosCompetidor(Long alumnoId, String deporte, Boolean competidor,
			java.util.Date fechaAltaCompeticion, java.util.Date fechaAltaCompetidorInicial,
			String categoriaNombre, Double peso, java.util.Date fechaPeso);

	/**
	 * Calcula el siguiente grado para un alumno en un deporte específico
	 *
	 * @param alumnoDeporte AlumnoDeporte para calcular siguiente grado
	 * @return código del grado siguiente en el sistema de su disciplina, o null si no hay progresión
	 */
	String calcularSiguienteGrado(AlumnoDeporte alumnoDeporte);

	/**
	 * Si el apto AUTOMÁTICO (sin una persona: alta, cambio de grado o de fecha) lo pondría: cumple el tiempo del grado
	 * ({@link #cumpleTiempoEnGrado}) y la regla del 29/11 lo permite
	 * ({@link com.taemoi.project.entities.ReglaRallas#permiteAptoAutomatico}: nunca en PUM ni DAN; con rallas activas,
	 * solo con las 10 medias). La tarea nocturna aplica la misma regla. No mira el apto guardado ni el «apto quitado a
	 * mano».
	 *
	 * @param alumnoDeporte AlumnoDeporte a verificar
	 * @return true si el apto automático lo pondría
	 */
	boolean esAptoParaExamen(AlumnoDeporte alumnoDeporte);

	/**
	 * Si la inscripción ya lleva en su grado los meses mínimos para examinarse, sin mirar el apto guardado: es la parte
	 * de tiempo de {@link #esAptoParaExamen}, sin la de rallas, PUM y DAN (disciplina con grados, grado y fecha de grado,
	 * meses del grado según el grupo de edad y el plazo cumplido hoy). Un alumno al que el profesor le quitó el apto
	 * sigue cumpliendo.
	 */
	boolean cumpleTiempoEnGrado(AlumnoDeporte alumnoDeporte);

	/**
	 * Lo mismo que {@link #cumpleTiempoEnGrado}, para evaluar muchas inscripciones de una vez (un PDF): recuerda por
	 * (disciplina, grado, grupo de edad) los meses requeridos y por disciplina si tiene grados, para no consultar el
	 * catálogo por cada alumno. Un evaluador por uso: no se comparte entre hilos.
	 */
	java.util.function.Predicate<AlumnoDeporte> evaluadorCumpleTiempoEnGrado();

	/**
	 * Tiempo en el grado de una inscripción (área de familias, H5): si ya lleva los meses mínimos y cuántos meses
	 * naturales le faltan, redondeados hacia arriba ({@code 0} exactamente cuando {@code cumple}).
	 */
	record TiempoEnGrado(boolean cumple, int mesesQueFaltan) {
	}

	/**
	 * La regla de {@link #evaluadorCumpleTiempoEnGrado} con los meses que faltan: vacío donde no se puede medir
	 * (disciplina sin grados, sin grado o sin fecha de grado, grado sin meses definidos), que es donde aquel da
	 * {@code false} sin mirar fechas. Misma memoria por evaluador; un evaluador por uso.
	 */
	java.util.function.Function<AlumnoDeporte, java.util.Optional<TiempoEnGrado>> evaluadorTiempoEnGrado();

	/**
	 * Actualiza el estado de aptitud para examen de todos los deportes de un alumno
	 *
	 * @param alumnoId ID del alumno
	 */
	void actualizarAptitudParaExamen(Long alumnoId);

	/**
	 * Obtiene todos los alumnos aptos para examen en un deporte específico
	 *
	 * @param deporte Deporte a filtrar
	 * @return Lista de AlumnoDeporte aptos
	 */
	List<AlumnoDeporte> obtenerAptosParaExamenPorDeporte(String deporte);

	/**
	 * Verifica si un alumno ya tiene asignado un deporte
	 *
	 * @param alumnoId ID del alumno
	 * @param deporte Deporte a verificar
	 * @return true si el alumno ya tiene ese deporte
	 */
	boolean alumnoTieneDeporte(Long alumnoId, String deporte);

	/**
	 * Cuenta cuántos deportes activos tiene un alumno
	 *
	 * @param alumnoId ID del alumno
	 * @return Número de deportes activos
	 */
	long contarDeportesActivos(Long alumnoId);

	/**
	 * Obtiene un AlumnoDeporte por ID con todas sus relaciones cargadas
	 *
	 * @param id ID del AlumnoDeporte
	 * @return Optional con AlumnoDeporte si existe
	 */
	Optional<AlumnoDeporte> obtenerPorIdConRelaciones(Long id);
}
