/**
 * Cuándo la API da por igual un texto libre (`DatoFicha.texto` y `AlumnoSaludService.comparable`), sin Angular: vacío y
 * nulo son lo mismo, y no cuentan los espacios de los extremos ni el tipo de salto de línea.
 */
export const textoComparable = (valor: string | null | undefined): string | null =>
  valor?.trim().replace(/\r\n/g, '\n') || null;

export const mismoTexto = (a?: string | null, b?: string | null): boolean => textoComparable(a) === textoComparable(b);
