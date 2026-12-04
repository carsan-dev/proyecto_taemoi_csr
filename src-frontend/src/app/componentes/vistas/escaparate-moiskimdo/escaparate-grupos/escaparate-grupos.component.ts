import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * «¿Qué grupo te encaja?»: filas estáticas de la maqueta. Los días y horas de cada grupo («Días y horas del grupo ·
 * pendiente») se conectarán después a los horarios reales; este componente no llama a la API.
 */
@Component({
  selector: 'app-escaparate-grupos',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-grupos.component.html',
  styleUrl: './escaparate-grupos.component.scss',
})
export class EscaparateGruposComponent {}
