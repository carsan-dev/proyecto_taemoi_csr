import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * «Hoja clavada» de las páginas interiores: papel blanco (o crudo con `papel`) con dos chinchetas, sobre el tablón
 * azul. El contenido va proyectado; sus estilos (h2, `.sub`, `.pie-hoja`, botones negros) los pone la página con el
 * mixin `hoja-contenido` de `estilos/_interior.scss`.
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
}
