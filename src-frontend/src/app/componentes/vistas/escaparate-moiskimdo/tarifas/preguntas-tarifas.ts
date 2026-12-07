import { precioTexto, tarifaDe } from './tarifas';

export interface PreguntaTarifas {
  readonly pregunta: string;
  readonly respuesta: string;
}

/**
 * Respuesta a «¿Cuánto cuesta…?»: las cifras salen de `tarifas.ts` (fuente única de los precios), para que la página y el
 * `FAQPage` del JSON-LD digan siempre lo mismo.
 */
function respuestaPrecio(): string {
  const infantil = precioTexto(tarifaDe('tkd-inf'));
  const adulto = precioTexto(tarifaDe('tkd'));
  const kick = precioTexto(tarifaDe('kick'));
  const pilates = precioTexto(tarifaDe('pilates'));
  const defensa = precioTexto(tarifaDe('dpf'));
  const acondicionamiento = precioTexto(tarifaDe('acondicionamiento'));
  return (
    `Taekwondo infantil ${infantil} y adulto ${adulto}; kickboxing light ${kick}, pilates balance ${pilates}, ` +
    `defensa personal femenina ${defensa} y acondicionamiento físico ${acondicionamiento}. ` +
    'Son 2 clases por semana (acondicionamiento físico, 1 o 2), sin permanencia y con la primera clase gratis.'
  );
}

/**
 * Preguntas de la página de Tarifas. Fuente única: la página las muestra y `SeoService` las publica en el JSON-LD
 * `FAQPage` de `/tarifas` (Google pide que el marcado coincida con lo visible). Fichero aparte para que el servicio de
 * SEO, que va en el paquete inicial, no arrastre el componente.
 */
export const PREGUNTAS_TARIFAS: readonly PreguntaTarifas[] = [
  {
    pregunta: '¿Cuánto cuesta apuntarse a taekwondo en Umbrete?',
    respuesta: respuestaPrecio(),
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
