import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { EnlaceCierre } from '../interior/escaparate-cierre.component';
import { EscaparateHojaComponent } from '../interior/escaparate-hoja.component';
import { EscaparateInteriorComponent } from '../interior/escaparate-interior.component';

interface Tarifa {
  readonly nombre: string;
  readonly edad: string;
  readonly rasgos: string;
  /** Euros al mes. */
  readonly importe: number;
  /** «desde»: el precio depende del grupo. */
  readonly desde: boolean;
  readonly popular?: boolean;
}

interface Pregunta {
  readonly pregunta: string;
  readonly respuesta: string;
}

/** Precios de la página de tarifas de siempre (estáticos): ni uno nuevo. */
export const TARIFAS: readonly Tarifa[] = [
  {
    nombre: 'Taekwondo infantil',
    edad: '4 a 12 años',
    rasgos: 'Grupos reducidos · Instructores certificados',
    importe: 30,
    desde: true,
    popular: true,
  },
  {
    nombre: 'Taekwondo adulto',
    edad: 'desde 13 años',
    rasgos: 'Flexibilidad de horarios · Instructores certificados',
    importe: 32,
    desde: true,
  },
  {
    nombre: 'Kickboxing Light',
    edad: 'desde 12 años',
    rasgos: 'Flexibilidad de horarios · Entrenamiento personalizado',
    importe: 32,
    desde: false,
  },
  {
    nombre: 'Pilates Balance',
    edad: 'adultos',
    rasgos: 'Flexibilidad de horarios · Entrenamiento personalizado',
    importe: 30,
    desde: true,
  },
  {
    nombre: 'Defensa personal femenina',
    edad: 'adultas',
    rasgos: 'Flexibilidad de horarios · Entrenamiento personalizado',
    importe: 25,
    desde: false,
  },
];

export const PREGUNTAS: readonly Pregunta[] = [
  {
    pregunta: '¿Cuánto cuesta apuntarse a taekwondo en Umbrete?',
    respuesta:
      'Las tarifas varían según la edad y la disciplina. Las clases son 2 días semanales. Ofrecemos matrícula reducida en determinadas épocas del año. Contáctanos y te enviamos la información detallada sin compromiso.',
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
  imports: [RouterLink, EscaparateInteriorComponent, EscaparateHojaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-tarifas.component.html',
  styleUrl: './escaparate-tarifas.component.scss',
})
export class EscaparateTarifasComponent {
  readonly tarifas = TARIFAS;
  readonly preguntas = PREGUNTAS;

  readonly enlacesCierre: readonly EnlaceCierre[] = [
    { texto: 'Ver horarios →', ruta: '/horarios' },
    { texto: 'Contactar →', ruta: '/contacto' },
    { texto: 'Preinscripción online →', ruta: '/preinscripcion' },
  ];
}
