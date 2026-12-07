import { DIRECCION, TELEFONOS, telefonoSinCortes } from '../contacto/datos-contacto';
import { Tarifa, tarifaDe } from '../tarifas/tarifas';

/** Las dos páginas de localidad de la web de Moiskimdo. */
export type ClaveLocalidad = 'aljarafe' | 'sevilla';

/** Enlace dentro de un texto: `texto` es lo que se lee (y lo que cuenta en el JSON-LD). */
export interface EnlaceTexto {
  readonly texto: string;
  readonly ruta: string;
}

/** Un trozo de texto corrido: texto llano o un enlace a otra página de la web. */
export type TrozoTexto = string | EnlaceTexto;

/** Un párrafo o una respuesta, en trozos. */
export type TextoConEnlaces = readonly TrozoTexto[];

export interface PreguntaLocalidad {
  readonly pregunta: string;
  readonly respuesta: TextoConEnlaces;
}

/** Lo que se lee de un texto con enlaces (el `textContent` de la página y el texto del JSON-LD). */
export function textoLlano(texto: TextoConEnlaces): string {
  return texto.map((t) => (typeof t === 'string' ? t : t.texto)).join('');
}

/** «625 752 354 o al 625 753 952», sin cortar los números al final de línea. */
export const TELEFONOS_TEXTO = TELEFONOS.map(telefonoSinCortes).join(' o al ');

const HORARIOS: EnlaceTexto = { texto: 'Horarios', ruta: '/horarios' };

const TKD_INF = tarifaDe('tkd-inf');
const TKD = tarifaDe('tkd');
const KICK = tarifaDe('kick');
const PILATES = tarifaDe('pilates');
const DPF = tarifaDe('dpf');
const ACOND = tarifaDe('acondicionamiento');

/** «desde 30 €» o «25 €», de la tabla de Tarifas. */
function cifra(t: Tarifa): string {
  return `${t.desde ? 'desde ' : ''}${t.importe}\u00a0€`;
}

/** Un trayecto en coche desde la escuela: distancia y tiempo como los da Google Maps. */
export interface Trayecto {
  readonly lugar: string;
  /** Con coma decimal, como se lee: «4,3». */
  readonly km: string;
  /** Lo que se lee tras «unos»: «8» o un intervalo, «20–25». */
  readonly minutos: string;
  /** Páginas cuya pregunta de distancias lo nombra. */
  readonly paginas: readonly ClaveLocalidad[];
  /** Vienen alumnos de ahí: sale en «Nos tienes cerca si vives en…» de Aljarafe. */
  readonly cerca?: boolean;
}

/**
 * Trayectos en coche desde la escuela (Calle Parada de la Cigüeña 36, Umbrete), medidos en Google Maps el 07/12/2026,
 * ordenados por distancia. Fuente única de la pregunta de distancias de Aljarafe y Sevilla y de la lista de pueblos
 * cercanos de Aljarafe.
 */
export const TRAYECTOS_EN_COCHE: readonly Trayecto[] = [
  { lugar: 'Benacazón', km: '4,3', minutos: '8', paginas: ['aljarafe'], cerca: true },
  { lugar: 'Espartinas', km: '4,3', minutos: '10', paginas: ['aljarafe'], cerca: true },
  { lugar: 'Villanueva del Ariscal', km: '5,8', minutos: '11', paginas: ['aljarafe'], cerca: true },
  { lugar: 'Bollullos de la Mitación', km: '7,6', minutos: '12', paginas: ['aljarafe'], cerca: true },
  { lugar: 'Sanlúcar la Mayor', km: '8', minutos: '14', paginas: ['aljarafe'], cerca: true },
  { lugar: 'Olivares', km: '11,5', minutos: '16', paginas: ['aljarafe'] },
  { lugar: 'Huévar del Aljarafe', km: '12,3', minutos: '12', paginas: ['aljarafe'], cerca: true },
  { lugar: 'Gines', km: '13', minutos: '18', paginas: ['aljarafe', 'sevilla'], cerca: true },
  { lugar: 'Bormujos', km: '13,9', minutos: '14', paginas: ['aljarafe', 'sevilla'], cerca: true },
  { lugar: 'Castilleja de la Cuesta', km: '13,9', minutos: '14', paginas: ['aljarafe', 'sevilla'] },
  { lugar: 'Mairena del Aljarafe', km: '15,7', minutos: '21', paginas: ['aljarafe', 'sevilla'] },
  { lugar: 'Carrión de los Céspedes', km: '18,4', minutos: '16', paginas: ['aljarafe'] },
  { lugar: 'Pilas', km: '19,1', minutos: '24', paginas: ['aljarafe'], cerca: true },
  { lugar: 'Sevilla centro (Plaza de Armas)', km: '19,6', minutos: '20–25', paginas: ['sevilla'] },
];

/** «a, b y c» (o con «o»). */
export function enumerar(partes: readonly string[], conjuncion: 'y' | 'o'): string {
  return partes.length < 2 ? partes.join('') : `${partes.slice(0, -1).join(', ')} ${conjuncion} ${partes[partes.length - 1]}`;
}

/** La respuesta a «¿A cuánto estáis…?» de una página, con sus trayectos y el kilómetro pegado a su número. */
function distancias(clave: ClaveLocalidad): string {
  const trayectos = TRAYECTOS_EN_COCHE.filter((t) => t.paginas.includes(clave)).map(
    (t) => `${t.lugar}, ${t.km} km (unos ${t.minutos} minutos)`
  );
  const ultimo = trayectos.pop();
  return `En coche desde la escuela, según Google Maps: ${trayectos.join('; ')}, y ${ultimo}.`;
}

const PRECIOS =
  `Taekwondo infantil (${TKD_INF.edad}), ${cifra(TKD_INF)} al mes; Taekwondo (${TKD.edad}), ${cifra(TKD)}; ` +
  `Kickboxing Light, ${cifra(KICK)}; Pilates Balance, ${cifra(PILATES)}; Defensa personal femenina, ${cifra(DPF)}, y ` +
  `Acondicionamiento físico, ${cifra(ACOND)}.`;

/**
 * Preguntas frecuentes de cada página de localidad (boceto aprobado «fase2-bloque2»). Fuente única: la página las
 * muestra y `SeoService` las publica en el JSON-LD `FAQPage` de su ruta, palabra por palabra. Texto estable: precios y
 * edades salen de `tarifas/tarifas.ts`; días y horas no van aquí (cambian con los turnos), sino en Horarios. Fichero
 * sin dependencias de la página para que el servicio de SEO, que va en el paquete inicial, no la arrastre.
 */
export const PREGUNTAS_LOCALIDAD: Readonly<Record<ClaveLocalidad, readonly PreguntaLocalidad[]>> = {
  aljarafe: [
    {
      pregunta: '¿Dónde está exactamente la escuela?',
      respuesta: [
        `En ${DIRECCION.calle}, ${DIRECCION.codigoPostal} ${DIRECCION.localidad} (${DIRECCION.provincia}). ` +
          'Umbrete es un municipio de la comarca del Aljarafe.',
      ],
    },
    {
      pregunta: '¿Dais clases en otros pueblos del Aljarafe?',
      respuesta: ['No. Todas las clases son en nuestra escuela de Umbrete, que es la única que tenemos.'],
    },
    {
      pregunta: '¿A cuánto estáis de mi pueblo?',
      respuesta: [distancias('aljarafe')],
    },
    {
      pregunta: '¿Desde qué edad pueden empezar los niños?',
      respuesta: [
        `Desde los 4 años, en Taekwondo infantil (${TKD_INF.edad}). A partir de los 13 años pasan al grupo de ` +
          `Taekwondo, y Kickboxing Light es ${KICK.edad}.`,
      ],
    },
    {
      pregunta: '¿Hay descuento si se apuntan varios hermanos?',
      respuesta: [
        'Sí. En taekwondo hay descuentos para familias, para hermanos o hermanas y por discapacidad. Te explicamos ' +
          `las condiciones en la escuela o por teléfono, en el ${TELEFONOS_TEXTO}.`,
      ],
    },
    {
      // Sin días ni horas (cambian con los turnos): remite a Horarios.
      pregunta: '¿A qué hora son las clases?',
      respuesta: [
        'Taekwondo, Kickboxing Light y Defensa personal femenina son por la tarde; Pilates Balance, por la mañana, y ' +
          'Acondicionamiento físico, por la tarde y el sábado por la mañana. ' +
          'Las horas de cada grupo están en ',
        HORARIOS,
        '.',
      ],
    },
    {
      pregunta: '¿Cómo pruebo una clase gratis?',
      respuesta: [
        `Pide tu clase gratis en la web o llámanos al ${TELEFONOS_TEXTO}. Solo tienes que traer ropa deportiva cómoda.`,
      ],
    },
  ],
  sevilla: [
    {
      pregunta: '¿Dónde está la escuela si vengo desde Sevilla?',
      respuesta: [
        `Cerca de Sevilla, en el centro del Aljarafe. Moi's Kim Do está en ${DIRECCION.calle}, ` +
          `${DIRECCION.codigoPostal} ${DIRECCION.localidad} (${DIRECCION.provincia}), en la comarca del Aljarafe.`,
      ],
    },
    {
      pregunta: '¿Cómo llego desde Sevilla?',
      respuesta: [
        `Busca nuestra dirección, ${DIRECCION.calle}, ${DIRECCION.localidad}, en Google Maps: te indica la ruta en ` +
          `coche o en transporte público. Si tienes dudas, llámanos al ${TELEFONOS_TEXTO}.`,
      ],
    },
    {
      pregunta: '¿A cuánto estáis de Sevilla?',
      respuesta: [distancias('sevilla')],
    },
    {
      pregunta: '¿Cuánto cuestan las clases?',
      respuesta: [
        `${PRECIOS} Son dos clases por semana (en Acondicionamiento físico, una o dos) y no hay permanencia.`,
      ],
    },
    {
      pregunta: '¿Puedo empezar de adulto sin experiencia?',
      respuesta: [
        'Sí. Las cinco disciplinas tienen grupos para adultos y no necesitas experiencia previa: empezamos desde ' +
          'cero y adaptamos la intensidad a tu nivel.',
      ],
    },
    {
      // Sin días ni horas (cambian con los turnos): remite a Horarios.
      pregunta: '¿Hay clases por la tarde, después del trabajo?',
      respuesta: [
        'Sí. Las clases son por la tarde, hasta última hora. Por la mañana solo hay Pilates Balance, entre semana, y ' +
          'Acondicionamiento físico, el sábado. Tienes las horas exactas en ',
        HORARIOS,
        '.',
      ],
    },
    {
      pregunta: '¿La primera clase es gratis?',
      respuesta: [
        'Sí. La primera clase es gratis para todos y sin compromiso. Solo tienes que traer ropa deportiva cómoda.',
      ],
    },
  ],
};
