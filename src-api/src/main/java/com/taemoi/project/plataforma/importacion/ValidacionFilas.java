package com.taemoi.project.plataforma.importacion;

import static com.taemoi.project.plataforma.importacion.ColumnasHoja.APELLIDOS;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.AUTORIZACION_IMAGEN;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.CODIGO_POSTAL;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.DIRECCION;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.DISCIPLINA;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.DNI_NIE;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.EMAIL_FAMILIA;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.FECHA_LICENCIA;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.FECHA_NACIMIENTO;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.GRADO;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.GRUPO;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.LOCALIDAD;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.NOMBRE;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.NUMERO_FEDERACION;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.OBSERVACIONES;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.SEDE;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.TARIFA;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.TELEFONO;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.TELEFONO2;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.TUTOR_DNI;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.TUTOR_NOMBRE;
import static com.taemoi.project.plataforma.importacion.ColumnasHoja.TUTOR_PARENTESCO;
import static com.taemoi.project.plataforma.importacion.ContextoEscuela.clave;
import static com.taemoi.project.plataforma.importacion.ContextoEscuela.claveSinTildes;
import static com.taemoi.project.plataforma.importacion.ConversionGrados.citado;

import java.time.LocalDate;
import java.time.Period;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;

import com.taemoi.project.entities.AplicaGrado;
import com.taemoi.project.entities.ParentescoTutor;
import com.taemoi.project.utils.EmailUtils;
import com.taemoi.project.utils.NifUtils;
import com.taemoi.project.utils.TelefonoUtils;

/**
 * Reglas por fila del importador (fase4-importacion-plan.md §4.2 y §4.3; fase4-catalogo-deportes-plan.md §6), sin base
 * de datos: la escuela llega ya leída en un {@link ContextoEscuela}. Los motivos solo citan valores de catálogo (sede,
 * grupo, grado, tarifa, disciplina) y números de fila, nunca datos personales.
 *
 * <p>Una fila es una persona en una disciplina. Las filas de una misma persona (mismo DNI/NIE o, sin él, mismo nombre,
 * apellidos y fecha de nacimiento) se agrupan: los datos personales son los de su primera fila (la «referencia»); en las
 * demás pueden ir vacíos, y si van rellenos tienen que coincidir. Una persona que ya está en la escuela (por DNI, por
 * nombre y fecha, o por su número de federación) con esa disciplina está ya cargada; con otra, se le añade la inscripción
 * sin tocar sus datos (d589).
 */
final class ValidacionFilas {

	static final String DIRECCION_PENDIENTE = "Pendiente";

	static final String AVISO_SIN_DIRECCION = "Sin dirección: entrará como «Pendiente».";
	static final String AVISO_SIN_TARIFA = "Sin tarifa: no tendrá importe de mensualidad.";
	static final String AVISO_TARIFA_FAMILIAR = "Tarifa familiar: entra con el importe general; revisa el importe en la "
			+ "ficha.";
	static final String AVISO_SIN_GRUPO = "Sin grupo: no estará en ningún turno.";
	static final String AVISO_SIN_CORREO = "Sin correo: la familia no podrá crear su cuenta.";
	static final String AVISO_ADULTO_SIN_DNI = "Adulto sin DNI/NIE: añádelo cuando lo tengas.";
	static final String AVISO_YA_EN_LA_ESCUELA = "Ya está en la escuela: se le añadirá esta disciplina sin cambiar sus "
			+ "datos personales.";

	static final String FALTA_TELEFONO = "Falta el teléfono.";
	static final String ERROR_DE_FORMULA = "La celda tiene un error de fórmula: escribe el valor.";
	static final String FORMULA_SIN_VALOR = "La celda tiene una fórmula sin valor: escribe el dato.";
	static final String VARIAS_DISCIPLINAS = "La escuela tiene varias disciplinas: escribe cuál en la columna "
			+ "disciplina.";
	static final String SIN_GRADOS = "Esta disciplina no tiene grados: deja la celda vacía.";
	static final String SIN_PUM = "En esta disciplina no hay PUM.";
	static final String DE_BAJA = "Ya está en la escuela, pero de baja: dale de alta en el panel antes de cargar.";
	static final String NUMERO_DE_OTRO = "Este número de federación es de otro alumno de la escuela en esta disciplina.";
	static final String NUMERO_DE_ELIMINADO = "Este número de federación es de un alumno eliminado de la escuela en esta "
			+ "disciplina: no se puede volver a usar.";
	static final String MISMO_ALUMNO_QUE = "Es el mismo alumno de la escuela que la persona de la fila ";
	static final String VARIOS_EN_LA_ESCUELA = "Hay varios alumnos en la escuela con este nombre y fecha de nacimiento: "
			+ "escribe el DNI/NIE.";
	static final String VARIAS_EN_LA_HOJA = "Hay varias personas en la hoja con este nombre y fecha de nacimiento: "
			+ "escribe el DNI/NIE.";

	/** Las columnas que se leen; las de la federación ({@code nombre_federacion}, {@code menor}…) solo son de consulta. */
	private static final List<String> USADAS = List.of(NUMERO_FEDERACION, FECHA_NACIMIENTO, FECHA_LICENCIA, NOMBRE,
			APELLIDOS, DNI_NIE, GRADO, SEDE, GRUPO, EMAIL_FAMILIA, TELEFONO, TELEFONO2, DIRECCION, LOCALIDAD,
			CODIGO_POSTAL, TUTOR_NOMBRE, TUTOR_PARENTESCO, TUTOR_DNI, TARIFA, AUTORIZACION_IMAGEN, OBSERVACIONES,
			DISCIPLINA);

	/** Los datos de la persona: se toman de su primera fila; en las demás, vacíos o iguales. En este orden se comparan. */
	private static final List<String> PERSONALES = List.of(NOMBRE, APELLIDOS, FECHA_NACIMIENTO, DNI_NIE, SEDE,
			EMAIL_FAMILIA, TELEFONO, TELEFONO2, DIRECCION, LOCALIDAD, CODIGO_POSTAL, TUTOR_NOMBRE, TUTOR_PARENTESCO,
			TUTOR_DNI, AUTORIZACION_IMAGEN, OBSERVACIONES);
	private static final Set<String> PERSONALES_SET = Set.copyOf(PERSONALES);

	private static final Pattern DNI_NIE_VALIDO = Pattern.compile("[0-9XYZ][0-9]{7}[A-Z]");
	private static final Pattern CIFRAS = Pattern.compile("[0-9]{1,10}");
	/** Columnas VARCHAR(255) de alumno; {@code localidad} 100, {@code codigo_postal} 10, {@code tutor.nombre} 180. */
	private static final int MAXIMO_TEXTO = 255;
	private static final int MAXIMO_LOCALIDAD = 100;
	private static final int MAXIMO_CODIGO_POSTAL = 10;
	private static final int MAXIMO_TUTOR = 180;
	/** Mayoría de edad legal: tutor responsable, quién firma la imagen y aviso de adulto sin DNI. No cuenta para el grado. */
	private static final int MAYORIA_DE_EDAD = 18;

	private final ContextoEscuela escuela;
	private final LocalDate hoy;
	private final Map<Long, ContextoEscuela.AlumnoRef> alumnosPorId = new HashMap<>();

	ValidacionFilas(ContextoEscuela escuela, LocalDate hoy) {
		this.escuela = escuela;
		this.hoy = hoy;
		for (ContextoEscuela.AlumnoRef alumno : escuela.alumnos()) {
			alumnosPorId.put(alumno.id(), alumno);
		}
	}

	List<FilaValidada> validar(List<FilaHoja> filas) {
		List<Revision> revisiones = filas.stream().map(Revision::new).toList();
		revisiones.forEach(this::identificar);
		List<Persona> personas = agrupar(revisiones);
		personas.forEach(this::resolverEnLaEscuela);
		mismoAlumno(personas);
		revisiones.forEach(this::revisar);
		repetidas(revisiones, r -> r.numero == null || r.disciplina == null ? null
				: r.disciplina.codigo() + "#" + r.numero, NUMERO_FEDERACION,
				"El número de federación está repetido en la fila ");
		repetidas(revisiones, r -> r.disciplina == null ? null : r.persona.indice + "#" + r.disciplina.codigo(),
				DISCIPLINA, "Esta persona está dos veces en esta disciplina: fila ");
		for (Persona persona : personas) {
			if (persona.conErrores) {
				for (Revision r : persona.filas) {
					if (r != persona.referencia && !r.yaCargada) {
						r.error(null, "Corrige antes los datos de esta persona en la fila " + persona.referencia.fila.fila()
								+ ".");
					}
				}
			}
		}
		return revisiones.stream().map(Revision::cerrar).toList();
	}

	// ------------------------------------------------------------------ quién es cada fila

	/** Número, disciplina y lo que identifica a la persona (sin apuntar errores de los datos personales todavía). */
	private void identificar(Revision r) {
		r.numero = numeroFederacion(r);
		r.disciplina = disciplina(r);
		String nif = NifUtils.normalizeForComparison(r.texto(DNI_NIE));
		r.nifId = nif != null && DNI_NIE_VALIDO.matcher(nif).matches() ? nif : null;
		Valor fecha = r.valor(FECHA_NACIMIENTO);
		LocalDate nacimiento = r.conError(FECHA_NACIMIENTO) || fecha.vacio() ? null : CeldaExcel.fecha(fecha);
		r.fechaId = nacimiento == null || nacimiento.isAfter(hoy) ? null : nacimiento;
		r.nombreId = claveDePersona(r.texto(NOMBRE), r.texto(APELLIDOS));
	}

	/** Nombre y apellidos sin mayúsculas, tildes ni espacios de más; {@code null} si falta alguno. */
	private static String claveDePersona(String nombre, String apellidos) {
		if (nombre == null || nombre.isBlank() || apellidos == null || apellidos.isBlank()) {
			return null;
		}
		return claveSinTildes(nombre) + "|" + claveSinTildes(apellidos);
	}

	/**
	 * d582: misma persona = mismo DNI/NIE; sin él, mismo nombre, apellidos y fecha de nacimiento. Una fila sin DNI se une
	 * a la persona con ese nombre y fecha; una con DNI, a la del mismo DNI o, si no la hay, a la que tiene ese nombre y
	 * fecha sin DNI (y entonces el DNI «no coincide» con su primera fila).
	 */
	private List<Persona> agrupar(List<Revision> revisiones) {
		List<Persona> personas = new ArrayList<>();
		Map<String, Persona> porNif = new HashMap<>();
		for (Revision r : revisiones) {
			Persona persona = null;
			boolean conNombre = r.nombreId != null && r.fechaId != null;
			if (r.nifId != null) {
				persona = porNif.get(r.nifId);
				if (persona == null && conNombre) {
					List<Persona> sinDni = personas.stream().filter(p -> p.nif == null && r.nombreId.equals(p.nombreId)
							&& r.fechaId.equals(p.fecha)).toList();
					persona = sinDni.size() == 1 ? sinDni.get(0) : null;
				}
			} else if (conNombre) {
				List<Persona> mismas = personas.stream()
						.filter(p -> r.nombreId.equals(p.nombreId) && r.fechaId.equals(p.fecha)).toList();
				if (mismas.size() == 1) {
					persona = mismas.get(0);
				} else if (mismas.size() > 1) {
					r.error(DNI_NIE, VARIAS_EN_LA_HOJA);
				}
			}
			if (persona == null) {
				persona = new Persona(personas.size(), r);
				personas.add(persona);
				if (persona.nif != null) {
					porNif.put(persona.nif, persona);
				}
			} else {
				persona.filas.add(r);
			}
			r.persona = persona;
		}
		return personas;
	}

	/**
	 * La persona en la escuela: por DNI; sin él (o sin alumno con ese DNI), por nombre, apellidos y fecha de nacimiento
	 * (solo alumnos sin DNI si la fila lo lleva); y si no, el alumno de su número de federación, solo si es compatible
	 * con lo que trae la hoja ({@link #compatible}). Con ella, qué filas están ya cargadas (esa disciplina ya la tiene).
	 * Un número de otro alumno, o de un alumno eliminado, es un error de esa fila.
	 */
	private void resolverEnLaEscuela(Persona p) {
		List<ContextoEscuela.AlumnoRef> coinciden = List.of();
		if (p.nif != null) {
			coinciden = escuela.alumnos().stream().filter(a -> p.nif.equals(a.nif())).toList();
		}
		if (coinciden.isEmpty() && p.nombreId != null && p.fecha != null) {
			coinciden = escuela.alumnos().stream().filter(a -> (p.nif == null || a.nif() == null)
					&& p.nombreId.equals(claveDePersona(a.nombre(), a.apellidos()))
					&& p.fecha.equals(a.fechaNacimiento())).toList();
		}
		if (coinciden.size() > 1) {
			p.referencia.error(DNI_NIE, VARIOS_EN_LA_ESCUELA);
			p.ambigua = true;
		} else if (coinciden.size() == 1) {
			p.alumno = coinciden.get(0);
		}
		for (Revision r : p.filas) {
			if (r.numero == null || r.disciplina == null) {
				continue;
			}
			Long dueno = escuela.licencias().get(new ContextoEscuela.Licencia(r.disciplina.codigo(), r.numero));
			if (dueno == null) {
				continue;
			}
			ContextoEscuela.AlumnoRef suyo = alumnosPorId.get(dueno);
			if (suyo == null) {
				// Licencia de un alumno eliminado (anonimizado): no es «ya cargada» ni se reutiliza.
				r.error(NUMERO_FEDERACION, NUMERO_DE_ELIMINADO);
				r.numeroDeOtro = true;
				continue;
			}
			if (p.alumno == null && !p.ambigua && compatible(p, suyo)) {
				p.alumno = suyo;
			}
			boolean suya = p.alumno == null ? p.ambigua && compatible(p, suyo) : p.alumno.id().equals(dueno);
			if (suya) {
				// Su número ya es una licencia de la disciplina en la escuela (como antes de la PR-D).
				r.yaCargada = true;
			} else {
				r.error(NUMERO_FEDERACION, NUMERO_DE_OTRO);
				r.numeroDeOtro = true;
			}
		}
		for (Revision r : p.filas) {
			if (!r.yaCargada && !r.numeroDeOtro && r.disciplina != null && p.alumno != null
					&& p.alumno.disciplinas().contains(r.disciplina.codigo())) {
				r.yaCargada = true;
			}
		}
		if (p.alumno != null && !p.alumno.activo()) {
			p.filas.stream().filter(r -> !r.yaCargada).findFirst().ifPresent(r -> r.error(null, DE_BAJA));
		}
	}

	/**
	 * El dueño de un número de federación puede ser la persona de la hoja solo si nada de lo que trae la hoja lo
	 * contradice: su DNI/NIE (si los dos lo tienen, el mismo), y su nombre, apellidos y fecha de nacimiento (sin
	 * mayúsculas, tildes ni espacios de más) si la hoja los trae. Una persona nueva de la hoja siempre trae nombre,
	 * apellidos y fecha (si no, su primera fila tiene errores), así que nunca se escribe en un alumno sin comprobarlos.
	 */
	private static boolean compatible(Persona p, ContextoEscuela.AlumnoRef dueno) {
		if (p.nif != null && dueno.nif() != null && !p.nif.equals(dueno.nif())) {
			return false;
		}
		if (p.nombreId != null && !p.nombreId.equals(claveDePersona(dueno.nombre(), dueno.apellidos()))) {
			return false;
		}
		return p.fecha == null || p.fecha.equals(dueno.fechaNacimiento());
	}

	/**
	 * Dos personas de la hoja no pueden ser el mismo alumno de la escuela (p. ej., con DNI distintos y el mismo nombre y
	 * fecha que un alumno sin DNI): error en la segunda, si tiene algo que cargar. No se juntan en silencio.
	 */
	private static void mismoAlumno(List<Persona> personas) {
		Map<Long, Persona> porAlumno = new HashMap<>();
		for (Persona p : personas) {
			if (p.alumno == null) {
				continue;
			}
			Persona primera = porAlumno.putIfAbsent(p.alumno.id(), p);
			if (primera != null && p.filas.stream().anyMatch(r -> !r.yaCargada)) {
				p.referencia.error(DNI_NIE, MISMO_ALUMNO_QUE + primera.referencia.fila.fila()
						+ ": revisa el DNI/NIE de las dos.");
			}
		}
	}

	// ------------------------------------------------------------------ una fila

	private void revisar(Revision r) {
		Persona p = r.persona;
		boolean referencia = p.referencia == r;
		boolean inscribir = !r.yaCargada;
		boolean personal = referencia && p.filas.stream().anyMatch(f -> !f.yaCargada);
		if (!inscribir && !personal) {
			return;
		}
		r.referenciaRevisada = personal;
		// Los avisos de los datos personales, solo de las personas nuevas: de las que ya están no se escribe nada.
		r.avisosPersonales = p.alumno == null;
		for (String columna : inscribir ? USADAS : PERSONALES) {
			if (r.conError(columna)) {
				r.error(columna, r.valor(columna).formulaSinValor() ? FORMULA_SIN_VALOR : ERROR_DE_FORMULA);
			}
		}
		ContextoEscuela.DisciplinaRef disciplina = r.disciplina;

		String nombre = null;
		String apellidos = null;
		LocalDate nacimiento = p.fecha;
		boolean menor = false;
		if (referencia) {
			nombre = obligatorio(r, NOMBRE, "Falta el nombre.");
			largo(r, NOMBRE, nombre, MAXIMO_TEXTO, "El nombre es demasiado largo: máximo 255 caracteres.");
			apellidos = obligatorio(r, APELLIDOS, "Faltan los apellidos.");
			largo(r, APELLIDOS, apellidos, MAXIMO_TEXTO, "Los apellidos son demasiado largos: máximo 255 caracteres.");
			nacimiento = fechaNacimiento(r);
			menor = nacimiento != null && Period.between(nacimiento, hoy).getYears() < MAYORIA_DE_EDAD;
			p.nifValido = dni(r, DNI_NIE, "El DNI/NIE no es válido.");
			if (p.nifValido == null && !r.conError(DNI_NIE) && nacimiento != null && !menor) {
				r.avisoPersonal(DNI_NIE, AVISO_ADULTO_SIN_DNI);
			}
		} else {
			comparar(r, p.referencia);
		}

		String grado = inscribir ? grado(r, nacimiento, disciplina) : null;
		if (referencia) {
			p.sede = sede(r);
		}
		Long grupo = inscribir ? grupo(r, p.sede, disciplina) : null;

		if (referencia) {
			String email = EmailUtils.normalizeEmail(r.texto(EMAIL_FAMILIA));
			if (email != null && email.isEmpty() && !r.conError(EMAIL_FAMILIA)) {
				r.avisoPersonal(EMAIL_FAMILIA, AVISO_SIN_CORREO);
			} else if (email != null && !email.isEmpty()
					&& (email.length() > MAXIMO_TEXTO || !escuela.esEmail().test(email))) {
				r.error(EMAIL_FAMILIA, "El correo de la familia no es válido.");
			}

			String telefono = obligatorio(r, TELEFONO, FALTA_TELEFONO);
			if (!telefono.isEmpty() && !TelefonoUtils.esValido(telefono)) {
				r.error(TELEFONO, "El teléfono no es válido: escribe de 9 a 15 cifras.");
			}
			String telefono2 = r.texto(TELEFONO2);
			if (!telefono2.isEmpty() && !TelefonoUtils.esValido(telefono2)) {
				r.error(TELEFONO2, "El segundo teléfono no es válido: escribe de 9 a 15 cifras.");
			}

			String direccion = r.texto(DIRECCION);
			if (direccion.isEmpty() && !r.conError(DIRECCION)) {
				r.avisoPersonal(DIRECCION, AVISO_SIN_DIRECCION);
				direccion = DIRECCION_PENDIENTE;
			}
			largo(r, DIRECCION, direccion, MAXIMO_TEXTO, "La dirección es demasiado larga: máximo 255 caracteres.");
			String localidad = r.texto(LOCALIDAD);
			largo(r, LOCALIDAD, localidad, MAXIMO_LOCALIDAD, "La localidad es demasiado larga: máximo 100 caracteres.");
			String codigoPostal = r.texto(CODIGO_POSTAL);
			largo(r, CODIGO_POSTAL, codigoPostal, MAXIMO_CODIGO_POSTAL,
					"El código postal es demasiado largo: máximo 10 caracteres.");

			String tutorNombre = r.texto(TUTOR_NOMBRE);
			largo(r, TUTOR_NOMBRE, tutorNombre, MAXIMO_TUTOR,
					"El nombre del tutor es demasiado largo: máximo 180 caracteres.");
			ParentescoTutor parentesco = parentesco(r);
			String tutorNif = dni(r, TUTOR_DNI, "El DNI del tutor no es válido.");
			if (tutorNombre.isEmpty() && !r.conError(TUTOR_NOMBRE)
					&& (!r.texto(TUTOR_PARENTESCO).isEmpty() || !r.texto(TUTOR_DNI).isEmpty())) {
				r.error(TUTOR_NOMBRE, "Falta el nombre del tutor.");
			}

			String tarifa = inscribir ? tarifa(r, disciplina) : null;
			DatosAlumno.UsoImagen usoImagen = usoImagen(r);
			LocalDate fechaLicencia = inscribir ? fechaOpcional(r, FECHA_LICENCIA,
					"La fecha de licencia no es válida: escríbela como DD/MM/AAAA.") : null;
			String observaciones = r.texto(OBSERVACIONES);

			p.conErrores = r.errores.stream().anyMatch(e -> e[0] == null || PERSONALES_SET.contains(e[0]));
			if (!p.conErrores && p.sede != null) {
				p.datos = new DatosAlumno(null, null, nombre, apellidos, nacimiento, menor, p.nifValido,
						TelefonoUtils.normalizar(telefono), TelefonoUtils.normalizar(telefono2),
						email == null || email.isEmpty() ? null : email, direccion, vacioANulo(localidad),
						vacioANulo(codigoPostal), vacioANulo(observaciones), p.sede.id(), null, null, null, null,
						vacioANulo(tutorNombre), parentesco, tutorNif, usoImagen);
			}
			if (inscribir) {
				r.inscripcion(grupo, grado, tarifa, fechaLicencia);
			}
		} else {
			String tarifa = tarifa(r, disciplina);
			LocalDate fechaLicencia = fechaOpcional(r, FECHA_LICENCIA,
					"La fecha de licencia no es válida: escríbela como DD/MM/AAAA.");
			r.inscripcion(grupo, grado, tarifa, fechaLicencia);
		}
		if (inscribir && p.alumno != null && p.alumno.activo()) {
			r.aviso(null, AVISO_YA_EN_LA_ESCUELA);
		}
	}

	/**
	 * Una fila que no es la primera de su persona: cada dato personal, vacío o igual al de la primera. Si la primera lo
	 * tiene vacío, el dato va en ella (es la que cuenta).
	 */
	private static void comparar(Revision r, Revision primera) {
		for (String columna : PERSONALES) {
			if (r.conError(columna) || r.valor(columna).vacio()) {
				continue;
			}
			if (!primera.conError(columna) && primera.texto(columna).isEmpty()) {
				r.error(columna, "Ponlo en la fila " + primera.fila.fila() + " (la primera de esta persona).");
			} else if (!Objects.equals(comparable(r, columna), comparable(primera, columna))) {
				r.error(columna, "No coincide con la fila " + primera.fila.fila()
						+ " (la misma persona): déjalo vacío o escribe lo mismo.");
			}
		}
	}

	/** El valor de un dato personal para compararlo entre las filas de una persona (sin diferencias de forma). */
	private static String comparable(Revision r, String columna) {
		if (r.conError(columna)) {
			return "#error";
		}
		Valor valor = r.valor(columna);
		if (valor.vacio()) {
			return "";
		}
		String texto = r.texto(columna);
		switch (columna) {
		case NOMBRE, APELLIDOS, AUTORIZACION_IMAGEN:
			return claveSinTildes(texto).replace('_', ' ');
		case FECHA_NACIMIENTO: {
			LocalDate fecha = CeldaExcel.fecha(valor);
			return fecha == null ? clave(texto) : fecha.toString();
		}
		case DNI_NIE, TUTOR_DNI: {
			String nif = NifUtils.normalizeForComparison(texto);
			return nif == null ? "" : nif;
		}
		case TELEFONO, TELEFONO2: {
			String telefono = TelefonoUtils.normalizar(texto);
			return telefono == null ? clave(texto) : telefono;
		}
		case EMAIL_FAMILIA: {
			String email = EmailUtils.normalizeEmail(texto);
			return email == null ? "" : email.toLowerCase(Locale.ROOT);
		}
		case TUTOR_PARENTESCO:
			return clave(texto).replace('_', ' ');
		default:
			return clave(texto);
		}
	}

	private Integer numeroFederacion(Revision r) {
		// d582: la celda puede ir vacía (no federado); la columna sigue siendo obligatoria.
		String texto = r.texto(NUMERO_FEDERACION);
		if (texto.isEmpty()) {
			return null;
		}
		if (CIFRAS.matcher(texto).matches()) {
			long numero = Long.parseLong(texto);
			if (numero > 0 && numero <= Integer.MAX_VALUE) {
				return (int) numero;
			}
		}
		r.error(NUMERO_FEDERACION, "El número de federación no es válido: escribe un número entero positivo.");
		return null;
	}

	/**
	 * La disciplina de la fila: por código o nombre visible de una disciplina activa (sin distinguir mayúsculas, tildes
	 * ni espacios sobrantes); vacía, la de por defecto (el parámetro de la carga o la única activa).
	 */
	private ContextoEscuela.DisciplinaRef disciplina(Revision r) {
		if (r.conError(DISCIPLINA)) {
			return null;
		}
		String texto = r.texto(DISCIPLINA);
		if (texto.isEmpty()) {
			String porDefecto = escuela.disciplinaPorDefecto();
			if (porDefecto == null) {
				r.error(DISCIPLINA, VARIAS_DISCIPLINAS);
				return null;
			}
			return escuela.disciplinas().stream().filter(d -> d.codigo().equals(porDefecto)).findFirst()
					.orElseThrow(() -> new IllegalStateException("Disciplina por defecto sin activar"));
		}
		String buscada = claveSinTildes(texto);
		List<ContextoEscuela.DisciplinaRef> porCodigo = escuela.disciplinas().stream()
				.filter(d -> buscada.equals(claveSinTildes(d.codigo()))).toList();
		List<ContextoEscuela.DisciplinaRef> candidatas = porCodigo.isEmpty()
				? escuela.disciplinas().stream().filter(d -> buscada.equals(claveSinTildes(d.nombre()))).toList()
				: porCodigo;
		if (candidatas.size() == 1) {
			return candidatas.get(0);
		}
		r.error(DISCIPLINA, candidatas.isEmpty()
				? "«" + citado(texto) + "» no es una disciplina activa de esta escuela."
				: "Hay varias disciplinas «" + citado(texto) + "»: usa su código.");
		return null;
	}

	private LocalDate fechaNacimiento(Revision r) {
		Valor valor = r.valor(FECHA_NACIMIENTO);
		if (r.conError(FECHA_NACIMIENTO)) {
			return null;
		}
		if (valor.vacio()) {
			r.error(FECHA_NACIMIENTO, "Falta la fecha de nacimiento.");
			return null;
		}
		LocalDate fecha = CeldaExcel.fecha(valor);
		if (fecha == null) {
			r.error(FECHA_NACIMIENTO, "La fecha de nacimiento no es válida: escríbela como DD/MM/AAAA.");
			return null;
		}
		if (fecha.isAfter(hoy)) {
			r.error(FECHA_NACIMIENTO, "La fecha de nacimiento no puede ser futura.");
			return null;
		}
		return fecha;
	}

	private static LocalDate fechaOpcional(Revision r, String columna, String noValida) {
		Valor valor = r.valor(columna);
		if (r.conError(columna) || valor.vacio()) {
			return null;
		}
		LocalDate fecha = CeldaExcel.fecha(valor);
		if (fecha == null) {
			r.error(columna, noValida);
		}
		return fecha;
	}

	/** DNI/NIE en forma canónica (mayúsculas, sin espacios ni guiones), o {@code null} si está vacío o no vale. */
	private static String dni(Revision r, String columna, String noValido) {
		String canonico = NifUtils.normalizeForComparison(r.texto(columna));
		if (canonico == null) {
			return null;
		}
		if (!DNI_NIE_VALIDO.matcher(canonico).matches()) {
			r.error(columna, noValido);
			return null;
		}
		return canonico;
	}

	/**
	 * El grado de la fila en su disciplina. Sin grados en la disciplina, la celda vacía. Con grados, d584: un DAN pasa a
	 * PUM si no llega a la edad adulta de la disciplina; si ese PUM no se usa en la disciplina ({@code NINGUNO}, como en
	 * kickboxing), error.
	 */
	private String grado(Revision r, LocalDate nacimiento, ContextoEscuela.DisciplinaRef disciplina) {
		if (disciplina == null || r.conError(GRADO)) {
			return null;
		}
		String texto = r.texto(GRADO);
		if (!disciplina.conGrados()) {
			if (!texto.isEmpty()) {
				r.error(GRADO, SIN_GRADOS);
			}
			return null;
		}
		boolean menor = nacimiento != null
				&& ConversionGrados.menorEnLaDisciplina(nacimiento, disciplina.edadAdulto(), hoy.getYear());
		ConversionGrados.Resultado conversion = ConversionGrados.convertir(texto, menor);
		if (conversion.error() != null) {
			r.error(GRADO, conversion.error());
			return null;
		}
		AplicaGrado aplica = escuela.grado().apply(disciplina.codigo(), conversion.codigo());
		if (aplica == null) {
			r.error(GRADO, "El grado «" + citado(texto.isEmpty() ? conversion.codigo() : texto)
					+ "» no existe en esta disciplina.");
			return null;
		}
		if (ConversionGrados.esPum(conversion.codigo()) && aplica == AplicaGrado.NINGUNO) {
			r.error(GRADO, conversion.aviso() == null ? SIN_PUM
					: "Menor con " + conversion.codigo().charAt("ROJO_NEGRO_".length())
							+ " DAN: en esta disciplina no hay PUM; revisa el grado o la fecha de nacimiento.");
			return null;
		}
		if (conversion.aviso() != null) {
			r.aviso(GRADO, conversion.aviso());
		}
		return conversion.codigo();
	}

	private ContextoEscuela.SedeRef sede(Revision r) {
		String texto = obligatorio(r, SEDE, "Falta la sede.");
		if (texto.isEmpty()) {
			return null;
		}
		String buscada = clave(texto);
		for (ContextoEscuela.SedeRef sede : escuela.sedes()) {
			if (buscada.equals(clave(sede.nombre()))) {
				return sede;
			}
		}
		r.error(SEDE, "«" + citado(texto) + "» no es una sede de esta escuela.");
		return null;
	}

	/** El grupo, en la sede de la persona y de la disciplina de la fila ({@code grupo.disciplina_id}). */
	private Long grupo(Revision r, ContextoEscuela.SedeRef sede, ContextoEscuela.DisciplinaRef disciplina) {
		if (r.conError(GRUPO)) {
			return null;
		}
		String texto = r.texto(GRUPO);
		if (texto.isEmpty()) {
			r.aviso(GRUPO, AVISO_SIN_GRUPO);
			return null;
		}
		if (sede == null || disciplina == null) {
			return null; // la sede o la disciplina ya tienen su error
		}
		String buscado = clave(texto);
		List<ContextoEscuela.GrupoRef> enLaSede = escuela.grupos().stream()
				.filter(g -> sede.id().equals(g.sedeId()) && buscado.equals(clave(g.nombre()))).toList();
		if (enLaSede.isEmpty()) {
			r.error(GRUPO, "No hay ningún grupo «" + citado(texto) + "» en " + sede.nombre() + ".");
			return null;
		}
		List<Long> encontrados = enLaSede.stream().filter(g -> disciplina.codigo().equals(g.disciplina()))
				.map(ContextoEscuela.GrupoRef::id).toList();
		if (encontrados.isEmpty()) {
			r.error(GRUPO, "El grupo «" + citado(texto) + "» de " + sede.nombre() + " es de otra disciplina.");
			return null;
		}
		if (encontrados.size() > 1) {
			r.error(GRUPO, "Hay varios grupos «" + citado(texto) + "» en " + sede.nombre()
					+ ": deja solo uno con ese nombre.");
			return null;
		}
		return encontrados.get(0);
	}

	private static ParentescoTutor parentesco(Revision r) {
		if (r.conError(TUTOR_PARENTESCO)) {
			return null;
		}
		String texto = r.texto(TUTOR_PARENTESCO);
		String limpio = texto.toUpperCase(Locale.ROOT).replaceAll("[\\s_]+", " ");
		switch (limpio) {
		case "":
		case "OTRO":
			return ParentescoTutor.OTRO;
		case "PADRE":
			return ParentescoTutor.PADRE;
		case "MADRE":
			return ParentescoTutor.MADRE;
		case "TUTOR LEGAL":
			return ParentescoTutor.TUTOR_LEGAL;
		default:
			r.error(TUTOR_PARENTESCO,
					"«" + citado(texto) + "» no es un parentesco válido: usa PADRE, MADRE, TUTOR LEGAL u OTRO.");
			return null;
		}
	}

	/**
	 * Código de la tarifa: por código y, si no, por nombre (sin distinguir mayúsculas ni espacios sobrantes); de la
	 * disciplina de la fila o general.
	 */
	private String tarifa(Revision r, ContextoEscuela.DisciplinaRef disciplina) {
		if (r.conError(TARIFA)) {
			return null;
		}
		String texto = r.texto(TARIFA);
		if (texto.isEmpty()) {
			r.aviso(TARIFA, AVISO_SIN_TARIFA);
			return null;
		}
		String buscada = clave(texto);
		List<ContextoEscuela.TarifaRef> porCodigo = escuela.tarifas().stream()
				.filter(t -> buscada.equals(clave(t.codigo()))).toList();
		List<ContextoEscuela.TarifaRef> candidatas = porCodigo.isEmpty()
				? escuela.tarifas().stream().filter(t -> buscada.equals(clave(t.nombre()))).toList()
				: porCodigo;
		if (candidatas.isEmpty()) {
			r.error(TARIFA, "«" + citado(texto) + "» no es una tarifa de esta escuela.");
			return null;
		}
		if (candidatas.size() > 1) {
			r.error(TARIFA, "Hay varias tarifas «" + citado(texto) + "»: usa su código.");
			return null;
		}
		ContextoEscuela.TarifaRef tarifa = candidatas.get(0);
		if (disciplina == null) {
			return null; // la disciplina ya tiene su error
		}
		if (tarifa.disciplina() != null && !tarifa.disciplina().equals(disciplina.codigo())) {
			r.error(TARIFA, "La tarifa «" + citado(texto) + "» es de otra disciplina.");
			return null;
		}
		if (!tarifa.activa()) {
			r.error(TARIFA, "La tarifa «" + citado(texto)
					+ "» está desactivada en esta escuela: actívala antes de cargar.");
			return null;
		}
		if (!tarifa.conPrecio()) {
			// d593: las tarifas por defecto de una escuela nueva nacen sin precio; el alta la rechazaría.
			r.error(TARIFA, "La tarifa «" + citado(texto)
					+ "» no tiene precio en esta escuela: ponle precio antes de cargar.");
			return null;
		}
		if (tarifa.familiar()) {
			// Sin rol ni grupo familiar: el alta toma el importe general (ImportacionAlumnosService#escribir).
			r.aviso(TARIFA, AVISO_TARIFA_FAMILIAR);
		}
		return tarifa.codigo();
	}

	/**
	 * SI, NO o SIN REGISTRAR (vacío = sin registrar). Sin registrar no lleva aviso: en la ficha de papel la imagen va en
	 * la misma firma que las normas y casi ninguna fila lo tendrá (repetirlo en cada fila taparía el resto del informe).
	 */
	private static DatosAlumno.UsoImagen usoImagen(Revision r) {
		if (r.conError(AUTORIZACION_IMAGEN)) {
			return null;
		}
		String texto = r.texto(AUTORIZACION_IMAGEN);
		String limpio = claveSinTildes(texto).toUpperCase(Locale.ROOT).replaceAll("[\\s_]+", " ");
		return switch (limpio) {
		case "", "SIN REGISTRAR" -> DatosAlumno.UsoImagen.SIN_REGISTRAR;
		case "SI" -> DatosAlumno.UsoImagen.SI;
		case "NO" -> DatosAlumno.UsoImagen.NO;
		default -> {
			r.error(AUTORIZACION_IMAGEN,
					"«" + citado(texto) + "» no vale para el uso de imagen: usa SI, NO o SIN REGISTRAR.");
			yield null;
		}
		};
	}

	private static String obligatorio(Revision r, String columna, String falta) {
		String texto = r.texto(columna);
		if (texto.isEmpty() && !r.conError(columna)) {
			r.error(columna, falta);
		}
		return texto;
	}

	private static void largo(Revision r, String columna, String texto, int maximo, String motivo) {
		if (texto != null && texto.codePointCount(0, texto.length()) > maximo) {
			r.error(columna, motivo);
		}
	}

	private static String vacioANulo(String texto) {
		return texto == null || texto.isEmpty() ? null : texto;
	}

	// ------------------------------------------------------------------ repetidas dentro del fichero

	/** Cada fila con un valor repetido (fuera de las ya cargadas) cita otra fila con el mismo valor. */
	private static void repetidas(List<Revision> revisiones, Function<Revision, String> valor, String columna,
			String motivo) {
		Map<String, List<Revision>> porValor = new LinkedHashMap<>();
		for (Revision r : revisiones) {
			String v = r.yaCargada ? null : valor.apply(r);
			if (v != null) {
				porValor.computeIfAbsent(v, k -> new ArrayList<>()).add(r);
			}
		}
		for (List<Revision> grupo : porValor.values()) {
			if (grupo.size() < 2) {
				continue;
			}
			for (Revision r : grupo) {
				Revision otra = r == grupo.get(0) ? grupo.get(1) : grupo.get(0);
				r.error(columna, motivo + otra.fila.fila() + ".");
			}
		}
	}

	// ------------------------------------------------------------------ estado

	/** Una persona de la hoja: sus filas, en orden; la primera es la referencia de sus datos personales. */
	private static final class Persona {
		private final int indice;
		private final Revision referencia;
		private final List<Revision> filas = new ArrayList<>();
		private final String nif;
		private final String nombreId;
		private final LocalDate fecha;
		private ContextoEscuela.AlumnoRef alumno;
		private boolean ambigua;
		private String nifValido;
		private ContextoEscuela.SedeRef sede;
		private boolean conErrores;
		/** Los datos personales ya resueltos (sin los de la inscripción), o {@code null} si tienen errores. */
		private DatosAlumno datos;

		Persona(int indice, Revision referencia) {
			this.indice = indice;
			this.referencia = referencia;
			this.filas.add(referencia);
			this.nif = referencia.nifId;
			this.nombreId = referencia.nombreId;
			this.fecha = referencia.fechaId;
		}
	}

	private static final class Revision {
		private final FilaHoja fila;
		private final List<String[]> errores = new ArrayList<>();
		private final List<String[]> avisos = new ArrayList<>();
		private final Set<String> celdasConError = new HashSet<>();
		private Integer numero;
		private ContextoEscuela.DisciplinaRef disciplina;
		private String nifId;
		private String nombreId;
		private LocalDate fechaId;
		private Persona persona;
		private boolean yaCargada;
		private boolean numeroDeOtro;
		private boolean avisosPersonales = true;
		private Long grupo;
		private String grado;
		private String tarifa;
		private LocalDate fechaLicencia;
		private boolean inscripcion;
		/** Primera fila de una persona con otras filas que se cargan: sus datos personales se han revisado. */
		private boolean referenciaRevisada;

		Revision(FilaHoja fila) {
			this.fila = fila;
			for (Map.Entry<String, Valor> celda : fila.valores().entrySet()) {
				if (celda.getValue().error() && !ColumnasHoja.REVISAR.equals(celda.getKey())) {
					celdasConError.add(celda.getKey());
				}
			}
		}

		Valor valor(String columna) {
			return fila.valor(columna);
		}

		/** El texto de la celda; vacío si tiene un error de fórmula (apuntado aparte, una vez por celda). */
		String texto(String columna) {
			if (celdasConError.contains(columna)) {
				return "";
			}
			Valor valor = fila.valor(columna);
			return valor.fecha() != null ? valor.texto() : CeldaExcel.limpiar(valor.texto());
		}

		boolean conError(String columna) {
			return celdasConError.contains(columna);
		}

		void error(String columna, String motivo) {
			errores.add(new String[] { columna, motivo });
		}

		void aviso(String columna, String motivo) {
			avisos.add(new String[] { columna, motivo });
		}

		/** Un aviso de los datos personales: solo si la persona es nueva. */
		void avisoPersonal(String columna, String motivo) {
			if (avisosPersonales) {
				aviso(columna, motivo);
			}
		}

		void inscripcion(Long grupo, String grado, String tarifa, LocalDate fechaLicencia) {
			this.grupo = grupo;
			this.grado = grado;
			this.tarifa = tarifa;
			this.fechaLicencia = fechaLicencia;
			this.inscripcion = true;
		}

		private List<Incidencia> incidencias(List<String[]> lista) {
			String codigo = disciplina == null ? null : disciplina.codigo();
			return lista.stream().map(i -> new Incidencia(fila.fila(), numero, codigo, i[0], i[1])).toList();
		}

		FilaValidada cerrar() {
			String codigo = disciplina == null ? null : disciplina.codigo();
			Long alumnoExistente = persona.alumno == null ? null : persona.alumno.id();
			if (yaCargada) {
				// Sin avisos; errores solo si es la primera fila de una persona con otras filas que se cargan.
				return new FilaValidada(fila.fila(), numero, codigo, persona.indice, alumnoExistente, true,
						referenciaRevisada ? incidencias(errores) : List.of(), List.of(), null);
			}
			DatosAlumno datos = null;
			DatosAlumno p = persona.datos;
			if (errores.isEmpty() && inscripcion && (p != null || alumnoExistente != null)) {
				datos = p == null
						? new DatosAlumno(numero, codigo, null, null, null, false, null, null, null, null, null, null,
								null, null, null, grupo, grado, tarifa, fechaLicencia, null, null, null, null)
						: new DatosAlumno(numero, codigo, p.nombre(), p.apellidos(), p.fechaNacimiento(), p.menor(),
								p.nif(), p.telefono(), p.telefono2(), p.email(), p.direccion(), p.localidad(),
								p.codigoPostal(), p.observaciones(), p.sedeId(), grupo, grado, tarifa, fechaLicencia,
								p.tutorNombre(), p.tutorParentesco(), p.tutorNif(), p.usoImagen());
			}
			return new FilaValidada(fila.fila(), numero, codigo, persona.indice, alumnoExistente, false,
					incidencias(errores), incidencias(avisos), datos);
		}
	}
}
