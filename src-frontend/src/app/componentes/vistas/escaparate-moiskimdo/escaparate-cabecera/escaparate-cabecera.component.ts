import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { EscaparateReservaService } from '../escaparate-reserva.service';

/** Cabecera de la home: transparente sobre la puerta y sólida (negra) una vez pasada. */
@Component({
  selector: 'app-escaparate-cabecera',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-cabecera.component.html',
  styleUrl: './escaparate-cabecera.component.scss',
})
export class EscaparateCabeceraComponent {
  private readonly reserva = inject(EscaparateReservaService);

  /** La puerta ya quedó atrás: fondo sólido. */
  readonly solida = input(false);

  pedirClase(): void {
    this.reserva.irAReserva();
  }
}
