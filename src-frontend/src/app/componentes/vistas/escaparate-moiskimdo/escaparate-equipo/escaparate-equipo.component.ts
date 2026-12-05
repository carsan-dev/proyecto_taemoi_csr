import { ChangeDetectionStrategy, Component } from '@angular/core';

/** «Conoce a quienes te van a enseñar»: tres retratos pendientes y la foto del equipo. */
@Component({
  selector: 'app-escaparate-equipo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-equipo.component.html',
  styleUrl: './escaparate-equipo.component.scss',
})
export class EscaparateEquipoComponent {}
