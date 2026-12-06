import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { enlaceWhatsApp } from '../contacto/datos-contacto';
import { AlVerDirective } from '../texto-animado/al-ver';
import { IconoWhatsappComponent } from '../whatsapp/icono-whatsapp.component';

import { FRAGMENTO_RESERVA, RUTA_RESERVA } from './escaparate-reserva-interior.service';

/** Enlace secundario del cierre («Ver tarifas →»). */
export interface EnlaceCierre {
  readonly texto: string;
  readonly ruta: string;
}

/**
 * Gemelo secundario de «Pide tu clase gratis» en el cierre: «Inscríbete ya» (preinscripción), «Escríbenos por WhatsApp»
 * (páginas sin preinscripción online) o ninguno (la propia Preinscripción).
 */
export type GemeloCierre = 'inscribete' | 'whatsapp' | null;

/**
 * Cierre común de las páginas interiores: suelo de tatami y cartel negro con Maki invitando, «La primera clase es
 * gratis para todos.», el botón naranja que lleva a la reserva de la home con su gemelo de contorno al lado y los
 * enlaces secundarios de cada página.
 */
@Component({
  selector: 'app-escaparate-cierre',
  standalone: true,
  imports: [RouterLink, AlVerDirective, IconoWhatsappComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-cierre.component.html',
  styleUrl: './escaparate-cierre.component.scss',
})
export class EscaparateCierreComponent {
  readonly enlaces = input<readonly EnlaceCierre[]>([]);
  readonly gemelo = input<GemeloCierre>('inscribete');
  /** La preinscripción con el deporte de la página ya elegido (`?deporte=`); `null`, sin elegir. */
  readonly paramsInscripcion = input<Record<string, string> | null>(null);
  /** Enlace de «Escríbenos por WhatsApp», con el mensaje de la página. */
  readonly whatsapp = input(enlaceWhatsApp());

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
