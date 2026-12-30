package com.taemoi.project.controllers;

import java.io.IOException;
import java.nio.file.Files;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.lang.NonNull;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.authorization.method.HandleAuthorizationDenied;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.taemoi.project.exceptions.DocumentoReferenciadoException;
import com.taemoi.project.exceptions.GlobalExceptionHandler;
import com.taemoi.project.dtos.AlumnoDeporteDTO;
import com.taemoi.project.dtos.AlumnoDTO;
import com.taemoi.project.dtos.TurnoDTO;
import com.taemoi.project.dtos.request.AlumnoObservacionesDTO;
import com.taemoi.project.acceso.SoloPropietarioEliminaAlumnos;
import com.taemoi.project.dtos.request.CambiarSedeAlumnoRequest;
import com.taemoi.project.dtos.response.AlumnoConGruposDTO;
import com.taemoi.project.dtos.response.AlumnoFichaDTO;
import com.taemoi.project.dtos.response.CambioSedeAlumnoDTO;
import com.taemoi.project.dtos.response.AlumnoConvocatoriaDTO;
import com.taemoi.project.dtos.response.GrupoResponseDTO;
import com.taemoi.project.dtos.response.MaterialExamenDTO;
import com.taemoi.project.dtos.response.ResumenCargosAlumnoDTO;
import com.taemoi.project.dtos.response.RetoDiarioEstadoDTO;
import com.taemoi.project.dtos.response.RetoDiarioRankingGeneralResponse;
import com.taemoi.project.dtos.response.RetoDiarioRankingSemanalResponse;
import com.taemoi.project.entities.Alumno;
import com.taemoi.project.entities.Documento;
import com.taemoi.project.entities.Imagen;
import com.taemoi.project.exceptions.alumno.AlumnoAnonimizadoException;
import com.taemoi.project.exceptions.alumno.AlumnoDuplicadoException;
import com.taemoi.project.exceptions.ArchivoNoValidoException;
import com.taemoi.project.exceptions.alumno.AlumnoNoEncontradoException;
import com.taemoi.project.exceptions.alumno.DatosAlumnoInvalidosException;
import com.taemoi.project.exceptions.alumno.FechaNacimientoInvalidaException;
import com.taemoi.project.exceptions.alumno.ListaAlumnosVaciaException;
import com.taemoi.project.organizacion.HostDeLaPeticion;
import com.taemoi.project.repositories.AlumnoRepository;
import com.taemoi.project.services.AlumnoDeporteService;
import com.taemoi.project.services.EstadoAlumnos;
import com.taemoi.project.services.AlumnoService;
import com.taemoi.project.services.GrupoService;
import com.taemoi.project.services.ImagenService;
import com.taemoi.project.services.MaterialExamenService;
import com.taemoi.project.services.ResumenCargosAlumnoService;
import com.taemoi.project.services.DocumentoService;
import com.taemoi.project.utils.DocumentoSecurityUtils;

import jakarta.validation.Valid;

/**
 * Controlador REST que gestiona las operaciones relacionadas con los alumnos en
 * el sistema. Proporciona endpoints para recuperar, crear, actualizar y
 * eliminar información de los alumnos. Se requiere que el usuario tenga el rol
 * ROLE_USER o ROLE_ADMIN para acceder a estos endpoints.
 */
@RestController
@RequestMapping("/api/alumnos")
public class AlumnoController {
	private static final Logger logger = LoggerFactory.getLogger(AdminController.class);
	private static final String LEIDO_NO_VALIDO = "Los datos leídos de la ficha no tienen un formato válido.";

	@Value("${app.base.url}")
	private String baseUrl;

	/**
	 * Inyección del servicio de alumno.
	 */
	@Autowired
	AlumnoService alumnoService;

	/**
	 * Inyección del repositorio de alumno.
	 */
	@Autowired
	AlumnoRepository alumnoRepository;

	/**
	 * Inyección del servicio de grupo.
	 */
	@Autowired
	private GrupoService grupoService;

	@Autowired
	private ImagenService imagenService;

	@Autowired
	private RespuestaFotoAlumno respuestaFotoAlumno;

	@Autowired
	private ResumenCargosAlumnoService resumenCargosAlumnoService;

	@Autowired
	private DocumentoService documentoService;

	@Autowired
	private MaterialExamenService materialExamenService;
	
	@Autowired
	private AlumnoDeporteService alumnoDeporteService;

	@Autowired private com.taemoi.project.services.CambioSedeAlumnoService cambioSedeAlumnoService;
	@Autowired private com.taemoi.project.services.PreinscripcionService preinscripcionService;
	@Autowired private com.taemoi.project.services.CatalogoDisciplinasService catalogoDisciplinas;
	@Autowired private com.taemoi.project.services.ProgresionGradosService progresionGrados;

	/**
	 * Obtiene una lista de alumnos paginada o filtrada según los parámetros
	 * proporcionados.
	 *
	 * @param page        Número de página para paginación (opcional).
	 * @param size        Tamaño de la página para paginación (opcional).
	 * @param nombre      Nombre del alumno para filtrar (opcional).
	 * @param gradoId     ID del grado del alumno para filtrar (opcional).
	 * @param categoriaId ID de la categoría del alumno para filtrar (opcional).
	 * @param deporte     código de la disciplina (opcional, R2-P6): el filtro por deporte del listado, con el
	 *                    criterio que aplicaba el navegador (ver {@link AlumnoService#obtenerAlumnosPorDeporte}).
	 * @param estado      {@code activos}, {@code inactivos} o {@code todos} (opcional, sin distinguir mayúsculas):
	 *                    manda sobre {@code incluirInactivos}; otro valor, 400.
	 * @param cumpleTiempo «Cumple tiempo» (opcional): solo los alumnos con alguna inscripción activa (de esa
	 *                    disciplina, con {@code deporte}) que ya lleva en su grado los meses mínimos, sean aptos o no
	 *                    (ver {@link com.taemoi.project.services.FiltroCumpleTiempo}); por AND con el resto.
	 * @return ResponseEntity que contiene una lista paginada o filtrada de alumnos.
	 * @throws ListaAlumnosVaciaException si no se encuentran alumnos en el sistema.
	 */
	@GetMapping
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE')")
	@Transactional(readOnly = true)
	public ResponseEntity<?> obtenerAlumnosDTO(@RequestParam(required = false) Integer page,
			@RequestParam(required = false) Integer size, @RequestParam(required = false) String nombre,
			@RequestParam(required = false) Long gradoId, @RequestParam(required = false) Long categoriaId,
			@RequestParam(required = false) Boolean incluirInactivos,
			@RequestParam(required = false) Boolean aptoParaExamen,
			@RequestParam(required = false) String deporte,
			@RequestParam(required = false) String estado,
			@RequestParam(required = false) Long sedeId,
			@RequestParam(required = false) Boolean cumpleTiempo) {

		logger.info("## AlumnoController :: obtenerAlumnosDTO :: Iniciando método");
		logger.info(
				"## AlumnoController :: obtenerAlumnosDTO :: Parámetros recibidos - page: {}, size: {}, nombre: {}, gradoId: {}, categoriaId: {}, aptoParaExamen: {}, deporte: {}",
				page, size, nombre, gradoId, categoriaId, aptoParaExamen, deporte);

		// R2-P6: con deporte, desempate por id para que la paginación sea estable con nombres repetidos.
		boolean porDeporte = deporte != null && !deporte.isBlank();
		Sort orden = porDeporte ? Sort.by("nombre").ascending().and(Sort.by("id").ascending())
				: Sort.by("nombre").ascending();
		Pageable pageable = (page != null && size != null)
				? PageRequest.of(page - 1, size, orden)
				: Pageable.unpaged();
		boolean isPaged = page != null && size != null;
		// estado manda sobre incluirInactivos; sin él (o en blanco), el de siempre: por defecto, solo activos.
		EstadoAlumnos estadoFichas;
		if (estado != null && !estado.isBlank()) {
			try {
				estadoFichas = EstadoAlumnos.desdeParametro(estado);
			} catch (IllegalArgumentException e) {
				return ResponseEntity.badRequest().body(Map.of("mensaje", e.getMessage()));
			}
		} else {
			estadoFichas = EstadoAlumnos.desdeIncluirInactivos(incluirInactivos != null && incluirInactivos);
		}
		boolean soloAptos = aptoParaExamen != null && aptoParaExamen;
		// «Cumple tiempo»: ya llevan en su grado los meses mínimos, aptos o no (por AND con «Solo aptos»).
		boolean soloCumpleTiempo = cumpleTiempo != null && cumpleTiempo;

		// Pieza 9-6 (decisión 376): sedeId, por sede principal; sin él (y sin «Cumple tiempo»), las llamadas de siempre.
		Page<Alumno> alumnos;
		if (sedeId != null || soloCumpleTiempo) {
			alumnos = porDeporte
					? alumnoService.obtenerAlumnosPorDeporte(deporte, nombre, gradoId, categoriaId, estadoFichas, soloAptos,
							soloCumpleTiempo, sedeId, pageable)
					: alumnoService.obtenerAlumnosFiltrados(nombre, gradoId, categoriaId, estadoFichas, soloAptos,
							soloCumpleTiempo, sedeId, pageable);
		} else {
			alumnos = porDeporte
					? alumnoService.obtenerAlumnosPorDeporte(deporte, nombre, gradoId, categoriaId, estadoFichas, soloAptos,
							pageable)
					: alumnoService.obtenerAlumnosFiltrados(nombre, gradoId, categoriaId, estadoFichas, soloAptos, pageable);
		}

		if ((porDeporte || sedeId != null) && isPaged) {
			// Con deporte o con sede: página vacía con su total (una página fuera de rango conserva totalPages, como la paginación del navegador).
			return ResponseEntity.ok(alumnos.map(conCumpleTiempo()).map(this::aplicarUrlImagenPublica));
		}

		if (alumnos.isEmpty()) {
			logger.warn("## AlumnoController :: obtenerAlumnosDTO :: No hay usuarios registrados en el sistema.");
			return ResponseEntity.ok(isPaged ? Page.empty(pageable) : Collections.emptyList());
		}

		logger.info("## AlumnoController :: obtenerAlumnosDTO :: Se encontraron alumnos, retornando respuesta.");
		if (isPaged) {
			Page<AlumnoDTO> alumnosDTO = alumnos
					.map(conCumpleTiempo())
					.map(this::aplicarUrlImagenPublica);
			return ResponseEntity.ok(alumnosDTO);
		}

		List<AlumnoDTO> alumnosDTO = alumnos.getContent().stream()
				.map(AlumnoDTO::deAlumno)
				.map(this::aplicarUrlImagenPublica)
				.collect(Collectors.toList());
		return ResponseEntity.ok(alumnosDTO);
	}

	/**
	 * {@link AlumnoDTO#deAlumno} con {@code cumpleTiempo} en cada disciplina, solo para las filas de la página del
	 * listado: activa y con los meses del grado cumplidos, con el mismo evaluador que el filtro y los PDF. Un evaluador
	 * por petición para toda la página (recuerda progresión, meses y edad adulta por disciplina); el grado y la ficha
	 * del alumno ya vienen cargados con la inscripción.
	 */
	private java.util.function.Function<Alumno, AlumnoDTO> conCumpleTiempo() {
		java.util.function.Predicate<com.taemoi.project.entities.AlumnoDeporte> evaluador =
				alumnoDeporteService.evaluadorCumpleTiempoEnGrado();
		return alumno -> {
			AlumnoDTO dto = AlumnoDTO.deAlumno(alumno);
			// deAlumno convierte alumno.getDeportes() en el mismo orden.
			List<com.taemoi.project.entities.AlumnoDeporte> inscripciones = alumno.getDeportes();
			List<AlumnoDeporteDTO> deportes = dto.getDeportes();
			for (int i = 0; i < deportes.size(); i++) {
				com.taemoi.project.entities.AlumnoDeporte inscripcion = inscripciones.get(i);
				deportes.get(i).setCumpleTiempo(Boolean.TRUE.equals(inscripcion.getActivo()) && evaluador.test(inscripcion));
			}
			return dto;
		};
	}

	/**
	 * Área de familias (H5): {@code cumpleTiempo} y {@code mesesParaCumplirTiempo} en cada inscripción activa donde se
	 * puede medir, con un evaluador para todas (la misma regla que el filtro y los PDF). {@code dtos} va en el mismo
	 * orden que {@code inscripciones}. Si falla, quien llama deja los dos campos a {@code null} en todas.
	 */
	private void conTiempoEnGrado(List<com.taemoi.project.entities.AlumnoDeporte> inscripciones,
			List<AlumnoDeporteDTO> dtos) {
		java.util.function.Function<com.taemoi.project.entities.AlumnoDeporte,
				java.util.Optional<AlumnoDeporteService.TiempoEnGrado>> evaluador =
						alumnoDeporteService.evaluadorTiempoEnGrado();
		for (int i = 0; i < dtos.size(); i++) {
			com.taemoi.project.entities.AlumnoDeporte inscripcion = inscripciones.get(i);
			if (!Boolean.TRUE.equals(inscripcion.getActivo())) {
				continue;
			}
			AlumnoDeporteDTO dto = dtos.get(i);
			evaluador.apply(inscripcion).ifPresent(tiempo -> {
				dto.setCumpleTiempo(tiempo.cumple());
				dto.setMesesParaCumplirTiempo(tiempo.mesesQueFaltan());
			});
		}
	}

	/**
	 * Ids de los alumnos para la navegación anterior/siguiente de editar-alumno: los mismos y en el mismo orden
	 * que {@code GET /api/alumnos?incluirInactivos=} sin paginar, sin cargar las fichas. Misma autorización que
	 * el listado.
	 *
	 * @param incluirInactivos si se incluyen los alumnos inactivos (por defecto, no).
	 * @return lista de ids.
	 */
	@GetMapping("/ids")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE')")
	public ResponseEntity<List<Long>> obtenerIdsAlumnos(@RequestParam(required = false) Boolean incluirInactivos) {
		return ResponseEntity.ok(alumnoService.obtenerIdsAlumnos(incluirInactivos != null && incluirInactivos));
	}

	/**
	 * Pieza 8b-3l (P-3, decisión 285): los cargos de los alumnos que se van a eliminar para siempre (cuántos, pagados y
	 * pendientes, con sus importes), para el aviso del diálogo de borrado. Solo lectura y solo el propietario, el único
	 * que elimina. Solo alumnos de la escuela activa: los ids ajenos se ignoran; entre 1 y 25 ids (si no, 400).
	 */
	@GetMapping("/cargos-resumen")
	@PreAuthorize("hasAuthority('ROLE_ADMIN')")
	public ResponseEntity<List<ResumenCargosAlumnoDTO>> obtenerResumenCargos(@RequestParam List<Long> alumnoIds) {
		return ResponseEntity.ok(resumenCargosAlumnoService.resumir(alumnoIds));
	}

	/**
	 * Obtiene un alumno por su ID.
	 *
	 * @param id ID del alumno.
	 * @return ResponseEntity que contiene el alumno encontrado.
	 * @throws AlumnoNoEncontradoException si no se encuentra ningún alumno con el
	 *                                     ID especificado.
	 */
	@GetMapping("/{id}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'LEER')")
	public ResponseEntity<AlumnoFichaDTO> obtenerAlumnoPorIdDTO(@PathVariable @NonNull Long id) {
		logger.info("## AlumnoController :: mostrarAlumnosPorId");
		Optional<AlumnoFichaDTO> alumno = alumnoService.obtenerAlumnoPorIdDTO(id)
				.map(this::aplicarUrlImagenPublica).map(cambioSedeAlumnoService::ficha);
		return alumno.map(value -> new ResponseEntity<>(value, HttpStatus.OK))
				.orElseThrow(() -> new AlumnoNoEncontradoException("Alumno no encontrado con ID: " + id));
	}

	/**
	 * Pieza 9-1 (decisión 369): qué pasaría al cambiar al alumno a esa sede, sin modificar nada. Solo gestión.
	 *
	 * @param id     ID del alumno.
	 * @param sedeId sede de destino.
	 * @return sede actual y nueva, cargos que pasan a la nueva y cargos y grupos que se quedan.
	 */
	@GetMapping("/{id}/cambio-sede")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER')")
	public ResponseEntity<CambioSedeAlumnoDTO> leerCambioDeSede(@PathVariable @NonNull Long id,
			@RequestParam Long sedeId) {
		return ResponseEntity.ok(cambioSedeAlumnoService.previa(id, sedeId));
	}

	/**
	 * Pieza 9-1 (decisión 369): cambia al alumno de sede y mueve a la nueva sus cargos sin cobrar. Lo cobrado, las
	 * entregas de caja y los grupos no cambian. Solo gestión.
	 *
	 * @param id        ID del alumno.
	 * @param solicitud sede de destino.
	 * @return la sede de la que viene y lo que se movió, con la misma forma que la lectura previa.
	 */
	@PutMapping("/{id}/sede")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER')")
	public ResponseEntity<CambioSedeAlumnoDTO> cambiarSede(@PathVariable @NonNull Long id,
			@RequestBody CambiarSedeAlumnoRequest solicitud) {
		return ResponseEntity.ok(cambioSedeAlumnoService.cambiar(id, solicitud.sedeId()));
	}

	@GetMapping("/{alumnoId}/imagen")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_USER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoComoFamiliaOSede(#alumnoId)")
	public ResponseEntity<Resource> obtenerImagenAlumno(
			@PathVariable @NonNull Long alumnoId,
			@RequestParam(name = "w", required = false) Integer anchoSolicitado) {
		try {
			return respuestaFotoAlumno.paraFamiliaOGestion(alumnoService.buscarAlumno(alumnoId).getFotoAlumno(),
					anchoSolicitado);
		} catch (AlumnoNoEncontradoException e) {
			return ResponseEntity.notFound().build();
		} catch (Exception e) {
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
		}
	}
	
    @GetMapping("/{alumnoId}/documentos")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_USER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoComoFamiliaOSede(#alumnoId)")
    public ResponseEntity<List<Documento>> obtenerDocumentosDelAlumno(@PathVariable Long alumnoId) {
        List<Documento> documentos = alumnoService.obtenerDocumentosAlumno(alumnoId);
        return ResponseEntity.ok(documentos);
    }

	@GetMapping("/{alumnoId}/documentos/{documentoId}/descargar")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_USER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoComoFamiliaOSede(#alumnoId)")
	public ResponseEntity<Resource> descargarDocumento(
			@PathVariable Long alumnoId,
			@PathVariable Long documentoId,
			@RequestParam(name = "download", required = false, defaultValue = "false") boolean forceDownload) {
		try {
			logger.info("Attempting to download document - AlumnoId: {}, DocumentoId: {}", alumnoId, documentoId);
			Documento documento = alumnoService.obtenerDocumentoDeAlumno(alumnoId, documentoId);
			logger.info("Document found - Name: {}, Path: {}", documento.getNombre(), documento.getRuta());
			Resource recurso = documentoService.obtenerRecursoDocumento(documento);

			MediaType mediaType = DocumentoSecurityUtils.resolverMediaTypeRespuesta(documento.getTipo(), forceDownload);
			String nombreDocumento = asegurarNombreConExtension(documento.getNombre(), documento.getTipo());
			String dispositionType = DocumentoSecurityUtils.resolverDispositionType(documento.getTipo(), forceDownload);

			logger.info("Sending document download response - Name: {}", documento.getNombre());
			return ResponseEntity.ok()
					.contentType(mediaType)
					.header(HttpHeaders.CONTENT_DISPOSITION,
							dispositionType + "; filename=\"" + nombreDocumento + "\"")
					.body(recurso);
		} catch (Exception e) {
			logger.error("Error downloading document - AlumnoId: {}, DocumentoId: {}. Error: {}",
					alumnoId, documentoId, e.getMessage(), e);
			return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
		}
	}

	private String asegurarNombreConExtension(String nombreDocumento, String mimeType) {
		String nombreBase = (nombreDocumento == null || nombreDocumento.isBlank()) ? "documento" : nombreDocumento;
		if (tieneExtension(nombreBase)) {
			return nombreBase;
		}

		String extension = obtenerExtensionDesdeMime(mimeType);
		if (extension == null) {
			return nombreBase;
		}
		return nombreBase + "." + extension;
	}

	private boolean tieneExtension(String nombreArchivo) {
		int indiceUltimoPunto = nombreArchivo.lastIndexOf('.');
		return indiceUltimoPunto > 0 && indiceUltimoPunto < nombreArchivo.length() - 1;
	}

	private String obtenerExtensionDesdeMime(String mimeType) {
		if (mimeType == null || mimeType.isBlank()) {
			return null;
		}

		String normalizado = mimeType.split(";")[0].trim().toLowerCase();
		return switch (normalizado) {
			case "application/pdf" -> "pdf";
			case "text/csv" -> "csv";
			case "text/plain" -> "txt";
			case "image/jpeg" -> "jpg";
			case "image/png" -> "png";
			case "image/webp" -> "webp";
			case "image/gif" -> "gif";
			case "application/msword" -> "doc";
			case "application/vnd.openxmlformats-officedocument.wordprocessingml.document" -> "docx";
			case "application/vnd.ms-excel" -> "xls";
			case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" -> "xlsx";
			default -> null;
		};
	}
	
    @GetMapping("/count")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE')")
    public ResponseEntity<Long> countAlumnos() {
        long total = alumnoService.countAlumnos();
        return ResponseEntity.ok(total);
    }

	@GetMapping("/deportes/distribucion")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE')")
	@Transactional(readOnly = true)
	public ResponseEntity<Map<String, Long>> obtenerDistribucionActivaPorDeporte() {
		return ResponseEntity.ok(alumnoDeporteService.obtenerDistribucionActivaPorDeporte());
	}

	/**
	 * Obtiene los grupos a los que pertenece un alumno especificado por su ID.
	 *
	 * @param alumnoId El ID del alumno cuyos grupos se desean obtener.
	 * @return ResponseEntity que contiene una lista de GrupoResponseDTO si se
	 *         encuentran grupos; ResponseEntity.notFound() si no se encuentran
	 *         grupos para el alumno especificado.
	 */
	@GetMapping("/{alumnoId}/grupos")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_USER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoComoFamiliaOSede(#alumnoId)")
	public ResponseEntity<List<GrupoResponseDTO>> obtenerGruposDeAlumno(@PathVariable @NonNull Long alumnoId) {
		List<GrupoResponseDTO> gruposDTO = grupoService.obtenerGruposDelAlumno(alumnoId);
		return ResponseEntity.ok(gruposDTO);
	}

	/**
	 * Asigna un alumno a un grupo.
	 *
	 * @param alumnoId El ID del alumno.
	 * @param grupoId  El ID del grupo.
	 * @return ResponseEntity con el estado de la operación.
	 */
	@PostMapping("/{alumnoId}/grupos/{grupoId}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#alumnoId,'LEER') and @acceso.grupoEnSede(#grupoId,'EDITAR')")
	public ResponseEntity<?> asignarAlumnoAGrupo(@PathVariable Long alumnoId, @PathVariable Long grupoId) {
		try {
			grupoService.agregarAlumnoAGrupo(grupoId, alumnoId);
			return ResponseEntity.ok(Map.of("message", "Alumno asignado al grupo con éxito"));
		} catch (IllegalArgumentException e) {
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(Map.of("error", "InvalidArgument", "message", e.getMessage()));
		}
	}

	/**
	 * Remueve a un alumno de un grupo.
	 *
	 * @param alumnoId El ID del alumno.
	 * @param grupoId  El ID del grupo.
	 * @return ResponseEntity con el estado de la operación.
	 */
	@DeleteMapping("/{alumnoId}/grupos/{grupoId}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#alumnoId,'LEER') and @acceso.grupoEnSede(#grupoId,'EDITAR')")
	public ResponseEntity<?> removerAlumnoDeGrupo(@PathVariable Long alumnoId, @PathVariable Long grupoId) {
		try {
			grupoService.eliminarAlumnoDeGrupo(grupoId, alumnoId);
			// Obtener la lista actualizada de grupos
			List<GrupoResponseDTO> gruposActualizados = grupoService.obtenerGruposDelAlumno(alumnoId);
			// Retornar la lista actualizada
			return ResponseEntity.ok(gruposActualizados);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(Map.of("error", "InvalidArgument", "message", e.getMessage()));
		}
	}

	/**
	 * Crea un nuevo alumno.
	 *
	 * @param nuevoAlumnoDTO Datos del nuevo alumno a crear en formato JSON.
	 * @param file           Archivo de imagen opcional del alumno.
	 * @return ResponseEntity que contiene el alumno creado en formato JSON.
	 * @throws FechaNacimientoInvalidaException si la fecha de nacimiento
	 *                                          proporcionada es inválida.
	 * @throws DatosAlumnoInvalidosException    si los datos del alumno son
	 *                                          inválidos.
	 * @throws AlumnoDuplicadoException         si ya existe un alumno con el mismo
	 *                                          NIF.
	 */
	@PostMapping(value = "/crear", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE')")
	public ResponseEntity<?> crearAlumno(@Valid @RequestParam("nuevo") String alumnoJson,
			@RequestParam(required = false) MultipartFile file) {
		try {
			// Convertir el JSON recibido en AlumnoDTO
			ObjectMapper objectMapper = new ObjectMapper();
			AlumnoDTO nuevoAlumnoDTO = objectMapper.readValue(alumnoJson, AlumnoDTO.class);

			// Si se proporciona un archivo de imagen, guardar la imagen
			if (file != null && !file.isEmpty()) {
				Imagen img;
				try {
					img = imagenService.guardarImagen(file); // Guardar la imagen
				} catch (ArchivoNoValidoException e) {
					// Foto no válida (HEIC, no es una imagen): 400 con el motivo.
					avisarImagenRechazada("alta", null, file, e);
					return ResponseEntity.badRequest().body(Map.of("mensaje", motivo(e)));
				}
				nuevoAlumnoDTO.setFotoAlumno(img); // Asignar la imagen al DTO
			}

			// Delegar al servicio para crear el Alumno
			Alumno creado = alumnoService.crearAlumnoDesdeDTO(nuevoAlumnoDTO);

			// Convertir el Alumno creado a DTO para la respuesta
			AlumnoDTO creadoDTO = aplicarUrlImagenPublica(AlumnoDTO.deAlumno(creado));

			// Retornar la respuesta con el Alumno creado en formato JSON
			return new ResponseEntity<>(creadoDTO, HttpStatus.CREATED);

		} catch (com.taemoi.project.exceptions.PrecioNoValidoException e) {
			// Decisión 297 (ronda 3): cuantía de tarifa no válida → 400 con el mensaje.
			return ResponseEntity.badRequest().body(Map.of("mensaje", e.getMessage()));
		} catch (AlumnoDuplicadoException e) {
			logger.error("Error de duplicado de alumno: {}", e.getMessage(), e);
			return new ResponseEntity<>(e.getMessage(), HttpStatus.CONFLICT);
		} catch (DatosAlumnoInvalidosException e) {
			logger.warn("Datos de alta de alumno inválidos: {}", e.getMessage());
			return new ResponseEntity<>(e.getMessage(), HttpStatus.BAD_REQUEST);
		} catch (IOException e) {
			logger.error("Error al procesar el archivo o el JSON: {}", e.getMessage(), e);
			return new ResponseEntity<>("Error al procesar la solicitud", HttpStatus.BAD_REQUEST);
		} catch (org.springframework.security.access.AccessDeniedException e) {
			// Entrega 6-1c: sede de otra sede del responsable. Spring Security responde 403, no un 500.
			throw e;
		} catch (Exception e) {
			logger.error("Error inesperado al crear el alumno: {}", e.getMessage(), e); // Log de excepciones genéricas
			return new ResponseEntity<>("Error inesperado al crear el alumno", HttpStatus.INTERNAL_SERVER_ERROR);
		}
	}
	
    @PostMapping("/{alumnoId}/documentos")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#alumnoId,'EDITAR')")
    public ResponseEntity<?> subirDocumento(
            @PathVariable Long alumnoId,
            @RequestParam MultipartFile archivo
    ) {
        try {
            Documento documento = alumnoService.agregarDocumentoAAlumno(alumnoId, archivo);
            return ResponseEntity.ok(documento);
        } catch (AlumnoNoEncontradoException e) {
            return ResponseEntity.notFound().build();
        } catch (ArchivoNoValidoException e) {
            // Fichero no válido (tipo, extensión, HEIC, vacío): 400 con el motivo. Sin nombre del fichero en el log.
            logger.warn("Documento de alumno rechazado: alumnoId={} ext={} contentType={} motivo={}", alumnoId,
                    DocumentoSecurityUtils.extensionParaLog(archivo.getOriginalFilename()),
                    DocumentoSecurityUtils.contentTypeParaLog(archivo.getContentType()), e.getMessage());
            return ResponseEntity.badRequest().body(Map.of("mensaje", motivo(e)));
        } catch (IllegalArgumentException e) {
            // Otro argumento inválido: el mismo 400 con «mensaje», sin el aviso de archivo rechazado.
            return ResponseEntity.badRequest().body(Map.of("mensaje", motivo(e)));
        } catch (AlumnoAnonimizadoException | ConcurrencyFailureException e) {
            // El 409 con su motivo lo da GlobalExceptionHandler.
            throw e;
        } catch (Exception e) {
            // Sin el mensaje: puede llevar la ruta y el nombre del fichero.
            logger.error("Error al subir documento de alumno: alumnoId={} ext={} contentType={} causa={}", alumnoId,
                    DocumentoSecurityUtils.extensionParaLog(archivo.getOriginalFilename()),
                    DocumentoSecurityUtils.contentTypeParaLog(archivo.getContentType()), causa(e));
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                                 .body("Error al subir el documento.");
        }
    }

	/** Clase de la excepción y de su causa raíz, para el log sin mensajes (pueden llevar rutas o nombres). */
	private static String causa(Throwable e) {
		Throwable raiz = e;
		while (raiz.getCause() != null && raiz.getCause() != raiz) {
			raiz = raiz.getCause();
		}
		return raiz == e ? e.getClass().getSimpleName()
				: e.getClass().getSimpleName() + " <- " + raiz.getClass().getSimpleName();
	}

	/** Motivo del rechazo para el cuerpo {@code {"mensaje": …}}; nunca nulo. */
	private static String motivo(IllegalArgumentException e) {
		return e.getMessage() != null ? e.getMessage() : "Solicitud no válida.";
	}

	private void avisarImagenRechazada(String operacion, Long alumnoId, MultipartFile file,
			IllegalArgumentException e) {
		logger.warn("Alumno con foto rechazado ({}): alumnoId={} ext={} contentType={} motivo={}", operacion,
				alumnoId, DocumentoSecurityUtils.extensionParaLog(file != null ? file.getOriginalFilename() : null),
				DocumentoSecurityUtils.contentTypeParaLog(file != null ? file.getContentType() : null), e.getMessage());
	}

	@PutMapping("/{id}/baja")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> darDeBajaAlumno(@PathVariable @NonNull Long id) {
		alumnoService.darDeBajaAlumno(id);
		preinscripcionService.promocionarTodas();
		return ResponseEntity.ok().build();
	}

	@PutMapping("/{id}/alta")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> darDeAltaAlumno(@PathVariable @NonNull Long id) {
		alumnoService.darDeAltaAlumno(id);
		return ResponseEntity.ok().build();
	}

	/**
	 * Actualiza la información de un alumno existente.
	 *
	 * @param id         ID del alumno a actualizar.
	 * @param file       Archivo de imagen opcional del alumno.
	 * @param alumnoJson Datos actualizados del alumno en formato JSON.
	 * @param alumnoLeidoJson Los mismos campos con lo que la pantalla leyó: solo se guarda lo que cambia, y si otra
	 *                        persona cambió ese mismo dato, 409. Sin él (pantallas viejas), se guarda la ficha entera.
	 * @return ResponseEntity que contiene el alumno actualizado en formato JSON.
	 * @throws FechaNacimientoInvalidaException si la fecha de nacimiento
	 *                                          proporcionada es inválida.
	 * @throws DatosAlumnoInvalidosException    si los datos del alumno actualizado
	 *                                          son inválidos.
	 */
	@PutMapping(value = "/{id}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarAlumno(@PathVariable @NonNull Long id,
			@Valid @RequestParam(required = false) MultipartFile file,
			@Valid @RequestParam("alumnoEditado") String alumnoJson,
			@RequestParam(name = "alumnoLeido", required = false) String alumnoLeidoJson) {
		logger.info("## AlumnoController :: modificarAlumno");
		try {
			ObjectMapper objectMapper = new ObjectMapper();
			AlumnoDTO nuevoAlumnoDTO = objectMapper.readValue(alumnoJson, AlumnoDTO.class);
			AlumnoDTO leido = alumnoLeidoJson == null ? null
					: leerAlumnoLeido(objectMapper, alumnoLeidoJson, objectMapper.readTree(alumnoJson));

			if (!alumnoService.fechaNacimientoValida(nuevoAlumnoDTO.getFechaNacimiento())) {
				throw new FechaNacimientoInvalidaException("La fecha de nacimiento es inválida.");
			}

			boolean requiereTarifaYFechaAlta = alumnoDeporteService.obtenerDeportesDelAlumno(id).isEmpty();
			if (!alumnoService.datosAlumnoValidos(nuevoAlumnoDTO, requiereTarifaYFechaAlta)) {
				throw new DatosAlumnoInvalidosException("Los datos del alumno actualizado son inválidos.");
			}

			Date nuevaFechaNacimiento = nuevoAlumnoDTO.getFechaNacimiento();
			// Enviar el MultipartFile directamente
			Alumno alumno;
			try {
				alumno = leido == null ? alumnoService.actualizarAlumno(id, nuevoAlumnoDTO, nuevaFechaNacimiento, file)
						: alumnoService.actualizarAlumno(id, nuevoAlumnoDTO, leido, nuevaFechaNacimiento, file);
			} catch (ArchivoNoValidoException e) {
				// Foto no válida (HEIC, no es una imagen): el mismo 400 con «mensaje» que da GlobalExceptionHandler,
				// y además el aviso en el log. Otro argumento inválido (email en uso…) sigue al handler, sin aviso.
				avisarImagenRechazada("edición", id, file, e);
				return ResponseEntity.badRequest().body(Map.of("mensaje", motivo(e)));
			}
			AlumnoDTO alumnoActualizadoDTO = aplicarUrlImagenPublica(AlumnoDTO.deAlumno(alumno));
			return new ResponseEntity<>(alumnoActualizadoDTO, HttpStatus.OK);

		} catch (IOException e) {
			return new ResponseEntity<>("Error al procesar la solicitud", HttpStatus.BAD_REQUEST);
		}
	}

	/**
	 * Lo que la pantalla leyó. Lleva los mismos campos que lo editado: si falta en lo editado uno que se leyó con valor, no
	 * se sabe si la persona lo borró, y se rechaza. El motivo no repite lo recibido.
	 */
	private static AlumnoDTO leerAlumnoLeido(ObjectMapper json, String alumnoLeido, JsonNode editado) {
		try {
			JsonNode leido = json.readTree(alumnoLeido);
			if (!leido.isObject()) {
				throw new IllegalArgumentException(LEIDO_NO_VALIDO);
			}
			leido.fields().forEachRemaining(campo -> {
				JsonNode valor = campo.getValue();
				boolean sinValor = valor.isNull() || valor.isTextual() && valor.asText().isBlank();
				if (!editado.has(campo.getKey()) && !sinValor) {
					throw new IllegalArgumentException(LEIDO_NO_VALIDO);
				}
			});
			return json.treeToValue(leido, AlumnoDTO.class);
		} catch (JsonProcessingException e) {
			throw new IllegalArgumentException(LEIDO_NO_VALIDO);
		}
	}

	/**
	 * Actualiza las observaciones de un alumno.
	 *
	 * @param id ID del alumno a actualizar.
	 * @param request DTO con las observaciones y, en {@code antes}, las que la pantalla leyó: si otra persona las cambió,
	 *                409. Sin él (pantallas viejas), se guardan siempre.
	 * @return ResponseEntity con el alumno actualizado.
	 */
	@PutMapping("/{id}/observaciones")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarObservaciones(@PathVariable @NonNull Long id,
			@Valid @RequestBody AlumnoObservacionesDTO request) {
		Alumno alumno = alumnoService.actualizarObservaciones(id, request);
		AlumnoDTO alumnoActualizadoDTO = aplicarUrlImagenPublica(AlumnoDTO.deAlumno(alumno));
		return new ResponseEntity<>(alumnoActualizadoDTO, HttpStatus.OK);
	}

	/**
	 * Elimina la imagen de un alumno especificado por su ID.
	 *
	 * @param id El ID del alumno cuya imagen se eliminará.
	 * @return ResponseEntity que indica el resultado de la eliminación. Retorna
	 *         ResponseEntity.ok() si la eliminación es exitosa.
	 * @throws Exception Si ocurre un error durante la eliminación de la imagen del
	 *                   alumno.
	 */
	@DeleteMapping("/{id}/imagen")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> eliminarImagenAlumno(@PathVariable @NonNull Long id) {
		try {
			alumnoService.eliminarImagenAlumno(id);
			return ResponseEntity.ok().build();
		} catch (AlumnoAnonimizadoException | ConcurrencyFailureException e) {
			// El 409 con su motivo lo da GlobalExceptionHandler.
			throw e;
		} catch (Exception e) {
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
					.body("Error al eliminar la imagen del alumno.");
		}
	}
	
    @DeleteMapping("/{alumnoId}/documentos/{documentoId}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#alumnoId,'EDITAR')")
    public ResponseEntity<?> eliminarDocumento(
            @PathVariable Long alumnoId,
            @PathVariable Long documentoId
    ) {
        try {
            alumnoService.eliminarDocumentoDeAlumno(alumnoId, documentoId);
            return new ResponseEntity<>(HttpStatus.OK);
        } catch (DocumentoReferenciadoException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("mensaje", e.getMessage()));
        } catch (AlumnoAnonimizadoException | ConcurrencyFailureException e) {
            // El 409 con su motivo lo da GlobalExceptionHandler.
            throw e;
        } catch (Exception e) {
            return new ResponseEntity<>(HttpStatus.NOT_FOUND);
        }
    }

	/**
	 * Elimina un alumno existente y su imagen asociada.
	 *
	 * @param id ID del alumno a eliminar.
	 * @return ResponseEntity con el estado de la operación.
	 */
	@DeleteMapping("/{id}")
	// Pieza 8b-3l (P-4, decisión 285): solo el propietario; al resto, 403 con el motivo (SoloPropietarioEliminaAlumnos).
	@PreAuthorize("hasAuthority('ROLE_ADMIN')")
	@HandleAuthorizationDenied(handlerClass = SoloPropietarioEliminaAlumnos.class)
	public ResponseEntity<?> eliminarAlumno(@Valid @PathVariable @NonNull Long id) {
		logger.info("## AlumnoController :: eliminarAlumno");
		boolean eliminado = alumnoService.eliminarAlumno(id);
		return eliminado ? new ResponseEntity<>(HttpStatus.OK) : new ResponseEntity<>(HttpStatus.NOT_FOUND);
	}

	/**
	 * Pieza 8b-3l bis (decisión 287): «Eliminar anonimizando». Para el alumno con pagos, que no se borra para siempre:
	 * quita sus datos personales y conserva sus cargos y cobros (la tesorería no cambia). Solo el propietario, como el
	 * borrado (403 con el mismo motivo); un alumno de otra escuela, 404; con una devolución pendiente, 409. Repetirlo
	 * no hace nada.
	 */
	@PostMapping("/{id}/anonimizar")
	@PreAuthorize("hasAuthority('ROLE_ADMIN')")
	@HandleAuthorizationDenied(handlerClass = SoloPropietarioEliminaAlumnos.class)
	public ResponseEntity<?> anonimizarAlumno(@PathVariable @NonNull Long id) {
		boolean anonimizado = alumnoService.anonimizarAlumno(id);
		if (!anonimizado) {
			return new ResponseEntity<>(HttpStatus.NOT_FOUND);
		}
		// Como la baja: su plaza puede dar paso a una preinscripción en lista de espera.
		preinscripcionService.promocionarTodas();
		return new ResponseEntity<>(HttpStatus.OK);
	}

	/**
	 * Obtiene los turnos asociados a un alumno específico.
	 *
	 * @param alumnoId El ID del alumno.
	 * @return ResponseEntity que contiene una lista de TurnoDTO.
	 */
	@GetMapping("/{alumnoId}/turnos")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_USER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoComoFamiliaOSede(#alumnoId)")
	public ResponseEntity<List<TurnoDTO>> obtenerTurnosDelAlumno(@PathVariable Long alumnoId) {
		List<TurnoDTO> turnos = alumnoService.obtenerTurnosDelAlumno(alumnoId);
		return ResponseEntity.ok(turnos);
	}

	@GetMapping("/{alumnoId}/reto-diario")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_USER') and @acceso.alumnoComoFamilia(#alumnoId)")
	public ResponseEntity<RetoDiarioEstadoDTO> obtenerEstadoRetoDiario(@PathVariable Long alumnoId) {
		return ResponseEntity.ok(alumnoService.obtenerEstadoRetoDiario(alumnoId));
	}

	/**
	 * Marca hecho el reto de hoy. Solo una cuenta vinculada a la ficha (la del propio alumno o la de su tutor): la gestión
	 * sin vínculo recibe 403 aunque tenga alcance total; las lecturas del reto siguen abiertas a la gestión.
	 */
	@PutMapping("/{alumnoId}/reto-diario/completar")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_USER') and @acceso.alumnoVinculadoALaCuenta(#alumnoId)")
	public ResponseEntity<RetoDiarioEstadoDTO> completarRetoDiario(@PathVariable Long alumnoId) {
		return ResponseEntity.ok(alumnoService.completarRetoDiario(alumnoId));
	}

	@GetMapping("/{alumnoId}/reto-diario/ranking-semanal")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_USER') and @acceso.alumnoComoFamilia(#alumnoId)")
	public ResponseEntity<?> obtenerRankingSemanalRetoDiario(
			@PathVariable Long alumnoId,
			@RequestParam(name = "deporte") String deporteParam,
			@RequestParam(name = "limit", required = false) Integer limit) {
		if (deporteParam == null || deporteParam.isBlank()) {
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(Map.of("error", "InvalidArgument", "message", "El parámetro deporte es obligatorio."));
		}

		if (limit != null && (limit < 1 || limit > 10)) {
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(Map.of("error", "InvalidArgument", "message", "El parámetro limit debe estar entre 1 y 10."));
		}

		String deporte;
		try {
			deporte = catalogoDisciplinas.validarCodigo(deporteParam.trim().toUpperCase(Locale.ROOT));
		} catch (IllegalArgumentException ex) {
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(Map.of("error", "InvalidArgument", "message", "Deporte inválido: " + deporteParam));
		}

		try {
			RetoDiarioRankingSemanalResponse ranking = alumnoService.obtenerRankingSemanalRetoDiario(alumnoId, deporte,
					limit);
			return ResponseEntity.ok(ranking);
		} catch (AlumnoNoEncontradoException ex) {
			return ResponseEntity.notFound().build();
		} catch (IllegalArgumentException ex) {
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(Map.of("error", "InvalidArgument", "message", ex.getMessage()));
		}
	}

	@GetMapping("/{alumnoId}/reto-diario/ranking-general")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_USER') and @acceso.alumnoComoFamilia(#alumnoId)")
	public ResponseEntity<?> obtenerRankingGeneralRetoDiario(
			@PathVariable Long alumnoId,
			@RequestParam(name = "deporte") String deporteParam,
			@RequestParam(name = "limit", required = false) Integer limit) {
		if (deporteParam == null || deporteParam.isBlank()) {
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(Map.of("error", "InvalidArgument", "message", "El parámetro deporte es obligatorio."));
		}

		if (limit != null && (limit < 1 || limit > 10)) {
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(Map.of("error", "InvalidArgument", "message", "El parámetro limit debe estar entre 1 y 10."));
		}

		String deporte;
		try {
			deporte = catalogoDisciplinas.validarCodigo(deporteParam.trim().toUpperCase(Locale.ROOT));
		} catch (IllegalArgumentException ex) {
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(Map.of("error", "InvalidArgument", "message", "Deporte inválido: " + deporteParam));
		}

		try {
			RetoDiarioRankingGeneralResponse ranking = alumnoService.obtenerRankingGeneralRetoDiario(alumnoId, deporte,
					limit);
			return ResponseEntity.ok(ranking);
		} catch (AlumnoNoEncontradoException ex) {
			return ResponseEntity.notFound().build();
		} catch (IllegalArgumentException ex) {
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(Map.of("error", "InvalidArgument", "message", ex.getMessage()));
		}
	}

	/**
	 * Asigna un alumno a un turno específico dentro de un grupo al que ya
	 * pertenece.
	 *
	 * @param alumnoId El ID del alumno.
	 * @param turnoId  El ID del turno.
	 * @return ResponseEntity con el estado de la operación.
	 */
	@PostMapping("/{alumnoId}/turnos/{turnoId}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#alumnoId,'LEER') and @acceso.turnoEnSede(#turnoId,'EDITAR')")
	public ResponseEntity<?> asignarAlumnoATurno(@PathVariable Long alumnoId, @PathVariable Long turnoId) {
		try {
			alumnoService.asignarAlumnoATurno(alumnoId, turnoId);
			// Respuesta exitosa en formato JSON
			return ResponseEntity.ok(Map.of("message", "Alumno asignado al turno y grupo con éxito"));
		} catch (IllegalArgumentException e) {
			// Respuesta de error en formato JSON
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(Map.of("error", "InvalidArgument", "message", e.getMessage()));
		}
	}

	/**
	 * Remueve a un alumno de un turno específico.
	 *
	 * @param alumnoId El ID del alumno.
	 * @param turnoId  El ID del turno.
	 * @return ResponseEntity con el estado de la operación.
	 */
	@DeleteMapping("/{alumnoId}/turnos/{turnoId}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#alumnoId,'LEER') and @acceso.turnoEnSede(#turnoId,'EDITAR')")
	public ResponseEntity<?> removerAlumnoDeTurno(@PathVariable Long alumnoId, @PathVariable Long turnoId) {
		try {
			alumnoService.removerAlumnoDeTurno(alumnoId, turnoId);
			// Obtener la lista actualizada de turnos
			List<TurnoDTO> turnosActualizados = alumnoService.obtenerTurnosDelAlumno(alumnoId);
			// Retornar la lista actualizada
			return ResponseEntity.ok(turnosActualizados);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(Map.of("error", "InvalidArgument", "message", e.getMessage()));
		}
	}

	// Endpoint para obtener todos los alumnos aptos para examen
	@GetMapping("/aptos")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE')")
	public ResponseEntity<List<AlumnoConGruposDTO>> obtenerAlumnosAptosParaExamen() {
		List<AlumnoConGruposDTO> alumnos = alumnoService.obtenerAlumnosAptosConGruposDTO();
		return ResponseEntity.ok(alumnos);
	}

	// Endpoint para obtener alumnos aptos para examen por deporte
	@GetMapping("/aptos/deporte")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE')")
	public ResponseEntity<List<AlumnoConGruposDTO>> obtenerAlumnosAptosPorDeporte(@RequestParam String deporte) {
		String exclusion = "competición";
		if (deporte.equalsIgnoreCase("kickboxing") || deporte.equalsIgnoreCase("pilates")
				|| deporte.equalsIgnoreCase("defensa personal femenina")) {
			exclusion = "";
		}

		List<AlumnoConGruposDTO> alumnosAptos = alumnoService.obtenerAlumnosAptosPorDeporte(deporte, exclusion);
		return ResponseEntity.ok(alumnosAptos);
	}

	// Endpoint para obtener un alumno apto para examen por su ID
	@GetMapping("/aptos/{id}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'LEER')")
	public ResponseEntity<AlumnoConGruposDTO> obtenerAlumnoAptoPorId(@PathVariable Long id) {
		Optional<AlumnoConGruposDTO> alumno = alumnoService.obtenerAlumnoAptoPorId(id);

		// Si el alumno está presente, lo devolvemos en la respuesta
		return alumno.map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.notFound().build());
	}

	// Endpoint para obtener alumnos elegibles para una convocatoria específica
	@GetMapping("/aptos/convocatoria")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE')")
	public ResponseEntity<List<AlumnoConGruposDTO>> obtenerAlumnosElegiblesParaConvocatoria(
			@RequestParam String deporte) {
		List<AlumnoConGruposDTO> alumnosElegibles = alumnoService
				.obtenerAlumnosElegiblesParaConvocatoria(deporteDeParametro(deporte));
		return ResponseEntity.ok(alumnosElegibles);
	}

	@PostMapping("/{convocatoriaId}/alumno/{alumnoId}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#alumnoId,'EDITAR')")
	public ResponseEntity<?> agregarAlumnoAConvocatoria(@PathVariable Long alumnoId, @PathVariable Long convocatoriaId,
			@RequestBody(required = false) Map<String, Object> params) {

		try {
			boolean porRecompensa = params != null && Boolean.TRUE.equals(params.get("porRecompensa"));
			boolean rojoBordado = params != null && Boolean.TRUE.equals(params.get("rojoBordado"));
			AlumnoConvocatoriaDTO alumnoConvocatoriaDTO = alumnoService.agregarAlumnoAConvocatoria(alumnoId,
					convocatoriaId, porRecompensa, rojoBordado);

			return ResponseEntity.ok(alumnoConvocatoriaDTO);
		} catch (IllegalStateException e) {
			// Ya está inscrito.
			return conflicto(e.getMessage());
		} catch (ConcurrencyFailureException e) {
			return conflicto(GlobalExceptionHandler.MENSAJE_CONCURRENCIA);
		} catch (Exception e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		}
	}

	/** 409 en JSON: la ficha lee {@code message} y el aviso general del panel, {@code mensaje}. Los 400 siguen en texto. */
	private static ResponseEntity<Map<String, String>> conflicto(String mensaje) {
		return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("mensaje", mensaje, "message", mensaje));
	}

	@DeleteMapping("/{convocatoriaId}/alumno/{alumnoId}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#alumnoId,'EDITAR')")
	public ResponseEntity<?> eliminarAlumnoDeConvocatoria(@PathVariable Long convocatoriaId,
			@PathVariable Long alumnoId) {

		alumnoService.eliminarAlumnoDeConvocatoria(alumnoId, convocatoriaId);
		return ResponseEntity.noContent().build();
	}

	// ==================== ENDPOINTS MULTI-DEPORTE ====================

	/**
	 * Obtiene todos los deportes de un alumno (activos e inactivos)
	 * GET /api/alumnos/{id}/deportes
	 *
	 * <p>Rallas hacia el examen: {@code mediasRallas} y {@code aplicaRallas} salen igual para el panel y para la familia
	 * de sus propios alumnos (fase 3 de la web de Moiskimdo, 05/12/2026, revierte la decisión 513 j).
	 *
	 * <p>Tiempo en el grado (área de familias, H5): {@code cumpleTiempo} y {@code mesesParaCumplirTiempo} en cada
	 * inscripción activa donde se puede medir, con la regla de {@link AlumnoDeporteService#evaluadorTiempoEnGrado}. Se
	 * calcula siempre, lo lea la familia o el panel (revisión A1: el propietario o responsable que además es familia y la
	 * vista previa de la gestión ven lo mismo que la familia). Si el cálculo falla, los deportes salen igual, sin esos
	 * dos campos.
	 */
	@GetMapping("/{id}/deportes")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_USER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoComoFamiliaOSede(#id)")
	public ResponseEntity<List<com.taemoi.project.dtos.AlumnoDeporteDTO>> obtenerDeportesDelAlumno(@PathVariable Long id) {
		try {
			// Changed to obtenerDeportesDelAlumno to include inactive sports for reactivation
			List<com.taemoi.project.entities.AlumnoDeporte> deportes = alumnoDeporteService.obtenerDeportesDelAlumno(id);
			if (deportes == null) {
				return ResponseEntity.ok(java.util.Collections.emptyList());
			}
			List<com.taemoi.project.dtos.AlumnoDeporteDTO> deportesDTO = deportes.stream()
					.map(com.taemoi.project.dtos.AlumnoDeporteDTO::deAlumnoDeporte)
					.collect(Collectors.toList());
			try {
				conTiempoEnGrado(deportes, deportesDTO);
			} catch (RuntimeException e) {
				// Un fallo del cálculo no deja a nadie sin sus deportes: salen sin el tiempo en el grado (ninguno a medias).
				logger.error("Error al calcular el tiempo en el grado de los deportes del alumno {}", id, e);
				for (com.taemoi.project.dtos.AlumnoDeporteDTO dto : deportesDTO) {
					dto.setCumpleTiempo(null);
					dto.setMesesParaCumplirTiempo(null);
				}
			}
			return ResponseEntity.ok(deportesDTO);
		} catch (Exception e) {
			logger.error("Error al obtener deportes del alumno {}: {}", id, e.getMessage(), e);
			return ResponseEntity.ok(java.util.Collections.emptyList());
		}
	}

	@GetMapping("/{alumnoId}/deportes/{deporte}/material-examen")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_USER') and @acceso.alumnoComoFamilia(#alumnoId)")
	public ResponseEntity<?> obtenerMaterialExamen(
			@PathVariable Long alumnoId,
			@PathVariable String deporte) {
		try {
			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte.toUpperCase(Locale.ROOT));
			MaterialExamenDTO material = materialExamenService.obtenerMaterialExamen(alumnoId, deporteEnum);
			return ResponseEntity.ok(material);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al obtener material de examen. Alumno: {}, deporte: {}", alumnoId, deporte, e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
					.body(Map.of("error", "Error al obtener material de examen"));
		}
	}

	@GetMapping("/{alumnoId}/deportes/{deporte}/material-examen/temario")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_USER') and @acceso.alumnoComoFamilia(#alumnoId)")
	public ResponseEntity<Resource> descargarTemarioMaterialExamen(
			@PathVariable Long alumnoId,
			@PathVariable String deporte,
			@RequestParam(name = "download", required = false, defaultValue = "false") boolean download,
			@RequestHeader HttpHeaders requestHeaders) {
		try {
			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte.toUpperCase(Locale.ROOT));
			MaterialExamenService.MaterialExamenArchivo temario = materialExamenService.obtenerTemario(alumnoId, deporteEnum);
			if (!esTemarioPermitido(temario.getMimeType())) {
				return ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE).build();
			}
			return RespuestaArchivoConRange.servir(temario, requestHeaders, download);
		} catch (NoSuchElementException e) {
			return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().build();
		} catch (Exception e) {
			logger.error("Error al descargar temario de material de examen. Alumno: {}, deporte: {}", alumnoId, deporte, e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
		}
	}

	@GetMapping("/{alumnoId}/deportes/{deporte}/material-examen/documentacion/{documentoFile}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_USER') and @acceso.alumnoComoFamilia(#alumnoId)")
	public ResponseEntity<Resource> descargarDocumentoMaterialExamen(
			@PathVariable Long alumnoId,
			@PathVariable String deporte,
			@PathVariable String documentoFile,
			@RequestParam(name = "download", required = false, defaultValue = "false") boolean download,
			@RequestHeader HttpHeaders requestHeaders) {
		try {
			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte.toUpperCase(Locale.ROOT));
			MaterialExamenService.MaterialExamenArchivo documento = materialExamenService
					.obtenerDocumento(alumnoId, deporteEnum, documentoFile);
			boolean forzarDownload = download || !esTemarioPermitido(documento.getMimeType());
			return RespuestaArchivoConRange.servir(documento, requestHeaders, forzarDownload);
		} catch (NoSuchElementException e) {
			return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().build();
		} catch (Exception e) {
			logger.error("Error al servir documento de material de examen. Alumno: {}, deporte: {}, documento: {}",
					alumnoId, deporte, documentoFile, e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
		}
	}

	@GetMapping("/{alumnoId}/deportes/{deporte}/material-examen/videos/{videoFile}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_USER') and @acceso.alumnoComoFamilia(#alumnoId)")
	public ResponseEntity<Resource> streamVideoMaterialExamen(
			@PathVariable Long alumnoId,
			@PathVariable String deporte,
			@PathVariable String videoFile,
			@RequestHeader HttpHeaders requestHeaders) {
		try {
			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte.toUpperCase(Locale.ROOT));
			MaterialExamenService.MaterialExamenArchivo video = materialExamenService.obtenerVideo(alumnoId, deporteEnum, videoFile);
			if (!esVideoPermitido(video.getMimeType())) {
				return ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE).build();
			}
			return construirRespuestaVideoConRange(video, requestHeaders);
		} catch (NoSuchElementException e) {
			return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().build();
		} catch (Exception e) {
			logger.error("Error al servir video de material de examen. Alumno: {}, deporte: {}, video: {}",
					alumnoId, deporte, videoFile, e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
		}
	}

	/**
	 * Agrega un deporte a un alumno
	 * POST /api/alumnos/{id}/deportes
	 * Body: { "deporte": "TAEKWONDO", "gradoInicial": "BLANCO", "fechaAlta": "2024-01-15", "fechaAltaInicial": "2024-01-15", "fechaGrado": "2024-01-15" }
	 */
	@PostMapping("/{id}/deportes")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> agregarDeporteAAlumno(@PathVariable Long id,
			@RequestBody Map<String, String> params) {
		try {
			String deporteStr = params.get("deporte");
			String gradoStr = params.get("gradoInicial");
			String fechaAltaStr = params.get("fechaAlta");
			String fechaAltaInicialStr = params.get("fechaAltaInicial");
			String fechaGradoStr = params.get("fechaGrado");

			if (deporteStr == null) {
				return ResponseEntity.badRequest().body("El deporte es requerido");
			}

			String deporte = catalogoDisciplinas.validarCodigo(deporteStr);
			String gradoInicial = gradoStr != null
					? progresionGrados.validarCodigoGrado(gradoStr)
					: null;

			// Parse dates if provided (format: YYYY-MM-DD)
			java.util.Date fechaAlta = null;
			java.util.Date fechaAltaInicial = null;
			java.util.Date fechaGrado = null;

			if (fechaAltaStr != null && !fechaAltaStr.isEmpty()) {
				try {
					fechaAlta = java.sql.Date.valueOf(fechaAltaStr);
				} catch (Exception e) {
					return ResponseEntity.badRequest().body("Formato de fecha de alta inválido. Use YYYY-MM-DD");
				}
			}

			if (fechaAltaInicialStr != null && !fechaAltaInicialStr.isEmpty()) {
				try {
					fechaAltaInicial = java.sql.Date.valueOf(fechaAltaInicialStr);
				} catch (Exception e) {
					return ResponseEntity.badRequest().body("Formato de fecha de alta inicial inválido. Use YYYY-MM-DD");
				}
			}

			if (fechaGradoStr != null && !fechaGradoStr.isEmpty()) {
				try {
					fechaGrado = java.sql.Date.valueOf(fechaGradoStr);
				} catch (Exception e) {
					return ResponseEntity.badRequest().body("Formato de fecha de grado inválido. Use YYYY-MM-DD");
				}
			}

			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService.agregarDeporteAAlumno(
					id,
					deporte,
					gradoInicial,
					fechaAlta,
					fechaAltaInicial,
					fechaGrado);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (AlumnoAnonimizadoException | ConcurrencyFailureException e) {
			// El 409 con su motivo lo da GlobalExceptionHandler.
			throw e;
		} catch (Exception e) {
			logger.error("Error al agregar deporte al alumno", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al agregar deporte");
		}
	}

	/**
	 * Elimina un deporte de un alumno
	 * DELETE /api/alumnos/{id}/deportes/{deporte}
	 */
	/**
	 * Desactiva un deporte de un alumno (soft delete - mantiene todos los datos)
	 */
	@PutMapping("/{id}/deportes/{deporte}/desactivar")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> desactivarDeporteDeAlumno(@PathVariable Long id, @PathVariable String deporte) {
		try {
			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);
			alumnoDeporteService.desactivarDeporteDeAlumno(id, deporteEnum);
			preinscripcionService.promocionarTodas();
			return ResponseEntity.ok().body("Deporte desactivado correctamente");
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al desactivar deporte del alumno", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al desactivar deporte");
		}
	}

	/**
	 * Activa un deporte de un alumno que estaba inactivo (preserva todos los datos)
	 */
	@PutMapping("/{id}/deportes/{deporte}/activar")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> activarDeporteDeAlumno(@PathVariable Long id, @PathVariable String deporte) {
		try {
			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);
			alumnoDeporteService.activarDeporteDeAlumno(id, deporteEnum);
			return ResponseEntity.ok().body("Deporte activado correctamente");
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (AlumnoAnonimizadoException | ConcurrencyFailureException e) {
			// El 409 con su motivo lo da GlobalExceptionHandler.
			throw e;
		} catch (Exception e) {
			logger.error("Error al activar deporte del alumno", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al activar deporte");
		}
	}

	/**
	 * Remueve completamente un deporte de un alumno (hard delete - eliminación física)
	 */
	/**
	 * Marca un deporte como principal para un alumno
	 * PUT /api/alumnos/{id}/deportes/{deporte}/principal
	 */
	@PutMapping("/{id}/deportes/{deporte}/principal")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> establecerDeportePrincipal(@PathVariable Long id, @PathVariable String deporte) {
		try {
			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);
			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.establecerDeportePrincipal(id, deporteEnum);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);
			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al establecer deporte principal", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al establecer deporte principal");
		}
	}

	/**
	 * Elimina una disciplina del alumno. Los errores van como texto, sin JSON: el panel pide la respuesta como texto y su
	 * diálogo pinta el cuerpo tal cual. 409: tiene un examen pagado, o alguien cambió algo a la vez; no se ha eliminado.
	 */
	@DeleteMapping("/{id}/deportes/{deporte}")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> removerDeporteDeAlumno(@PathVariable Long id, @PathVariable String deporte) {
		try {
			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);
			alumnoService.removerDeporteDeAlumno(id, deporteEnum);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (IllegalStateException e) {
			return ResponseEntity.status(HttpStatus.CONFLICT).body(e.getMessage());
		} catch (ConcurrencyFailureException e) {
			return ResponseEntity.status(HttpStatus.CONFLICT).body(GlobalExceptionHandler.MENSAJE_CONCURRENCIA);
		} catch (org.springframework.security.access.AccessDeniedException e) {
			return ResponseEntity.status(HttpStatus.FORBIDDEN).body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al remover deporte del alumno", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al remover deporte");
		}
		// La disciplina ya está eliminada y confirmada: si la promoción falla, no se puede responder que no se eliminó. La
		// siguiente promoción que se haga en la escuela recorre la lista de espera entera.
		try {
			preinscripcionService.promocionarTodas();
		} catch (RuntimeException e) {
			logger.error("Disciplina eliminada, pero no se pudo promocionar la lista de espera: alumnoId={}", id, e);
		}
		return ResponseEntity.noContent().build();
	}

	/**
	 * Actualiza el grado de un alumno en un deporte específico
	 * PUT /api/alumnos/{id}/deportes/{deporte}/grado
	 * Body: { "nuevoGrado": "AZUL" }
	 */
	@PutMapping("/{id}/deportes/{deporte}/grado")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarGradoPorDeporte(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, String> params) {
		try {
			String nuevoGradoStr = params.get("nuevoGrado");
			if (nuevoGradoStr == null) {
				return ResponseEntity.badRequest().body("El grado es requerido");
			}

			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);
			String nuevoGrado = progresionGrados.validarCodigoGrado(nuevoGradoStr);

			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoService.actualizarGradoPorDeporte(id, deporteEnum, nuevoGrado);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar grado por deporte", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar grado");
		}
	}

	/**
	 * Pasa de grado por recompensa en un deporte específico y asigna el producto correspondiente
	 * POST /api/alumnos/{id}/deportes/{deporte}/pase-recompensa
	 */
	@PostMapping("/{id}/deportes/{deporte}/pase-recompensa")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> pasarGradoPorRecompensa(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody(required = false) Map<String, Object> params) {
		try {
			boolean rojoBordado = params != null && Boolean.TRUE.equals(params.get("rojoBordado"));
			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);
			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoService.pasarGradoPorRecompensa(id,
					deporteEnum, rojoBordado);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);
			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (IllegalStateException e) {
			// Alumno eliminado anonimizando mientras se esperaba el bloqueo.
			return conflicto(e.getMessage());
		} catch (ConcurrencyFailureException e) {
			return conflicto(GlobalExceptionHandler.MENSAJE_CONCURRENCIA);
		} catch (Exception e) {
			logger.error("Error al pasar de grado por recompensa", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al pasar de grado por recompensa");
		}
	}

	/**
	 * Pasa de grado con derecho de examen (no recompensa) y asigna el producto correspondiente
	 * POST /api/alumnos/{id}/deportes/{deporte}/pase-examen
	 */
	@PostMapping("/{id}/deportes/{deporte}/pase-examen")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> pasarGradoConDerechoExamen(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody(required = false) Map<String, Object> params) {
		try {
			boolean rojoBordado = params != null && Boolean.TRUE.equals(params.get("rojoBordado"));
			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);
			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoService.pasarGradoConDerechoExamen(id,
					deporteEnum, rojoBordado);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);
			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (IllegalStateException e) {
			// Alumno eliminado anonimizando mientras se esperaba el bloqueo.
			return conflicto(e.getMessage());
		} catch (ConcurrencyFailureException e) {
			return conflicto(GlobalExceptionHandler.MENSAJE_CONCURRENCIA);
		} catch (Exception e) {
			logger.error("Error al pasar de grado con derecho de examen", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al pasar de grado con derecho de examen");
		}
	}

	/**
	 * Actualiza el estado de aptoParaExamen para un deporte específico
	 * PUT /api/alumnos/{id}/deportes/{deporte}/apto-examen
	 * Body: { "aptoParaExamen": true }
	 */
	@PutMapping("/{id}/deportes/{deporte}/apto-examen")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarAptoParaExamen(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, Boolean> params) {
		try {
			Boolean aptoParaExamen = params.get("aptoParaExamen");
			if (aptoParaExamen == null) {
				return ResponseEntity.badRequest().body("El campo aptoParaExamen es requerido");
			}

			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);
			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarAptoParaExamen(id, deporteEnum, aptoParaExamen);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar apto para examen", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar apto para examen");
		}
	}

	/**
	 * Actualiza la fecha de grado para un deporte específico
	 * PUT /api/alumnos/{id}/deportes/{deporte}/fecha-grado
	 * Body: { "fechaGrado": "2025-01-15" }
	 */
	@PutMapping("/{id}/deportes/{deporte}/fecha-grado")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarFechaGrado(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, String> params) {
		try {
			String fechaGradoStr = params.get("fechaGrado");
			if (fechaGradoStr == null) {
				return ResponseEntity.badRequest().body("La fecha de grado es requerida");
			}

			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);
			java.util.Date fechaGrado = java.sql.Date.valueOf(fechaGradoStr);

			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarFechaGrado(id, deporteEnum, fechaGrado);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar fecha de grado", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar fecha de grado");
		}
	}

	/**
	 * Actualiza la fecha de alta per-sport
	 * PUT /api/alumnos/{id}/deportes/{deporte}/fecha-alta
	 * Body: { "fechaAlta": "2025-01-15" } o { "fechaAlta": null }
	 */
	@PutMapping("/{id}/deportes/{deporte}/fecha-alta")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarFechaAltaDeporte(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, String> params) {
		try {
			if (!params.containsKey("fechaAlta")) {
				return ResponseEntity.badRequest().body("El campo fechaAlta es requerido");
			}

			String fechaAltaStr = params.get("fechaAlta");
			java.util.Date fechaAlta = null;
			if (fechaAltaStr != null && !fechaAltaStr.isBlank()) {
				fechaAlta = java.sql.Date.valueOf(fechaAltaStr);
			}

			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);
			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarFechaAlta(id, deporteEnum, fechaAlta);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar fecha de alta", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar fecha de alta");
		}
	}

	/**
	 * Actualiza la fecha de baja per-sport
	 * PUT /api/alumnos/{id}/deportes/{deporte}/fecha-baja
	 * Body: { "fechaBaja": "2025-01-15" }
	 */
	@PutMapping("/{id}/deportes/{deporte}/fecha-baja")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarFechaBajaDeporte(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, String> params) {
		try {
			if (!params.containsKey("fechaBaja")) {
				return ResponseEntity.badRequest().body("El campo fechaBaja es requerido");
			}

			String fechaBajaStr = params.get("fechaBaja");
			java.util.Date fechaBaja = null;
			if (fechaBajaStr != null && !fechaBajaStr.isBlank()) {
				fechaBaja = java.sql.Date.valueOf(fechaBajaStr);
			}

			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);
			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarFechaBaja(id, deporteEnum, fechaBaja);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar fecha de baja", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar fecha de baja");
		}
	}

	/**
	 * Actualiza la fecha de alta inicial per-sport
	 * PUT /api/alumnos/{id}/deportes/{deporte}/fecha-alta-inicial
	 * Body: { "fechaAltaInicial": "2020-01-15" }
	 */
	@PutMapping("/{id}/deportes/{deporte}/fecha-alta-inicial")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarFechaAltaInicialDeporte(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, String> params) {
		try {
			String fechaStr = params.get("fechaAltaInicial");
			if (fechaStr == null) {
				return ResponseEntity.badRequest().body("La fecha de alta inicial es requerida");
			}

			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);
			java.util.Date fechaAltaInicial = java.sql.Date.valueOf(fechaStr);

			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarFechaAltaInicial(id, deporteEnum, fechaAltaInicial);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar fecha de alta inicial", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar fecha de alta inicial");
		}
	}

	/**
	 * Actualiza el tipo de tarifa per-sport
	 * PUT /api/alumnos/{id}/deportes/{deporte}/tipo-tarifa
	 * Body: { "tipoTarifa": "INFANTIL" }
	 */
	@PutMapping("/{id}/deportes/{deporte}/tipo-tarifa")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarTipoTarifa(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, String> params) {
		try {
			String tipoTarifaStr = params.get("tipoTarifa");
			if (tipoTarifaStr == null) {
				return ResponseEntity.badRequest().body("El tipo de tarifa es requerido");
			}

			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);

			// Código de la tarifa de la organización (los de TipoTarifa en Taemoi)
			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarTarifa(id, deporteEnum, tipoTarifaStr);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar tipo de tarifa", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar tipo de tarifa");
		}
	}

	/**
	 * Actualiza la cuantía de tarifa per-sport
	 * PUT /api/alumnos/{id}/deportes/{deporte}/cuantia-tarifa
	 * Body: { "cuantiaTarifa": 45.00 }
	 */
	@PutMapping("/{id}/deportes/{deporte}/cuantia-tarifa")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarCuantiaTarifa(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, Object> params) {
		try {
			Object cuantiaObj = params.get("cuantiaTarifa");
			if (cuantiaObj == null) {
				return ResponseEntity.badRequest().body("La cuantía de tarifa es requerida");
			}

			Double cuantiaTarifa = Double.valueOf(cuantiaObj.toString());
			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);

			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarCuantiaTarifa(id, deporteEnum, cuantiaTarifa);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (com.taemoi.project.exceptions.PrecioNoValidoException e) {
			// Decisión 297 (ronda 3): cuantía no válida → 400 con {mensaje} (los demás argumentos, como antes).
			return ResponseEntity.badRequest().body(Map.of("mensaje", e.getMessage()));
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar cuantía de tarifa", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar cuantía de tarifa");
		}
	}

	/**
	 * Actualiza el rol familiar per-sport
	 * PUT /api/alumnos/{id}/deportes/{deporte}/rol-familiar
	 * Body: { "rolFamiliar": "PADRE" }
	 */
	@PutMapping("/{id}/deportes/{deporte}/rol-familiar")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarRolFamiliar(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, String> params) {
		try {
			String rolFamiliar = params.get("rolFamiliar");
			if (rolFamiliar == null) {
				return ResponseEntity.badRequest().body("El rol familiar es requerido");
			}

			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);

			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarRolFamiliar(id, deporteEnum, rolFamiliar);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar rol familiar", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar rol familiar");
		}
	}

	/**
	 * Actualiza el grupo familiar per-sport
	 * PUT /api/alumnos/{id}/deportes/{deporte}/grupo-familiar
	 * Body: { "grupoFamiliar": "Familia Garcia" }
	 */
	@PutMapping("/{id}/deportes/{deporte}/grupo-familiar")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarGrupoFamiliar(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, String> params) {
		try {
			String grupoFamiliar = params.get("grupoFamiliar");
			if (grupoFamiliar == null) {
				return ResponseEntity.badRequest().body("El grupo familiar es requerido");
			}

			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);

			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarGrupoFamiliar(id, deporteEnum, grupoFamiliar);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar grupo familiar", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar grupo familiar");
		}
	}

	/**
	 * Actualiza si tiene licencia per-sport
	 * PUT /api/alumnos/{id}/deportes/{deporte}/tiene-licencia
	 * Body: { "tieneLicencia": true }
	 */
	@PutMapping("/{id}/deportes/{deporte}/tiene-licencia")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarTieneLicencia(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, Boolean> params) {
		try {
			Boolean tieneLicencia = params.get("tieneLicencia");
			if (tieneLicencia == null) {
				return ResponseEntity.badRequest().body("El campo tieneLicencia es requerido");
			}

			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);

			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarTieneLicencia(id, deporteEnum, tieneLicencia);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar tiene licencia", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar tiene licencia");
		}
	}

	/**
	 * Actualiza el número de licencia per-sport
	 * PUT /api/alumnos/{id}/deportes/{deporte}/numero-licencia
	 * Body: { "numeroLicencia": 12345 }
	 */
	@PutMapping("/{id}/deportes/{deporte}/numero-licencia")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarNumeroLicencia(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, Object> params) {
		try {
			Object numeroObj = params.get("numeroLicencia");
			if (numeroObj == null) {
				return ResponseEntity.badRequest().body("El número de licencia es requerido");
			}

			Integer numeroLicencia = Integer.valueOf(numeroObj.toString());
			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);

			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarNumeroLicencia(id, deporteEnum, numeroLicencia);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar número de licencia", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar número de licencia");
		}
	}

	/**
	 * Actualiza la fecha de licencia per-sport
	 * PUT /api/alumnos/{id}/deportes/{deporte}/fecha-licencia
	 * Body: { "fechaLicencia": "2025-01-15" }
	 */
	@PutMapping("/{id}/deportes/{deporte}/fecha-licencia")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarFechaLicencia(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, String> params) {
		try {
			String fechaStr = params.get("fechaLicencia");
			if (fechaStr == null) {
				return ResponseEntity.badRequest().body("La fecha de licencia es requerida");
			}

			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);
			java.util.Date fechaLicencia = java.sql.Date.valueOf(fechaStr);

			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarFechaLicencia(id, deporteEnum, fechaLicencia);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar fecha de licencia", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar fecha de licencia");
		}
	}

	/**
	 * Actualiza si es competidor per-sport
	 * PUT /api/alumnos/{id}/deportes/{deporte}/competidor
	 * Body: { "competidor": true }
	 */
	@PutMapping("/{id}/deportes/{deporte}/competidor")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarCompetidor(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, Boolean> params) {
		try {
			Boolean competidor = params.get("competidor");
			if (competidor == null) {
				return ResponseEntity.badRequest().body("El campo competidor es requerido");
			}

			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);

			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarCompetidor(id, deporteEnum, competidor);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar competidor", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar competidor");
		}
	}

	/**
	 * Actualiza el peso per-sport
	 * PUT /api/alumnos/{id}/deportes/{deporte}/peso
	 * Body: { "peso": 65.5 }
	 */
	@PutMapping("/{id}/deportes/{deporte}/peso")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarPeso(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, Object> params) {
		try {
			Object pesoObj = params.get("peso");
			if (pesoObj == null) {
				return ResponseEntity.badRequest().body("El peso es requerido");
			}

			Double peso = Double.valueOf(pesoObj.toString());
			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);

			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarPeso(id, deporteEnum, peso);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar peso", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar peso");
		}
	}

	/**
	 * Actualiza la fecha de peso per-sport
	 * PUT /api/alumnos/{id}/deportes/{deporte}/fecha-peso
	 * Body: { "fechaPeso": "2025-01-15" }
	 */
	@PutMapping("/{id}/deportes/{deporte}/fecha-peso")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarFechaPeso(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, String> params) {
		try {
			String fechaStr = params.get("fechaPeso");
			if (fechaStr == null) {
				return ResponseEntity.badRequest().body("La fecha de peso es requerida");
			}

			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);
			java.util.Date fechaPeso = java.sql.Date.valueOf(fechaStr);

			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarFechaPeso(id, deporteEnum, fechaPeso);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar fecha de peso", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar fecha de peso");
		}
	}

	/**
	 * Actualiza la categoría del alumno para un deporte específico
	 * PUT /api/alumnos/{id}/deportes/{deporte}/categoria
	 * Body: { "categoria": "INFANTIL" }
	 */
	@PutMapping("/{id}/deportes/{deporte}/categoria")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarCategoria(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, String> params) {
		try {
			String categoriaNombre = params.get("categoria");
			if (categoriaNombre == null || categoriaNombre.isEmpty()) {
				return ResponseEntity.badRequest().body("La categoría es requerida");
			}

			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);

			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarCategoria(id, deporteEnum, categoriaNombre);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar categoría", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar categoría");
		}
	}

	/**
	 * Actualiza la fecha de alta como competidor per-sport
	 * PUT /api/alumnos/{id}/deportes/{deporte}/fecha-alta-competicion
	 * Body: { "fechaAltaCompeticion": "2025-01-15" }
	 */
	@PutMapping("/{id}/deportes/{deporte}/fecha-alta-competicion")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarFechaAltaCompeticion(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, String> params) {
		try {
			String fechaStr = params.get("fechaAltaCompeticion");
			if (fechaStr == null) {
				return ResponseEntity.badRequest().body("La fecha de alta competición es requerida");
			}

			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);
			java.util.Date fechaAltaCompeticion = java.sql.Date.valueOf(fechaStr);

			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarFechaAltaCompeticion(id, deporteEnum, fechaAltaCompeticion);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar fecha de alta competición", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar fecha de alta competición");
		}
	}

	/**
	 * Actualiza la fecha de alta inicial como competidor per-sport
	 * PUT /api/alumnos/{id}/deportes/{deporte}/fecha-alta-competidor-inicial
	 * Body: { "fechaAltaCompetidorInicial": "2025-01-15" }
	 */
	@PutMapping("/{id}/deportes/{deporte}/fecha-alta-competidor-inicial")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarFechaAltaCompetidorInicial(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, String> params) {
		try {
			String fechaStr = params.get("fechaAltaCompetidorInicial");
			if (fechaStr == null) {
				return ResponseEntity.badRequest().body("La fecha de alta inicial competidor es requerida");
			}

			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);
			java.util.Date fechaAltaCompetidorInicial = java.sql.Date.valueOf(fechaStr);

			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarFechaAltaCompetidorInicial(id, deporteEnum, fechaAltaCompetidorInicial);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar fecha de alta inicial competidor", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar fecha de alta inicial competidor");
		}
	}

	/**
	 * Actualiza todos los datos de competidor en una sola transacción.
	 * Evita condiciones de carrera cuando se actualizan múltiples campos.
	 * PUT /api/alumnos/{id}/deportes/{deporte}/datos-competidor
	 * Body: { "competidor": true, "fechaAltaCompeticion": "2025-01-15", ... }
	 */
	@PutMapping("/{id}/deportes/{deporte}/datos-competidor")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarDatosCompetidor(@PathVariable Long id, @PathVariable String deporte,
			@RequestBody Map<String, Object> params) {
		try {
			String deporteEnum = catalogoDisciplinas.validarCodigo(deporte);

			// Parse optional fields
			Boolean competidor = params.containsKey("competidor") ? (Boolean) params.get("competidor") : null;

			java.util.Date fechaAltaCompeticion = null;
			if (params.get("fechaAltaCompeticion") != null && !params.get("fechaAltaCompeticion").toString().isEmpty()) {
				fechaAltaCompeticion = java.sql.Date.valueOf(params.get("fechaAltaCompeticion").toString());
			}

			java.util.Date fechaAltaCompetidorInicial = null;
			if (params.get("fechaAltaCompetidorInicial") != null && !params.get("fechaAltaCompetidorInicial").toString().isEmpty()) {
				fechaAltaCompetidorInicial = java.sql.Date.valueOf(params.get("fechaAltaCompetidorInicial").toString());
			}

			String categoriaNombre = params.get("categoria") != null ? params.get("categoria").toString() : null;

			Double peso = null;
			if (params.get("peso") != null) {
				peso = Double.valueOf(params.get("peso").toString());
			}

			java.util.Date fechaPeso = null;
			if (params.get("fechaPeso") != null && !params.get("fechaPeso").toString().isEmpty()) {
				fechaPeso = java.sql.Date.valueOf(params.get("fechaPeso").toString());
			}

			com.taemoi.project.entities.AlumnoDeporte alumnoDeporte = alumnoDeporteService
					.actualizarDatosCompetidor(id, deporteEnum, competidor, fechaAltaCompeticion,
							fechaAltaCompetidorInicial, categoriaNombre, peso, fechaPeso);
			com.taemoi.project.dtos.AlumnoDeporteDTO dto = com.taemoi.project.dtos.AlumnoDeporteDTO
					.deAlumnoDeporte(alumnoDeporte);

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body(e.getMessage());
		} catch (Exception e) {
			logger.error("Error al actualizar datos de competidor", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar datos de competidor");
		}
	}

	/**
	 * Actualiza la fecha de alta inicial del alumno (GENERAL - all sports)
	 * Esta fecha afecta el cálculo de antigüedad para todos los deportes
	 * PUT /api/alumnos/{id}/fecha-alta-inicial
	 * Body: { "fechaAltaInicial": "2020-01-15" }
	 */
	@PutMapping("/{id}/fecha-alta-inicial")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'EDITAR')")
	public ResponseEntity<?> actualizarFechaAltaInicial(@PathVariable @NonNull Long id,
			@RequestBody Map<String, String> body) {
		try {
			String fechaStr = body.get("fechaAltaInicial");
			if (fechaStr == null || fechaStr.isEmpty()) {
				return ResponseEntity.badRequest().body("La fecha de alta inicial es requerida");
			}

			java.util.Date nuevaFecha = java.sql.Date.valueOf(fechaStr);

			com.taemoi.project.entities.Alumno alumnoActualizado = alumnoService.actualizarFechaAltaInicial(id, nuevaFecha);
			com.taemoi.project.dtos.AlumnoDTO dto =
					aplicarUrlImagenPublica(com.taemoi.project.dtos.AlumnoDTO.deAlumno(alumnoActualizado));

			return ResponseEntity.ok(dto);
		} catch (IllegalArgumentException e) {
			return ResponseEntity.badRequest().body("Formato de fecha inválido. Use YYYY-MM-DD");
		} catch (com.taemoi.project.exceptions.alumno.AlumnoNoEncontradoException e) {
			return ResponseEntity.notFound().build();
		} catch (AlumnoAnonimizadoException | ConcurrencyFailureException e) {
			// El 409 con su motivo lo da GlobalExceptionHandler.
			throw e;
		} catch (Exception e) {
			logger.error("Error al actualizar fecha de alta inicial", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Error al actualizar fecha de alta inicial");
		}
	}

	/**
	 * Obtiene un alumno con todos sus deportes (respuesta completa)
	 * GET /api/alumnos/{id}/completo
	 */
	@GetMapping("/{id}/completo")
	@PreAuthorize("hasAnyAuthority('ROLE_ADMIN','ROLE_MANAGER','ROLE_RESPONSABLE_SEDE') and @acceso.alumnoEnSede(#id,'LEER')")
	public ResponseEntity<com.taemoi.project.dtos.response.AlumnoConDeportesDTO> obtenerAlumnoCompleto(@PathVariable Long id) {
		try {
			Alumno alumno = alumnoService.obtenerAlumnoPorId(id)
					.orElseThrow(() -> new AlumnoNoEncontradoException("Alumno no encontrado con ID: " + id));
			com.taemoi.project.dtos.response.AlumnoConDeportesDTO dto =
					aplicarUrlImagenPublica(com.taemoi.project.dtos.response.AlumnoConDeportesDTO.deAlumno(alumno));
			return ResponseEntity.ok(dto);
		} catch (AlumnoNoEncontradoException e) {
			return ResponseEntity.notFound().build();
		} catch (Exception e) {
			logger.error("Error al obtener alumno completo", e);
			return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
		}
	}

	private AlumnoDTO aplicarUrlImagenPublica(AlumnoDTO dto) {
		if (dto == null || dto.getId() == null || dto.getFotoAlumno() == null) {
			return dto;
		}
		dto.getFotoAlumno().setUrl(urlFotoPublica(dto.getId()));
		return dto;
	}

	/** Base de la petición: el origen del Host de otra escuela; en moiskimdo.es, {@code app.base.url} como siempre. */
	private String urlFotoPublica(Long alumnoId) {
		return HostDeLaPeticion.baseArchivosPeticion(baseUrl) + "/api/alumnos/" + alumnoId + "/imagen";
	}

	private com.taemoi.project.dtos.response.AlumnoConDeportesDTO aplicarUrlImagenPublica(
			com.taemoi.project.dtos.response.AlumnoConDeportesDTO dto) {
		if (dto == null || dto.getId() == null || dto.getFotoAlumno() == null) {
			return dto;
		}
		dto.getFotoAlumno().setUrl(urlFotoPublica(dto.getId()));
		return dto;
	}

	private ResponseEntity<Resource> construirRespuestaArchivoInline(
			MaterialExamenService.MaterialExamenArchivo archivo) throws IOException {
		return construirRespuestaArchivoConDisposition(archivo, false);
	}

	private ResponseEntity<Resource> construirRespuestaArchivoAttachment(
			MaterialExamenService.MaterialExamenArchivo archivo) throws IOException {
		return construirRespuestaArchivoConDisposition(archivo, true);
	}

	private ResponseEntity<Resource> construirRespuestaArchivoConDisposition(
			MaterialExamenService.MaterialExamenArchivo archivo,
			boolean download) throws IOException {
		MediaType mediaType = RespuestaArchivoConRange.tipoSeguro(archivo.getMimeType());
		InputStreamResource resource = new InputStreamResource(Files.newInputStream(archivo.getPath()));
		String disposition = RespuestaArchivoConRange.dispositionSegura(download, archivo.getFileName());

		return ResponseEntity.ok()
				.contentType(mediaType)
				.contentLength(archivo.getSize())
				.header(HttpHeaders.CONTENT_DISPOSITION, disposition)
				.body(resource);
	}

	private ResponseEntity<Resource> construirRespuestaVideoConRange(
			MaterialExamenService.MaterialExamenArchivo archivo,
			HttpHeaders requestHeaders) throws IOException {
		return RespuestaArchivoConRange.servir(archivo, requestHeaders, false);
	}

	private boolean esTemarioPermitido(String mimeType) {
		return mimeType != null && mimeType.toLowerCase(Locale.ROOT).startsWith("application/pdf");
	}

	private boolean esVideoPermitido(String mimeType) {
		if (mimeType == null) {
			return false;
		}
		String normalized = mimeType.toLowerCase(Locale.ROOT);
		return normalized.equals("video/mp4")
				|| normalized.equals("video/webm")
				|| normalized.equals("video/quicktime");
	}

	/**
	 * Código de disciplina recibido como parámetro de consulta: 400 sin cuerpo propio si la escuela no lo
	 * tiene (lo que daba Spring al convertir el antiguo enum {@code Deporte}).
	 */
	private String deporteDeParametro(String valor) {
		try {
			return catalogoDisciplinas.validarCodigo(valor);
		} catch (IllegalArgumentException | NullPointerException e) {
			throw new org.springframework.web.server.ResponseStatusException(HttpStatus.BAD_REQUEST);
		}
	}
}
