import { RetoDiarioRankingGeneral } from '../../../../interfaces/reto-diario-ranking-general';
import { RetoDiarioRankingSemanal } from '../../../../interfaces/reto-diario-ranking-semanal';
import { segunCuenta, segunGenero, segunNumero } from './numero';

/**
 * Hoja «Clasificación» de la pantalla del reto (boceto fase3-bloque3, `pintarClasif`, `filaHTML`). Los puestos son los
 * de la API (`posicion`, densos: los empatados comparten número y medalla); NO se recalculan como hace `conPuestos` en
 * el script del boceto (decisión W-X: «empates con el puesto real»). Se ven 5 filas, como hoy.
 */

export type PeriodoClasificacion = 'semana' | 'general';
export type Medalla = 'oro' | 'plata' | 'bronce';

/** Filas que se ven de la clasificación. */
export const FILAS_CLASIFICACION = 5;

const MEDALLAS: Record<number, Medalla> = { 1: 'oro', 2: 'plata', 3: 'bronce' };

export interface FilaClasificacion {
  /** Puesto de la API; `null` con cifra 0 (quien no ha hecho nada sale en la lista, pero sin puesto ni medalla). */
  posicion: number | null;
  /** «14.º»; `null` sin puesto. */
  ordinal: string | null;
  /** Del 1.º al 3.º; desde el 4.º o sin puesto, `null` (se pinta el número, si hay). */
  medalla: Medalla | null;
  /** Texto oculto junto a la medalla: «1.º, oro.». */
  textoMedalla: string | null;
  alias: string;
  /** Días con el reto hecho esta semana o mejor racha. */
  cifra: number;
  /** «día» o «días» tras la cifra («0 días», «1 día», «4 días»). */
  unidad: string;
  /** La fila del alumno elegido (`.mia`, con la etiqueta «Tú» o su nombre). */
  esPropia: boolean;
}

export interface VistaClasificacion {
  /** Pestaña a la que pertenece la vista (para el texto del vacío). */
  periodo: PeriodoClasificacion;
  /** `p.que-cuenta`. */
  queCuenta: string;
  filas: FilaClasificacion[];
  /** Nadie con días: se pinta el vacío («Aún nadie ha hecho el reto esta semana.»). */
  vacia: boolean;
  /** Fila propia cuando no está entre las 5 (`.mi-puesto`), con su título («Tu puesto: 14.º» / «Puesto de Hugo: 14.º»). */
  propiaFuera: FilaClasificacion | null;
  tituloPropiaFuera: string | null;
  /** «¡Vas el primero!» / «Te faltan 2 días de racha para pasar al siguiente.»; `null` si no hay nada que decir. */
  animo: string | null;
  /** «Viendo los 5 primeros de 38»; `null` si se ven todos. */
  contador: string | null;
}

export interface QuienMira {
  /** Cuenta de familia («Hugo») o cuenta propia («Tú»). */
  esFamilia: boolean;
  /** Nombre del alumno elegido. */
  nombreAlumno: string;
  /** Sexo/género del alumno (`FEMENINO` → «la primera»). */
  genero?: string | null;
}

export function ordinal(posicion: number): string {
  return `${posicion}.º`;
}

/** Etiqueta de la fila propia: «Tú» en cuenta propia; el nombre del alumno en cuenta de familia. */
export function etiquetaPropia(quien: QuienMira): string {
  return quien.esFamilia ? quien.nombreAlumno : 'Tú';
}

function fila(posicionApi: number, alias: string, cifra: number, esPropia: boolean): FilaClasificacion {
  // Los puestos y las medallas son solo de quienes tienen más de 0.
  const posicion = cifra > 0 ? posicionApi : null;
  const medalla = posicion === null ? null : (MEDALLAS[posicion] ?? null);
  return {
    posicion,
    ordinal: posicion === null ? null : ordinal(posicion),
    medalla,
    textoMedalla: medalla && posicion !== null ? `${ordinal(posicion)}, ${medalla}.` : null,
    alias,
    cifra,
    unidad: segunCuenta(cifra, 'día', 'días'),
    esPropia,
  };
}

export function vistaClasificacion(
  datos: RetoDiarioRankingSemanal | RetoDiarioRankingGeneral,
  periodo: PeriodoClasificacion,
  quien: QuienMira
): VistaClasificacion {
  const general = periodo === 'general';
  const cifraDe = (item: { diasCompletados?: number; mejorRacha?: number }): number =>
    Number((general ? item.mejorRacha : item.diasCompletados) ?? 0);

  const top = (datos.top ?? []) as Array<{
    posicion: number;
    alias: string;
    diasCompletados?: number;
    mejorRacha?: number;
    esUsuarioActual: boolean;
  }>;
  const filas = top.slice(0, FILAS_CLASIFICACION).map((t) => fila(t.posicion, t.alias, cifraDe(t), !!t.esUsuarioActual));
  const mi = datos.miPosicion as
    | { posicion: number; alias: string; diasCompletados?: number; mejorRacha?: number; diasParaSuperarSiguiente: number | null }
    | null;

  const propiaEnTop = filas.find((f) => f.esPropia) ?? null;
  const propiaFuera = !propiaEnTop && mi ? fila(mi.posicion, mi.alias, cifraDe(mi), true) : null;
  const propia = propiaEnTop ?? propiaFuera;

  const vacia = filas.length === 0 || filas.every((f) => f.cifra === 0);

  let animo: string | null = null;
  if (vacia) {
    animo = null;
  } else if (propia && propia.posicion === 1) {
    // Con 0 la fila propia no tiene puesto: no hay «¡Vas…!».
    animo = segunGenero(quien.genero, '¡Vas el primero!', '¡Vas la primera!', '¡Vas en cabeza!');
  } else if (propia && mi?.diasParaSuperarSiguiente && mi.diasParaSuperarSiguiente > 0) {
    const n = mi.diasParaSuperarSiguiente;
    animo = `${segunNumero(n, 'Te falta', 'Te faltan')} ${n} ${segunNumero(n, 'día', 'días')}${general ? ' de racha' : ''} para pasar al siguiente.`;
  }

  const total = Number(datos.totalParticipantes ?? 0);
  return {
    periodo,
    queCuenta: general ? 'La racha más larga de cada uno.' : 'Días con el reto hecho, de lunes a domingo.',
    filas,
    vacia,
    propiaFuera,
    tituloPropiaFuera: propiaFuera && propiaFuera.ordinal !== null
      ? quien.esFamilia
        ? `Puesto de ${quien.nombreAlumno}: ${propiaFuera.ordinal}`
        : `Tu puesto: ${propiaFuera.ordinal}`
      : null,
    animo,
    contador: !vacia && total > filas.length ? `Viendo los ${filas.length} primeros de ${total}` : null,
  };
}
