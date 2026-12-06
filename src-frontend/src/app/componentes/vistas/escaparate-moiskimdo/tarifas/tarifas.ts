import type { ClaveDeporte } from '../deportes/deportes';

/**
 * Caso de una tarifa con variantes (Acondicionamiento físico): `ya-entrena` si ya entrenas otro deporte en la escuela
 * (taekwondo, kickboxing o defensa personal femenina); `solo-esta` si vienes solo a esta clase.
 */
export type CasoTarifa = 'ya-entrena' | 'solo-esta';

/** Días por semana de una variante. */
export type DiasTarifa = 1 | 2;

/** Una cifra de una tarifa con variantes: el precio al mes de un caso y unos días por semana. */
export interface VarianteTarifa {
  readonly caso: CasoTarifa;
  readonly dias: DiasTarifa;
  /** Euros al mes. */
  readonly importe: number;
}

/** Precio al mes de una clase de la web de Moiskimdo. */
export interface Tarifa {
  /** Deporte de la web al que corresponde (`deportes/deportes.ts`). */
  readonly clave: ClaveDeporte;
  readonly nombre: string;
  readonly edad: string;
  readonly rasgos: string;
  /** Euros al mes. Con variantes, la más barata (el «desde»). */
  readonly importe: number;
  /** «desde»: el precio depende del grupo (o de la variante). */
  readonly desde: boolean;
  /** Rótulo opcional junto al nombre en la página de Tarifas («Más popular», «Recién llegado»). */
  readonly etiqueta?: string;
  /** Cifras por caso y días por semana; solo las clases que las tienen (Acondicionamiento físico). */
  readonly variantes?: readonly VarianteTarifa[];
}

/** Acondicionamiento físico: las cuatro cifras (caso × días), de las que sale todo lo demás. */
const VARIANTES_ACONDICIONAMIENTO: readonly VarianteTarifa[] = [
  { caso: 'ya-entrena', dias: 1, importe: 20 },
  { caso: 'ya-entrena', dias: 2, importe: 30 },
  { caso: 'solo-esta', dias: 1, importe: 25 },
  { caso: 'solo-esta', dias: 2, importe: 40 },
];

/**
 * Precios de la web (estáticos). Fuente única de las cifras: la página de Tarifas, las de cada disciplina («Cuánto»,
 * «También ofrecemos»), el precio corto de cada deporte (`deportes.ts`) y las preguntas que dicen precios los leen de
 * aquí.
 */
export const TARIFAS: readonly Tarifa[] = [
  {
    clave: 'tkd-inf',
    nombre: 'Taekwondo infantil',
    edad: '4 a 12 años',
    rasgos: 'Grupos reducidos · Instructores certificados',
    importe: 30,
    desde: true,
    etiqueta: 'Más popular',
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
    edad: 'personas adultas',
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
  {
    clave: 'acondicionamiento',
    nombre: 'Acondicionamiento físico',
    edad: 'todas las edades',
    // Con variantes, la página de Tarifas compone la línea con las cuatro cifras (ver `escaparate-tarifas`).
    rasgos: '',
    importe: Math.min(...VARIANTES_ACONDICIONAMIENTO.map((v) => v.importe)),
    desde: true,
    variantes: VARIANTES_ACONDICIONAMIENTO,
    etiqueta: 'Recién llegado',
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

/** Euros al mes de una variante. Si la tarifa no la tiene, lanza: una cifra de dinero nunca se inventa. */
export function importeVariante(tarifa: Tarifa, caso: CasoTarifa, dias: DiasTarifa): number {
  const variante = tarifa.variantes?.find((v) => v.caso === caso && v.dias === dias);
  if (!variante) {
    throw new Error(`La tarifa ${tarifa.clave} no tiene la variante ${caso} de ${dias} días.`);
  }
  return variante.importe;
}
