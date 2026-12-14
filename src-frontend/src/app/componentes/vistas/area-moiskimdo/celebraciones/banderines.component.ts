import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, signal } from '@angular/core';

import { TramoBanderines, tramosBanderines } from './banderines';

/**
 * Banderines del cumpleaños sobre la cabeza de Inicio: cuelgan todo el día de lado a lado, con una chincheta en cada
 * extremo. Se reparten de nuevo al cambiar el ancho. Decorativos; el balanceo lo mueve `director.ts`.
 */
@Component({
  selector: 'app-area-banderines',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    @for (t of tramos(); track $index) {
      <svg class="tramo" [style.left.px]="t.x" [style.width.px]="t.ancho" [attr.viewBox]="'0 0 ' + t.ancho + ' 84'">
        <path [attr.d]="t.cuerda" fill="none" stroke="#fff" stroke-width="2" />
        @for (b of t.banderines; track $index) {
          <g [attr.transform]="b.sitio">
            <g class="banderin">
              <path d="M-11 4 13 4 2 37Z" fill="rgba(6,20,52,.28)" />
              <path d="M-12.5 -1H12.5L0 33Z" [attr.fill]="b.color" />
              <path d="M-12.5 -1H12.5L11 4H-11Z" fill="rgba(0,0,0,.16)" />
            </g>
          </g>
        }
      </svg>
    }
    @for (x of chinchetas(); track $index) {
      <span class="chincheta" [style.left.px]="x"></span>
    }
  `,
  styleUrl: './banderines.component.scss',
})
export class AreaBanderinesComponent {
  private readonly ancho = signal(0);

  readonly tramos = computed<readonly TramoBanderines[]>(() => tramosBanderines(this.ancho()));
  readonly chinchetas = computed<readonly number[]>(() => {
    const tramos = this.tramos();
    const ultimo = tramos[tramos.length - 1];
    return ultimo ? [...tramos.map((t) => t.x), ultimo.x + ultimo.ancho] : [];
  });

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // Avisa también al empezar a observar, ya con su medida.
    const observador = new ResizeObserver(() => this.ancho.set(el.offsetWidth));
    observador.observe(el);
    inject(DestroyRef).onDestroy(() => observador.disconnect());
  }
}
