import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * El dibujo de WhatsApp de la web (el de Contacto: bocadillo con el teléfono, trazo 2,2 como el resto de iconos). Se usa
 * sobre un `<svg>` para heredar su clase y tamaño: `<svg escaparateIconoWhatsapp class="icono"></svg>`. Decorativo: el
 * enlace que lo lleva tiene su propio nombre.
 */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'svg[escaparateIconoWhatsapp]',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
  template: `
    <svg:path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z" />
    <svg:path d="M9 9.5c.3 2.3 2.2 4.2 4.5 4.5l1-1.2 2 .9-.4 1.6c-3.8.4-7.6-3.4-7.2-7.2l1.6-.4.9 2z" />
  `,
})
export class IconoWhatsappComponent {}
