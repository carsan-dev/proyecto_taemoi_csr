import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AlVerDirective } from '../texto-animado/al-ver';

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
  imports: [RouterLink, AlVerDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-cierre.component.html',
  styleUrl: './escaparate-cierre.component.scss',
})
export class EscaparateCierreComponent {
  readonly enlaces = input<readonly EnlaceCierre[]>([]);

  readonly rutaReserva = RUTA_RESERVA;
  readonly fragmentoReserva = FRAGMENTO_RESERVA;

  /** «Ver tarifas →» → «Ver tarifas»: la flecha va en su propio span, que avanza al pasar el ratón (pieza 3). */
  sinFlecha(texto: string): string {
    return texto.replace(/\s*→\s*$/, '');
  }

  conFlecha(texto: string): boolean {
    return /→\s*$/.test(texto);
  }
}
