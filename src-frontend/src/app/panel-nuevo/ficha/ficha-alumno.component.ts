import { ChangeDetectorRef, Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { ActivatedRoute, NavigationEnd, Params, Router, RouterLink } from '@angular/router';
import { Subscription, take } from 'rxjs';
import { filter } from 'rxjs/operators';

import { AuthenticationService } from '../../servicios/authentication/authentication.service';
import { PermisosSesionService, SedeVisible } from '../../servicios/authentication/permisos-sesion.service';
import { CambiarSedePanelComponent } from './cambiar-sede/cambiar-sede-panel.component';
import { DIALOGOS_FICHA } from './dialogos-ficha.port';
import { FichaAlumnoBase } from './ficha-alumno-base';
import { AlumnoDeporteDTO } from '../../interfaces/alumno-deporte-dto';
import { calcularEdad } from '../../utilities/calcular-edad';
import { AcentoEscuelaDirective } from '../acento-escuela.directive';
import { EstadoLicencia, estadoLicencia, gradoFila, gradoParaFrase, tiempoConGrado } from '../alumnos/alumno-vista';
import { CargoPendiente, PendienteAlumno, PendientesAlumnoService } from '../alumnos/pendientes-alumno.service';
import { EsqueletoComponent } from '../carga/esqueleto.component';
import { CobroCargoService, teclaPanelCargos } from '../cobro/cobro-cargo';
import { eur, fecha, numero, plural } from '../formato/formato-es';
import { enfocarOpcion, teclaEnMenu } from '../navegacion/teclado-menu';
import { ConfirmacionService } from '../dialogo/confirmacion.service';
import { textoSalirSinGuardar } from '../productos-alumno/productos-alumno-vista';
import type { FichaSaludComponent } from './salud/ficha-salud.component';
import { FichaDatosComponent } from './datos/ficha-datos.component';
import { FichaDeportesComponent } from './deportes/ficha-deportes.component';
import { DialogosAlumnoPanelComponent } from './dialogos/dialogos-alumno-panel.component';
import { DialogosFichaPanel } from './dialogos/dialogos-ficha-panel';
import { FotoAmpliadaPanelComponent } from './dialogos/foto-ampliada-panel.component';
import { FichaDocumentosComponent } from './documentos/ficha-documentos.component';
import { fechaParaCampo, lineaGrado, resumenPendiente } from './ficha-vista';
import { FichaPagosComponent } from './pagos/ficha-pagos.component';
import { CinturonComponent } from '../cinturon/cinturon.component';
import { DistintivoExamenComponent } from '../cinturon/distintivo-examen.component';
import { mediasVisibles, textoCuentaRallas } from '../cinturon/rallas-textos';

export type Pestana = 'deportes' | 'pagos' | 'datos' | 'documentos';

export const PESTANAS: ReadonlyArray<{ clave: Pestana; texto: string }> = [
  { clave: 'deportes', texto: 'Deportes' },
  { clave: 'pagos', texto: 'Pagos' },
  { clave: 'datos', texto: 'Datos y contacto' },
  { clave: 'documentos', texto: 'Documentos y notas' },
];

/** Una disciplina en el carnet: su cinturón, si es la principal y su grado con el tiempo que lleva con él. */
export interface DisciplinaCarnet {
  codigo: string;
  nombre: string;
  clase: string;
  principal: boolean;
  /** Colores del cinturón (`color1` abajo, `color2` arriba); nulos si la disciplina no tiene grados o no tiene grado. */
  color1: string | null;
  color2: string | null;
  linea: string;
  /** Medias rallas hacia el examen (0-10); null si no se usan (decisiones 510-513). */
  medias: number | null;
  /** Apto para examen en la disciplina. */
  apto: boolean;
  /** Código del grado: las rayas doradas de PUM y DAN; null sin grado. */
  codigoGrado: string | null;
}

type Estado = 'cargando' | 'listo' | 'error';

/**
 * Conjunto de productos con el cobro de hoy en vuelo («Cobrar» de la tabla de Pagos, `pagarProducto`). Al terminar
 * (bien o mal) la ficha de hoy los quita; aquí, además, se vuelve a leer el pendiente del carnet.
 */
class CobrosEnVuelo extends Set<number> {
  constructor(private readonly alTerminar: () => void) {
    super();
  }

  override delete(id: number): boolean {
    const habia = super.delete(id);
    if (habia) {
      this.alTerminar();
    }
    return habia;
  }
}

/**
 * Ficha del alumno F1 «Carnet» del panel nuevo (8b-3b; decisión 254). Carnet arriba (foto, nombre, datos, disciplinas
 * con su cinturón, pendiente con «Cobrar», licencia y acciones del alumno) y cuatro pestañas debajo, con la pestaña en
 * la dirección. Toda la lógica (cargas, guardados, validaciones, diálogos y navegación entre alumnos) es la de la ficha
 * de hoy: esta clase la hereda sin copiarla y solo cambia la plantilla. «Cobrar» del carnet hace el PUT de la tesorería
 * con el diálogo del panel nuevo (`CobroCargoService`, como el listado nuevo; 8b-D1) y el pendiente carga con su
 * esqueleto. Los diálogos que hereda de la ficha de hoy pasan por el puerto `DIALOGOS_FICHA`, que aquí es el del panel
 * (`DialogosFichaPanel`, 8b-D2b): las mismas opciones, pintadas con el diálogo y los avisos del panel nuevo, sin
 * SweetAlert2; los diálogos propios de la ficha y la foto ampliada, con el panel lateral, el diálogo y una caja de luz.
 * Va en su propio chunk detrás de `estilosPanelGuard`.
 */
@Component({
  selector: 'app-ficha-alumno',
  standalone: true,
  imports: [
    CinturonComponent,
    DistintivoExamenComponent,
    RouterLink,
    FichaDeportesComponent,
    FichaPagosComponent,
    FichaDatosComponent,
    FichaDocumentosComponent,
    CambiarSedePanelComponent,
    DialogosAlumnoPanelComponent,
    FotoAmpliadaPanelComponent,
    EsqueletoComponent,
    AcentoEscuelaDirective,
  ],
  templateUrl: './ficha-alumno.component.html',
  styleUrls: ['./ficha-alumno.component.scss'],
  // 8b-D2b: solo la ficha nueva da los diálogos del panel; la de hoy sigue con SweetAlert2 (el puerto por defecto).
  providers: [{ provide: DIALOGOS_FICHA, useClass: DialogosFichaPanel }],
})
export class FichaAlumnoComponent extends FichaAlumnoBase implements OnInit, OnDestroy {
  bloqueSalud: FichaSaludComponent | null = null;
  private confirmandoSalidaSalud = false;
  /** Última pestaña pedida por la dirección mientras se decide si se abandona Salud. */
  private pestanaPorConfirmar: Pestana | null = null;
  private readonly confirmacionSalud = inject(ConfirmacionService);
  private readonly pendientesApi = inject(PendientesAlumnoService);
  private readonly cobros = inject(CobroCargoService);
  private readonly rutaActiva = inject(ActivatedRoute);
  private readonly enrutador = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly auth = inject(AuthenticationService);
  private readonly permisosSesion = inject(PermisosSesionService);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly eur = eur;
  readonly fecha = fecha;
  readonly numero = numero;
  readonly plural = plural;
  readonly textoCuentaRallas = textoCuentaRallas;

  @ViewChild('menuMas') private menuMas?: ElementRef<HTMLElement>;
  @ViewChild('botonMas') private botonMas?: ElementRef<HTMLButtonElement>;

  /**
   * Query params del listado del que se vino (búsqueda, filtros, página y vista), para que «← Alumnos» vuelva a él como
   * estaba; nulo si se llegó desde otra pantalla. Se toma al construir: pasar a otro alumno no lo cambia.
   */
  readonly volverAlListado: Params | null = parametrosDelListado(this.enrutador);

  pestana: Pestana = 'deportes';
  /** La foto ampliada en la caja de luz (8b-D2b); nula, cerrada. */
  fotoAmpliada: string | null = null;
  pendiente: PendienteAlumno | null = null;
  estadoPendiente: Estado = 'cargando';
  panelAbierto = false;
  /** Con dos o más sedes activas (E9-1) el carnet enseña la sede; con una, nada cambia. */
  variasSedes = false;
  /** Ficha vista por un grupo de sus sedes, de sede principal ajena: solo lectura para el responsable. */
  fichaDeOtraSede = false;
  sedesActivas: SedeVisible[] = [];
  cambiarSedeAbierto = false;
  menuAbierto = false;
  /** Cargos del carnet con un cobro en vuelo. */
  readonly cobrando = new Set<number>();
  /** Cobros de la tabla de Pagos (los de hoy): al terminar, el carnet relee el pendiente. */
  override pagandoProductos: Set<number> = new CobrosEnVuelo(() => this.releerPendiente());

  private readonly suscripciones = new Subscription();
  private destruida = false;
  private cargaPendiente?: Subscription;
  private cacheDisciplinas: { deportes: AlumnoDeporteDTO[]; lista: DisciplinaCarnet[] } | null = null;

  override ngOnInit(): void {
    super.ngOnInit();
    this.suscripciones.add(this.rutaActiva.paramMap.subscribe(() => this.bloqueSalud?.descartarSalud()));
    // La foto ampliada y el panel de la sede son del alumno con el que se abrieron: no pasan al siguiente.
    this.suscripciones.add(
      this.cambioDeAlumno.subscribe(() => {
        this.cerrarModal();
        this.cambiarSedeAbierto = false;
        this.cdr.markForCheck();
      })
    );
    this.suscripciones.add(
      this.permisosSesion.obtener().subscribe({
        next: (p) => {
          this.sedesActivas = (p?.sedes ?? []).filter((s) => s.activa !== false);
          this.variasSedes = !!p?.variasSedes && this.sedesActivas.length > 1;
          this.cdr.markForCheck();
        },
        // Sin permisos no se enseña la sede: el carnet queda como hoy.
        error: () => (this.variasSedes = false),
      })
    );
    this.suscripciones.add(
      this.rutaActiva.queryParamMap.subscribe((parametros) => {
        const pedida = parametros.get('pestana');
        if (pedida !== null) {
          this.irAPestanaDeLaDireccion(PESTANAS.some((p) => p.clave === pedida) ? (pedida as Pestana) : 'deportes');
        }
      })
    );
    // «1 de N» (y cualquier paso a otro alumno) navega sin la pestaña: se vuelve a poner para seguir en ella.
    this.suscripciones.add(
      this.enrutador.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe(() => {
        if (this.pestana !== 'deportes' && !this.rutaActiva.snapshot.queryParamMap.has('pestana')) {
          this.escribirPestana();
        }
      })
    );
  }

  override ngOnDestroy(): void {
    this.destruida = true;
    super.ngOnDestroy();
    this.suscripciones.unsubscribe();
    this.cargaPendiente?.unsubscribe();
  }

  /** Además de lo de hoy, el pendiente vencido del alumno para el carnet. */
  protected override aplicarAlumnoCargado(alumnoResponse: any): void {
    super.aplicarAlumnoCargado(alumnoResponse);
    this.cargarPendiente();
  }

  // ------------------------------------------------------------------ sede (E9-1)

  /** Responsable de sede: lo que la decisión 370 y la 96 dejan fuera de su ficha. */
  get panelSede(): boolean {
    return this.permisosSesion.tiene('PANEL_SEDE');
  }

  protected override get accionesDeGestion(): boolean {
    return !this.panelSede;
  }

  /** El email solo lo cambia gestión (decisión 96): el servidor responde 403 al responsable, con cuenta o sin ella. */
  get emailSoloLectura(): boolean {
    return this.panelSede;
  }

  /**
   * Una ficha sin email no se guarda con el responsable (decisión 96): `datosAlumnoValidos` exige email y el servidor
   * responde 403 si lo añade quien no es de gestión.
   */
  get sinEmailParaGuardar(): boolean {
    return this.panelSede && !`${this.alumno?.email ?? ''}`.trim();
  }

  /**
   * Ficha que el responsable ve por un grupo de sus sedes, de sede principal ajena (D9 y D6-3): se lee, pero no se
   * edita y sus pagos dan 403, así que no se piden y la pestaña no sale.
   */
  override obtenerProductosAlumno(alumnoId: number): void {
    if (!this.panelSede) {
      super.obtenerProductosAlumno(alumnoId);
      return;
    }
    this.suscripciones.add(
      this.permisosSesion
        .obtener()
        .pipe(take(1))
        .subscribe((p) => {
          this.fichaDeOtraSede = !(p?.sedes ?? []).some((s) => s.id === this.alumno?.sedePrincipalId);
          if (this.fichaDeOtraSede) {
            this.pestana = this.pestana === 'pagos' ? 'deportes' : this.pestana;
          } else {
            super.obtenerProductosAlumno(alumnoId);
          }
          this.cdr.markForCheck();
        })
    );
  }

  get pestanas(): typeof PESTANAS {
    return this.fichaDeOtraSede ? PESTANAS.filter((p) => p.clave !== 'pagos') : PESTANAS;
  }

  /** Texto de la opción de «Más acciones»: el responsable no elimina alumnos. */
  get textoBajaAlta(): string {
    if (this.panelSede) {
      return this.isAlumnoActivo() ? 'Dar de baja…' : 'Dar de alta…';
    }
    return this.isAlumnoActivo() ? 'Dar de baja o eliminar…' : 'Dar de alta o eliminar…';
  }

  /** «Cambiar» solo para la gestión (propietario y administración). */
  get puedeCambiarSede(): boolean {
    return this.auth.tieneAccesoAdmin();
  }

  get nombreSede(): string {
    return this.alumno?.sedePrincipalNombre || 'Sin sede';
  }

  /** Cambio aplicado: cierra el panel, vuelve a leer la ficha (y con ella los cargos de Pagos) y avisa. */
  sedeCambiada(nombre: string): void {
    this.cambiarSedeAbierto = false;
    if (this.alumnoId) this.cargarAlumno(this.alumnoId);
    this.dialogos.toastExito(`Sede cambiada a ${nombre}.`);
  }

  // ------------------------------------------------------------------ barra

  get posicion(): string {
    return this.totalPaginas > 0 ? `${numero(this.paginaActual)} de ${numero(this.totalPaginas)}` : '';
  }

  /** También el de Salud: su ventana y la de los datos de la ficha nunca coinciden. */
  override get resolviendoConflicto(): boolean {
    return super.resolviendoConflicto || !!this.bloqueSalud?.resolviendoConflicto;
  }

  async puedeSalir(): Promise<boolean> {
    const salud = this.bloqueSalud;
    if (salud?.guardando) return false;
    if (!salud?.cambios) return true;
    if (this.confirmandoSalidaSalud) return false;
    this.confirmandoSalidaSalud = true;
    try {
      const r = await this.confirmacionSalud.confirmar({
        titulo: '¿Salir sin guardar?',
        mensaje: textoSalirSinGuardar(salud.cambios),
        accion: 'Salir sin guardar', cancelar: 'Seguir editando',
        destructivo: true, nombre: 'salir-sin-guardar',
      });
      if (r.confirmado) salud.descartarSalud();
      return r.confirmado;
    } finally { this.confirmandoSalidaSalud = false; }
  }

  @HostListener('window:beforeunload', ['$event'])
  antesDeDescargar(evento: BeforeUnloadEvent): void {
    if (this.bloqueSalud?.cambios || this.bloqueSalud?.guardando) {
      evento.preventDefault();
      evento.returnValue = '';
    }
  }

  override cambiarPagina(numeroPagina: number): void {
    if (this.bloqueSalud?.guardando) return;
    if (this.bloqueSalud?.cambios) {
      void this.puedeSalir().then(salir => { if (salir) super.cambiarPagina(numeroPagina); });
      return;
    }
    super.cambiarPagina(numeroPagina);
  }

  irAlAnterior(): void {
    this.cambiarPagina(this.paginaActual - 1);
  }

  irAlSiguiente(): void {
    this.cambiarPagina(this.paginaActual + 1);
  }

  // ------------------------------------------------------------------ carnet

  get fotoUrl(): string | null {
    if (this.imagenPreview) {
      return this.imagenPreview;
    }
    const foto = this.alumno?.fotoAlumno;
    if (!foto?.url) {
      return null;
    }
    const version = foto.id || foto.nombre || '0';
    return `${foto.url}?w=480&v=${version}`;
  }

  get edad(): string {
    const nacimiento = this.alumno?.fechaNacimiento;
    const anios = nacimiento ? calcularEdad(nacimiento) : NaN;
    return Number.isFinite(anios) ? plural(anios, 'año', 'años') : '';
  }

  /** El alta del alumno; si la ficha no la trae, la más antigua de sus disciplinas (alta inicial o alta). */
  get alumnoDesde(): string {
    const propia = this.alumno?.fechaAltaInicial || this.alumno?.fechaAlta;
    if (propia) {
      return fecha(propia);
    }
    const fechas = this.deportesDelAlumno
      .map((d) => fechaParaCampo(d.fechaAltaInicial || d.fechaAlta))
      .filter((f) => f !== '')
      .sort();
    return fechas.length ? fecha(fechas[0]) : '';
  }

  /** Las disciplinas activas (la principal primero, como hoy); de un alumno de baja, todas. */
  get disciplinas(): DisciplinaCarnet[] {
    const deportes = this.deportesDelAlumno;
    if (this.cacheDisciplinas?.deportes === deportes) {
      return this.cacheDisciplinas.lista;
    }
    const activas = deportes.filter((d) => d.activo !== false);
    const hoy = new Date();
    const lista = (activas.length ? activas : deportes).map((d) => this.disciplina(d, hoy));
    this.cacheDisciplinas = { deportes, lista };
    return lista;
  }

  get franja(): DisciplinaCarnet[] {
    return this.disciplinas.filter((d) => d.color1 !== null);
  }

  /** Licencia de la disciplina principal, con el criterio del listado nuevo. */
  get licencia(): EstadoLicencia | null {
    const activas = this.deportesDelAlumno.filter((d) => d.activo !== false);
    const principal = activas.find((d) => this.isDeportePrincipal(d.deporte)) ?? activas[0] ?? null;
    return estadoLicencia(principal, principal ? this.catalogo.requiereLicencia(principal.deporte) : false, new Date());
  }

  get resumenCargos(): string {
    return this.pendiente ? resumenPendiente(this.pendiente) : '';
  }

  private disciplina(d: AlumnoDeporteDTO, hoy: Date): DisciplinaCarnet {
    const conGrados = !this.catalogo.sinGrados(d.deporte);
    const vista = conGrados && d.grado ? gradoFila(d.grado, d.deporte) : null;
    const grado = conGrados ? (vista ? gradoParaFrase(vista) : 'Sin grado') : '';
    return {
      codigo: d.deporte,
      nombre: this.catalogo.etiquetaDisciplina(d.deporte),
      clase: this.claseDisciplina(d.deporte),
      principal: d.activo !== false && this.isDeportePrincipal(d.deporte),
      color1: vista ? vista.color1 : null,
      color2: vista ? vista.color2 : null,
      linea: lineaGrado(grado, conGrados && d.grado ? tiempoConGrado(d.fechaGrado, hoy) : ''),
      medias: vista ? mediasVisibles(d) : null,
      apto: d.aptoParaExamen === true,
      codigoGrado: vista ? vista.codigo : null,
    };
  }

  /** «disc-1» a «disc-4» por el orden del catálogo (DESIGN.md); una quinta disciplina, sin color propio. */
  claseDisciplina(codigo: string): string {
    const i = this.catalogo.disciplinasActivas().findIndex((d) => d.codigo === codigo);
    return i >= 0 && i < 4 ? `ficha__disc--${i + 1}` : 'ficha__disc--otra';
  }

  /** La foto ampliada en la caja de luz del panel (la de hoy abre su `<dialog id="imageModal">`). */
  override abrirModal(imagenUrl: string | null | undefined): void {
    this.fotoAmpliada = imagenUrl || '/assets/media/default.webp';
  }

  override cerrarModal(): void {
    this.fotoAmpliada = null;
  }

  // ------------------------------------------------------------------ pendiente y «Cobrar»

  private cargarPendiente(): void {
    const id = this.alumnoId;
    this.cargaPendiente?.unsubscribe();
    // Al cambiar de alumno, nada del anterior (importe, insignia, «Cobrar» ni su panel) mientras llega el del nuevo.
    if (this.pendiente?.alumnoId !== id) {
      this.pendiente = null;
      this.panelAbierto = false;
    }
    if (!id || this.destruida) {
      return;
    }
    this.estadoPendiente = 'cargando';
    // Su fallo lo dice el carnet («No se pudo leer el pendiente.» con «Reintentar»): sin el SweetAlert2 del interceptor.
    this.cargaPendiente = this.pendientesApi.obtener([id], true).subscribe({
      next: (lista) => {
        // Una respuesta que llega cuando ya se ve otro alumno se descarta.
        if (id !== this.alumnoId) {
          return;
        }
        const suyo = (lista ?? []).find((p) => p.alumnoId === id);
        this.pendiente = suyo && suyo.cargos > 0 ? suyo : null;
        this.estadoPendiente = 'listo';
        if (!this.pendiente && this.panelAbierto) {
          this.cerrarPanel(false);
          this.anfitrion.nativeElement.querySelector<HTMLElement>('.ficha__pendiente')?.focus();
        }
        this.cdr.markForCheck();
      },
      error: () => {
        if (id !== this.alumnoId) {
          return;
        }
        this.pendiente = null;
        this.estadoPendiente = 'error';
      },
    });
  }

  /** Vuelve a leer el pendiente (tras cobrar desde la tabla de Pagos). */
  releerPendiente(): void {
    this.cargarPendiente();
  }

  /** Un cargo: «Confirmar cobro» de hoy. Varios: el panel con cada cargo (como el listado nuevo). */
  pulsarCobrar(): void {
    const pendiente = this.pendiente;
    if (!pendiente) {
      return;
    }
    if (pendiente.detalle.length === 1) {
      this.cobrar(pendiente.detalle[0]);
      return;
    }
    if (this.panelAbierto) {
      this.cerrarPanel(true);
      return;
    }
    this.panelAbierto = true;
    this.cdr.detectChanges();
    this.anfitrion.nativeElement.querySelector<HTMLElement>('.ficha__cargos .ficha__cargo button')?.focus();
  }

  cerrarPanel(devolverFoco: boolean): void {
    if (!this.panelAbierto) {
      return;
    }
    this.panelAbierto = false;
    this.cdr.detectChanges();
    if (devolverFoco) {
      this.anfitrion.nativeElement.querySelector<HTMLElement>('.ficha__cobrar')?.focus();
    }
  }

  teclaPanel(evento: KeyboardEvent): void {
    teclaPanelCargos(evento, () => this.cerrarPanel(true));
  }

  cobrar(cargo: CargoPendiente): void {
    const nombre = `${this.alumno?.nombre ?? ''} ${this.alumno?.apellidos ?? ''}`.trim();
    void this.cobros.cobrar({ ...cargo, alumnoNombre: nombre, tipo: null }, this.cobrando, () => {
      this.trasCobrar();
      this.cdr.markForCheck();
    });
  }

  /** Tras cobrar: el pendiente, la tabla de pagos y los grados (el derecho de examen cobrado sube el grado). */
  private trasCobrar(): void {
    const id = this.alumnoId;
    if (!id || this.destruida) {
      return;
    }
    this.cargarPendiente();
    this.obtenerProductosAlumno(id);
    this.cargarDeportesDelAlumno(id, true);
  }

  // ------------------------------------------------------------------ acciones del alumno

  /** «Editar datos»: la pestaña Datos y contacto en edición, con el foco en el primer campo. */
  editarDatos(): void {
    this.cambiarPestana('datos');
    if (!this.editingBasicInfo) {
      this.toggleEditBasicInfo();
    }
    this.cdr.detectChanges();
    this.anfitrion.nativeElement.querySelector<HTMLInputElement>('#nombre')?.focus();
  }

  alternarMenu(evento?: KeyboardEvent): void {
    this.menuAbierto = !this.menuAbierto;
    if (this.menuAbierto) {
      this.cdr.detectChanges();
      enfocarOpcion(this.menuMas?.nativeElement ?? null, evento?.key === 'ArrowUp' ? 'ultima' : 'primera');
    }
  }

  teclaBotonMenu(evento: KeyboardEvent): void {
    if ((evento.key === 'ArrowDown' || evento.key === 'ArrowUp') && !this.menuAbierto) {
      evento.preventDefault();
      this.alternarMenu(evento);
    }
  }

  teclaMenu(evento: KeyboardEvent): void {
    const menu = this.menuMas?.nativeElement;
    if (!menu) {
      return;
    }
    const accion = teclaEnMenu(evento, menu);
    if (accion === 'cerrar') {
      this.cerrarMenu(true);
    } else if (accion === 'salir') {
      this.cerrarMenu(false);
    }
  }

  cerrarMenu(devolverFoco: boolean): void {
    this.menuAbierto = false;
    if (devolverFoco) {
      this.botonMas?.nativeElement.focus();
    }
  }

  alSalirDelMenu(evento: FocusEvent): void {
    const zona = (evento.currentTarget as HTMLElement | null) ?? null;
    const destino = evento.relatedTarget as Node | null;
    if (this.menuAbierto && zona && destino && !zona.contains(destino)) {
      this.menuAbierto = false;
    }
  }

  /** «Dar de baja o eliminar…» / «Dar de alta o eliminar…»: el diálogo de hoy, que ofrece las dos cosas. */
  bajaAltaOEliminar(): void {
    this.cerrarMenu(false);
    this.eliminarODarDeBajaAlumno();
  }

  // ------------------------------------------------------------------ pestañas

  cambiarPestana(clave: Pestana, enfocar = false): void {
    if (clave === this.pestana) return;
    if (this.bloqueSalud?.guardando) return;
    if (this.bloqueSalud?.cambios) {
      void this.puedeSalir().then(salir => { if (salir) this.cambiarPestana(clave, enfocar); });
      return;
    }
    this.pestana = clave;
    this.escribirPestana();
    if (enfocar) {
      this.cdr.detectChanges();
      this.anfitrion.nativeElement.querySelector<HTMLElement>(`#ficha-pestana-${clave}`)?.focus();
    }
  }

  /** Flechas (con vuelta), Inicio y Fin; la pestaña se activa al llegar a ella. */
  teclaPestanas(evento: KeyboardEvent): void {
    const actual = this.pestanas.findIndex((p) => p.clave === this.pestana);
    let siguiente: number;
    switch (evento.key) {
      case 'ArrowRight':
        siguiente = (actual + 1) % this.pestanas.length;
        break;
      case 'ArrowLeft':
        siguiente = (actual - 1 + this.pestanas.length) % this.pestanas.length;
        break;
      case 'Home':
        siguiente = 0;
        break;
      case 'End':
        siguiente = this.pestanas.length - 1;
        break;
      default:
        return;
    }
    evento.preventDefault();
    this.cambiarPestana(this.pestanas[siguiente].clave, true);
  }

  etiquetaPestana(clave: Pestana, texto: string): string | null {
    if (clave !== 'pagos' || !this.pendiente) {
      return null;
    }
    return `${texto}, ${plural(this.pendiente.cargos, 'cargo vencido', 'cargos vencidos')}`;
  }

  /**
   * Atrás, Adelante o un enlace que solo cambia `?pestana=` no pasan por `canDeactivate` y cambiar de pestaña destruye
   * el bloque de Salud: se decide aquí. Si no se abandona, la dirección vuelve a la pestaña en la que se sigue.
   */
  private irAPestanaDeLaDireccion(clave: Pestana): void {
    if (this.pestanaPorConfirmar) {
      this.pestanaPorConfirmar = clave;
      return;
    }
    if (clave === this.pestana) return;
    if (!this.bloqueSalud?.guardando && !this.bloqueSalud?.cambios) {
      this.pestana = clave;
      return;
    }
    this.pestanaPorConfirmar = clave;
    void this.puedeSalir().catch(() => false).then((salir) => {
      const pedida = this.pestanaPorConfirmar!;
      this.pestanaPorConfirmar = null;
      if (this.destruida) return;
      if (salir) {
        this.pestana = pedida;
        this.cdr.markForCheck();
      }
      this.escribirPestana();
    });
  }

  /** La pestaña en la dirección (`?pestana=`), sin apilar historial; Deportes es la de por defecto y no se escribe. */
  private escribirPestana(): void {
    void this.enrutador.navigate([], {
      relativeTo: this.rutaActiva,
      queryParams: { pestana: this.pestana === 'deportes' ? null : this.pestana },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}

/** Los query params de la navegación anterior si era el listado de alumnos; si no, nulo. */
function parametrosDelListado(enrutador: Router): Params | null {
  const anterior = enrutador.currentNavigation()?.previousNavigation?.finalUrl;
  const primero = anterior?.root.children['primary']?.segments[0]?.path;
  return primero === 'alumnosListar' ? { ...anterior!.queryParams } : null;
}
