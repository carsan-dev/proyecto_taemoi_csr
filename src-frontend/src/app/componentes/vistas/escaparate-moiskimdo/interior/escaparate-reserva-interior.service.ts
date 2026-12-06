import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';

import { EscaparateReservaService } from '../escaparate-reserva.service';

/** Destino de «Pide tu clase gratis» desde una página interior: el bloque de reserva de la home. */
export const RUTA_RESERVA = '/';
export const FRAGMENTO_RESERVA = 'reserva';

/**
 * En las páginas interiores no hay panel de reserva: la cabecera y la barra fija del móvil (que llaman a
 * `irAReserva`) navegan a la home con el fragmento `#reserva`. Al llegar, `RouteScrollCoordinator` desplaza hasta
 * el ancla y la introducción de Maki no sale (se llega con fragmento).
 */
@Injectable()
export class EscaparateReservaInteriorService extends EscaparateReservaService {
  private readonly router = inject(Router);

  override irAReserva(): void {
    void this.router.navigate([RUTA_RESERVA], { fragment: FRAGMENTO_RESERVA });
  }
}
