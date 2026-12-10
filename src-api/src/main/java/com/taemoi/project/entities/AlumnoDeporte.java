package com.taemoi.project.entities;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonManagedReference;
import com.fasterxml.jackson.annotation.JsonProperty;

import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;
import jakarta.persistence.Temporal;
import jakarta.persistence.TemporalType;
import jakarta.persistence.UniqueConstraint;
import jakarta.validation.constraints.NotNull;

/**
 * Inscripción de un alumno en una disciplina.
 *
 * <p>{@code @DynamicUpdate} (rallas hacia el examen, V32_8): el {@code UPDATE} de la entidad solo lleva las columnas que
 * cambió quien la guarda. «Apto desde la hoja» es una sentencia aparte ({@code AlumnoDeporteRepository
 * #marcarAptoConRallasCompletas}); sin esto, otra ruta que hubiera cargado la inscripción antes y la guardara por otro
 * campo (tarifa, licencia, fecha de grado…) devolvería {@code apto_para_examen} al valor leído.
 */
@Entity
@DynamicUpdate
@Table(name = "alumno_deporte",
	uniqueConstraints = @UniqueConstraint(name = "uk_alumno_deporte_alumno_disciplina",
		columnNames = {"alumno_id", "disciplina_id"}),
	indexes = {
		@Index(name = "idx_alumno_deporte_alumno_id", columnList = "alumno_id"),
		@Index(name = "idx_alumno_deporte_disciplina", columnList = "disciplina_id"),
		@Index(name = "idx_alumno_deporte_disciplina_apto", columnList = "disciplina_id, apto_para_examen")
	})
public class AlumnoDeporte extends EntidadOrganizacion {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "alumno_id", nullable = false)
	@JsonIgnore
	private Alumno alumno;

	/**
	 * Disciplina (V26, NOT NULL). Desde V28 es la única fuente del deporte: la columna heredada
	 * {@code deporte} se borró y el JSON expone su código como {@code deporte} ({@link #getDeporte()}).
	 * EAGER: el código del deporte se lee también fuera de la sesión (respuestas, correos, informes), como
	 * antes la columna.
	 */
	@JsonIgnore
	@ManyToOne(fetch = FetchType.EAGER)
	@JoinColumn(name = "disciplina_id", nullable = false)
	@NotNull(message = "El deporte no puede ser nulo")
	private Disciplina disciplina;

	@ManyToOne(fetch = FetchType.EAGER)
	@JoinColumn(name = "grado_id")
	@JsonManagedReference
	private Grado grado;

	@Temporal(TemporalType.DATE)
	private Date fechaGrado;

	@Column(name = "apto_para_examen", nullable = false)
	@NotNull(message = "El campo aptoParaExamen no puede ser nulo")
	private Boolean aptoParaExamen = false;

	/**
	 * «Apto quitado a mano» (V32_11): la última decisión sobre el apto fue una persona quitándolo (interruptor a no o
	 * bajar desde las 10 medias). Con {@code TRUE}, la tarea nocturna «apto por tiempo» no vuelve a poner el apto ni lo
	 * recalculan los cambios de fecha de grado; el cambio de grado y el apto puesto por una persona lo limpian. Se escribe
	 * siempre junto con {@link #aptoParaExamen}, en la misma sentencia ({@link #quitarAptoAMano()},
	 * {@link #ponerAptoAMano()} o las sentencias atómicas de {@code AlumnoDeporteRepository}). Nunca sale en el JSON.
	 */
	@JsonIgnore
	@Column(name = "apto_quitado_a_mano", nullable = false)
	private Boolean aptoQuitadoAMano = false;

	@Column(nullable = false)
	@NotNull(message = "El campo activo no puede ser nulo")
	private Boolean activo = true;

	@Column(nullable = false)
	@NotNull(message = "El campo principal no puede ser nulo")
	private Boolean principal = false;

	@Temporal(TemporalType.DATE)
	private Date fechaAlta;

	@Temporal(TemporalType.DATE)
	private Date fechaAltaInicial;

	@Temporal(TemporalType.DATE)
	private Date fechaBaja;

	/**
	 * Tarifa del catálogo (V24). Desde V28 es la única fuente: la columna heredada {@code tipo_tarifa} se
	 * borró y el JSON expone su código como {@code tipoTarifa} ({@link #getTipoTarifa()}). EAGER por la misma
	 * razón que {@link #disciplina}.
	 */
	@JsonIgnore
	@ManyToOne(fetch = FetchType.EAGER)
	@JoinColumn(name = "tarifa_id")
	private Tarifa tarifa;

	private Double cuantiaTarifa;

	/**
	 * «Cuantía personalizada» (d597, V32_19): la cuantía no es el precio de la tarifa con el rol (un descuento o una
	 * cuantía escrita a mano). Decide la mensualidad con tarifa por sede ({@code ResolutorCuantiaMensualidad}): FALSE
	 * cobra el precio de la sede; TRUE, la cuantía tal cual (D6-28). La escriben {@code TarifasService.asignarTarifa}
	 * (cambiar la tarifa: FALSE), {@code fijarCuantia} y {@code cambiarRolFamiliar}; cambiar el precio de la tarifa no la
	 * toca. Fuera del JSON de la entidad: el DTO de la inscripción la expone.
	 */
	@JsonIgnore
	@Column(name = "cuantia_personalizada", nullable = false)
	private Boolean cuantiaPersonalizada = false;

	@Enumerated(EnumType.STRING)
	private RolFamiliar rolFamiliar;

	private String grupoFamiliar;

	@Column(nullable = false)
	@NotNull(message = "Si es competidor o no debe ser true o false, no null")
	private Boolean competidor = false;

	@Temporal(TemporalType.DATE)
	private Date fechaAltaCompeticion;

	@Temporal(TemporalType.DATE)
	private Date fechaAltaCompetidorInicial;

	@ManyToOne
	@JoinColumn(name = "categoria_id")
	private Categoria categoria;

	private Double peso;

	@Temporal(TemporalType.DATE)
	private Date fechaPeso;

	@Column(nullable = false)
	@NotNull(message = "tieneLicencia debe ser true o false, no null")
	private Boolean tieneLicencia = false;

	private Integer numeroLicencia;

	@Temporal(TemporalType.DATE)
	private Date fechaLicencia;

	@OneToMany(mappedBy = "alumnoDeporte", cascade = CascadeType.ALL, orphanRemoval = true)
	private List<AlumnoConvocatoria> convocatorias = new ArrayList<>();

	/**
	 * Medias rallas hacia el examen (V32_8, decisiones 510-513): 0 a 10. Solo LECTURA desde la entidad: la columna no
	 * entra en el INSERT (la base pone 0) ni en el UPDATE de la entidad, para que guardar la inscripción por otra ruta
	 * (tarifa, licencia, apto…) nunca pise un paso dado a la vez. Solo la cambian las sentencias atómicas de
	 * {@code RallasService} y {@code AlumnoDeporteRepository}. Nunca sale en el JSON de la entidad: los DTO deciden si
	 * se ve ({@link #mediasRallasVisibles()}).
	 */
	@JsonIgnore
	@JdbcTypeCode(SqlTypes.TINYINT)
	@Column(name = "medias_rallas", nullable = false, insertable = false, updatable = false)
	private Integer mediasRallas = 0;

	public Long getId() {
		return id;
	}

	public void setId(Long id) {
		this.id = id;
	}

	public Alumno getAlumno() {
		return alumno;
	}

	public void setAlumno(Alumno alumno) {
		this.alumno = alumno;
	}

	/**
	 * Código de la disciplina ({@code TAEKWONDO}…): el valor que tenía la columna {@code deporte} y que la API
	 * sigue devolviendo en el campo {@code deporte}. Null si no hay disciplina.
	 */
	@JsonProperty("deporte")
	public String getDeporte() {
		return disciplina == null ? null : disciplina.getCodigo();
	}

	public Disciplina getDisciplina() {
		return disciplina;
	}

	public void setDisciplina(Disciplina disciplina) {
		this.disciplina = disciplina;
	}

	public Grado getGrado() {
		return grado;
	}

	public void setGrado(Grado grado) {
		this.grado = grado;
	}

	public Date getFechaGrado() {
		return fechaGrado;
	}

	public void setFechaGrado(Date fechaGrado) {
		this.fechaGrado = fechaGrado;
	}

	public Boolean getAptoParaExamen() {
		return aptoParaExamen;
	}

	public void setAptoParaExamen(Boolean aptoParaExamen) {
		this.aptoParaExamen = aptoParaExamen;
	}

	/** Si la última decisión sobre el apto fue una persona quitándolo ({@link #aptoQuitadoAMano}). */
	@JsonIgnore
	public Boolean getAptoQuitadoAMano() {
		return aptoQuitadoAMano;
	}

	@JsonIgnore
	public void setAptoQuitadoAMano(Boolean aptoQuitadoAMano) {
		this.aptoQuitadoAMano = aptoQuitadoAMano;
	}

	/** Una persona quita el apto: sin apto y con el indicador, que se guardan juntos. */
	public void quitarAptoAMano() {
		this.aptoParaExamen = false;
		this.aptoQuitadoAMano = true;
	}

	/** Una persona pone el apto: apto y sin el indicador. */
	public void ponerAptoAMano() {
		this.aptoParaExamen = true;
		this.aptoQuitadoAMano = false;
	}

	/**
	 * Apto recalculado sin una persona (cambio de grado o de fecha de grado): si una persona lo quitó o no cumple los
	 * meses, sin apto, como siempre. Si cumple los meses, apto solo si la regla automática lo permite
	 * ({@link #permiteAptoAutomatico()}: nunca en PUM ni DAN; con rallas, solo con las 10 medias); si no lo permite, se
	 * queda como estaba: ni lo pone ni quita el que puso una persona. No toca el indicador.
	 */
	public void recalcularApto(boolean cumpleLosMeses, boolean reglaAutomaticaLoPermite) {
		if (!cumpleLosMeses || Boolean.TRUE.equals(aptoQuitadoAMano)) {
			this.aptoParaExamen = false;
		} else if (reglaAutomaticaLoPermite) {
			this.aptoParaExamen = true;
		}
	}

	public Boolean getActivo() {
		return activo;
	}

	public void setActivo(Boolean activo) {
		this.activo = activo;
	}

	public Boolean getPrincipal() {
		return principal;
	}

	public void setPrincipal(Boolean principal) {
		this.principal = principal;
	}

	public Date getFechaAlta() {
		return fechaAlta;
	}

	public void setFechaAlta(Date fechaAlta) {
		this.fechaAlta = fechaAlta;
	}

	public Date getFechaAltaInicial() {
		return fechaAltaInicial;
	}

	public void setFechaAltaInicial(Date fechaAltaInicial) {
		this.fechaAltaInicial = fechaAltaInicial;
	}

	public Date getFechaBaja() {
		return fechaBaja;
	}

	public void setFechaBaja(Date fechaBaja) {
		this.fechaBaja = fechaBaja;
	}

	public List<AlumnoConvocatoria> getConvocatorias() {
		return convocatorias;
	}

	/** Medias rallas guardadas (0 a 10), también si hoy no se ven (disciplina apagada, sin grado, PUM o DAN). */
	@JsonIgnore
	public Integer getMediasRallas() {
		return mediasRallas;
	}

	/**
	 * Solo para dejar en memoria lo que ya escribió una sentencia atómica (la columna no se actualiza desde la
	 * entidad). Fuera de 0 a 10, error de programación.
	 */
	public void reflejarMediasRallas(int medias) {
		if (medias < ReglaRallas.MINIMO || medias > ReglaRallas.MAXIMO) {
			throw new IllegalStateException("Medias rayas fuera de rango: " + medias);
		}
		this.mediasRallas = medias;
	}

	/** Las rallas se usan en esta inscripción: disciplina con rallas activas, con grado y grado que no es PUM ni DAN. */
	@JsonIgnore
	public boolean aplicaRallas() {
		return ReglaRallas.aplica(disciplina == null ? null : disciplina.getRallasActivas(),
				grado == null ? null : grado.getCodigo());
	}

	/**
	 * La regla del apto automático lo permite (además del tiempo, que no mira): {@link ReglaRallas#permiteAptoAutomatico}
	 * con la disciplina, el grado y las medias rallas guardadas de esta inscripción.
	 */
	@JsonIgnore
	public boolean permiteAptoAutomatico() {
		return ReglaRallas.permiteAptoAutomatico(disciplina == null ? null : disciplina.getRallasActivas(),
				grado == null ? null : grado.getCodigo(), mediasRallas);
	}

	/** Medias rallas si se usan ({@link #aplicaRallas()}); si no, {@code null} (se conservan, ocultas). */
	@JsonIgnore
	public Integer mediasRallasVisibles() {
		return aplicaRallas() ? (mediasRallas == null ? 0 : mediasRallas) : null;
	}

	public void setConvocatorias(List<AlumnoConvocatoria> convocatorias) {
		this.convocatorias = convocatorias;
	}

	/**
	 * Código de la tarifa: el valor que tenía la columna {@code tipo_tarifa} (Taemoi) y que la API sigue
	 * devolviendo en el campo {@code tipoTarifa}. Null si no hay tarifa.
	 */
	@JsonProperty("tipoTarifa")
	public String getTipoTarifa() {
		return getCodigoTarifa();
	}

	public Tarifa getTarifa() {
		return tarifa;
	}

	public void setTarifa(Tarifa tarifa) {
		this.tarifa = tarifa;
	}

	/** Código de la tarifa del catálogo; null si no hay tarifa. */
	@JsonIgnore
	public String getCodigoTarifa() {
		return tarifa == null ? null : tarifa.getCodigo();
	}

	public Double getCuantiaTarifa() {
		return cuantiaTarifa;
	}

	public void setCuantiaTarifa(Double cuantiaTarifa) {
		this.cuantiaTarifa = cuantiaTarifa;
	}

	public Boolean getCuantiaPersonalizada() {
		return cuantiaPersonalizada;
	}

	public void setCuantiaPersonalizada(Boolean cuantiaPersonalizada) {
		this.cuantiaPersonalizada = cuantiaPersonalizada;
	}

	public RolFamiliar getRolFamiliar() {
		return rolFamiliar;
	}

	public void setRolFamiliar(RolFamiliar rolFamiliar) {
		this.rolFamiliar = rolFamiliar;
	}

	public String getGrupoFamiliar() {
		return grupoFamiliar;
	}

	public void setGrupoFamiliar(String grupoFamiliar) {
		this.grupoFamiliar = grupoFamiliar;
	}

	public Boolean getCompetidor() {
		return competidor;
	}

	public void setCompetidor(Boolean competidor) {
		this.competidor = competidor;
	}

	public Date getFechaAltaCompeticion() {
		return fechaAltaCompeticion;
	}

	public void setFechaAltaCompeticion(Date fechaAltaCompeticion) {
		this.fechaAltaCompeticion = fechaAltaCompeticion;
	}

	public Date getFechaAltaCompetidorInicial() {
		return fechaAltaCompetidorInicial;
	}

	public void setFechaAltaCompetidorInicial(Date fechaAltaCompetidorInicial) {
		this.fechaAltaCompetidorInicial = fechaAltaCompetidorInicial;
	}

	public Categoria getCategoria() {
		return categoria;
	}

	public void setCategoria(Categoria categoria) {
		this.categoria = categoria;
	}

	public Double getPeso() {
		return peso;
	}

	public void setPeso(Double peso) {
		this.peso = peso;
	}

	public Date getFechaPeso() {
		return fechaPeso;
	}

	public void setFechaPeso(Date fechaPeso) {
		this.fechaPeso = fechaPeso;
	}

	public Boolean getTieneLicencia() {
		return tieneLicencia;
	}

	public void setTieneLicencia(Boolean tieneLicencia) {
		this.tieneLicencia = tieneLicencia;
	}

	public Integer getNumeroLicencia() {
		return numeroLicencia;
	}

	public void setNumeroLicencia(Integer numeroLicencia) {
		this.numeroLicencia = numeroLicencia;
	}

	public Date getFechaLicencia() {
		return fechaLicencia;
	}

	public void setFechaLicencia(Date fechaLicencia) {
		this.fechaLicencia = fechaLicencia;
	}
}
