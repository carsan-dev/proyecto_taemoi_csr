package com.taemoi.project.services;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.entities.RolFamiliar;
import com.taemoi.project.entities.Tarifa;

/**
 * Tarifas de la organización activa (tabla {@code tarifa}).
 *
 * <p>Sustituye a {@code TipoTarifa} + {@code TarifaConfig} desde V27: las altas y cambios de tarifa
 * escriben {@code alumno_deporte.tarifa_id} (la única columna desde V28) y la cuantía por defecto sale de
 * aquí. Los tests de paridad comprueban que da lo mismo
 * que {@code TarifaConfig} para Taemoi.
 *
 * <p>Regla del importe ({@link #calcularImporte}), la de {@code TarifaConfig.obtenerCuantiaConRol}
 * expresada con datos:
 * <ul>
 * <li>{@code PADRE}/{@code MADRE} y la tarifa tiene {@code importe_adulto}: ese importe.</li>
 * <li>{@code HIJO}/{@code HIJA} y la tarifa tiene {@code importe_menor}: ese importe.</li>
 * <li>En cualquier otro caso (sin rol, {@code NINGUNO}, o tarifa sin importes por rol):
 * {@code importe}.</li>
 * </ul>
 * La edad del alumno no interviene: {@code TarifaConfig} tampoco la usa ({@code PADRES_HIJOS}
 * depende del rol, {@code HERMANOS} es fijo por miembro).
 */
public interface TarifasService {

	Optional<Tarifa> buscarPorCodigo(String codigo);

	/** @throws IllegalArgumentException si el código es nulo o no existe en la organización activa. */
	Tarifa obtenerPorCodigo(String codigo);

	/** Tarifas activas, en el orden del catálogo ({@code tarifa.orden}, después {@code id}). */
	List<Tarifa> listarActivas();

	/** Todas las tarifas (también inactivas), en el orden del catálogo ({@code tarifa.orden}, después {@code id}). */
	List<Tarifa> listarTodas();

	/**
	 * Importe general de la tarifa (como {@code TarifaConfig.obtenerCuantia}). NULL si la tarifa no tiene precio
	 * (V32_18).
	 *
	 * @throws IllegalArgumentException si el código es nulo o no existe.
	 */
	BigDecimal obtenerImporte(String codigoTarifa);

	/**
	 * Importe según el rol familiar (como {@code TarifaConfig.obtenerCuantiaConRol}). NULL si la tarifa no tiene precio
	 * para ese rol (V32_18).
	 *
	 * @throws IllegalArgumentException si el código es nulo o no existe.
	 */
	BigDecimal obtenerImporte(String codigoTarifa, RolFamiliar rolFamiliar);

	/** Regla de la clase sobre una tarifa ya cargada (no consulta la base). */
	BigDecimal calcularImporte(Tarifa tarifa, RolFamiliar rolFamiliar);

	/**
	 * Si la tarifa se admite en la disciplina (como {@code PreinscripcionService.validarDatosDeporte}):
	 * tarifa sin disciplina, o con esa disciplina.
	 *
	 * @throws IllegalArgumentException si la tarifa es nula o no existe.
	 */
	boolean admiteDisciplina(String codigoTarifa, String codigoDisciplina);

	/**
	 * Valida un código de tarifa recibido en una petición: lo devuelve si la organización activa tiene esa
	 * tarifa.
	 *
	 * @throws IllegalArgumentException con el texto de {@code TipoTarifa.valueOf} si no la tiene (lo que
	 *         devolvía el código anterior: en Taemoi, las tarifas de la organización son las del enum).
	 */
	String validarCodigo(String codigoTarifa);

	/**
	 * Escribe la tarifa de una inscripción por su código ({@code tarifa_id}, la tarifa de la organización
	 * activa). Código nulo: sin tarifa. Desde V28 no hay columna {@code tipo_tarifa}.
	 *
	 * <p>Como {@link #asignarTarifa(AlumnoDeporte, String, RolFamiliar)} con el rol que ya tiene la inscripción.
	 *
	 * @throws IllegalArgumentException (texto de {@link #validarCodigo}) si la organización no tiene la tarifa, o
	 *         (d593) si la tarifa CAMBIA a una desactivada o sin precio.
	 */
	void asignarTarifa(AlumnoDeporte inscripcion, String codigoTarifa);

	/**
	 * Escribe la tarifa de una inscripción por su código. Si la tarifa cambia (otra tarifa, o la inscripción no tenía),
	 * exige que se pueda asignar ({@link #exigirAsignable}) con el rol familiar que tendrá la inscripción y (d597) pone
	 * la cuantía de la tarifa con ese rol ({@link #calcularImporte}) y la marca como NO personalizada. Si es la MISMA
	 * tarifa que ya tiene, no la valida ni toca la cuantía ni la marca: una inscripción que ya tiene una tarifa la
	 * conserva aunque después se desactive (las mensualidades cobran {@code alumno_deporte.cuantia_tarifa}, no el
	 * importe de la tarifa). Sin código (sin tarifa): la cuantía no cambia y la marca queda en FALSE.
	 *
	 * @throws IllegalArgumentException si la organización no tiene la tarifa, o si cambia a una desactivada o sin
	 *         precio para ese rol.
	 */
	void asignarTarifa(AlumnoDeporte inscripcion, String codigoTarifa, RolFamiliar rolFamiliar);

	/**
	 * d597: cuantía escrita a mano (la ficha, el alta, la preinscripción). Si cambia respecto de la que tiene la
	 * inscripción, la escribe y la marca como personalizada si no es el precio de su tarifa con su rol
	 * ({@link #esCuantiaPersonalizada}). Si es la MISMA cuantía, no toca la marca: guardar sin cambiarla no convierte en
	 * personalizada una cuantía que se ha quedado atrás tras cambiar el precio de la tarifa.
	 */
	void fijarCuantia(AlumnoDeporte inscripcion, Double cuantia);

	/**
	 * d597: cambia el rol familiar de una inscripción. Solo si el precio de su tarifa con el rol nuevo es distinto del
	 * del rol anterior vuelve a decidir la marca ({@link #esCuantiaPersonalizada}); si es el mismo, la marca se queda.
	 * La cuantía no cambia. Mismo rol: no toca nada.
	 */
	void cambiarRolFamiliar(AlumnoDeporte inscripcion, RolFamiliar rolFamiliar);

	/**
	 * d597 (sustituye la comparación de D6-27 en el resolutor de la mensualidad; la misma regla rellena V32_19): una
	 * cuantía es personalizada si hay tarifa y cuantía y la cuantía, redondeada a 2 decimales (HALF_UP sobre su valor
	 * decimal, {@code BigDecimal.valueOf}), no es el importe de la tarifa con el rol ({@link #calcularImporte}), o si la
	 * tarifa no tiene importe para ese rol (esa cuantía no puede venir de la tarifa). Sin tarifa o sin cuantía: no.
	 */
	boolean esCuantiaPersonalizada(Tarifa tarifa, RolFamiliar rolFamiliar, Double cuantia);

	/**
	 * d593: una tarifa solo se asigna a un alumno si está activa y tiene precio para su rol familiar
	 * ({@link #calcularImporte} no nulo: las tarifas por defecto de una escuela nueva nacen sin precio).
	 *
	 * @throws IllegalArgumentException con un mensaje para la pantalla si no se puede asignar.
	 */
	void exigirAsignable(Tarifa tarifa, RolFamiliar rolFamiliar);

	/**
	 * Si la tarifa exige rol familiar (la preinscripción lo pide): tiene importes por rol
	 * ({@code PADRES_HIJOS} en Taemoi).
	 */
	boolean requiereRolFamiliar(Tarifa tarifa);

	/**
	 * Si la tarifa exige grupo familiar (la preinscripción lo pide). Regla heredada por código
	 * ({@code HERMANOS}): la tabla no tiene todavía una columna para ello.
	 */
	boolean requiereGrupoFamiliar(Tarifa tarifa);
}
