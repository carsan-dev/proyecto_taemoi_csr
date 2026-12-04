/**
 * Cálculo de «La puerta»: del progreso del scroll p (0–1) a lo que hace cada capa. La fachada se acerca hacia el hueco de
 * la puerta hasta que el hueco llena la pantalla, se entra en lo oscuro y aparece el tatami. Funciones puras, sin DOM: el
 * componente mide, llama aquí y pinta solo `transform` y `opacity`.
 */

/** Las dos fotos de cada escena: apaisada (16:9) y vertical (9:16). */
export type Encuadre = 'escritorio' | 'movil';

/** Pantallas que usan las fotos verticales: la misma consulta que el `media` de los `<source>`. */
export const CONSULTA_MOVIL = '(max-width: 767px), (orientation: portrait)';

/** Proporción (ancho / alto) de las fotos de la fachada. */
export const ASPECTO_FACHADA: Readonly<Record<Encuadre, number>> = { escritorio: 16 / 9, movil: 9 / 16 };

/** Un rectángulo en fracciones (0–1) de la imagen: centro, ancho y alto. */
export interface HuecoRelativo {
  cx: number;
  cy: number;
  ancho: number;
  alto: number;
}

/** El mismo rectángulo en píxeles CSS del escenario. */
export interface HuecoPantalla {
  cx: number;
  cy: number;
  ancho: number;
  alto: number;
}

/**
 * La hoja pequeña de la puerta (la que se cruza a pie), medida en cada foto de la fachada (`fachada-escritorio-*.webp`,
 * `fachada-movil-*.webp`). Si cambian las fotos, hay que volver a medirla.
 */
export const HUECO: Readonly<Record<Encuadre, HuecoRelativo>> = {
  escritorio: { cx: 0.584, cy: 0.594, ancho: 0.1, alto: 0.465 },
  movil: { cx: 0.634, cy: 0.486, ancho: 0.16, alto: 0.233 },
};

/** Margen de la escala final: el hueco sobra un 5 % por cada lado para que no asome el marco. */
export const MARGEN_HUECO = 1.05;

/** Valores de cada capa para un progreso dado. */
export interface EstadoPuerta {
  /** «Pasa al tatami.»: se desvanece subiendo (px). */
  titular: { opacidad: number; desplazamiento: number };
  /** «Baja para entrar ↓». */
  aviso: { opacidad: number };
  /** Maki: se va bajando (px). */
  maki: { opacidad: number; desplazamiento: number };
  /** Avance (0–1, ya con su curva) del acercamiento de la fachada hacia el hueco. */
  acercamiento: number;
  /** La fachada se quita (detrás del velo opaco) al entrar. */
  fachada: { opacidad: number };
  /** Velo negro: sube al llegar al hueco y baja al aparecer el tatami. */
  velo: { opacidad: number };
  /** La foto del tatami. */
  interior: { opacidad: number; escala: number };
  /** El nombre de la escuela y el lugar, al final. */
  nombre: { opacidad: number; escala: number };
}

const recortar = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Cúbica de entrada y salida. */
export function suavizar(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** Avance suavizado (0–1) de p dentro del tramo [a, b]. */
export function tramo(p: number, a: number, b: number): number {
  return suavizar(recortar((p - a) / (b - a)));
}

/** Avance de p en [a, b] con curva de entrada suave (cuadrática): empieza despacio y acelera al llegar. */
export function tramoEntrada(p: number, a: number, b: number): number {
  const t = recortar((p - a) / (b - a));
  return t * t;
}

/**
 * Progreso dentro del contenedor alto: 0 cuando su borde superior llega arriba, 1 cuando el escenario pegajoso
 * empieza a irse. Sin recorrido (con menos movimiento el contenedor mide lo que el escenario) devuelve null.
 */
export function progresoPuerta(bordeSuperior: number, altoPuerta: number, altoEscenario: number): number | null {
  const recorrido = altoPuerta - altoEscenario;
  if (recorrido <= 0) {
    return null;
  }
  return recortar(-bordeSuperior / recorrido);
}

/** Los tramos de cada capa. `|| 0` evita los −0 al multiplicar. */
export function estadoPuerta(progreso: number): EstadoPuerta {
  const p = recortar(progreso);
  const salida = tramo(p, 0, 0.15);
  const interior = tramo(p, 0.7, 1);
  const nombre = tramo(p, 0.82, 1);
  return {
    titular: { opacidad: 1 - salida, desplazamiento: -24 * salida || 0 },
    aviso: { opacidad: 1 - salida },
    maki: { opacidad: 1 - salida, desplazamiento: 48 * salida },
    acercamiento: tramoEntrada(p, 0.05, 0.75),
    fachada: { opacidad: p < 0.8 ? 1 : 0 },
    velo: { opacidad: tramo(p, 0.55, 0.8) * (1 - tramo(p, 0.8, 1)) },
    interior: { opacidad: interior, escala: 1 + 0.15 * (1 - interior) },
    nombre: { opacidad: nombre, escala: 1 + 0.06 * (1 - nombre) },
  };
}

/** Dónde cae el hueco en un escenario de ancho × alto con la foto en `object-fit: cover` centrada. */
export function huecoEnPantalla(ancho: number, alto: number, aspecto: number, hueco: HuecoRelativo): HuecoPantalla {
  const anchoImagen = ancho / alto > aspecto ? ancho : alto * aspecto;
  const altoImagen = anchoImagen / aspecto;
  const x = (ancho - anchoImagen) / 2;
  const y = (alto - altoImagen) / 2;
  return {
    cx: x + hueco.cx * anchoImagen,
    cy: y + hueco.cy * altoImagen,
    ancho: hueco.ancho * anchoImagen,
    alto: hueco.alto * altoImagen,
  };
}

/** Escala con la que el hueco, centrado, cubre la pantalla con margen. Sin medidas, 1. */
export function escalaFinal(anchoHueco: number, altoHueco: number, ancho: number, alto: number): number {
  if (!(anchoHueco > 0 && altoHueco > 0 && ancho > 0 && alto > 0)) {
    return 1;
  }
  return Math.max(ancho / anchoHueco, alto / altoHueco) * MARGEN_HUECO;
}

/**
 * Transformación de la fachada (origen arriba a la izquierda) para un avance `a` (0–1) del acercamiento: la escala
 * crece de forma geométrica (a ritmo de cámara: cada tramo igual amplía lo mismo) hasta `escalaFinal`, y el centro del
 * hueco se desplaza hasta el centro de la pantalla, donde acaba cubriéndola.
 */
export function acercamientoFachada(
  a: number,
  hueco: HuecoPantalla,
  ancho: number,
  alto: number
): { x: number; y: number; escala: number } {
  const t = recortar(a);
  const escala = Math.pow(escalaFinal(hueco.ancho, hueco.alto, ancho, alto), t);
  const centroX = hueco.cx + (ancho / 2 - hueco.cx) * t;
  const centroY = hueco.cy + (alto / 2 - hueco.cy) * t;
  return { x: centroX - hueco.cx * escala, y: centroY - hueco.cy * escala, escala };
}

/**
 * Constante de tiempo (ms) de la inercia: el progreso pintado recorre el 63 % de lo que le falta en este tiempo. Con
 * 100 ms un salto de rueda se asienta en unos 400 ms, sin sentirse retrasado.
 */
export const TAU_INERCIA_MS = 100;

/** Por debajo de esta distancia al objetivo, la inercia se da por asentada y el bucle se para. */
export const UMBRAL_INERCIA = 0.0005;

/**
 * Un paso de la inercia: el valor pintado persigue al objetivo con un suavizado exponencial que no depende de la tasa
 * de refresco (dos pasos de dt/2 llevan al mismo sitio que uno de dt) y nunca se pasa del objetivo.
 */
export function pasoInercia(actual: number, objetivo: number, dt: number, tau = TAU_INERCIA_MS): number {
  if (!(dt > 0)) {
    return actual;
  }
  return actual + (objetivo - actual) * (1 - Math.exp(-dt / tau));
}
