import { Component, ElementRef, Input, OnChanges, SimpleChanges, inject } from '@angular/core';

/**
 * Botón ocupado del panel nuevo (8b-D1, boceto `Carga.dc.html`, c): mientras la acción está en vuelo no encoge (conserva
 * como mínimo su ancho y crece si «Generando…» es más largo que «Ver PDF», para que nada se salga ni se corte), lleva
 * `aria-disabled` y `aria-busy`, no atiende clics y cambia su texto por el de la acción en curso («Cobrando…») con
 * un indicador de 16 px a la izquierda, a 8 px del texto. Ocupado no usa `disabled`: un botón deshabilitado pierde el
 * foco, que cae al body, y desde ahí Esc ya no pasa por la capa que lo contiene. Se pone sobre el `<button>` de siempre:
 * `<button pnOcupado [ocupado]="…" textoOcupado="Cobrando…">`.
 */
@Component({
  selector: 'button[pnOcupado]',
  standalone: true,
  template: `@if (ocupado) {<svg class="pn-ocupado__giro" aria-hidden="true" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-opacity=".35" stroke-width="2.5"></circle><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"></path></svg><span>{{ textoOcupado }}</span>} @else {<ng-content />}`,
  styles: `
    /* En una capa: la disposición del propio botón (mixins de _capas.scss) manda; esto solo cubre al que no la trae. */
    @layer pn-ocupado {
      :host([aria-busy='true']) {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        white-space: nowrap;
      }
    }

    .pn-ocupado__giro {
      width: 16px;
      height: 16px;
      flex: none;
      animation: pn-ocupado-giro 0.8s linear infinite;
    }

    @keyframes pn-ocupado-giro {
      to {
        transform: rotate(360deg);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .pn-ocupado__giro {
        animation: none;
      }
    }
  `,
  host: {
    '[disabled]': 'deshabilitado && !ocupado',
    '[attr.aria-disabled]': "ocupado || inactivo ? 'true' : null",
    '[attr.aria-busy]': "ocupado ? 'true' : null",
    '[style.min-width.px]': 'ancho',
  },
})
export class BotonOcupadoComponent implements OnChanges {
  private readonly host = inject<ElementRef<HTMLButtonElement>>(ElementRef);

  @Input() ocupado = false;
  @Input() textoOcupado = '';
  @Input() deshabilitado = false;
  /** Aún no se puede, pero atiende el clic para decir qué falta: `aria-disabled` sin `disabled` (no pierde el foco). */
  @Input() inactivo = false;

  /** El ancho del botón antes de ocuparse: ocupado no baja de él (si el texto nuevo es más largo, crece). */
  ancho: number | null = null;

  constructor() {
    // En captura y en el propio botón: corre antes que el `(click)` de la plantilla que lo usa y lo corta.
    this.host.nativeElement.addEventListener(
      'click',
      (evento) => {
        if (this.ocupado) {
          evento.preventDefault();
          evento.stopImmediatePropagation();
        }
      },
      true
    );
  }

  ngOnChanges(cambios: SimpleChanges): void {
    if (!cambios['ocupado']) {
      return;
    }
    // Se mide antes de pintar el texto de ocupado: en este momento el botón aún muestra el de siempre.
    const ancho = this.host.nativeElement.getBoundingClientRect().width;
    this.ancho = this.ocupado && ancho > 0 ? ancho : null;
  }
}
