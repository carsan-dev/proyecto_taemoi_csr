package com.taemoi.project.config;

import java.net.URLDecoder;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerMapping;
import org.springframework.web.util.UriUtils;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.ContentCachingRequestWrapper;
import org.springframework.web.util.ContentCachingResponseWrapper;

import com.taemoi.project.controllers.AlumnoSaludController;
import com.taemoi.project.entities.AuditoriaAccion;
import com.taemoi.project.services.AuditoriaPayloadSanitizer;
import com.taemoi.project.services.AuditoriaService;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Component
public class AuditoriaRequestFilter extends OncePerRequestFilter {

	private static final Logger logger = LoggerFactory.getLogger(AuditoriaRequestFilter.class);
	private static final int MAX_ENDPOINT_CHARS = 512;
	private static final int MAX_USER_AGENT_CHARS = 400;
	private static final int MAX_PAYLOAD_CHARS = 12000;
	// PATCH desde la 6b-3c (marca «Lo puede vender el profesor» de /api/productos): se audita como el PUT.
	private static final Set<String> AUDITABLE_METHODS = Set.of("GET", "POST", "PUT", "PATCH", "DELETE");
	/**
	 * Datos de salud: nunca se guarda el cuerpo ni ningún parámetro de la URL, con cualquier método y estado; las lecturas
	 * correctas ya las audita AlumnoSaludService.
	 * Se reconoce por el controlador que atendió la petición y, si no llegó a ninguno (401/403/404), por
	 * la ruta DECODIFICADA y normalizada (una ruta como {@code /api/alumnos/1/%73alud} también cuenta). Pieza E7-2: también
	 * la lectura del profesor ({@code /api/profesor/alumnos/{id}/salud}), que registra AlumnoSaludService#obtenerComoProfesor.
	 */
	private static final Pattern RUTA_SALUD = Pattern.compile("^/api/(profesor/)?alumnos/[^/]+/salud/?$");
	static final String PAYLOAD_OMITIDO_SALUD = "[payload omitted: datos de salud]";
	/**
	 * Pieza 9-8: contraseña de un miembro. Nunca se guarda el cuerpo, responda lo que responda y con cualquier método: un
	 * JSON malformado u otro tipo de contenido pasa como texto por el saneador, que solo enmascara JSON válido y formularios.
	 */
	private static final Pattern RUTA_CONTRASENA_MIEMBRO = Pattern.compile("^/api/miembros/[^/]+/contrasena/?$");
	static final String PAYLOAD_OMITIDO_CONTRASENA = "[payload omitted: contrasena]";
	/**
	 * Pieza W12a: contenido de la web ({@code /api/escuela/web/contenido}). Nunca se guarda el cuerpo, responda lo que
	 * responda (400, 409, JSON malformado) y con cualquier método: lleva todos los textos de la web y los nombres de los
	 * profesores. Queda la fila con su estado; el guardado correcto tiene su registro propio, solo con recuentos.
	 */
	private static final Pattern RUTA_CONTENIDO_WEB = Pattern.compile("^/api/escuela/web/contenido/?$");
	static final String PAYLOAD_OMITIDO_CONTENIDO_WEB = "[payload omitted: contenido de la web]";
	/**
	 * Solicitud pública de clase de prueba ({@code POST /api/mail/clase-prueba}): lleva el nombre y el teléfono o el
	 * correo de quien la pide. Nunca se guarda el cuerpo ni los parámetros de la URL, responda lo que responda (200, 400,
	 * 409, JSON malformado): queda la fila con su estado.
	 */
	private static final Pattern RUTA_CLASE_PRUEBA = Pattern.compile("^/api/mail/clase-prueba/?$");
	static final String PAYLOAD_OMITIDO_CLASE_PRUEBA = "[payload omitted: solicitud de clase de prueba]";
	/**
	 * Decisión 342: imagen de una foto de la galería. Una visita pide hasta 40: ni fila ni copia de la imagen en memoria.
	 * Se compara con la ruta tal como llega, sin normalizar: cualquier otra forma de escribirla se sigue auditando.
	 */
	private static final Pattern RUTA_IMAGEN_FOTO_EVENTO = Pattern.compile("^/api/eventos/[0-9]+/fotos/[0-9]+$");
	private static final Set<String> METODOS_IMAGEN_FOTO_EVENTO = Set.of("GET", "HEAD");
	/**
	 * Foto de un alumno para el profesor: una pantalla de Mis grupos pide hasta 22. Como la galería (decisión 342), sin
	 * copia en memoria y sin fila si se sirvió. A diferencia de ella, es una foto tras sesión: lo que no se sirvió (403,
	 * 404, 5xx, también una excepción que sale de la cadena, ver {@link #estadoParaApuntar}) se apunta, con el estado y los
	 * parámetros de la URL. Se compara con la ruta normalizada: si una forma rara de escribirla escapara, la foto acabaría
	 * en memoria.
	 */
	private static final Pattern RUTA_FOTO_PROFESOR = Pattern.compile("^/api/profesor/alumnos/[^/]+/imagen/?$");
	/**
	 * Pieza R1: material de examen. Un vídeo llega a 500 MB, así que ninguna petición de estas rutas copia su cuerpo y sus
	 * ficheros no copian la respuesta ni se apuntan (un vídeo pide decenas de rangos). Se compara con la ruta normalizada:
	 * si una forma rara de escribirla escapara, el fichero entero acabaría en memoria.
	 */
	private static final Pattern RUTA_MATERIAL = Pattern.compile("^/api/material-examen(/.*)?$");
	private static final Pattern RUTA_FICHERO_MATERIAL = Pattern
			.compile("^/api/material-examen/[^/]+/[^/]+/(temario|videos/[^/]+|documentacion/[^/]+)/?$");
	private static final Set<String> METODOS_FICHERO_MATERIAL = Set.of("GET", "HEAD");
	/**
	 * Pieza R1: el mismo vídeo de 500 MB por las rutas de las familias. Estas sí se apuntan, con el estado y los parámetros
	 * de la URL, porque la fila no necesita el cuerpo; lo que no se hace es copiar la respuesta ni la petición.
	 */
	private static final Pattern RUTA_FICHERO_FAMILIA = Pattern
			.compile("^/api/alumnos/[^/]+/deportes/[^/]+/material-examen/(temario|videos/[^/]+|documentacion/[^/]+)/?$");
	/**
	 * Escrituras cuyo 2xx NO apunta este filtro porque ya deja su propio registro, más detallado, en la misma transacción
	 * (método + ruta EXACTA tras {@link #normalizarParaComparar}). Los 4xx/5xx de estas rutas sí se apuntan aquí.
	 *
	 * <p>Lista cerrada, sin prefijos comodín: una ruta nueva bajo los mismos prefijos se sigue apuntando hasta que se
	 * añada aquí a propósito. Una ruta solo entra si TODOS sus caminos 2xx registran una acción explícita (un camino «sin
	 * cambios» que responde 2xx sin registrar la deja fuera: p. ej. {@code POST /api/grupos/{grupoId}/profesores} con el
	 * mismo rol). Cada entrada tiene su ejemplo en {@code AuditoriaRequestFilterRegistroPropioTest} y su caso contra
	 * MySQL en {@code RegistroUnicoProfesorIntegrationTest} (que falla si falta); inventario en fase3-e7-plan.md §11.
	 *
	 * <p>Pública solo para esos tests (otro paquete).
	 */
	public enum EscrituraConRegistroPropio {
		/**
		 * Pieza E7-7a: logo de una escuela (superadmin). El cambio correcto lo registra LogoEscuelaService en la escuela
		 * DESTINO; aquí no se apunta (iría a la escuela activa del superadmin, cuyo propietario lo vería). Quitar sin logo
		 * no cambia nada ni se registra (decisión de la E7-7a). Caso en LogoEscuelaIntegrationTest.
		 */
		LOGO_ESCUELA_CAMBIAR("PUT", "/api/plataforma/escuelas/[^/]+/logo"),
		LOGO_ESCUELA_QUITAR("DELETE", "/api/plataforma/escuelas/[^/]+/logo"),
		/**
		 * Pieza 8b-T: color de la marca de una escuela (superadmin). MarcaPanelService#cambiarColor registra todo 2xx
		 * en la escuela DESTINO (PLATAFORMA MARCA_COLOR con organizacion, quitado y, si no cambia nada, sinCambios),
		 * nunca el valor del color. Caso en MarcaEscuelaPanelIntegrationTest.
		 */
		MARCA_ESCUELA_COLOR("PUT", "/api/plataforma/escuelas/[^/]+/marca"),
		/**
		 * Fase 4, pieza F4-2: alta de una escuela (superadmin). AltaEscuelaService registra el 201 en la escuela NUEVA
		 * (PLATAFORMA ESCUELA_CREADA con ids y códigos de disciplina; MIEMBROS MIEMBRO_INVITADO y ROL_DADO del propietario),
		 * nunca el nombre ni los emails. Caso en AltaEscuelaIntegrationTest.
		 */
		ESCUELA_CREAR("POST", "/api/plataforma/escuelas"),
		/**
		 * Fase 4, pieza «Darme acceso»: el superadmin se da el rol de propietario en una escuela. AccesoEscuelaService
		 * registra todo 2xx en la escuela DESTINO (módulo plataforma, «PLATAFORMA ACCESO_DADO usuario=#n», recurso la
		 * cuenta; solo ids), con el superadmin como actor; aquí iría a su escuela activa. Caso en
		 * DarmeAccesoPlataformaIntegrationTest.
		 */
		ACCESO_PLATAFORMA("POST", "/api/plataforma/escuelas/[^/]+/acceso"),
		/**
		 * Fase 4, pieza I1: importador de alumnos de una escuela (superadmin). ImportacionAlumnosService registra todo 2xx
		 * en la escuela DESTINO, solo con recuentos (nunca nombres, DNI, teléfonos ni correos): la carga como CREATE
		 * (PLATAFORMA IMPORTACION_ALUMNOS) y el ensayo y la hoja con errores, que no escriben, como READ
		 * (PLATAFORMA IMPORTACION_ALUMNOS_ENSAYO e IMPORTACION_ALUMNOS_HOJA_REVISAR). Caso en
		 * ImportacionAlumnosIntegrationTest.
		 */
		IMPORTACION_ALUMNOS_ENSAYO("POST", "/api/plataforma/escuelas/[^/]+/importacion/alumnos/ensayo"),
		IMPORTACION_ALUMNOS_CARGA("POST", "/api/plataforma/escuelas/[^/]+/importacion/alumnos/carga"),
		IMPORTACION_ALUMNOS_HOJA("POST", "/api/plataforma/escuelas/[^/]+/importacion/alumnos/hoja-con-errores"),
		/**
		 * Pieza W3 de la web por plantilla: publicar la web con un tema, el propietario (su escuela) y el superadmin (la
		 * escuela por id). PublicacionWebService#publicar registra todo 2xx en la escuela de la web (WEB TEMA_PUBLICADO
		 * con organizacion, tema, primera y, si no cambia nada, sinCambios). Caso en WebPublicacionIntegrationTest.
		 */
		WEB_PUBLICAR("PUT", "/api/escuela/web/publicacion"),
		WEB_PUBLICAR_PLATAFORMA("PUT", "/api/plataforma/escuelas/[^/]+/web/publicacion"),
		/**
		 * Pieza W12a: guardar el contenido de la web. ContenidoWebService#guardar registra todo 2xx (WEB
		 * CONTENIDO_GUARDADO con recuentos y números de profesor, nunca textos). Caso en WebContenidoIntegrationTest.
		 */
		WEB_CONTENIDO_GUARDAR("PUT", "/api/escuela/web/contenido"),
		// Pieza E7-9 (decisión 214): rutas del profesor y quitar un profesor de un grupo; el registro, entre paréntesis.
		/** ProfesorService#actualizarApto (PROFESOR APTO_CAMBIADO). */
		PROFESOR_APTO("PUT", "/api/profesor/alumnos/[^/]+/deportes/[^/]+/apto"),
		/** ProfesorService#actualizarFechaGrado (PROFESOR FECHA_GRADO_CAMBIADA). */
		PROFESOR_FECHA_GRADO("PUT", "/api/profesor/alumnos/[^/]+/deportes/[^/]+/fecha-grado"),
		/** ProfesorService#pasarGrado (PROFESOR PASE_EXAMEN). */
		PROFESOR_PASE_EXAMEN("POST", "/api/profesor/alumnos/[^/]+/deportes/[^/]+/pase-examen"),
		/** ProfesorService#pasarGrado (PROFESOR PASE_RECOMPENSA). */
		PROFESOR_PASE_RECOMPENSA("POST", "/api/profesor/alumnos/[^/]+/deportes/[^/]+/pase-recompensa"),
		/** ProductoAlumnoServiceImpl#cobrarEnEfectivoComoProfesor (CAJA COBRO_PROFESOR). */
		CAJA_PROFESOR_COBRAR_CARGO("POST", "/api/caja/profesor/cargos/[^/]+/cobrar"),
		/**
		 * ProductoAlumnoServiceImpl#deshacerCobroDeProfesor (CAJA COBRO_PROFESOR_DESHECHO; con «no hubo venta», también
		 * CARGO CARGO_CANCELADO).
		 */
		CAJA_PROFESOR_DESHACER_COBRO("POST", "/api/caja/profesor/cobros/[^/]+/deshacer"),
		/** ProductoAlumnoServiceImpl#apuntarYCobrarProductoComoProfesor (CAJA COBRO_PROFESOR_PRODUCTO). */
		CAJA_PROFESOR_VENDER_PRODUCTO("POST", "/api/caja/profesor/alumnos/[^/]+/productos/[^/]+/cobrar"),
		/** EncargoService#pedirEncargo (SOLICITUDES ENCARGO_PEDIDO). */
		CAJA_PROFESOR_PEDIR_ENCARGO("POST", "/api/caja/profesor/alumnos/[^/]+/encargos"),
		/** EncargoService#retirarEncargo (SOLICITUDES SOLICITUD_RETIRADA; si cae el cargo, CARGO CARGO_CANCELADO). */
		CAJA_PROFESOR_RETIRAR_SOLICITUD("POST", "/api/caja/profesor/solicitudes/[^/]+/retirar"),
		/** EncargoService#marcarEntregado (SOLICITUDES ENCARGO_ENTREGADO). */
		CAJA_PROFESOR_ENCARGO_ENTREGADO("POST", "/api/caja/profesor/solicitudes/[^/]+/entregado"),
		/**
		 * EncargoService#registrarDevolucionProfesor (CAJA DEVOLUCION_PROFESOR y SOLICITUDES
		 * ENCARGO_DEVOLUCION_REGISTRADA).
		 */
		CAJA_PROFESOR_DEVOLUCION("POST", "/api/caja/profesor/solicitudes/[^/]+/devolucion"),
		/** SolicitudService#pedirDeshacer (SOLICITUDES SOLICITUD_CREADA). */
		CAJA_PROFESOR_PEDIR_DESHACER("POST", "/api/caja/profesor/cobros/[^/]+/pedir-deshacer"),
		/** AsignacionProfesorService#quitar (PROFESOR ASIGNACION_QUITADA). */
		GRUPO_QUITAR_PROFESOR("DELETE", "/api/grupos/[^/]+/profesores/[^/]+"),
		// Pieza E8-2 (D8-16): sedes. Todo 2xx registra, también el que no cambia nada (con sinCambios=SI).
		/** GestionSedesService#crear (SEDES SEDE_CREADA). */
		SEDE_CREAR("POST", "/api/sedes"),
		/** GestionSedesService#editar (SEDES SEDE_EDITADA). */
		SEDE_EDITAR("PUT", "/api/sedes/[^/]+"),
		/** GestionSedesService#cambiarActiva (SEDES SEDE_ACTIVADA o SEDE_DESACTIVADA). */
		SEDE_ACTIVA("PUT", "/api/sedes/[^/]+/activa"),
		/** Web por plantilla: SedeFotoService#cambiar (SEDES SEDE_FOTO_CAMBIADA). Caso en SedeFotosIntegrationTest. */
		SEDE_FOTO_CAMBIAR("PUT", "/api/sedes/[^/]+/fotos/[^/]+"),
		/** Web por plantilla: SedeFotoService#quitar (SEDES SEDE_FOTO_QUITADA; sin foto, con sinCambios=SI). */
		SEDE_FOTO_QUITAR("DELETE", "/api/sedes/[^/]+/fotos/[^/]+"),
		/** Pieza 9-1: CambioSedeAlumnoService#cambiar (SEDES ALUMNO_SEDE_CAMBIADA). */
		ALUMNO_CAMBIAR_SEDE("PUT", "/api/alumnos/[^/]+/sede"),
		// Pieza E8-3 (D8-16): miembros. Todo 2xx registra, también el que no cambia nada (con sinCambios=SI).
		/** GestionMiembrosService#alta (MIEMBROS ROL_*, CARGO_CAMBIADO, SEDES_CAMBIADAS; PROFESOR ASIGNACION_*). */
		MIEMBRO_ALTA("POST", "/api/miembros"),
		/** GestionMiembrosService#darRol (MIEMBROS ROL_DADO, ROL_REACTIVADO, CARGO_CAMBIADO, SEDES_CAMBIADAS). */
		MIEMBRO_ROL_DAR("PUT", "/api/miembros/[^/]+/roles/[^/]+"),
		/** GestionMiembrosService#quitarRol (MIEMBROS ROL_QUITADO). */
		MIEMBRO_ROL_QUITAR("DELETE", "/api/miembros/[^/]+/roles/[^/]+"),
		/** GestionMiembrosService#reemplazarSedes (MIEMBROS SEDES_CAMBIADAS). */
		MIEMBRO_SEDES("PUT", "/api/miembros/[^/]+/sedes"),
		/** GestionMiembrosService#reemplazarGrupos (PROFESOR ASIGNACION_*; sin cambios, MIEMBROS GRUPOS_CAMBIADOS). */
		MIEMBRO_GRUPOS("PUT", "/api/miembros/[^/]+/grupos"),
		/** Pieza E8-4: GestionMiembrosService#reenviarInvitacion (MIEMBROS INVITACION_REENVIADA). */
		MIEMBRO_INVITACION("POST", "/api/miembros/[^/]+/invitacion"),
		/** Decisión 389: GestionMiembrosService#cancelarInvitacion (MIEMBROS INVITACION_CANCELADA). */
		MIEMBRO_INVITACION_CANCELAR("DELETE", "/api/miembros/[^/]+/invitacion"),
		/** Pieza 9-8: GestionMiembrosService#restablecerContrasena (MIEMBROS CONTRASENA_RESTABLECIDA). */
		MIEMBRO_CONTRASENA("PUT", "/api/miembros/[^/]+/contrasena"),
		/**
		 * Decisión 322: PerfilCuentaService#guardar (PANEL PERFIL_CAMBIADO; sin cambios, con sinCambios=SI). Aquí, el 2xx
		 * guardaría el nombre y la fecha del cuerpo; el registro explícito solo lleva el id de la cuenta.
		 */
		PANEL_MI_PERFIL("PUT", "/api/panel/mi-perfil"),
		/**
		 * Pieza 394: DatosEscuelaService#guardar (PANEL DATOS_ESCUELA_CAMBIADOS; sin cambios, con sinCambios=SI). Aquí, el
		 * 2xx guardaría los datos legales y del firmante del cuerpo; el registro explícito solo lleva el id de la escuela.
		 */
		ESCUELA_DATOS("PUT", "/api/escuela/datos"),
		// Decisión 324: pasar lista. Todo 2xx registra, también el que no cambia nada; aquí, el 2xx guardaría los ids del cuerpo.
		/** AsistenciaService#guardar (PROFESOR ASISTENCIA_REGISTRADA o ASISTENCIA_CORREGIDA). */
		ASISTENCIA_PROFESOR("PUT", "/api/profesor/grupos/[^/]+/clases/[^/]+/[^/]+"),
		/** AsistenciaService#guardar (PROFESOR ASISTENCIA_REGISTRADA o ASISTENCIA_CORREGIDA). */
		ASISTENCIA_GESTION("PUT", "/api/grupos/[^/]+/clases/[^/]+/[^/]+"),
		/** Decisiones 495-496: AsistenciaService#borrarLista (PROFESOR ASISTENCIA_BORRADA). Solo gestión. */
		ASISTENCIA_GESTION_BORRAR("DELETE", "/api/grupos/[^/]+/clases/[^/]+/[^/]+/lista"),
		// Pieza R1: material de examen. MaterialExamenGestionService registra todo 2xx en el módulo materiales.
		MATERIAL_VIDEO_SUBIR("POST", "/api/material-examen/[^/]+/[^/]+/videos"),
		MATERIAL_VIDEO_SUSTITUIR("PUT", "/api/material-examen/[^/]+/[^/]+/videos/[^/]+/contenido"),
		MATERIAL_VIDEO_TITULO("PATCH", "/api/material-examen/[^/]+/[^/]+/videos/[^/]+"),
		MATERIAL_VIDEO_ORDEN("PUT", "/api/material-examen/[^/]+/[^/]+/videos/orden"),
		MATERIAL_VIDEO_ELIMINAR("DELETE", "/api/material-examen/[^/]+/[^/]+/videos/[^/]+"),
		MATERIAL_TEMARIO("PUT", "/api/material-examen/[^/]+/[^/]+/temario"),
		MATERIAL_DOCUMENTO_SUBIR("POST", "/api/material-examen/[^/]+/[^/]+/documentacion"),
		MATERIAL_DOCUMENTO_SUSTITUIR("PUT", "/api/material-examen/[^/]+/[^/]+/documentacion/[^/]+/contenido"),
		MATERIAL_DOCUMENTO_ELIMINAR("DELETE", "/api/material-examen/[^/]+/[^/]+/documentacion/[^/]+");

		private final String metodo;
		private final Pattern ruta;

		EscrituraConRegistroPropio(String metodo, String ruta) {
			this.metodo = metodo;
			this.ruta = Pattern.compile("^" + ruta + "/?$");
		}

		/** {@code rutaNormalizada}: ya pasada por {@link AuditoriaRequestFilter#normalizarParaComparar}. */
		public boolean reconoce(String metodoHttp, String rutaNormalizada) {
			return metodo.equals(metodoHttp) && rutaNormalizada != null && ruta.matcher(rutaNormalizada).matches();
		}

		public String metodo() {
			return metodo;
		}
	}

	/** Pieza 394: los datos de la escuela que no se guardan en la auditoría (todos menos el día límite). */
	private static final Set<String> CLAVES_DATOS_ESCUELA = Set.of("nombreLegal", "cif", "direccion", "emailContacto",
			"telefono", "firmanteNombre", "firmanteCargo", "firmanteNif");

	private static final Map<Pattern, Set<String>> CLAVES_REDACTADAS_POR_RUTA = Map.of(
			Pattern.compile("^/api/admin/dni-compartidos/aplicar/?$"), Set.of("grupo"),
			// Pieza E7-4: el email de la cuenta que se asigna como profesor a un grupo.
			Pattern.compile("^/api/grupos/[^/]+/profesores/?$"), Set.of("email"),
			// Pieza E8-2 (D8-16): alta y edición de una sede (los 4xx; el 2xx no guarda cuerpo, tiene registro propio).
			// W2: también el lugar y las indicaciones de acceso (texto libre).
			Pattern.compile("^/api/sedes(/[^/]+)?/?$"), Set.of("nombre", "direccion", "localidad", "codigoPostal",
					"telefono", "email", "codigoClubFederacion", "lugar", "indicacionesAcceso"),
			// Pieza E8-3 (D8-16): email, cargo, nombre y apellidos del alta de un miembro (los dos últimos, de la E8-4);
			// el cargo al dar un rol.
			Pattern.compile("^/api/miembros/?$"), Set.of("email", "cargo", "nombre", "apellidos"),
			Pattern.compile("^/api/miembros/[^/]+/roles/[^/]+/?$"), Set.of("cargo"),
			// Pieza 8b-T: el color de la escuela en el cuerpo del PUT de la marca (los 4xx; el 2xx tiene registro propio).
			Pattern.compile("^/api/plataforma/escuelas/[^/]+/marca/?$"), Set.of("colorPrimario"),
			// Fase 4, pieza F4-2: el nombre de la escuela y de la sede, su email y los datos del propietario (los 4xx; el 2xx
			// tiene registro propio). Se redactan en cualquier nivel del cuerpo.
			Pattern.compile("^/api/plataforma/escuelas/?$"), Set.of("nombre", "emailContacto", "email", "apellidos"),
			// Decisiones 322 y 419: el nombre, el cumpleaños y la preferencia del perfil de la cuenta (los 4xx; el 2xx tiene
			// registro propio).
			Pattern.compile("^/api/panel/mi-perfil/?$"), Set.of("nombrePreferido", "cumpleDia", "cumpleMes", "importesTapados"),
			// Pieza 394: los datos legales, de contacto y del firmante de la escuela (los 4xx; el 2xx tiene registro propio).
			// El día límite de la mensualidad no es personal: se guarda.
			Pattern.compile("^/api/escuela/datos/?$"), CLAVES_DATOS_ESCUELA,
			// Decisión 324: los alumnos presentes, por los dos prefijos (los 4xx; el 2xx tiene registro propio). Esta fila
			// sobrevive a la anonimización del alumno. Decisiones 455-463: también los motivos de falta (ids de alumnos y,
			// con «médica», un dato de salud).
			Pattern.compile("^/api(/profesor)?/grupos/[^/]+/clases/[^/]+/[^/]+/?$"), Set.of("presentes", "motivos"));

	/**
	 * Parámetros de la URL que no se guardan en la auditoría para una ruta. Pieza E8-3: la búsqueda de miembros
	 * ({@code q}: un email o un nombre). Solo esta ruta; las demás guardan sus parámetros como siempre.
	 */
	private static final Map<Pattern, Set<String>> PARAMETROS_REDACTADOS_POR_RUTA = Map.of(
			Pattern.compile("^/api/miembros/?$"), Set.of("q"),
			// Decisión 322: el perfil de la cuenta no lee parámetros, pero un GET con ?nombrePreferido=… no debe guardarlos.
			Pattern.compile("^/api/panel/mi-perfil/?$"), Set.of("nombrePreferido", "cumpleDia", "cumpleMes", "importesTapados"),
			// Pieza 394: la ruta no lee parámetros, pero un GET con ?cif=… no debe guardarlos.
			Pattern.compile("^/api/escuela/datos/?$"), CLAVES_DATOS_ESCUELA,
			// Pieza R1: el nombre del fichero de una subida fallida, tal como lo escribió quien la hizo.
			Pattern.compile("^/api/material-examen/[^/]+/[^/]+/(videos|documentacion)/?$"), Set.of("nombre"),
			// Aceptaciones de la clase gratis en el panel: la búsqueda (un nombre, un teléfono o un correo).
			Pattern.compile("^/api/clase-prueba/aceptaciones/?$"), Set.of("texto"));
	static final String VALOR_REDACTADO = "[redactado]";

	private final AuditoriaService auditoriaService;
	private final AuditoriaPayloadSanitizer auditoriaPayloadSanitizer;

	public AuditoriaRequestFilter(
			AuditoriaService auditoriaService,
			AuditoriaPayloadSanitizer auditoriaPayloadSanitizer) {
		this.auditoriaService = auditoriaService;
		this.auditoriaPayloadSanitizer = auditoriaPayloadSanitizer;
	}

	@Override
	protected void doFilterInternal(
			HttpServletRequest request,
			HttpServletResponse response,
			FilterChain filterChain) throws ServletException, java.io.IOException {
		String method = request.getMethod() == null ? "" : request.getMethod().toUpperCase();
		String endpoint = normalizarPath(request);

		if (!debeAuditar(method, endpoint)) {
			filterChain.doFilter(request, response);
			return;
		}

		boolean ficheroSinCopia = esFicheroDeFamilia(endpoint) || esFotoDeProfesor(method, endpoint);
		HttpServletRequest wrappedRequest = esRutaDeMaterial(endpoint) || ficheroSinCopia
				? request
				: new ContentCachingRequestWrapper(request);
		ContentCachingResponseWrapper copiaRespuesta = ficheroSinCopia ? null : new ContentCachingResponseWrapper(response);
		HttpServletResponse wrappedResponse = copiaRespuesta != null ? copiaRespuesta : response;

		boolean cadenaCompleta = false;
		try {
			filterChain.doFilter(wrappedRequest, wrappedResponse);
			cadenaCompleta = true;
		} finally {
			try {
				int estado = estadoParaApuntar(wrappedResponse.getStatus(), cadenaCompleta, method, endpoint);
				registrarEventoSiCorresponde(wrappedRequest, estado, method, endpoint);
			} catch (Exception ex) {
				logger.error("Error registrando auditoria de request", ex);
			}
			if (copiaRespuesta != null) {
				copiaRespuesta.copyBodyToResponse();
			}
		}
	}

	private void registrarEventoSiCorresponde(
			HttpServletRequest request,
			int status,
			String method,
			String endpoint) {
		if (!esEstadoAuditable(status)) {
			return;
		}

		AuditoriaAccion accion = parsearAccion(method);
		if (accion == null) {
			return;
		}

		if (tieneRegistroPropio(method, status, endpoint)) {
			return;
		}

		if (esFotoDeProfesor(method, endpoint) && status >= 200 && status < 300) {
			return;
		}

		boolean rutaSalud = esPeticionDeSalud(request, endpoint);
		if (rutaSalud && accion == AuditoriaAccion.READ && status >= 200 && status < 300) {
			return;
		}

		boolean clasePrueba = esSolicitudClasePrueba(endpoint);
		String payloadOmitido = rutaSalud ? PAYLOAD_OMITIDO_SALUD
				: esContrasenaDeMiembro(endpoint) ? PAYLOAD_OMITIDO_CONTRASENA
						: esContenidoDeLaWeb(endpoint) ? PAYLOAD_OMITIDO_CONTENIDO_WEB
								: clasePrueba ? PAYLOAD_OMITIDO_CLASE_PRUEBA : null;
		String payloadRaw = payloadOmitido != null ? "" : leerPayloadRequest(request);
		String payloadSanitizado = payloadOmitido != null
				? payloadOmitido
				: auditoriaPayloadSanitizer.sanitizarPayload(payloadRaw, request.getContentType());
		Set<String> clavesRedactadas = clavesRedactadas(endpoint);
		if (payloadOmitido == null && !clavesRedactadas.isEmpty()) {
			payloadSanitizado = auditoriaPayloadSanitizer.redactarClaves(payloadSanitizado, clavesRedactadas);
		}
		boolean payloadTruncado = payloadSanitizado != null && payloadSanitizado.length() > MAX_PAYLOAD_CHARS;
		String payloadFinal = auditoriaPayloadSanitizer.truncarSiSuperaLimite(payloadSanitizado, MAX_PAYLOAD_CHARS);
		String queryParamsJson = auditoriaPayloadSanitizer.serializarQueryParams(
				rutaSalud || clasePrueba ? Map.of() : parametrosAuditables(endpoint, parametrosDe(request, method, endpoint)));
		String ipCliente = obtenerIpCliente(request);
		String userAgent = truncar(request.getHeader("User-Agent"), MAX_USER_AGENT_CHARS);

		auditoriaService.registrarEvento(
				accion,
				method,
				truncar(endpoint, MAX_ENDPOINT_CHARS),
				queryParamsJson,
				payloadFinal,
				payloadTruncado,
				status,
				ipCliente,
				userAgent);
	}

	/**
	 * En las rutas de material no se le piden los parámetros a Tomcat: leería un cuerpo de formulario o multipart, y este
	 * filtro corre antes de autorizar, también para un anónimo. Solo interesan los de la URL.
	 */
	private static Map<String, String[]> parametrosDe(HttpServletRequest request, String metodo, String endpoint) {
		return esRutaDeMaterial(endpoint) || esFicheroDeFamilia(endpoint) || esFotoDeProfesor(metodo, endpoint)
				? parametrosDeLaUrl(request.getQueryString())
				: request.getParameterMap();
	}

	static Map<String, String[]> parametrosDeLaUrl(String consulta) {
		Map<String, String[]> parametros = new LinkedHashMap<>();
		if (consulta == null) {
			return parametros;
		}
		for (String par : consulta.split("&")) {
			int igual = par.indexOf('=');
			String clave = decodificar(igual < 0 ? par : par.substring(0, igual));
			if (!clave.isEmpty()) {
				String valor = igual < 0 ? "" : decodificar(par.substring(igual + 1));
				parametros.merge(clave, new String[] { valor }, (a, b) -> StringUtils.addStringToArray(a, valor));
			}
		}
		return parametros;
	}

	/** Un valor mal codificado se guarda tal como llegó: la auditoría no falla por eso. */
	private static String decodificar(String texto) {
		try {
			return URLDecoder.decode(texto, StandardCharsets.UTF_8);
		} catch (IllegalArgumentException e) {
			return texto;
		}
	}

	/**
	 * Los parámetros de la URL que se guardan: copia con los de {@link #PARAMETROS_REDACTADOS_POR_RUTA} cambiados por
	 * {@value #VALOR_REDACTADO}; en las demás rutas, el mapa tal cual.
	 */
	static Map<String, String[]> parametrosAuditables(String endpoint, Map<String, String[]> parametros) {
		if (parametros == null || parametros.isEmpty()) {
			return parametros;
		}
		String ruta = normalizarParaComparar(endpoint);
		for (Map.Entry<Pattern, Set<String>> regla : PARAMETROS_REDACTADOS_POR_RUTA.entrySet()) {
			if (regla.getKey().matcher(ruta).matches()) {
				Map<String, String[]> copia = new java.util.LinkedHashMap<>(parametros);
				for (String clave : regla.getValue()) {
					copia.computeIfPresent(clave, (k, v) -> new String[] { VALOR_REDACTADO });
				}
				return copia;
			}
		}
		return parametros;
	}

	/** Claves del cuerpo que no se guardan en la auditoría para una ruta (p. ej. la referencia cifrada a un DNI). */
	static Set<String> clavesRedactadas(String endpoint) {
		String ruta = normalizarParaComparar(endpoint);
		for (Map.Entry<Pattern, Set<String>> regla : CLAVES_REDACTADAS_POR_RUTA.entrySet()) {
			if (regla.getKey().matcher(ruta).matches()) {
				return regla.getValue();
			}
		}
		return Set.of();
	}

	/**
	 * 2xx de una escritura de {@link EscrituraConRegistroPropio}: ya tiene su registro explícito (E7-7a, E7-9). Cualquier
	 * otro estado o ruta, {@code false}: se apunta como siempre.
	 */
	static boolean tieneRegistroPropio(String metodo, int estado, String endpoint) {
		if (estado < 200 || estado >= 300 || metodo == null || endpoint == null) {
			return false;
		}
		String ruta = normalizarParaComparar(endpoint);
		for (EscrituraConRegistroPropio escritura : EscrituraConRegistroPropio.values()) {
			if (escritura.reconoce(metodo, ruta)) {
				return true;
			}
		}
		return false;
	}

	static boolean esPeticionDeSalud(HttpServletRequest request, String endpoint) {
		Object handler = request.getAttribute(HandlerMapping.BEST_MATCHING_HANDLER_ATTRIBUTE);
		if (handler instanceof HandlerMethod metodo
				&& AlumnoSaludController.class.isAssignableFrom(metodo.getBeanType())) {
			return true;
		}
		return RUTA_SALUD.matcher(normalizarParaComparar(endpoint)).matches();
	}

	static boolean esContrasenaDeMiembro(String endpoint) {
		return RUTA_CONTRASENA_MIEMBRO.matcher(normalizarParaComparar(endpoint)).matches();
	}

	static boolean esContenidoDeLaWeb(String endpoint) {
		return RUTA_CONTENIDO_WEB.matcher(normalizarParaComparar(endpoint)).matches();
	}

	static boolean esSolicitudClasePrueba(String endpoint) {
		return RUTA_CLASE_PRUEBA.matcher(normalizarParaComparar(endpoint)).matches();
	}

	/** Decodifica (hasta dos veces), quita parámetros de ruta ({@code ;x}), une barras y pasa a minúsculas. */
	static String normalizarParaComparar(String ruta) {
		if (ruta == null) {
			return "";
		}
		String r = ruta;
		for (int i = 0; i < 2; i++) {
			try {
				r = UriUtils.decode(r, StandardCharsets.UTF_8);
			} catch (IllegalArgumentException e) {
				break;
			}
		}
		r = r.replace('\\', '/').replaceAll(";[^/]*", "").replaceAll("/{2,}", "/");
		return r.toLowerCase(Locale.ROOT);
	}

	/** Lectura de la imagen de una foto de la galería; {@code POST}, {@code PUT}, {@code DELETE} y la lista no lo son. */
	static boolean esImagenDeFotoEvento(String metodo, String endpoint) {
		return endpoint != null && METODOS_IMAGEN_FOTO_EVENTO.contains(metodo)
				&& RUTA_IMAGEN_FOTO_EVENTO.matcher(endpoint).matches();
	}

	static boolean esRutaDeMaterial(String endpoint) {
		return RUTA_MATERIAL.matcher(normalizarParaComparar(endpoint)).matches();
	}

	/** Fichero de material pedido por la ruta de las familias, con cualquier método; la lista JSON del bloque no lo es. */
	static boolean esFicheroDeFamilia(String endpoint) {
		return RUTA_FICHERO_FAMILIA.matcher(normalizarParaComparar(endpoint)).matches();
	}

	/** Lectura de la foto de un alumno por la ruta del profesor; {@code HEAD} no se audita nunca. */
	static boolean esFotoDeProfesor(String metodo, String endpoint) {
		return "GET".equals(metodo) && RUTA_FOTO_PROFESOR.matcher(normalizarParaComparar(endpoint)).matches();
	}

	/**
	 * El estado de la fila. Una excepción sin handler sale de la cadena con el estado aún en 200 (el 500 lo fija después el
	 * contenedor), y la foto del profesor no se apunta en 2xx: sin esto, el fallo se perdería. Si ya había cabeceras
	 * enviadas el cliente ve un corte, no un 500, pero tampoco se sirvió. Las demás rutas apuntan el estado de la respuesta.
	 */
	private static int estadoParaApuntar(int estado, boolean cadenaCompleta, String metodo, String endpoint) {
		boolean fotoQueFallo = !cadenaCompleta && esFotoDeProfesor(metodo, endpoint);
		return fotoQueFallo && estado < 400 ? HttpServletResponse.SC_INTERNAL_SERVER_ERROR : estado;
	}

	/** Lectura de un fichero de material; las escrituras y las listas no lo son. */
	static boolean esFicheroDeMaterial(String metodo, String endpoint) {
		return METODOS_FICHERO_MATERIAL.contains(metodo)
				&& RUTA_FICHERO_MATERIAL.matcher(normalizarParaComparar(endpoint)).matches();
	}

	private boolean debeAuditar(String method, String endpoint) {
		if (endpoint == null || endpoint.isBlank()) {
			return false;
		}
		if (!endpoint.startsWith("/api/")) {
			return false;
		}
		if (!AUDITABLE_METHODS.contains(method)) {
			return false;
		}
		if (esImagenDeFotoEvento(method, endpoint) || esFicheroDeMaterial(method, endpoint)) {
			return false;
		}
		return !endpoint.startsWith("/api/auth/")
				&& !"/api/auth".equals(endpoint)
				&& !endpoint.startsWith("/api/admin/auditoria/");
	}

	private String normalizarPath(HttpServletRequest request) {
		String uri = request.getRequestURI();
		String contextPath = request.getContextPath();
		if (contextPath != null && !contextPath.isBlank() && uri.startsWith(contextPath)) {
			return uri.substring(contextPath.length());
		}
		return uri;
	}

	private String leerPayloadRequest(HttpServletRequest request) {
		if (!(request instanceof ContentCachingRequestWrapper copia)) {
			return "";
		}
		byte[] buffer = copia.getContentAsByteArray();
		if (buffer == null || buffer.length == 0) {
			return "";
		}

		Charset charset = StandardCharsets.UTF_8;
		String encoding = request.getCharacterEncoding();
		if (encoding != null && !encoding.isBlank()) {
			try {
				charset = Charset.forName(encoding);
			} catch (Exception ignored) {
				charset = StandardCharsets.UTF_8;
			}
		}
		return new String(buffer, charset);
	}

	private AuditoriaAccion parsearAccion(String method) {
		return switch (method) {
		case "GET" -> AuditoriaAccion.READ;
		case "POST" -> AuditoriaAccion.CREATE;
		case "PUT", "PATCH" -> AuditoriaAccion.UPDATE;
		case "DELETE" -> AuditoriaAccion.DELETE;
		default -> null;
		};
	}

	private String obtenerIpCliente(HttpServletRequest request) {
		String forwardedFor = request.getHeader("X-Forwarded-For");
		if (forwardedFor != null && !forwardedFor.isBlank()) {
			return truncar(forwardedFor.split(",")[0].trim(), 120);
		}

		String realIp = request.getHeader("X-Real-IP");
		if (realIp != null && !realIp.isBlank()) {
			return truncar(realIp.trim(), 120);
		}

		return truncar(request.getRemoteAddr(), 120);
	}

	private String truncar(String value, int maxChars) {
		if (value == null || value.length() <= maxChars) {
			return value;
		}
		return value.substring(0, maxChars);
	}

	private boolean esEstadoAuditable(int status) {
		return (status >= 200 && status < 300) || (status >= 400 && status < 600);
	}
}
