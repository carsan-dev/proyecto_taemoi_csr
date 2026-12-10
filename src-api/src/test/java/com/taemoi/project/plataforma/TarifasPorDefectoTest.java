package com.taemoi.project.plataforma;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

import org.junit.jupiter.api.Test;

import com.taemoi.project.entities.Deporte;

/** d593: el juego fijo de tarifas por defecto del alta, por deporte. */
class TarifasPorDefectoTest {

	private static final List<String> FAMILIARES = List.of("FAMILIAR", "HERMANOS", "PADRES_HIJOS");

	@Test
	void taekwondo_individualesDeGrupoYFamiliares() {
		assertEquals(List.of("ADULTO", "ADULTO_GRUPO", "FAMILIAR", "INFANTIL", "INFANTIL_GRUPO", "HERMANOS",
				"PADRES_HIJOS"), codigos(TarifasPorDefecto.de("TAEKWONDO", "Taekwondo")));
		assertTrue(TarifasPorDefecto.de("TAEKWONDO", "Taekwondo").stream().allMatch(t -> "TAEKWONDO".equals(t.deporte())));
	}

	@Test
	void acondicionamiento_susCuatro() {
		assertEquals(List.of("ACONDICIONAMIENTO_1_DIA", "ACONDICIONAMIENTO_2_DIAS", "ACONDICIONAMIENTO_1_DIA_OTRO",
				"ACONDICIONAMIENTO_2_DIAS_OTRO"), codigos(TarifasPorDefecto.de("ACONDICIONAMIENTO", "Acondicionamiento")));
	}

	@Test
	void losDemas_unaConElCodigoDelDeporte_yElNombreDelMoldeSiEsNuevo() {
		for (String codigo : List.of("KICKBOXING", "PILATES", "DEFENSA_PERSONAL_FEMENINA", "GIMNASIA_ACROBATICA")) {
			assertEquals(List.of(codigo), codigos(TarifasPorDefecto.de(codigo, "Nombre")), codigo);
		}
		List<TarifasPorDefecto.Tarifa> nuevo = TarifasPorDefecto.de("AJEDREZ", "Ajedrez");
		assertEquals(List.of(new TarifasPorDefecto.Tarifa("AJEDREZ", "AJEDREZ", "Ajedrez")), nuevo);
	}

	@Test
	void familiaresSoloConTaekwondo_yEnElOrdenDeLosDeportes() {
		List<String> sin = codigos(TarifasPorDefecto.para(List.of(deporte("KICKBOXING", "Kickboxing"),
				deporte("PILATES", "Pilates"), deporte("ACONDICIONAMIENTO", "Acondicionamiento físico"))));
		assertTrue(sin.stream().noneMatch(FAMILIARES::contains), sin.toString());
		List<String> con = codigos(TarifasPorDefecto.para(List.of(deporte("TAEKWONDO", "Taekwondo"),
				deporte("PILATES", "Pilates"))));
		assertTrue(con.containsAll(FAMILIARES), con.toString());
		assertEquals("PILATES", con.get(con.size() - 1));
	}

	private static Deporte deporte(String codigo, String nombre) {
		Deporte d = new Deporte();
		d.setCodigo(codigo);
		d.setNombre(nombre);
		return d;
	}

	private static List<String> codigos(List<TarifasPorDefecto.Tarifa> tarifas) {
		return tarifas.stream().map(TarifasPorDefecto.Tarifa::codigo).toList();
	}
}
