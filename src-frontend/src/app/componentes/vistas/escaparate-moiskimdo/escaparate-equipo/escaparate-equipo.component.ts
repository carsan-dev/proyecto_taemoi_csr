import { ChangeDetectionStrategy, Component } from '@angular/core';

import { CinturonDanesComponent } from './cinturon-danes.component';
import { PROFESORES } from './profesores';

// Los datos viven aparte para que las páginas de disciplina los usen sin cargar este componente.
export { PROFESORES } from './profesores';
export type { Profesor } from './profesores';

/** Escalón entre los balanceos de los cinturones de una misma fila, en ms. */
export const RETARDO_BALANCEO = 140;

/** «Conoce a quienes te van a enseñar»: una tarjeta por profesor (con su cinturón si tiene grado) y la foto del equipo. */
@Component({
  selector: 'app-escaparate-equipo',
  standalone: true,
  imports: [CinturonDanesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-equipo.component.html',
  styleUrl: './escaparate-equipo.component.scss',
})
export class EscaparateEquipoComponent {
  protected readonly profesores = PROFESORES;
  protected readonly retardo = RETARDO_BALANCEO;
}
