import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, input } from '@angular/core';

import { AccesoIconoComponent } from './acceso-icono.component';

/** Lo que dice un aviso: el problema y la salida. */
export interface AvisoAcceso {
  titulo: string;
  texto: string;
}

/**
 * Aviso del servidor dentro de la hoja, arriba del formulario. Se crea con `@if` cuando hay aviso: así el lector de
 * pantalla lo anuncia, y la página sube hasta él si el botón pulsado quedaba más abajo.
 */
@Component({
  selector: 'app-acceso-aviso',
  standalone: true,
  imports: [AccesoIconoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'estado-envio mal', role: 'alert' },
  template: `
    <p><app-acceso-icono nombre="error" /><span>{{ aviso().titulo }}</span></p>
    <p>{{ aviso().texto }}</p>
  `,
})
export class AccesoAvisoComponent {
  readonly aviso = input.required<AvisoAcceso>();

  constructor() {
    const anfitrion = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => anfitrion.scrollIntoView({ block: 'nearest' }));
  }
}
