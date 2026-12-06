import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { dibujoCinturon, VIEWBOX_CINTURON } from '../logica/cinturon-dibujo';

/**
 * Cinturón dibujado del área (bocetos fase3-bloque1 y 4, `svg.cinturon`): pinta la geometría de
 * `logica/cinturon-dibujo.ts` (banda en dos colores, nudo, puntas, rallas desde la punta derecha o rayas doradas en
 * PUM/DAN). Decorativo: el nombre del grado y las rallitas van siempre en texto al lado. Ocupa todo el ancho que le dé
 * quien lo use (la hoja «Tu cinturón» de Inicio lo limita a 440 px; Examen lo pone en pareja).
 *
 * `<app-area-cinturon [color1]="g.color1" [color2]="g.color2" [codigoGrado]="g.codigo" [medias]="3" />`
 */
@Component({
  selector: 'app-area-cinturon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg class="cinturon" [attr.viewBox]="viewBox" aria-hidden="true" focusable="false">
      @for (e of elementos(); track $index) {
        @switch (e.etiqueta) {
          @case ('polygon') {
            <svg:polygon
              [attr.points]="e.atributos['points']"
              [attr.fill]="e.atributos['fill']"
              [attr.stroke]="e.atributos['stroke']"
              [attr.stroke-width]="e.atributos['stroke-width']"
              [attr.stroke-linejoin]="e.atributos['stroke-linejoin']"
            />
          }
          @case ('path') {
            <svg:path
              [attr.d]="e.atributos['d']"
              [attr.stroke]="e.atributos['stroke']"
              [attr.stroke-width]="e.atributos['stroke-width']"
              [attr.stroke-linecap]="e.atributos['stroke-linecap']"
            />
          }
          @default {
            <svg:rect
              [attr.x]="e.atributos['x']"
              [attr.y]="e.atributos['y']"
              [attr.width]="e.atributos['width']"
              [attr.height]="e.atributos['height']"
              [attr.rx]="e.atributos['rx']"
              [attr.fill]="e.atributos['fill']"
              [attr.stroke]="e.atributos['stroke']"
              [attr.stroke-width]="e.atributos['stroke-width']"
              [attr.stroke-linejoin]="e.atributos['stroke-linejoin']"
            />
          }
        }
      }
    </svg>
  `,
  styles: `
    :host {
      display: block;
    }
    .cinturon {
      display: block;
      width: 100%;
      height: auto;
      overflow: visible;
    }
  `,
})
export class AreaCinturonComponent {
  /** Color base (mitad de abajo) del grado en el catálogo. */
  readonly color1 = input<string | null | undefined>(null);
  /** Mitad de arriba; sin él, un solo color. */
  readonly color2 = input<string | null | undefined>(null);
  /** Código del grado (decide las rayas doradas de PUM/DAN). */
  readonly codigoGrado = input<string | null | undefined>(null);
  /** Medias rallitas (0-10) o `null` sin rallas (ver `mediasVisibles`). */
  readonly medias = input<number | null>(null);

  readonly viewBox = VIEWBOX_CINTURON;
  readonly elementos = computed(() =>
    dibujoCinturon({
      color1: this.color1(),
      color2: this.color2(),
      codigoGrado: this.codigoGrado(),
      medias: this.medias(),
    })
  );
}
