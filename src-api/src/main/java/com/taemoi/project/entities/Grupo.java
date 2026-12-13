package com.taemoi.project.entities;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import org.hibernate.annotations.DynamicUpdate;

import com.fasterxml.jackson.annotation.JsonBackReference;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** {@code @DynamicUpdate}: como en {@link Alumno}, guardar solo escribe las columnas que cambió quien guarda. */
@Entity
@DynamicUpdate
public class Grupo extends EntidadOrganizacion {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@NotBlank(message = "El nombre no puede estar en blanco")
	@Size(max = 50, message = "El nombre no puede tener más de 50 caracteres")
	private String nombre;

	private String tipo;

	/**
	 * Disciplina (V26, NOT NULL). Desde V28 es la única fuente del deporte del grupo (la columna heredada
	 * {@code deporte} se borró); el JSON expone su código como {@code deporte}. EAGER: se lee fuera de la
	 * sesión (grupos del alumno, informes), como antes la columna.
	 */
	@JsonIgnore
	@ManyToOne(fetch = FetchType.EAGER)
	@JoinColumn(name = "disciplina_id", nullable = false)
	@NotNull(message = "El deporte del grupo no puede ser nulo")
	private Disciplina disciplina;

	/**
	 * Sede del grupo (V31; NULL admitido hasta V32_1). Solo el id, fuera del JSON: las respuestas de la API no
	 * cambian. Al crear un grupo sin sede se usa la única sede activa de la escuela; con varias, hay que indicarla
	 * ({@code GestionPorSede#sedeDeAlta}). E10-4: {@code nullable = false} solo documenta la regla; Hibernate no
	 * comprueba la nulabilidad al guardar (Bean Validation en el classpath) y un grupo heredado sin sede se sigue
	 * guardando hasta que la V32_1 cierre la columna.
	 */
	@JsonIgnore
	@Column(name = "sede_id", nullable = false)
	private Long sedeId;

	// Rango de edad personalizado (opcional)
	@Column(name = "rango_edad_min")
	private Integer rangoEdadMin;

	@Column(name = "rango_edad_max")
	private Integer rangoEdadMax;

	/**
	 * V32_14, «Mostrar plazas en la web» (encendida por defecto). Apagada, los horarios públicos no llevan la ocupación
	 * ni el aforo de sus turnos, solo si están completos ({@code TurnoServiceImpl#listarTurnosDTO}). No entra en ningún
	 * cálculo de aforo. Fuera del JSON de la entidad, como {@link #sedeId}: la exponen los DTO del grupo.
	 */
	@JsonIgnore
	@Column(name = "mostrar_plazas_web", nullable = false)
	private boolean mostrarPlazasWeb = true;

	// LAZY (R2-P1): ver Alumno.grupos.
	@ManyToMany(fetch = FetchType.LAZY)
	@JoinTable(name = "alumno_grupo", joinColumns = @JoinColumn(name = "grupo_id"), inverseJoinColumns = @JoinColumn(name = "alumno_id"))
	@JsonBackReference
	private Set<Alumno> alumnos = new LinkedHashSet<>();

	@OneToMany(mappedBy = "grupo", fetch = FetchType.LAZY)
	@JsonBackReference
	private List<Turno> turnos;

	public Long getId() {
		return id;
	}

	public void setId(Long id) {
		this.id = id;
	}

	public String getNombre() {
		return nombre;
	}

	public void setNombre(String nombre) {
		this.nombre = nombre;
	}

	public String getTipo() {
		return tipo;
	}

	public void setTipo(String tipo) {
		this.tipo = tipo;
	}

	/** Código de la disciplina: el valor de la antigua columna {@code deporte}, que la API sigue devolviendo. */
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

	@JsonIgnore
	public Long getSedeId() {
		return sedeId;
	}

	public void setSedeId(Long sedeId) {
		this.sedeId = sedeId;
	}

	public Integer getRangoEdadMin() {
		return rangoEdadMin;
	}

	public void setRangoEdadMin(Integer rangoEdadMin) {
		this.rangoEdadMin = rangoEdadMin;
	}

	public Integer getRangoEdadMax() {
		return rangoEdadMax;
	}

	public void setRangoEdadMax(Integer rangoEdadMax) {
		this.rangoEdadMax = rangoEdadMax;
	}

	@JsonIgnore
	public boolean isMostrarPlazasWeb() {
		return mostrarPlazasWeb;
	}

	public void setMostrarPlazasWeb(boolean mostrarPlazasWeb) {
		this.mostrarPlazasWeb = mostrarPlazasWeb;
	}

	public Set<Alumno> getAlumnos() {
		return alumnos;
	}

	public void setAlumnos(Collection<Alumno> alumnos) {
		this.alumnos = alumnos == null ? new LinkedHashSet<>() : new LinkedHashSet<>(alumnos);
	}

	public List<Turno> getTurnos() {
		return turnos;
	}

	public void setTurnos(List<Turno> turnos) {
		this.turnos = turnos;
	}

	public void addAlumno(Alumno alumno) {
		if (alumno != null) {
			if (alumnos.stream().noneMatch(actual -> mismaEntidad(actual, alumno))) {
				alumnos.add(alumno);
			}
			if (alumno.getGrupos().stream().noneMatch(actual -> mismaEntidad(actual, this))) {
				alumno.getGrupos().add(this);
			}
		}
	}

	public void removeAlumno(Alumno alumno) {
		if (alumno != null) {
			alumnos.removeIf(actual -> mismaEntidad(actual, alumno));
			alumno.getGrupos().removeIf(actual -> mismaEntidad(actual, this));
		}
	}

	private boolean mismaEntidad(Alumno actual, Alumno objetivo) {
		return actual == objetivo || actual.getId() != null && actual.getId().equals(objetivo.getId());
	}

	private boolean mismaEntidad(Grupo actual, Grupo objetivo) {
		return actual == objetivo || actual.getId() != null && actual.getId().equals(objetivo.getId());
	}
}
