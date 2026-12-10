package com.taemoi.project.dtos;

import java.time.LocalDate;
import java.time.Period;
import java.time.ZoneId;
import java.util.Date;

import com.taemoi.project.entities.AlumnoDeporte;

public class AlumnoDeporteDTO {

	// Identity and sport
	private Long id;
	private String deporte;

	// Grade data (per-sport)
	private String grado; // TipoGrado como String
	private Date fechaGrado;
	private Boolean aptoParaExamen;
	/**
	 * «Cumple tiempo»: la inscripción activa lleva en su grado los meses requeridos (sea apta o no), con la misma regla
	 * que el filtro {@code cumpleTiempo} del listado y los PDF. Aditivo y solo de salida: lo rellenan el listado
	 * paginado {@code GET /api/alumnos} (true o false) y {@code GET /api/alumnos/{id}/deportes}, lo lea la familia o el
	 * panel (área de familias, H5: solo en inscripciones activas donde se puede medir); en las demás respuestas va nulo
	 * y no sale ({@code NON_NULL}).
	 */
	@com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
	@com.fasterxml.jackson.annotation.JsonProperty(access = com.fasterxml.jackson.annotation.JsonProperty.Access.READ_ONLY)
	private Boolean cumpleTiempo;
	/**
	 * Área de familias (H5): meses naturales que le faltan para cumplir el tiempo en el grado, redondeados hacia arriba
	 * ({@code 0} cuando {@code cumpleTiempo} es true). Solo de salida y solo en {@code GET /api/alumnos/{id}/deportes}
	 * (familia o panel), junto a {@code cumpleTiempo}; si no se puede medir (de baja, sin grado, grado sin meses,
	 * disciplina sin grados) o el cálculo falla, no sale ({@code NON_NULL}).
	 */
	@com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
	@com.fasterxml.jackson.annotation.JsonProperty(access = com.fasterxml.jackson.annotation.JsonProperty.Access.READ_ONLY)
	private Integer mesesParaCumplirTiempo;
	// Rallas hacia el examen (V32_8): medias de 0 a 10 si se usan; null si no (disciplina apagada, sin grado, PUM o DAN)
	private Integer mediasRallas;
	private Boolean aplicaRallas;

	// Status and dates
	private Boolean activo;
	private Boolean principal;
	private Date fechaAlta;
	private Date fechaAltaInicial; // For seniority calculation
	private Date fechaBaja;
	private String antiguedad; // Tiempo en el deporte (calculado from fechaAltaInicial)

	// Tarifa (per-sport)
	private String tipoTarifa; // TipoTarifa as String
	private Double cuantiaTarifa;
	/** d597: la cuantía no es el precio de la tarifa con el rol (no sigue el precio de la sede). */
	private Boolean cuantiaPersonalizada;
	private String rolFamiliar; // RolFamiliar as String
	private String grupoFamiliar;

	// Competitor data (per-sport)
	private Boolean competidor;
	private Date fechaAltaCompeticion;
	private Date fechaAltaCompetidorInicial;
	private String antiguedadCompetidor; // Tiempo como competidor (calculado from fechaAltaCompetidorInicial)
	private String categoria; // Category name for competitors (per-sport)
	private Double peso;
	private Date fechaPeso;

	// License data (per-sport)
	private Boolean tieneLicencia;
	private Integer numeroLicencia;
	private Date fechaLicencia;

	// Constructor vacío
	public AlumnoDeporteDTO() {
	}

	/**
	 * Convierte una entidad AlumnoDeporte a DTO
	 * UPDATED: Now includes all per-sport fields (tarifa, licencia, competidor, etc.)
	 * and uses fechaAltaInicial from AlumnoDeporte (not from Alumno) for antiguedad calculation
	 *
	 * @param alumnoDeporte La entidad AlumnoDeporte a convertir
	 * @return El DTO convertido
	 */
	public static AlumnoDeporteDTO deAlumnoDeporte(AlumnoDeporte alumnoDeporte) {
		if (alumnoDeporte == null) {
			return null;
		}
		return rellenar(new AlumnoDeporteDTO(), alumnoDeporte);
	}

	private static AlumnoDeporteDTO rellenar(AlumnoDeporteDTO dto, AlumnoDeporte alumnoDeporte) {

		// Identity and sport
		dto.setId(alumnoDeporte.getId());
		dto.setDeporte(alumnoDeporte.getDeporte());

		// Grade data
		dto.setGrado(alumnoDeporte.getGrado() != null ? alumnoDeporte.getGrado().getCodigo() : null);
		dto.setFechaGrado(alumnoDeporte.getFechaGrado());
		dto.setAptoParaExamen(alumnoDeporte.getAptoParaExamen());
		dto.setAplicaRallas(alumnoDeporte.aplicaRallas());
		dto.setMediasRallas(alumnoDeporte.mediasRallasVisibles());

		// Status and dates
		dto.setActivo(alumnoDeporte.getActivo());
		dto.setPrincipal(alumnoDeporte.getPrincipal());
		dto.setFechaAlta(alumnoDeporte.getFechaAlta());
		dto.setFechaAltaInicial(alumnoDeporte.getFechaAltaInicial());
		dto.setFechaBaja(alumnoDeporte.getFechaBaja());

		// FIXED: Use fechaAltaInicial from AlumnoDeporte entity (per-sport) instead of Alumno (general)
		Date fechaParaAntiguedad = alumnoDeporte.getFechaAltaInicial() != null
			? alumnoDeporte.getFechaAltaInicial()
			: alumnoDeporte.getFechaAlta();
		dto.setAntiguedad(calcularAntiguedad(fechaParaAntiguedad, alumnoDeporte.getFechaBaja()));

		// Tarifa (per-sport)
		dto.setTipoTarifa(alumnoDeporte.getCodigoTarifa());
		dto.setCuantiaTarifa(alumnoDeporte.getCuantiaTarifa());
		dto.setCuantiaPersonalizada(alumnoDeporte.getCuantiaPersonalizada());
		dto.setRolFamiliar(alumnoDeporte.getRolFamiliar() != null ? alumnoDeporte.getRolFamiliar().name() : null);
		dto.setGrupoFamiliar(alumnoDeporte.getGrupoFamiliar());

		// Competitor data (per-sport)
		dto.setCompetidor(alumnoDeporte.getCompetidor());
		dto.setFechaAltaCompeticion(alumnoDeporte.getFechaAltaCompeticion());
		dto.setFechaAltaCompetidorInicial(alumnoDeporte.getFechaAltaCompetidorInicial());

		// Calculate antiguedadCompetidor if the student is a competitor
		if (Boolean.TRUE.equals(alumnoDeporte.getCompetidor())) {
			Date fechaParaAntiguedadCompetidor = alumnoDeporte.getFechaAltaCompetidorInicial() != null
				? alumnoDeporte.getFechaAltaCompetidorInicial()
				: alumnoDeporte.getFechaAltaCompeticion();
			dto.setAntiguedadCompetidor(calcularAntiguedad(fechaParaAntiguedadCompetidor, null));
		}

		// Categoria (per-sport)
		dto.setCategoria(alumnoDeporte.getCategoria() != null ? alumnoDeporte.getCategoria().getNombre() : null);

		dto.setPeso(alumnoDeporte.getPeso());
		dto.setFechaPeso(alumnoDeporte.getFechaPeso());

		// License data (per-sport)
		dto.setTieneLicencia(alumnoDeporte.getTieneLicencia());
		dto.setNumeroLicencia(alumnoDeporte.getNumeroLicencia());
		dto.setFechaLicencia(alumnoDeporte.getFechaLicencia());

		return dto;
	}

	/**
	 * @deprecated Use deAlumnoDeporte(AlumnoDeporte) instead.
	 * This method is kept for backward compatibility but should not be used.
	 */
	@Deprecated
	public static AlumnoDeporteDTO deAlumnoDeporte(AlumnoDeporte alumnoDeporte, Date fechaAltaInicialAlumno) {
		// Just delegate to the new method that uses fechaAltaInicial from AlumnoDeporte
		return deAlumnoDeporte(alumnoDeporte);
	}

	/**
	 * Calcula la antigüedad en el deporte
	 */
	private static String calcularAntiguedad(Date fechaAlta, Date fechaBaja) {
		if (fechaAlta == null) {
			return "N/A";
		}

		// Convertir a java.util.Date si es java.sql.Date
		java.util.Date utilFechaAlta = fechaAlta instanceof java.sql.Date
				? new java.util.Date(fechaAlta.getTime())
				: fechaAlta;

		java.util.Date utilFechaBaja = fechaBaja != null
				? (fechaBaja instanceof java.sql.Date ? new java.util.Date(fechaBaja.getTime()) : fechaBaja)
				: null;

		LocalDate inicio = utilFechaAlta.toInstant().atZone(ZoneId.systemDefault()).toLocalDate();
		LocalDate fin = utilFechaBaja != null
				? utilFechaBaja.toInstant().atZone(ZoneId.systemDefault()).toLocalDate()
				: LocalDate.now();

		Period periodo = Period.between(inicio, fin);
		int anos = periodo.getYears();
		int meses = periodo.getMonths();

		if (anos == 0 && meses == 0) {
			return "Menos de 1 mes";
		} else if (anos == 0) {
			return meses + (meses == 1 ? " mes" : " meses");
		} else if (meses == 0) {
			return anos + (anos == 1 ? " año" : " años");
		} else {
			return anos + (anos == 1 ? " año" : " años") + " " + meses + (meses == 1 ? " mes" : " meses");
		}
	}

	// Getters y Setters

	public Long getId() {
		return id;
	}

	public void setId(Long id) {
		this.id = id;
	}

	public String getDeporte() {
		return deporte;
	}

	public void setDeporte(String deporte) {
		this.deporte = deporte;
	}

	public String getGrado() {
		return grado;
	}

	public void setGrado(String grado) {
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

	public Boolean getCumpleTiempo() {
		return cumpleTiempo;
	}

	public void setCumpleTiempo(Boolean cumpleTiempo) {
		this.cumpleTiempo = cumpleTiempo;
	}

	public Integer getMesesParaCumplirTiempo() {
		return mesesParaCumplirTiempo;
	}

	public void setMesesParaCumplirTiempo(Integer mesesParaCumplirTiempo) {
		this.mesesParaCumplirTiempo = mesesParaCumplirTiempo;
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

	public Date getFechaBaja() {
		return fechaBaja;
	}

	public void setFechaBaja(Date fechaBaja) {
		this.fechaBaja = fechaBaja;
	}

	public String getAntiguedad() {
		return antiguedad;
	}

	public void setAntiguedad(String antiguedad) {
		this.antiguedad = antiguedad;
	}

	public Date getFechaAltaInicial() {
		return fechaAltaInicial;
	}

	public void setFechaAltaInicial(Date fechaAltaInicial) {
		this.fechaAltaInicial = fechaAltaInicial;
	}

	public String getTipoTarifa() {
		return tipoTarifa;
	}

	public void setTipoTarifa(String tipoTarifa) {
		this.tipoTarifa = tipoTarifa;
	}

	public Boolean getCuantiaPersonalizada() {
		return cuantiaPersonalizada;
	}

	public void setCuantiaPersonalizada(Boolean cuantiaPersonalizada) {
		this.cuantiaPersonalizada = cuantiaPersonalizada;
	}

	public Double getCuantiaTarifa() {
		return cuantiaTarifa;
	}

	public void setCuantiaTarifa(Double cuantiaTarifa) {
		this.cuantiaTarifa = cuantiaTarifa;
	}

	public String getRolFamiliar() {
		return rolFamiliar;
	}

	public void setRolFamiliar(String rolFamiliar) {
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

	public String getAntiguedadCompetidor() {
		return antiguedadCompetidor;
	}

	public void setAntiguedadCompetidor(String antiguedadCompetidor) {
		this.antiguedadCompetidor = antiguedadCompetidor;
	}

	public String getCategoria() {
		return categoria;
	}

	public void setCategoria(String categoria) {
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

	/** Medias rallas hacia el examen (0 a 10), solo lectura; {@code null} si las rallas no se usan. */
	public Integer getMediasRallas() {
		return mediasRallas;
	}

	public void setMediasRallas(Integer mediasRallas) {
		this.mediasRallas = mediasRallas;
	}

	/** Las rallas se usan: disciplina con rallas activas, con grado y que no es PUM ni DAN. */
	public Boolean getAplicaRallas() {
		return aplicaRallas;
	}

	public void setAplicaRallas(Boolean aplicaRallas) {
		this.aplicaRallas = aplicaRallas;
	}
}
