import { ChangeDetectionStrategy, Component, ElementRef, input, output, viewChild } from '@angular/core';

import { BotonVerOtraVez } from './celebraciones';

/**
 * «Ver otra vez» (boceto `boceto-celebraciones/volver-a-ver.html`): píldora bajo el selector de persona de Inicio que
 * repite la celebración del alumno elegido. Más baja y callada que los chips: es algo del alumno, no otra persona ni la
 * acción principal. Presentacional: Inicio decide si se ve, si solo guarda su sitio (`reservado`) y qué hace al pulsar.
 */
@Component({
  selector: 'app-area-ver-otra-vez',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let b = boton();
    <button
      #el
      type="button"
      class="ver-otra"
      [class.tras-chips]="trasChips()"
      [style.visibility]="reservado() ? 'hidden' : null"
      (click)="pulsar.emit()"
    >
      <span class="icos" [class.dos]="b.cumpleanos && b.cinturon">
        @if (b.cinturon; as color) {
          <span class="ico-disco">
            <svg class="mini-cinto" viewBox="0 0 28 16" aria-hidden="true" focusable="false">
              <g stroke="rgba(18,18,18,.65)" stroke-width="1" stroke-linejoin="round">
                <path d="M11 10.5h3l-1.6 5-3-.6z" [attr.fill]="color" />
                <path d="M14 10.5h3l2 4.4-3 .6z" [attr.fill]="color" />
                <rect x="1" y="4" width="26" height="6" rx="1.2" [attr.fill]="color" />
                <rect x="10.5" y="2.2" width="7" height="9.6" rx="1.6" [attr.fill]="color" />
              </g>
            </svg>
          </span>
        }
        @if (b.cumpleanos) {
          <span class="ico-disco">
            <svg class="icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M4.5 20.5h15" />
              <path d="M5.5 20.5V14a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v6.5" />
              <path d="M5.5 16c1.1.9 2.2.9 3.3 0s2.2-.9 3.2 0 2.2.9 3.2 0 2.2-.9 3.3 0" />
              <path d="M12 12V8.5" />
              <path d="M12 3.6c1 1.1 1.3 2 0 3-1.3-1-1-1.9 0-3z" fill="currentColor" stroke-width="1.4" />
            </svg>
          </span>
        }
      </span>
      <span>{{ b.texto }}</span>
      <svg class="icono flecha" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M4 12a8 8 0 1 0 2.4-5.7" />
        <path d="M4 4v4.5h4.5" />
      </svg>
    </button>
  `,
  styleUrl: './ver-otra-vez.component.scss',
})
export class AreaVerOtraVezComponent {
  readonly boton = input.required<BotonVerOtraVez>();
  /** Ocupa su sitio sin verse: mientras sale la celebración al entrar, para que la página no salte al aparecer. */
  readonly reservado = input(false);
  /** Va justo debajo de los chips de persona (algo menos de aire). */
  readonly trasChips = input(false);
  readonly pulsar = output<void>();

  private readonly el = viewChild.required<ElementRef<HTMLButtonElement>>('el');

  /** Devuelve el foco al botón sin desplazar la página (al acabar cada repetición). */
  enfocar(): void {
    this.el().nativeElement.focus({ preventScroll: true });
  }

  /**
   * Tras el último vuelo de la primera entrada: recibe el foco sin desplazar la página y entra una sola vez (sube 6 px y
   * aparece en 320 ms; el icono da un saltito). Sin cambio de color. Con movimiento reducido, solo el foco.
   */
  aparece(): void {
    const b = this.el().nativeElement;
    b.focus({ preventScroll: true });
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    b.animate?.([{ opacity: 0, transform: 'translateY(6px) scale(.96)' }, { opacity: 1, transform: 'none' }], {
      duration: 320,
      easing: 'cubic-bezier(.2,.7,.3,1)',
      fill: 'backwards',
    });
    b.firstElementChild?.animate?.(
      [{ transform: 'scale(.6)' }, { transform: 'scale(1.12)', offset: 0.6 }, { transform: 'none' }],
      { duration: 420, delay: 160, easing: 'cubic-bezier(.3,.7,.4,1)', fill: 'backwards' }
    );
  }
}
