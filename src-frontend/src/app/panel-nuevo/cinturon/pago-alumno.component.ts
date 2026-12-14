import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { EstadoPago } from './pago-alumno';

/**
 * Línea del pago: la marca (decorativa) y el texto, que es lo que oye el lector. Su sitio y su tamaño los pone quien la
 * usa, sobre `pn-pago-alumno`, con las mismas variables que `pn-requisitos-grado`.
 */
@Component({
  selector: 'pn-pago-alumno',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pago-alumno.component.html',
  styleUrl: './pago-alumno.component.scss',
})
export class PagoAlumnoComponent {
  readonly estado = input.required<EstadoPago>();
}
