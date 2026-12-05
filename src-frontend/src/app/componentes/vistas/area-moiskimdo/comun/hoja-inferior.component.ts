import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { ScrollLockRelease, ScrollLockService } from '../../../../servicios/generales/scroll-lock.service';

/** Lo que recibe el foco dentro de la hoja (la trampa de Tab da la vuelta entre el primero y el último). */
const ENFOCABLES =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), ' +
  'video[controls], iframe, [tabindex]:not([tabindex="-1"])';

let siguiente = 0;

/**
 * Hoja inferior en el móvil y diálogo centrado desde 760 px (A.1 punto 7): «¿Cómo se hace?» del reto (bloques 1 y 3)
 * y el visor del material (bloque 4, `visor`: 760 px de ancho en escritorio). Accesible como los bocetos:
 * `role="dialog"` + `aria-modal`, foco al título al abrir, Tab no sale, Escape / «Cerrar» / el fondo cierran, el foco
 * vuelve al botón que la abrió y la página no se desplaza mientras está abierta. Entra en 200 ms (sube desde abajo o
 * aparece); quieta con movimiento reducido. La salida es inmediata.
 *
 * El cuerpo va proyectado; un botón final («Entendido») cierra con `hoja.cerrar()`. Lo que lleve el atributo
 * `cabezaHoja` va antes del título (Maki «explicar» en el visor). Va fuera de las hojas clavadas: una hoja que se
 * cuelga lleva `transform` y la capa fija quedaría presa en ella.
 *
 * ```html
 * <button #origen (click)="ayuda.abrir(origen)" aria-haspopup="dialog">¿Cómo se hace?</button>
 * <app-area-hoja-inferior #ayuda titulo="Sentadillas">… <button (click)="ayuda.cerrar()">Entendido</button></app-area-hoja-inferior>
 * ```
 */
@Component({
  selector: 'app-area-hoja-inferior',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './hoja-inferior.component.html',
  styleUrl: './hoja-inferior.component.scss',
})
export class AreaHojaInferiorComponent {
  private readonly scrollLock = inject(ScrollLockService);
  private readonly injector = inject(Injector);

  readonly titulo = input.required<string>();
  /** El visor del material: diálogo de 760 px en escritorio en lugar de 520. */
  readonly visor = input(false);
  /** Avisa al cerrarse (por cualquier vía). */
  readonly cerrada = output<void>();

  readonly abierta = signal(false);
  readonly idTitulo = `hoja-inferior-titulo-${++siguiente}`;

  private readonly hoja = viewChild<ElementRef<HTMLElement>>('hoja');
  private readonly tituloRef = viewChild<ElementRef<HTMLElement>>('tituloRef');
  private origen: HTMLElement | null = null;
  private soltar: ScrollLockRelease | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.soltarScroll());
  }

  /** Abre la hoja; `origen` recibe el foco al cerrar (por defecto, lo que lo tenía al abrir). */
  abrir(origen?: HTMLElement | null): void {
    if (this.abierta()) {
      return;
    }
    const activo = globalThis.document?.activeElement;
    this.origen = origen ?? (activo instanceof HTMLElement ? activo : null);
    this.soltar = this.scrollLock.lock();
    this.abierta.set(true);
    afterNextRender(() => this.tituloRef()?.nativeElement.focus(), { injector: this.injector });
  }

  cerrar(): void {
    if (!this.abierta()) {
      return;
    }
    this.abierta.set(false);
    this.soltarScroll();
    const vuelta = this.origen;
    this.origen = null;
    if (vuelta?.isConnected) {
      vuelta.focus();
    }
    this.cerrada.emit();
  }

  /** El fondo cierra; un clic dentro de la hoja, no. */
  alPulsarCapa(evento: MouseEvent): void {
    if (evento.target === evento.currentTarget) {
      this.cerrar();
    }
  }

  /** Escape cierra y Tab no sale de la hoja (`aria-modal`). */
  alTeclado(evento: KeyboardEvent): void {
    if (evento.key === 'Escape') {
      evento.stopPropagation();
      evento.preventDefault();
      this.cerrar();
      return;
    }
    const hoja = this.hoja()?.nativeElement;
    if (evento.key !== 'Tab' || !hoja) {
      return;
    }
    const focos = Array.from(hoja.querySelectorAll<HTMLElement>(ENFOCABLES));
    if (focos.length === 0) {
      evento.preventDefault();
      return;
    }
    const primero = focos[0];
    const ultimo = focos[focos.length - 1];
    const activo = hoja.ownerDocument.activeElement;
    const fuera = !hoja.contains(activo);
    if (evento.shiftKey && (fuera || activo === primero || activo === this.tituloRef()?.nativeElement)) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && (fuera || activo === ultimo)) {
      evento.preventDefault();
      primero.focus();
    }
  }

  private soltarScroll(): void {
    this.soltar?.();
    this.soltar = null;
  }
}
