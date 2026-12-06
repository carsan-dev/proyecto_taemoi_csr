import { AfterViewInit, ChangeDetectorRef, Component, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { HttpContext } from '@angular/common/http';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { CatalogoService } from '../../../../features/catalogo/catalogo.service';
import {
  ConfiguracionPreinscripcion,
  ContenidoPreinscripcion,
  PreinscripcionService,
} from '../../../../features/preinscripcion/preinscripcion.service';
import { PageScrollService } from '../../../../servicios/generales/page-scroll.service';
import { EnlaceCierre } from '../interior/escaparate-cierre.component';
import { EscaparateHojaComponent } from '../interior/escaparate-hoja.component';
import { EscaparateInteriorComponent } from '../interior/escaparate-interior.component';
import { TELEFONOS } from '../contacto/datos-contacto';
import { EscaparateBotonAvionComponent } from '../formularios/escaparate-boton-avion.component';
import { MakiSaludaDirective } from '../maki/maki-saluda.directive';
import { EscribeManoDirective } from '../texto-animado/escribe-mano';

/** Campos en el orden de la página: el foco va al primero que falle. */
type Campo =
  | 'nombre'
  | 'apellidos'
  | 'fechaNacimiento'
  | 'dni'
  | 'direccion'
  | 'telefono'
  | 'telefono2'
  | 'email'
  | 'tieneDiscapacidad'
  | 'tutorNombre'
  | 'tutorDni'
  | 'deporte'
  | 'turnoIds'
  | 'observaciones'
  | 'aceptacionNormas'
  | 'firmanteNombre'
  | 'firma';

const ORDEN: readonly Campo[] = [
  'nombre',
  'apellidos',
  'fechaNacimiento',
  'dni',
  'direccion',
  'telefono',
  'telefono2',
  'email',
  'tieneDiscapacidad',
  'tutorNombre',
  'tutorDni',
  'deporte',
  'turnoIds',
  'observaciones',
  'aceptacionNormas',
  'firmanteNombre',
  'firma',
];

/** Dónde va el foco de cada campo con error. */
const DESTINO: Record<Campo, string> = {
  nombre: '#p-nombre',
  apellidos: '#p-apellidos',
  fechaNacimiento: '#p-fecha',
  dni: '#p-dni',
  direccion: '#p-direccion',
  telefono: '#p-telefono',
  telefono2: '#p-telefono2',
  email: '#p-email',
  tieneDiscapacidad: 'input[name=tieneDiscapacidad]',
  tutorNombre: '#p-tutor-nombre',
  tutorDni: '#p-tutor-dni',
  deporte: '#p-deporte',
  turnoIds: 'input[name=turnos]',
  observaciones: '#p-observaciones',
  aceptacionNormas: '#p-normas-ok',
  firmanteNombre: '#p-firmante',
  firma: '#p-firma',
};

export const AVISO_FALTAN = 'Faltan datos. Los hemos marcado en rojo.';
export const AVISO_SIN_NORMAS = 'No puedes enviar la solicitud hasta que se carguen las normas.';

/**
 * Preinscripción pública de Moiskimdo en el marco de las páginas interiores (boceto «fase2-bloque4», variante A: una
 * página con cuatro hojas numeradas). La lógica es la del formulario anterior (`vistas/preinscripcion`, retirado): mismos
 * controles y validadores, mismas llamadas, mismo cuerpo (`getRawValue()` + firma) y la misma `Idempotency-Key`.
 * Cambia solo la presentación: errores al tocar el campo o al intentar enviar, con foco en el primero; «Enviando…» en
 * el botón en lugar de la capa; el fallo, como aviso en la página; el resultado, en una hoja con el foco en su título.
 */
@Component({
  selector: 'app-escaparate-preinscripcion',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    ReactiveFormsModule,
    RouterLink,
    EscaparateInteriorComponent,
    EscaparateHojaComponent,
    EscaparateBotonAvionComponent,
    MakiSaludaDirective,
    EscribeManoDirective,
  ],
  templateUrl: './escaparate-preinscripcion.component.html',
  styleUrl: './escaparate-preinscripcion.component.scss',
})
export class EscaparatePreinscripcionComponent implements OnInit, AfterViewInit {
  private readonly api = inject(PreinscripcionService);
  private readonly route = inject(ActivatedRoute);
  private readonly scrollService = inject(PageScrollService);
  private readonly catalogo = inject(CatalogoService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  @ViewChild('firma') canvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('tituloResultado') tituloResultado?: ElementRef<HTMLElement>;
  @ViewChild(EscaparateBotonAvionComponent) botonAvion?: EscaparateBotonAvionComponent;

  /** Teléfono del aviso de fallo: el primero de los datos de contacto de la escuela. */
  readonly telefonoEscuela = TELEFONOS[0];
  /** Máximo del selector de fecha de nacimiento (boceto): hoy, en hora local. Solo el atributo; la API exige @Past. */
  readonly hoy = EscaparatePreinscripcionComponent.diaLocal(new Date());

  readonly enlacesCierre: readonly EnlaceCierre[] = [
    { texto: 'Ver horarios →', ruta: '/horarios' },
    { texto: 'Ver tarifas →', ruta: '/tarifas' },
    { texto: 'Contactar →', ruta: '/contacto' },
  ];

  temporada = '';
  grupos: any[] = [];
  configuracion?: ConfiguracionPreinscripcion & { contenido: ContenidoPreinscripcion };
  cargandoGrupos = false;
  cargandoNormas = false;
  errorNormas = '';
  errorHorarios = '';
  enviando = false;
  resultado: any;
  /** El envío falló: aviso en la página. */
  fallo = false;
  /** Mensaje del servidor del último fallo (`message` o `mensaje`); vacío, solo el texto por defecto. */
  error = '';
  firmada = false;
  dibujando = false;
  /** Se ha pulsado «Enviar» al menos una vez: desde entonces se ven todos los errores. */
  intentado = false;
  /** Aviso de arriba tras un intento con huecos (vacío, oculto). */
  avisoFaltan = '';
  /** Se llegó con un turno o grupo enlazado (desde Horarios): avisa si alguno elegido está completo. */
  llegaPorEnlace = false;

  private readonly idempotencyKey = this.nuevaClaveIdempotencia();
  deportes: Array<[string, string]> = [];
  cargandoDeportes = true;
  errorDeportes = false;
  private deporteSolicitado: string | null = null;
  private turnoParam = 0;
  private grupoParam = 0;

  readonly form = new FormGroup({
    deporte: new FormControl('', { nonNullable: true, validators: Validators.required }),
    turnoIds: new FormControl<number[]>([], { nonNullable: true, validators: Validators.required }),
    nombre: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    apellidos: new FormControl('', { nonNullable: true, validators: Validators.required }),
    dni: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^[0-9XYZ][0-9]{7}[A-Z]$/i)],
    }),
    fechaNacimiento: new FormControl('', { nonNullable: true, validators: Validators.required }),
    direccion: new FormControl('', { nonNullable: true, validators: Validators.required }),
    telefono: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^(?:(?:\+|00)34[ ]*)?[6789](?:[ ]*\d){8}$/)],
    }),
    telefono2: new FormControl('', {
      nonNullable: true,
      validators: Validators.pattern(/^(?:(?:\+|00)34[ ]*)?[6789](?:[ ]*\d){8}$/),
    }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
    observaciones: new FormControl('', { nonNullable: true, validators: Validators.maxLength(1000) }),
    tutorNombre: new FormControl('', { nonNullable: true }),
    tutorDni: new FormControl('', { nonNullable: true }),
    tieneDiscapacidad: new FormControl<boolean | null>(null, Validators.required),
    consentimientoFotografico: new FormControl(false, { nonNullable: true }),
    aceptacionNormas: new FormControl(
      { value: false, disabled: true },
      { nonNullable: true, validators: Validators.requiredTrue },
    ),
    firmanteNombre: new FormControl('', { nonNullable: true, validators: Validators.required }),
  });

  private turnoIdSolicitado: number | null = null;
  private grupoIdSolicitado: number | null = null;

  constructor() {
    this.api.temporada().subscribe((x) => {
      this.temporada = x.temporada;
      this.revalidarTurnos();
    });
    this.cargarDeportes();
  }

  ngOnInit(): void {
    this.form.controls.fechaNacimiento.valueChanges.subscribe(() => {
      this.actualizarValidacionIdentidad();
      this.revalidarTurnos();
    });
    this.actualizarValidacionIdentidad();
    const deporte = this.route.snapshot.queryParamMap.get('deporte'),
      turnoId = Number(this.route.snapshot.queryParamMap.get('turnoId')),
      grupoId = Number(this.route.snapshot.queryParamMap.get('grupoId'));
    this.deporteSolicitado = deporte;
    this.turnoParam = turnoId;
    this.grupoParam = grupoId;
    this.aplicarDeporteSolicitado();
  }

  ngAfterViewInit(): void {
    this.prepararCanvas();
  }

  private cargarDeportes(): void {
    this.catalogo.cargarPublico().subscribe({
      next: (x) => {
        this.deportes = [...(x?.disciplinas ?? [])]
          .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))
          .map((d) => [d.codigo, d.nombre] as [string, string]);
        this.cargandoDeportes = false;
        this.aplicarDeporteSolicitado();
      },
      error: () => {
        this.deportes = [];
        this.cargandoDeportes = false;
        this.errorDeportes = true;
      },
    });
  }

  private aplicarDeporteSolicitado(): void {
    const deporte = this.deporteSolicitado;
    if (!deporte || !this.deportes.some((d) => d[0] === deporte)) return;
    this.deporteSolicitado = null;
    const turnoId = this.turnoParam,
      grupoId = this.grupoParam;
    this.form.controls.deporte.setValue(deporte);
    this.turnoIdSolicitado = Number.isSafeInteger(turnoId) && turnoId > 0 ? turnoId : null;
    this.grupoIdSolicitado = Number.isSafeInteger(grupoId) && grupoId > 0 ? grupoId : null;
    this.cambiarDeporte();
  }

  cambiarDeporte(): void {
    const deporte = this.form.controls.deporte.value;
    this.form.controls.turnoIds.setValue([]);
    this.form.controls.aceptacionNormas.reset({ value: false, disabled: true });
    this.grupos = [];
    this.configuracion = undefined;
    this.errorNormas = '';
    this.errorHorarios = '';
    this.llegaPorEnlace = false;
    if (!deporte) {
      this.cargandoGrupos = false;
      this.cargandoNormas = false;
      return;
    }
    this.cargandoGrupos = true;
    this.cargandoNormas = true;
    this.api.grupos(deporte).subscribe({
      next: (x) => {
        this.grupos = x;
        this.cargandoGrupos = false;
        this.revalidarTurnos();
      },
      error: () => {
        this.grupos = [];
        this.turnoIdSolicitado = null;
        this.grupoIdSolicitado = null;
        this.cargandoGrupos = false;
      },
    });
    this.api.configuracion(deporte).subscribe({
      next: (x) => this.cargarConfiguracion(x),
      error: () => {
        this.cargandoNormas = false;
        this.errorNormas = 'No se pudieron cargar las normas. Cambia de actividad o inténtalo de nuevo.';
      },
    });
  }

  get gruposCompatibles() {
    const edad = this.edadCohorte();
    if (edad === null) return [];
    return this.grupos.filter((g) => edad >= (g.rangoEdadMin ?? 0) && edad <= (g.rangoEdadMax ?? 99));
  }

  get turnosSeleccionados() {
    const ids = new Set(this.form.controls.turnoIds.value);
    return this.grupos
      .flatMap((g) => (g.turnos || []).map((t: any) => ({ ...t, grupo: g })))
      .filter((t: any) => ids.has(t.id));
  }

  /** Aviso de lista de espera: solo al llegar con un enlace y si alguno de los turnos elegidos está completo. */
  get avisoEspera(): boolean {
    return this.llegaPorEnlace && this.turnosSeleccionados.some((t: any) => t.completo);
  }

  turnoSeleccionado(id: number): boolean {
    return this.form.controls.turnoIds.value.includes(id);
  }

  alternarTurno(turno: any, marcado: boolean): void {
    let ids = this.form.controls.turnoIds.value.filter((id) => id !== turno.id);
    if (marcado) {
      const mismoDia = new Set(
        this.grupos
          .flatMap((g) => g.turnos || [])
          .filter((t: any) => this.normalizarDia(t.diaSemana) === this.normalizarDia(turno.diaSemana))
          .map((t: any) => t.id),
      );
      ids = ids.filter((id) => !mismoDia.has(id));
      ids.push(turno.id);
    }
    this.form.controls.turnoIds.setValue(ids);
    this.form.controls.turnoIds.markAsTouched();
    this.errorHorarios = '';
  }

  private revalidarTurnos(): void {
    if (this.edadCohorte() === null || this.cargandoGrupos) return;
    const validos = new Set(this.gruposCompatibles.flatMap((g) => (g.turnos || []).map((t: { id: number }) => t.id)));
    if (this.turnoIdSolicitado !== null) {
      const turnoId = this.turnoIdSolicitado;
      this.form.controls.turnoIds.setValue(validos.has(turnoId) ? [turnoId] : []);
      if (!validos.has(turnoId)) {
        this.errorHorarios = 'Turno enlazado no está disponible o no es compatible con la edad indicada.';
      } else {
        this.llegaPorEnlace = true;
      }
      this.turnoIdSolicitado = null;
      this.grupoIdSolicitado = null;
    } else if (this.grupoIdSolicitado !== null) {
      const grupo = this.gruposCompatibles.find((g) => g.id === this.grupoIdSolicitado);
      this.form.controls.turnoIds.setValue(grupo ? this.idsUnicosPorDia(grupo.turnos || []) : []);
      if (!grupo) {
        this.errorHorarios = 'Grupo enlazado no es compatible con la edad indicada.';
      } else {
        this.llegaPorEnlace = true;
      }
      this.grupoIdSolicitado = null;
    }
    const actuales = this.form.controls.turnoIds.value,
      nuevos = actuales.filter((id) => validos.has(id));
    if (nuevos.length !== actuales.length) {
      this.form.controls.turnoIds.setValue(nuevos);
      this.errorHorarios = 'Se han quitado horarios que no son compatibles con la edad indicada.';
    }
  }

  private idsUnicosPorDia(turnos: any[]): number[] {
    const dias = new Set<string>();
    return turnos
      .filter((t) => {
        const dia = this.normalizarDia(t.diaSemana);
        if (dias.has(dia)) return false;
        dias.add(dia);
        return true;
      })
      .map((t) => t.id);
  }

  private edadCohorte(): number | null {
    const valor = this.form.controls.fechaNacimiento.value,
      inicio = Number.parseInt(this.temporada.slice(0, 4), 10),
      nacimiento = Number.parseInt(valor.slice(0, 4), 10);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(valor) ||
      !/^\d{4}-\d{4}$/.test(this.temporada) ||
      !Number.isInteger(inicio) ||
      !Number.isInteger(nacimiento)
    )
      return null;
    return inicio - nacimiento;
  }

  private normalizarDia(dia: string): string {
    return (dia || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  iniciar(e: PointerEvent): void {
    this.dibujando = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    this.trazar(e, true);
  }

  mover(e: PointerEvent): void {
    if (this.dibujando) this.trazar(e, false);
  }

  terminar(): void {
    this.dibujando = false;
    this.firmada = true;
  }

  limpiarFirma(): void {
    const c = this.canvas?.nativeElement;
    if (c) {
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.restore();
      }
    }
    this.firmada = false;
  }

  enviar(): void {
    if (this.enviando || this.resultado) return;
    // `aceptacionNormas` va deshabilitada hasta leer las normas y entonces el formulario no la cuenta: sin aceptarlas,
    // la API la rechaza (@AssertTrue), así que tampoco se envía.
    if (
      !this.normasDisponibles ||
      this.form.invalid ||
      !this.firmada ||
      !this.form.controls.aceptacionNormas.value
    ) {
      this.form.markAllAsTouched();
      this.intentado = true;
      // El aviso de un fallo anterior no convive con los errores de este intento.
      this.fallo = false;
      this.error = '';
      this.mostrarAvisoFaltan();
      this.enfocarPrimerError();
      return;
    }
    this.avisoFaltan = '';
    this.fallo = false;
    this.error = '';
    this.enviando = true;
    const firmaBase64 = this.canvas!.nativeElement.toDataURL('image/png');
    // El fallo del envío se pinta en la página: sin el diálogo global del interceptor. Las demás llamadas, como siempre.
    const context = new HttpContext().set(ERROR_HANDLED_LOCALLY, true);
    this.api.crear({ ...this.form.getRawValue(), firmaBase64 }, this.idempotencyKey, context).subscribe({
      // La respuesta se enseña cuando el avión del botón acaba (pieza 6); `enviando` sigue en pie hasta entonces, así
      // que las guardas contra el doble envío siguen igual.
      next: (r) =>
        this.presentar(true, () => {
          this.resultado = r;
          this.enviando = false;
          void this.scrollService
            .scrollToTopAfterNextRender('auto')
            .then(() => this.tituloResultado?.nativeElement.focus({ preventScroll: true }));
        }),
      error: (e) =>
        this.presentar(false, () => {
          this.error = e?.error?.message || e?.error?.mensaje || '';
          this.fallo = true;
          this.enviando = false;
        }),
    });
  }

  /** Enseña el resultado del envío cuando el avión ha salido (bien) o ha vuelto a su sitio (fallo). */
  private presentar(ok: boolean, mostrar: () => void): void {
    if (this.botonAvion) this.botonAvion.aterrizar(ok, mostrar);
    else mostrar();
  }

  /** Mismo destino que el botón de siempre: el PDF firmado con la referencia y su token. */
  get urlDescarga(): string {
    return `${(this.api as any).base}/${this.resultado.referencia}/documento?token=${encodeURIComponent(this.resultado.tokenDocumento)}`;
  }

  esMenor(): boolean {
    const f = this.form.controls.fechaNacimiento.value;
    if (!f) return false;
    const d = new Date(f);
    const hoy = new Date();
    let edad = hoy.getFullYear() - d.getFullYear();
    if (hoy < new Date(hoy.getFullYear(), d.getMonth(), d.getDate())) edad--;
    return edad < 18;
  }

  private actualizarValidacionIdentidad(): void {
    const patron = Validators.pattern(/^[0-9XYZ][0-9]{7}[A-Z]$/i);
    this.form.controls.dni.setValidators(this.esMenor() ? [patron] : [Validators.required, patron]);
    this.form.controls.tutorNombre.setValidators(this.esMenor() ? [Validators.required, Validators.maxLength(180)] : []);
    this.form.controls.tutorDni.setValidators(this.esMenor() ? [Validators.required, patron] : []);
    this.form.controls.dni.updateValueAndValidity({ emitEvent: false });
    this.form.controls.tutorNombre.updateValueAndValidity({ emitEvent: false });
    this.form.controls.tutorDni.updateValueAndValidity({ emitEvent: false });
  }

  get normasDisponibles(): boolean {
    return Boolean(this.configuracion?.contenido.normas.length);
  }

  comprobarLecturaNormas(elemento: HTMLElement): void {
    if (elemento.scrollTop + elemento.clientHeight >= elemento.scrollHeight - 4)
      this.form.controls.aceptacionNormas.enable();
  }

  private cargarConfiguracion(respuesta: ConfiguracionPreinscripcion): void {
    try {
      const contenido = typeof respuesta.contenido === 'string' ? JSON.parse(respuesta.contenido) : respuesta.contenido;
      const normas = Array.isArray(contenido?.normas)
        ? contenido.normas.filter((n: unknown): n is string => typeof n === 'string' && n.trim().length > 0)
        : [];
      if (!normas.length) throw new Error('Sin normas');
      this.configuracion = { ...respuesta, contenido: { ...contenido, normas } };
      requestAnimationFrame(() => {
        const elemento = this.host.nativeElement.querySelector<HTMLElement>('.normas-contenido');
        if (elemento) this.comprobarLecturaNormas(elemento);
      });
    } catch {
      this.configuracion = undefined;
      this.errorNormas = 'Las normas publicadas no tienen un formato válido. Inténtalo de nuevo más tarde.';
    } finally {
      this.cargandoNormas = false;
    }
  }

  // ── Presentación de errores ──

  /** El error de un campo se ve al tocarlo o tras el primer intento de envío. */
  verError(campo: Campo): boolean {
    if (campo === 'firma') return this.intentado && !this.firmada;
    if (campo === 'aceptacionNormas') {
      const c = this.form.controls.aceptacionNormas;
      return (this.intentado || c.touched) && !c.value;
    }
    const c = this.form.controls[campo];
    return c.invalid && (c.touched || this.intentado);
  }

  /** Mensaje de error del DNI: obligatorio para adultos, opcional (con formato) para menores. */
  get mensajeDni(): string {
    return this.esMenor()
      ? 'Si lo indicas, debe tener un formato válido.'
      : 'El DNI/NIE es obligatorio y debe tener un formato válido.';
  }

  /** `aria-describedby` con la ayuda y, si se ve, el error. */
  describir(ayuda: string | null, campo: Campo, idError: string): string | null {
    const ids = [ayuda, this.verError(campo) ? idError : null].filter(Boolean);
    return ids.length ? ids.join(' ') : null;
  }

  /** Tras corregir el último campo con error, el aviso de arriba se va. */
  get verAvisoFaltan(): boolean {
    if (!this.avisoFaltan) return false;
    if (this.avisoFaltan === AVISO_SIN_NORMAS) return !this.normasDisponibles;
    return ORDEN.some((c) => this.verError(c));
  }

  private mostrarAvisoFaltan(): void {
    const texto =
      this.form.controls.deporte.value && !this.normasDisponibles && !this.cargandoNormas ? AVISO_SIN_NORMAS : AVISO_FALTAN;
    // Se vuelve a pintar en cada intento para que el lector de pantalla lo anuncie otra vez.
    this.avisoFaltan = '';
    this.cdr.detectChanges();
    this.avisoFaltan = texto;
    this.cdr.detectChanges();
  }

  private enfocarPrimerError(): void {
    for (const campo of ORDEN) {
      if (!this.verError(campo)) continue;
      const destino = this.host.nativeElement.querySelector<HTMLElement>(DESTINO[campo]);
      if (destino && !(destino as HTMLInputElement).disabled) {
        destino.focus({ preventScroll: true });
        destino.scrollIntoView?.({ block: 'center', behavior: this.sinMovimiento() ? 'auto' : 'smooth' });
        return;
      }
      if (campo === 'aceptacionNormas') {
        // Casilla aún bloqueada: el foco va a la caja de normas, que es lo que hay que leer.
        const caja = this.host.nativeElement.querySelector<HTMLElement>('.normas');
        if (caja) {
          caja.focus({ preventScroll: true });
          caja.scrollIntoView?.({ block: 'center', behavior: this.sinMovimiento() ? 'auto' : 'smooth' });
          return;
        }
      }
    }
  }

  private sinMovimiento(): boolean {
    return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  }

  /**
   * Lienzo al doble de resolución, como siempre (ancho mínimo 600 px). El alto sale del de la caja (180 px en el boceto)
   * para que la escala vertical siga siendo 2 y el trazo caiga donde se dibuja.
   */
  private prepararCanvas(): void {
    const c = this.canvas?.nativeElement;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    c.width = Math.max(600, rect.width * 2);
    c.height = Math.max(220, Math.round(rect.height * 2));
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.scale(c.width / Math.max(rect.width, 1), 2);
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#172126';
    }
  }

  /** `AAAA-MM-DD` del día local (el `max` de un `input[type=date]`). */
  private static diaLocal(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  private nuevaClaveIdempotencia(): string {
    return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  private trazar(e: PointerEvent, inicio: boolean): void {
    const c = this.canvas!.nativeElement,
      ctx = c.getContext('2d')!,
      r = c.getBoundingClientRect();
    const x = e.clientX - r.left,
      y = e.clientY - r.top;
    if (inicio) {
      ctx.beginPath();
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  }
}
