import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { AccesoIconoComponent, IconoAcceso } from './acceso-icono.component';

/** Botón de enviar de los formularios de acceso. Mientras envía (`ocupado`) cambia su texto y se marca `aria-disabled`, sin `disabled`: así conserva el foco. Cada pantalla ya ignora el envío si está ocupada. */
@Component({
  selector: 'app-acceso-boton',
  standalone: true,
  imports: [AccesoIconoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="submit" class="boton-negro ancho" [attr.aria-disabled]="ocupado() ? 'true' : null" [attr.aria-busy]="ocupado() ? 'true' : null">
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
