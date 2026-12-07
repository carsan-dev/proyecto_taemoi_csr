import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  PLATFORM_ID,
  afterNextRender,
  inject,
  input,
} from '@angular/core';

import { EscaparateInteriorComponent } from './escaparate-interior.component';
import { revelarAlBajar } from './revelar-al-bajar';

/**
 * «Hoja clavada» de las páginas interiores: papel blanco (o crudo con `papel`) con dos chinchetas, sobre el tablón
 * azul. El contenido va proyectado; sus estilos (h2, `.sub`, `.pie-hoja`, botones negros) los pone la página con el
 * mixin `hoja-contenido` de `estilos/_interior.scss`.
 *
 * Movimiento (boceto «fase2-movimiento»): las tres primeras hojas que llegan con la página se cuelgan del tablón
 * (pieza 1, clase `cuelga` y su orden en `--i`) y las que quedan por debajo de la pantalla suben la primera vez que
 * asoman (pieza 2, `revelar-al-bajar.ts`).
 *
 * `<app-escaparate-hoja [papel]="true">…</app-escaparate-hoja>`
 */
@Component({
  selector: 'app-escaparate-hoja',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.papel]': 'papel()' },
  template: `
    <span class="chincheta i" aria-hidden="true"></span><span class="chincheta d" aria-hidden="true"></span>
    <ng-content />
  `,
  styleUrl: './escaparate-hoja.component.scss',
})
export class EscaparateHojaComponent {
  readonly papel = input(false);

  constructor() {
    const hoja = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const zona = inject(NgZone);
    const destroyRef = inject(DestroyRef);
    // La clase va antes del primer pintado: la hoja nunca se ve quieta y luego desaparece.
    const turno = inject(EscaparateInteriorComponent, { optional: true })?.turnoDeHoja() ?? null;
    if (turno !== null) {
      hoja.classList.add('cuelga');
      hoja.style.setProperty('--i', String(turno));
    }
    // En el servidor (prerender) no hay fotogramas ni pantalla que medir: la hoja sale quieta.
    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return;
    }
    // Se mide cuando el router ya ha llevado la página a su sitio (arriba, o el ancla): lo hace en un setTimeout al
    // acabar la navegación, que se encola antes que este. Fuera de la zona: solo se tocan clases.
    afterNextRender(() =>
      zona.runOutsideAngular(() => {
        let dejar: () => void = () => undefined;
        let fotograma = 0;
        const reloj = setTimeout(() => {
          fotograma = requestAnimationFrame(() => (dejar = revelarAlBajar(hoja)));
        });
        destroyRef.onDestroy(() => {
          clearTimeout(reloj);
          cancelAnimationFrame(fotograma);
          dejar();
        });
      })
    );
  }
}
