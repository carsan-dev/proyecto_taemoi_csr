import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { EnlaceCierre } from '../interior/escaparate-cierre.component';
import { EscaparateHojaComponent } from '../interior/escaparate-hoja.component';
import { EscaparateInteriorComponent } from '../interior/escaparate-interior.component';
import { BarajarCifraDirective } from '../texto-animado/barajar-cifra';
import { PREGUNTAS_TARIFAS } from './preguntas-tarifas';
import { DESCUENTOS, DESCUENTOS_CONDICIONES, TARIFAS, Tarifa, importeVariante } from './tarifas';

/** Las cuatro cifras de una tarifa con variantes (caso × días), para su línea de rasgos. */
export interface CifrasVariantes {
  readonly yaUno: number;
  readonly yaDos: number;
  readonly soloUno: number;
  readonly soloDos: number;
}

export const PREGUNTAS = PREGUNTAS_TARIFAS;

/**
 * Página de tarifas de la web de Moiskimdo (fase 2 del rediseño, boceto «fase2-bloque1»): precio al mes, descuentos,
 * lo que conviene saber y las preguntas de siempre en acordeón nativo (`details`/`summary`).
 */
@Component({
  selector: 'app-escaparate-tarifas',
  standalone: true,
  imports: [RouterLink, EscaparateInteriorComponent, EscaparateHojaComponent, BarajarCifraDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-tarifas.component.html',
  styleUrl: './escaparate-tarifas.component.scss',
})
export class EscaparateTarifasComponent {
  readonly tarifas = TARIFAS;
  readonly preguntas = PREGUNTAS;
  readonly descuentos = DESCUENTOS;
  readonly descuentosCondiciones = DESCUENTOS_CONDICIONES;

  /** Las cuatro cifras de una tarifa con variantes; `null` si no tiene (la línea de rasgos de siempre). */
  cifrasDe(t: Tarifa): CifrasVariantes | null {
    if (!t.variantes) return null;
    return {
      yaUno: importeVariante(t, 'ya-entrena', 1),
      yaDos: importeVariante(t, 'ya-entrena', 2),
      soloUno: importeVariante(t, 'solo-esta', 1),
      soloDos: importeVariante(t, 'solo-esta', 2),
    };
  }

  readonly enlacesCierre: readonly EnlaceCierre[] = [
    { texto: 'Ver horarios →', ruta: '/horarios' },
    { texto: 'Contactar →', ruta: '/contacto' },
  ];
}
