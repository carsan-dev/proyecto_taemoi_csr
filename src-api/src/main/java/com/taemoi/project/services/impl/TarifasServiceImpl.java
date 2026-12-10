package com.taemoi.project.services.impl;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.taemoi.project.entities.AlumnoDeporte;
import com.taemoi.project.entities.RolFamiliar;
import com.taemoi.project.entities.Tarifa;
import com.taemoi.project.repositories.TarifaRepository;
import com.taemoi.project.services.CatalogoLegadoTaemoi;
import com.taemoi.project.services.TarifasService;

/**
 * Sin {@code @Transactional} de clase: {@link #calcularImporte} no toca la base (no exige
 * organización activa); el resto usa la transacción del repositorio.
 */
@Service
public class TarifasServiceImpl implements TarifasService {

	private static final Logger log = LoggerFactory.getLogger(TarifasServiceImpl.class);

	/** Regla heredada de la preinscripción: la tarifa de hermanos exige grupo familiar. */
	private static final String CODIGO_HERMANOS = "HERMANOS";

	private final TarifaRepository tarifas;

	public TarifasServiceImpl(TarifaRepository tarifas) {
		this.tarifas = tarifas;
	}

	@Override
	public Optional<Tarifa> buscarPorCodigo(String codigo) {
		if (codigo == null) {
			return Optional.empty();
		}
		// Código exacto (la intercalación de la columna no distingue mayúsculas; el antiguo enum sí)
		return tarifas.findByCodigo(codigo).filter(t -> codigo.equals(t.getCodigo()));
	}

	@Override
	public Tarifa obtenerPorCodigo(String codigo) {
		if (codigo == null) {
			throw new IllegalArgumentException("El tipo de tarifa no puede ser null");
		}
		return buscarPorCodigo(codigo)
				.orElseThrow(() -> new IllegalArgumentException("Tarifa no encontrada: " + codigo));
	}

	@Override
	public List<Tarifa> listarActivas() {
		return tarifas.findByActivaTrueOrderByOrdenAscIdAsc();
	}

	@Override
	public List<Tarifa> listarTodas() {
		return tarifas.findAllByOrderByOrdenAscIdAsc();
	}

	@Override
	public BigDecimal obtenerImporte(String codigoTarifa) {
		return obtenerPorCodigo(codigoTarifa).getImporte();
	}

	@Override
	public BigDecimal obtenerImporte(String codigoTarifa, RolFamiliar rolFamiliar) {
		return calcularImporte(obtenerPorCodigo(codigoTarifa), rolFamiliar);
	}

	@Override
	public BigDecimal calcularImporte(Tarifa tarifa, RolFamiliar rolFamiliar) {
		if (tarifa == null) {
			throw new IllegalArgumentException("El tipo de tarifa no puede ser null");
		}
		if (rolFamiliar != null) {
			switch (rolFamiliar) {
			case PADRE, MADRE -> {
				if (tarifa.getImporteAdulto() != null) {
					return tarifa.getImporteAdulto();
				}
			}
			case HIJO, HIJA -> {
				if (tarifa.getImporteMenor() != null) {
					return tarifa.getImporteMenor();
				}
			}
			case NINGUNO -> {
				// importe general
			}
			}
		}
		return tarifa.getImporte();
	}

	@Override
	@Transactional(readOnly = true)
	public boolean admiteDisciplina(String codigoTarifa, String codigoDisciplina) {
		Tarifa tarifa = obtenerPorCodigo(codigoTarifa);
		return tarifa.getDisciplina() == null
				|| (codigoDisciplina != null && codigoDisciplina.equals(tarifa.getDisciplina().getCodigo()));
	}

	@Override
	public String validarCodigo(String codigoTarifa) {
		if (buscarPorCodigo(codigoTarifa).isEmpty()) {
			throw CatalogoLegadoTaemoi.valorNoValido("TipoTarifa", codigoTarifa);
		}
		return codigoTarifa;
	}

	@Override
	public void asignarTarifa(AlumnoDeporte inscripcion, String codigoTarifa) {
		asignarTarifa(inscripcion, codigoTarifa, inscripcion.getRolFamiliar());
	}

	@Override
	public void asignarTarifa(AlumnoDeporte inscripcion, String codigoTarifa, RolFamiliar rolFamiliar) {
		if (codigoTarifa == null) {
			inscripcion.setTarifa(null);
			// d597: sin tarifa no hay precio con el que comparar (la mensualidad cobra la cuantía tal cual).
			inscripcion.setCuantiaPersonalizada(false);
			return;
		}
		Tarifa tarifa = buscarPorCodigo(codigoTarifa)
				.orElseThrow(() -> CatalogoLegadoTaemoi.valorNoValido("TipoTarifa", codigoTarifa));
		// d593: solo al asignar o cambiar. La misma tarifa que ya tiene se conserva aunque esté desactivada (guardar la
		// ficha sin cambiar la tarifa no debe fallar a un alumno que ya la tenía).
		if (esLaMisma(inscripcion.getTarifa(), tarifa)) {
			// d597: ni la cuantía ni la marca cambian (puede llevar un descuento).
			inscripcion.setTarifa(tarifa);
			return;
		}
		exigirAsignable(tarifa, rolFamiliar);
		inscripcion.setTarifa(tarifa);
		// d597: la tarifa nueva trae su precio (no nulo: lo exige exigirAsignable) y la cuantía no es personalizada.
		inscripcion.setCuantiaTarifa(calcularImporte(tarifa, rolFamiliar).doubleValue());
		inscripcion.setCuantiaPersonalizada(false);
	}

	@Override
	public void fijarCuantia(AlumnoDeporte inscripcion, Double cuantia) {
		if (Objects.equals(inscripcion.getCuantiaTarifa(), cuantia)) {
			return;
		}
		inscripcion.setCuantiaTarifa(cuantia);
		inscripcion.setCuantiaPersonalizada(
				esCuantiaPersonalizada(inscripcion.getTarifa(), inscripcion.getRolFamiliar(), cuantia));
	}

	@Override
	public void cambiarRolFamiliar(AlumnoDeporte inscripcion, RolFamiliar rolFamiliar) {
		if (inscripcion.getRolFamiliar() == rolFamiliar) {
			return;
		}
		RolFamiliar anterior = inscripcion.getRolFamiliar();
		inscripcion.setRolFamiliar(rolFamiliar);
		Tarifa tarifa = inscripcion.getTarifa();
		// d597: solo se vuelve a decidir si el precio de la tarifa para el rol nuevo es otro. Si es el mismo, la marca se
		// queda: recalcularla con un precio que subió después marcaría una cuantía antigua y dejaría de cobrar la sede.
		if (tarifa == null || mismoImporte(calcularImporte(tarifa, anterior), calcularImporte(tarifa, rolFamiliar))) {
			return;
		}
		inscripcion.setCuantiaPersonalizada(esCuantiaPersonalizada(tarifa, rolFamiliar, inscripcion.getCuantiaTarifa()));
	}

	private static boolean mismoImporte(BigDecimal a, BigDecimal b) {
		return a == null ? b == null : b != null && a.compareTo(b) == 0;
	}

	@Override
	public boolean esCuantiaPersonalizada(Tarifa tarifa, RolFamiliar rolFamiliar, Double cuantia) {
		if (tarifa == null || cuantia == null) {
			return false;
		}
		BigDecimal base = calcularImporte(tarifa, rolFamiliar);
		if (base == null) {
			return true;
		}
		return BigDecimal.valueOf(cuantia).setScale(2, RoundingMode.HALF_UP)
				.compareTo(base.setScale(2, RoundingMode.HALF_UP)) != 0;
	}

	@Override
	public void exigirAsignable(Tarifa tarifa, RolFamiliar rolFamiliar) {
		if (tarifa == null) {
			throw new IllegalArgumentException("El tipo de tarifa no puede ser null");
		}
		if (!Boolean.TRUE.equals(tarifa.getActiva())) {
			throw new IllegalArgumentException("La tarifa «" + tarifa.getNombre()
					+ "» está desactivada en esta escuela: actívala antes de asignarla.");
		}
		if (calcularImporte(tarifa, rolFamiliar) == null) {
			boolean porRol = rolFamiliar != null && rolFamiliar != RolFamiliar.NINGUNO && requiereRolFamiliar(tarifa);
			throw new IllegalArgumentException("La tarifa «" + tarifa.getNombre() + "» no tiene precio"
					+ (porRol ? " para ese rol familiar" : "") + ": ponle precio antes de asignarla.");
		}
	}

	/** Misma fila de {@code tarifa} (por id: la de la inscripción puede ser un proxy sin cargar). */
	private static boolean esLaMisma(Tarifa actual, Tarifa nueva) {
		return actual != null && actual.getId() != null && actual.getId().equals(nueva.getId());
	}

	@Override
	public boolean requiereRolFamiliar(Tarifa tarifa) {
		return tarifa != null && (tarifa.getImporteAdulto() != null || tarifa.getImporteMenor() != null);
	}

	@Override
	public boolean requiereGrupoFamiliar(Tarifa tarifa) {
		return tarifa != null && CODIGO_HERMANOS.equals(tarifa.getCodigo());
	}

}
