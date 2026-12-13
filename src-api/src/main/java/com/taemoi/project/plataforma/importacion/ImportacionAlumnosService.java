package com.taemoi.project.plataforma.importacion;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.LinkedHashMap;
import java.util.Optional;
import java.util.Set;
import java.util.function.BiFunction;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import com.taemoi.project.dtos.AlumnoDTO;
import com.taemoi.project.dtos.request.AlumnoDeporteCreacionDTO;
import com.taemoi.project.dtos.request.ConsentimientoRequest;
import com.taemoi.project.dtos.request.TutorRequest;
import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.AplicaGrado;
import com.taemoi.project.entities.AuditoriaAccion;
import com.taemoi.project.entities.Disciplina;
import com.taemoi.project.entities.Grado;
import com.taemoi.project.entities.OrigenDato;
import com.taemoi.project.entities.RelacionFirmante;
import com.taemoi.project.entities.Tarifa;
import com.taemoi.project.entities.TipoConsentimiento;
import com.taemoi.project.exceptions.alumno.AlumnoAnonimizadoException;
import com.taemoi.project.exceptions.alumno.AlumnoDuplicadoException;
import com.taemoi.project.exceptions.alumno.AlumnoNoEncontradoException;
import com.taemoi.project.exceptions.alumno.DatosAlumnoInvalidosException;
import com.taemoi.project.exceptions.alumno.FechaNacimientoInvalidaException;
import com.taemoi.project.exceptions.grupo.GrupoNoEncontradoException;
import com.taemoi.project.organizacion.TransaccionEnEscuela;
import com.taemoi.project.repositories.AlumnoDeporteRepository;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.repositories.GrupoRepository;
import com.taemoi.project.repositories.OrganizacionRepository;
import com.taemoi.project.repositories.SedeRepository;
import com.taemoi.project.repositories.TarifaRepository;
import com.taemoi.project.services.AlumnoDeporteService;
import com.taemoi.project.services.AlumnoService;
import com.taemoi.project.services.AuditoriaService;
import com.taemoi.project.services.CatalogoDisciplinasService;
import com.taemoi.project.services.ConsentimientoService;
import com.taemoi.project.services.ContadorService;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.OpcionesAltaAlumno;
import com.taemoi.project.services.ProgresionGradosService;
import com.taemoi.project.services.TarifasService;
import com.taemoi.project.services.TutorService;
import com.taemoi.project.utils.NifUtils;

import jakarta.validation.Validator;
import jakarta.validation.constraints.Email;

/**
 * Fase 4, pieza I1 (decisiones d556 y d558): carga inicial de los alumnos de una escuela a partir de la hoja maestra, por
 * el superadmin. Tres operaciones con el MISMO código:
 * <ul>
 * <li><b>Ensayo</b>: valida y escribe como la carga y deshace SIEMPRE la transacción; devuelve el informe.</li>
 * <li><b>Carga</b>: todo o nada. Con algún error no escribe nada (422 con el informe).</li>
 * <li><b>Hoja con errores</b>: un ensayo y el mismo libro con la columna {@code revisar} rellena y las celdas con error
 * marcadas (d558.6).</li>
 * </ul>
 *
 * <p>Transacción y escuela: todo pasa dentro de {@link TransaccionEnEscuela#escribir}, abierta ANTES de tocar ningún
 * repositorio (Hibernate fija la escuela al abrir la sesión), con los servicios del alta de siempre. Este servicio NO es
 * {@code @Transactional}. El ensayo se deshace lanzando {@link Deshecha} con el informe dentro: la acción de
 * {@code TransaccionEnEscuela} es un {@code Supplier} sin acceso al estado de la transacción, y es el patrón de
 * {@code AltaEscuelaService#reservarId}; cualquier otra excepción sigue su camino (no se confunde con un ensayo).
 *
 * <p>Concurrencia: la primera sentencia de la transacción bloquea el contador de expediente de la escuela
 * ({@link ContadorService#bloquearNumeroExpediente}), que todo alta bloquea igual. Dos cargas de la misma escuela se
 * ordenan: la segunda espera, y como su instantánea de lectura se toma después del bloqueo, ve los alumnos de la primera
 * y los cuenta como ya cargados. Sin migración (no hay índice único sobre la licencia).
 *
 * <p>Fallos al escribir una fila: un error de negocio de los servicios del alta ({@link #esDeNegocio}) es un error de
 * esa fila (422 en la carga, error en el informe del ensayo); cualquier otro deshace todo y sale como
 * {@link ImportacionFallidaException} (500), con la traza en el log.
 *
 * <p>Datos personales: ni el informe, ni el log, ni la auditoría llevan nombres, apellidos, DNI, teléfonos ni correos.
 * Un fallo al escribir una fila se informa y se registra sin sus mensajes (podrían citar un DNI).
 */
@Service
public class ImportacionAlumnosService {

	private static final Logger log = LoggerFactory.getLogger(ImportacionAlumnosService.class);

	static final String MODULO_AUDITORIA = "plataforma";
	static final ZoneId ZONA = ZoneId.of("Europe/Madrid");
	static final String ESCUELA_NO_ENCONTRADA = "Escuela no encontrada.";
	static final String FILA_NO_ESCRITA = "No se ha podido crear el alumno de esta fila. Avisa al administrador.";

	private final LectorHojaAlumnos lector;
	private final TransaccionEnEscuela enEscuela;
	private final OrganizacionRepository organizaciones;
	private final ContadorService contadores;
	private final CatalogoDisciplinasService disciplinas;
	private final ProgresionGradosService grados;
	private final SedeRepository sedes;
	private final GrupoRepository grupos;
	private final TarifaRepository tarifas;
	private final TarifasService tarifasService;
	private final AlumnoRepository alumnos;
	private final AlumnoDeporteRepository inscripciones;
	private final AlumnoService altas;
	private final AlumnoDeporteService alumnoDeportes;
	private final TutorService tutores;
	private final ConsentimientoService consentimientos;
	private final GrupoService grupoService;
	private final AuditoriaService auditoria;
	private final Validator validador;

	public ImportacionAlumnosService(LectorHojaAlumnos lector, TransaccionEnEscuela enEscuela,
			OrganizacionRepository organizaciones, ContadorService contadores, CatalogoDisciplinasService disciplinas,
			ProgresionGradosService grados, SedeRepository sedes, GrupoRepository grupos, TarifaRepository tarifas,
			TarifasService tarifasService, AlumnoRepository alumnos, AlumnoDeporteRepository inscripciones,
			AlumnoService altas, AlumnoDeporteService alumnoDeportes, TutorService tutores, ConsentimientoService consentimientos, GrupoService grupoService,
			AuditoriaService auditoria, Validator validador) {
		this.lector = lector;
		this.enEscuela = enEscuela;
		this.organizaciones = organizaciones;
		this.contadores = contadores;
		this.disciplinas = disciplinas;
		this.grados = grados;
		this.sedes = sedes;
		this.grupos = grupos;
		this.tarifas = tarifas;
		this.tarifasService = tarifasService;
		this.alumnos = alumnos;
		this.inscripciones = inscripciones;
		this.altas = altas;
		this.alumnoDeportes = alumnoDeportes;
		this.tutores = tutores;
		this.consentimientos = consentimientos;
		this.grupoService = grupoService;
		this.auditoria = auditoria;
		this.validador = validador;
	}

	/** Resultado de una carga: el informe y si se rechazó por errores (422, nada escrito). */
	public record ResultadoCarga(InformeImportacion informe, boolean rechazada) {
	}

	/**
	 * Ensayo: el informe de lo que haría la carga; no deja nada escrito.
	 *
	 * @throws IllegalArgumentException (400) el fichero no es la hoja de alumnos, o la disciplina no vale
	 * @throws NoSuchElementException   (404) la escuela no existe
	 */
	public InformeImportacion ensayar(Long organizacionId, MultipartFile fichero, String disciplina) {
		HojaAlumnos hoja = lector.leer(fichero);
		InformeImportacion informe = ensayar(organizacionId, hoja, disciplina);
		registrarConsulta(organizacionId, "ensayo", "PLATAFORMA IMPORTACION_ALUMNOS_ENSAYO", informe);
		return informe;
	}

	/**
	 * Carga: todo o nada. Sin errores, crea los alumnos y deja un apunte de auditoría en la escuela; con alguno, no
	 * escribe nada y {@link ResultadoCarga#rechazada()}.
	 *
	 * @throws IllegalArgumentException (400) el fichero no es la hoja de alumnos, o la disciplina no vale
	 * @throws NoSuchElementException   (404) la escuela no existe
	 */
	public ResultadoCarga cargar(Long organizacionId, MultipartFile fichero, String disciplina) {
		HojaAlumnos hoja = lector.leer(fichero);
		exigirEscuela(organizacionId);
		try {
			InformeImportacion informe = enEscuela.escribir(organizacionId, () -> {
				Procesado procesado = procesar(hoja, disciplina, true);
				InformeImportacion hecho = procesado.informe();
				if (hecho.conErrores()) {
					throw new Deshecha(hecho);
				}
				auditoria.registrarAccesoSensible(AuditoriaAccion.CREATE, MODULO_AUDITORIA,
						ruta(organizacionId, "carga"), organizacionId,
						"PLATAFORMA IMPORTACION_ALUMNOS organizacion=#" + organizacionId + " disciplinas="
								+ procesado.disciplinas() + " filas=" + hecho.filas() + " personas=" + hecho.personas()
								+ " inscripciones=" + hecho.inscripciones() + " creados=" + hecho.creados()
								+ " yaCargados=" + hecho.yaCargados() + " avisos=" + hecho.avisos().size());
				return hecho;
			});
			registrarEnLog(organizacionId, "carga", informe);
			return new ResultadoCarga(informe, false);
		} catch (Deshecha rechazo) {
			registrarEnLog(organizacionId, "carga rechazada", rechazo.informe);
			return new ResultadoCarga(rechazo.informe, true);
		}
	}

	/**
	 * La hoja subida con la columna {@code revisar} y las celdas con error marcadas, a partir de un ensayo. No deja nada
	 * escrito ni guardado.
	 */
	public HojaRevisada hojaConErrores(Long organizacionId, MultipartFile fichero, String disciplina) {
		HojaAlumnos hoja = lector.leer(fichero);
		InformeImportacion informe = ensayar(organizacionId, hoja, disciplina);
		HojaRevisada revisada = HojaRevisada.de(hoja, informe);
		registrarConsulta(organizacionId, "hoja-con-errores", "PLATAFORMA IMPORTACION_ALUMNOS_HOJA_REVISAR", informe);
		return revisada;
	}

	// ------------------------------------------------------------------ ensayo y proceso

	private InformeImportacion ensayar(Long organizacionId, HojaAlumnos hoja, String disciplina) {
		exigirEscuela(organizacionId);
		try {
			enEscuela.escribir(organizacionId, () -> {
				throw new Deshecha(procesar(hoja, disciplina, false).informe());
			});
		} catch (Deshecha ensayo) {
			registrarEnLog(organizacionId, "ensayo", ensayo.informe);
			return ensayo.informe;
		}
		throw new IllegalStateException("El ensayo no se ha deshecho.");
	}

	private record Procesado(InformeImportacion informe, String disciplinas) {
	}

	/**
	 * Dentro de la transacción de la escuela: bloquea, lee la escuela, valida y, sin errores, escribe cada persona con sus
	 * filas listas. En el ensayo ({@code carga = false}) se escribe igual (así salen también los fallos de escritura) y el
	 * informe lleva {@code creados = 0}.
	 */
	private Procesado procesar(HojaAlumnos hoja, String disciplinaPedida, boolean carga) {
		// PRIMERA sentencia: el bloqueo (ver la cabecera). Nada se lee antes.
		contadores.bloquearNumeroExpediente();
		Map<String, Tarifa> tarifasPorCodigo = new HashMap<>();
		ContextoEscuela escuela = contexto(disciplinaPedida, tarifasPorCodigo);
		LocalDate hoy = LocalDate.now(ZONA);
		List<FilaValidada> validadas = new ValidacionFilas(escuela, hoy).validar(hoja.filas());

		List<Incidencia> errores = validadas.stream().flatMap(f -> f.errores().stream()).toList();
		List<Incidencia> avisos = validadas.stream().flatMap(f -> f.avisos().stream()).toList();
		List<FilaValidada> listas = validadas.stream().filter(FilaValidada::lista).toList();
		// Las filas listas de cada persona, en el orden de su primera fila.
		Map<Integer, List<FilaValidada>> porPersona = new LinkedHashMap<>();
		listas.forEach(f -> porPersona.computeIfAbsent(f.persona(), p -> new ArrayList<>()).add(f));
		List<InformeImportacion.FilaYaCargada> yaCargadas = validadas.stream().filter(FilaValidada::yaCargada)
				.map(f -> new InformeImportacion.FilaYaCargada(f.fila(), f.numeroFederacion(), f.disciplina())).toList();
		InformeImportacion informe = new InformeImportacion(validadas.size(), listas.size(), 0, yaCargadas.size(),
				errores, avisos, yaCargadas, porPersona.size(), listas.size());
		String disciplinas = listas.stream().map(FilaValidada::disciplina).distinct().collect(Collectors.joining(","));
		if (!errores.isEmpty()) {
			return new Procesado(informe, disciplinas);
		}
		int creados = 0;
		for (List<FilaValidada> filas : porPersona.values()) {
			if (escribir(filas, tarifasPorCodigo, hoy, informe)) {
				creados++;
			}
		}
		return new Procesado(carga ? informe.conCreados(creados) : informe, disciplinas);
	}

	/**
	 * La disciplina de las filas sin ella: la pedida (código o nombre visible de una activa, sin distinguir mayúsculas
	 * ni tildes) o, sin pedirla, la única activa; con varias activas y sin pedirla, ninguna (cada fila sin disciplina es
	 * un error de esa fila).
	 *
	 * @throws IllegalArgumentException (400) la pedida no es una disciplina activa, o la escuela no tiene ninguna
	 */
	private static String disciplinaPorDefecto(String pedida, List<Disciplina> activas) {
		if (pedida != null && !pedida.isBlank()) {
			String limpia = pedida.strip();
			String buscada = ContextoEscuela.claveSinTildes(limpia);
			List<Disciplina> porCodigo = activas.stream()
					.filter(d -> buscada.equals(ContextoEscuela.claveSinTildes(d.getCodigo()))).toList();
			List<Disciplina> candidatas = porCodigo.isEmpty() ? activas.stream()
					.filter(d -> buscada.equals(ContextoEscuela.claveSinTildes(d.getNombre()))).toList() : porCodigo;
			if (candidatas.size() != 1) {
				throw new IllegalArgumentException("La disciplina «" + ConversionGrados.citado(limpia)
						+ "» no existe en esta escuela.");
			}
			return candidatas.get(0).getCodigo();
		}
		if (activas.isEmpty()) {
			throw new IllegalArgumentException("La escuela no tiene ninguna disciplina activa.");
		}
		return activas.size() == 1 ? activas.get(0).getCodigo() : null;
	}

	/** La escuela destino tal como la ve su transacción ({@code @TenantId}): nada de otra escuela. */
	private ContextoEscuela contexto(String disciplinaPedida, Map<String, Tarifa> tarifasPorCodigo) {
		List<Disciplina> activas = disciplinas.listarActivas();
		String porDefecto = disciplinaPorDefecto(disciplinaPedida, activas);
		List<ContextoEscuela.DisciplinaRef> disciplinasRef = activas.stream()
				.map(d -> new ContextoEscuela.DisciplinaRef(d.getCodigo(), d.getNombre(), d.tieneGrados(),
						d.getEdadAdulto() == null ? CatalogoDisciplinasService.EDAD_ADULTO_SIN_DISCIPLINA
								: d.getEdadAdulto()))
				.toList();
		List<ContextoEscuela.SedeRef> sedesActivas = sedes.findByActivaTrueOrderByIdAsc().stream()
				.map(s -> new ContextoEscuela.SedeRef(s.getId(), s.getNombre())).toList();
		List<ContextoEscuela.GrupoRef> deLaEscuela = grupos.findAll().stream()
				.map(g -> new ContextoEscuela.GrupoRef(g.getId(), g.getNombre(), g.getSedeId(), g.getDeporte())).toList();
		List<ContextoEscuela.TarifaRef> tarifasRef = tarifas.findAllByOrderByOrdenAscIdAsc().stream().map(t -> {
			tarifasPorCodigo.put(t.getCodigo(), t);
			return new ContextoEscuela.TarifaRef(t.getCodigo(), t.getNombre(),
					t.getDisciplina() == null ? null : t.getDisciplina().getCodigo(), !Boolean.FALSE.equals(t.getActiva()),
					tarifasService.requiereRolFamiliar(t) || tarifasService.requiereGrupoFamiliar(t),
					tarifasService.calcularImporte(t, null) != null);
		}).toList();
		Map<String, Optional<AplicaGrado>> gradosVistos = new HashMap<>();
		BiFunction<String, String, AplicaGrado> grado = (disciplina, codigo) -> gradosVistos
				.computeIfAbsent(disciplina + "#" + codigo,
						c -> grados.buscarGrado(disciplina, codigo).map(Grado::getAplicaA))
				.orElse(null);

		Map<Long, Set<String>> disciplinasPorAlumno = new HashMap<>();
		Map<ContextoEscuela.Licencia, Long> licencias = new HashMap<>();
		for (AlumnoDeporteRepository.InscripcionParaImportar i : inscripciones.inscripcionesParaImportar()) {
			disciplinasPorAlumno.computeIfAbsent(i.getAlumnoId(), a -> new HashSet<>()).add(i.getDisciplina());
			if (i.getNumeroLicencia() != null) {
				// Con el mismo número en dos alumnos (no debería), cuenta el de id menor: siempre el mismo.
				licencias.merge(new ContextoEscuela.Licencia(i.getDisciplina(), i.getNumeroLicencia()),
						i.getAlumnoId(), Math::min);
			}
		}
		List<ContextoEscuela.AlumnoRef> personas = alumnos.personasParaImportar().stream()
				.map(a -> new ContextoEscuela.AlumnoRef(a.getId(), NifUtils.normalizeForComparison(a.getNif()),
						a.getNombre(), a.getApellidos(), aLocalDate(a.getFechaNacimiento()),
						!Boolean.FALSE.equals(a.getActivo()),
						Set.copyOf(disciplinasPorAlumno.getOrDefault(a.getId(), Set.of()))))
				.toList();
		return new ContextoEscuela(porDefecto, disciplinasRef, sedesActivas, deLaEscuela, tarifasRef, grado, personas,
				licencias, this::esEmail);
	}

	private static LocalDate aLocalDate(java.util.Date fecha) {
		if (fecha == null) {
			return null;
		}
		if (fecha instanceof java.sql.Date sql) {
			return sql.toLocalDate();
		}
		return fecha.toInstant().atZone(ZoneId.systemDefault()).toLocalDate();
	}

	/**
	 * Las filas listas de una persona, con el camino del alta de siempre (sin consentimiento automático ni mensualidad):
	 * <ul>
	 * <li>Persona nueva: un alumno con todas sus inscripciones ({@code deportesInicial}) y todos sus grupos; la
	 * principal, la de su primera fila.</li>
	 * <li>Alumno que ya está en la escuela (d589): se le añade cada inscripción (con su grado y su grupo) sin tocar sus
	 * datos personales, su principal, sus tutores ni sus consentimientos.</li>
	 * </ul>
	 *
	 * @return si se ha creado un alumno nuevo
	 */
	private boolean escribir(List<FilaValidada> filas, Map<String, Tarifa> tarifasPorCodigo, LocalDate hoy,
			InformeImportacion informe) {
		FilaValidada primera = filas.get(0);
		FilaValidada enCurso = primera;
		try {
			if (primera.alumnoExistente() != null) {
				for (FilaValidada fila : filas) {
					enCurso = fila;
					AlumnoDeporteCreacionDTO deporte = inscripcion(fila.datos(), tarifasPorCodigo, hoy);
					alumnoDeportes.agregarDeporteAAlumnoCompleto(fila.alumnoExistente(), deporte.getDeporte(),
							deporte.getGrado(), deporte.getFechaAlta(), deporte.getFechaAlta(), deporte.getFechaAlta(),
							deporte.getCodigoTarifa(), deporte.getCuantiaTarifa(), null, null, null, false, null, null,
							null, null, deporte.getTieneLicencia(), deporte.getNumeroLicencia(),
							deporte.getFechaLicencia());
					// Si ya es del grupo (puesto desde el panel), se deja como está: añadirlo otra vez es un error.
					Long grupo = fila.datos().grupoId();
					if (grupo != null && !grupos.existsByIdAndAlumnosId(grupo, fila.alumnoExistente())) {
						grupoService.agregarAlumnoAGrupo(grupo, fila.alumnoExistente());
					}
				}
				return false;
			}
			DatosAlumno d = primera.datos();
			AlumnoDTO alumno = new AlumnoDTO();
			alumno.setNombre(d.nombre());
			alumno.setApellidos(d.apellidos());
			alumno.setFechaNacimiento(java.sql.Date.valueOf(d.fechaNacimiento()));
			alumno.setNif(d.nif());
			alumno.setTelefono(d.telefono());
			alumno.setTelefono2(d.telefono2());
			alumno.setEmail(d.email());
			alumno.setDireccion(d.direccion());
			alumno.setLocalidad(d.localidad());
			alumno.setCodigoPostal(d.codigoPostal());
			alumno.setObservaciones(d.observaciones());
			alumno.setSedePrincipalId(d.sedeId());
			alumno.setFechaAlta(java.sql.Date.valueOf(hoy));
			// Sin registrar = sin autorización; SI/NO lo fija después su consentimiento.
			alumno.setAutorizacionWeb(d.usoImagen() == DatosAlumno.UsoImagen.SI);
			List<AlumnoDeporteCreacionDTO> deportes = new ArrayList<>();
			for (FilaValidada fila : filas) {
				deportes.add(inscripcion(fila.datos(), tarifasPorCodigo, hoy));
			}
			alumno.setDeportesInicial(deportes);

			Alumno creado = altas.crearAlumnoDesdeDTO(alumno, OpcionesAltaAlumno.IMPORTACION);
			// La principal, la de su primera fila (el alta con deportesInicial no marca ninguna).
			alumnoDeportes.establecerDeportePrincipal(creado.getId(), d.disciplina());

			if (d.tutorNombre() != null) {
				tutores.crear(creado, new TutorRequest(d.tutorNombre(), null, d.tutorNif(), d.tutorParentesco(),
						null, null, d.menor(), null));
			}
			if (d.usoImagen() != DatosAlumno.UsoImagen.SIN_REGISTRAR) {
				consentimientos.registrar(creado.getId(),
						new ConsentimientoRequest(TipoConsentimiento.USO_IMAGEN, d.usoImagen() == DatosAlumno.UsoImagen.SI,
								hoy, true, null, d.menor() ? RelacionFirmante.TUTOR : RelacionFirmante.PROPIO,
								OrigenDato.FICHA_PAPEL, null));
			}
			Set<Long> enGrupos = new HashSet<>();
			for (FilaValidada fila : filas) {
				enCurso = fila;
				Long grupo = fila.datos().grupoId();
				if (grupo != null && enGrupos.add(grupo)) {
					grupoService.agregarAlumnoAGrupo(grupo, creado.getId());
				}
			}
			return true;
		} catch (AccessDeniedException | ConcurrencyFailureException | AlumnoAnonimizadoException e) {
			// 403 y 409 de siempre (bloqueo agotado, interbloqueo, alumno eliminado mientras tanto): no son de la fila.
			throw e;
		} catch (RuntimeException e) {
			if (!esDeNegocio(e)) {
				// Un fallo que nadie espera (caída de la base de datos, error de programa): se deshace TODO y sale un
				// 500. El log da la traza para encontrarlo, pero sin mensajes (pueden citar un NIF o un nombre).
				log.error("Importación de alumnos: fallo inesperado en la fila {} (número de federación {}); se deshace "
						+ "todo", enCurso.fila(), enCurso.numeroFederacion(), TrazaSinMensajes.de(e));
				throw new ImportacionFallidaException();
			}
			// Un error de negocio de los servicios del alta: error de esa fila. Sin el mensaje: el de un alta
			// duplicada, por ejemplo, cita el NIF.
			log.warn("Importación de alumnos: no se pudo escribir la fila {} ({})", enCurso.fila(),
					e.getClass().getSimpleName());
			throw new Deshecha(informe.conError(new Incidencia(enCurso.fila(), enCurso.numeroFederacion(),
					enCurso.disciplina(), null, FILA_NO_ESCRITA)));
		}
	}

	/** La inscripción de una fila: su disciplina, grado, licencia (d582: sin número, sin licencia) y tarifa. */
	private AlumnoDeporteCreacionDTO inscripcion(DatosAlumno d, Map<String, Tarifa> tarifasPorCodigo, LocalDate hoy) {
		AlumnoDeporteCreacionDTO deporte = new AlumnoDeporteCreacionDTO();
		deporte.setDeporte(d.disciplina());
		deporte.setGrado(d.grado());
		deporte.setFechaAlta(java.sql.Date.valueOf(hoy));
		deporte.setFechaGrado(java.sql.Date.valueOf(hoy));
		deporte.setTieneLicencia(d.numeroLicencia() != null);
		deporte.setNumeroLicencia(d.numeroLicencia());
		deporte.setFechaLicencia(d.fechaLicencia() == null ? null : java.sql.Date.valueOf(d.fechaLicencia()));
		if (d.tarifa() != null) {
			Tarifa tarifa = tarifasPorCodigo.get(d.tarifa());
			// El importe lo calcula el servidor (en el alta del panel lo calcula el formulario).
			BigDecimal importe = tarifasService.calcularImporte(tarifa, null);
			deporte.setCodigoTarifa(tarifa.getCodigo());
			deporte.setCuantiaTarifa(importe == null ? null : importe.doubleValue());
		}
		return deporte;
	}

	/**
	 * Las excepciones con las que los servicios del alta rechazan un dato (las que el panel enseña como 400, 404 o 409
	 * del alumno o del grupo). {@code NumberFormatException} es un {@code IllegalArgumentException}, pero es un error de
	 * programa.
	 */
	static boolean esDeNegocio(RuntimeException e) {
		return (e instanceof IllegalArgumentException && !(e instanceof NumberFormatException))
				|| e instanceof DatosAlumnoInvalidosException || e instanceof AlumnoDuplicadoException
				|| e instanceof FechaNacimientoInvalidaException || e instanceof AlumnoNoEncontradoException
				|| e instanceof GrupoNoEncontradoException;
	}

	// ------------------------------------------------------------------ apoyo

	/** Para comprobar el {@code @Email} de Bean Validation (el mismo que {@code alumno.email}). */
	private record Correo(@Email String valor) {
	}

	private boolean esEmail(String valor) {
		return validador.validate(new Correo(valor)).isEmpty();
	}

	/** @throws NoSuchElementException (404) la escuela no existe */
	private void exigirEscuela(Long organizacionId) {
		if (organizacionId == null || organizacionId <= 0
				|| !enEscuela.leer(organizacionId, () -> organizaciones.existsById(organizacionId))) {
			throw new NoSuchElementException(ESCUELA_NO_ENCONTRADA);
		}
	}

	/**
	 * El ensayo y la hoja con errores no escriben, pero leen datos de menores: su acceso queda en la escuela destino como
	 * lectura (READ), solo con recuentos, en una transacción propia tras deshacer el ensayo.
	 */
	private void registrarConsulta(Long organizacionId, String operacion, String accion, InformeImportacion informe) {
		enEscuela.escribir(organizacionId, () -> {
			auditoria.registrarAccesoSensible(AuditoriaAccion.READ, "POST", MODULO_AUDITORIA,
					ruta(organizacionId, operacion), organizacionId,
					accion + " organizacion=#" + organizacionId + " filas=" + informe.filas() + " listas="
							+ informe.listas() + " personas=" + informe.personas() + " yaCargados=" + informe.yaCargados() + " errores="
							+ informe.errores().size() + " avisos=" + informe.avisos().size());
			return null;
		});
	}

	private static void registrarEnLog(Long organizacionId, String operacion, InformeImportacion informe) {
		log.info("Importación de alumnos ({}) en la escuela {}: filas={} listas={} personas={} inscripciones={} creados={} "
				+ "yaCargados={} errores={} avisos={}", operacion, organizacionId, informe.filas(), informe.listas(),
				informe.personas(), informe.inscripciones(), informe.creados(), informe.yaCargados(),
				informe.errores().size(), informe.avisos().size());
	}

	static String ruta(Long organizacionId, String operacion) {
		return "/api/plataforma/escuelas/" + organizacionId + "/importacion/alumnos/" + operacion;
	}

	/** Lleva el informe fuera de la transacción, que así se deshace (ensayo, carga con errores o fila que falla). */
	private static final class Deshecha extends RuntimeException {
		private static final long serialVersionUID = 1L;
		private final transient InformeImportacion informe;

		Deshecha(InformeImportacion informe) {
			super(null, null, false, false);
			this.informe = informe;
		}
	}
}
