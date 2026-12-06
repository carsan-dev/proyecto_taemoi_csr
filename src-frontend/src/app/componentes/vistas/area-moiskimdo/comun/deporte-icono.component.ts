import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { IconoDeporte } from '../../escaparate-moiskimdo/deportes/deportes';
import { IconoDeporteComponent } from '../../escaparate-moiskimdo/deportes/icono-deporte.component';

/** Identidad de un deporte en el área: el dibujo y la clase de color de la web (`estilos/_deportes.scss`). */
export interface IdentidadDeporte {
  readonly icono: IconoDeporte;
  readonly clase: string;
}

/**
 * Código del catálogo de Moiskimdo → identidad de Horarios de la fase 2 (A.1 punto 9 del plan): Taekwondo azul con
 * cinturón, Kickboxing Light rojo con guante, Pilates Balance verde (texto negro) con equilibrio, Defensa personal
 * femenina morado con escudo. El área nueva solo se ve con sesión de Moiskimdo, así que los códigos son los suyos.
 */
const IDENTIDADES: Readonly<Record<string, IdentidadDeporte>> = {
  TAEKWONDO: { icono: 'cinturon', clase: 'd-tkd' },
  KICKBOXING: { icono: 'guante', clase: 'd-kick' },
  PILATES: { icono: 'equilibrio', clase: 'd-pilates' },
  DEFENSA_PERSONAL_FEMENINA: { icono: 'escudo', clase: 'd-dpf' },
};

/** La identidad de un código del catálogo; `null` si el deporte no tiene dibujo propio. */
export function identidadDeporte(codigo: string | null | undefined): IdentidadDeporte | null {
  return (codigo && IDENTIDADES[codigo.toUpperCase()]) || null;
}

/**
 * Caja de 36 px con el icono del deporte (dibujo de 22 px) sobre su color (`.deporte-icono` de los bocetos).
 * Decorativa: el nombre del deporte va siempre al lado en texto. Sin dibujo propio no pinta nada.
 *
 * `<app-area-deporte-icono [codigo]="d.deporte" />`
 */
@Component({
  selector: 'app-area-deporte-icono',
  standalone: true,
  imports: [IconoDeporteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (identidad(); as id) {
      <span [class]="'deporte-icono ' + id.clase" aria-hidden="true">
        <svg escaparateIconoDeporte class="icono" [icono]="id.icono"></svg>
      </span>
    }
  `,
  styleUrl: './deporte-icono.component.scss',
})
export class AreaDeporteIconoComponent {
  readonly codigo = input.required<string | null | undefined>();
  readonly identidad = computed(() => identidadDeporte(this.codigo()));
}
