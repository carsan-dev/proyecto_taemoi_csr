import { Directive, ElementRef, OnInit, OnDestroy, ViewChild, inject } from '@angular/core';
import { Location } from '@angular/common';
import { EMPTY, Observable, ReplaySubject, Subject, Subscription, concat, defer, forkJoin, of, throwError } from 'rxjs';
import { finalize, catchError, filter, map, share, takeUntil, tap } from 'rxjs/operators';
import {
  FormBuilder,
  FormGroup,
  Validators,
  AbstractControl,
} from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { EndpointsService } from '../../servicios/endpoints/endpoints.service';
import { RolFamiliar } from '../../enums/rol-familiar';
import { ProductoAlumnoDTO } from '../../interfaces/producto-alumno-dto';
import { AlumnoDeporteDTO } from '../../interfaces/alumno-deporte-dto';
import { getDeporteLabel } from '../../enums/deporte';
import { CatalogoService } from '../../features/catalogo/catalogo.service';
import { claseCssDisciplina, cuantiaEstandar } from '../../features/catalogo/catalogo-reglas';
import { CatalogoTarifa } from '../../features/catalogo/catalogo.models';
import { ofreceDerechoExamenManual, ofreceRecompensa } from '../../features/catalogo/legado-taemoi';
import { formatDate } from '../../utilities/formatear-fecha';
import { getGradoTextStyle, getGradoNombreParaDeporte } from '../../utilities/grado-colors';
import { calcularCategoriaPorEdad } from '../../utilities/categoria-por-edad';
import { colorGradoRojo, colorGradoRojoInicial, esSiguienteGradoRojo } from '../../utilities/grado-progresion';
import { AlumnoService } from '../../features/alumno/services/alumno.service';
import { PageScrollService } from '../../servicios/generales/page-scroll.service';
import { attachSwalSelectSearch } from '../../utils/swal-search.util';
import { importeCargo } from '../../utils/importe-cargo';
import {
  SUBIDA_DOCUMENTO,
  SUBIDA_IMAGEN,
  mensajeErrorSubida,
  prepararFicheroParaSubida,
  reiniciarSelectorArchivo,
} from '../../utils/subida-archivos.util';
import { mensajeDeError } from '../../servicios/endpoints/caja.service';
import { LecturasPanelService } from '../carga/lecturas-panel.service';
import { alLlegar } from '../conflicto/al-llegar';
import { esConflictoDeEdicion } from '../conflicto/comparar-edicion';
import { ConflictoEdicionService, DesenlaceConflicto } from '../conflicto/conflicto-edicion.service';
import { DIALOGOS_FICHA } from './dialogos-ficha.port';
import {
  CuerpoFicha,
  DATOS_FICHA,
  DATOS_OBSERVACIONES,
  GuardadoDeFicha,
  ObservacionesFicha,
  observacionesDe,
} from './ficha-conflicto';

/** Outcome of requesting an alumno from the route (loaded, or the request failed) */
interface ResultadoCargaAlumno {
  alumno: any;
  error: boolean;
}

/**
 * Lógica de la ficha del alumno (cargas, guardados, validaciones, cobros, tarifas, subidas, reservas y navegación entre
 * alumnos), sin plantilla. Era la ficha de hoy (`EditarAlumnoComponent`); con la retirada del diseño anterior (8b-Z,
 * decisión 333) solo queda como base de la ficha del panel nuevo (`FichaAlumnoComponent`), que pone la plantilla.
 */
@Directive()
export class FichaAlumnoBase implements OnInit, OnDestroy {
  private fichaActual: any = null;
  /** La ficha tal como llegó de la API: va en `alumnoLeido` al guardar. Es una copia, lo que cambie `alumno` no la toca. */
  private fichaLeida: any = null;
  /** `fichaLeida` al empezar la edición en línea: releer a mitad no la cambia, así un cambio ajeno da 409. */
  private leidaAlEditar: any = null;
  /** El último alumno enseñado: de él es lo que se está escribiendo, también con la ficha en nulo mientras carga otra. */
  private idMostrado: number | null = null;
  /** El alumno de la ruta: el que se ve o el que se está abriendo. En nulo si la ficha no se ha abierto por la ruta. */
  private idRuta: number | null = null;
  /** Se pasa a otro alumno: cambia la ruta o se enseña el otro. */
  protected readonly cambioDeAlumno = new Subject<void>();
  private readonly conflictos = inject(ConflictoEdicionService);
  private readonly lecturas = inject(LecturasPanelService);
  private readonly navegacion = inject(Router);
  /** El 409 que se está resolviendo: uno para toda la ficha, así nunca hay dos ventanas. */
  private conflicto?: Subscription;
  /** Lo cierra si lo que se guardaba se ha descartado; con un reenvío en camino, espera a su resultado. */
  private soltarSiNoSigue?: () => void;
  /** Sube al pasar a otro alumno o salir de la ficha: distingue lo que llega tarde, también si se vuelve al mismo. */
  private visita = 0;
  get alumno(): any {
    return this.fichaActual;
  }
  set alumno(ficha: any) {
    const esOtro = !!ficha && ficha.id !== this.idMostrado;
    if (esOtro) {
      // Otro alumno: nada de lo escrito (ni la foto elegida) para el anterior. Releer el mismo lo conserva.
      this.descartarSinGuardar();
      if (this.idMostrado !== null) {
        this.vaciarListas();
      }
      this.idMostrado = ficha.id;
    }
    this.fichaActual = ficha;
    this.fichaLeida = ficha ? { ...ficha } : null;
    if (esOtro) {
      this.cambioDeAlumno.next();
    }
  }
  /** Las listas del alumno anterior: si las del nuevo tardan o fallan, no se queda con sus cargos ni sus deportes. */
  private vaciarListas(): void {
    this.documentosAlumno = [];
    this.productosAlumno = [];
    this.productosPaginados = [];
    this.paginaActualProductos = 1;
    this.totalPaginasProductos = 0;
    this.convocatoriasDelAlumno = [];
    this.recalcularResumenConvocatoriasPorDeporte();
    this.deportesDelAlumno = [];
    this.deporteActivo = '';
    this.deportesDisponibles = [];
    this.gruposDelAlumno = [];
    this.turnosDelAlumno = [];
  }
  /** Lo que se estaba editando sin guardar: datos, lo de cada deporte, formulario y diálogos con campos. */
  private descartarSinGuardar(): void {
    this.cancelBasicInfoChanges();
    this.imagenPreview = null;
    this.mostrarFormulario = false;
    this.guardandoObservaciones = false;
    this.guardandoDatos = false;
    // Van por código de deporte: el siguiente alumno puede practicar el mismo.
    this.pendingTarifaChanges.clear();
    this.pendingLicenciaChanges.clear();
    this.pendingCompetidorChanges.clear();
    this.pendingGradoChanges.clear();
    this.pendingEstadisticasChanges.clear();
    this.cerrarModalAgregarDeporte();
    this.cerrarModalActualizarGrado();
    this.cerrarModalConvocatorias();
    this.cerrarModalEliminarConvocatorias();
    this.deporteParaConvocatoria = '';
    this.cerrarModalWhatsapp();
    this.whatsappTelefonoSeleccionado = null;
    this.whatsappMensaje = '';
    this.whatsappDocumentosSeleccionados = new Set<number>();
  }
  cargando: boolean = true; // Loading state - start as true to show skeleton immediately
  refrescando: boolean = false;

  // Pagination - each page represents one alumno
  paginaActual: number = 1;
  totalPaginas: number = 0;
  tamanoPagina: number = 1;
  alumnosIds: number[] = []; // List of all alumno IDs for navigation
  private alumnosIds$?: Observable<number[]>; // Last requested list of IDs (replayed to late subscribers)

  // Subscriptions management
  private routeSubscription?: Subscription;
  private escuchandoRuta = false;

  // Control de formulario
  mostrarFormulario: boolean = false;
  alumnoForm: FormGroup;
  readonly catalogo = inject(CatalogoService);
  /**
   * Diálogos y toasts (8b-D2b): SweetAlert2 tal cual por defecto; la ficha nueva del panel da los suyos.
   */
  protected readonly dialogos = inject(DIALOGOS_FICHA);
  imagenPreview: string | null = null;

  // Otras propiedades
  alumnoId: number | null = null;
  tipoTarifaEditado: boolean = false;
  mostrarInactivos: boolean = false;
  observacionesDraft: string = '';
  guardandoObservaciones: boolean = false;

  // Opciones de dropdown
  rolesFamiliares = Object.values(RolFamiliar);

  // Productos del alumno
  productosAlumno: ProductoAlumnoDTO[] = [];
  productosPaginados: ProductoAlumnoDTO[] = [];
  paginaActualProductos = 1;
  tamanoPaginaProductos = 4;
  totalPaginasProductos = 0;
  pagandoProductos = new Set<number>();

  // Convocatorias
  convocatoriasDisponibles: any[] = [];
  convocatoriasDelAlumno: any[] = [];
  proximaConvocatoriaPorDeporte: Record<string, any | null> = {};
  cantidadConvocatoriasProximasPorDeporte: Record<string, number> = {};
  convocatoriaActual: any | null = null;
  mostrarModalConvocatorias = false;
  mostrarModalEliminarConvocatorias = false;
  documentosAlumno: any[] = [];
  mostrarTodosDocumentos = false;
  readonly documentosVisiblesInicial = 5;
  mostrarModalWhatsapp = false;
  whatsappTelefonoSeleccionado: string | number | null = null;
  whatsappMensaje = '';
  whatsappDocumentosSeleccionados = new Set<number>();
  private readonly whatsappMensajePlantilla = 'Hola, te env\u00edo la documentaci\u00f3n.';

  // Multi-sport properties
  deportesDelAlumno: AlumnoDeporteDTO[] = [];
  deporteActivo: string = '';
  mostrarModalAgregarDeporte = false;
  mostrarModalActualizarGrado = false;
  nuevoDeporte: string = '';
  gradoInicialDeporte: string = '';
  fechaAltaDeporte: string = '';
  fechaAltaInicialDeporte: string = '';
  fechaGradoDeporte: string = '';
  deporteParaActualizarGrado: string = '';
  nuevoGradoActualizar: string = '';
  fechaGradoActualizar: string = '';
  deporteParaConvocatoria: string = '';
  convocatoriasFiltradasPorDeporte: any[] = [];

  // Pending changes for batch updates (per deporte)
  pendingTarifaChanges: Map<string, {
    tipoTarifa?: string;
    cuantiaTarifa?: number;
    rolFamiliar?: string;
    grupoFamiliar?: string;
  }> = new Map();

  pendingLicenciaChanges: Map<string, {
    tieneLicencia?: boolean;
    numeroLicencia?: number;
    fechaLicencia?: string;
  }> = new Map();

  pendingCompetidorChanges: Map<string, {
    competidor?: boolean;
    fechaAltaCompeticion?: string;
    fechaAltaCompetidorInicial?: string;
    categoria?: string;
    peso?: number;
    fechaPeso?: string;
  }> = new Map();

  pendingGradoChanges: Map<string, {
    fechaGrado?: string;
  }> = new Map();

  pendingEstadisticasChanges: Map<string, {
    fechaAlta?: string;
    fechaBaja?: string;
    fechaAltaInicial?: string;
  }> = new Map();

  deportesDisponibles: string[] = [];

  // Pending changes for basic info (inline editing)
  pendingBasicInfoChanges: {
    nombre?: string;
    apellidos?: string;
    direccion?: string;
    fechaNacimiento?: string;
    nif?: string;
    email?: string;
    telefono?: string;
    telefono2?: string;
    responsableLegalNombre?: string;
    responsableLegalNif?: string;
    autorizacionWeb?: boolean;
    fechaBaja?: string;
    observaciones?: string;
  } = {};
  editingBasicInfo: boolean = false;
  guardandoDatos: boolean = false;

  // Validation errors for basic info fields
  basicInfoErrors: {
    nombre?: string;
    apellidos?: string;
    direccion?: string;
    fechaNacimiento?: string;
    nif?: string;
    email?: string;
    telefono?: string;
    telefono2?: string;
    responsableLegalNif?: string;
  } = {};
  private readonly basicInfoValidators: Record<string, (value: any) => string | null> = {
    nombre: (value) => (this.isBlank(value) ? 'El nombre es obligatorio' : null),
    apellidos: (value) => (this.isBlank(value) ? 'Los apellidos son obligatorios' : null),
    direccion: (value) => (this.isBlank(value) ? 'La dirección es obligatoria' : null),
    fechaNacimiento: (value) => (value ? null : 'La fecha de nacimiento es obligatoria'),
    nif: (value) => this.validateNif(value),
    email: (value) => this.validateEmail(value),
    telefono: (value) => this.validateTelefono(value, true),
    telefono2: (value) => this.validateTelefono(value, false),
    responsableLegalNif: (value) => this.isBlank(value) ? null : this.validateNif(value),
  };

  // Categorias for Taekwondo competitors (must match database categoria.nombre values)
  categorias = [
    'Infantil',
    'Precadete',
    'Cadete',
    'Junior',
    'Senior'
  ];
  readonly claseCssDisciplina = claseCssDisciplina;

  // Grupos y Turnos
  gruposDelAlumno: any[] = [];
  turnosDelAlumno: any[] = [];
  todosLosGrupos: any[] = [];
  todosLosTurnos: any[] = [];
  private catalogoGruposTurnosCargado: boolean = false;

  // Para manipular el input file
  @ViewChild('inputFile', { static: false }) inputFile!: ElementRef;

  // Alumno a editar (cuando abrimos el formulario)
  alumnoEditado: any = {
    tipoTarifa: null,
    tipoGrado: null,
  };

  constructor(
    private readonly endpointsService: EndpointsService,
    private readonly alumnoService: AlumnoService,
    private readonly fb: FormBuilder,
    private readonly router: Router,
    private readonly route: ActivatedRoute,
    private readonly location: Location,
    private readonly scrollService: PageScrollService
  ) {
    this.cambioDeAlumno.subscribe(() => this.dejarDeVer());
    this.alumnoForm = this.fb.group(
      {
        nombre: ['', Validators.required],
        apellidos: ['', Validators.required],
        direccion: ['', Validators.required],
        fechaNacimiento: ['', Validators.required],
        nif: [
          '',
          [Validators.pattern(String.raw`^[0-9XYZxyz][0-9]{7}[A-Za-z]$`)],
        ],
        email: ['', [Validators.required, Validators.email]],
        telefono: [
          '',
          [
            Validators.required,
            Validators.pattern(String.raw`^\d+$`),
            Validators.maxLength(9),
          ],
        ],
        telefono2: [
          '',
          [
            Validators.pattern(String.raw`^\d+$`),
            Validators.maxLength(9),
          ],
        ],
        responsableLegalNombre: ['', Validators.maxLength(180)],
        responsableLegalNif: ['', Validators.pattern(String.raw`^[0-9XYZxyz][0-9]{7}[A-Za-z]$`)],
        deporte: [''], // DEPRECATED: No longer required - managed via tabs
        fechaBaja: [''],
        autorizacionWeb: [true, Validators.required],
        grado: [''], // DEPRECATED: No longer required - managed via tabs
        aptoParaExamen: [false], // DEPRECATED: No longer required - managed via tabs
        observaciones: [''],
      }
    );
  }

  ngOnInit(): void {
    this.cargarCatalogoGruposYTurnos();

    // Load the list of IDs and, in parallel, the alumno of the route
    this.cargarTodosLosAlumnosIds();

    // Per-sport fields (tipoTarifa, competidor, tieneLicencia) are now managed in sport tabs
    // No longer need valueChanges subscriptions in the general form
  }


  /**
   * Loads all alumno IDs to know the total count and which alumno corresponds to each page
   * Page 1 = first alumno, Page 2 = second alumno, etc.
   * Only the IDs are requested (same filter and order as the full list), and the route is
   * handled right away: the alumno is requested in parallel instead of after the list.
   * @param callback Optional callback to execute after IDs are loaded
   */
  cargarTodosLosAlumnosIds(callback?: () => void): void {
    const ids$ = this.endpointsService.obtenerIdsAlumnos(this.mostrarInactivos).pipe(
      share({
        connector: () => new ReplaySubject<number[]>(1),
        resetOnError: false,
        resetOnComplete: false,
        resetOnRefCountZero: false,
      })
    );
    this.alumnosIds$ = ids$;

    ids$.subscribe({
      next: (ids: number[]) => {
        this.alumnosIds = ids;
        this.totalPaginas = this.alumnosIds.length;

        // Execute callback if provided
        if (callback) {
          callback();
        }
      },
      error: () => {
        this.cargando = false;
        this.dialogos.fire({
          title: 'Error',
          text: 'No se pudo obtener la lista de alumnos.',
          icon: 'error',
        });
      },
    });

    // Set up route parameter subscription (only once). The flag is set before subscribing because
    // the route may emit synchronously and reload the IDs before the subscription is returned.
    if (!this.escuchandoRuta) {
      this.escuchandoRuta = true;
      this.setupRouteSubscription();
    }
  }

  /**
   * Sets up subscription to route parameters to handle navigation
   */
  private setupRouteSubscription(): void {
    // Unsubscribe from previous subscription if it exists
    if (this.routeSubscription) {
      this.routeSubscription.unsubscribe();
    }

    // Create new subscription
    this.routeSubscription = this.route.params.subscribe((params) => {
      const idParam = +params['id'];

      if (idParam) {
        this.procesarParametroRuta(idParam);
      } else {
        // No ID in URL, navigate to first alumno by its ID (once the list is known)
        this.alumnosIds$!.subscribe({
          next: () => {
            if (this.alumnosIds.length > 0) {
              const firstAlumnoId = this.alumnosIds[0];
              this.router.navigate(['/alumnosEditar', firstAlumnoId], { replaceUrl: true });
            }
          },
          error: () => {
            // Already reported by cargarTodosLosAlumnosIds
          },
        });
      }
    });
  }

  ngOnDestroy(): void {
    this.dejarDeVer();
    // Clean up subscription
    if (this.routeSubscription) {
      this.routeSubscription.unsubscribe();
    }
  }

  /**
   * Process the route parameter - always treated as an alumno ID.
   * The alumno is requested right away, in parallel with the list of IDs; it is shown once
   * its position in that list is known, as before.
   */
  private procesarParametroRuta(idParam: number): void {
    this.idRuta = idParam;
    // Set loading to true and clear alumno data immediately when route changes
    this.cargando = true;
    this.refrescando = false;
    this.alumno = null;
    this.cambioDeAlumno.next();

    const alumno$ = this.endpointsService.obtenerAlumnoPorId(idParam).pipe(
      map((alumno: any): ResultadoCargaAlumno => ({ alumno, error: false })),
      catchError(() => of<ResultadoCargaAlumno>({ alumno: null, error: true }))
    );

    forkJoin([this.alumnosIds$!, alumno$]).subscribe({
      next: ([, resultado]) => {
        // Llega tarde: la ruta ya es de otro alumno.
        if (this.esDeOtraRuta(idParam)) {
          return;
        }
        // Check if this alumno ID exists in our current list
        const pageIndex = this.alumnosIds.indexOf(idParam);

        if (pageIndex === -1) {
          // ID not found in current list - might be a new alumno or inactive alumno
          this.intentarCargarAlumnoNoEncontrado(idParam, resultado);
        } else {
          // It's an alumno ID that exists in our list
          // Calculate the page number (1-indexed) for pagination display
          const pageNumber = pageIndex + 1;
          this.paginaActual = pageNumber;

          // Show this alumno
          this.mostrarAlumnoCargado(idParam, resultado);
        }
      },
      error: () => {
        // The list of IDs could not be loaded (already reported by cargarTodosLosAlumnosIds)
        this.cargando = false;
      },
    });
  }

  /**
   * Handles an alumno that wasn't found in the current alumnosIds array.
   * This handles cases where:
   * - A newly created alumno is being accessed
   * - An inactive alumno is being accessed while mostrarInactivos is false
   */
  private intentarCargarAlumnoNoEncontrado(alumnoId: number, resultado: ResultadoCargaAlumno): void {
    if (resultado.error) {
      // Alumno doesn't exist - stop loading
      this.cargando = false;

      // Show error and navigate to first alumno if available
      this.dialogos.fire({
        title: 'Alumno no encontrado',
        text: 'El alumno solicitado no existe.',
        icon: 'error',
        timer: 2000,
      });
      if (this.alumnosIds.length > 0) {
        const firstAlumnoId = this.alumnosIds[0];
        this.router.navigate(['/alumnosEditar', firstAlumnoId], { replaceUrl: true });
      }
      return;
    }

    // Alumno exists! Check if we need to toggle inactive filter
    const alumnoResponse = resultado.alumno;
    const esInactivo = alumnoResponse.activo === false || alumnoResponse.fechaBaja != null;

    if (esInactivo && !this.mostrarInactivos) {
      // This is an inactive alumno but we're not showing inactive ones
      // Toggle the filter and reload the list
      this.mostrarInactivos = true;
      this.cargarTodosLosAlumnosIds(() => {
        this.navegarAAlumno(alumnoId, alumnoResponse);
      });
    } else {
      // Alumno exists and matches our filter, but wasn't in the array
      // This means the array needs to be refreshed (e.g., newly created alumno)
      this.cargarTodosLosAlumnosIds(() => {
        this.navegarAAlumno(alumnoId, alumnoResponse);
      });
    }
  }

  /**
   * Navigates to a specific alumno by ID, updating the page number accordingly
   */
  private navegarAAlumno(alumnoId: number, alumnoCargado: any): void {
    // La lista llega tarde: la ruta ya es de otro alumno.
    if (this.esDeOtraRuta(alumnoId)) {
      return;
    }
    const pageIndex = this.alumnosIds.indexOf(alumnoId);
    if (pageIndex === -1) {
      // Still not found after refresh - navigate to first alumno if available
      if (this.alumnosIds.length > 0) {
        const firstAlumnoId = this.alumnosIds[0];
        this.router.navigate(['/alumnosEditar', firstAlumnoId], { replaceUrl: true });
      }
    } else {
      const pageNumber = pageIndex + 1;
      this.paginaActual = pageNumber;
      this.router.navigate(['/alumnosEditar', alumnoId], { replaceUrl: true });
      // Already loaded: no need to request it again
      this.mostrarAlumnoCargado(alumnoId, { alumno: alumnoCargado, error: false });
    }
  }

  /**
   * Shows an alumno requested by procesarParametroRuta, with the same outcome as cargarAlumno
   */
  private mostrarAlumnoCargado(id: number, resultado: ResultadoCargaAlumno): void {
    if (resultado.error) {
      this.dialogos.fire({
        title: 'Error',
        text: `No se pudo cargar el alumno con ID ${id}`,
        icon: 'error',
      });
    } else {
      this.aplicarAlumnoCargado(resultado.alumno);
    }
    this.cargando = false;
    this.refrescando = false;
  }

  /** Si la ruta ya es de otro alumno: lo que llegue de este no se enseña. */
  private esDeOtraRuta(id: number): boolean {
    return this.idRuta !== null && this.idRuta !== id;
  }

  /** Si ya no se ve a ese alumno: se ve otro o se está abriendo. */
  private yaNoSeVe(id: number | null): boolean {
    return (this.alumno?.id ?? id) !== id || (this.idRuta ?? id) !== id;
  }

  /**
   * Una lectura de las listas de un alumno, solo mientras se le ve: al pasar a otro se anula la petición, así que ni se
   * pinta ni se avisa de su fallo (tampoco el interceptor de errores).
   */
  private leerMientrasSeVea<T>(id: number, leer: () => Observable<T>): Observable<T> {
    return defer(() => (this.yaNoSeVe(id) ? EMPTY : leer())).pipe(
      takeUntil(this.cambioDeAlumno.pipe(filter(() => this.yaNoSeVe(id))))
    );
  }

  /** El alumno al que se refiere un diálogo: se fija al abrirlo, porque sigue abierto si se pasa a otro. */
  private idEnPantalla(): number {
    return this.alumno?.id ?? this.alumnoId;
  }

  /** Al aceptar un diálogo abierto para `id`: si ya no se ve a ese alumno, avisa y no hay que enviar nada. */
  avisarSiYaNoSeVe(id: number, texto: string): boolean {
    // Con la ficha en nulo aún se está cargando, aunque sea la suya de vuelta.
    const seVe = !this.yaNoSeVe(id) && (this.alumno || this.idRuta === null);
    if (seVe) {
      return false;
    }
    this.dialogos.fire({ title: 'Error', text: texto, icon: 'error' });
    return true;
  }

  /** Tras cambiar los deportes o el estado de un alumno: se relee, si aún se le ve. */
  private releerFichaYDeportes(id: number): void {
    if (this.yaNoSeVe(id)) {
      return;
    }
    this.cargarAlumno(id);
    this.cargarDeportesDelAlumno(id);
  }

  cargarAlumno(id: number, afterLoad?: () => void): void {
    if (this.esDeOtraRuta(id)) {
      return;
    }
    const cargaInicial = !this.alumno || Number(this.alumno.id) !== id;
    this.cargando = cargaInicial;
    this.refrescando = !cargaInicial;
    this.endpointsService.obtenerAlumnoPorId(id)
      .pipe(finalize(() => {
        // `cargando` y `refrescando` ya son de la carga del otro alumno: los quita ella.
        if (this.esDeOtraRuta(id)) {
          return;
        }
        this.cargando = false;
        this.refrescando = false;
        afterLoad?.();
      }))
      .subscribe({
        next: (alumnoResponse: any) => {
          if (!this.esDeOtraRuta(id)) {
            this.aplicarAlumnoCargado(alumnoResponse);
          }
        },
        error: (error) => {
          if (this.esDeOtraRuta(id)) {
            return;
          }
          this.dialogos.fire({
            title: 'Error',
            text: `No se pudo cargar el alumno con ID ${id}`,
            icon: 'error',
          });
        },
    });
  }

  protected aplicarAlumnoCargado(alumnoResponse: any): void {
    this.alumno = alumnoResponse;
    this.alumnoId = this.alumno.id;
    this.observacionesDraft = this.alumno.observaciones ?? '';

    // Obtener productos del alumno, convocatorias, etc.
    if (this.alumnoId) {
      this.cargarDocumentosAlumno(this.alumnoId);
      this.obtenerProductosAlumno(this.alumnoId);
      this.cargarConvocatoriasDelAlumno(this.alumnoId);
      this.cargarCatalogoGruposYTurnos();
      this.cargarDeportesDelAlumno(this.alumnoId);
      this.cargarGruposYTurnos(this.alumnoId);
    }
  }

  private cargarDocumentosAlumno(alumnoId: number): void {
    this.leerMientrasSeVea(alumnoId, () => this.endpointsService.obtenerDocumentosDeAlumno(alumnoId))
      .subscribe({
        next: (docs) => {
          this.documentosAlumno = docs;
        },
        error: () => {
          this.documentosAlumno = [];
        },
      });
  }


  /**
   * Changes to a different page (alumno) in the pagination
   * @param pageNumber The page number (1-indexed)
   */
  cambiarPagina(pageNumber: number): void {
    if (this.cargando || pageNumber === this.paginaActual) {
      return;
    }
    if (pageNumber < 1 || pageNumber > this.totalPaginas) {
      return; // Invalid page number
    }

    // Convert page number to alumno ID
    const alumnoId = this.alumnosIds[pageNumber - 1]; // Arrays are 0-indexed

    // Navigate using the alumno ID, not the page number
    this.router.navigate(['/alumnosEditar', alumnoId]);
  }

  obtenerProductosAlumno(alumnoId: number) {
    this.leerMientrasSeVea(alumnoId, () => this.endpointsService.obtenerProductosDelAlumno(alumnoId)).subscribe({
      next: (productos) => {
        // Reverse order to show most recent products first
        const productosOrdenados = [...productos].reverse();
        this.productosAlumno = productosOrdenados;
        this.totalPaginasProductos = Math.ceil(this.productosAlumno.length / this.tamanoPaginaProductos);
        this.cambiarPaginaProductos(1);
      },
      error: () => {
        this.dialogos.fire({
          title: 'Error',
          text: 'No se pudieron obtener los productos del alumno.',
          icon: 'error',
        });
      },
    });
  }

  cambiarPaginaProductos(pageNumber: number): void {
    if (pageNumber >= 1 && pageNumber <= this.totalPaginasProductos) {
      this.paginaActualProductos = pageNumber;
      const start = (pageNumber - 1) * this.tamanoPaginaProductos;
      const end = start + this.tamanoPaginaProductos;
      this.productosPaginados = this.productosAlumno.slice(start, end);
    }
  }

  pagarProducto(producto: ProductoAlumnoDTO): void {
    if (producto.pagado || this.pagandoProductos.has(producto.id)) {
      return;
    }

    const id = this.idEnPantalla();
    this.dialogos.fire({
      title: 'Marcar como pagado',
      text: `¿Quieres marcar como pagado "${producto.concepto}"?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, marcar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#28a745',
      focusConfirm: false,
      returnFocus: false,
    }).then((result) => {
      if (!result.isConfirmed || this.avisarSiYaNoSeVe(id, 'No se pudo marcar como pagado')) {
        return;
      }

      this.pagandoProductos.add(producto.id);
      const productoActualizado: ProductoAlumnoDTO = {
        ...producto,
        pagado: true,
        fechaPago: producto.fechaPago ?? new Date(),
      };

      this.endpointsService
        .actualizarProductoAlumno(producto.id, productoActualizado)
        .pipe(finalize(() => this.pagandoProductos.delete(producto.id)))
        .subscribe({
          next: (respuesta) => {
            const productoFinal = respuesta ?? productoActualizado;
            this.actualizarProductoEnListas(productoFinal);
            if (id && !this.yaNoSeVe(id) && this.isProductoQueAfectaGrado(productoFinal)) {
              this.cargarDeportesDelAlumno(id, true);
            }
            this.dialogos.toastExito('Producto marcado como pagado y grado actualizado');
          },
          error: () => {
            this.dialogos.toastError('No se pudo marcar como pagado');
          },
        });
    });
  }

  isPagandoProducto(productoId: number): boolean {
    return this.pagandoProductos.has(productoId);
  }

  actualizarProductoEnListas(productoActualizado: ProductoAlumnoDTO): void {
    const index = this.productosAlumno.findIndex((item) => item.id === productoActualizado.id);
    if (index !== -1) {
      this.productosAlumno[index] = productoActualizado;
    }
    const indexPaginado = this.productosPaginados.findIndex((item) => item.id === productoActualizado.id);
    if (indexPaginado !== -1) {
      this.productosPaginados[indexPaginado] = productoActualizado;
    }
  }

  private isProductoQueAfectaGrado(producto: ProductoAlumnoDTO): boolean {
    const concepto = (producto?.concepto ?? '').toUpperCase();
    return concepto.includes('RECOMPENSA') || concepto.includes('DERECHO A EXAMEN');
  }

  /**
   * Carga la lista de convocatorias a las que pertenece el alumno.
   */
  cargarConvocatoriasDelAlumno(alumnoId: number): void {
    this.leerMientrasSeVea(alumnoId, () => this.endpointsService.obtenerConvocatoriasDeAlumno(alumnoId)).subscribe({
      next: (convocatorias) => {
        this.convocatoriasDelAlumno = convocatorias;
        this.recalcularResumenConvocatoriasPorDeporte();
      },
      error: () => {
        this.convocatoriasDelAlumno = [];
        this.recalcularResumenConvocatoriasPorDeporte();
      },
    });
  }

  getProximaConvocatoriaPorDeporte(deporte: string): any | null {
    const key = this.normalizarClaveDeporte(deporte);
    return this.proximaConvocatoriaPorDeporte[key] ?? null;
  }

  getCantidadConvocatoriasProximasPorDeporte(deporte: string): number {
    const key = this.normalizarClaveDeporte(deporte);
    return this.cantidadConvocatoriasProximasPorDeporte[key] ?? 0;
  }

  private recalcularResumenConvocatoriasPorDeporte(): void {
    this.proximaConvocatoriaPorDeporte = {};
    this.cantidadConvocatoriasProximasPorDeporte = {};

    const inicioHoy = new Date();
    inicioHoy.setHours(0, 0, 0, 0);
    const inicioHoyTs = inicioHoy.getTime();

    const agrupadas = new Map<string, any[]>();
    for (const convocatoria of this.convocatoriasDelAlumno ?? []) {
      const deporteKey = this.normalizarClaveDeporte(convocatoria?.deporte);
      if (!deporteKey) {
        continue;
      }
      if (!agrupadas.has(deporteKey)) {
        agrupadas.set(deporteKey, []);
      }
      agrupadas.get(deporteKey)!.push(convocatoria);
    }

    agrupadas.forEach((convocatorias, deporteKey) => {
      const proximas = convocatorias
        .map((conv) => ({
          convocatoria: conv,
          timestamp: this.obtenerTimestampConvocatoria(conv),
        }))
        .filter((item) => item.timestamp !== null && item.timestamp >= inicioHoyTs)
        .sort((a, b) => a.timestamp! - b.timestamp!);

      this.cantidadConvocatoriasProximasPorDeporte[deporteKey] = proximas.length;
      this.proximaConvocatoriaPorDeporte[deporteKey] = proximas[0]?.convocatoria ?? null;
    });
  }

  private normalizarClaveDeporte(deporte: unknown): string {
    return String(deporte ?? '').trim().toUpperCase();
  }

  private obtenerTimestampConvocatoria(convocatoria: any): number | null {
    if (!convocatoria?.fechaConvocatoria) {
      return null;
    }
    const timestamp = new Date(convocatoria.fechaConvocatoria).getTime();
    return Number.isFinite(timestamp) ? timestamp : null;
  }

  // ========== GRUPOS Y TURNOS ==========

  /**
   * Carga los grupos y turnos del alumno y todos los disponibles.
   */
  cargarGruposYTurnos(alumnoId: number): void {
    this.cargarCatalogoGruposYTurnos();

    this.leerMientrasSeVea(alumnoId, () => forkJoin({
      grupos: this.endpointsService
        .obtenerGruposDelAlumnoObservable(alumnoId)
        .pipe(catchError(() => of([]))),
      turnos: this.endpointsService
        .obtenerTurnosDelAlumnoObservable(alumnoId)
        .pipe(catchError(() => of([]))),
    })).subscribe({
      next: ({ grupos, turnos }) => {
        this.gruposDelAlumno = grupos || [];
        this.turnosDelAlumno = turnos || [];
      },
      error: () => {
        this.gruposDelAlumno = [];
        this.turnosDelAlumno = [];
      },
    });
  }

  private cargarCatalogoGruposYTurnos(): void {
    if (this.catalogoGruposTurnosCargado) {
      return;
    }

    let huboError = false;
    forkJoin({
      grupos: this.endpointsService.obtenerResumenGrupos().pipe(
        catchError(() => {
          huboError = true;
          return of([]);
        })
      ),
      turnos: this.endpointsService.obtenerTurnosDTO().pipe(
        catchError(() => {
          huboError = true;
          return of([]);
        })
      ),
    }).subscribe({
      next: ({ grupos, turnos }) => {
        this.todosLosGrupos = grupos || [];
        this.todosLosTurnos = turnos || [];
        this.catalogoGruposTurnosCargado = !huboError;
      },
      error: () => {
        this.todosLosGrupos = [];
        this.todosLosTurnos = [];
        this.catalogoGruposTurnosCargado = false;
      },
    });
  }

  /**
   * Obtiene los grupos del alumno filtrados por deporte.
   */
  getGruposDelDeporte(deporte: string): any[] {
    return this.gruposDelAlumno.filter((g) => g.deporte === deporte);
  }

  /**
   * Obtiene los turnos del alumno filtrados por deporte.
   */
  getTurnosDelDeporte(deporte: string): any[] {
    const gruposDelDeporte = this.getGruposDelDeporte(deporte);
    const gruposIds = new Set(gruposDelDeporte.map((g) => g.id));
    return this.turnosDelAlumno.filter(
      (t) => t.grupoId && gruposIds.has(t.grupoId)
    );
  }

  /**
   * Obtiene los grupos disponibles para añadir (no asignados al alumno) filtrados por deporte.
   */
  getGruposDisponiblesDelDeporte(deporte: string): any[] {
    const gruposAsignados = new Set(this.getGruposDelDeporte(deporte).map((g) => g.id));
    return this.todosLosGrupos.filter(
      (g) => g.deporte === deporte && !gruposAsignados.has(g.id)
    );
  }

  /**
   * Obtiene los turnos disponibles para añadir (no asignados al alumno) filtrados por deporte.
   */
  getTurnosDisponiblesDelDeporte(deporte: string): any[] {
    const gruposDelDeporte = this.getGruposDelDeporte(deporte);
    const gruposIds = new Set(gruposDelDeporte.map((g) => g.id));
    const turnosAsignados = new Set(this.getTurnosDelDeporte(deporte).map((t) => t.id));

    // Solo mostrar turnos que pertenecen a grupos del alumno en este deporte
    return this.todosLosTurnos.filter(
      (t) =>
        t.grupoId &&
        gruposIds.has(t.grupoId) &&
        !turnosAsignados.has(t.id)
    );
  }

  /**
   * Formatea el nombre del turno para mostrar.
   */
  formatTurnoNombre(turno: any): string {
    if (turno.nombre) return turno.nombre;
    const parts = [];
    if (turno.diaSemana) parts.push(turno.diaSemana);
    if (turno.horaInicio) parts.push(turno.horaInicio);
    if (turno.horaFin) parts.push(`- ${turno.horaFin}`);
    return parts.join(' ') || `Turno ${turno.id}`;
  }

  /**
   * Obtiene los turnos del alumno que pertenecen a un grupo específico.
   */
  getTurnosDelGrupo(grupoId: number): any[] {
    return this.turnosDelAlumno.filter((t) => t.grupoId === grupoId);
  }

  /**
   * Obtiene los turnos disponibles para añadir de un grupo específico.
   */
  getTurnosDisponiblesDelGrupo(grupoId: number): any[] {
    const turnosAsignados = new Set(this.getTurnosDelGrupo(grupoId).map((t) => t.id));
    return this.todosLosTurnos.filter(
      (t) => t.grupoId === grupoId && !turnosAsignados.has(t.id)
    );
  }

  /**
   * Añade un grupo al alumno.
   */
  agregarGrupoAlumno(grupoId: number): void {
    const id = this.alumnoId;
    if (!id || !grupoId) return;

    this.endpointsService.asignarAlumnoAGrupo(id, grupoId).subscribe({
      next: () => {
        this.dialogos.toastExito('Grupo añadido');
        this.cargarGruposYTurnos(id);
      },
      error: (error) => {
        this.dialogos.toastError(error.error?.message || 'No se pudo añadir al grupo');
      },
    });
  }

  /**
   * Elimina un grupo del alumno.
   */
  eliminarGrupoAlumno(grupoId: number): void {
    const id = this.alumnoId;
    if (!id || !grupoId) return;

    this.endpointsService.removerAlumnoDeGrupo(id, grupoId).subscribe({
      next: () => {
        this.dialogos.toastExito('Grupo eliminado');
        this.cargarGruposYTurnos(id);
      },
      error: (error) => {
        this.dialogos.toastError(error.error?.message || 'No se pudo eliminar del grupo');
      },
    });
  }

  /**
   * Añade un turno al alumno.
   */
  agregarTurnoAlumno(turnoId: number): void {
    const id = this.alumnoId;
    if (!id || !turnoId) return;

    this.endpointsService.asignarAlumnoATurno(id, turnoId).subscribe({
      next: () => {
        this.dialogos.toastExito('Turno añadido');
        this.cargarGruposYTurnos(id);
      },
      error: (error) => {
        this.dialogos.toastError(error.error?.message || 'No se pudo añadir al turno');
      },
    });
  }

  /**
   * Elimina un turno del alumno.
   */
  eliminarTurnoAlumno(turnoId: number): void {
    const id = this.alumnoId;
    if (!id || !turnoId) return;

    this.endpointsService.removerAlumnoDeTurno(id, turnoId).subscribe({
      next: () => {
        this.dialogos.toastExito('Turno eliminado');
        this.cargarGruposYTurnos(id);
      },
      error: (error) => {
        this.dialogos.toastError(error.error?.message || 'No se pudo eliminar del turno');
      },
    });
  }

  /**
   * Abre el formulario de edición o lo cierra, en base a `this.mostrarFormulario`.
   */
  alternarFormulario(alumno: any): void {
    this.mostrarFormulario = !this.mostrarFormulario;

    if (this.mostrarFormulario) {
      // Copiamos el objeto actual del alumno en alumnoEditado
      this.alumnoEditado = { ...alumno };
      this.imagenPreview = null;
      this.tipoTarifaEditado = false;
      this.configurarFormulario(alumno);

      // No need to navigate - we're already on the correct page
      // The URL already shows the page number (e.g., /alumnosEditar/5)
    } else {
      // No need to navigate - stay on the same page when closing the form
    }
  }

  /**
   * Rellena el formulario reactivo con los datos del alumno a editar.
   */
  configurarFormulario(alumno: any): void {
    const fechaNacimiento = formatDate(alumno.fechaNacimiento);
    const fechaBaja = alumno.fechaBaja ? formatDate(alumno.fechaBaja) : '';

    // Only set general form fields (not per-sport fields)
    this.alumnoForm.patchValue({
      nombre: alumno.nombre,
      apellidos: alumno.apellidos,
      direccion: alumno.direccion,
      nif: alumno.nif,
      email: alumno.email,
      telefono: alumno.telefono,
      telefono2: alumno.telefono2,
      responsableLegalNombre: alumno.responsableLegalNombre,
      responsableLegalNif: alumno.responsableLegalNif,
      fechaNacimiento,
      fechaBaja,
      autorizacionWeb: alumno.autorizacionWeb,
      observaciones: alumno.observaciones ?? '',
    });

    // Per-sport fields (tarifa, licencia, fechaAlta, etc.) are now managed in sport tabs
  }

  /**
   * Al enviar el formulario, se confirma con SweetAlert y después
   * se llama a actualizarAlumno().
   */
  confirmarYActualizarAlumno(id: number, alumno: any) {
    if (this.alumnoForm.invalid) {
      this.dialogos.fire({
        title: 'Formulario inválido',
        text: 'Por favor, complete todos los campos requeridos correctamente',
        icon: 'error',
      });
      return;
    }

    this.dialogos.fire({
      title: '¿Estás seguro?',
      text: 'El alumno se actualizará con la información introducida',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Sí, actualizarlo',
      cancelButtonText: 'Cancelar',
    }).then((result) => {
      if (result.isConfirmed) {
        this.actualizarAlumno(id);
      }
    });
  }

  /**
   * Llamada final al servicio para actualizar en el backend.
   */
  actualizarAlumno(id: number) {
    // Lo leído es la copia hecha al abrir el formulario: la ficha pudo releerse después sin cambiar sus campos.
    const { formData, leida, nueva } = this.prepararEnvioFicha(this.alumnoEditado, this.alumnoForm.value);

    // Si el usuario ha eliminado la imagen (o nunca la tuvo), gestionamos el file 'null'
    if (this.alumnoEditado.fotoAlumno === null) {
      formData.append('file', 'null');
    } else if (this.alumnoEditado.fotoAlumno) {
      // Guardar el nuevo fichero
      formData.append('file', this.alumnoEditado.fotoAlumno);
    }

    this.endpointsService.actualizarAlumno(id, formData).subscribe({
      next: () => {
        this.dialogos.fire({
          title: '¡Bien!',
          text: '¡Alumno actualizado correctamente!',
          icon: 'success',
          timer: 2000,
        });
        // Si ya se ve otro alumno, solo el aviso.
        if (this.alumno?.id !== id) {
          return;
        }
        this.mostrarFormulario = false;
        this.confirmarFichaLeida(id, leida, nueva);
        // Volvemos a recargar este mismo alumno
        this.cargarAlumno(id);
      },
      error: (error) => {
        this.dialogos.fire({
          title: 'Error al actualizar',
          text: this.motivoDelServidor(error, 'Error al actualizar al alumno'),
          icon: 'error',
        });
      },
    });
  }

  async onDocumentoSelected(event: Event): Promise<void> {
    const entrada = event.target as HTMLInputElement;
    const elegido = entrada?.files?.[0];
    if (!elegido) return;

    // De quién es el documento se fija al elegirlo: durante la espera se puede pasar a otro alumno.
    const id = this.alumno?.id ?? this.alumnoId;
    // Copia en memoria al elegirlo: en Android leer el content:// al enviar falla.
    const preparado = await prepararFicheroParaSubida(elegido, SUBIDA_DOCUMENTO);
    reiniciarSelectorArchivo(entrada);
    if (!preparado.ok) {
      this.dialogos.fire({
        title: 'No se pudo subir el documento',
        text: preparado.motivo,
        icon: 'error',
      });
      return;
    }

    if (this.yaNoSeVe(id)) {
      this.dialogos.fire({
        title: 'Error',
        text: 'No se pudo subir el documento',
        icon: 'error',
      });
      return;
    }

    this.endpointsService.subirDocumentoAlumno(id, preparado.file).subscribe({
      next: (doc) => {
        this.dialogos.fire({
          title: 'Documento subido',
          text: 'El documento se ha subido correctamente.',
          icon: 'success',
          timer: 2000,
        });
        if (!this.yaNoSeVe(id)) {
          this.cargarDocumentosAlumno(id);
        }
      },
      error: (err) => {
        this.dialogos.fire({
          title: 'Error',
          text: mensajeErrorSubida(err, 'No se pudo subir el documento'),
          icon: 'error',
        });
      },
    });
  }

  /**
   * Elimina la foto del alumno actual.
   */
  eliminarFoto(id: number) {
    this.endpointsService.eliminarImagenAlumno(id).subscribe({
      next: () => {
        // Si ya se ve otro alumno, solo el aviso.
        if (this.yaNoSeVe(id)) {
          this.dialogos.toastExito('Imagen eliminada');
          return;
        }
        // Mientras la ficha se carga, el selector no está en la plantilla.
        if (this.inputFile) {
          this.inputFile.nativeElement.value = '';
        }
        this.alumnoEditado.fotoAlumno = null;
        this.imagenPreview = '../../../../assets/media/default.webp';
        this.cargarAlumno(id);
        this.dialogos.toastExito('Imagen eliminada');
      },
      error: () => {
        this.dialogos.toastError('No se pudo eliminar la imagen');
      },
    });
  }

  eliminarDocumento(documentoId: number) {
    const id = this.idEnPantalla();
    this.dialogos.fire({
      title: '¿Estás seguro?',
      text: 'Eliminarás este documento permanentemente',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
    }).then((result) => {
      if (result.isConfirmed && !this.avisarSiYaNoSeVe(id, 'No se pudo eliminar el documento.')) {
        this.endpointsService
          .eliminarDocumentoAlumno(id, documentoId)
          .subscribe({
            next: () => {
              this.dialogos.fire({
                title: 'Eliminado',
                text: 'Documento eliminado correctamente.',
                icon: 'success',
                timer: 2000,
              });
              // Quitar el doc de la lista actual
              this.documentosAlumno = this.documentosAlumno.filter(
                (d) => d.id !== documentoId
              );
            },
            error: () => {
              this.dialogos.fire({
                title: 'Error',
                text: 'No se pudo eliminar el documento.',
                icon: 'error',
              });
            },
          });
      }
    });
  }

  abrirDocumento(doc: any) {
    if (!this.esDocumentoPrevisualizable(doc?.tipo)) {
      this.descargarDocumento(doc);
      return;
    }
    this.descargarDocumento(doc, true);
  }

  descargarDocumento(doc: any, abrirEnNuevaPestana: boolean = false) {
    const alumnoId = this.alumno?.id ?? this.alumnoId;

    if (!doc?.id || !alumnoId) {
      this.dialogos.fire({
        icon: 'error',
        title: 'No se pudo descargar',
        text: 'Falta la información necesaria del documento o del alumno.',
      });
      return;
    }

    const forzarDescarga = !abrirEnNuevaPestana;
    if (this.esDispositivoIOS()) {
      const downloadUrl = this.endpointsService.obtenerUrlDescargaDocumentoAlumno(
        alumnoId,
        doc.id,
        forzarDescarga
      );
      if (abrirEnNuevaPestana) {
        globalThis.window?.open(downloadUrl, '_blank', 'noopener');
      } else {
        globalThis.window?.location.assign(downloadUrl);
      }
      return;
    }

    this.endpointsService.descargarDocumentoAlumno(alumnoId, doc.id, forzarDescarga).subscribe({
      next: (blob) => {
        const url = globalThis.URL.createObjectURL(blob);

        if (abrirEnNuevaPestana) {
          globalThis.window?.open(url, '_blank', 'noopener');
          setTimeout(() => globalThis.URL.revokeObjectURL(url), 60_000);
          return;
        }

        const link = document.createElement('a');
        link.href = url;
        link.download = this.obtenerNombreDescarga(doc?.nombre, doc?.tipo);
        link.click();
        globalThis.URL.revokeObjectURL(url);
      },
      error: (error) => {
        console.error('Download error details:', error);
        this.dialogos.fire({
          icon: 'error',
          title: 'Descarga fallida',
          text: `Error ${error.status}: ${error.statusText || 'No se pudo descargar el documento.'}`,
        });
      },
    });
  }

  private esDispositivoIOS(): boolean {
    const navigatorRef = globalThis.navigator;
    if (!navigatorRef) {
      return false;
    }

    const userAgent = navigatorRef.userAgent ?? '';
    const esIOSClasico = /iPad|iPhone|iPod/.test(userAgent);
    const esIPadOS = navigatorRef.platform === 'MacIntel' && navigatorRef.maxTouchPoints > 1;
    return esIOSClasico || esIPadOS;
  }

  private obtenerNombreDescarga(
    nombre: string | null | undefined,
    mimeType: string | null | undefined
  ): string {
    const base = (nombre ?? '').trim() || 'documento';
    if (base.includes('.')) {
      return base;
    }
    const extension = this.obtenerExtensionDesdeMime(mimeType);
    return extension ? `${base}.${extension}` : base;
  }

  esDocumentoPrevisualizable(mimeType: string | null | undefined): boolean {
    const mime = (mimeType ?? '').split(';')[0].trim().toLowerCase();
    if (!mime) {
      return false;
    }

    if (mime.startsWith('image/')) {
      return true;
    }

    switch (mime) {
      case 'application/pdf':
      case 'text/plain':
      case 'text/csv':
      case 'application/json':
      case 'text/xml':
      case 'application/xml':
        return true;
      default:
        return false;
    }
  }

  private obtenerExtensionDesdeMime(mimeType: string | null | undefined): string | null {
    const mime = (mimeType ?? '').split(';')[0].trim().toLowerCase();
    switch (mime) {
      case 'application/pdf':
        return 'pdf';
      case 'text/csv':
        return 'csv';
      case 'text/plain':
        return 'txt';
      case 'image/jpeg':
        return 'jpg';
      case 'image/png':
        return 'png';
      case 'image/webp':
        return 'webp';
      case 'image/gif':
        return 'gif';
      case 'application/msword':
        return 'doc';
      case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
        return 'docx';
      case 'application/vnd.ms-excel':
        return 'xls';
      case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
        return 'xlsx';
      default:
        return null;
    }
  }

  /**
   * Abre el flujo de WhatsApp con el telefono del alumno.
   * Si tiene dos telefonos, muestra un selector para elegir cual usar.
   */
  abrirWhatsApp(): void {
    const telefono1 = this.alumno?.telefono;
    const telefono2 = this.alumno?.telefono2;

    if (!telefono1 && !telefono2) {
      this.dialogos.fire({
        icon: 'warning',
        title: 'Sin telefono',
        text: 'Este alumno no tiene ningun teléfono registrado.',
      });
      return;
    }

    // Si solo hay un telefono, abrir modal directamente
    if (telefono1 && !telefono2) {
      this.abrirModalWhatsapp(telefono1);
      return;
    }

    if (!telefono1 && telefono2) {
      this.abrirModalWhatsapp(telefono2);
      return;
    }

    // Si hay dos telefonos, mostrar selector
    const id = this.idEnPantalla();
    this.dialogos.fire({
      title: 'Seleccionar telefono',
      text: 'A qué número deseas enviar el mensaje de WhatsApp?',
      icon: 'question',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: `Principal: ${telefono1}`,
      denyButtonText: `Secundario: ${telefono2}`,
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#25D366',
      denyButtonColor: '#128C7E',
    }).then((result) => {
      if ((result.isConfirmed || result.isDenied) && this.avisarSiYaNoSeVe(id, 'No se pudo seleccionar teléfono')) {
        return;
      }
      if (result.isConfirmed) {
        this.abrirModalWhatsapp(telefono1);
      } else if (result.isDenied) {
        this.abrirModalWhatsapp(telefono2);
      }
    });
  }

  private abrirModalWhatsapp(telefono: string | number): void {
    this.whatsappTelefonoSeleccionado = telefono;
    this.whatsappMensaje = this.buildWhatsappMensajePlantilla();
    this.whatsappDocumentosSeleccionados = new Set<number>();
    this.mostrarModalWhatsapp = true;
  }

  cerrarModalWhatsapp(): void {
    this.mostrarModalWhatsapp = false;
  }

  isWhatsappDocumentoSeleccionado(documentoId: number): boolean {
    return this.whatsappDocumentosSeleccionados.has(documentoId);
  }

  toggleWhatsappDocumento(documentoId: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    const seleccionados = new Set(this.whatsappDocumentosSeleccionados);
    if (input.checked) {
      seleccionados.add(documentoId);
    } else {
      seleccionados.delete(documentoId);
    }
    this.whatsappDocumentosSeleccionados = seleccionados;
  }

  enviarWhatsappConDocumentos(): void {
    if (!this.whatsappTelefonoSeleccionado) {
      this.dialogos.toastError('No se pudo seleccionar teléfono');
      return;
    }

    const documentosSeleccionados = this.documentosAlumno.filter(
      (doc) => this.whatsappDocumentosSeleccionados.has(doc.id)
    );
    documentosSeleccionados.forEach((doc) => this.descargarDocumento(doc));

    const mensaje = (this.whatsappMensaje || '').trim();
    const telefono = this.whatsappTelefonoSeleccionado;
    this.cerrarModalWhatsapp();
    this.abrirWhatsAppConTelefono(telefono, mensaje);
  }

  private buildWhatsappMensajePlantilla(): string {
    const nombreCompleto = `${this.alumno?.nombre ?? ''} ${this.alumno?.apellidos ?? ''}`.trim();
    if (nombreCompleto) {
      return `Hola, te env\u00edo la documentaci\u00f3n de ${nombreCompleto}. Saludos \u{1F94B}\u{1F618}`;
    }
    return this.whatsappMensajePlantilla;
  }

  /**
   * Abre WhatsApp Web con el telefono proporcionado.
   */
  private abrirWhatsAppConTelefono(telefono: string | number, mensaje?: string): void {
    // Convertir a string y limpiar de espacios y caracteres no numericos
    let telefonoLimpio = String(telefono).replaceAll(/\D/g, '');

    // Anadir codigo de pais de Espana si no lo tiene
    if (!telefonoLimpio.startsWith('34') && telefonoLimpio.length === 9) {
      telefonoLimpio = '34' + telefonoLimpio;
    }

    let whatsappUrl = `https://wa.me/${telefonoLimpio}`;
    const texto = mensaje?.trim();
    if (texto) {
      whatsappUrl = `${whatsappUrl}?text=${encodeURIComponent(texto)}`;
    }
    window.open(whatsappUrl, '_blank');
  }

  /**
   * Devuelve los documentos visibles según el estado de mostrarTodosDocumentos.
   */
  get documentosVisibles(): any[] {
    if (this.mostrarTodosDocumentos || this.documentosAlumno.length <= this.documentosVisiblesInicial) {
      return this.documentosAlumno;
    }
    return this.documentosAlumno.slice(0, this.documentosVisiblesInicial);
  }

  /**
   * Alterna entre mostrar todos los documentos o solo los iniciales.
   * Al colapsar, hace scroll a la sección de documentos.
   */
  toggleMostrarDocumentos(): void {
    const estabaExpandido = this.mostrarTodosDocumentos;
    this.mostrarTodosDocumentos = !this.mostrarTodosDocumentos;

    // Si estaba expandido y ahora se colapsa, hacer scroll a la sección
    if (estabaExpandido) {
      void this.scrollService.scrollToAnchorAfterNextRender('documentos-section', 'smooth');
    }
  }

  /**
   * Renueva la licencia del alumno.
   */
  renovarLicencia(alumnoId: number): void {
    this.endpointsService.renovarLicencia(alumnoId).subscribe({
      next: () => {
        this.dialogos.fire({
          title: '¡Licencia renovada!',
          text: 'Se ha añadido la licencia al perfil del alumno.',
          icon: 'success',
        });
        this.cargarAlumno(alumnoId);
      },
      error: () => {
        this.dialogos.fire({
          title: 'Error',
          text: 'No se pudo renovar la licencia.',
          icon: 'error',
        });
      },
    });
  }

  /**
   * Controla el check «competidor». Habilita/deshabilita campos del formulario.
   */
  handleCompetidorFields(isCompetidor: boolean) {
    const pesoControl = this.alumnoForm.get('peso');
    const fechaPesoControl = this.alumnoForm.get('fechaPeso');

    if (isCompetidor) {
      pesoControl?.setValidators([Validators.required]);
      fechaPesoControl?.setValidators([Validators.required]);
      pesoControl?.enable();
      fechaPesoControl?.enable();

      if (!fechaPesoControl?.value) {
        fechaPesoControl?.setValue(this.getFechaActual());
      }
    } else {
      pesoControl?.clearValidators();
      fechaPesoControl?.clearValidators();
      pesoControl?.disable();
      fechaPesoControl?.disable();
      pesoControl?.setValue(null);
      fechaPesoControl?.setValue(null);
    }

    pesoControl?.updateValueAndValidity();
    fechaPesoControl?.updateValueAndValidity();
  }

  /**
   * Controla el check «tieneLicencia». Habilita/deshabilita campos del formulario.
   */
  handleLicenciaFields(tieneLicencia: boolean) {
    const numeroLicenciaControl = this.alumnoForm.get('numeroLicencia');
    const fechaLicenciaControl = this.alumnoForm.get('fechaLicencia');

    if (tieneLicencia) {
      numeroLicenciaControl?.setValidators([Validators.required]);
      fechaLicenciaControl?.setValidators([Validators.required]);
      numeroLicenciaControl?.enable();
      fechaLicenciaControl?.enable();
    } else {
      numeroLicenciaControl?.clearValidators();
      fechaLicenciaControl?.clearValidators();
      numeroLicenciaControl?.disable();
      fechaLicenciaControl?.disable();
      numeroLicenciaControl?.setValue(null);
      fechaLicenciaControl?.setValue(null);
    }
    numeroLicenciaControl?.updateValueAndValidity();
    fechaLicenciaControl?.updateValueAndValidity();
  }

  /**
   * Cuando el usuario selecciona un nuevo archivo de imagen.
   */
  async onFileSelected(event: Event): Promise<void> {
    const entrada = event.target as HTMLInputElement;
    const elegido = entrada?.files?.[0];
    if (!elegido || !this.alumnoId || !this.alumno) {
      reiniciarSelectorArchivo(entrada);
      return;
    }
    // De quién es la foto se fija al elegirla: durante la espera se puede pasar a otro alumno.
    const id = this.alumno.id;
    const leida = this.fichaLeida;
    // Copia en memoria al elegirla: en Android leer el content:// al enviar falla.
    const preparado = await prepararFicheroParaSubida(elegido, SUBIDA_IMAGEN);
    reiniciarSelectorArchivo(entrada);
    if (!preparado.ok) {
      // Modal y no toast: el motivo dice cómo resolverlo y en 3 s no da tiempo a leerlo en el móvil.
      this.dialogos.fire({
        title: 'No se pudo cambiar la imagen',
        text: preparado.motivo,
        icon: 'error',
      });
      return;
    }
    if (this.alumno?.id !== id) {
      this.dialogos.toastError('No se pudo actualizar la imagen');
      return;
    }
    const file = preparado.file;
    this.alumnoEditado.fotoAlumno = file;

    const reader = new FileReader();
    reader.onload = (e: any) => {
      if (this.alumno?.id === id) {
        this.imagenPreview = e.target.result;
      }
    };
    reader.readAsDataURL(file);

    // Sin cambios en la ficha: solo la foto.
    const { formData } = this.prepararEnvioFicha(leida);
    formData.append('file', file);

    this.endpointsService.actualizarAlumno(id, formData).subscribe({
      next: () => {
        this.dialogos.toastExito('Imagen actualizada');
        if (this.alumno?.id === id) {
          this.cargarAlumno(id);
        }
      },
      error: (error) => {
        if (this.idMostrado === id) {
          this.imagenPreview = null;
        }
        this.dialogos.toastError(mensajeErrorSubida(error, 'No se pudo actualizar la imagen'));
      },
    });
  }

  /**
   * El `PUT` de la ficha lleva lo nuevo (`alumnoEditado`) y lo que se había leído (`alumnoLeido`): la API guarda solo lo
   * que cambia entre los dos y no pisa lo que otra persona haya cambiado mientras tanto.
   */
  private prepararEnvioFicha(
    leidaDeLaApi: any,
    cambios: object = {}
  ): { formData: FormData; leida: CuerpoFicha; nueva: CuerpoFicha } {
    const leida = this.cuerpoFicha(leidaDeLaApi);
    const nueva = this.cuerpoFicha({ ...leidaDeLaApi, ...cambios });
    return { formData: this.formularioFicha(nueva, leida), leida, nueva };
  }

  private formularioFicha(nueva: CuerpoFicha, leida: CuerpoFicha): FormData {
    const formData = new FormData();
    formData.append('alumnoEditado', JSON.stringify(nueva));
    formData.append('alumnoLeido', JSON.stringify(leida));
    return formData;
  }

  /** La única forma de construir lo leído y lo nuevo: así el formato (fechas, NIF, vacíos) no parece un cambio. */
  private cuerpoFicha(ficha: any): CuerpoFicha {
    const texto = (valor: unknown): string | null => String(valor ?? '').trim() || null;
    const nif = (valor: unknown): string | null => texto(valor)?.toUpperCase() ?? null;
    // Un campo de fecha ya da AAAA-MM-DD; la API, milisegundos o fecha con hora.
    const dia = (valor: any): string | null =>
      !valor ? null : typeof valor === 'string' && /^\d{4,}-\d{2}-\d{2}$/.test(valor) ? valor : formatDate(valor);
    return {
      nombre: ficha.nombre,
      apellidos: ficha.apellidos,
      direccion: ficha.direccion,
      fechaNacimiento: dia(ficha.fechaNacimiento),
      nif: nif(ficha.nif),
      email: ficha.email,
      // Como texto: convertirlo a número perdería el prefijo o los ceros de delante.
      telefono: texto(ficha.telefono),
      telefono2: texto(ficha.telefono2),
      responsableLegalNombre: ficha.responsableLegalNombre,
      responsableLegalNif: nif(ficha.responsableLegalNif),
      autorizacionWeb: ficha.autorizacionWeb,
      fechaBaja: dia(ficha.fechaBaja),
      observaciones: ficha.observaciones ?? '',
      // No se editan aquí, pero la API los valida.
      tipoTarifa: ficha.tipoTarifa,
      cuantiaTarifa: ficha.cuantiaTarifa,
      rolFamiliar: ficha.rolFamiliar,
      grupoFamiliar: ficha.grupoFamiliar,
      fechaAlta: dia(ficha.fechaAlta),
      fechaAltaInicial: dia(ficha.fechaAltaInicial),
    };
  }

  /** El motivo que da la API, en `mensaje` o como texto; nunca la página HTML de un proxy. */
  private motivoDelServidor(error: unknown, porDefecto: string): string {
    const motivo = mensajeDeError(error);
    return motivo && !motivo.startsWith('<') ? motivo : porDefecto;
  }

  /** Guardado: lo que cambió ya es lo leído, aunque la relectura tarde o falle. Lo demás lo dirá la relectura. */
  private confirmarFichaLeida(id: number, leida: CuerpoFicha, nueva: CuerpoFicha): void {
    if (this.alumno?.id !== id) {
      return;
    }
    const guardado = Object.entries(nueva).filter(([campo, valor]) => valor !== leida[campo as keyof CuerpoFicha]);
    this.fichaLeida = { ...this.fichaLeida, ...Object.fromEntries(guardado) };
  }

  /**
   * Abre el modal con la imagen ampliada (si hay URL disponible).
   */
  abrirModal(imagenUrl: string | null | undefined) {
    const modal = document.getElementById('imageModal') as HTMLDialogElement | null;
    const modalImg = document.getElementById('imgAmpliada') as HTMLImageElement;

    // Use default image if no URL is provided
    const urlToShow = imagenUrl || '../../../../assets/media/default.webp';

    if (modal && modalImg) {
      modalImg.src = urlToShow;
      modal.showModal();
    }
  }

  cerrarModal() {
    const modal = document.getElementById('imageModal') as HTMLDialogElement | null;
    if (modal) {
      modal.close();
    }
  }

  getGradoNombre(grado: any, deporte?: string): string {
    const deporteSeleccionado = deporte || this.alumnoForm.get('deporte')?.value;
    const tipoGrado = typeof grado === 'string' ? grado : grado?.tipoGrado;
    return getGradoNombreParaDeporte(tipoGrado, deporteSeleccionado);
  }

  /**
   * Grados que ofrece el sistema de la disciplina (modales de alta de deporte y cambio de grado), por `orden`.
   * Si se indica el grado actual del alumno y la disciplina ya no lo ofrece (p. ej. un intermedio antiguo de
   * Kickboxing), se añade al final con su nombre del catálogo para que el desplegable nunca se abra vacío.
   */
  gradosDeLaDisciplina(deporte: string | null | undefined, gradoActual?: string | null): { codigo: string; nombre: string }[] {
    const grados: { codigo: string; nombre: string }[] = this.catalogo.gradosSeleccionables(deporte);
    if (!gradoActual || grados.some((g) => g.codigo === gradoActual)) {
      return grados;
    }
    return [...grados, { codigo: gradoActual, nombre: this.catalogo.grado(deporte, gradoActual)?.nombre ?? gradoActual }];
  }

  /** Grado guardado del alumno en la disciplina, o `null` si no tiene. */
  gradoGuardado(deporte: string | null | undefined): string | null {
    return this.deportesDelAlumno.find((d) => d.deporte === deporte)?.grado || null;
  }

  getGradoStyle(tipoGrado: string, deporte?: string | null): string {
    return getGradoTextStyle(tipoGrado, deporte || this.alumnoForm.get('deporte')?.value);
  }

  /**
   * Importe del cargo con la regla de la API (decisión 297): precio nulo = 0, cantidad nula o < 1 = 1.
   */
  calcularTotal(precio: number | null | undefined, cantidad: number | null | undefined): number {
    return importeCargo(precio, cantidad);
  }

  /**
   * Lógica de reserva de plaza con selección de deporte.
   */
  reservarPlaza(alumnoId: number) {
    const anoActual = new Date().getFullYear();
    const proximoAno = anoActual + 1;

    // Build options from alumno's active sports
    const deportesActivos = this.deportesDelAlumno.filter((d: AlumnoDeporteDTO) => d.activo !== false);

    if (deportesActivos.length === 0) {
      this.dialogos.fire({
        title: 'Sin deportes',
        text: 'El alumno no tiene deportes activos para reservar plaza.',
        icon: 'warning',
      });
      return;
    }

    // If only one sport, skip selection
    if (deportesActivos.length === 1) {
      this.confirmarReservaConDeporte(alumnoId, deportesActivos[0].deporte, anoActual, proximoAno);
      return;
    }

    // Build input options for sport selection
    const inputOptions: Record<string, string> = {
      'TODOS': 'Todos los deportes'
    };
    deportesActivos.forEach((d: AlumnoDeporteDTO) => {
      inputOptions[d.deporte] = this.getDeporteLabel(d.deporte);
    });

    this.dialogos.fire({
      title: '¿Para qué deporte?',
      text: `Temporada: ${anoActual}/${proximoAno}`,
      icon: 'question',
      input: 'select',
      inputOptions: inputOptions,
      inputPlaceholder: 'Selecciona un deporte',
      showCancelButton: true,
      confirmButtonText: 'Continuar',
      cancelButtonText: 'Cancelar',
      inputValidator: (value) => {
        if (value) {
          return null;
        }
        return 'Debes seleccionar un deporte';
      }
    }).then((resultado) => {
      if (resultado.isConfirmed && resultado.value && !this.avisarReservaSiYaNoSeVe(alumnoId)) {
        if (resultado.value === 'TODOS') {
          // Reserve for all sports
          this.reservarPlazaTodosDeportes(alumnoId, deportesActivos, anoActual, proximoAno);
        } else {
          this.confirmarReservaConDeporte(alumnoId, resultado.value, anoActual, proximoAno);
        }
      }
    });
  }

  /**
   * Confirms reservation for a specific sport
   */
  private confirmarReservaConDeporte(alumnoId: number, deporte: string, anoActual: number, proximoAno: number): void {
    this.dialogos.fire({
      title: '¿Quiere añadir una reserva de plaza?',
      text: `${this.getDeporteLabel(deporte)} - Temporada: ${anoActual}/${proximoAno}`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí',
      cancelButtonText: 'No',
    }).then((resultado) => {
      if (resultado.isConfirmed && !this.avisarReservaSiYaNoSeVe(alumnoId)) {
        this.confirmarPagoReservaDeporte(alumnoId, deporte);
      }
    });
  }

  /**
   * Reserves plaza for all active sports
   */
  private reservarPlazaTodosDeportes(alumnoId: number, deportes: any[], anoActual: number, proximoAno: number): void {
    this.dialogos.fire({
      title: '¿Reservar para todos los deportes?',
      text: `Se crearán ${deportes.length} reservas - Temporada: ${anoActual}/${proximoAno}`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí',
      cancelButtonText: 'No',
    }).then((resultado) => {
      if (resultado.isConfirmed && !this.avisarReservaSiYaNoSeVe(alumnoId)) {
        this.confirmarPagoReservaTodosDeportes(alumnoId, deportes);
      }
    });
  }

  /**
   * Confirma pago y crea reservas para todos los deportes
   */
  private confirmarPagoReservaTodosDeportes(alumnoId: number, deportes: any[]): void {
    this.dialogos.fire({
      title: '¿Han sido abonadas las reservas?',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, pagadas',
      showDenyButton: true,
      denyButtonText: 'No',
      cancelButtonText: 'Cancelar',
    }).then((resultadoPago) => {
      // Decisión 248: cerrar el diálogo (Esc, clic fuera, la X o «Cancelar») no crea ninguna reserva.
      if (!resultadoPago.isConfirmed && !resultadoPago.isDenied) {
        return;
      }
      if (this.avisarReservaSiYaNoSeVe(alumnoId)) {
        return;
      }
      const pagado = resultadoPago.isConfirmed;
      this.crearReservasParaDeportes(alumnoId, deportes, pagado);
    });
  }

  /**
   * Creates reservations for all sports sequentially
   */
  private crearReservasParaDeportes(alumnoId: number, deportes: any[], pagado: boolean): void {
    let completadas = 0;
    let errores = 0;

    deportes.forEach(d => {
      this.endpointsService.reservarPlazaPorDeporte(alumnoId, d.deporte, pagado).subscribe({
        next: () => {
          completadas++;
          if (completadas + errores === deportes.length) {
            this.mostrarResultadoReservasMultiples(completadas, errores);
            this.releerProductosTrasReservar(alumnoId);
          }
        },
        error: () => {
          errores++;
          if (completadas + errores === deportes.length) {
            this.mostrarResultadoReservasMultiples(completadas, errores);
            this.releerProductosTrasReservar(alumnoId);
          }
        },
      });
    });
  }

  /**
   * Shows result of multiple reservations
   */
  private mostrarResultadoReservasMultiples(completadas: number, errores: number): void {
    if (errores === 0) {
      this.dialogos.fire({
        title: 'Reservas creadas',
        text: `Se han creado ${completadas} reservas correctamente.`,
        icon: 'success',
        timer: 2000,
      });
    } else {
      this.dialogos.fire({
        title: 'Reservas parciales',
        text: `Completadas: ${completadas}, Errores: ${errores}`,
        icon: 'warning',
      });
    }
  }

  /**
   * Confirma si la reserva ha sido pagada (por deporte)
   */
  private confirmarPagoReservaDeporte(alumnoId: number, deporte: string): void {
    this.dialogos.fire({
      title: '¿Ha sido abonada la reserva?',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, pagada',
      showDenyButton: true,
      denyButtonText: 'No',
      cancelButtonText: 'Cancelar',
    }).then((resultadoPago) => {
      // Decisión 248: cerrar el diálogo (Esc, clic fuera, la X o «Cancelar») no crea ninguna reserva.
      if (!resultadoPago.isConfirmed && !resultadoPago.isDenied) {
        return;
      }
      if (this.avisarReservaSiYaNoSeVe(alumnoId)) {
        return;
      }
      const pagado = resultadoPago.isConfirmed;
      this.intentarCrearReservaDeporte(alumnoId, deporte, pagado);
    });
  }

  /**
   * Intenta crear la reserva por deporte
   */
  private intentarCrearReservaDeporte(alumnoId: number, deporte: string, pagado: boolean): void {
    this.endpointsService.reservarPlazaPorDeporte(alumnoId, deporte, pagado).subscribe({
      next: () => {
        this.mostrarReservaExitosa(deporte);
        this.releerProductosTrasReservar(alumnoId);
      },
      error: (err) => {
        this.manejarErrorReservaDeporte(err, alumnoId, deporte, pagado);
      },
    });
  }

  /**
   * Maneja errores al crear la reserva por deporte
   */
  private manejarErrorReservaDeporte(err: any, alumnoId: number, deporte: string, pagado: boolean): void {
    if (err.status === 409) {
      // Con otro alumno en pantalla no se pregunta por una reserva del anterior.
      if (!this.avisarReservaSiYaNoSeVe(alumnoId)) {
        this.confirmarReservaForzadaDeporte(alumnoId, deporte, pagado);
      }
    } else {
      this.mostrarErrorReserva();
    }
  }

  /**
   * Confirma si desea forzar la creación de la reserva por deporte
   */
  private confirmarReservaForzadaDeporte(alumnoId: number, deporte: string, pagado: boolean): void {
    this.dialogos.fire({
      title: 'Reserva existente',
      text: `Ya existe una reserva de plaza para ${this.getDeporteLabel(deporte)}. ¿Quieres proceder de todas formas?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, proceder',
      cancelButtonText: 'No',
    }).then((respuesta) => {
      if (respuesta.isConfirmed && !this.avisarReservaSiYaNoSeVe(alumnoId)) {
        this.crearReservaForzadaDeporte(alumnoId, deporte, pagado);
      }
    });
  }

  /**
   * Crea la reserva forzada por deporte
   */
  private crearReservaForzadaDeporte(alumnoId: number, deporte: string, pagado: boolean): void {
    this.endpointsService.reservarPlazaPorDeporte(alumnoId, deporte, pagado, true).subscribe({
      next: () => {
        this.mostrarReservaExitosa(deporte);
        this.releerProductosTrasReservar(alumnoId);
      },
      error: () => {
        this.mostrarErrorReserva();
      },
    });
  }

  /** Los diálogos de la reserva van encadenados: cada uno comprueba que se sigue viendo al alumno. */
  private avisarReservaSiYaNoSeVe(alumnoId: number): boolean {
    return this.avisarSiYaNoSeVe(alumnoId, 'No se pudo crear la reserva.');
  }

  private releerProductosTrasReservar(alumnoId: number): void {
    if (!this.yaNoSeVe(alumnoId)) {
      this.obtenerProductosAlumno(alumnoId);
    }
  }

  /**
   * Muestra mensaje de éxito al crear la reserva
   */
  private mostrarReservaExitosa(deporte?: string): void {
    const texto = deporte
      ? `La reserva de plaza para ${this.getDeporteLabel(deporte)} ha sido añadida correctamente.`
      : 'La reserva de plaza ha sido añadida correctamente.';
    this.dialogos.fire({
      title: 'Reserva creada',
      text: texto,
      icon: 'success',
      timer: 2000,
    });
  }

  /**
   * Muestra mensaje de error al crear la reserva
   */
  private mostrarErrorReserva(): void {
    this.dialogos.fire({
      title: 'Error',
      text: 'No se pudo crear la reserva.',
      icon: 'error',
    });
  }

  /**
   * Valida si la licencia está en vigor comparando años.
   */
  licenciaEnVigor(fechaLicencia: Date): boolean {
    const fechaActual = new Date();
    const fechaLicenciaDate = new Date(fechaLicencia);
    return fechaLicenciaDate.getFullYear() >= fechaActual.getFullYear();
  }

  /**
   * Abre el modal para seleccionar el tipo de convocatoria (examen normal o por recompensa).
   */
  seleccionarTipoConvocatoria(alumno: any): void {
    this.abrirModalConvocatoriasConTipo(alumno, false);
  }

  abrirModalConvocatoriasConTipo(alumno: any, porRecompensa: boolean): void {
    this.alumnoId = alumno.id;
    this.cargarConvocatoriasDisponibles(alumno);
    this.mostrarModalConvocatorias = true;
    this.alumnoEditado.porRecompensa = porRecompensa;
  }

  cargarConvocatoriasDisponibles(alumno: any): void {
    const deporte = this.deporteParaConvocatoria || this.deporteActivo || this.deportesDelAlumno[0]?.deporte;
    if (!deporte) {
      this.convocatoriasDisponibles = [];
      return;
    }
    this.endpointsService.obtenerConvocatorias(deporte).subscribe({
      next: (convocatorias) => {
        const hoy = new Date();
        this.convocatoriaActual = convocatorias.find((conv: any) => {
          const fechaConvocatoria = new Date(conv.fechaConvocatoria);
          return (
            fechaConvocatoria.getFullYear() === hoy.getFullYear() &&
            fechaConvocatoria.getMonth() === hoy.getMonth() &&
            fechaConvocatoria.getDate() === hoy.getDate()
          );
        });
        this.convocatoriasDisponibles = convocatorias.filter(
          (convocatoria: any) => convocatoria.id !== this.convocatoriaActual?.id
        );
      },
      error: () => {
        console.error('Error al obtener convocatorias disponibles');
      },
    });
  }

  agregarAConvocatoriaEspecifica(convocatoria: any): void {
    const id = this.alumnoId;
    if (!id) return;

    const porRecompensa = false;
    this.endpointsService
      .agregarAlumnoAConvocatoria(id, convocatoria.id, porRecompensa)
      .subscribe({
        next: () => {
          this.dialogos.fire({
            title: 'Alumno agregado',
            text: 'El alumno ha sido agregado correctamente a la convocatoria.',
            icon: 'success',
            timer: 2000,
          });
          // Si ya se ve otro alumno, solo el aviso.
          if (this.yaNoSeVe(id)) {
            return;
          }
          this.cerrarModalConvocatorias();
          this.cargarConvocatoriasDelAlumno(id);
          this.obtenerProductosAlumno(id);
        },
        error: (error) => {
          this.dialogos.fire({
            title: 'Error',
            text: error.error,
            icon: 'error',
          });
        },
      });
  }

  eliminarDeConvocatoriaSeleccionada(convocatoria: any): void {
    if (!this.alumnoId) return;

    const id = this.idEnPantalla();
    this.cerrarModalEliminarConvocatorias();
    this.dialogos.fire({
      title: '¿Estás seguro?',
      text: `Eliminarás al alumno de la convocatoria de ${convocatoria.deporte}
             del ${formatDate(convocatoria.fechaConvocatoria)}`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      cancelButtonText: 'Cancelar',
    }).then((result) => {
      if (result.isConfirmed && !this.avisarSiYaNoSeVe(id, 'No se pudo eliminar al alumno de la convocatoria.')) {
        this.endpointsService
          .eliminarAlumnoDeConvocatoria(id, convocatoria.id)
          .subscribe({
            next: () => {
              this.dialogos.fire({
                title: 'Eliminado',
                text: 'El alumno ha sido eliminado de la convocatoria.',
                icon: 'success',
                timer: 2000,
              });
              if (!this.yaNoSeVe(id)) {
                this.cargarConvocatoriasDelAlumno(id);
                this.obtenerProductosAlumno(id);
              }
            },
            error: (e) => {
              this.dialogos.fire({
                title: 'Error',
                text: mensajeDeError(e) ?? 'No se pudo eliminar al alumno de la convocatoria.',
                icon: 'error',
              });
            },
          });
      }
    });
  }

  abrirModalConvocatorias(alumno: any): void {
    this.alumnoId = alumno.id;
    this.cargarConvocatoriasDisponibles(alumno);
    this.mostrarModalConvocatorias = true;
  }

  cerrarModalConvocatorias(): void {
    this.mostrarModalConvocatorias = false;
  }

  abrirModalEliminarConvocatorias(alumno: any): void {
    this.alumnoId = alumno.id;
    this.cargarConvocatoriasDelAlumno(alumno.id);
    this.mostrarModalEliminarConvocatorias = true;
  }

  cerrarModalEliminarConvocatorias(): void {
    this.mostrarModalEliminarConvocatorias = false;
  }

  // onTipoTarifaChange method removed - now handled by per-sport batch updates

  /**
   * Valida que la fecha de baja sea posterior a la fecha de alta.
   */
  fechaBajaPosteriorAFechaAltaValidator(formGroup: AbstractControl) {
    const fechaAlta = formGroup.get('fechaAlta')!.value;
    const fechaBaja = formGroup.get('fechaBaja')!.value;

    if (!fechaAlta || !fechaBaja) {
      return null;
    }

    const fechaAltaDate = new Date(fechaAlta);
    const fechaBajaDate = new Date(fechaBaja);

    return fechaBajaDate > fechaAltaDate
      ? null
      : { fechaBajaAnteriorAFechaAlta: true };
  }

  /**
   * Valida que la fecha de nacimiento sea anterior a la fecha de alta.
   */
  fechaNacimientoPosteriorAFechaAltaValidator(formGroup: AbstractControl) {
    const fechaAlta = formGroup.get('fechaAlta')!.value;
    const fechaNacimiento = formGroup.get('fechaNacimiento')!.value;

    if (!fechaAlta || !fechaNacimiento) {
      return null;
    }

    const fechaAltaDate = new Date(fechaAlta);
    const fechaNacimientoDate = new Date(fechaNacimiento);

    return fechaAltaDate > fechaNacimientoDate
      ? null
      : { fechaAltaAnteriorAFechaNacimiento: true };
  }

  private getFechaActual(): string {
    const today = new Date();
    return today.toISOString().split('T')[0];
  }

  navegarAGestionProductos(alumnoId: number) {
    this.router.navigate(['/alumnos', alumnoId, 'productos']);
  }

  /**
   * Botón «Volver» que simplemente navega hacia atrás en el historial.
   */
  volver() {
    this.location.back();
  }

  /**
   * Toggle showing inactive alumnos and reload the list
   */
  alternarInactivos(): void {
    const alumnoIdActual = this.alumno?.id;
    this.mostrarInactivos = !this.mostrarInactivos;

    // Reload the IDs list with new filter
    this.cargarTodosLosAlumnosIds(() => {
      // If we have a current alumno, try to stay on it. If the route is already another one's, it places itself
      if (alumnoIdActual && !this.esDeOtraRuta(alumnoIdActual)) {
        const pageIndex = this.alumnosIds.indexOf(alumnoIdActual);
        if (pageIndex === -1) {
          // Alumno not in filtered list, navigate to first alumno
          if (this.alumnosIds.length > 0) {
            const firstAlumnoId = this.alumnosIds[0];
            this.router.navigate(['/alumnosEditar', firstAlumnoId], { replaceUrl: true });
          }
        } else {
          // Alumno still in list, update page number and stay on this alumno
          const pageNumber = pageIndex + 1;
          this.paginaActual = pageNumber;
          this.router.navigate(['/alumnosEditar', alumnoIdActual], { replaceUrl: true });
        }
      }
    });
  }

  // ==================== MULTI-SPORT METHODS ====================

  /**
   * Load all sports for the current alumno
   * @param preserveActiveTab If true, keeps the current active tab after reload
   */
  cargarDeportesDelAlumno(alumnoId: number, preserveActiveTab: boolean = false): void {
    // Save the current active sport before reloading
    const currentActiveDeporte = this.deporteActivo;

    this.leerMientrasSeVea(alumnoId, () => this.alumnoService.obtenerDeportesDelAlumno(alumnoId)).subscribe({
      next: (deportes: AlumnoDeporteDTO[]) => {
        const deportesOrdenados = this.ordenarDeportesPorPrincipal(deportes);
        this.deportesDelAlumno = deportesOrdenados;
        const deportesActivos = deportesOrdenados.filter(d => d.activo !== false);
        const deportesPreferidos = deportesActivos.length > 0 ? deportesActivos : deportesOrdenados;
        const deportePorDefecto = deportesPreferidos[0]?.deporte;

        // Set active sport
        if (deportes.length > 0) {
          if (preserveActiveTab && currentActiveDeporte) {
            // Try to preserve the current active tab
            const stillExists = deportes.find(d => d.deporte === currentActiveDeporte);
            if (stillExists) {
              this.deporteActivo = currentActiveDeporte;
            } else {
              // Current tab no longer exists, fall back to first available
              this.deporteActivo = deportePorDefecto;
            }
          } else {
            // Default behavior: set to first available
            this.deporteActivo = deportePorDefecto;
          }
        }

        // Calculate available sports to add
        this.deportesDisponibles = this.getDeportesDisponiblesParaAgregar();
      },
      error: () => {
        this.deportesDelAlumno = [];
        this.dialogos.fire({
          title: 'Error',
          text: 'No se pudieron cargar los deportes del alumno',
          icon: 'error',
        });
      },
    });
  }

  /**
   * Get list of sports available to add (not already assigned)
   */
  getDeportesDisponiblesParaAgregar(): string[] {
    const deportesAsignados = new Set(this.deportesDelAlumno.map(d => d.deporte));
    return this.catalogo.disciplinasActivas().map(d => d.codigo).filter(d => !deportesAsignados.has(d));
  }

  private ordenarDeportesPorPrincipal(deportes: AlumnoDeporteDTO[]): AlumnoDeporteDTO[] {
    if (!deportes || deportes.length === 0) {
      return [];
    }
    const principal = this.seleccionarDeportePrincipal(deportes);
    return [...deportes].sort((a, b) => {
      if (principal) {
        if (a.deporte === principal.deporte) return -1;
        if (b.deporte === principal.deporte) return 1;
      }
      const aActivo = a.activo !== false;
      const bActivo = b.activo !== false;
      if (aActivo !== bActivo) {
        return aActivo ? -1 : 1;
      }
      return this.obtenerFechaOrdenDeporte(a) - this.obtenerFechaOrdenDeporte(b);
    });
  }

  private seleccionarDeportePrincipal(deportes: AlumnoDeporteDTO[]): AlumnoDeporteDTO | null {
    if (!deportes || deportes.length === 0) {
      return null;
    }
    const activos = deportes.filter(d => d.activo !== false);
    const principalActivo = this.seleccionarDeportePrincipalDesdeLista(activos);
    if (principalActivo) {
      return principalActivo;
    }
    return this.seleccionarDeportePrincipalDesdeLista(deportes);
  }

  private seleccionarDeportePrincipalDesdeLista(deportes: AlumnoDeporteDTO[]): AlumnoDeporteDTO | null {
    if (!deportes || deportes.length === 0) {
      return null;
    }
    const principales = deportes.filter(d => d.principal === true);
    const candidatos = principales.length > 0 ? principales : deportes;
    return [...candidatos].sort((a, b) => {
      return this.obtenerFechaOrdenDeporte(a) - this.obtenerFechaOrdenDeporte(b);
    })[0];
  }

  private obtenerFechaOrdenDeporte(deporte: AlumnoDeporteDTO): number {
    const fecha = deporte.fechaAltaInicial || deporte.fechaAlta;
    return fecha ? new Date(fecha).getTime() : Number.MAX_SAFE_INTEGER;
  }

  isDeportePrincipal(deporte: string): boolean {
    const principal = this.seleccionarDeportePrincipal(this.deportesDelAlumno);
    return principal?.deporte === deporte;
  }

  marcarDeportePrincipal(deporte: string): void {
    const id = this.alumnoId;
    if (!id) {
      return;
    }
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    if (!deporteData || deporteData.activo === false) {
      this.dialogos.toastError('No se puede marcar como principal un deporte inactivo');
      return;
    }
    if (this.isDeportePrincipal(deporte)) {
      return;
    }
    this.alumnoService.establecerDeportePrincipal(id, deporte).subscribe({
      next: () => {
        this.dialogos.toastExito(`Deporte principal actualizado a ${getDeporteLabel(deporte)}`);
        this.cargarDeportesDelAlumno(id, true);
      },
      error: (error) => {
        this.dialogos.toastError(error?.error || 'No se pudo actualizar el deporte principal');
      },
    });
  }

  /**
   * Change the active sport tab
   */
  cambiarTab(deporte: string): void {
    this.deporteActivo = deporte;
  }

  /**
   * Open modal to add a new sport
   */
  abrirModalAgregarDeporte(): void {
    this.deportesDisponibles = this.getDeportesDisponiblesParaAgregar();
    if (this.deportesDisponibles.length === 0) {
      this.dialogos.fire({
        title: 'No hay deportes disponibles',
        text: 'El alumno ya está inscrito en todos los deportes disponibles',
        icon: 'info',
      });
      return;
    }
    this.nuevoDeporte = this.deportesDisponibles[0];
    this.gradoInicialDeporte = '';

    // Set default dates to today
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    const todayFormatted = `${yyyy}-${mm}-${dd}`;

    this.fechaAltaDeporte = todayFormatted;
    this.fechaAltaInicialDeporte = '';
    this.fechaGradoDeporte = todayFormatted;
    this.onNuevoDeporteChange(this.nuevoDeporte);
    this.mostrarModalAgregarDeporte = true;
  }

  /**
   * Close modal to add sport
   */
  cerrarModalAgregarDeporte(): void {
    this.mostrarModalAgregarDeporte = false;
    this.nuevoDeporte = '';
    this.gradoInicialDeporte = '';
    this.fechaAltaDeporte = '';
    this.fechaAltaInicialDeporte = '';
    this.fechaGradoDeporte = '';
  }

  esDeporteSinGrado(deporte?: string | null): boolean {
    if (!deporte) {
      return false;
    }
    return this.catalogo.sinGrados(deporte);
  }

  requiereGradoNuevoDeporte(): boolean {
    return !this.esDeporteSinGrado(this.nuevoDeporte);
  }

  onNuevoDeporteChange(deporte: string): void {
    if (this.esDeporteSinGrado(deporte)) {
      this.gradoInicialDeporte = '';
      this.fechaGradoDeporte = '';
      return;
    }

    // Grado inicial: el primero que ofrece el sistema de grados de la disciplina (BLANCO en Taemoi).
    const gradosDeLaDisciplina = this.catalogo.gradosSeleccionables(deporte).map((grado) => grado.codigo);
    if (!gradosDeLaDisciplina.includes(this.gradoInicialDeporte)) {
      this.gradoInicialDeporte = gradosDeLaDisciplina[0] ?? '';
    }

    if (!this.fechaGradoDeporte) {
      this.fechaGradoDeporte = this.fechaAltaDeporte || this.getFechaActual();
    }
  }

  /**
   * Add a new sport to the alumno
   */
  agregarDeporte(): void {
    const id = this.alumnoId;
    const requiereGrado = this.requiereGradoNuevoDeporte();
    if (!this.nuevoDeporte || !this.fechaAltaDeporte || !id) {
      return;
    }
    if (requiereGrado && (!this.gradoInicialDeporte || !this.fechaGradoDeporte)) {
      return;
    }

    const gradoInicial = requiereGrado ? this.gradoInicialDeporte : null;
    const fechaGrado = requiereGrado ? this.fechaGradoDeporte : null;
    const fechaAltaInicial = this.fechaAltaInicialDeporte || null;

    // Save the new sport to switch to it after adding
    const deporteToActivate = this.nuevoDeporte;

    this.alumnoService
      .agregarDeporteAAlumno(
        id,
        this.nuevoDeporte,
        gradoInicial,
        this.fechaAltaDeporte,
        fechaGrado,
        fechaAltaInicial
      )
      .subscribe({
        next: () => {
          this.dialogos.fire({
            title: '¡Deporte agregado!',
            text: `El deporte ${getDeporteLabel(deporteToActivate)} ha sido agregado exitosamente`,
            icon: 'success',
            timer: 2000,
          });
          // Si ya se ve otro alumno, solo el aviso.
          if (this.yaNoSeVe(id)) {
            return;
          }
          this.cerrarModalAgregarDeporte();
          // Reload and switch to the newly added sport
          this.leerMientrasSeVea(id, () => this.alumnoService.obtenerDeportesDelAlumno(id)).subscribe({
            next: (deportes: AlumnoDeporteDTO[]) => {
              this.deportesDelAlumno = this.ordenarDeportesPorPrincipal(deportes);
              // Switch to the newly added sport
              this.deporteActivo = deporteToActivate;
              this.deportesDisponibles = this.getDeportesDisponiblesParaAgregar();
            }
          });
        },
        error: (error) => {
          this.dialogos.fire({
            title: 'Error',
            text: error.error || 'No se pudo agregar el deporte',
            icon: 'error',
          });
        },
      });
  }

  /**
   * Remove a sport from the alumno
   */
  removerDeporte(deporte: string): void {
    if (this.deportesDelAlumno.length === 1) {
      this.dialogos.fire({
        title: 'No se puede eliminar',
        text: 'El alumno debe tener al menos un deporte asignado',
        icon: 'warning',
      });
      return;
    }

    const id = this.idEnPantalla();
    if (!id) {
      return;
    }

    // Verificar si el deporte está activo o inactivo
    const deporteItem = this.deportesDelAlumno.find(d => d.deporte === deporte);
    const estaInactivo = deporteItem?.activo === false;

    if (estaInactivo) {
      // Si ya está inactivo, solo mostrar opción de eliminar completamente
      this.dialogos.fire({
        title: '¿Eliminar deporte?',
        html: `
          <p>El deporte <strong>${getDeporteLabel(deporte)}</strong> será eliminado completamente.</p>
          <p style="color: #d33; margin-top: 1rem;"><strong>Esta acción es irreversible</strong> y eliminará todos los datos asociados (grado, historial, etc.).</p>
        `,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Sí, eliminar',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#d33',
        cancelButtonColor: '#6c757d',
      }, 'eliminar-deporte').then((result) => {
        if (result.isConfirmed && !this.avisarSiYaNoSeVe(id, 'No se pudo eliminar el deporte')) {
          this.ejecutarEliminacionDeporte(id, deporte);
        }
      });
    } else {
      // Si está activo, mostrar opciones de desactivar o eliminar
      this.dialogos.fire({
        title: '¿Qué deseas hacer?',
        html: `
          <p>Selecciona una opción para el deporte <strong>${getDeporteLabel(deporte)}</strong>:</p>
          <ul style="text-align: left; margin-top: 1rem;">
            <li><strong>Desactivar:</strong> Mantiene todos los datos (grado, historial) pero marca el deporte como inactivo</li>
            <li><strong>Eliminar:</strong> Elimina completamente el deporte y todos sus datos (irreversible)</li>
          </ul>
        `,
        icon: 'question',
        showCancelButton: true,
        showDenyButton: true,
        confirmButtonText: 'Desactivar',
        denyButtonText: 'Eliminar completamente',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#ffa500',
        denyButtonColor: '#d33',
        cancelButtonColor: '#6c757d',
      }, 'desactivar-o-eliminar-deporte').then((result) => {
        if (result.isConfirmed && !this.avisarSiYaNoSeVe(id, 'No se pudo desactivar el deporte')) {
          // Desactivar (soft delete)
          this.alumnoService.desactivarDeporteDeAlumno(id, deporte).subscribe({
            next: () => {
              this.dialogos.fire({
                title: '¡Desactivado!',
                text: 'El deporte ha sido desactivado. Puedes reactivarlo cuando quieras.',
                icon: 'success',
                timer: 2000,
              });
              this.releerFichaYDeportes(id);
            },
            error: (error) => {
              this.dialogos.fire({
                title: 'Error',
                text: error.error || 'No se pudo desactivar el deporte',
                icon: 'error',
              });
            },
          });
        } else if (result.isDenied && !this.avisarSiYaNoSeVe(id, 'No se pudo eliminar el deporte')) {
          this.ejecutarEliminacionDeporte(id, deporte);
        }
      });
    }
  }

  private ejecutarEliminacionDeporte(id: number, deporte: string): void {
    this.alumnoService.removerDeporteDeAlumno(id, deporte).subscribe({
      next: () => {
        this.dialogos.fire({
          title: '¡Eliminado!',
          text: 'El deporte ha sido eliminado completamente',
          icon: 'success',
          timer: 2000,
        });

        if (this.yaNoSeVe(id)) {
          return;
        }
        // If we removed the active sport, switch to the first remaining one
        if (this.deporteActivo === deporte && this.deportesDelAlumno.length > 1) {
          const otherDeporte = this.deportesDelAlumno.find(d => d.deporte !== deporte);
          if (otherDeporte) {
            this.deporteActivo = otherDeporte.deporte;
          }
        }

        this.releerFichaYDeportes(id);
      },
      error: (error) => {
        this.dialogos.fire({
          title: 'Error',
          text: error.error || 'No se pudo eliminar el deporte',
          icon: 'error',
        });
      },
    });
  }

  /**
   * Activate an inactive sport
   */
  activarDeporte(deporte: string): void {
    if (!this.alumnoId) {
      return;
    }
    const id = this.idEnPantalla();

    this.dialogos.fire({
      title: '¿Activar deporte?',
      text: `¿Deseas reactivar el deporte ${getDeporteLabel(deporte)}? Se mantendrán todos los datos (grado, historial, etc.).`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, activar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#28a745',
      cancelButtonColor: '#6c757d',
    }).then((result) => {
      if (result.isConfirmed && !this.avisarSiYaNoSeVe(id, 'No se pudo activar el deporte')) {
        this.alumnoService.activarDeporteDeAlumno(id, deporte).subscribe({
          next: () => {
            this.dialogos.fire({
              title: '¡Activado!',
              text: 'El deporte ha sido reactivado correctamente',
              icon: 'success',
              timer: 2000,
            });
            this.releerFichaYDeportes(id);
          },
          error: (error) => {
            this.dialogos.fire({
              title: 'Error',
              text: error.error || 'No se pudo activar el deporte',
              icon: 'error',
            });
          },
        });
      }
    });
  }

  /**
   * Deactivate a sport (soft delete - keeps all data but marks as inactive)
   */
  desactivarDeporte(deporte: string): void {
    if (!this.alumnoId) {
      return;
    }
    const id = this.idEnPantalla();

    // Verificar que hay más de un deporte activo
    if (this.getDeportesActivosCount() <= 1) {
      this.dialogos.fire({
        title: 'No se puede desactivar',
        text: 'No se puede desactivar el último deporte activo del alumno.',
        icon: 'warning',
      });
      return;
    }

    this.dialogos.fire({
      title: '¿Desactivar deporte?',
      text: `¿Deseas desactivar el deporte ${getDeporteLabel(deporte)}? Se mantendrán todos los datos (grado, historial, etc.) y podrás reactivarlo cuando quieras.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, desactivar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#ffa500',
      cancelButtonColor: '#6c757d',
    }).then((result) => {
      if (result.isConfirmed && !this.avisarSiYaNoSeVe(id, 'No se pudo desactivar el deporte')) {
        this.alumnoService.desactivarDeporteDeAlumno(id, deporte).subscribe({
          next: () => {
            this.dialogos.fire({
              title: '¡Desactivado!',
              text: 'El deporte ha sido desactivado. Puedes reactivarlo cuando quieras.',
              icon: 'success',
              timer: 2000,
            });
            this.releerFichaYDeportes(id);
          },
          error: (error) => {
            this.dialogos.fire({
              title: 'Error',
              text: error.error || 'No se pudo desactivar el deporte',
              icon: 'error',
            });
          },
        });
      }
    });
  }

  /**
   * Eliminar, dar de baja o dar de alta al alumno
   * Muestra opciones diferentes según si el alumno está activo o inactivo
   */
  /** Acciones reservadas a la gestión: eliminar al alumno y crear convocatorias. Las pantallas de sede lo cierran. */
  protected get accionesDeGestion(): boolean {
    return true;
  }

  eliminarODarDeBajaAlumno(): void {
    if (!this.alumnoId) {
      return;
    }

    const id = this.idEnPantalla();
    const deportes = this.deportesDelAlumno;
    const alumnoActivo = this.isAlumnoActivo();
    const puedeEliminar = this.accionesDeGestion;
    const opcionEliminar = puedeEliminar
      ? '<li><strong>Eliminar completamente:</strong> Elimina permanentemente al alumno y toda su información (irreversible)</li>'
      : '';

    if (alumnoActivo) {
      // Alumno ACTIVO - Mostrar opciones de dar de baja o eliminar
      this.dialogos.fire({
        title: '¿Qué deseas hacer?',
        html: `
          <p>Selecciona una opción para <strong>${this.alumno.nombre} ${this.alumno.apellidos}</strong>:</p>
          <ul style="text-align: left; margin-top: 1rem;">
            <li><strong>Dar de baja:</strong> Desactiva todos los deportes activos y mantiene todos los datos (historial, grupos, productos, etc.)</li>
            ${opcionEliminar}
          </ul>
        `,
        icon: 'warning',
        showCancelButton: true,
        showDenyButton: puedeEliminar,
        confirmButtonText: 'Dar de baja',
        denyButtonText: 'Eliminar completamente',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#ffa500',
        denyButtonColor: '#d33',
        cancelButtonColor: '#6c757d',
      }, 'baja-o-eliminar').then((result) => {
        if (result.isConfirmed && !this.avisarSiYaNoSeVe(id, 'No se pudo dar de baja al alumno')) {
          // Dar de baja (soft delete)
          this.darDeBajaAlumno(id, deportes);
        } else if (result.isDenied && !this.avisarSiYaNoSeVe(id, 'No se pudo eliminar al alumno')) {
          // Eliminar completamente (hard delete)
          this.eliminarAlumnoCompletamente(id);
        }
      });
    } else {
      // Alumno INACTIVO - Mostrar opciones de dar de alta o eliminar
      this.dialogos.fire({
        title: '¿Qué deseas hacer?',
        html: `
          <p>Selecciona una opción para <strong>${this.alumno.nombre} ${this.alumno.apellidos}</strong> (actualmente inactivo):</p>
          <ul style="text-align: left; margin-top: 1rem;">
            <li><strong>Dar de alta:</strong> Reactiva al alumno en uno de sus deportes</li>
            ${opcionEliminar}
          </ul>
        `,
        icon: 'question',
        showCancelButton: true,
        showDenyButton: puedeEliminar,
        confirmButtonText: 'Dar de alta',
        denyButtonText: 'Eliminar completamente',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#28a745',
        denyButtonColor: '#d33',
        cancelButtonColor: '#6c757d',
      }, 'alta-o-eliminar').then((result) => {
        if (result.isConfirmed && !this.avisarSiYaNoSeVe(id, 'No se pudo activar el deporte')) {
          // Dar de alta
          this.darDeAltaAlumno(id, deportes);
        } else if (result.isDenied && !this.avisarSiYaNoSeVe(id, 'No se pudo eliminar al alumno')) {
          // Eliminar completamente (hard delete)
          this.eliminarAlumnoCompletamente(id);
        }
      });
    }
  }

  /**
   * Dar de baja al alumno (soft delete)
   * Usa el endpoint del backend que maneja correctamente la desactivación de todos los deportes
   */
  private darDeBajaAlumno(id = this.idEnPantalla(), deportes = this.deportesDelAlumno): void {
    if (!id) {
      return;
    }

    // Obtener todos los deportes activos para mostrar feedback
    const deportesActivos = deportes.filter(d => d.activo !== false);

    if (deportesActivos.length === 0) {
      this.dialogos.fire({
        title: 'Información',
        text: 'El alumno ya está inactivo (no tiene deportes activos)',
        icon: 'info',
      });
      return;
    }

    // Usar el endpoint del backend que maneja la lógica completa de dar de baja
    this.endpointsService.darDeBajaAlumno(id).subscribe({
      next: () => {
        this.dialogos.fire({
          title: '¡Dado de baja!',
          text: `El alumno ha sido dado de baja en todos sus deportes (${deportesActivos.length} ${deportesActivos.length === 1 ? 'deporte' : 'deportes'}).`,
          icon: 'success',
          timer: 3000,
        });
        this.releerFichaYDeportes(id);
      },
      error: (error: any) => {
        this.dialogos.fire({
          title: 'Error',
          text: this.motivoDelServidor(error, 'No se pudo dar de baja al alumno'),
          icon: 'error',
        });
      },
    });
  }

  /**
   * Eliminar completamente al alumno (hard delete)
   */
  private eliminarAlumnoCompletamente(id = this.idEnPantalla()): void {
    if (!id) {
      return;
    }

    this.dialogos.fire({
      title: '¿Estás completamente seguro?',
      html: `
        <p>Esta acción <strong>NO SE PUEDE DESHACER</strong>.</p>
        <p>Se eliminarán permanentemente:</p>
        <ul style="text-align: left; margin-top: 1rem;">
          <li>Todos los datos personales</li>
          <li>Historial de deportes y grados</li>
          <li>Asignaciones a grupos y turnos</li>
          <li>Productos y pagos</li>
          <li>Documentos adjuntos</li>
          <li>Convocatorias de examen</li>
        </ul>
      `,
      icon: 'error',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar permanentemente',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#d33',
      cancelButtonColor: '#6c757d',
    }, 'eliminar-alumno').then((result) => {
      if (result.isConfirmed && !this.avisarSiYaNoSeVe(id, 'No se pudo eliminar al alumno')) {
        this.endpointsService.eliminarAlumnos(id).subscribe({
          next: () => {
            this.dialogos.fire({
              title: '¡Eliminado!',
              text: 'El alumno ha sido eliminado completamente del sistema.',
              icon: 'success',
              timer: 2000,
            }).then(() => {
              // Si ya se ve otro alumno, no se sale de su ficha.
              if (!this.yaNoSeVe(id)) {
                this.router.navigate(['/alumnosListar']);
              }
            });
          },
          error: (error) => {
            this.dialogos.fire({
              title: 'Error',
              text: this.motivoDelServidor(error, 'No se pudo eliminar al alumno'),
              icon: 'error',
            });
          },
        });
      }
    });
  }

  /**
   * Dar de alta al alumno
   * Permite elegir qué deporte activar si tiene varios inactivos
   */
  private darDeAltaAlumno(id = this.idEnPantalla(), deportes = this.deportesDelAlumno): void {
    if (!id) {
      return;
    }

    // Obtener todos los deportes inactivos
    const deportesInactivos = deportes.filter(d => d.activo === false);

    if (deportesInactivos.length === 0) {
      this.dialogos.fire({
        title: 'Información',
        text: 'El alumno ya está activo (tiene deportes activos)',
        icon: 'info',
      });
      return;
    }

    // Si tiene un solo deporte, activarlo directamente
    if (deportesInactivos.length === 1) {
      this.activarDeporteYLimpiarFechas(id, deportesInactivos[0].deporte);
      return;
    }

    // Si tiene múltiples deportes, mostrar selector
    const deportesOptions = deportesInactivos.map(d =>
      `<option value="${d.deporte}">${getDeporteLabel(d.deporte)}</option>`
    ).join('');

    this.dialogos.fire({
      title: 'Selecciona el deporte a activar',
      html: `
        <p>El alumno tiene ${deportesInactivos.length} deportes inactivos.</p>
        <p>¿Qué deporte deseas activar?</p>
        <select id="deporte-select" class="swal2-input" style="width: 80%;">
          <option value="">Selecciona un deporte...</option>
          <option value="TODOS">✓ Todos los deportes</option>
          ${deportesOptions}
        </select>
      `,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Activar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#28a745',
      cancelButtonColor: '#6c757d',
      didOpen: () => {
        attachSwalSelectSearch({ selectId: 'deporte-select', placeholder: 'Buscar deporte...' });
      },
      preConfirm: () => {
        const deporteSelect = document.getElementById('deporte-select') as HTMLSelectElement;
        if (!deporteSelect.value) {
          this.dialogos.showValidationMessage('Debes seleccionar un deporte');
          return false;
        }
        return deporteSelect.value;
      },
    }, 'alta-deporte').then((result) => {
      if (result.isConfirmed && result.value && !this.avisarSiYaNoSeVe(id, 'No se pudo activar el deporte')) {
        if (result.value === 'TODOS') {
          this.activarTodosLosDeportesYLimpiarFechas(id, deportesInactivos);
        } else {
          this.activarDeporteYLimpiarFechas(id, result.value);
        }
      }
    });
  }

  /**
   * Activa un deporte específico y limpia las fechas de baja
   */
  private activarDeporteYLimpiarFechas(id: number, deporte: string): void {
    // Activar el deporte seleccionado - el backend ya actualiza el alumno automáticamente
    this.alumnoService.activarDeporteDeAlumno(id, deporte).subscribe({
      next: () => {
        this.dialogos.fire({
          title: '¡Dado de alta!',
          text: `El alumno ha sido dado de alta en ${getDeporteLabel(deporte)}.`,
          icon: 'success',
          timer: 3000,
        });
        this.releerFichaYDeportes(id);
      },
      error: (error) => {
        this.dialogos.fire({
          title: 'Error',
          text: error.error || 'No se pudo activar el deporte',
          icon: 'error',
        });
      },
    });
  }

  /**
   * Activa todos los deportes inactivos y limpia las fechas de baja
   */
  private activarTodosLosDeportesYLimpiarFechas(id: number, deportesInactivos: AlumnoDeporteDTO[]): void {
    if (deportesInactivos.length === 0) {
      return;
    }

    // Crear array de observables para activar cada deporte
    const activarDeportesObservables = deportesInactivos.map(deporte =>
      this.alumnoService.activarDeporteDeAlumno(id, deporte.deporte)
    );

    // Ejecutar todas las activaciones secuencialmente
    concat(...activarDeportesObservables).subscribe({
      next: () => {
        // Se ejecuta después de cada activación individual
      },
      error: (error: any) => {
        this.dialogos.fire({
          title: 'Error',
          text: error.error || 'No se pudieron activar algunos deportes',
          icon: 'error',
        });
      },
      complete: () => {
        // El backend ya actualiza el alumno automáticamente al activar cada deporte
        // Solo recargamos los datos para reflejar los cambios
        const deportesLabels = deportesInactivos.map(d => getDeporteLabel(d.deporte)).join(', ');
        this.dialogos.fire({
          title: '¡Dado de alta!',
          text: `El alumno ha sido dado de alta en todos sus deportes: ${deportesLabels}.`,
          icon: 'success',
          timer: 3000,
        });
        this.releerFichaYDeportes(id);
      },
    });
  }

  /**
   * Get the AlumnoDeporteDTO for the active sport
   */
  getDeporteActivo(): AlumnoDeporteDTO | undefined {
    return this.deportesDelAlumno.find(d => d.deporte === this.deporteActivo);
  }

  /**
   * Get the grade name for a specific sport
   */
  getGradoDelDeporte(deporte: string): string {
    const alumnoDeporte = this.deportesDelAlumno.find(d => d.deporte === deporte);
    return alumnoDeporte?.grado || 'Sin grado';
  }

  /**
   * Get deporte label (for display)
   */
  getDeporteLabel(deporte: string): string {
    return getDeporteLabel(deporte);
  }

  /** D10: botón «Añadir derecho de examen» (solo Kickboxing de Taemoi). */
  ofreceDerechoExamen(deporte: string): boolean {
    return ofreceDerechoExamenManual(this.catalogo.esLegadoTaemoi(), deporte);
  }

  /** D10: botón «Pasar de grado por recompensa» (el resto de casos). */
  ofreceRecompensaGrado(deporte: string): boolean {
    return ofreceRecompensa(this.catalogo.esLegadoTaemoi(), deporte);
  }

  /**
   * Get the count of active sports for this alumno
   */
  getDeportesActivosCount(): number {
    return this.deportesDelAlumno.filter(d => d.activo !== false).length;
  }

  /**
   * Check if alumno is active based on sport count
   * Alumno is active if has at least 1 active sport
   */
  isAlumnoActivo(): boolean {
    return this.getDeportesActivosCount() > 0;
  }

  /**
   * Open modal to update grade for a specific sport
   */
  abrirModalActualizarGrado(deporte: string): void {
    this.deporteParaActualizarGrado = deporte;
    const deporteActual = this.deportesDelAlumno.find(d => d.deporte === deporte);
    this.nuevoGradoActualizar = deporteActual?.grado || this.catalogo.gradosSeleccionables(deporte)[0]?.codigo || '';
    this.fechaGradoActualizar =
      this.formatDateForInput(deporteActual?.fechaGrado) || this.formatDateForInput(new Date());
    this.mostrarModalActualizarGrado = true;
  }

  /**
   * Close grade update modal
   */
  cerrarModalActualizarGrado(): void {
    this.mostrarModalActualizarGrado = false;
    this.deporteParaActualizarGrado = '';
    this.nuevoGradoActualizar = '';
    this.fechaGradoActualizar = '';
  }

  /**
   * Update grade for a specific sport
   */
  actualizarGradoDeporte(): void {
    const id = this.alumnoId;
    const deporte = this.deporteParaActualizarGrado;
    const grado = this.nuevoGradoActualizar;
    const fechaGrado = this.fechaGradoActualizar;
    if (!deporte && grado) {
      // El diálogo del panel se aceptó después de pasar a otro alumno: su deporte ya se había vaciado.
      this.dialogos.fire({
        title: 'Error',
        text: 'No se pudo actualizar el grado o la fecha',
        icon: 'error',
      });
      return;
    }
    if (!deporte || !grado || !id) {
      return;
    }

    const updates = [this.alumnoService.actualizarGradoPorDeporte(id, deporte, grado)];

    if (fechaGrado) {
      updates.push(this.alumnoService.actualizarFechaGrado(id, deporte, fechaGrado));
    }

    concat(...updates).subscribe({
      complete: () => {
        const deporteLabel = getDeporteLabel(deporte);
        const gradoNombre = this.getGradoNombre(grado, deporte);
        const mensaje = fechaGrado
          ? `El grado y la fecha para ${deporteLabel} han sido actualizados a ${gradoNombre}`
          : `El grado para ${deporteLabel} ha sido actualizado a ${gradoNombre}`;

        this.dialogos.fire({
          title: 'Grado actualizado!',
          text: mensaje,
          icon: 'success',
          timer: 2000,
        });
        // Si ya se ve otro alumno, solo el aviso.
        if (this.yaNoSeVe(id)) {
          return;
        }
        this.cerrarModalActualizarGrado();
        // Reload sports data while preserving the current active tab
        this.cargarDeportesDelAlumno(id, true);
      },
      error: (error) => {
        this.dialogos.fire({
          title: 'Error',
          text: error.error || 'No se pudo actualizar el grado o la fecha',
          icon: 'error',
        });
      },
    });
  }

  /**
   * Update exam eligibility for a specific sport
   */
  actualizarAptoParaExamen(deporte: string, event: any): void {
    const id = this.alumnoId;
    if (!id) {
      return;
    }

    const aptoParaExamen = event.target.checked;

    this.alumnoService
      .actualizarAptoParaExamen(id, deporte, aptoParaExamen)
      .subscribe({
        next: () => {
          this.dialogos.fire({
            title: '¡Actualizado!',
            text: `Estado de aptitud para examen actualizado en ${getDeporteLabel(deporte)}`,
            icon: 'success',
            timer: 1500,
            showConfirmButton: false,
          });
          // Reload sports data while preserving the current active tab
          this.cargarDeportesDelAlumno(id, true);
        },
        error: (error) => {
          // Revert the checkbox
          event.target.checked = !aptoParaExamen;
          this.dialogos.fire({
            title: 'Error',
            text: error.error || 'No se pudo actualizar el estado',
            icon: 'error',
          });
        },
      });
  }

  /**
   * Update grade date for a specific sport
   */
  actualizarFechaGrado(deporte: string, event: any): void {
    const id = this.alumnoId;
    if (!id) {
      return;
    }

    const fechaGrado = event.target.value;
    if (!fechaGrado) {
      return;
    }

    this.alumnoService
      .actualizarFechaGrado(id, deporte, fechaGrado)
      .subscribe({
        next: () => {
          this.dialogos.fire({
            title: '¡Fecha actualizada!',
            text: `Fecha de grado actualizada en ${getDeporteLabel(deporte)}`,
            icon: 'success',
            timer: 1500,
            showConfirmButton: false,
          });
          // Reload sports data while preserving the current active tab
          this.cargarDeportesDelAlumno(id, true);
        },
        error: (error) => {
          this.dialogos.fire({
            title: 'Error',
            text: error.error || 'No se pudo actualizar la fecha',
            icon: 'error',
          });
          // Reload to revert the date input, preserve tab
          this.cargarDeportesDelAlumno(id, true);
        },
      });
  }

  /**
   * Update the student's initial enrollment date (fechaAltaInicial) PER SPORT
   */
  actualizarFechaAltaInicial(deporte: string, event: any): void {
    const id = this.alumnoId;
    if (!id) {
      return;
    }

    const fechaAltaInicial = event.target.value;
    if (!fechaAltaInicial) {
      return;
    }

    this.alumnoService
      .actualizarFechaAltaInicialDeporte(id, deporte, fechaAltaInicial)
      .subscribe({
        next: () => {
          this.dialogos.fire({
            title: 'Fecha actualizada',
            text: `Fecha de alta inicial actualizada en ${getDeporteLabel(deporte)}`,
            icon: 'success',
            timer: 1500,
            showConfirmButton: false,
          });
          this.cargarDeportesDelAlumno(id, true);
        },
        error: (error) => {
          this.dialogos.fire({
            title: 'Error',
            text: error.error || 'No se pudo actualizar la fecha',
            icon: 'error',
          });
          this.cargarDeportesDelAlumno(id, true);
        },
      });
  }

  /**
   * Update tipo de tarifa for a specific sport
   */
  /**
   * Handle tipo tarifa change - updates pending changes and autofills cuantia
   */
  onTipoTarifaChange(deporte: string, event: any): void {
    const tipoTarifa = event.target.value;

    // Get or create pending changes for this deporte
    const pending = this.pendingTarifaChanges.get(deporte) || {};
    pending.tipoTarifa = tipoTarifa;

    // Get current deporte data
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    const rolFamiliar = pending.rolFamiliar || deporteData?.rolFamiliar || undefined;

    // Always autofill cuantia with the standard amount for the new tipoTarifa
    // User can manually change it afterwards if they want a custom amount
    pending.cuantiaTarifa = cuantiaEstandar(this.catalogo.tarifa(tipoTarifa), rolFamiliar);

    this.pendingTarifaChanges.set(deporte, pending);
  }

  /**
   * Handle tipo tarifa change from ngModel - accepts value directly
   */
  onTipoTarifaModelChange(deporte: string, tipoTarifa: string): void {
    // Skip if empty value (user selected "Seleccionar tarifa")
    if (!tipoTarifa) {
      return;
    }

    // Get current deporte data
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);

    // Skip if same as current value (no actual change)
    if (deporteData?.tipoTarifa === tipoTarifa) {
      // Remove from pending if it was previously changed
      const existing = this.pendingTarifaChanges.get(deporte);
      if (existing) {
        delete existing.tipoTarifa;
        delete existing.cuantiaTarifa;
        if (Object.keys(existing).length === 0) {
          this.pendingTarifaChanges.delete(deporte);
        }
      }
      return;
    }

    // Get or create pending changes for this deporte
    const pending = this.pendingTarifaChanges.get(deporte) || {};
    pending.tipoTarifa = tipoTarifa;

    const rolFamiliar = pending.rolFamiliar || deporteData?.rolFamiliar || undefined;

    // Always autofill cuantia with the standard amount for the new tipoTarifa
    // User can manually change it afterwards if they want a custom amount
    pending.cuantiaTarifa = cuantiaEstandar(this.catalogo.tarifa(tipoTarifa), rolFamiliar);

    this.pendingTarifaChanges.set(deporte, pending);
  }

  /**
   * Handle cuantia tarifa change - updates pending changes
   */
  onCuantiaTarifaChange(deporte: string, event: any): void {
    const cuantiaTarifa = Number.parseFloat(event.target.value);
    if (Number.isNaN(cuantiaTarifa)) {
      return;
    }

    const pending = this.pendingTarifaChanges.get(deporte) || {};
    pending.cuantiaTarifa = cuantiaTarifa;
    this.pendingTarifaChanges.set(deporte, pending);
  }

  /**
   * Handle cuantia tarifa change from ngModel - accepts value directly
   */
  onCuantiaTarifaModelChange(deporte: string, value: number | string): void {
    const cuantiaTarifa = typeof value === 'string' ? Number.parseFloat(value) : value;
    if (Number.isNaN(cuantiaTarifa)) {
      return;
    }

    const pending = this.pendingTarifaChanges.get(deporte) || {};
    pending.cuantiaTarifa = cuantiaTarifa;
    this.pendingTarifaChanges.set(deporte, pending);
  }

  /**
   * Handle rol familiar change - updates pending changes and recalculates cuantia if the tarifa requires a rol
   */
  onRolFamiliarChange(deporte: string, event: any): void {
    const rolFamiliar = event.target.value;

    const pending = this.pendingTarifaChanges.get(deporte) || {};
    pending.rolFamiliar = rolFamiliar;

    // Tarifa que pide rol familiar: el importe depende del rol
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    const tipoTarifa = pending.tipoTarifa || deporteData?.tipoTarifa;

    if (this.catalogo.tarifa(tipoTarifa)?.requiereRolFamiliar) {
      pending.cuantiaTarifa = cuantiaEstandar(this.catalogo.tarifa(tipoTarifa), rolFamiliar);
    }

    this.pendingTarifaChanges.set(deporte, pending);
  }

  /**
   * Handle rol familiar change from ngModel - accepts value directly
   */
  onRolFamiliarModelChange(deporte: string, rolFamiliar: string): void {
    const pending = this.pendingTarifaChanges.get(deporte) || {};
    pending.rolFamiliar = rolFamiliar;

    // Tarifa que pide rol familiar: el importe depende del rol
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    const tipoTarifa = pending.tipoTarifa || deporteData?.tipoTarifa;

    if (this.catalogo.tarifa(tipoTarifa)?.requiereRolFamiliar) {
      pending.cuantiaTarifa = cuantiaEstandar(this.catalogo.tarifa(tipoTarifa), rolFamiliar);
    }

    this.pendingTarifaChanges.set(deporte, pending);
  }

  /**
   * Handle grupo familiar change - updates pending changes
   */
  onGrupoFamiliarChange(deporte: string, event: any): void {
    const grupoFamiliar = event.target.value;

    const pending = this.pendingTarifaChanges.get(deporte) || {};
    pending.grupoFamiliar = grupoFamiliar;
    this.pendingTarifaChanges.set(deporte, pending);
  }

  /**
   * Handle grupo familiar change from ngModel - accepts value directly
   */
  onGrupoFamiliarModelChange(deporte: string, grupoFamiliar: string): void {
    const pending = this.pendingTarifaChanges.get(deporte) || {};
    pending.grupoFamiliar = grupoFamiliar;
    this.pendingTarifaChanges.set(deporte, pending);
  }

  /**
   * Update tiene licencia for a specific sport
   */
  /**
   * Handle tieneLicencia toggle - now uses pending changes pattern
   * to allow batch update with numeroLicencia and fechaLicencia
   */
  onTieneLicenciaChange(deporte: string, event: any): void {
    const tieneLicencia = event.target.checked;

    const pending = this.pendingLicenciaChanges.get(deporte) || {};
    pending.tieneLicencia = tieneLicencia;
    this.pendingLicenciaChanges.set(deporte, pending);
  }

  /**
   * Update numero de licencia for a specific sport
   */
  actualizarNumeroLicencia(deporte: string, event: any): void {
    const id = this.alumnoId;
    if (!id) {
      return;
    }

    const numeroLicencia = Number.parseInt(event.target.value, 10);
    if (Number.isNaN(numeroLicencia)) {
      return;
    }

    this.alumnoService
      .actualizarNumeroLicenciaDeporte(id, deporte, numeroLicencia)
      .subscribe({
        next: () => {
          this.dialogos.fire({
            title: 'Número actualizado',
            text: `Número de licencia actualizado en ${getDeporteLabel(deporte)}`,
            icon: 'success',
            timer: 1500,
            showConfirmButton: false,
          });
          this.cargarDeportesDelAlumno(id, true);
        },
        error: (error) => {
          this.dialogos.fire({
            title: 'Error',
            text: error.error || 'No se pudo actualizar el número de licencia',
            icon: 'error',
          });
          this.cargarDeportesDelAlumno(id, true);
        },
      });
  }

  /**
   * Update fecha de licencia for a specific sport
   */
  actualizarFechaLicencia(deporte: string, event: any): void {
    const id = this.alumnoId;
    if (!id) {
      return;
    }

    const fechaLicencia = event.target.value;
    if (!fechaLicencia) {
      return;
    }

    this.alumnoService
      .actualizarFechaLicenciaDeporte(id, deporte, fechaLicencia)
      .subscribe({
        next: () => {
          this.dialogos.fire({
            title: 'Fecha actualizada',
            text: `Fecha de licencia actualizada en ${getDeporteLabel(deporte)}`,
            icon: 'success',
            timer: 1500,
            showConfirmButton: false,
          });
          this.cargarDeportesDelAlumno(id, true);
        },
        error: (error) => {
          this.dialogos.fire({
            title: 'Error',
            text: error.error || 'No se pudo actualizar la fecha',
            icon: 'error',
          });
          this.cargarDeportesDelAlumno(id, true);
        },
      });
  }

  /**
   * Update competidor status for a specific sport
   */
  actualizarCompetidor(deporte: string, event: any): void {
    const id = this.alumnoId;
    if (!id) {
      return;
    }

    const competidor = event.target.checked;

    this.alumnoService
      .actualizarCompetidorDeporte(id, deporte, competidor)
      .subscribe({
        next: () => {
          this.dialogos.fire({
            title: 'Competidor actualizado',
            text: `Estado de competidor actualizado en ${getDeporteLabel(deporte)}`,
            icon: 'success',
            timer: 1500,
            showConfirmButton: false,
          });
          this.cargarDeportesDelAlumno(id, true);
        },
        error: (error) => {
          this.dialogos.fire({
            title: 'Error',
            text: error.error || 'No se pudo actualizar el estado de competidor',
            icon: 'error',
          });
          this.cargarDeportesDelAlumno(id, true);
        },
      });
  }

  /**
   * Update peso for a specific sport
   */
  actualizarPeso(deporte: string, event: any): void {
    const id = this.alumnoId;
    if (!id) {
      return;
    }

    const peso = Number.parseFloat(event.target.value);
    if (Number.isNaN(peso)) {
      return;
    }

    this.alumnoService
      .actualizarPesoDeporte(id, deporte, peso)
      .subscribe({
        next: () => {
          this.dialogos.fire({
            title: 'Peso actualizado',
            text: `Peso actualizado en ${getDeporteLabel(deporte)}`,
            icon: 'success',
            timer: 1500,
            showConfirmButton: false,
          });
          this.cargarDeportesDelAlumno(id, true);
        },
        error: (error) => {
          this.dialogos.fire({
            title: 'Error',
            text: error.error || 'No se pudo actualizar el peso',
            icon: 'error',
          });
          this.cargarDeportesDelAlumno(id, true);
        },
      });
  }

  /**
   * Update fecha de peso for a specific sport
   */
  actualizarFechaPeso(deporte: string, event: any): void {
    const id = this.alumnoId;
    if (!id) {
      return;
    }

    const fechaPeso = event.target.value;
    if (!fechaPeso) {
      return;
    }

    this.alumnoService
      .actualizarFechaPesoDeporte(id, deporte, fechaPeso)
      .subscribe({
        next: () => {
          this.dialogos.fire({
            title: 'Fecha actualizada',
            text: `Fecha de peso actualizada en ${getDeporteLabel(deporte)}`,
            icon: 'success',
            timer: 1500,
            showConfirmButton: false,
          });
          this.cargarDeportesDelAlumno(id, true);
        },
        error: (error) => {
          this.dialogos.fire({
            title: 'Error',
            text: error.error || 'No se pudo actualizar la fecha',
            icon: 'error',
          });
          this.cargarDeportesDelAlumno(id, true);
        },
      });
  }

  /**
   * Open convocatoria modal for a specific sport
   * Shows a selection swal to choose or create a convocatoria
   */
  abrirModalConvocatoriasPorDeporte(deporte: string): void {
    if (!this.alumnoId) {
      return;
    }

    const id = this.idEnPantalla();
    const deportes = this.deportesDelAlumno;
    this.deporteParaConvocatoria = deporte;

    this.endpointsService.obtenerConvocatorias(deporte).subscribe({
      next: (convocatorias: any[]) => {
        // Llega tarde: ya se ve otro alumno.
        if (this.yaNoSeVe(id)) {
          return;
        }
        const convocatoriasOrdenadas = [...convocatorias].sort((a, b) =>
          new Date(b.fechaConvocatoria).getTime() - new Date(a.fechaConvocatoria).getTime()
        );

        if (convocatoriasOrdenadas.length === 0) {
          if (!this.accionesDeGestion) {
            this.dialogos.fire({
              title: 'Información',
              text: `No hay convocatorias de ${this.getDeporteLabel(deporte)}. Las crea gestión.`,
              icon: 'info',
            });
            return;
          }
          this.abrirSwalCrearConvocatoria(deporte, id, deportes);
          return;
        }

        const inputOptions: Record<string, string> = {};
        convocatoriasOrdenadas.forEach((convocatoria) => {
          const fecha = this.formatDateForInput(convocatoria.fechaConvocatoria);
          inputOptions[String(convocatoria.id)] = `${fecha}`;
        });

        const ahora = new Date();
        const proximas = convocatoriasOrdenadas
          .filter((conv) => new Date(conv.fechaConvocatoria) >= ahora)
          .sort((a, b) =>
            new Date(a.fechaConvocatoria).getTime() - new Date(b.fechaConvocatoria).getTime()
          );
        const convocatoriaDefault = proximas[0] ?? convocatoriasOrdenadas[0];

        this.dialogos.fire({
          title: `Selecciona convocatoria (${this.getDeporteLabel(deporte)})`,
          input: 'select',
          inputOptions,
          inputPlaceholder: 'Selecciona una convocatoria',
          inputValue: String(convocatoriaDefault.id),
          showCancelButton: true,
          showDenyButton: this.accionesDeGestion,
          confirmButtonText: 'Añadir',
          denyButtonText: 'Crear nueva',
          cancelButtonText: 'Cancelar',
          inputValidator: (value) => {
            if (value) {
              return null;
            }
            return 'Debes seleccionar una convocatoria';
          },
        }).then((result) => {
          if (result.isConfirmed && result.value) {
            const convocatoriaSeleccionada = convocatoriasOrdenadas.find(
              (conv) => String(conv.id) === String(result.value)
            );
            if (convocatoriaSeleccionada) {
              this.agregarAConvocatoriaPorDeporte(convocatoriaSeleccionada, id, deportes);
            }
          } else if (result.isDenied && !this.avisarSiYaNoSeVe(id, 'No se pudo crear la convocatoria')) {
            this.abrirSwalCrearConvocatoria(deporte, id, deportes);
          }
        });
      },
      error: () => {
        if (this.yaNoSeVe(id)) {
          return;
        }
        this.dialogos.fire({
          title: 'Error',
          text: 'No se pudieron cargar las convocatorias',
          icon: 'error',
        });
      },
    });
  }

  /**
   * Load convocatorias filtered by sport and open the modal
   */
  private cargarConvocatoriasFiltradasPorDeporte(deporte: string, porRecompensa: boolean): void {
    this.deporteParaConvocatoria = deporte;
    this.alumnoEditado.porRecompensa = porRecompensa;

    // Load all convocatorias and filter by sport
    this.endpointsService.obtenerConvocatorias().subscribe({
      next: (convocatorias: any[]) => {
        // Filter convocatorias by the selected sport
        this.convocatoriasFiltradasPorDeporte = convocatorias.filter(
          (conv) => conv.deporte === deporte
        );

        // Find the current convocatoria for this sport
        const ahora = new Date();
        this.convocatoriaActual = this.convocatoriasFiltradasPorDeporte.find((conv) => {
          const fechaConv = new Date(conv.fechaConvocatoria);
          return fechaConv >= ahora;
        }) || null;

        // Remove current from available list
        if (this.convocatoriaActual) {
          this.convocatoriasFiltradasPorDeporte = this.convocatoriasFiltradasPorDeporte.filter(
            (conv) => conv.id !== this.convocatoriaActual.id
          );
        }

        this.mostrarModalConvocatorias = true;
      },
      error: () => {
        this.dialogos.fire({
          title: 'Error',
          text: 'No se pudieron cargar las convocatorias',
          icon: 'error',
        });
      },
    });
  }

  /**
   * Add alumno to convocatoria for a specific sport
   */
  agregarAConvocatoriaPorDeporte(convocatoria: any, id = this.idEnPantalla(), deportes = this.deportesDelAlumno): void {
    if (!id || this.avisarSiYaNoSeVe(id, 'No se pudo agregar a la convocatoria')) {
      return;
    }

    // Find the AlumnoDeporte ID for the selected sport
    const deporteSeleccionado = this.deporteParaConvocatoria || convocatoria.deporte;
    const deporteData = deportes.find(
      (d) => d.deporte === deporteSeleccionado
    );

    if (!deporteData) {
      this.dialogos.fire({
        title: 'Error',
        text: 'No se pudo encontrar el registro del deporte',
        icon: 'error',
      });
      return;
    }

    // Siempre usar el producto de derecho de examen (no recompensa)
    const porRecompensa = false;

    const agregarAlumno = (rojoBordado: boolean) => {
      const alumnoConvocatoriaData = {
        alumno: { id },
        convocatoria: { id: convocatoria.id },
        alumnoDeporte: { id: deporteData.id }, // Link to the specific sport
      };

      this.endpointsService
        .agregarAlumnoAConvocatoriaMultiDeporte(
          convocatoria.id,
          alumnoConvocatoriaData,
          porRecompensa,
          rojoBordado
        )
        .subscribe({
          next: () => {
            this.dialogos.fire({
              title: 'Agregado!',
              text: `El alumno ha sido agregado a la convocatoria de ${getDeporteLabel(
                deporteSeleccionado
              )}`,
              icon: 'success',
              timer: 2000,
            });
            // Si ya se ve otro alumno, solo el aviso.
            if (this.yaNoSeVe(id)) {
              return;
            }
            this.cerrarModalConvocatorias();
            this.cargarConvocatoriasDelAlumno(id);
            this.obtenerProductosAlumno(id);
          },
          error: (error) => {
            this.dialogos.fire({
              title: 'Error',
              text: this.motivoDelServidor(error, 'No se pudo agregar a la convocatoria'),
              icon: 'error',
            });
          },
        });
    };

    if (this.requiereSeleccionCinturonRojo(deporteSeleccionado, deporteData.grado)) {
      this.solicitarTipoCinturonRojo(
        deporteSeleccionado,
        `Selecciona cinturon ${colorGradoRojo(deporteSeleccionado)}`,
        `El alumno pasara a ${colorGradoRojo(deporteSeleccionado)} en ${getDeporteLabel(deporteSeleccionado)}. Selecciona el tipo de cinturon.`
      ).then((rojoBordado) => {
        if (rojoBordado === null || this.avisarSiYaNoSeVe(id, 'No se pudo agregar a la convocatoria')) {
          return;
        }
        agregarAlumno(rojoBordado);
      });
      return;
    }

    agregarAlumno(false);
  }

  private requiereSeleccionCinturonRojo(deporte: string, gradoActual?: string | null): boolean {
    return esSiguienteGradoRojo(deporte, gradoActual ?? null, this.alumno?.fechaNacimiento);
  }

  /** En kickboxing el grado ROJO es marrón: las opciones llevan el color del catálogo de la disciplina. */
  private solicitarTipoCinturonRojo(deporte: string, titulo: string, texto: string): Promise<boolean | null> {
    const color = colorGradoRojoInicial(deporte);
    return this.dialogos.fire({
      title: titulo,
      text: texto,
      input: 'radio',
      inputOptions: {
        normal: `${color} (sin bordar)`,
        bordado: `${color} bordado`,
      },
      inputValue: 'normal',
      showCancelButton: true,
      confirmButtonText: 'Continuar',
      cancelButtonText: 'Cancelar',
      inputValidator: (value) => {
        if (value) {
          return null;
        }
        return 'Debes seleccionar una opcion';
      },
    }).then((result) => {
      if (!result.isConfirmed) {
        return null;
      }
      return result.value === 'bordado';
    });
  }


  // ========== BATCH UPDATE METHODS FOR PENDING CHANGES ==========

  /**
   * Handle numero licencia change - updates pending changes
   */
  onNumeroLicenciaChange(deporte: string, event: any): void {
    const numeroLicencia = Number.parseInt(event.target.value, 10);
    if (Number.isNaN(numeroLicencia)) {
      return;
    }
    const pending = this.pendingLicenciaChanges.get(deporte) || {};
    pending.numeroLicencia = numeroLicencia;
    this.pendingLicenciaChanges.set(deporte, pending);
  }

  /**
   * Handle fecha licencia change - updates pending changes
   */
  onFechaLicenciaChange(deporte: string, event: any): void {
    const fechaLicencia = event.target.value;

    const pending = this.pendingLicenciaChanges.get(deporte) || {};
    pending.fechaLicencia = fechaLicencia;
    this.pendingLicenciaChanges.set(deporte, pending);
  }

  /**
   * Handle competidor change - updates pending changes
   */
  onCompetidorChange(deporte: string, event: any): void {
    const competidor = event.target.checked;

    const pending = this.pendingCompetidorChanges.get(deporte) || {};
    pending.competidor = competidor;
    if (competidor) {
      const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
      const categoriaActual = pending.categoria ?? deporteData?.categoria;
      const categoriaVacia =
        !categoriaActual || (typeof categoriaActual === 'string' && categoriaActual.trim() === '');
      if (categoriaVacia) {
        const categoriaPorEdad = this.obtenerCategoriaPorEdad(deporte);
        if (categoriaPorEdad) {
          pending.categoria = categoriaPorEdad;
        }
      }
    }
    this.pendingCompetidorChanges.set(deporte, pending);
  }

  /**
   * Handle peso change - updates pending changes
   */
  onPesoChange(deporte: string, event: any): void {
    const peso = Number.parseFloat(event.target.value);
    if (Number.isNaN(peso)) {
      return;
    }
    const pending = this.pendingCompetidorChanges.get(deporte) || {};
    pending.peso = peso;
    this.pendingCompetidorChanges.set(deporte, pending);
  }

  /**
   * Handle fecha peso change - updates pending changes
   */
  onFechaPesoChange(deporte: string, event: any): void {
    const fechaPeso = event.target.value;

    const pending = this.pendingCompetidorChanges.get(deporte) || {};
    pending.fechaPeso = fechaPeso;
    this.pendingCompetidorChanges.set(deporte, pending);
  }

  /**
   * Handle fecha alta competicion change - updates pending changes
   */
  onFechaAltaCompeticionChange(deporte: string, event: any): void {
    const fechaAltaCompeticion = event.target.value;

    const pending = this.pendingCompetidorChanges.get(deporte) || {};
    pending.fechaAltaCompeticion = fechaAltaCompeticion;
    this.pendingCompetidorChanges.set(deporte, pending);
  }

  /**
   * Handle fecha alta competidor inicial change - updates pending changes
   */
  onFechaAltaCompetidorInicialChange(deporte: string, event: any): void {
    const fechaAltaCompetidorInicial = event.target.value;

    const pending = this.pendingCompetidorChanges.get(deporte) || {};
    pending.fechaAltaCompetidorInicial = fechaAltaCompetidorInicial;
    this.pendingCompetidorChanges.set(deporte, pending);
  }

  /**
   * Handle categoria change - updates pending changes
   */
  onCategoriaChange(deporte: string, event: any): void {
    const categoria = event.target.value;

    const pending = this.pendingCompetidorChanges.get(deporte) || {};
    pending.categoria = categoria;
    this.pendingCompetidorChanges.set(deporte, pending);
  }

  /**
   * Get current categoria value for a deporte (pending or actual)
   */
  getCategoriaValue(deporte: string): string {
    const deporteItem = this.deportesDelAlumno.find(d => d.deporte === deporte);
    const pending = this.pendingCompetidorChanges.get(deporte);
    const categoriaActual = pending?.categoria ?? deporteItem?.categoria ?? '';
    if (!categoriaActual) {
      const categoriaPorEdad = this.obtenerCategoriaPorEdad(deporte);
      return categoriaPorEdad || '';
    }
    return categoriaActual;
  }

  private obtenerCategoriaPorEdad(deporte?: string | null): string {
    return calcularCategoriaPorEdad(this.alumno?.fechaNacimiento ?? null, deporte);
  }

  /**
   * Handle categoria change via ngModel
   */
  onCategoriaModelChange(deporte: string, categoria: string): void {
    const pending = this.pendingCompetidorChanges.get(deporte) || {};
    pending.categoria = categoria;
    this.pendingCompetidorChanges.set(deporte, pending);
  }

  // ========== HELPER METHODS TO GET DISPLAYED VALUES ==========

  /**
   * Get displayed value for tarifa fields (pending or current)
   */
  getDisplayedTipoTarifa(deporte: string): string {
    const pending = this.pendingTarifaChanges.get(deporte);
    if (pending?.tipoTarifa !== undefined) {
      return pending.tipoTarifa;
    }
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    return deporteData?.tipoTarifa || '';
  }

  /**
   * D7/D8: tarifas que admite la disciplina, en orden del catálogo, con su nombre. Si la tarifa guardada del
   * alumno no la admite la disciplina (datos anteriores), se añade al final para que siga siendo seleccionable
   * aunque se cambie a otra y se vuelva atrás.
   */
  tarifasParaDeporte(deporte: string): Pick<CatalogoTarifa, 'codigo' | 'nombre'>[] {
    const tarifas: Pick<CatalogoTarifa, 'codigo' | 'nombre'>[] = this.catalogo.tarifasDe(deporte);
    const actual = this.deportesDelAlumno.find((d) => d.deporte === deporte)?.tipoTarifa;
    if (!actual || tarifas.some((t) => t.codigo === actual)) {
      return tarifas;
    }
    return [...tarifas, { codigo: actual, nombre: this.catalogo.tarifa(actual)?.nombre ?? actual }];
  }

  /** La tarifa mostrada (pendiente o guardada) pide rol familiar (bandera `requiereRolFamiliar`). */
  requiereRolFamiliar(deporte: string): boolean {
    return this.catalogo.tarifa(this.getDisplayedTipoTarifa(deporte))?.requiereRolFamiliar === true;
  }

  /** La tarifa mostrada (pendiente o guardada) pide grupo familiar (bandera `requiereGrupoFamiliar`). */
  requiereGrupoFamiliar(deporte: string): boolean {
    return this.catalogo.tarifa(this.getDisplayedTipoTarifa(deporte))?.requiereGrupoFamiliar === true;
  }

  getDisplayedCuantiaTarifa(deporte: string): number | string {
    const pending = this.pendingTarifaChanges.get(deporte);
    if (pending?.cuantiaTarifa !== undefined) {
      return pending.cuantiaTarifa;
    }
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    return deporteData?.cuantiaTarifa ?? '';
  }

  getDisplayedRolFamiliar(deporte: string): string {
    const pending = this.pendingTarifaChanges.get(deporte);
    if (pending?.rolFamiliar !== undefined) {
      return pending.rolFamiliar;
    }
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    return deporteData?.rolFamiliar || '';
  }

  getDisplayedGrupoFamiliar(deporte: string): string {
    const pending = this.pendingTarifaChanges.get(deporte);
    if (pending?.grupoFamiliar !== undefined) {
      return pending.grupoFamiliar;
    }
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    return deporteData?.grupoFamiliar || '';
  }

  getDisplayedTieneLicencia(deporte: string): boolean {
    const pending = this.pendingLicenciaChanges.get(deporte);
    if (pending?.tieneLicencia !== undefined) {
      return pending.tieneLicencia;
    }
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    return deporteData?.tieneLicencia || false;
  }

  getDisplayedNumeroLicencia(deporte: string): number | null {
    const pending = this.pendingLicenciaChanges.get(deporte);
    if (pending?.numeroLicencia !== undefined) {
      return pending.numeroLicencia;
    }
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    return deporteData?.numeroLicencia || null;
  }

  getDisplayedFechaLicencia(deporte: string): string {
    const pending = this.pendingLicenciaChanges.get(deporte);
    if (pending?.fechaLicencia !== undefined) {
      return pending.fechaLicencia;
    }
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    return this.formatDateForInput(deporteData?.fechaLicencia);
  }

  getDisplayedCompetidor(deporte: string): boolean {
    const pending = this.pendingCompetidorChanges.get(deporte);
    if (pending?.competidor !== undefined) {
      return pending.competidor;
    }
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    return deporteData?.competidor || false;
  }

  getDisplayedPeso(deporte: string): number | null {
    const pending = this.pendingCompetidorChanges.get(deporte);
    if (pending?.peso !== undefined) {
      return pending.peso;
    }
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    return deporteData?.peso || null;
  }

  getDisplayedFechaPeso(deporte: string): string {
    const pending = this.pendingCompetidorChanges.get(deporte);
    if (pending?.fechaPeso !== undefined) {
      return pending.fechaPeso;
    }
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    return this.formatDateForInput(deporteData?.fechaPeso);
  }

  // ========== CHECK IF THERE ARE PENDING CHANGES ==========

  hasPendingTarifaChanges(deporte: string): boolean {
    return this.pendingTarifaChanges.has(deporte);
  }

  hasPendingLicenciaChanges(deporte: string): boolean {
    return this.pendingLicenciaChanges.has(deporte);
  }

  hasPendingCompetidorChanges(deporte: string): boolean {
    return this.pendingCompetidorChanges.has(deporte);
  }

  // ========== APPLY PENDING CHANGES TO BACKEND ==========

  /**
   * Apply pending tarifa changes for a specific deporte
   * Updates are made SEQUENTIALLY to avoid race conditions where one update
   * overwrites another's changes on the same entity.
   *
   * The family role and group go first: the API checks the role when the tarifa is PADRES_HIJOS, so sending the tarifa
   * before the role would fail. The chain stops at the first error (and does not report success); the pending changes
   * stay so they can be applied again, and the sport is reloaded to show what did get saved.
   */
  applyTarifaChanges(deporte: string): void {
    const alumnoId = this.alumnoId;
    if (!alumnoId || !this.hasPendingTarifaChanges(deporte)) {
      return;
    }

    const pending = this.pendingTarifaChanges.get(deporte)!;
    const paso = (campo: string, peticion: Observable<unknown>): Observable<unknown> =>
      peticion.pipe(catchError((error) => throwError(() => ({ campo, error }))));
    const updates: Observable<unknown>[] = [];

    if (pending.rolFamiliar !== undefined) {
      updates.push(paso('rol familiar', this.alumnoService.actualizarRolFamiliarDeporte(alumnoId, deporte, pending.rolFamiliar)));
    }

    if (pending.grupoFamiliar !== undefined) {
      updates.push(paso('grupo familiar', this.alumnoService.actualizarGrupoFamiliarDeporte(alumnoId, deporte, pending.grupoFamiliar)));
    }

    if (pending.tipoTarifa !== undefined && pending.tipoTarifa !== '') {
      updates.push(paso('tipo de tarifa', this.alumnoService.actualizarTipoTarifaDeporte(alumnoId, deporte, pending.tipoTarifa)));
    }

    if (pending.cuantiaTarifa !== undefined) {
      updates.push(paso('cuantía de tarifa', this.alumnoService.actualizarCuantiaTarifaDeporte(alumnoId, deporte, pending.cuantiaTarifa)));
    }

    // Execute updates sequentially using concat; the first error stops the rest.
    if (updates.length > 0) {
      concat(...updates).subscribe({
        complete: () => this.onAllTarifaUpdatesComplete(alumnoId, deporte, pending),
        error: (fallo: { campo: string; error: unknown }) => {
          this.handleUpdateError(fallo.campo, fallo.error);
          this.cargarDeportesDelAlumno(alumnoId, true);
        },
      });
    }
  }

  private onAllTarifaUpdatesComplete(alumnoId: number, deporte: string, enviado: object): void {
    this.quitarEnviado(this.pendingTarifaChanges, deporte, enviado);
    this.dialogos.fire({
      title: 'Tarifa actualizada',
      text: `Información de tarifa actualizada en ${getDeporteLabel(deporte)}`,
      icon: 'success',
      timer: 1500,
      showConfirmButton: false,
    });
    this.cargarDeportesDelAlumno(alumnoId, true);
  }

  /**
   * Apply pending licencia changes for a specific deporte
   * Updates are made SEQUENTIALLY to avoid race conditions
   */
  applyLicenciaChanges(deporte: string): void {
    const alumnoId = this.alumnoId;
    if (!alumnoId || !this.hasPendingLicenciaChanges(deporte)) {
      return;
    }

    const pending = this.pendingLicenciaChanges.get(deporte)!;
    const updates: any[] = [];

    // Build array of sequential updates
    if (pending.tieneLicencia !== undefined) {
      updates.push(
        this.alumnoService
          .actualizarTieneLicenciaDeporte(alumnoId, deporte, pending.tieneLicencia)
          .pipe(
            catchError((error) => {
              this.handleUpdateError('estado de licencia', error);
              return of(null);
            })
          )
      );
    }

    if (pending.numeroLicencia !== undefined) {
      updates.push(
        this.alumnoService
          .actualizarNumeroLicenciaDeporte(alumnoId, deporte, pending.numeroLicencia)
          .pipe(
            catchError((error) => {
              this.handleUpdateError('número de licencia', error);
              return of(null);
            })
          )
      );
    }

    if (pending.fechaLicencia !== undefined) {
      updates.push(
        this.alumnoService
          .actualizarFechaLicenciaDeporte(alumnoId, deporte, pending.fechaLicencia)
          .pipe(
            catchError((error) => {
              this.handleUpdateError('fecha de licencia', error);
              return of(null);
            })
          )
      );
    }

    // Execute updates sequentially using concat
    if (updates.length > 0) {
      concat(...updates).pipe(
        finalize(() => this.onAllLicenciaUpdatesComplete(alumnoId, deporte, pending))
      ).subscribe();
    }
  }

  private onAllLicenciaUpdatesComplete(alumnoId: number, deporte: string, enviado: object): void {
    this.quitarEnviado(this.pendingLicenciaChanges, deporte, enviado);
    this.dialogos.fire({
      title: 'Licencia actualizada',
      text: `Información de licencia actualizada en ${getDeporteLabel(deporte)}`,
      icon: 'success',
      timer: 1500,
      showConfirmButton: false,
    });
    this.cargarDeportesDelAlumno(alumnoId, true);
  }

  /**
   * Apply pending competidor changes for a specific deporte
   * Uses a single endpoint to update all fields in one transaction (avoids race conditions)
   */
  applyCompetidorChanges(deporte: string): void {
    const alumnoId = this.alumnoId;
    if (!alumnoId || !this.hasPendingCompetidorChanges(deporte)) {
      return;
    }

    const pending = this.pendingCompetidorChanges.get(deporte)!;
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);

    // Build the request object with all pending changes
    const datosCompetidor: {
      competidor?: boolean;
      fechaAltaCompeticion?: string;
      fechaAltaCompetidorInicial?: string;
      categoria?: string;
      peso?: number;
      fechaPeso?: string;
    } = {};

    if (pending.competidor !== undefined) {
      datosCompetidor.competidor = pending.competidor;
    }
    if (pending.fechaAltaCompeticion !== undefined) {
      datosCompetidor.fechaAltaCompeticion = pending.fechaAltaCompeticion;
    }
    if (pending.fechaAltaCompetidorInicial !== undefined) {
      datosCompetidor.fechaAltaCompetidorInicial = pending.fechaAltaCompetidorInicial;
    }
    if (pending.categoria !== undefined) {
      datosCompetidor.categoria = pending.categoria;
    }
    if (pending.peso !== undefined) {
      datosCompetidor.peso = pending.peso;
    }
    if (pending.fechaPeso !== undefined) {
      datosCompetidor.fechaPeso = pending.fechaPeso;
    }

    const competidorActual = pending.competidor ?? deporteData?.competidor;
    const categoriaActual = pending.categoria ?? deporteData?.categoria;
    const categoriaVacia =
      !categoriaActual || (typeof categoriaActual === 'string' && categoriaActual.trim() === '');

    // Asignar categoría automáticamente para competidores si no tiene una
    if (competidorActual && categoriaVacia) {
      const categoriaPorEdad = this.obtenerCategoriaPorEdad(deporte);
      if (categoriaPorEdad) {
        datosCompetidor.categoria = categoriaPorEdad;
      }
    }

    // Single request to update all fields
    this.alumnoService
      .actualizarDatosCompetidor(alumnoId, deporte, datosCompetidor)
      .subscribe({
        next: () => {
          this.onAllCompetidorUpdatesComplete(alumnoId, deporte, pending);
        },
        error: (error) => {
          this.dialogos.fire({
            title: 'Error',
            text: error.error || 'No se pudieron actualizar los datos de competidor',
            icon: 'error',
          });
          this.cargarDeportesDelAlumno(alumnoId, true);
        },
      });
  }

  private onAllCompetidorUpdatesComplete(alumnoId: number, deporte: string, enviado: object): void {
    // Reload the data first, then delete pending changes in the callback
    // This ensures the checkbox doesn't reset to old value during reload
    const currentActiveDeporte = this.deporteActivo;

    this.leerMientrasSeVea(alumnoId, () => this.alumnoService.obtenerDeportesDelAlumno(alumnoId)).subscribe({
      next: (deportes: AlumnoDeporteDTO[]) => {
        this.deportesDelAlumno = this.ordenarDeportesPorPrincipal(deportes);

        // Preserve the current active tab
        const stillExists = this.deportesDelAlumno.find(d => d.deporte === currentActiveDeporte);
        if (stillExists) {
          this.deporteActivo = currentActiveDeporte;
        } else if (this.deportesDelAlumno.length > 0) {
          this.deporteActivo = this.deportesDelAlumno[0].deporte;
        }
      },
      // También si se pasa a otro alumno: entonces no se relee y queda solo el aviso.
      complete: () => {
        // NOW delete pending changes after data has been reloaded
        this.quitarEnviado(this.pendingCompetidorChanges, deporte, enviado);

        this.dialogos.fire({
          title: 'Competidor actualizado',
          text: `Información de competidor actualizada en ${getDeporteLabel(deporte)}`,
          icon: 'success',
          timer: 1500,
          showConfirmButton: false,
        });
      },
      error: (error) => {
        console.error('Error reloading deportes after competidor update:', error);
        // Still delete pending changes even if reload fails
        this.quitarEnviado(this.pendingCompetidorChanges, deporte, enviado);
      }
    });
  }

  /**
   * Cancel pending changes for a specific deporte
   */
  cancelTarifaChanges(deporte: string): void {
    this.pendingTarifaChanges.delete(deporte);
  }

  cancelLicenciaChanges(deporte: string): void {
    this.pendingLicenciaChanges.delete(deporte);
  }

  cancelCompetidorChanges(deporte: string): void {
    this.pendingCompetidorChanges.delete(deporte);
  }

  cancelGradoChanges(deporte: string): void {
    this.pendingGradoChanges.delete(deporte);
  }

  cancelEstadisticasChanges(deporte: string): void {
    this.pendingEstadisticasChanges.delete(deporte);
  }

  // ========== GRADO PENDING CHANGES ==========

  onFechaGradoChange(deporte: string, event: any): void {
    const fechaGrado = event.target.value;
    if (!fechaGrado) {
      return;
    }

    const pending = this.pendingGradoChanges.get(deporte) || {};
    pending.fechaGrado = fechaGrado;
    this.pendingGradoChanges.set(deporte, pending);
  }

  getDisplayedFechaGrado(deporte: string): string {
    const pending = this.pendingGradoChanges.get(deporte);
    if (pending?.fechaGrado !== undefined) {
      return pending.fechaGrado;
    }
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    if (deporteData?.fechaGrado) {
      return this.formatDateForInput(deporteData.fechaGrado);
    }
    return '';
  }

  hasPendingGradoChanges(deporte: string): boolean {
    return this.pendingGradoChanges.has(deporte);
  }

  applyGradoChanges(deporte: string): void {
    const alumnoId = this.alumnoId;
    if (!alumnoId || !this.hasPendingGradoChanges(deporte)) {
      return;
    }

    const pending = this.pendingGradoChanges.get(deporte)!;

    if (pending.fechaGrado !== undefined) {
      this.alumnoService
        .actualizarFechaGrado(alumnoId, deporte, pending.fechaGrado)
        .subscribe({
          next: () => {
            this.quitarEnviado(this.pendingGradoChanges, deporte, pending);
            this.dialogos.fire({
              title: 'Fecha de grado actualizada',
              text: `Fecha de grado actualizada en ${getDeporteLabel(deporte)}`,
              icon: 'success',
              timer: 1500,
              showConfirmButton: false,
            });
            this.cargarDeportesDelAlumno(alumnoId, true);
          },
          error: this.handleUpdateError.bind(this, 'fecha de grado'),
        });
    }
  }

  // ========== ESTADISTICAS PENDING CHANGES ==========

  onFechaAltaChange(deporte: string, event: any): void {
    const fechaAlta = event.target.value;
    const pending = this.pendingEstadisticasChanges.get(deporte) || {};
    pending.fechaAlta = fechaAlta;
    this.pendingEstadisticasChanges.set(deporte, pending);
  }

  getDisplayedFechaAlta(deporte: string): string {
    const pending = this.pendingEstadisticasChanges.get(deporte);
    if (pending?.fechaAlta !== undefined) {
      return pending.fechaAlta;
    }
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    if (deporteData?.fechaAlta) {
      return this.formatDateForInput(deporteData.fechaAlta);
    }
    return '';
  }

  onFechaBajaChange(deporte: string, event: any): void {
    const fechaBaja = event.target.value;
    const pending = this.pendingEstadisticasChanges.get(deporte) || {};
    pending.fechaBaja = fechaBaja;
    this.pendingEstadisticasChanges.set(deporte, pending);
  }

  getDisplayedFechaBaja(deporte: string): string {
    const pending = this.pendingEstadisticasChanges.get(deporte);
    if (pending?.fechaBaja !== undefined) {
      return pending.fechaBaja;
    }
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    if (deporteData?.fechaBaja) {
      return this.formatDateForInput(deporteData.fechaBaja);
    }
    return '';
  }

  onFechaAltaInicialChange(deporte: string, event: any): void {
    const fechaAltaInicial = event.target.value;
    if (!fechaAltaInicial) {
      return;
    }

    const pending = this.pendingEstadisticasChanges.get(deporte) || {};
    pending.fechaAltaInicial = fechaAltaInicial;
    this.pendingEstadisticasChanges.set(deporte, pending);
  }

  getDisplayedFechaAltaInicial(deporte: string): string {
    const pending = this.pendingEstadisticasChanges.get(deporte);
    if (pending?.fechaAltaInicial !== undefined) {
      return pending.fechaAltaInicial;
    }
    const deporteData = this.deportesDelAlumno.find(d => d.deporte === deporte);
    if (deporteData?.fechaAltaInicial) {
      return this.formatDateForInput(deporteData.fechaAltaInicial);
    }
    return '';
  }

  hasPendingEstadisticasChanges(deporte: string): boolean {
    return this.pendingEstadisticasChanges.has(deporte);
  }

  applyEstadisticasChanges(deporte: string): void {
    const alumnoId = this.alumnoId;
    if (!alumnoId || !this.hasPendingEstadisticasChanges(deporte)) {
      return;
    }

    const pending = this.pendingEstadisticasChanges.get(deporte)!;

    const updates: any[] = [];

    if (pending.fechaAlta !== undefined) {
      const fechaAltaValue = pending.fechaAlta === '' ? null : pending.fechaAlta;
      updates.push(
        this.alumnoService
          .actualizarFechaAltaDeporte(alumnoId, deporte, fechaAltaValue)
          .pipe(
            catchError((error) => {
              this.handleUpdateError('fecha de alta', error);
              return of(null);
            })
          )
      );
    }

    if (pending.fechaBaja !== undefined) {
      const fechaBajaValue = pending.fechaBaja === '' ? null : pending.fechaBaja;
      updates.push(
        this.alumnoService
          .actualizarFechaBajaDeporte(alumnoId, deporte, fechaBajaValue)
          .pipe(
            catchError((error) => {
              this.handleUpdateError('fecha de baja', error);
              return of(null);
            })
          )
      );
    }

    if (pending.fechaAltaInicial !== undefined) {
      updates.push(
        this.alumnoService
          .actualizarFechaAltaInicialDeporte(alumnoId, deporte, pending.fechaAltaInicial)
          .pipe(
            catchError((error) => {
              this.handleUpdateError('fecha de alta inicial', error);
              return of(null);
            })
          )
      );
    }

    if (updates.length > 0) {
      concat(...updates)
        .pipe(finalize(() => this.onAllEstadisticasUpdatesComplete(alumnoId, deporte, pending)))
        .subscribe();
    }
  }

  private onAllEstadisticasUpdatesComplete(alumnoId: number, deporte: string, enviado: object): void {
    this.quitarEnviado(this.pendingEstadisticasChanges, deporte, enviado);
    this.dialogos.fire({
      title: 'Fechas actualizadas',
      text: `Estadísticas actualizadas en ${getDeporteLabel(deporte)}`,
      icon: 'success',
      timer: 1500,
      showConfirmButton: false,
    });
    this.cargarDeportesDelAlumno(alumnoId, true);
  }

  /** Quita lo pendiente que se envió, no lo escrito después (en otro alumno, o al volver a este). */
  private quitarEnviado<T>(pendientes: Map<string, T>, deporte: string, enviado: T): void {
    if (pendientes.get(deporte) === enviado) {
      pendientes.delete(deporte);
    }
  }

  private handleUpdateError(fieldName: string, error: any): void {
    this.dialogos.fire({
      title: 'Error',
      text: error?.error?.mensaje || error?.error || `No se pudo actualizar ${fieldName}`,
      icon: 'error',
    });
  }

  /**
   * Formats a date for use in input[type="date"] fields (yyyy-MM-dd format)
   * Handles timezone issues by working with local date components instead of UTC
   */
  private formatDateForInput(fecha: Date | string | null | undefined): string {
    if (!fecha) {
      return '';
    }

    // If it's already a string in ISO format, extract just the date part
    if (typeof fecha === 'string') {
      // Handle ISO strings like "2025-01-03T00:00:00.000Z" or "2025-01-03"
      if (fecha.includes('T')) {
        // Parse without timezone conversion
        const datePart = fecha.split('T')[0];
        return datePart;
      }
      // Already in yyyy-MM-dd format
      if (/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
        return fecha;
      }
    }

    // For Date objects, use local date components to avoid timezone shifts
    const date = fecha instanceof Date ? fecha : new Date(fecha);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  // ==================== BASIC INFO INLINE EDITING ====================

  /**
   * Toggle edit mode for basic info section
   */
  toggleEditBasicInfo(): void {
    if (this.editingBasicInfo) {
      // Exiting edit mode - cancel changes
      this.cancelBasicInfoChanges();
    } else {
      // Entering edit mode - initialize pending changes with current values
      this.editingBasicInfo = true;
      this.pendingBasicInfoChanges = {};
      this.leidaAlEditar = this.fichaLeida;
    }
  }

  /**
   * Get displayed value for a basic info field (pending or current)
   */
  getDisplayedBasicInfo(field: string): any {
    if (this.pendingBasicInfoChanges.hasOwnProperty(field)) {
      return (this.pendingBasicInfoChanges as any)[field];
    }
    return this.alumno ? this.alumno[field] : '';
  }

  /**
   * Handle change for basic info fields
   */
  onBasicInfoChange(field: string, event: Event): void {
    const target = event.target as HTMLInputElement;
    let value: any;

    if (target.type === 'checkbox') {
      value = target.checked;
    } else if (target.type === 'date') {
      value = target.value;
    } else {
      value = target.value;
    }

    // Por si el primer cambio llega sin haber pasado por «Editar».
    this.leidaAlEditar ??= this.fichaLeida;
    (this.pendingBasicInfoChanges as any)[field] = value;
    this.validateBasicInfoField(field, value);
  }

  /**
   * Validate a basic info field
   */
  validateBasicInfoField(field: string, value: any): void {
    // Clear previous error
    delete (this.basicInfoErrors as any)[field];

    const validator = this.basicInfoValidators[field];
    if (!validator) {
      return;
    }

    const errorMessage = validator(value);
    if (errorMessage) {
      (this.basicInfoErrors as any)[field] = errorMessage;
    }
  }

  private isBlank(value: any): boolean {
    return !value || (typeof value === 'string' && value.trim() === '');
  }

  // ==================== OBSERVACIONES ====================

  hasObservacionesChanges(): boolean {
    const actual = this.alumno?.observaciones ?? '';
    return (this.observacionesDraft ?? '') !== actual;
  }

  guardarObservaciones(): void {
    if (!this.alumnoId || !this.alumno || this.guardandoObservaciones || this.resolviendoConflicto || !this.hasObservacionesChanges()) {
      return;
    }

    // Del mismo sitio que el texto: `alumnoId` se puede fijar aparte.
    const alumno = this.alumno;
    const id = alumno.id;
    const mio: ObservacionesFicha = { observaciones: this.observacionesDraft ?? '' };
    this.guardarPreguntando<ObservacionesFicha>({
      id,
      leido: observacionesDe(this.fichaLeida),
      mio,
      datos: DATOS_OBSERVACIONES,
      deLectura: observacionesDe,
      enviar: (valores, antes) =>
        this.endpointsService.actualizarObservacionesAlumno(id, valores.observaciones, antes.observaciones),
      ocupar: (ocupado) => (this.guardandoObservaciones = ocupado),
      alQuedar: ({ observaciones }) => {
        // Se ve a otro o la ficha se ha releído: el texto y lo leído son ya los de esa lectura.
        if (this.alumno !== alumno) {
          return;
        }
        this.alumno.observaciones = observaciones;
        this.fichaLeida = { ...this.fichaLeida, observaciones };
        // Lo que se haya escrito después de pulsar sigue sin guardar: no se pisa.
        if ((this.observacionesDraft ?? '') === mio.observaciones) {
          this.observacionesDraft = observaciones;
        }
      },
      exito: 'Observaciones actualizadas',
      fallo: 'Error al actualizar las observaciones',
    });
  }

  // ==================== OTRA PERSONA CAMBIÓ LO MISMO ====================

  /** Hay un 409 a medio resolver: releyendo, con la ventana abierta o reenviando. Solo uno a la vez en toda la ficha. */
  get resolviendoConflicto(): boolean {
    return !!this.conflicto;
  }

  /**
   * Envía un guardado de la ficha con lo leído. Si otra persona cambió lo mismo mientras tanto, pregunta qué se guarda;
   * cualquier otro fallo se avisa y lo escrito sigue en la pantalla.
   */
  private guardarPreguntando<T extends object>(guardado: GuardadoDeFicha<T>): void {
    const visita = this.visita;
    this.ocuparGuardado(guardado, true);
    guardado.enviar(guardado.mio, guardado.leido).subscribe({
      next: () => {
        this.ocuparGuardado(guardado, false);
        this.dialogos.toastExito(guardado.exito);
        guardado.alQuedar(guardado.mio);
      },
      error: (error) => {
        this.ocuparGuardado(guardado, false);
        // Si llega cuando ya se ve a otro, se ha cancelado la edición o hay otra ventana en marcha, solo se avisa.
        if (esConflictoDeEdicion(error) && visita === this.visita && !this.resolviendoConflicto && this.sigue(guardado)) {
          this.resolverConflicto(guardado, error);
        } else {
          this.avisarFallo(guardado, error);
        }
      },
    });
  }

  private resolverConflicto<T extends object>(guardado: GuardadoDeFicha<T>, error: unknown): void {
    const { id, leido, mio, datos } = guardado;
    const visita = this.visita;
    // El rechazo del que aún hay que avisar si se sale sin acabar; nulo mientras hay un reenvío en camino.
    let sinGuardar: unknown = error;
    let acabado = false;
    this.ocuparGuardado(guardado, true);
    const seguimiento = this.conflictos
      .resolver<T, unknown>({
        error,
        leido,
        mio,
        datos,
        volver: 'Volver a la ficha',
        leer: () =>
          this.lecturas.alumno(id).pipe(
            map((ficha) => {
              // Sin él, parecería que otra persona lo ha vaciado todo.
              if (ficha?.id !== id) {
                throw new Error('La lectura no trae al alumno.');
              }
              return guardado.deLectura(ficha);
            })
          ),
        enviar: (valores, antes) => {
          sinGuardar = null;
          // Si ya no se ve a este alumno, nadie espera el desenlace: el resultado se avisa aquí.
          return guardado.enviar(valores, antes).pipe(
            tap({
              next: () => {
                if (visita !== this.visita) {
                  this.dialogos.toastExito(guardado.exito);
                }
              },
              error: (rechazo) => {
                sinGuardar = rechazo;
                if (visita !== this.visita) {
                  this.avisarFallo(guardado, rechazo);
                } else {
                  // Se canceló durante el reenvío: otro 409 no vuelve a preguntar.
                  this.soltarSiNoSigue?.();
                }
              },
            })
          );
        },
        alOcupar: (ocupado) => this.ocuparGuardado(guardado, ocupado),
      })
      .subscribe((desenlace) => {
        acabado = true;
        this.conflicto = undefined;
        this.soltarSiNoSigue = undefined;
        this.ocuparGuardado(guardado, false);
        this.acabarConflicto(guardado, desenlace);
      });
    if (!acabado) {
      this.conflicto = seguimiento;
      this.soltarSiNoSigue = () => {
        if (sinGuardar !== null && !this.sigue(guardado)) {
          this.cerrarConflicto();
        }
      };
      seguimiento.add(() => {
        if (acabado) {
          return;
        }
        this.ocuparGuardado(guardado, false);
        if (sinGuardar !== null) {
          alLlegar(this.navegacion, () => this.avisarFallo(guardado, sinGuardar));
        }
      });
    }
  }

  private acabarConflicto<T extends object>(guardado: GuardadoDeFicha<T>, desenlace: DesenlaceConflicto<T, unknown>): void {
    switch (desenlace.tipo) {
      case 'guardado':
        this.dialogos.toastExito(guardado.exito);
        guardado.alQuedar(desenlace.valores);
        break;
      case 'sinCambios':
        guardado.alQuedar(desenlace.ahora);
        break;
      case 'error':
        this.avisarFallo(guardado, desenlace.error);
        break;
      // «cerrado»: lo escrito y lo leído siguen igual, así que guardar otra vez vuelve a preguntar.
    }
  }

  /** Se deja de ver al alumno: su ventana se cierra y lo que llegue de sus guardados solo avisa. */
  private dejarDeVer(): void {
    this.visita++;
    this.cerrarConflicto();
  }

  private cerrarConflicto(): void {
    const conflicto = this.conflicto;
    this.conflicto = undefined;
    this.soltarSiNoSigue = undefined;
    conflicto?.unsubscribe();
  }

  private sigue(guardado: GuardadoDeFicha<any>): boolean {
    return guardado.sigue?.() ?? true;
  }

  /** Con otro alumno ya en pantalla, el indicador es del suyo. */
  private ocuparGuardado(guardado: GuardadoDeFicha<any>, ocupado: boolean): void {
    if (this.idMostrado === guardado.id) {
      guardado.ocupar(ocupado);
    }
  }

  private avisarFallo(guardado: GuardadoDeFicha<any>, error: unknown): void {
    this.dialogos.toastError(this.motivoDelServidor(error, guardado.fallo));
  }

  /**
   * Crea una nueva convocatoria desde un swal y agrega al alumno directamente
   */
  private abrirSwalCrearConvocatoria(deporte: string, id = this.idEnPantalla(), deportes = this.deportesDelAlumno): void {
    this.deporteParaConvocatoria = deporte;
    this.dialogos.fire({
      title: `Nueva convocatoria (${this.getDeporteLabel(deporte)})`,
      input: 'date',
      inputLabel: 'Fecha de la convocatoria',
      inputValue: this.formatDateForInput(new Date()),
      showCancelButton: true,
      confirmButtonText: 'Crear y añadir',
      cancelButtonText: 'Cancelar',
      inputValidator: (value) => {
        if (!value) {
          return 'Debes seleccionar una fecha';
        }
        return null;
      },
    }).then((result) => {
      if (result.isConfirmed && result.value && !this.avisarSiYaNoSeVe(id, 'No se pudo crear la convocatoria')) {
        const nuevaConvocatoria = {
          fechaConvocatoria: result.value,
          deporte,
        };

        this.endpointsService.crearConvocatoria(nuevaConvocatoria).subscribe({
          next: (convocatoriaCreada) => {
            this.agregarAConvocatoriaPorDeporte(convocatoriaCreada, id, deportes);
          },
          error: (error) => {
            this.dialogos.fire({
              title: 'Error',
              text: error.error?.message || 'No se pudo crear la convocatoria',
              icon: 'error',
            });
          },
        });
      }
    });
  }

  /**
   * Pasa de grado por recompensa en el deporte indicado
   */
  pasarGradoPorRecompensa(deporte: string): void {
    if (!this.alumnoId) {
      return;
    }

    const id = this.idEnPantalla();
    const ejecutarPase = (rojoBordado: boolean) => {
      if (this.avisarSiYaNoSeVe(id, 'No se pudo pasar de grado por recompensa')) {
        return;
      }
      this.endpointsService.pasarGradoPorRecompensa(id, deporte, rojoBordado).subscribe({
        next: () => {
          this.dialogos.fire({
            title: 'Grado actualizado!',
            text: `El alumno ha pasado de grado por recompensa en ${this.getDeporteLabel(deporte)}.`,
            icon: 'success',
            timer: 2000,
          });
          if (!this.yaNoSeVe(id)) {
            this.cargarDeportesDelAlumno(id, true);
            this.obtenerProductosAlumno(id);
          }
        },
        error: (error) => {
          this.dialogos.fire({
            title: 'Error',
            text: error.error || 'No se pudo pasar de grado por recompensa',
            icon: 'error',
          });
        },
      });
    };

    const gradoActual = this.deportesDelAlumno.find((d) => d.deporte === deporte)?.grado;
    if (this.requiereSeleccionCinturonRojo(deporte, gradoActual)) {
      this.solicitarTipoCinturonRojo(
        deporte,
        `Pasar a ${colorGradoRojo(deporte)} por recompensa`,
        `Se actualizará el grado en ${this.getDeporteLabel(deporte)} una vez realizado el pago y se añadirá el producto de recompensa. Selecciona el tipo de cinturón.`
      ).then((rojoBordado) => {
        if (rojoBordado === null) {
          return;
        }
        ejecutarPase(rojoBordado);
      });
      return;
    }

    this.dialogos.fire({
      title: 'Pasar de grado por recompensa',
      text: `Se actualizará el grado en ${this.getDeporteLabel(deporte)} una vez realizado el pago y se añadirá el producto de recompensa.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#28a745',
      cancelButtonColor: '#6c757d',
    }).then((result) => {
      if (!result.isConfirmed) {
        return;
      }

      ejecutarPase(false);
    });
  }

  /**
   * Pasa de grado con derecho de examen en el deporte indicado (para Kickboxing)
   */
  pasarGradoConDerechoExamen(deporte: string): void {
    if (!this.alumnoId) {
      return;
    }

    const id = this.idEnPantalla();
    const ejecutarPase = (rojoBordado: boolean) => {
      if (this.avisarSiYaNoSeVe(id, 'No se pudo añadir el derecho de examen')) {
        return;
      }
      this.endpointsService.pasarGradoConDerechoExamen(id, deporte, rojoBordado).subscribe({
        next: () => {
          this.dialogos.fire({
            title: 'Derecho de examen añadido',
            text: `Se ha añadido el producto de derecho de examen para ${this.getDeporteLabel(deporte)}. El grado se actualizará cuando se marque como pagado.`,
            icon: 'success',
            timer: 3000,
          });
          if (!this.yaNoSeVe(id)) {
            this.cargarDeportesDelAlumno(id, true);
            this.obtenerProductosAlumno(id);
          }
        },
        error: (error) => {
          this.dialogos.fire({
            title: 'Error',
            text: error.error || 'No se pudo añadir el derecho de examen',
            icon: 'error',
          });
        },
      });
    };

    const gradoActual = this.deportesDelAlumno.find((d) => d.deporte === deporte)?.grado;
    if (this.requiereSeleccionCinturonRojo(deporte, gradoActual)) {
      this.solicitarTipoCinturonRojo(
        deporte,
        `Pasar a ${colorGradoRojo(deporte)}`,
        `Se añadirá el producto de derecho de examen para ${this.getDeporteLabel(deporte)}. El grado se actualizará cuando se marque como pagado. Selecciona el tipo de cinturón.`
      ).then((rojoBordado) => {
        if (rojoBordado === null) {
          return;
        }
        ejecutarPase(rojoBordado);
      });
      return;
    }

    this.dialogos.fire({
      title: 'Añadir derecho de examen',
      text: `Se añadirá el producto de derecho de examen para ${this.getDeporteLabel(deporte)}. El grado se actualizará cuando se marque como pagado.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#28a745',
      cancelButtonColor: '#6c757d',
    }).then((result) => {
      if (!result.isConfirmed) {
        return;
      }

      ejecutarPase(false);
    });
  }


  private validateNif(value: any): string | null {
    if (this.isBlank(value)) {
      return null;
    }
    const nifValue = String(value).trim();
    if (!/^[0-9XYZxyz][0-9]{7}[A-Za-z]$/.test(nifValue)) {
      return 'Formato de DNI/NIE inválido';
    }
    return null;
  }

  private validateEmail(value: any): string | null {
    if (this.isBlank(value)) {
      return 'El email es obligatorio';
    }
    const emailValue = String(value).trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue)) {
      return 'Formato de email inválido';
    }
    return null;
  }

  private validateTelefono(value: any, required: boolean): string | null {
    if (this.isBlank(value)) {
      return required ? 'El teléfono es obligatorio' : null;
    }
    const telefonoValue = String(value).trim();
    if (!/^\d+$/.test(telefonoValue)) {
      return 'Solo se permiten números';
    }
    if (telefonoValue.length > 9) {
      return 'Máximo 9 dígitos';
    }
    return null;
  }
  /**
   * Check if a basic info field has an error
   */
  hasBasicInfoError(field: string): boolean {
    return !!(this.basicInfoErrors as any)[field];
  }

  /**
   * Get basic info field error message
   */
  getBasicInfoError(field: string): string {
    return (this.basicInfoErrors as any)[field] || '';
  }

  /**
   * Check if there are any validation errors
   */
  hasBasicInfoErrors(): boolean {
    return Object.keys(this.basicInfoErrors).length > 0;
  }

  /**
   * Check if there are pending basic info changes
   */
  hasPendingBasicInfoChanges(): boolean {
    return Object.keys(this.pendingBasicInfoChanges).length > 0;
  }

  /**
   * Apply pending basic info changes
   */
  applyBasicInfoChanges(): void {
    if (!this.hasPendingBasicInfoChanges() || !this.alumnoId || !this.alumno || this.guardandoDatos || this.resolviendoConflicto) {
      return;
    }

    // Validate all pending changes before applying
    if (this.hasBasicInfoErrors()) {
      this.dialogos.toastError('Por favor, corrige los errores antes de guardar');
      return;
    }

    const scrollSnapshot = this.scrollService.captureSnapshot('alumno-informacion-personal');

    // Del mismo sitio que los datos: `alumnoId` se puede fijar aparte.
    const id = this.alumno.id;
    // La edición que se guarda: al cancelarla, o al pasar a otro alumno, su objeto se cambia por otro.
    const edicion = this.pendingBasicInfoChanges;
    const enviado: Record<string, unknown> = { ...edicion };
    const { leida, nueva } = this.prepararEnvioFicha(this.leidaAlEditar ?? this.fichaLeida, edicion);

    this.guardarPreguntando<CuerpoFicha>({
      id,
      leido: leida,
      mio: nueva,
      datos: DATOS_FICHA,
      deLectura: (ficha) => this.cuerpoFicha(ficha),
      enviar: (valores, antes) => this.endpointsService.actualizarAlumno(id, this.formularioFicha(valores, antes)),
      ocupar: (ocupado) => (this.guardandoDatos = ocupado),
      sigue: () => this.pendingBasicInfoChanges === edicion,
      alQuedar: (valores) => {
        // Solo lo que se cambió aquí: lo que otra persona cambió en otros campos aún no se ha visto en la pantalla.
        const guardado = Object.fromEntries(
          Object.entries(valores).filter(
            ([campo]) => nueva[campo as keyof CuerpoFicha] !== leida[campo as keyof CuerpoFicha]
          )
        );
        this.cerrarEdicionGuardada(id, edicion, enviado, guardado);
        if (this.alumno?.id !== id) {
          return;
        }
        this.fichaLeida = { ...this.fichaLeida, ...guardado };
        // Reload alumno data
        this.cargarAlumno(id, () => {
          void this.scrollService.restoreSnapshotAfterNextRender(scrollSnapshot, 'auto');
        });
      },
      exito: 'Información actualizada correctamente',
      fallo: 'Error al actualizar la información',
    });
  }

  /** Cierra la edición guardada. Lo que se haya escrito después de pulsar sigue sin guardar, con la edición abierta. */
  private cerrarEdicionGuardada(id: number, edicion: object, enviado: Record<string, unknown>, guardado: object): void {
    // Con otro alumno ya en pantalla, lo que se esté escribiendo es suyo: no se toca.
    if (this.idMostrado !== id) {
      return;
    }
    if (this.pendingBasicInfoChanges === edicion) {
      this.pendingBasicInfoChanges = Object.fromEntries(
        Object.entries(edicion).filter(([campo, valor]) => valor !== enviado[campo])
      );
      this.editingBasicInfo = this.hasPendingBasicInfoChanges();
    }
    // Para lo que queda por guardar, lo leído es lo del principio con lo que se acaba de guardar.
    this.leidaAlEditar = this.editingBasicInfo ? { ...(this.leidaAlEditar ?? this.fichaLeida), ...guardado } : null;
  }

  /**
   * Cancel pending basic info changes
   */
  cancelBasicInfoChanges(): void {
    this.pendingBasicInfoChanges = {};
    this.basicInfoErrors = {};
    this.editingBasicInfo = false;
    this.leidaAlEditar = null;
    this.soltarSiNoSigue?.();
  }
}


