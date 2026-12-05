/**
 * Regla de número del área de Moiskimdo (boceto fase3-bloque1, `esPlural`): plural solo desde 2 enteros. «media» y
 * «1 y media» van en singular («Te falta 1 y media», «Llevas 1 rallita y media»). Se aplica a todas las cifras del área.
 */
export function esPlural(enteros: number): boolean {
  return enteros >= 2;
}

/** Elige la forma según la regla de número del área (`plural` del boceto 1). */
export function segunNumero(enteros: number, singular: string, plural: string): string {
  return esPlural(enteros) ? plural : singular;
}

/**
 * Forma para una cuenta de cosas enteras que puede ser 0 (cifras de la clasificación del boceto 3: «0 días»,
 * «1 día», «4 días»). Con 0 el castellano pide plural; desde 1 manda la regla del área.
 */
export function segunCuenta(n: number, singular: string, plural: string): string {
  return n === 1 ? singular : plural;
}

/**
 * ¿Concordar en femenino? Solo con `FEMENINO` en la ficha (valor del API para el sexo/género del alumno); sin dato,
 * se trata como neutro (ver `segunGenero`).
 */
export function esFemenino(genero: string | null | undefined): boolean {
  return (genero ?? '').trim().toUpperCase() === 'FEMENINO';
}

/**
 * «Apto/Apta», «llegado/llegada»…: la forma según el género de la ficha. `FEMENINO` → femenino; `MASCULINO` →
 * masculino; sin género (o con otro valor) → `neutro`, y si no se da, masculino.
 */
export function segunGenero(
  genero: string | null | undefined,
  masculino: string,
  femenino: string,
  neutro?: string,
): string {
  if (esFemenino(genero)) return femenino;
  if ((genero ?? '').trim().toUpperCase() === 'MASCULINO') return masculino;
  return neutro ?? masculino;
}
