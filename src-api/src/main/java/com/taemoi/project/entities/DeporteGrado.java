package com.taemoi.project.entities;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/**
 * Grado del molde de un {@link Deporte} (V32_16). GLOBAL, sin {@code @TenantId}. Las escuelas tienen una copia en su
 * sistema enlazada por {@code grado.deporte_grado_id}. Nombre, orden, colores, {@code aplica_a} y
 * {@code requiere_examen} son de la plataforma (d576) y llegan a la escuela al activar o al sincronizar; los meses son
 * los de la federación (valor por defecto de la escuela) y el bloque del temario solo es el valor inicial de la copia.
 *
 * <p>Quitar un grado del molde lo marca {@code retirado} si alguna escuela lo tiene copiado (las copias siguen
 * enlazadas, d583); si no, se borra.
 */
@Entity
@Table(name = "deporte_grado")
public class DeporteGrado {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "deporte_id", nullable = false, updatable = false)
	private Deporte deporte;

	/** Mismo valor que {@code grado.codigo}. Único en el deporte (también entre los retirados). Fijo. */
	@Column(nullable = false, length = 40, updatable = false)
	private String codigo;

	@Column(length = 100)
	private String nombre;

	private Integer orden;

	@Column(name = "color_1", length = 7)
	private String color1;

	@Column(name = "color_2", length = 7)
	private String color2;

	@Enumerated(EnumType.STRING)
	@Column(name = "aplica_a", nullable = false, columnDefinition = "ENUM('TODOS','MENORES','ADULTOS','NINGUNO')")
	private AplicaGrado aplicaA = AplicaGrado.TODOS;

	@Column(name = "requiere_examen", nullable = false)
	private Boolean requiereExamen = Boolean.TRUE;

	/** Sin uso hoy (como {@code grado.equivalente_adulto_id}); se copia resuelto por código. */
	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "equivalente_adulto_id")
	private DeporteGrado equivalenteAdulto;

	@Column(name = "meses_minimos_menor")
	private Integer mesesMinimosMenor;

	@Column(name = "meses_minimos_adulto")
	private Integer mesesMinimosAdulto;

	@Column(name = "bloque_temario", length = 60)
	private String bloqueTemario;

	@Column(nullable = false)
	private Boolean retirado = Boolean.FALSE;

	public Long getId() {
		return id;
	}

	public Deporte getDeporte() {
		return deporte;
	}

	public void setDeporte(Deporte deporte) {
		this.deporte = deporte;
	}

	public String getCodigo() {
		return codigo;
	}

	public void setCodigo(String codigo) {
		this.codigo = codigo;
	}

	public String getNombre() {
		return nombre;
	}

	public void setNombre(String nombre) {
		this.nombre = nombre;
	}

	public Integer getOrden() {
		return orden;
	}

	public void setOrden(Integer orden) {
		this.orden = orden;
	}

	public String getColor1() {
		return color1;
	}

	public void setColor1(String color1) {
		this.color1 = color1;
	}

	public String getColor2() {
		return color2;
	}

	public void setColor2(String color2) {
		this.color2 = color2;
	}

	public AplicaGrado getAplicaA() {
		return aplicaA;
	}

	public void setAplicaA(AplicaGrado aplicaA) {
		this.aplicaA = aplicaA;
	}

	public Boolean getRequiereExamen() {
		return requiereExamen;
	}

	public void setRequiereExamen(Boolean requiereExamen) {
		this.requiereExamen = requiereExamen;
	}

	public DeporteGrado getEquivalenteAdulto() {
		return equivalenteAdulto;
	}

	public void setEquivalenteAdulto(DeporteGrado equivalenteAdulto) {
		this.equivalenteAdulto = equivalenteAdulto;
	}

	public Integer getMesesMinimosMenor() {
		return mesesMinimosMenor;
	}

	public void setMesesMinimosMenor(Integer mesesMinimosMenor) {
		this.mesesMinimosMenor = mesesMinimosMenor;
	}

	public Integer getMesesMinimosAdulto() {
		return mesesMinimosAdulto;
	}

	public void setMesesMinimosAdulto(Integer mesesMinimosAdulto) {
		this.mesesMinimosAdulto = mesesMinimosAdulto;
	}

	public String getBloqueTemario() {
		return bloqueTemario;
	}

	public void setBloqueTemario(String bloqueTemario) {
		this.bloqueTemario = bloqueTemario;
	}

	public Boolean getRetirado() {
		return retirado;
	}

	public void setRetirado(Boolean retirado) {
		this.retirado = retirado;
	}
}
