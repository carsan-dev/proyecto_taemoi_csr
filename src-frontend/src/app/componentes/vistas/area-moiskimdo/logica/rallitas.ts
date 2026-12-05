import { segunGenero, segunNumero } from './numero';

/**
 * Textos de las rallitas, del tiempo en el grado y de la racha del área (boceto fase3-bloque1, `textoLlevas`,
 * `textoAnimo`, `textoTiempo`, `textoRacha`). Hablan al alumno en segunda persona («Te falta…»); los del panel
 * (`panel-nuevo/cinturon/rallas-textos.ts`) son otros, en tercera persona.
 *
 * Hoy el API no da a la familia `mediasRallas`, `aplicaRallas` ni los meses que faltan (decisión 513 j, huecos H4 y
 * H5): todas las entradas son opcionales y, sin dato, las funciones devuelven `null` («no se pinta»), nunca un texto
 * inventado.
 */

/** Medias rallitas que completan el cinturón: 5 rallitas enteras. */
export const MEDIAS_COMPLETAS = 10;

/** Estado de cada una de las 5 rallitas de la fila (`span.rallita` llena, media o vacía discontinua). */
export type PiezaRallita = 'llena' | 'media' | 'vacia';

/** Lo que hace falta de la inscripción en un deporte (`AlumnoDeporteDTO`) para saber si hay rallitas. */
export interface DatosRallas {
  grado?: string | null;
  mediasRallas?: number | null;
  aplicaRallas?: boolean | null;
}

/** Rayas doradas de un grado PUM o DAN (`NEGRO_1_DAN` → 1); 0 en el resto. Regla `franjasDoradas` del boceto. */
export function franjasDoradas(codigoGrado: string | null | undefined): number {
  const m = /_(\d+)_(PUM|DAN)$/.exec(codigoGrado ?? '');
  return m ? Number(m[1]) : 0;
}

/**
 * Medias rallitas que se pintan, de 0 a 10; `null` si no hay fila de rallitas: la disciplina no las usa
 * (`aplicaRallas` distinto de `true`, también si no llega), el grado es PUM/DAN o el dato no llega.
 */
export function mediasVisibles(datos: DatosRallas | null | undefined): number | null {
  if (!datos || datos.aplicaRallas !== true || franjasDoradas(datos.grado) > 0) return null;
  const medias = datos.mediasRallas;
  if (medias === null || medias === undefined || !Number.isFinite(medias)) return null;
  return Math.min(MEDIAS_COMPLETAS, Math.max(0, Math.trunc(medias)));
}

/** Las 5 piezas de la fila de rallitas (boceto: `resto >= 2` llena, `resto === 1` media). */
export function piezasRallitas(medias: number): PiezaRallita[] {
  return Array.from({ length: 5 }, (_, k) => {
    const resto = medias - 2 * k;
    return resto >= 2 ? 'llena' : resto === 1 ? 'media' : 'vacia';
  });
}

/** Medias rallitas en palabras: «media», «1», «1 y media», «2 y media»… */
function cantidad(medias: number): string {
  return medias === 1 ? 'media' : `${medias >> 1}${medias & 1 ? ' y media' : ''}`;
}

/** «Llevas media rallita de 5», «Llevas 1 rallita y media de 5», «Llevas 3 rallitas de 5». No sale con 0 ni sin dato. */
export function textoLlevas(medias: number | null | undefined): string | null {
  if (medias === null || medias === undefined || medias <= 0) return null;
  if (medias === 1) return 'Llevas media rallita de 5';
  const enteras = medias >> 1;
  return `Llevas ${enteras} ${segunNumero(enteras, 'rallita', 'rallitas')}${medias & 1 ? ' y media' : ''} de 5`;
}

/**
 * Frase de ánimo (`p.animo`, a mano): «Aún no tienes rallitas. Las primeras llegan pronto.», «Te falta media para estar
 * listo para el examen.», «Te faltan 2 y media…», «¡Las tienes todas! Ya estás lista.». `null` sin dato.
 */
export function textoAnimoRallitas(medias: number | null | undefined, genero: string | null | undefined): string | null {
  if (medias === null || medias === undefined) return null;
  if (medias <= 0) return 'Aún no tienes rallitas. Las primeras llegan pronto.';
  if (medias >= MEDIAS_COMPLETAS) {
    return segunGenero(
      genero,
      '¡Las tienes todas! Ya estás listo.',
      '¡Las tienes todas! Ya estás lista.',
      '¡Las tienes todas! Ya puedes examinarte.',
    );
  }
  const resto = MEDIAS_COMPLETAS - medias;
  const falta = `${segunNumero(resto >> 1, 'Te falta', 'Te faltan')} ${cantidad(resto)}`;
  return segunGenero(
    genero,
    `${falta} para estar listo para el examen.`,
    `${falta} para estar lista para el examen.`,
    `${falta} para poder examinarte.`,
  );
}

/** Indicador «Tiempo en el grado: …». `cumplido` elige el icono (hecho o reloj). */
export interface TiempoEnGrado {
  texto: string;
  cumplido: boolean;
}

/**
 * «cumplido», «te falta 1 mes», «te faltan 2 meses» (lo que va en negrita tras «Tiempo en el grado:»). `null` si no
 * llegan los meses que faltan (hueco H5): entonces no se pinta el indicador.
 */
export function tiempoEnGrado(mesesQueFaltan: number | null | undefined): TiempoEnGrado | null {
  if (mesesQueFaltan === null || mesesQueFaltan === undefined || !Number.isFinite(mesesQueFaltan)) return null;
  if (mesesQueFaltan <= 0) return { texto: 'cumplido', cumplido: true };
  const m = Math.ceil(mesesQueFaltan);
  return {
    texto: `${segunNumero(m, 'te falta', 'te faltan')} ${m} ${segunNumero(m, 'mes', 'meses')}`,
    cumplido: false,
  };
}

/** «Llevas 1 día seguido», «Llevas 5 días seguidos». Con 0 (o sin dato) no sale nada. */
export function textoRacha(racha: number | null | undefined): string | null {
  if (racha === null || racha === undefined || !Number.isFinite(racha) || racha <= 0) return null;
  const r = Math.floor(racha);
  return `Llevas ${r} ${segunNumero(r, 'día seguido', 'días seguidos')}`;
}
