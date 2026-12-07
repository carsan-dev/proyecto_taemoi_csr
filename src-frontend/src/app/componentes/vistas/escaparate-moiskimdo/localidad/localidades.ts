import { tarifaDe } from '../tarifas/tarifas';
import { Calculo } from './horario-localidad';
import {
  ClaveLocalidad,
  EnlaceTexto,
  PREGUNTAS_LOCALIDAD,
  PreguntaLocalidad,
  TELEFONOS_TEXTO,
  TRAYECTOS_EN_COCHE,
  enumerar,
} from './preguntas-localidades';

export type { ClaveLocalidad, PreguntaLocalidad } from './preguntas-localidades';

/** Trozo que se calcula con los turnos del API (`horario-localidad.ts`). Opcional: si no se puede, se queda vacío. */
export interface TrozoCalculado {
  readonly calculo: Calculo;
  readonly opcional?: boolean;
}

/** Texto corrido de la página: texto llano, enlaces y, donde depende del horario, trozos calculados. */
export type TrozoPagina = string | EnlaceTexto | TrozoCalculado;
export type TextoPagina = readonly TrozoPagina[];

/** «Llegar y aparcar»: «En coche», «En autobús», «Aparcar». */
export interface FormaDeLlegar {
  readonly como: string;
  readonly texto: string;
}

/** El bloque propio de cada zona (familias de la comarca o primera visita desde la capital). */
export interface BloqueZona {
  readonly titulo: string;
  readonly sub?: string;
  /** Lista con marca (Aljarafe). */
  readonly razones?: readonly TextoPagina[];
  /** Pasos numerados (Sevilla). */
  readonly pasos?: readonly TextoPagina[];
  /** Nota final con su título; depende del horario: sin datos, no se pinta. */
  readonly nota: { readonly titulo: string; readonly texto: TextoPagina };
}

export interface Localidad {
  readonly clave: ClaveLocalidad;
  readonly ruta: string;
  readonly h1: string;
  readonly entrada: string;
  readonly dondeTitulo: string;
  readonly donde: readonly string[];
  readonly llegar: readonly FormaDeLlegar[];
  readonly clasesTitulo: string;
  readonly clasesSub: TextoPagina;
  readonly zona: BloqueZona;
  readonly preguntasTitulo: string;
  readonly preguntas: readonly PreguntaLocalidad[];
}

const enlace = (texto: string, ruta: string): EnlaceTexto => ({ texto, ruta });
const calculo = (c: Calculo, opcional = false): TrozoCalculado => (opcional ? { calculo: c, opcional } : { calculo: c });

const APARCAR: FormaDeLlegar = {
  como: 'Aparcar',
  texto: 'Se puede aparcar en la calle, en la misma Calle Parada de la Cigüeña o en las de alrededor.',
};

const SIN_PERMANENCIA = 'Sin permanencia: te das de baja cuando lo necesites.';

/**
 * Las dos páginas de localidad de la web de Moiskimdo (boceto aprobado «fase2-bloque2», reescrito para SEO local):
 * una sola plantilla (`EscaparateLocalidadComponent`) y estos datos. Cada página responde a una búsqueda distinta (la
 * comarca frente a la capital) y deja claro que la única escuela está en Umbrete. Los datos de zona los confirmó el
 * propietario el 05/12/2026. Precios y edades salen de `tarifas/tarifas.ts`; días y horas, del API de turnos.
 */
export const LOCALIDADES: Readonly<Record<ClaveLocalidad, Localidad>> = {
  aljarafe: {
    clave: 'aljarafe',
    ruta: '/aljarafe',
    h1: 'Clases de taekwondo y kickboxing en el Aljarafe',
    entrada:
      "Moi's Kim Do es una escuela de artes marciales en Umbrete, en el Aljarafe sevillano. Enseñamos taekwondo a " +
      'niños desde 4 años y a adultos, y damos Kickboxing Light, Pilates Balance, Defensa personal femenina y ' +
      'Acondicionamiento físico. La primera clase es gratis.',
    dondeTitulo: 'Dónde estamos: en Umbrete',
    donde: [
      'Tenemos una sola escuela y está en Umbrete. No damos clases en otros pueblos de la comarca.',
      `Nos tienes cerca si vives en ${enumerar(
        TRAYECTOS_EN_COCHE.filter((t) => t.cerca).map((t) => t.lugar),
        'o'
      )}.`,
    ],
    llegar: [
      {
        como: 'En coche',
        texto: 'Desde Benacazón o Espartinas, unos 10 minutos; desde Mairena del Aljarafe o Pilas, unos 20–25 minutos.',
      },
      APARCAR,
    ],
    clasesTitulo: 'Qué clases hay en Umbrete',
    clasesSub: [
      'Grupos por edad y nivel, con dos clases por semana en cada disciplina. Consulta los ',
      enlace('horarios de todos los grupos', '/horarios'),
      ' y los ',
      enlace('precios y descuentos', '/tarifas'),
      '.',
    ],
    zona: {
      titulo: 'Pensado para familias de la comarca',
      sub: 'Niños y adultos entrenan en la misma escuela, cada uno en el grupo de su edad.',
      razones: [
        [calculo('taekwondo-dias')],
        [`Grupos por edad: Taekwondo infantil de ${tarifaDe('tkd-inf').edad} y Taekwondo ${tarifaDe('tkd').edad}.`],
        ['Descuentos en taekwondo para familias, para hermanos o hermanas y por discapacidad.'],
        [SIN_PERMANENCIA],
      ],
      nota: {
        titulo: 'Por la mañana, Pilates Balance',
        texto: [
          'Entre semana es la única clase de mañana: ',
          calculo('pilates-unica-manana'),
          '. Si tienes las mañanas libres, ',
          enlace('conoce Pilates Balance', '/pilates'),
          '.',
        ],
      },
    },
    preguntasTitulo: 'Preguntas sobre las clases en el Aljarafe',
    preguntas: PREGUNTAS_LOCALIDAD.aljarafe,
  },
  sevilla: {
    clave: 'sevilla',
    ruta: '/sevilla',
    h1: 'Clases de taekwondo y kickboxing cerca de Sevilla',
    entrada:
      "Moi's Kim Do está cerca de Sevilla, en Umbrete, en el centro del Aljarafe. Enseñamos taekwondo a niños y " +
      'adultos, y damos Kickboxing Light, Pilates Balance, Defensa personal femenina y Acondicionamiento físico. La ' +
      'primera clase es gratis.',
    dondeTitulo: 'Cómo llegar a Umbrete desde Sevilla',
    donde: [
      'Umbrete está a unos 20 km al oeste de Sevilla capital, a unos 20 minutos en coche.',
      'Todas nuestras clases son en la escuela de Umbrete, en el centro del Aljarafe.',
    ],
    llegar: [
      { como: 'En coche', texto: 'Por la autovía A-49, dirección Huelva, salida de Umbrete.' },
      {
        como: 'En autobús',
        texto:
          'Línea M-168 del Consorcio de Transportes de Sevilla desde la estación de Plaza de Armas, en unos 45 minutos.',
      },
      APARCAR,
    ],
    clasesTitulo: 'Qué puedes entrenar y cuándo',
    clasesSub: [
      'Cada disciplina tiene dos clases por semana. Antes de venir, mira los ',
      enlace('horarios con plazas libres', '/horarios'),
      ' y los ',
      enlace('precios de cada clase', '/tarifas'),
      '.',
    ],
    zona: {
      titulo: 'Tu primera clase, si vienes desde Sevilla',
      pasos: [
        ['Elige día y hora en ', enlace('Horarios', '/horarios'), '.', calculo('dias-clases', true)],
        [`Pide tu clase gratis o llámanos al ${TELEFONOS_TEXTO}.`],
        ['Ven con ropa deportiva cómoda. Para empezar no necesitas material.'],
        [`Si te gusta, te apuntas. ${SIN_PERMANENCIA}`],
      ],
      nota: {
        titulo: 'Clases para adultos al final de la tarde',
        texto: [
          'Si sales tarde de trabajar, te encajan los últimos grupos: ',
          enlace('Kickboxing Light', '/kickboxing'),
          ', ',
          calculo('tramos-kickboxing'),
          '; ',
          enlace('Defensa personal femenina', '/defensa-personal-femenina'),
          ', ',
          calculo('tramos-defensa'),
          '.',
        ],
      },
    },
    preguntasTitulo: 'Preguntas si vienes desde Sevilla',
    preguntas: PREGUNTAS_LOCALIDAD.sevilla,
  },
};

export const ORDEN_LOCALIDADES: readonly ClaveLocalidad[] = ['aljarafe', 'sevilla'];

export function esClaveLocalidad(valor: unknown): valor is ClaveLocalidad {
  return typeof valor === 'string' && (ORDEN_LOCALIDADES as readonly string[]).includes(valor);
}
