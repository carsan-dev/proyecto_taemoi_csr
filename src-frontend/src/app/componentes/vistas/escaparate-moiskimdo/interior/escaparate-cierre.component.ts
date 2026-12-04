import { ChangeDetectionStrategy, Component, ElementRef, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { FRAGMENTO_RESERVA, RUTA_RESERVA } from './escaparate-reserva-interior.service';

/** Enlace secundario del cierre («Ver tarifas →»). */
export interface EnlaceCierre {
  readonly texto: string;
  readonly ruta: string;
}

/**
 * Cierre común de las páginas interiores: suelo de tatami y cartel negro con Maki invitando, «La primera clase es
 * gratis para todos.», el botón naranja que lleva a la reserva de la home y los enlaces secundarios de cada página.
 */
@Component({
  selector: 'app-escaparate-cierre',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-cierre.component.html',
  styleUrl: './escaparate-cierre.component.scss',
})
export class EscaparateCierreComponent {
  /** El marco lo observa para esconder la barra fija del móvil al llegar aquí. */
  readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly enlaces = input<readonly EnlaceCierre[]>([]);

  readonly rutaReserva = RUTA_RESERVA;
  readonly fragmentoReserva = FRAGMENTO_RESERVA;
}
