import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { IconoDeporte } from './deportes';

/**
 * Icono propio de un deporte (trazo 2,2 como el resto de iconos de la web). Se usa sobre un `<svg>` para heredar su
 * clase y tamaño: `<svg escaparateIconoDeporte [icono]="d.icono" class="icono"></svg>`. Decorativo: el nombre del
 * deporte va siempre al lado en texto.
 */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'svg[escaparateIconoDeporte]',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
  template: `
    @switch (icono()) {
      @case ('cinturon') {
        <svg:path d="M3 9.5h18v3.5H3z" />
        <svg:rect x="9.6" y="7.6" width="4.8" height="7.2" rx="1.2" />
        <svg:path d="m10.6 14.8-2.4 5.7M13.4 14.8l2.4 5.7" />
      }
      @case ('guante') {
        <svg:path d="M8 16.5V8.5a4.5 4.5 0 0 1 4.5-4.5h1A4.5 4.5 0 0 1 18 8.5v4a4 4 0 0 1-4 4z" />
        <svg:path d="M8 10.5H6.8a1.8 1.8 0 0 0 0 3.6H8" />
        <svg:path d="M8.5 16.5h9V20h-9z" />
        <svg:path d="M11.5 8.5h3" />
      }
      @case ('equilibrio') {
        <svg:circle cx="12" cy="4.8" r="1.9" />
        <svg:path d="M4.5 10.2h15" />
        <svg:path d="M12 7.6v6.4" />
        <svg:path d="m12 14-3.2 6.2" />
        <svg:path d="m12 14 6.5 2.6" />
      }
      @case ('escudo') {
        <svg:path d="M12 3 5 5.8v5.4c0 4.4 2.9 7.8 7 9.8 4.1-2 7-5.4 7-9.8V5.8z" />
        <svg:path d="M12 8v8.5M8.6 11.5h6.8" />
      }
      @case ('pesa') {
        <!-- Mancuerna horizontal y simétrica: barra fina y, a cada lado, un disco grande y otro menor hacia fuera. -->
        <svg:path d="M8.8 12h6.4" />
        <svg:rect x="5.8" y="5.5" width="3" height="13" rx="1.2" />
        <svg:rect x="15.2" y="5.5" width="3" height="13" rx="1.2" />
        <svg:rect x="2.5" y="8.5" width="2.4" height="7" rx="1" />
        <svg:rect x="19.1" y="8.5" width="2.4" height="7" rx="1" />
      }
    }
  `,
})
export class IconoDeporteComponent {
  readonly icono = input.required<IconoDeporte>();
}
