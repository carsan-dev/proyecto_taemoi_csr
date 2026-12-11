package com.taemoi.project.plataforma;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import org.springframework.data.domain.Page;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.fasterxml.jackson.databind.JsonNode;
import com.taemoi.project.marca.MarcaPanelService;
import com.taemoi.project.marca.ReglaContraste;
import com.taemoi.project.plataforma.importacion.HojaRevisada;
import com.taemoi.project.plataforma.importacion.ImportacionAlumnosService;
import com.taemoi.project.plataforma.importacion.ImportacionFallidaException;
import com.taemoi.project.plataforma.importacion.InformeImportacion;
import com.taemoi.project.web.EstadoWebDTO;
import com.taemoi.project.web.PublicacionWebService;
import com.taemoi.project.web.TemasWeb;

/**
 * Configuración y consultas de plataforma (todas las escuelas). Protegido dos veces con la misma autoridad: la
 * regla de {@code /api/plataforma/**} de {@code SecurityConfiguration} y {@code @PreAuthorize} aquí.
 */
@RestController
@RequestMapping("/api/plataforma")
@PreAuthorize("hasAuthority('ROLE_ADMIN_PLATAFORMA')")
public class PlataformaController {

	private final ErroresPlataformaService errores;
	private final LogoEscuelaService logos;
	private final MarcaPanelService marcas;
	private final AltaEscuelaService altas;
	private final PublicacionWebService webs;
	private final ImportacionAlumnosService importacion;
	private final AccesoEscuelaService accesos;

	public PlataformaController(ErroresPlataformaService errores, LogoEscuelaService logos, MarcaPanelService marcas,
			AltaEscuelaService altas, PublicacionWebService webs, ImportacionAlumnosService importacion,
			AccesoEscuelaService accesos) {
		this.errores = errores;
		this.logos = logos;
		this.marcas = marcas;
		this.altas = altas;
		this.webs = webs;
		this.importacion = importacion;
		this.accesos = accesos;
	}

	/** Mensaje del 400 de {@code PUT …/marca} sin la clave {@code colorPrimario}. */
	static final String FALTA_COLOR = "Falta colorPrimario: un color #RRGGBB, o null para quitarlo.";

	/** Mensaje del 400 de un cuerpo que no se puede leer (el mismo texto que {@code MiembroController}). */
	static final String CUERPO_NO_VALIDO = "El cuerpo de la petición no es válido.";

	/** Errores técnicos (4xx/5xx o sin sesión) de todas las escuelas, del más reciente al más antiguo. */
	@GetMapping("/errores")
	public ResponseEntity<Page<ErrorPlataformaDTO>> obtenerErrores(
			@RequestParam(required = false) Long organizacionId,
			@RequestParam(required = false) String estado,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate desde,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate hasta,
			@RequestParam(defaultValue = "1") Integer page,
			@RequestParam(defaultValue = "25") Integer size) {
		return ResponseEntity.ok(errores.buscar(organizacionId, estado, desde, hasta, page, size));
	}

	/**
	 * Todas las escuelas ordenadas por nombre (id, nombre, tieneLogo, marcaHeredada, colorPrimario): el filtro de
	 * escuela de la pantalla de errores y la lista de la pantalla del logo (E7-7b). Desde «Darme acceso», también
	 * {@code soyPropietario}: si la cuenta de la sesión tiene una membresía PROPIETARIO activa en esa escuela.
	 */
	@GetMapping("/escuelas")
	public ResponseEntity<List<EscuelaListadoPlataformaDTO>> obtenerEscuelas() {
		return ResponseEntity.ok(accesos.escuelasDeLaSesion());
	}

	/**
	 * Fase 4, pieza «Darme acceso»: el superadmin se da una membresía PROPIETARIO activa en la escuela (la crea, o
	 * reactiva la que tenía inactiva; con la activa, nada cambia), para entrar después con {@code POST
	 * /api/auth/organizacion}. Sin cuerpo. 200 con {@code organizacionId}, {@code nombre} y {@code rol}; 404 si la
	 * escuela no existe. Se registra en la escuela DESTINO. Es una membresía normal: otro propietario se la puede quitar.
	 */
	@PostMapping("/escuelas/{organizacionId}/acceso")
	public ResponseEntity<AccesoEscuelaDTO> darmeAcceso(@PathVariable Long organizacionId) {
		return ResponseEntity.ok(accesos.darAcceso(organizacionId));
	}

	/**
	 * Fase 4, pieza F4-2 (decisiones 390, 392 y 444): da de alta una escuela con su primera sede, su propietario
	 * (invitación, o solo el rol si el email ya tiene cuenta) y el catálogo de las disciplinas elegidas copiado de la
	 * plantilla, con las tarifas desactivadas. 201 con {@code id}, {@code nombre} e {@code invitacionEnviadaA} (null sin
	 * invitación); 400 datos que no valen o disciplina fuera de la plantilla; 409 nombre repetido. Todo o nada.
	 */
	@PostMapping("/escuelas")
	public ResponseEntity<AltaEscuelaDTO> crearEscuela(@RequestBody(required = false) AltaEscuelaRequest solicitud) {
		return ResponseEntity.status(HttpStatus.CREATED).body(altas.crear(solicitud));
	}

	/** Pieza F4-2: las disciplinas de la plantilla para el alta, en el orden del catálogo, con lo que copia cada una. */
	@GetMapping("/plantilla/disciplinas")
	public ResponseEntity<List<DisciplinaPlantillaDTO>> obtenerDisciplinasDeLaPlantilla() {
		return ResponseEntity.ok(altas.disciplinasDeLaPlantilla());
	}

	/**
	 * Pieza E7-7a (decisión 212): sube o sustituye el logo de una escuela (campo multipart {@code archivo}: PNG, JPG o
	 * SVG de hasta 1 MB, validado por contenido). 200 con la escuela; 400 si el fichero no vale; 404 si la escuela no
	 * existe. También la escuela con la marca heredada (Moiskimdo, E7-8): solo cambia el logo de sus documentos.
	 */
	@PutMapping(value = "/escuelas/{organizacionId}/logo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	public ResponseEntity<EscuelaPlataformaDTO> subirLogo(@PathVariable Long organizacionId,
			@RequestParam("archivo") MultipartFile archivo) {
		return ResponseEntity.ok(logos.subir(organizacionId, archivo));
	}

	/** Quita el logo de una escuela (sale solo con su nombre; Moiskimdo, con el de siempre). 200 con la escuela; 404. */
	@DeleteMapping("/escuelas/{organizacionId}/logo")
	public ResponseEntity<EscuelaPlataformaDTO> quitarLogo(@PathVariable Long organizacionId) {
		return ResponseEntity.ok(logos.quitar(organizacionId));
	}

	/**
	 * El logo subido (PNG) para previsualizarlo; Moiskimdo sin logo subido, su logo de siempre (E7-8); 404 (JSON con
	 * {@code mensaje}) si la escuela no existe o no tiene logo.
	 * Sin {@code produces}: así el error sale como JSON aunque la petición acepte solo imágenes.
	 */
	@GetMapping("/escuelas/{organizacionId}/logo")
	public ResponseEntity<byte[]> obtenerLogo(@PathVariable Long organizacionId) {
		return ResponseEntity.ok().contentType(MediaType.IMAGE_PNG).cacheControl(CacheControl.noStore())
				.body(logos.logo(organizacionId));
	}

	/**
	 * Pieza 8b-T (decisiones 135, 136, 212 y 257): guarda ({@code #RRGGBB}) o quita ({@code null}) el color de la
	 * marca de una escuela. 200 con la escuela y el tema calculado; 400 si el formato no vale; 404 si la escuela no
	 * existe. Se registra en la escuela DESTINO, sin el valor del color. La clave {@code colorPrimario} es obligatoria
	 * (con {@code null} explícito para quitar): sin ella ({@code {}}, otra clave o sin cuerpo), 400 y nada cambia.
	 */
	@PutMapping("/escuelas/{organizacionId}/marca")
	public ResponseEntity<EscuelaPlataformaConTemaDTO> cambiarMarca(@PathVariable Long organizacionId,
			@RequestBody(required = false) JsonNode cuerpo) {
		return ResponseEntity.ok(marcas.cambiarColor(organizacionId, colorPrimario(cuerpo)));
	}

	/**
	 * Pieza W3 de la web por plantilla: estado de la web de una escuela (tema publicado, si está publicada, cuándo y los
	 * temas disponibles). 404 si la escuela no existe; 409 si tiene su web propia (Moiskimdo).
	 */
	@GetMapping("/escuelas/{organizacionId}/web")
	public ResponseEntity<EstadoWebDTO> obtenerWeb(@PathVariable Long organizacionId) {
		return ResponseEntity.ok(webs.estado(organizacionId));
	}

	/**
	 * Pieza W3: publica la web de una escuela con el tema del cuerpo ({@code {"tema": "chandal"}}), como su
	 * propietario. Se registra en la escuela DESTINO. 200 con el estado; 400 tema que no vale; 404 escuela que no
	 * existe; 409 Moiskimdo o publicación a la vez.
	 */
	@PutMapping("/escuelas/{organizacionId}/web/publicacion")
	public ResponseEntity<EstadoWebDTO> publicarWeb(@PathVariable Long organizacionId,
			@RequestBody(required = false) JsonNode cuerpo) {
		return ResponseEntity.ok(webs.publicar(organizacionId, TemasWeb.temaDe(cuerpo),
				"/api/plataforma/escuelas/" + organizacionId + "/web/publicacion"));
	}

	/**
	 * Fase 4, pieza I1 (d556, d558): ensayo de la carga inicial de alumnos de una escuela a partir de la hoja maestra
	 * (multipart {@code file}, {@code .xlsx}). 200 con el informe; no deja nada escrito. {@code disciplina}: código; sin
	 * él, la única de la escuela. 400 fichero que no es la hoja o disciplina que no vale; 404 escuela que no existe.
	 */
	@PostMapping(value = "/escuelas/{organizacionId}/importacion/alumnos/ensayo",
			consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	public ResponseEntity<InformeImportacion> ensayarImportacionAlumnos(@PathVariable Long organizacionId,
			@RequestParam(value = "file", required = false) MultipartFile file,
			@RequestParam(value = "disciplina", required = false) String disciplina) {
		return ResponseEntity.ok(importacion.ensayar(organizacionId, file, disciplina));
	}

	/**
	 * Pieza I1: carga, todo o nada. 200 con el informe si carga; 422 con el informe y NADA escrito si alguna fila tiene
	 * errores. Mismos 400 y 404 que el ensayo.
	 */
	@PostMapping(value = "/escuelas/{organizacionId}/importacion/alumnos/carga",
			consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	public ResponseEntity<InformeImportacion> cargarAlumnos(@PathVariable Long organizacionId,
			@RequestParam(value = "file", required = false) MultipartFile file,
			@RequestParam(value = "disciplina", required = false) String disciplina) {
		ImportacionAlumnosService.ResultadoCarga resultado = importacion.cargar(organizacionId, file, disciplina);
		return ResponseEntity.status(resultado.rechazada() ? HttpStatus.UNPROCESSABLE_ENTITY : HttpStatus.OK)
				.body(resultado.informe());
	}

	/**
	 * Pieza I1 (d558.6): la misma hoja subida con la columna {@code revisar} rellena y las celdas con error en rojo, como
	 * descarga ({@code <original>-revisar.xlsx}). No guarda nada. Mismos 400 y 404 que el ensayo (en JSON: sin
	 * {@code produces}).
	 */
	@PostMapping(value = "/escuelas/{organizacionId}/importacion/alumnos/hoja-con-errores",
			consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	public ResponseEntity<byte[]> hojaConErroresDeAlumnos(@PathVariable Long organizacionId,
			@RequestParam(value = "file", required = false) MultipartFile file,
			@RequestParam(value = "disciplina", required = false) String disciplina) {
		HojaRevisada hoja = importacion.hojaConErrores(organizacionId, file, disciplina);
		return ResponseEntity.ok().contentType(MediaType.parseMediaType(HojaRevisada.TIPO))
				.header(HttpHeaders.CONTENT_DISPOSITION,
						ContentDisposition.attachment().filename(hoja.nombre(), java.nio.charset.StandardCharsets.UTF_8)
								.build().toString())
				.cacheControl(CacheControl.noStore()).body(hoja.contenido());
	}

	/**
	 * El valor de {@code colorPrimario}: texto o {@code null} explícito.
	 *
	 * @throws IllegalArgumentException (400) sin la clave, o con un valor que no es texto ni {@code null}
	 */
	static String colorPrimario(JsonNode cuerpo) {
		if (cuerpo == null || !cuerpo.isObject() || !cuerpo.has("colorPrimario")) {
			throw new IllegalArgumentException(FALTA_COLOR);
		}
		JsonNode valor = cuerpo.get("colorPrimario");
		if (valor.isNull()) {
			return null;
		}
		if (!valor.isTextual()) {
			throw new IllegalArgumentException(ReglaContraste.MENSAJE_FORMATO);
		}
		return valor.asText();
	}

	/**
	 * Cuerpo que no se puede leer (JSON malformado o con otra forma, p. ej. {@code {"sede": []}} en el alta): 400 con
	 * {@code {"mensaje"}}, en cualquier endpoint de este controlador, como {@code MiembroController}. Atendido aquí,
	 * Spring no apunta en el log el error de Jackson, que cita el texto del cuerpo (en el alta, nombres y emails); por
	 * eso tampoco se registra nada de la excepción.
	 */
	@ExceptionHandler(HttpMessageNotReadableException.class)
	public ResponseEntity<Map<String, String>> cuerpoNoLegible() {
		return ResponseEntity.badRequest().body(Map.of("mensaje", CUERPO_NO_VALIDO));
	}

	/**
	 * Pieza I1: fallo inesperado al escribir una fila del importador (ensayo, carga u hoja con errores). La transacción
	 * ya se deshizo; la causa la registra el servicio. 500 con un mensaje fijo.
	 */
	@ExceptionHandler(ImportacionFallidaException.class)
	public ResponseEntity<Map<String, String>> importacionFallida() {
		return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
				.body(Map.of("mensaje", ImportacionFallidaException.MENSAJE));
	}
}
