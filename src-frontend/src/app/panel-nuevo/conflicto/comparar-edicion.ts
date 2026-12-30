/**
 * Reglas de la edición simultánea (pieza 5), sin Angular. Son el espejo de `DatoEditado` de la API: un dato está en
 * conflicto si lo cambié yo, lo cambió la otra persona y no coinciden. Todo lo que no toqué lleva siempre el valor que
 * hay ahora, nunca el que leí.
 */

/** Un dato de la pantalla: un campo, o varios que solo tienen sentido juntos (un bloque). */
export interface DatoEdicion<T> {
  readonly clave: string;
  readonly campos: readonly (keyof T & string)[];
  /**
   * Cuándo dos lecturas del dato valen lo mismo. Sin ella, campo a campo: nulo, ausente y vacío son iguales, y lo demás
   * se compara por valor. Es obligatoria si algún campo es una lista o un objeto.
   */
  readonly iguales?: (a: T, b: T) => boolean;
}

export interface ComparacionEdicion {
  /** Lo cambiaron las dos personas y no coinciden: hay que preguntar. */
  readonly conflictos: readonly string[];
  /** Lo cambié yo, la otra persona no, y aún no está guardado. */
  readonly mios: readonly string[];
}

export type Eleccion = 'mio' | 'ahora';
/** Qué se guarda de cada dato en conflicto, por su clave. */
export type Elecciones = Readonly<Record<string, Eleccion>>;

export interface Reenvio<T> {
  readonly valores: T;
  /** Falso si no hay nada que enviar: los valores son los que hay ahora. */
  readonly cambia: boolean;
}

/** Lo que se editaba ya no está en la lectura (una tarifa quitada): no se reenvía nada, ni siquiera el resto. */
export class DatoAusenteError extends Error {
  constructor(readonly clave: string) {
    super(`El dato «${clave}» no está en la lectura.`);
    this.name = 'DatoAusenteError';
  }
}

/** Compara lo que leí, lo que quiero guardar y lo que hay ahora. */
export function compararEdicion<T extends object>(
  leido: T,
  mio: T,
  ahora: T,
  datos: readonly DatoEdicion<T>[]
): ComparacionEdicion {
  const conflictos: string[] = [];
  const mios: string[] = [];
  for (const dato of datos) {
    exigirCampos(dato, leido, mio, ahora);
    const iguales = dato.iguales ?? ((a: T, b: T) => dato.campos.every((campo) => mismoValor(a[campo], b[campo])));
    if (iguales(leido, mio) || iguales(ahora, mio)) {
      continue;
    }
    (iguales(ahora, leido) ? mios : conflictos).push(dato.clave);
  }
  return { conflictos, mios };
}

/**
 * Los valores que se envían: lo que hay ahora, con lo que cambié yo sin conflicto y con lo mío en los datos donde lo
 * elegí. Lanza si falta alguna elección: nunca se decide por la persona.
 */
export function armarReenvio<T extends object>(
  mio: T,
  ahora: T,
  datos: readonly DatoEdicion<T>[],
  comparacion: ComparacionEdicion,
  elegidos: Elecciones
): Reenvio<T> {
  const sinElegir = comparacion.conflictos.filter((clave) => elegidos[clave] !== 'mio' && elegidos[clave] !== 'ahora');
  if (sinElegir.length > 0) {
    throw new Error(`Falta elegir qué se guarda en: ${sinElegir.join(', ')}.`);
  }
  const propios = new Set([...comparacion.mios, ...comparacion.conflictos.filter((clave) => elegidos[clave] === 'mio')]);
  const valores = { ...ahora };
  for (const dato of datos) {
    if (propios.has(dato.clave)) {
      for (const campo of dato.campos) {
        valores[campo] = mio[campo];
      }
    }
  }
  return { valores, cambia: propios.size > 0 };
}

/**
 * Dos precios son el mismo si valen lo mismo, se escriban como se escriban (30, '30.00', '30,00'). Sin precio (nulo o
 * vacío) no es cero. Un texto que no es un número lanza: no se puede afirmar nada de él.
 */
export function mismoPrecio(a: number | string | null | undefined, b: number | string | null | undefined): boolean {
  return numeroDePrecio(a) === numeroDePrecio(b);
}

/** ¿Es el 409 de la API que dice que otra persona cambió lo mismo? Otros 409 (nombre repetido…) no lo son. */
export function esConflictoDeEdicion(error: unknown): boolean {
  const respuesta = error as { status?: unknown; error?: { codigo?: unknown } | null } | null | undefined;
  return respuesta?.status === 409 && respuesta.error?.codigo === 'EDICION_SIMULTANEA';
}

function exigirCampos<T extends object>(dato: DatoEdicion<T>, ...lecturas: T[]): void {
  if (lecturas.some((lectura) => dato.campos.some((campo) => !(campo in lectura)))) {
    throw new DatoAusenteError(dato.clave);
  }
}

function mismoValor(a: unknown, b: unknown): boolean {
  const x = a === undefined || a === '' ? null : a;
  const y = b === undefined || b === '' ? null : b;
  if ((typeof x === 'object' && x !== null) || (typeof y === 'object' && y !== null)) {
    // Dos lecturas de la misma lista son objetos distintos: compararlos por referencia daría por cambiado lo que no lo está.
    throw new TypeError('Un dato con listas u objetos necesita su propia igualdad.');
  }
  return x === y;
}

function numeroDePrecio(valor: number | string | null | undefined): number | null {
  if (valor === null || valor === undefined || (typeof valor === 'string' && valor.trim() === '')) {
    return null;
  }
  const numero = typeof valor === 'number' ? valor : Number(valor.trim().replace(',', '.'));
  if (!Number.isFinite(numero)) {
    throw new RangeError('El precio no es un número.');
  }
  return numero;
}
