import { ClaveDeporte } from '../deportes/deportes';

/** Precio al mes de una clase de la web de Moiskimdo. */
export interface Tarifa {
  /** Deporte de la web al que corresponde (`deportes/deportes.ts`). */
  readonly clave: ClaveDeporte;
  readonly nombre: string;
  readonly edad: string;
  readonly rasgos: string;
  /** Euros al mes. */
  readonly importe: number;
  /** «desde»: el precio depende del grupo. */
  readonly desde: boolean;
  readonly popular?: boolean;
}

/**
 * Precios de la página de tarifas de siempre (estáticos): ni uno nuevo. Fuente única de las cifras de la web: la
 * página de Tarifas y las de cada disciplina («Cuánto») los leen de aquí.
 */
export const TARIFAS: readonly Tarifa[] = [
  {
    clave: 'tkd-inf',
    nombre: 'Taekwondo infantil',
    edad: '4 a 12 años',
    rasgos: 'Grupos reducidos · Instructores certificados',
    importe: 30,
    desde: true,
    popular: true,
  },
  {
    clave: 'tkd',
    nombre: 'Taekwondo adulto',
    edad: 'desde 13 años',
    rasgos: 'Flexibilidad de horarios · Instructores certificados',
    importe: 32,
    desde: true,
  },
  {
    clave: 'kick',
    nombre: 'Kickboxing Light',
    edad: 'desde 12 años',
    rasgos: 'Flexibilidad de horarios · Entrenamiento personalizado',
    importe: 32,
    desde: false,
  },
  {
    clave: 'pilates',
    nombre: 'Pilates Balance',
    edad: 'adultos',
    rasgos: 'Flexibilidad de horarios · Entrenamiento personalizado',
    importe: 30,
    desde: true,
  },
  {
    clave: 'dpf',
    nombre: 'Defensa personal femenina',
    edad: 'adultas',
    rasgos: 'Flexibilidad de horarios · Entrenamiento personalizado',
    importe: 25,
    desde: false,
  },
];

/** Descuentos, tal como los dice la página de Tarifas. */
export const DESCUENTOS =
  'Para familias (padres o madres con hijos o hijas), hermanos o hermanas y discapacidad. Solo en taekwondo. A los hermanos de edad parecida procuramos ponerlos en la misma clase.';

/** Descuentos: el texto que los acompaña en Tarifas. */
export const DESCUENTOS_CONDICIONES = 'Te indicamos condiciones según disciplina y grupo.';

const POR_CLAVE = new Map(TARIFAS.map((t) => [t.clave, t]));

export function tarifaDe(clave: ClaveDeporte): Tarifa {
  return POR_CLAVE.get(clave)!;
}

/** «desde 30 €/mes» o «25 €/mes». */
export function precioTexto(tarifa: Tarifa): string {
  return `${tarifa.desde ? 'desde ' : ''}${tarifa.importe} €/mes`;
}
