import { DOCUMENT } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  ViewChild,
  inject,
} from '@angular/core';

import { CONSULTA_HOJA, PilaCapas, anchoDeHoja, contenerFoco, devolverFoco, disparadorActual, esClicEnElVelo } from '../capas/capa-modal';
import { AsaHojaDirective } from '../hoja/asa-hoja.directive';

let siguienteId = 0;

/**
 * Diálogo de las pantallas de deportes de plataforma (boceto del catálogo común, estados 8-10): la forma del diálogo del
 * panel (440 px, 560 el ancho; hoja inferior por debajo de 768) con el cuerpo y el pie que pone cada pantalla
 * (`[cuerpo]` y `[pie]`). `<dialog>` con `showModal()`: Esc, el velo, la X y el asa cancelan, salvo con `ocupado`. El
 * foco empieza en `[data-foco-inicial]` (la acción del pie) y vuelve a quien lo abrió.
 */
@Component({
  selector: 'pn-dialogo-plataforma',
  standalone: true,
  imports: [AsaHojaDirective],
  template: `
    <dialog #dialogo class="dp" [class.dp--ancho]="ancho" [class.dp--hoja]="hoja" [class.dp--pie-fijo]="pieFijo" [attr.aria-labelledby]="id + '-titulo'"
      [attr.data-dialogo]="nombre" (cancel)="alCancelarNativo($event)" (close)="alCerrarNativo()" (click)="alClic($event)"
      (keydown)="alTeclear($event)">
      <div class="dp__caja">
        @if (hoja) {
        <div class="dp__asa" aria-hidden="true" [pnAsaHoja]="dialogo" (deslizada)="cancelar()"></div>
        }
        <div class="dp__cabecera">
          <h2 class="dp__titulo" [id]="id + '-titulo'">
            @if (peligro) {
            <i class="bi bi-exclamation-triangle-fill dp__titulo-icono" aria-hidden="true"></i>
            }
            <span>{{ titulo }}</span>
          </h2>
          <button type="button" class="dp__cerrar" aria-label="Cerrar" [disabled]="ocupado" (click)="cancelar()">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M6 6l12 12M18 6 6 18"></path>
            </svg>
          </button>
        </div>
        <div class="dp__cuerpo"><ng-content select="[cuerpo]" /></div>
        <div class="dp__pie"><ng-content select="[pie]" /></div>
      </div>
    </dialog>
  `,
  styleUrls: ['./dialogo-plataforma.component.scss'],
})
export class DialogoPlataformaComponent implements AfterViewInit, OnDestroy {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly pila = inject(PilaCapas);
  private readonly documento = inject(DOCUMENT);

  @Input({ required: true }) titulo = '';
  /** Icono de aviso en peligro delante del título (quitar bloqueado, estado 9). */
  @Input() peligro = false;
  /** 560 px en lugar de 440 (la lista de cambios, estado 10). */
  @Input() ancho = false;
  /** La cabecera y el pie quedan a la vista y se desplaza solo el cuerpo (contenido largo que acaba en una decisión). */
  @Input() pieFijo = false;
  @Input() ocupado = false;
  @Input() nombre = '';
  @Output() readonly cerrar = new EventEmitter<void>();

  @ViewChild('dialogo', { static: true }) private dialogoRef!: ElementRef<HTMLDialogElement>;

  readonly id = `pn-dp-${++siguienteId}`;
  hoja = anchoDeHoja();
  private disparador: HTMLElement | null = null;
  private destruido = false;
  private consulta: MediaQueryList | null = null;
  private readonly alCambiarAncho = (e: MediaQueryListEvent) => {
    this.hoja = e.matches;
    this.cdr.detectChanges();
  };

  ngAfterViewInit(): void {
    this.disparador = disparadorActual(this.documento);
    const dialogo = this.dialogoRef.nativeElement;
    if (typeof dialogo.showModal === 'function' && !dialogo.open) {
      dialogo.showModal();
    }
    this.pila.abrir(dialogo);
    dialogo.querySelector<HTMLElement>('[data-foco-inicial]')?.focus();
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.consulta = window.matchMedia(CONSULTA_HOJA);
      this.consulta.addEventListener?.('change', this.alCambiarAncho);
    }
  }

  ngOnDestroy(): void {
    this.destruido = true;
    this.consulta?.removeEventListener?.('change', this.alCambiarAncho);
    const dialogo = this.dialogoRef.nativeElement;
    this.pila.cerrar(dialogo);
    if (dialogo.open) {
      dialogo.close();
    }
    devolverFoco(this.disparador);
  }

  cancelar(): void {
    if (this.ocupado || this.destruido) return;
    this.cerrar.emit();
  }

  alCancelarNativo(evento: Event): void {
    evento.preventDefault();
    this.cancelar();
  }

  /** Cerrado por el navegador (un segundo Esc): en vuelo se reabre; si no, cuenta como cancelar. */
  alCerrarNativo(): void {
    if (this.destruido) return;
    if (this.ocupado) {
      this.dialogoRef.nativeElement.showModal?.();
      return;
    }
    this.cancelar();
  }

  alClic(evento: MouseEvent): void {
    if (esClicEnElVelo(evento, this.dialogoRef.nativeElement)) {
      this.cancelar();
    }
  }

  alTeclear(evento: KeyboardEvent): void {
    if (evento.key === 'Escape') {
      evento.preventDefault();
      this.cancelar();
      return;
    }
    contenerFoco(evento, this.dialogoRef.nativeElement);
  }
}
