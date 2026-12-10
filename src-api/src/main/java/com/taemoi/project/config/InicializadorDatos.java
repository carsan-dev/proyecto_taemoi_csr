package com.taemoi.project.config;


import com.taemoi.project.services.CatalogoLegadoTaemoi;
import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.CommandLineRunner;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.taemoi.project.entities.Categoria;
import com.taemoi.project.entities.Grado;
import com.taemoi.project.entities.Grupo;
import com.taemoi.project.entities.NombresGrupo;
import com.taemoi.project.entities.Producto;
import com.taemoi.project.entities.TipoProducto;
import com.taemoi.project.services.ProductosCatalogoService;
import com.taemoi.project.entities.AuthProvider;
import com.taemoi.project.entities.RolMembresia;
import com.taemoi.project.entities.Turno;
import com.taemoi.project.entities.Usuario;
import com.taemoi.project.organizacion.ResolutorOrganizacion;
import com.taemoi.project.services.MembresiaService;
import com.taemoi.project.organizacion.TenantContext;
import com.taemoi.project.repositories.CategoriaRepository;
import com.taemoi.project.repositories.GradoRepository;
import com.taemoi.project.repositories.GrupoRepository;
import com.taemoi.project.repositories.ProductoRepository;
import com.taemoi.project.repositories.TurnoRepository;
import com.taemoi.project.repositories.UsuarioRepository;
import com.taemoi.project.utils.EmailUtils;

/**
 * Componente encargado de inicializar datos esenciales en la base de datos al arrancar la aplicación.
 * Solo inicializa datos necesarios para el funcionamiento del sistema:
 * - Grados (TipoGrado) - si no existen
 * - Categorías - si no existen
 * - Usuarios administradores - si no existen
 * - Grupos y turnos - solo si no existen (normalmente vienen de la migración)
 * - Productos básicos (MENSUALIDAD, LICENCIA FEDERATIVA, RESERVA DE PLAZA) - si no existen
 *
 * NOTA: La mayoría de productos vienen de la migración (extraídos del sistema de pagos antiguo)
 */
@Component
public class InicializadorDatos implements CommandLineRunner {

	private static final Logger logger = LoggerFactory.getLogger(InicializadorDatos.class);

	@Autowired
	private UsuarioRepository usuarioRepository;

	@Autowired
	private CategoriaRepository categoriaRepository;

	@Autowired
	private GradoRepository gradoRepository;

	@Autowired
	private com.taemoi.project.repositories.DeporteGradoRepository deporteGradoRepository;

	@Autowired
	private GrupoRepository grupoRepository;

	@Autowired
	private TurnoRepository turnoRepository;

	@Autowired
	private ProductoRepository productoRepository;

	@Autowired
	private PasswordEncoder passwordEncoder;

	@Autowired
	private ResolutorOrganizacion resolutorOrganizacion;

	@Autowired
	private MembresiaService membresiaService;

	@Autowired
	private com.taemoi.project.services.CatalogoDisciplinasService catalogoDisciplinas;

	@Autowired
	private ProductosCatalogoService productosCatalogo;

	@Autowired
	private com.taemoi.project.services.SedeService sedeService;

	@Value("${app.bootstrap.admin.email:}")
	private String bootstrapAdminEmail;

	@Value("${app.bootstrap.admin.password:}")
	private String bootstrapAdminPassword;

	@Value("${app.bootstrap.admin.nombre:Admin}")
	private String bootstrapAdminNombre;

	@Value("${app.bootstrap.admin.apellidos:Bootstrap}")
	private String bootstrapAdminApellidos;

	/**
	 * Método que se ejecuta al arrancar la aplicación para inicializar datos en la
	 * base de datos.
	 *
	 * @param args Argumentos de la línea de comandos.
	 * @throws Exception Si ocurre un error durante la inicialización de datos.
	 */
	@Override
	public void run(String... args) throws Exception {
		// Fuera de una petición no hay organización activa: las semillas son de la organización por defecto.
		TenantContext.ejecutarCon(resolutorOrganizacion.getOrganizacionPorDefecto(), this::inicializarDatos);
	}

	private void inicializarDatos() {
		// Initialize essential data only (no test/fake data)

		// 1. Initialize grados (grades) if they don't exist
		if (gradoRepository.count() == 0) {
			generarGrados();
		}

		// 2. Initialize categorias if they don't exist
		if (categoriaRepository.count() == 0) {
			generarCategorias();
		}

		// 3. Initialize admin users if they don't exist
		if (usuarioRepository.count() == 0) {
			generarUsuarios();
		}

		// 4. Initialize basic products if they don't exist
		generarProductosBasicos();

		// 5. Initialize grupos (groups) if they don't exist - only if no migration was run
		if (grupoRepository.count() == 0) {
			Grupo taekwondoLunesMiercolesPrimerTurno = obtenerOcrearGrupo(
					NombresGrupo.TAEKWONDO_LUNES_MIERCOLES_PRIMER_TURNO, "Taekwondo");
			Grupo taekwondoLunesMiercolesSegundoTurno = obtenerOcrearGrupo(
					NombresGrupo.TAEKWONDO_LUNES_MIERCOLES_SEGUNDO_TURNO, "Taekwondo");
			Grupo taekwondoLunesMiercolesTercerTurno = obtenerOcrearGrupo(
					NombresGrupo.TAEKWONDO_LUNES_MIERCOLES_TERCER_TURNO, "Taekwondo");
			Grupo taekwondoMartesJuevesPrimerTurno = obtenerOcrearGrupo(NombresGrupo.TAEKWONDO_MARTES_JUEVES_PRIMER_TURNO,
					"Taekwondo");
			Grupo taekwondoMartesJuevesSegundoTurno = obtenerOcrearGrupo(NombresGrupo.TAEKWONDO_MARTES_JUEVES_SEGUNDO_TURNO,
					"Taekwondo");
			Grupo taekwondoMartesJuevesTercerTurno = obtenerOcrearGrupo(NombresGrupo.TAEKWONDO_MARTES_JUEVES_TERCER_TURNO,
					"Taekwondo");
			Grupo competicion = obtenerOcrearGrupo(NombresGrupo.TAEKWONDO_COMPETICION, "Taekwondo Competición");
			Grupo pilatesMartesJueves = obtenerOcrearGrupo(NombresGrupo.PILATES_MARTES_JUEVES, "Pilates");
			Grupo kickboxingLunesMiercoles = obtenerOcrearGrupo(NombresGrupo.KICKBOXING_LUNES_MIERCOLES, "Kickboxing");
			Grupo defensaPersonalFemeninaMartesViernes = obtenerOcrearGrupo(
					NombresGrupo.DEFENSA_PERSONAL_FEMENINA_MARTES_VIERNES, "Defensa Personal Femenina");

			// 6. Initialize turnos (schedules) if they don't exist
			if (turnoRepository.count() == 0) {
				crearTurno("Lunes", "17:00", "18:00", taekwondoLunesMiercolesPrimerTurno, "Taekwondo Primer Turno Lunes");
				crearTurno("Lunes", "18:00", "19:00", taekwondoLunesMiercolesSegundoTurno, "Taekwondo Segundo Turno Lunes");
				crearTurno("Lunes", "19:00", "20:00", taekwondoLunesMiercolesTercerTurno, "Taekwondo Tercer Turno Lunes");
				crearTurno("Lunes", "20:15", "21:15", kickboxingLunesMiercoles, "Kickboxing Lunes");

				crearTurno("Martes", "10:00", "11:15", pilatesMartesJueves, "Pilates Martes");
				crearTurno("Martes", "17:00", "18:00", taekwondoMartesJuevesPrimerTurno, "Taekwondo Primer Turno Martes");
				crearTurno("Martes", "18:00", "19:00", taekwondoMartesJuevesSegundoTurno, "Taekwondo Segundo Turno Martes");
				crearTurno("Martes", "19:00", "20:00", taekwondoMartesJuevesTercerTurno, "Taekwondo Tercer Turno Martes");
				crearTurno("Martes", "20:00", "21:00", defensaPersonalFemeninaMartesViernes,
						"Defensa Personal Femenina Martes");

				crearTurno("Miércoles", "17:00", "18:00", taekwondoLunesMiercolesPrimerTurno,
						"Taekwondo Primer Turno Miércoles");
				crearTurno("Miércoles", "18:00", "19:00", taekwondoLunesMiercolesSegundoTurno,
						"Taekwondo Segundo Turno Miércoles");
				crearTurno("Miércoles", "19:00", "20:30", taekwondoLunesMiercolesTercerTurno,
						"Taekwondo Tercer Turno Miércoles");
				crearTurno("Miércoles", "20:00", "21:00", kickboxingLunesMiercoles, "Kickboxing Miércoles");

				crearTurno("Jueves", "10:00", "11:15", pilatesMartesJueves, "Pilates Jueves");
				crearTurno("Jueves", "17:00", "18:00", taekwondoMartesJuevesPrimerTurno, "Taekwondo Primer Turno Jueves");
				crearTurno("Jueves", "18:00", "19:00", taekwondoMartesJuevesSegundoTurno, "Taekwondo Segundo Turno Jueves");
				crearTurno("Jueves", "19:00", "20:00", taekwondoMartesJuevesTercerTurno, "Taekwondo Tercer Turno Jueves");
				crearTurno("Jueves", "20:00", "21:30", competicion, "Taekwondo Competición");
				
				crearTurno("Viernes", "18:30", "19:30", defensaPersonalFemeninaMartesViernes, "Defensa Personal Femenina Viernes");
			}
		}

		// Note: Most products come from the migration (370+ products from the old payment system)
		// Only basic/essential products are initialized above
	}

	private Grupo obtenerOcrearGrupo(String nombreGrupo, String tipo) {
		return grupoRepository.findByNombre(nombreGrupo).orElseGet(() -> {
			Grupo nuevoGrupo = new Grupo();
			nuevoGrupo.setNombre(nombreGrupo);
			nuevoGrupo.setTipo(tipo);

			// Asignar deporte basado en el tipo del grupo
			nuevoGrupo.setDisciplina(catalogoDisciplinas.obtenerPorCodigo(determinarDeportePorTipo(tipo)));
			// Sede (V31): la única sede activa de la escuela, como un grupo creado desde la API.
			sedeService.sedePorDefecto().ifPresent(nuevoGrupo::setSedeId);

			return grupoRepository.save(nuevoGrupo);
		});
	}

	/**
	 * Determina el deporte basándose en el tipo del grupo.
	 */
	private String determinarDeportePorTipo(String tipo) {
		if (tipo == null) {
			return CatalogoLegadoTaemoi.TAEKWONDO;
		}

		String tipoLower = tipo.toLowerCase();

		if (tipoLower.contains("taekwondo")) {
			return CatalogoLegadoTaemoi.TAEKWONDO;
		} else if (tipoLower.contains("kickboxing")) {
			return CatalogoLegadoTaemoi.KICKBOXING;
		} else if (tipoLower.contains("pilates")) {
			return CatalogoLegadoTaemoi.PILATES;
		} else if (tipoLower.contains("defensa") || tipoLower.contains("femenina")) {
			return CatalogoLegadoTaemoi.DEFENSA_PERSONAL_FEMENINA;
		}

		// Por defecto, asignar Taekwondo
		return CatalogoLegadoTaemoi.TAEKWONDO;
	}

	private void generarUsuarios() {
		if (bootstrapAdminEmail == null || bootstrapAdminEmail.isBlank()
				|| bootstrapAdminPassword == null || bootstrapAdminPassword.isBlank()) {
			logger.warn("No se ha configurado APP_BOOTSTRAP_ADMIN_EMAIL/APP_BOOTSTRAP_ADMIN_PASSWORD. "
					+ "No se creara ningun administrador por defecto en una base de datos vacia.");
			return;
		}

		crearUsuarioSiNoExiste(
				bootstrapAdminEmail,
				bootstrapAdminNombre,
				bootstrapAdminApellidos,
				bootstrapAdminPassword,
				RolMembresia.PROPIETARIO);
	}

	/** Crea el usuario con la membresía {@code rol} en la organización por defecto (la del arranque). */
	private void crearUsuarioSiNoExiste(String email, String nombre, String apellidos, String contrasena,
			RolMembresia rol) {
		String normalizedEmail = EmailUtils.normalizeEmail(email);
		if (usuarioRepository.findByEmailIgnoreCase(normalizedEmail).isEmpty()) {
			Usuario usuario = new Usuario();
			usuario.setNombre(nombre);
			usuario.setApellidos(apellidos);
			usuario.setEmail(normalizedEmail);
			usuario.setContrasena(passwordEncoder.encode(contrasena));
			usuario.setAuthProvider(AuthProvider.LOCAL);
			Long organizacionId = resolutorOrganizacion.getOrganizacionPorDefecto();
			usuario.setUltimaOrganizacionId(organizacionId);
			usuarioRepository.save(usuario);
			membresiaService.asegurarMembresia(usuario.getId(), organizacionId, rol);
		}
	}

	/**
	 * Genera los grados si no existen en la base de datos.
	 */
	private void generarGrados() {
		// Sin uso desde V23 (que siembra los grados de Taemoi con su sistema): solo una base sin grados.
		for (String codigo : CatalogoLegadoTaemoi.codigosGrado()) {
			if (!gradoRepository.existsByCodigo(codigo)) {
				Grado nuevoGrado = new Grado();
				nuevoGrado.setCodigo(codigo);
				nuevoGrado.setNombre(CatalogoLegadoTaemoi.nombreGradoLegado(codigo));
				// Vínculo con el molde (V32_16): los códigos legados son los de taekwondo.
				nuevoGrado.setDeporteGrado(deporteGradoRepository.porCodigo(CatalogoLegadoTaemoi.TAEKWONDO, codigo)
						.orElseThrow(() -> new IllegalStateException("El grado sembrado '" + codigo
								+ "' no existe en el molde de grados del deporte '" + CatalogoLegadoTaemoi.TAEKWONDO
								+ "': sin vínculo con el catálogo el grado no se puede crear.")));
				gradoRepository.save(nuevoGrado);
			}
		}
	}

	/**
	 * Categorías de competición de taekwondo (las del antiguo {@code TipoCategoria}), con su disciplina y su
	 * rango de edad (catálogo de V28) para que se sigan asignando por edad.
	 */
	private void generarCategorias() {
		var taekwondo = catalogoDisciplinas.buscarPorCodigo(CatalogoLegadoTaemoi.TAEKWONDO).orElse(null);
		int orden = 1;
		for (CatalogoLegadoTaemoi.CategoriaLegado legado : CatalogoLegadoTaemoi.CATEGORIAS_TAEKWONDO) {
			if (!categoriaRepository.existsByNombre(legado.nombre())) {
				Categoria categoria = new Categoria();
				categoria.setNombre(legado.nombre());
				categoria.setDisciplina(taekwondo);
				categoria.setEdadMin(legado.edadMin());
				categoria.setEdadMax(legado.edadMax());
				categoria.setOrden(orden);
				categoriaRepository.save(categoria);
			}
			orden++;
		}
	}

	private void crearTurno(String dia, String horaInicio, String horaFin, Grupo grupo, String tipo) {
		Turno nuevoTurno = new Turno();
		nuevoTurno.setDiaSemana(dia);
		nuevoTurno.setHoraInicio(horaInicio);
		nuevoTurno.setHoraFin(horaFin);
		nuevoTurno.setTipo(tipo);
		nuevoTurno.setGrupo(grupo);
		turnoRepository.save(nuevoTurno);
	}

	/**
	 * Genera los productos básicos necesarios para el funcionamiento del sistema, ya clasificados en el
	 * catálogo (codigo y tipo, V27). Un producto se da por existente si ya hay uno con su codigo o, como
	 * antes de V27, con su concepto (la resincronización de V24 lo clasifica):
	 * - MENSUALIDAD: Producto genérico para mensualidades (precio base 28€)
	 * - LICENCIA FEDERATIVA: Alta de licencia federativa (sin coste adicional, 0€)
	 * - RESERVA DE PLAZA: Reserva de plaza para nuevos alumnos (10€)
	 * - TARIFA COMPETIDOR TAEKWONDO / KICKBOXING (20€), enlazados a su disciplina
	 */
	private void generarProductosBasicos() {
		crearProductoSiNoExiste("MENSUALIDAD", TipoProducto.MENSUALIDAD, "MENSUALIDAD", 28.0);
		crearProductoSiNoExiste("LICENCIA_FEDERATIVA", TipoProducto.LICENCIA, "LICENCIA FEDERATIVA", 0.0);
		crearProductoSiNoExiste("RESERVA_PLAZA", TipoProducto.RESERVA_PLAZA, "RESERVA DE PLAZA", 10.0);
		// Competidor: el de la disciplina (enlace, codigo o concepto) o uno nuevo enlazado a ella.
		for (String disciplina : List.of("TAEKWONDO", "KICKBOXING")) {
			if (catalogoDisciplinas.buscarPorCodigo(disciplina).isPresent()) {
				productosCatalogo.asegurarProductoCompetidor(disciplina);
			} else {
				crearProductoSiNoExiste("COMPETIDOR_" + disciplina, TipoProducto.COMPETIDOR,
						"TARIFA COMPETIDOR " + disciplina, ProductosCatalogoService.PRECIO_LEGADO_COMPETIDOR);
			}
		}
	}

	/**
	 * Crea un producto si no existe en la base de datos (ni con su codigo ni con su concepto).
	 *
	 * @param codigo   El codigo del catálogo.
	 * @param tipo     El tipo del catálogo.
	 * @param concepto El concepto/nombre del producto.
	 * @param precio   El precio del producto.
	 */
	private void crearProductoSiNoExiste(String codigo, TipoProducto tipo, String concepto, Double precio) {
		if (productoRepository.findByCodigo(codigo).isEmpty()
				&& productoRepository.findFirstByConcepto(concepto).isEmpty()) {
			Producto producto = new Producto();
			producto.setConcepto(concepto);
			producto.setPrecio(precio);
			producto.setCodigo(codigo);
			producto.setTipo(tipo);
			productoRepository.save(producto);
		}
	}

}
