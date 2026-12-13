import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { AccesoIconoComponent, IconoAcceso } from './acceso-icono.component';

/** Botón de enviar de los formularios de acceso. Solo se deshabilita mientras envía (`ocupado`), con su propio texto. */
@Component({
  selector: 'app-acceso-boton',
  standalone: true,
  imports: [AccesoIconoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="submit" class="boton-negro ancho" [disabled]="ocupado()" [attr.aria-busy]="ocupado() ? 'true' : null">
      @if (ocupado()) {
        <span class="giro" aria-hidden="true"></span>{{ textoOcupado() }}
      } @else {
        <app-acceso-icono [nombre]="icono()" />{{ texto() }}
      }
    </button>
  `,
})
export class AccesoBotonComponent {
  readonly texto = input.required<string>();
  readonly textoOcupado = input.required<string>();
  readonly icono = input.required<IconoAcceso>();
  readonly ocupado = input(false);
}
