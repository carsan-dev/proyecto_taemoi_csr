package com.taemoi.project.plataforma.importacion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.taemoi.project.entities.AplicaGrado;
import com.taemoi.project.entities.ParentescoTutor;

/** Importador de alumnos (fase 4): reglas por fila contra una escuela inventada, sin base de datos. */
class ValidacionFilasTest {

	private static final LocalDate HOY = LocalDate.of(2026, 11, 13);
	private static final LocalDate MENOR = LocalDate.of(2014, 5, 6);
	private static final LocalDate ADULTO = LocalDate.of(1990, 5, 6);

	/** Alumnos que ya están en la escuela: 500 con DNI y taekwondo; 501 sin DNI, con taekwondo; 502 de baja. */
	private static final List<ContextoEscuela.AlumnoRef> ALUMNOS = List.of(
			new ContextoEscuela.AlumnoRef(500L, "12345678Z", "Eva", "Existente Uno", LocalDate.of(2000, 1, 1), true,
					Set.of("TAEKWONDO")),
			new ContextoEscuela.AlumnoRef(501L, null, "Berta", "Existente Dos", MENOR, true, Set.of("TAEKWONDO")),
			new ContextoEscuela.AlumnoRef(502L, "22222222J", "Carla", "De Baja", LocalDate.of(1995, 1, 1), false,
					Set.of("TAEKWONDO")));

	private static final List<ContextoEscuela.DisciplinaRef> DISCIPLINAS = List.of(
			new ContextoEscuela.DisciplinaRef("TAEKWONDO", "Taekwondo", true, 14),
			new ContextoEscuela.DisciplinaRef("KICKBOXING", "Kickboxing", true, 15),
			new ContextoEscuela.DisciplinaRef("PILATES", "Pilates", false, 14),
			new ContextoEscuela.DisciplinaRef("GIMNASIA_ACROBATICA", "Gimnasia acrobática", true, 14));

	private static final ContextoEscuela ESCUELA = escuela("TAEKWONDO");

	/** La escuela inventada, con {@code porDefecto} como disciplina de las filas sin ella (o ninguna). */
	private static ContextoEscuela escuela(String porDefecto) {
		return new ContextoEscuela(porDefecto, DISCIPLINAS,
				List.of(new ContextoEscuela.SedeRef(10L, "Mollina"), new ContextoEscuela.SedeRef(11L, "Estepa")),
				List.of(new ContextoEscuela.GrupoRef(100L, "Infantil L-X 17:00", 10L, "TAEKWONDO"),
						new ContextoEscuela.GrupoRef(101L, "Adultos", 11L, "TAEKWONDO"),
						new ContextoEscuela.GrupoRef(102L, "Doble", 11L, "TAEKWONDO"),
						new ContextoEscuela.GrupoRef(103L, "doble", 11L, "TAEKWONDO"),
						new ContextoEscuela.GrupoRef(104L, "Kick Mollina", 10L, "KICKBOXING"),
						new ContextoEscuela.GrupoRef(105L, "Mixto", 10L, "TAEKWONDO"),
						new ContextoEscuela.GrupoRef(106L, "Mixto", 10L, "KICKBOXING")),
				List.of(new ContextoEscuela.TarifaRef("INFANTIL", "Infantil", "TAEKWONDO", true, false),
						new ContextoEscuela.TarifaRef("ADULTO", "Adulto general", null, true, false),
						new ContextoEscuela.TarifaRef("PILATES", "Pilates", "PILATES", true, false),
						new ContextoEscuela.TarifaRef("APAGADA", "Tarifa apagada", "TAEKWONDO", false, false),
						new ContextoEscuela.TarifaRef("PADRES_HIJOS", "Padres e hijos", null, true, true),
						new ContextoEscuela.TarifaRef("HERMANOS", "Hermanos", "TAEKWONDO", true, true),
						new ContextoEscuela.TarifaRef("SIN_PRECIO", "Tarifa sin precio", "TAEKWONDO", true, false, false),
						new ContextoEscuela.TarifaRef("APAGADA_SIN_PRECIO", "Apagada sin precio", "TAEKWONDO", false,
								false, false)),
				ValidacionFilasTest::grado, ALUMNOS,
				Map.of(new ContextoEscuela.Licencia("TAEKWONDO", 900), 500L,
						new ContextoEscuela.Licencia("KICKBOXING", 901), 501L),
				email -> email.contains("@") && !email.startsWith("@"));
	}

	/** Taekwondo: todos menos NEGRO_5_DAN; kickboxing: los PUM existen pero no se usan (NINGUNO); pilates: sin grados. */
	private static AplicaGrado grado(String disciplina, String codigo) {
		return switch (disciplina) {
		case "TAEKWONDO" -> codigo.equals("NEGRO_5_DAN") ? null : AplicaGrado.TODOS;
		case "KICKBOXING" -> ConversionGrados.esPum(codigo) ? AplicaGrado.NINGUNO : AplicaGrado.TODOS;
		case "GIMNASIA_ACROBATICA" -> AplicaGrado.TODOS;
		default -> null;
		};
	}

	private static FilaValidada una(Map<String, Object> valores) {
		return validar(List.of(valores)).get(0);
	}

	private static List<FilaValidada> validar(List<Map<String, Object>> filas) {
		return validar(ESCUELA, filas);
	}

	private static List<FilaValidada> validar(ContextoEscuela escuela, List<Map<String, Object>> filas) {
		List<FilaHoja> hoja = new java.util.ArrayList<>();
		for (int i = 0; i < filas.size(); i++) {
			Map<String, Valor> valores = new HashMap<>();
			filas.get(i).forEach((columna, valor) -> valores.put(columna, valor instanceof LocalDate d ? Valor.deFecha(d)
					: valor instanceof Valor v ? v : Valor.deTexto(String.valueOf(valor))));
			hoja.add(new FilaHoja(i + 2, valores));
		}
		return new ValidacionFilas(escuela, HOY).validar(hoja);
	}

	private static Map<String, Object> fila(Object... extra) {
		Map<String, Object> base = HojaDePrueba.valores("numero_federacion", "1", "nombre", "Ana", "apellidos",
				"Ficticia Uno", "fecha_nacimiento", MENOR, "grado", "AMARILLO", "sede", "Mollina", "grupo",
				"Infantil L-X 17:00", "telefono", "600000001", "direccion", "Calle Inventada 1", "email_familia",
				"familia@example.test", "tarifa", "INFANTIL", "autorizacion_imagen", "SI", "tutor_nombre",
				"Tutora Ficticia", "tutor_parentesco", "MADRE");
		base.putAll(HojaDePrueba.valores(extra));
		return base;
	}

	private static List<String> motivos(List<Incidencia> incidencias) {
		return incidencias.stream().map(i -> i.columna() + ": " + i.motivo()).toList();
	}

	@Test
	void filaCompleta_listaSinAvisos_conLosDatosResueltos() {
		FilaValidada f = una(fila("dni_nie", "12.345.679-s".replace(".", ""), "telefono", "+34 600 00 00 01",
				"fecha_licencia", "05/01/2026", "localidad", "Pueblo", "codigo_postal", "29532", "tutor_dni",
				"x-1234567-l", "observaciones", "Alergia ficticia"));
		assertEquals(List.of(), motivos(f.errores()));
		assertEquals(List.of(), motivos(f.avisos()));
		assertTrue(f.lista());
		DatosAlumno d = f.datos();
		assertEquals(1, d.numeroLicencia());
		assertEquals("12345679S", d.nif());
		assertEquals("600000001", d.telefono());
		assertEquals(10L, d.sedeId());
		assertEquals(100L, d.grupoId());
		assertEquals("AMARILLO", d.grado());
		assertEquals("INFANTIL", d.tarifa());
		assertEquals(LocalDate.of(2026, 1, 5), d.fechaLicencia());
		assertEquals("X1234567L", d.tutorNif());
		assertEquals(ParentescoTutor.MADRE, d.tutorParentesco());
		assertEquals(DatosAlumno.UsoImagen.SI, d.usoImagen());
		assertTrue(d.menor());
		assertEquals("TAEKWONDO", d.disciplina());
		assertEquals("TAEKWONDO", f.disciplina());
		assertNull(f.alumnoExistente());
	}

	/** d582: el número de federación es opcional (la columna no): sin él, sin licencia y sin número inventado. */
	@Test
	void obligatorios_errores() {
		FilaValidada f = una(HojaDePrueba.valores("observaciones", "algo"));
		assertEquals(List.of("nombre: Falta el nombre.",
				"apellidos: Faltan los apellidos.", "fecha_nacimiento: Falta la fecha de nacimiento.",
				"sede: Falta la sede.", "telefono: Falta el teléfono."), motivos(f.errores()));
		assertNull(f.datos());
	}

	@Test
	void formatos_errores() {
		FilaValidada f = una(fila("numero_federacion", "12a", "fecha_nacimiento", "31/02/2014", "telefono", "12345",
				"telefono2", "abc", "dni_nie", "1234567Z", "tutor_dni", "ZZ", "email_familia", "no-es-correo",
				"fecha_licencia", "2026-01-05"));
		assertEquals(List.of(
				"numero_federacion: El número de federación no es válido: escribe un número entero positivo.",
				"fecha_nacimiento: La fecha de nacimiento no es válida: escríbela como DD/MM/AAAA.",
				"dni_nie: El DNI/NIE no es válido.",
				"email_familia: El correo de la familia no es válido.",
				"telefono: El teléfono no es válido: escribe de 9 a 15 cifras.",
				"telefono2: El segundo teléfono no es válido: escribe de 9 a 15 cifras.",
				"tutor_dni: El DNI del tutor no es válido.",
				"fecha_licencia: La fecha de licencia no es válida: escríbela como DD/MM/AAAA."), motivos(f.errores()));
		assertEquals("fecha_nacimiento: La fecha de nacimiento no puede ser futura.",
				motivos(una(fila("fecha_nacimiento", HOY.plusDays(1))).errores()).get(0));
		assertEquals(List.of("numero_federacion: El número de federación no es válido: escribe un número entero positivo."),
				motivos(una(fila("numero_federacion", "0")).errores()));
		assertEquals(List.of("numero_federacion: El número de federación no es válido: escribe un número entero positivo."),
				motivos(una(fila("numero_federacion", "99999999999")).errores()));
	}

	@Test
	void fechasAnterioresA1900_errorDeFormato() {
		assertEquals(List.of("fecha_nacimiento: La fecha de nacimiento no es válida: escríbela como DD/MM/AAAA."),
				motivos(una(fila("fecha_nacimiento", LocalDate.of(1899, 12, 31))).errores()));
		assertEquals(List.of("fecha_nacimiento: La fecha de nacimiento no es válida: escríbela como DD/MM/AAAA."),
				motivos(una(fila("fecha_nacimiento", "31/12/1899")).errores()));
		assertEquals(List.of("fecha_licencia: La fecha de licencia no es válida: escríbela como DD/MM/AAAA."),
				motivos(una(fila("fecha_licencia", LocalDate.of(1899, 12, 31))).errores()));
		assertEquals(List.of("fecha_licencia: La fecha de licencia no es válida: escríbela como DD/MM/AAAA."),
				motivos(una(fila("fecha_licencia", "01/01/1800")).errores()));
		assertEquals(List.of(), motivos(una(fila("fecha_nacimiento", "01/01/1900", "dni_nie", "12345679S",
				"fecha_licencia", LocalDate.of(1900, 1, 1))).errores()));
	}

	@Test
	void catalogo_sedeGrupoTarifa_sinAproximaciones() {
		assertEquals(List.of("sede: «Estepa centro» no es una sede de esta escuela."),
				motivos(una(fila("sede", "Estepa centro")).errores()));
		// Mayúsculas y espacios sobrantes no cuentan; las tildes sí.
		assertTrue(una(fila("sede", "  MOLLINA ", "grupo", "infantil  l-x 17:00")).lista());
		assertEquals(List.of("sede: «Mollína» no es una sede de esta escuela."),
				motivos(una(fila("sede", "Mollína")).errores()));
		assertEquals(List.of("grupo: No hay ningún grupo «Adultos» en Mollina."),
				motivos(una(fila("grupo", "Adultos")).errores()));
		assertEquals(List.of("grupo: Hay varios grupos «Doble» en Estepa: deja solo uno con ese nombre."),
				motivos(una(fila("sede", "Estepa", "grupo", "Doble")).errores()));
		assertEquals(List.of("tarifa: «Familiar» no es una tarifa de esta escuela."),
				motivos(una(fila("tarifa", "Familiar")).errores()));
		assertEquals("ADULTO", una(fila("tarifa", "adulto general")).datos().tarifa());
		assertEquals(List.of("tarifa: La tarifa «PILATES» es de otra disciplina."),
				motivos(una(fila("tarifa", "PILATES")).errores()));
	}

	@Test
	void tarifas_desactivadaEsError_familiarEsAviso() {
		assertEquals(List.of("tarifa: La tarifa «APAGADA» está desactivada en esta escuela: actívala antes de cargar."),
				motivos(una(fila("tarifa", "APAGADA")).errores()));
		assertEquals(List.of("tarifa: La tarifa «tarifa apagada» está desactivada en esta escuela: actívala antes de "
				+ "cargar."), motivos(una(fila("tarifa", "tarifa apagada")).errores()));
		for (String familiar : List.of("PADRES_HIJOS", "hermanos", "Padres e hijos")) {
			FilaValidada f = una(fila("tarifa", familiar));
			assertTrue(f.lista(), familiar);
			assertEquals(List.of("tarifa: Tarifa familiar: entra con el importe general; revisa el importe en la ficha."),
					motivos(f.avisos()), familiar);
			assertNotNull(f.datos().tarifa(), familiar);
		}
		assertEquals("HERMANOS", una(fila("tarifa", "hermanos")).datos().tarifa());
		assertEquals(List.of(), motivos(una(fila("tarifa", "INFANTIL")).avisos()));
	}

	/** d593: una tarifa sin precio (las por defecto de una escuela nueva) es un error de la fila, no un alta rota. */
	@Test
	void tarifas_sinPrecioEsError() {
		FilaValidada f = una(fila("tarifa", "SIN_PRECIO"));
		assertEquals(List.of("tarifa: La tarifa «SIN_PRECIO» no tiene precio en esta escuela: ponle precio antes de "
				+ "cargar."), motivos(f.errores()));
		assertEquals(List.of("tarifa: La tarifa «tarifa sin precio» no tiene precio en esta escuela: ponle precio antes "
				+ "de cargar."), motivos(una(fila("tarifa", "tarifa sin precio")).errores()));
		// Desactivada y sin precio: un solo error, el de desactivada (lo primero que hay que hacer).
		assertEquals(List.of("tarifa: La tarifa «APAGADA_SIN_PRECIO» está desactivada en esta escuela: actívala antes "
				+ "de cargar."), motivos(una(fila("tarifa", "APAGADA_SIN_PRECIO")).errores()));
		// Las que tienen precio siguen valiendo.
		assertEquals(List.of(), motivos(una(fila("tarifa", "INFANTIL")).errores()));
	}

	@Test
	void grados_conversionYSistema() {
		FilaValidada sinGrado = una(fila("grado", "SIN GRADO"));
		assertEquals("BLANCO", sinGrado.datos().grado());
		assertEquals(List.of("grado: Sin grado: entrará como BLANCO."), motivos(sinGrado.avisos()));
		FilaValidada menorDan = una(fila("grado", "1 DAN"));
		assertEquals("ROJO_NEGRO_1_PUM", menorDan.datos().grado());
		assertEquals(List.of("grado: Menor con 1 DAN: entrará como 1 PUM."), motivos(menorDan.avisos()));
		FilaValidada adultoDan = una(fila("grado", "1 DAN", "fecha_nacimiento", ADULTO, "dni_nie", "12345679S"));
		assertEquals("NEGRO_1_DAN", adultoDan.datos().grado());
		assertEquals(List.of(), motivos(adultoDan.avisos()));
		assertEquals(List.of("grado: Menor con 4 DAN: no hay PUM equivalente; revisa el grado o la fecha de nacimiento."),
				motivos(una(fila("grado", "4 DAN")).errores()));
		assertEquals(List.of("grado: El grado «5 DAN» no existe en esta disciplina."),
				motivos(una(fila("grado", "5 DAN", "fecha_nacimiento", ADULTO)).errores()));
		// d584: la edad adulta de la disciplina (taekwondo, 14) por año natural; los 18 ya no cuentan para el grado.
		assertEquals("NEGRO_2_DAN", una(fila("grado", "2 DAN", "fecha_nacimiento", LocalDate.of(2012, 12, 31)))
				.datos().grado());
		assertEquals("NEGRO_2_DAN", una(fila("grado", "2 DAN", "fecha_nacimiento", HOY.minusYears(18).plusDays(1)))
				.datos().grado());
		assertEquals("ROJO_NEGRO_2_PUM", una(fila("grado", "2 DAN", "fecha_nacimiento", LocalDate.of(2013, 1, 1)))
				.datos().grado());
	}

	/** d584 y V31_20: un alumno de 14 con 1 DAN es adulto en taekwondo (14) y menor en kickboxing (15), sin PUM. */
	@Test
	void danDeUnAlumnoDe14_taekwondoDan_kickboxingSinPum() {
		LocalDate catorce = LocalDate.of(2012, 3, 3);
		FilaValidada taekwondo = una(fila("grado", "1 DAN", "fecha_nacimiento", catorce));
		assertEquals("NEGRO_1_DAN", taekwondo.datos().grado());
		assertEquals(List.of(), motivos(taekwondo.avisos()));
		FilaValidada kickboxing = una(fila("grado", "1 DAN", "fecha_nacimiento", catorce, "disciplina", "kickboxing",
				"grupo", "", "tarifa", ""));
		assertEquals(List.of("grado: Menor con 1 DAN: en esta disciplina no hay PUM; revisa el grado o la fecha de "
				+ "nacimiento."), motivos(kickboxing.errores()));
		assertTrue(motivos(kickboxing.avisos()).stream().noneMatch(m -> m.startsWith("grado:")));
		assertEquals(List.of("grado: En esta disciplina no hay PUM."), motivos(una(fila("grado", "2 PUM",
				"disciplina", "KICKBOXING", "grupo", "", "tarifa", "")).errores()));
		// Con 15 en kickboxing ya es adulto: DAN.
		assertEquals("NEGRO_1_DAN", una(fila("grado", "1 DAN", "fecha_nacimiento", LocalDate.of(2011, 3, 3),
				"disciplina", "KICKBOXING", "grupo", "", "tarifa", "")).datos().grado());
	}

	@Test
	void disciplinaSinGrados_celdaVaciaONada() {
		FilaValidada vacia = una(fila("disciplina", "Pilates", "grado", "", "grupo", "", "tarifa", "PILATES"));
		assertEquals(List.of(), motivos(vacia.errores()));
		assertNull(vacia.datos().grado());
		assertTrue(motivos(vacia.avisos()).stream().noneMatch(m -> m.startsWith("grado:")), motivos(vacia.avisos())
				.toString());
		assertEquals("PILATES", vacia.datos().tarifa());
		assertEquals(List.of("grado: Esta disciplina no tiene grados: deja la celda vacía."),
				motivos(una(fila("disciplina", "PILATES", "grado", "AMARILLO", "grupo", "", "tarifa", "")).errores()));
	}

	@Test
	void disciplina_porCodigoONombre_sinMayusculasNiTildes() {
		assertEquals("KICKBOXING", una(fila("disciplina", " kickboxing ", "grupo", "", "tarifa", "")).disciplina());
		assertEquals("GIMNASIA_ACROBATICA", una(fila("disciplina", "GIMNASIA ACROBATICA", "grupo", "", "tarifa", ""))
				.disciplina());
		assertEquals("GIMNASIA_ACROBATICA", una(fila("disciplina", "gimnasia_acrobática", "grupo", "", "tarifa", ""))
				.disciplina());
		FilaValidada ajena = una(fila("disciplina", "Ajedrez"));
		assertEquals(List.of("disciplina: «Ajedrez» no es una disciplina activa de esta escuela."),
				motivos(ajena.errores()));
		assertNull(ajena.disciplina());
		// Vacía: la de por defecto.
		assertEquals("TAEKWONDO", una(fila("disciplina", "")).disciplina());
	}

	@Test
	void sinDisciplinaPorDefecto_yVariasActivas_errorDeLaFila() {
		List<FilaValidada> filas = validar(escuela(null), List.of(fila(), fila("numero_federacion", "2",
				"disciplina", "Taekwondo")));
		assertEquals(List.of("disciplina: La escuela tiene varias disciplinas: escribe cuál en la columna disciplina."),
				motivos(filas.get(0).errores()));
		assertTrue(filas.get(1).lista(), motivos(filas.get(1).errores()).toString());
	}

	@Test
	void grupoYTarifa_deLaDisciplinaDeSuFila() {
		assertEquals(List.of("grupo: El grupo «Kick Mollina» de Mollina es de otra disciplina."),
				motivos(una(fila("grupo", "Kick Mollina")).errores()));
		assertEquals(104L, una(fila("disciplina", "KICKBOXING", "grupo", "kick mollina", "tarifa", "ADULTO")).datos()
				.grupoId());
		// Mismo nombre en la sede para dos disciplinas: el de la disciplina de la fila.
		assertEquals(105L, una(fila("grupo", "Mixto")).datos().grupoId());
		assertEquals(106L, una(fila("disciplina", "KICKBOXING", "grupo", "Mixto", "tarifa", "")).datos().grupoId());
		assertEquals(List.of("tarifa: La tarifa «INFANTIL» es de otra disciplina."),
				motivos(una(fila("disciplina", "KICKBOXING", "grupo", "", "tarifa", "INFANTIL")).errores()));
	}

	@Test
	void avisos() {
		FilaValidada f = una(fila("direccion", "", "tarifa", "", "grupo", "", "email_familia", "",
				"fecha_nacimiento", ADULTO, "autorizacion_imagen", ""));
		assertTrue(f.lista());
		assertEquals(List.of("dni_nie: Adulto sin DNI/NIE: añádelo cuando lo tengas.",
				"grupo: Sin grupo: no estará en ningún turno.",
				"email_familia: Sin correo: la familia no podrá crear su cuenta.",
				"direccion: Sin dirección: entrará como «Pendiente».",
				"tarifa: Sin tarifa: no tendrá importe de mensualidad."), motivos(f.avisos()));
		assertEquals("Pendiente", f.datos().direccion());
		assertNull(f.datos().grupoId());
		assertNull(f.datos().tarifa());
		assertNull(f.datos().email());
		assertEquals(DatosAlumno.UsoImagen.SIN_REGISTRAR, f.datos().usoImagen());
	}

	@Test
	void listasCerradas_parentescoYUsoDeImagen() {
		assertEquals(ParentescoTutor.TUTOR_LEGAL, una(fila("tutor_parentesco", "tutor legal")).datos().tutorParentesco());
		assertEquals(ParentescoTutor.OTRO, una(fila("tutor_parentesco", "")).datos().tutorParentesco());
		assertEquals(List.of("tutor_parentesco: «ABUELA» no es un parentesco válido: usa PADRE, MADRE, TUTOR LEGAL u OTRO."),
				motivos(una(fila("tutor_parentesco", "ABUELA")).errores()));
		assertEquals(DatosAlumno.UsoImagen.SI, una(fila("autorizacion_imagen", "sí")).datos().usoImagen());
		assertEquals(DatosAlumno.UsoImagen.NO, una(fila("autorizacion_imagen", "No")).datos().usoImagen());
		assertEquals(DatosAlumno.UsoImagen.SIN_REGISTRAR,
				una(fila("autorizacion_imagen", "sin registrar")).datos().usoImagen());
		assertEquals(List.of("autorizacion_imagen: «QUIZÁ» no vale para el uso de imagen: usa SI, NO o SIN REGISTRAR."),
				motivos(una(fila("autorizacion_imagen", "QUIZÁ")).errores()));
		assertEquals(List.of("tutor_nombre: Falta el nombre del tutor."),
				motivos(una(fila("tutor_nombre", "", "tutor_dni", "12345679S")).errores()));
	}

	@Test
	void repetidasEnElFichero_numeroPorDisciplina_yPersonaDosVecesEnLaMisma() {
		List<FilaValidada> filas = validar(List.of(
				fila("numero_federacion", "5", "dni_nie", "11111111H"),
				fila("numero_federacion", "6", "nombre", "Otra", "dni_nie", "33333333P"),
				fila("numero_federacion", "5", "nombre", "Tercera", "dni_nie", "44444444A"),
				// La misma persona (mismo DNI escrito de otra forma) y la misma disciplina.
				fila("numero_federacion", "7", "dni_nie", "11111111-h"),
				// El mismo número en otra disciplina no choca.
				fila("numero_federacion", "5", "nombre", "Cuarta", "dni_nie", "55555555K", "disciplina", "KICKBOXING",
						"grupo", "", "tarifa", "")));
		assertEquals(List.of("numero_federacion: El número de federación está repetido en la fila 4.",
				"disciplina: Esta persona está dos veces en esta disciplina: fila 5."), motivos(filas.get(0).errores()));
		assertEquals(List.of(), motivos(filas.get(1).errores()));
		assertEquals(List.of("numero_federacion: El número de federación está repetido en la fila 2."),
				motivos(filas.get(2).errores()));
		assertEquals(List.of("disciplina: Esta persona está dos veces en esta disciplina: fila 2."),
				motivos(filas.get(3).errores()));
		assertEquals(List.of(), motivos(filas.get(4).errores()));
		assertEquals(5, filas.get(0).errores().get(0).numeroFederacion());
		assertEquals("TAEKWONDO", filas.get(0).errores().get(0).disciplina());
		assertEquals(4, filas.get(2).errores().get(0).fila());
	}

	@Test
	void yaCargada_seSaltaSinErroresNiAvisos() {
		FilaValidada f = una(HojaDePrueba.valores("numero_federacion", "900", "telefono", ""));
		assertTrue(f.yaCargada());
		assertFalse(f.lista());
		assertEquals(List.of(), f.errores());
		assertEquals(List.of(), f.avisos());
		assertEquals("TAEKWONDO", f.disciplina());
		// Ya cargada no cuenta como repetida.
		List<FilaValidada> dos = validar(List.of(HojaDePrueba.valores("numero_federacion", "900"),
				HojaDePrueba.valores("numero_federacion", "900")));
		assertTrue(dos.get(0).yaCargada() && dos.get(1).yaCargada());
		assertEquals(List.of(), dos.get(1).errores());
		// Con el número de 500 pero el nombre y la fecha de otra persona: no es 500, es un error.
		FilaValidada otra = una(fila("numero_federacion", "900"));
		assertFalse(otra.yaCargada());
		assertNull(otra.alumnoExistente());
		assertEquals(List.of("numero_federacion: " + ValidacionFilas.NUMERO_DE_OTRO), motivos(otra.errores()));
		// El mismo número en otra disciplina no está cargado.
		assertFalse(una(fila("numero_federacion", "900", "disciplina", "KICKBOXING", "grupo", "", "tarifa", ""))
				.yaCargada());
	}

	// ------------------------------------------------------------------ personas con varias filas

	/** Una persona con taekwondo y kickboxing: la 2.ª fila, con los datos personales vacíos, los toma de la 1.ª. */
	@Test
	void unaPersonaEnDosDisciplinas_laSegundaFilaHeredaLosDatos() {
		List<FilaValidada> filas = validar(List.of(
				fila("numero_federacion", "11", "dni_nie", "11111111H"),
				HojaDePrueba.valores("numero_federacion", "12", "dni_nie", "11111111H", "disciplina", "Kickboxing",
						"grado", "VERDE", "grupo", "Kick Mollina")));
		assertEquals(List.of(), motivos(filas.get(1).errores()));
		assertTrue(filas.get(0).lista() && filas.get(1).lista());
		assertEquals(filas.get(0).persona(), filas.get(1).persona());
		DatosAlumno segunda = filas.get(1).datos();
		assertEquals("Ana", segunda.nombre());
		assertEquals("Ficticia Uno", segunda.apellidos());
		assertEquals(MENOR, segunda.fechaNacimiento());
		assertEquals(10L, segunda.sedeId());
		assertEquals("600000001", segunda.telefono());
		assertEquals("KICKBOXING", segunda.disciplina());
		assertEquals(12, segunda.numeroLicencia());
		assertEquals("VERDE", segunda.grado());
		assertEquals(104L, segunda.grupoId());
		assertNull(segunda.tarifa());
		// Sin DNI: la persona es nombre + apellidos + fecha de nacimiento (sin mayúsculas, tildes ni espacios de más).
		List<FilaValidada> porNombre = validar(List.of(fila("numero_federacion", "21", "nombre", "José Luis"),
				HojaDePrueba.valores("numero_federacion", "22", "nombre", "jose  luis", "apellidos", "FICTICIA UNO",
						"fecha_nacimiento", MENOR, "disciplina", "KICKBOXING")));
		assertEquals(List.of(), motivos(porNombre.get(1).errores()));
		assertEquals(porNombre.get(0).persona(), porNombre.get(1).persona());
		assertEquals("José Luis", porNombre.get(1).datos().nombre());
	}

	@Test
	void unaPersona_datosPersonalesDistintos_errorQueCitaLaPrimeraFila() {
		List<FilaValidada> filas = validar(List.of(
				fila("numero_federacion", "11", "dni_nie", "11111111H"),
				HojaDePrueba.valores("numero_federacion", "12", "dni_nie", "11111111H", "disciplina", "KICKBOXING",
						"telefono", "611111111", "sede", "Estepa", "nombre", "ANA")));
		// El nombre con otras mayúsculas coincide; el teléfono y la sede, no.
		assertEquals(List.of("sede: No coincide con la fila 2 (la misma persona): déjalo vacío o escribe lo mismo.",
				"telefono: No coincide con la fila 2 (la misma persona): déjalo vacío o escribe lo mismo."),
				motivos(filas.get(1).errores()));
		assertTrue(filas.get(0).lista());
		assertFalse(filas.get(1).lista());
		// La primera sin DNI y la segunda con él: no coinciden.
		List<FilaValidada> dni = validar(List.of(fila("numero_federacion", "31"),
				HojaDePrueba.valores("numero_federacion", "32", "nombre", "Ana", "apellidos", "Ficticia Uno",
						"fecha_nacimiento", MENOR, "dni_nie", "11111111H", "disciplina", "KICKBOXING")));
		assertEquals(List.of("dni_nie: Ponlo en la fila 2 (la primera de esta persona)."),
				motivos(dni.get(1).errores()));
	}

	@Test
	void unaPersona_conErroresEnSuPrimeraFila_laSegundaNoEstaLista() {
		List<FilaValidada> filas = validar(List.of(fila("numero_federacion", "11", "dni_nie", "11111111H",
				"telefono", "12"), HojaDePrueba.valores("numero_federacion", "12", "dni_nie", "11111111H", "disciplina",
						"KICKBOXING")));
		assertEquals(List.of("telefono: El teléfono no es válido: escribe de 9 a 15 cifras."),
				motivos(filas.get(0).errores()));
		assertEquals(List.of("null: Corrige antes los datos de esta persona en la fila 2."),
				motivos(filas.get(1).errores()));
	}

	@Test
	void noFederado_sinNumero_sinLicenciaYSinNumeroInventado() {
		FilaValidada f = una(fila("numero_federacion", ""));
		assertEquals(List.of(), motivos(f.errores()));
		assertTrue(f.lista());
		assertNull(f.numeroFederacion());
		assertNull(f.datos().numeroLicencia());
		// Dos no federados distintos, sin número: no son repetidos.
		List<FilaValidada> dos = validar(List.of(fila("numero_federacion", ""), fila("numero_federacion", "",
				"nombre", "Otra")));
		assertTrue(dos.get(0).lista() && dos.get(1).lista());
		assertFalse(dos.get(0).persona() == dos.get(1).persona());
	}

	// ------------------------------------------------------------------ personas que ya están en la escuela

	@Test
	void yaEnLaEscuela_conEsaDisciplina_yaCargada_porDniOPorNombreYFecha() {
		// 500: DNI 12345678Z con taekwondo; sin número en la hoja.
		FilaValidada porDni = una(fila("numero_federacion", "", "dni_nie", "12345678z"));
		assertTrue(porDni.yaCargada());
		assertEquals(List.of(), porDni.errores());
		assertEquals(500L, porDni.alumnoExistente());
		// 501: sin DNI; nombre, apellidos y fecha de nacimiento.
		FilaValidada porNombre = una(fila("numero_federacion", "", "nombre", "BERTA", "apellidos", "existente dos"));
		assertTrue(porNombre.yaCargada());
		assertEquals(501L, porNombre.alumnoExistente());
		// Con número nuevo: también ya cargada (la persona ya tiene la disciplina).
		assertTrue(una(fila("numero_federacion", "777", "dni_nie", "12345678Z")).yaCargada());
	}

	/** d589: ya está en la escuela con otra disciplina: se le añade esta inscripción, con aviso. */
	@Test
	void yaEnLaEscuela_conOtraDisciplina_seAnadeLaInscripcionConAviso() {
		for (Map<String, Object> f : List.of(
				fila("numero_federacion", "", "dni_nie", "12345678Z", "disciplina", "KICKBOXING", "grupo", "", "tarifa",
						""),
				fila("numero_federacion", "55", "nombre", "Berta", "apellidos", "Existente Dos", "disciplina",
						"KICKBOXING", "grupo", "", "tarifa", ""))) {
			FilaValidada r = una(f);
			assertTrue(r.lista(), motivos(r.errores()).toString());
			assertFalse(r.yaCargada());
			assertTrue(motivos(r.avisos()).contains("null: Ya está en la escuela: se le añadirá esta disciplina sin "
					+ "cambiar sus datos personales."), motivos(r.avisos()).toString());
		}
		assertEquals(500L, una(fila("numero_federacion", "", "dni_nie", "12345678Z", "disciplina", "KICKBOXING",
				"grupo", "", "tarifa", "")).alumnoExistente());
		// Otra persona con el mismo nombre pero otra fecha: no es la misma.
		FilaValidada otra = una(fila("numero_federacion", "", "nombre", "Berta", "apellidos", "Existente Dos",
				"fecha_nacimiento", MENOR.minusDays(1)));
		assertNull(otra.alumnoExistente());
		assertFalse(otra.yaCargada());
	}

	@Test
	void yaEnLaEscuela_deBaja_error() {
		FilaValidada f = una(fila("numero_federacion", "", "dni_nie", "22222222J", "fecha_nacimiento",
				LocalDate.of(1995, 1, 1), "disciplina", "KICKBOXING", "grupo", "", "tarifa", ""));
		assertEquals(List.of("null: Ya está en la escuela, pero de baja: dale de alta en el panel antes de cargar."),
				motivos(f.errores()));
	}

	/** Licencia 901 de kickboxing del alumno 501; la hoja la pone a otra persona que ya está (500): error. */
	@Test
	void numeroDeOtroAlumnoDeLaEscuela_error() {
		FilaValidada f = una(fila("numero_federacion", "901", "dni_nie", "12345678Z", "disciplina", "KICKBOXING",
				"grupo", "", "tarifa", ""));
		assertEquals(List.of("numero_federacion: Este número de federación es de otro alumno de la escuela en esta "
				+ "disciplina."), motivos(f.errores()));
	}

	/**
	 * El número 900 es la licencia de 500 (DNI 12345678Z, Eva); la hoja lo pone a una persona con otro DNI que no está en
	 * la escuela: no es 500. Error en esa fila, y su fila de kickboxing no se añade a 500.
	 */
	@Test
	void numeroDeOtroAlumno_conDniDesconocido_errorYNoSeAnadeAlDueno() {
		List<FilaValidada> filas = validar(List.of(
				fila("numero_federacion", "900", "dni_nie", "11111111H"),
				HojaDePrueba.valores("numero_federacion", "", "dni_nie", "11111111H", "disciplina", "KICKBOXING",
						"grado", "VERDE", "grupo", "Kick Mollina")));
		assertFalse(filas.get(0).yaCargada());
		assertEquals(List.of("numero_federacion: " + ValidacionFilas.NUMERO_DE_OTRO), motivos(filas.get(0).errores()));
		for (FilaValidada f : filas) {
			assertNull(f.alumnoExistente());
		}
		// Igual con el nombre y la fecha de 500 pero otro DNI.
		List<FilaValidada> mismoNombre = validar(List.of(
				fila("numero_federacion", "900", "dni_nie", "11111111H", "nombre", "Eva", "apellidos", "Existente Uno",
						"fecha_nacimiento", LocalDate.of(2000, 1, 1)),
				HojaDePrueba.valores("numero_federacion", "", "dni_nie", "11111111H", "disciplina", "KICKBOXING",
						"grado", "VERDE", "grupo", "Kick Mollina")));
		assertEquals(List.of("numero_federacion: " + ValidacionFilas.NUMERO_DE_OTRO),
				motivos(mismoNombre.get(0).errores()));
		assertNull(mismoNombre.get(1).alumnoExistente());
		// Sin DNI, con el nombre y la fecha de 500 (sin tildes ni mayúsculas): sí es 500, y ya cargada.
		FilaValidada suya = una(fila("numero_federacion", "900", "nombre", "EVA", "apellidos", "existente uno",
				"fecha_nacimiento", LocalDate.of(2000, 1, 1)));
		assertTrue(suya.yaCargada());
		assertEquals(500L, suya.alumnoExistente());
	}

	/** El número 950 es la licencia de un alumno eliminado (anonimizado, fuera de los alumnos): error, no «ya cargada». */
	@Test
	void numeroDeUnAlumnoEliminado_error() {
		ContextoEscuela conEliminado = new ContextoEscuela(ESCUELA.disciplinaPorDefecto(), ESCUELA.disciplinas(),
				ESCUELA.sedes(), ESCUELA.grupos(), ESCUELA.tarifas(), ESCUELA.grado(), ESCUELA.alumnos(),
				Map.of(new ContextoEscuela.Licencia("TAEKWONDO", 950), 599L), ESCUELA.esEmail());
		List<FilaValidada> filas = validar(conEliminado, List.of(
				fila("numero_federacion", "950", "dni_nie", "11111111H"),
				HojaDePrueba.valores("numero_federacion", "", "dni_nie", "11111111H", "disciplina", "KICKBOXING",
						"grado", "VERDE", "grupo", "Kick Mollina")));
		assertFalse(filas.get(0).yaCargada());
		assertEquals(List.of("numero_federacion: " + ValidacionFilas.NUMERO_DE_ELIMINADO),
				motivos(filas.get(0).errores()));
		assertNull(filas.get(1).alumnoExistente());
	}

	/**
	 * Dos personas de la hoja (DNI distintos, mismo nombre y fecha) que serían el mismo alumno sin DNI (501): error en la
	 * segunda, no se juntan en silencio.
	 */
	@Test
	void dosPersonasDeLaHoja_elMismoAlumnoDeLaEscuela_errorEnLaSegunda() {
		List<FilaValidada> filas = validar(List.of(
				fila("numero_federacion", "", "nombre", "Berta", "apellidos", "Existente Dos", "dni_nie", "11111111H",
						"disciplina", "KICKBOXING", "grupo", "", "tarifa", ""),
				fila("numero_federacion", "", "nombre", "Berta", "apellidos", "Existente Dos", "dni_nie", "12345679S",
						"disciplina", "KICKBOXING", "grupo", "", "tarifa", "")));
		assertFalse(filas.get(0).persona() == filas.get(1).persona());
		assertEquals(501L, filas.get(0).alumnoExistente());
		assertTrue(filas.get(0).lista(), motivos(filas.get(0).errores()).toString());
		assertEquals(List.of("dni_nie: Es el mismo alumno de la escuela que la persona de la fila 2: "
				+ "revisa el DNI/NIE de las dos."), motivos(filas.get(1).errores()));
		assertFalse(filas.get(1).lista());
	}

	@Test
	void errorDeFormula_unErrorPorCelda() {
		FilaValidada f = una(fila("telefono", Valor.ERROR, "grado", Valor.ERROR));
		assertEquals(List.of("grado: La celda tiene un error de fórmula: escribe el valor.",
				"telefono: La celda tiene un error de fórmula: escribe el valor."), motivos(f.errores()));
	}

	@Test
	void formulaSinValor_unErrorPorCelda_queNoSeLeeComoCero() {
		FilaValidada f = una(fila("nombre", Valor.FORMULA_SIN_VALOR, "fecha_nacimiento", Valor.FORMULA_SIN_VALOR,
				"telefono", Valor.ERROR));
		assertEquals(List.of("fecha_nacimiento: La celda tiene una fórmula sin valor: escribe el dato.",
				"nombre: La celda tiene una fórmula sin valor: escribe el dato.",
				"telefono: La celda tiene un error de fórmula: escribe el valor."), motivos(f.errores()));
		assertNull(f.datos());
	}

	@Test
	void nombreDeUnaFormulaConValorVacio_dalErrorEnNombre_yNoSeValidaComoCero() throws java.io.IOException {
		byte[] xlsx = LectorHojaAlumnosTest.xlsxConFormula("UPPER(\"x\")", null, "");
		HojaAlumnos hoja = LectorHojaAlumnos.leer(xlsx, "hoja.xlsx",
				"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
		FilaValidada f = new ValidacionFilas(ESCUELA, HOY).validar(hoja.filas()).get(0);
		assertTrue(motivos(f.errores()).contains("nombre: La celda tiene una fórmula sin valor: escribe el dato."),
				motivos(f.errores()).toString());
		assertNull(f.datos());
	}

	@Test
	void largos_errores() {
		String largo = "x".repeat(256);
		assertEquals(List.of("nombre: El nombre es demasiado largo: máximo 255 caracteres.",
				"localidad: La localidad es demasiado larga: máximo 100 caracteres.",
				"codigo_postal: El código postal es demasiado largo: máximo 10 caracteres."),
				motivos(una(fila("nombre", largo, "localidad", "y".repeat(101), "codigo_postal", "12345678901")).errores()));
	}

	@Test
	void losMotivosNoCitanDatosPersonales() {
		List<FilaValidada> filas = validar(List.of(
				fila("nombre", "NombreSecreto", "apellidos", "ApellidoSecreto", "dni_nie", "99999999R", "telefono", "1",
						"email_familia", "secreto@", "tutor_nombre", "TutorSecreto", "tutor_dni", "88888888Y",
						"sede", "Nada"),
				fila("nombre", "NombreSecreto", "dni_nie", "99999999R", "numero_federacion", "2")));
		for (FilaValidada f : filas) {
			for (Incidencia i : f.errores()) {
				for (String secreto : List.of("Secreto", "99999999R", "88888888Y", "secreto@")) {
					assertFalse(i.motivo().contains(secreto), i.motivo());
				}
			}
		}
		assertNotNull(filas.get(0).errores());
	}
}
