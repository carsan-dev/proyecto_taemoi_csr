import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';

import { NavegacionPreviaService } from '../../../servicios/generales/navegacion-previa.service';

/**
 * «Volver» de las pantallas de acceso (`app-acceso-marco`, que pone también sus estilos, en `acceso.scss`). Enlace real
 * a `/`: sin JavaScript o al abrirlo en otra pestaña acaba en el inicio. Con un clic normal sigue la regla de
 * `NavegacionPreviaService`: atrás si la anterior es de la aplicación y pública; si no, al inicio.
 */
@Component({
  selector: 'app-volver-acceso',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<a href="/" class="acceso-volver" (click)="alPulsar($event)"
    ><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg><span>Volver</span></a
  >`,
})
export class VolverAccesoComponent {
  private readonly navegacion = inject(NavegacionPreviaService);
  private readonly location = inject(Location);
  private readonly router = inject(Router);

  alPulsar(evento: MouseEvent): void {
    if (evento.button !== 0 || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) {
      return; // otra pestaña, otra ventana o descarga: el navegador sigue el href
    }
    evento.preventDefault();
    if (this.navegacion.vuelveAtras()) {
      this.location.back();
    } else {
      void this.router.navigateByUrl('/');
    }
  }
}
