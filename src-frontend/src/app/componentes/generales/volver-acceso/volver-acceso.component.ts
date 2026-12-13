import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';

import { NavegacionPreviaService } from '../../../servicios/generales/navegacion-previa.service';

/**
 * «Volver» de las pantallas de acceso sin el marco global (`data.sinMarcoGlobal`): arriba a la izquierda, fuera de la
 * tarjeta (boceto fase2-acceso, variante A). Enlace real a `/`: sin JavaScript o al abrirlo en otra pestaña acaba en
 * el inicio. Con un clic normal sigue la regla de `NavegacionPreviaService`: atrás si la anterior es de la aplicación
 * y pública; si no, al inicio. La página que lo usa es una columna flex (se alinea solo a la izquierda). Dentro de
 * `app-acceso-marco` toma los colores de la escuela (`acceso.scss`); los de aquí son los de las pantallas sin ese marco.
 */
@Component({
  selector: 'app-volver-acceso',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<a href="/" class="acceso-volver" (click)="alPulsar($event)"
    ><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg><span>Volver</span></a
  >`,
  styles: `
    :host {
      display: block;
      align-self: flex-start;
      position: relative;
      z-index: 2;
    }

    /* Colores de la pastilla «Inicio» que había en móvil (#4b5563 sobre #f8f9fa, 7,4:1), tamaño táctil de 44 px y foco del acento. */
    .acceso-volver {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      min-height: 44px;
      padding: 0 1rem 0 0.8rem;
      color: #4b5563;
      font-size: 0.9rem;
      font-weight: 700;
      line-height: 1;
      text-decoration: none;
      border: 1px solid rgba(75, 85, 99, 0.35);
      border-radius: 999px;
      background: rgba(75, 85, 99, 0.08);
      transition: color 0.2s ease, border-color 0.2s ease, background-color 0.2s ease;
    }

    .acceso-volver svg {
      flex: none;
      width: 1rem;
      height: 1rem;
      fill: none;
      stroke: currentColor;
      stroke-width: 2.2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    .acceso-volver:hover {
      color: #23545a;
      border-color: rgba(35, 84, 90, 0.45);
      background: rgba(35, 84, 90, 0.08);
    }

    .acceso-volver:focus-visible {
      outline: 3px solid #23545a;
      outline-offset: 2px;
    }
  `,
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
