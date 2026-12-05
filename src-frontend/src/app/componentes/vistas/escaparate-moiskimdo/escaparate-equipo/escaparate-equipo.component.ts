import { ChangeDetectionStrategy, Component } from '@angular/core';

import { CinturonDanesComponent } from './cinturon-danes.component';

/** «Conoce a quienes te van a enseñar»: tres retratos (los dos primeros con su cinturón y sus danes) y la foto del equipo. */
@Component({
  selector: 'app-escaparate-equipo',
  standalone: true,
  imports: [CinturonDanesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-equipo.component.html',
  styleUrl: './escaparate-equipo.component.scss',
})
export class EscaparateEquipoComponent {}
