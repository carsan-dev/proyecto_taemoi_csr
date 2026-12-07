package com.taemoi.project.config;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.Test;

/**
 * Claves del cuerpo que el filtro HTTP no guarda en las filas genéricas (las 4xx de las escrituras con registro
 * propio y las demás). Pieza E8-2: el alta y la edición de una sede llevan datos de contacto (D8-16).
 */
class AuditoriaRequestFilterClavesRedactadasTest {

	private static final Set<String> DATOS_DE_SEDE = Set.of("nombre", "direccion", "localidad", "codigoPostal",
			"telefono", "email", "codigoClubFederacion", "lugar", "indicacionesAcceso");

	@Test
	void sedes_altaYEdicion_redactanSusDatos() {
		for (String ruta : List.of("/api/sedes", "/api/sedes/", "/API/SEDES", "/api/sedes/5", "/api/sedes/5/",
				"/api//sedes/5", "/api/%73edes/5")) {
			assertEquals(DATOS_DE_SEDE, AuditoriaRequestFilter.clavesRedactadas(ruta), ruta);
		}
	}

	@Test
	void sedes_activa_noRedacta() {
		assertEquals(Set.of(), AuditoriaRequestFilter.clavesRedactadas("/api/sedes/5/activa"));
		assertEquals(Set.of(), AuditoriaRequestFilter.clavesRedactadas("/api/sedes-otra"));
	}

	/** Pieza E8-3: email, cargo, nombre y apellidos del alta de un miembro; el cargo al dar un rol. */
	@Test
	void miembros_altaYRoles_redactanEmailYCargo() {
		for (String ruta : List.of("/api/miembros", "/api/miembros/", "/API/MIEMBROS", "/api//miembros")) {
			assertEquals(Set.of("email", "cargo", "nombre", "apellidos"), AuditoriaRequestFilter.clavesRedactadas(ruta),
					ruta);
		}
		for (String ruta : List.of("/api/miembros/21/roles/PROFESOR", "/api/miembros/21/roles/profesor/",
				"/api/%6Diembros/21/roles/PROFESOR")) {
			assertEquals(Set.of("cargo"), AuditoriaRequestFilter.clavesRedactadas(ruta), ruta);
		}
	}

	@Test
	void miembros_resto_noRedacta() {
		for (String ruta : List.of("/api/miembros/21", "/api/miembros/21/sedes", "/api/miembros/21/grupos",
				"/api/miembros/21/roles", "/api/miembros-otra")) {
			assertEquals(Set.of(), AuditoriaRequestFilter.clavesRedactadas(ruta), ruta);
		}
	}

	/** Decisiones 322 y 419: ni el nombre, ni la fecha, ni la preferencia se guardan en el cuerpo de un 4xx de su PUT. */
	@Test
	void miPerfil_redactaNombreYCumple() {
		for (String ruta : List.of("/api/panel/mi-perfil", "/api/panel/mi-perfil/", "/API/PANEL/MI-PERFIL",
				"/api//panel/mi-perfil")) {
			assertEquals(Set.of("nombrePreferido", "cumpleDia", "cumpleMes", "importesTapados"),
					AuditoriaRequestFilter.clavesRedactadas(ruta), ruta);
		}
		assertEquals(Set.of(), AuditoriaRequestFilter.clavesRedactadas("/api/panel/mi-perfil-otra"));
	}

	/** Pieza 394: ningún dato legal ni del firmante se guarda en el cuerpo de un 4xx del PUT; el día límite, sí. */
	@Test
	void datosEscuela_redactaLosDatosLegalesYDelFirmante() {
		Set<String> esperadas = Set.of("nombreLegal", "cif", "direccion", "emailContacto", "telefono", "firmanteNombre",
				"firmanteCargo", "firmanteNif");
		for (String ruta : List.of("/api/escuela/datos", "/api/escuela/datos/", "/API/ESCUELA/DATOS",
				"/api//escuela/datos")) {
			assertEquals(esperadas, AuditoriaRequestFilter.clavesRedactadas(ruta), ruta);
		}
		for (String ruta : List.of("/api/escuela/datos-otra", "/api/escuela/marca", "/api/escuela/datos/7")) {
			assertEquals(Set.of(), AuditoriaRequestFilter.clavesRedactadas(ruta), ruta);
		}
		Map<String, String[]> guardados = AuditoriaRequestFilter.parametrosAuditables("/api/escuela/datos",
				parametros("cif", "G00000000", "firmanteNif", "00000000T", "otro", "visible"));
		assertArrayEquals(new String[] { "[redactado]" }, guardados.get("cif"));
		assertArrayEquals(new String[] { "[redactado]" }, guardados.get("firmanteNif"));
		assertArrayEquals(new String[] { "visible" }, guardados.get("otro"));
	}

	/** Pieza 8b-T: el color de la escuela no se guarda en el cuerpo de un 4xx del PUT de la marca. */
	@Test
	void marca_redactaElColor() {
		for (String ruta : List.of("/api/plataforma/escuelas/7/marca", "/api/plataforma/escuelas/7/marca/",
				"/API/PLATAFORMA/ESCUELAS/7/MARCA", "/api//plataforma/escuelas/7/marca")) {
			assertEquals(Set.of("colorPrimario"), AuditoriaRequestFilter.clavesRedactadas(ruta), ruta);
		}
		for (String ruta : List.of("/api/plataforma/escuelas/7/logo", "/api/plataforma/escuelas/7/marca/otra",
				"/api/escuela/marca")) {
			assertEquals(Set.of(), AuditoriaRequestFilter.clavesRedactadas(ruta), ruta);
		}
	}

	/**
	 * Decisión 324: los ids de {@code presentes} no se guardan en el cuerpo de un 4xx del PUT, por ningún prefijo; desde
	 * las decisiones 455-463, tampoco {@code motivos} (ids de alumnos y, con «médica», un dato de salud).
	 */
	@Test
	void pasarLista_redactaLosPresentesYLosMotivos() {
		for (String ruta : List.of("/api/profesor/grupos/3/clases/9/2026-10-26", "/api/grupos/3/clases/9/2026-10-26",
				"/api/profesor/grupos/3/clases/9/2026-10-26/", "/API/GRUPOS/3/CLASES/9/2026-10-26",
				"/api//profesor/grupos/3/clases/9/2026-10-26", "/api/%67rupos/3/clases/9/2026-10-26")) {
			assertEquals(Set.of("presentes", "motivos"), AuditoriaRequestFilter.clavesRedactadas(ruta), ruta);
		}
		for (String ruta : List.of("/api/grupos/3/clases", "/api/profesor/grupos/3/clases",
				"/api/grupos/3/clases/9/2026-10-26/otra", "/api/otro/grupos/3/clases/9/2026-10-26")) {
			assertEquals(Set.of(), AuditoriaRequestFilter.clavesRedactadas(ruta), ruta);
		}
	}

	/** Pieza E8-3: la búsqueda de miembros ({@code q}) no se guarda; los demás parámetros y rutas, como siempre. */
	@Test
	void miembros_q_redactada() {
		for (String ruta : List.of("/api/miembros", "/api/miembros/", "/API/MIEMBROS/", "/api//miembros")) {
			Map<String, String[]> guardados = AuditoriaRequestFilter.parametrosAuditables(ruta,
					parametros("q", "alguien@example.test", "page", "2", "size", "10"));
			assertArrayEquals(new String[] { "[redactado]" }, guardados.get("q"), ruta);
			assertArrayEquals(new String[] { "2" }, guardados.get("page"), ruta);
			assertArrayEquals(new String[] { "10" }, guardados.get("size"), ruta);
		}
		Map<String, String[]> sinQ = parametros("rol", "PROFESOR");
		assertArrayEquals(new String[] { "PROFESOR" },
				AuditoriaRequestFilter.parametrosAuditables("/api/miembros", sinQ).get("rol"));
		for (String ruta : List.of("/api/miembros/21", "/api/alumnos", "/api/preinscripciones", "/api/miembros-otra")) {
			Map<String, String[]> originales = parametros("q", "Ana", "nombre", "Ana");
			assertSame(originales, AuditoriaRequestFilter.parametrosAuditables(ruta, originales), ruta);
		}
	}

	@Test
	void miPerfil_parametrosRedactados() {
		for (String ruta : List.of("/api/panel/mi-perfil", "/api/panel/mi-perfil/")) {
			Map<String, String[]> guardados = AuditoriaRequestFilter.parametrosAuditables(ruta,
					parametros("nombrePreferido", "Luci", "cumpleDia", "14", "cumpleMes", "9", "importesTapados", "true",
							"otro", "visible"));
			assertArrayEquals(new String[] { "[redactado]" }, guardados.get("nombrePreferido"), ruta);
			assertArrayEquals(new String[] { "[redactado]" }, guardados.get("cumpleDia"), ruta);
			assertArrayEquals(new String[] { "[redactado]" }, guardados.get("cumpleMes"), ruta);
			assertArrayEquals(new String[] { "[redactado]" }, guardados.get("importesTapados"), ruta);
			assertArrayEquals(new String[] { "visible" }, guardados.get("otro"), ruta);
		}
	}

	/**
	 * Aceptaciones de la clase gratis en el panel: la búsqueda ({@code texto}: un nombre o un teléfono) no se guarda; la
	 * página y las fechas, sí.
	 */
	@Test
	void aceptacionesClaseGratis_texto_redactado() {
		for (String ruta : List.of("/api/clase-prueba/aceptaciones", "/api/clase-prueba/aceptaciones/",
				"/API/CLASE-PRUEBA/ACEPTACIONES", "/api//clase-prueba/aceptaciones", "/api/clase-prueba/%61ceptaciones")) {
			Map<String, String[]> guardados = AuditoriaRequestFilter.parametrosAuditables(ruta,
					parametros("texto", "688 000 898", "page", "2", "size", "25", "desde", "2027-03-01"));
			assertArrayEquals(new String[] { "[redactado]" }, guardados.get("texto"), ruta);
			assertArrayEquals(new String[] { "2" }, guardados.get("page"), ruta);
			assertArrayEquals(new String[] { "25" }, guardados.get("size"), ruta);
			assertArrayEquals(new String[] { "2027-03-01" }, guardados.get("desde"), ruta);
		}
	}

	private static Map<String, String[]> parametros(String... claveValor) {
		Map<String, String[]> mapa = new LinkedHashMap<>();
		for (int i = 0; i < claveValor.length; i += 2) {
			mapa.put(claveValor[i], new String[] { claveValor[i + 1] });
		}
		return mapa;
	}

	@Test
	void rutasDeSiempre_igual() {
		assertEquals(Set.of("email"), AuditoriaRequestFilter.clavesRedactadas("/api/grupos/3/profesores"));
		assertEquals(Set.of("grupo"), AuditoriaRequestFilter.clavesRedactadas("/api/admin/dni-compartidos/aplicar"));
		assertEquals(Set.of(), AuditoriaRequestFilter.clavesRedactadas("/api/alumnos/3"));
	}
}
