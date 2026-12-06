import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { EnlaceCierre } from '../interior/escaparate-cierre.component';
import { EscaparateHojaComponent } from '../interior/escaparate-hoja.component';
import { EscaparateInteriorComponent } from '../interior/escaparate-interior.component';
import { BarajarCifraDirective } from '../texto-animado/barajar-cifra';
import { DESCUENTOS, DESCUENTOS_CONDICIONES, TARIFAS, Tarifa, importeVariante } from './tarifas';

/** Las cuatro cifras de una tarifa con variantes (caso × días), para su línea de rasgos. */
export interface CifrasVariantes {
  readonly yaUno: number;
  readonly yaDos: number;
  readonly soloUno: number;
  readonly soloDos: number;
}

interface Pregunta {
  readonly pregunta: string;
  readonly respuesta: string;
}

export const PREGUNTAS: readonly Pregunta[] = [
  {
    pregunta: '¿Cuánto cuesta apuntarse a taekwondo en Umbrete?',
    respuesta:
      'Las tarifas varían según la edad y la disciplina. Las clases son 2 días semanales (acondicionamiento físico, 1 o 2). Ofrecemos matrícula reducida en determinadas épocas del año. Contáctanos y te enviamos la información detallada sin compromiso.',
  },
  {
    pregunta: "¿Qué descuentos ofrecéis en Moi's Kim Do?",
    respuesta:
      'Ofrecemos descuento para familias, descuento por hermanos/as y descuento por discapacidad. Te indicamos condiciones según disciplina y grupo.',
  },
  {
    pregunta: '¿Cómo se realiza el pago de las mensualidades?',
    respuesta:
      'El pago se realiza en efectivo a principios de cada mes. En caso de necesitar otra forma de pago, consúltanos y te asesoramos. No hay permanencia mínima: puedes darte de baja cuando lo necesites.',
  },
  {
    pregunta: '¿La primera clase de prueba es realmente gratuita?',
    respuesta:
      'Sí, la primera clase es completamente gratuita y sin compromiso. Solo necesitas traer ropa deportiva cómoda. Así puedes conocer a los instructores, ver las instalaciones y decidir si te gusta antes de inscribirte.',
  },
  {
    pregunta: '¿Qué material necesito comprar para empezar?',
    respuesta:
      'Al principio solo necesitas ropa deportiva. El dobok (uniforme de taekwondo) se recomienda a partir del primer o segundo mes. Las protecciones para competición se adquieren más adelante si decides competir. Te asesoramos sobre marcas y tallas.',
  },
  {
    pregunta: '¿Puedo cambiar de horario o disciplina si me apunto?',
    respuesta:
      'Sí, puedes cambiar de grupo horario o de disciplina (de taekwondo a kickboxing, por ejemplo) según disponibilidad de plazas. Hablamos contigo para encontrar la mejor opción.',
  },
];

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
    { texto: 'Preinscripción online →', ruta: '/preinscripcion' },
  ];
}
