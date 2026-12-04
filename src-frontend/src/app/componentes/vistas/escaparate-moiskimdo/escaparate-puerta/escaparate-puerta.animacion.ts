/**
 * Cálculo de «La puerta»: del progreso del scroll p (0–1) al fotograma del paseo grabado (fachada → puerta → tatami) y
 * a los valores de cada capa de texto. Funciones puras, sin DOM: el componente mide, llama aquí, dibuja el fotograma en
 * el lienzo y pinta solo `transform` y `opacity`.
 */

/** Los dos juegos de fotogramas: apaisado (1600×900) y vertical (720×1280). */
export type JuegoFotogramas = 'escritorio' | 'movil';

/** Fotogramas de cada juego (`f-001.webp` … `f-0NN.webp`). */
export const FOTOGRAMAS: Readonly<Record<JuegoFotogramas, number>> = { escritorio: 90, movil: 80 };

/** Pantallas que usan el juego vertical (se decide una vez, al iniciar). */
export const CONSULTA_MOVIL = '(max-width: 767px), (orientation: portrait)';

/** Densidad de píxeles máxima del lienzo: por encima no se nota y cuesta memoria. */
const DENSIDAD_MAXIMA = 2;

/** Un fotograma ya descargado y decodificado, listo para `drawImage`. */
export interface FotogramaCargado {
  fuente: CanvasImageSource;
  ancho: number;
  alto: number;
}

/** Valores de cada capa para un progreso dado. */
export interface EstadoPuerta {
  /** «Pasa al tatami.»: se desvanece subiendo (px). */
  titular: { opacidad: number; desplazamiento: number };
  /** Velo oscuro sobre el fotograma para leer el titular: se va con él. */
  velo: { opacidad: number };
  /** «Baja para entrar ↓». */
  aviso: { opacidad: number };
  /** El nombre de la escuela y el lugar, al final. */
  nombre: { opacidad: number; escala: number };
}

const recortar = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** La curva `ease` de la maqueta: cúbica de entrada y salida. */
export function suavizar(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** Avance suavizado (0–1) de p dentro del tramo [a, b] (`seg` en la maqueta). */
export function tramo(p: number, a: number, b: number): number {
  return suavizar(recortar((p - a) / (b - a)));
}

/**
 * Progreso dentro del contenedor alto: 0 cuando su borde superior llega arriba, 1 cuando el escenario pegajoso
 * empieza a irse. Sin recorrido (sin secuencia el contenedor mide lo que el escenario) devuelve null.
 */
export function progresoPuerta(bordeSuperior: number, altoPuerta: number, altoEscenario: number): number | null {
  const recorrido = altoPuerta - altoEscenario;
  if (recorrido <= 0) {
    return null;
  }
  return recortar(-bordeSuperior / recorrido);
}

/** Los tramos de los textos (los de la maqueta). */
export function estadoPuerta(progreso: number): EstadoPuerta {
  const p = recortar(progreso);
  const titular = tramo(p, 0.05, 0.3);
  const nombre = tramo(p, 0.72, 0.9);
  return {
    titular: { opacidad: 1 - titular, desplazamiento: -24 * titular },
    velo: { opacidad: 1 - titular },
    aviso: { opacidad: 1 - tramo(p, 0, 0.15) },
    nombre: { opacidad: nombre, escala: 1.06 - 0.06 * nombre },
  };
}

/**
 * Fotograma (0 … total − 1) del progreso p: el paseo ocupa de 0,08 a 0,88; antes, la fachada; después, el tatami. Mapa
 * lineal, sin suavizar: el paseo grabado ya lleva su propio ritmo.
 */
export function indiceFotograma(p: number, total: number): number {
  if (total <= 1) {
    return 0;
  }
  return Math.round(recortar((p - 0.08) / (0.88 - 0.08)) * (total - 1));
}

/**
 * El fotograma cargado más cercano al pedido (a igual distancia, el de atrás, que es el que ya se ha visto), o null si
 * aún no hay ninguno.
 */
export function fotogramaCercano(pedido: number, cargados: readonly boolean[]): number | null {
  for (let d = 0; d < cargados.length; d++) {
    if (cargados[pedido - d]) {
      return pedido - d;
    }
    if (cargados[pedido + d]) {
      return pedido + d;
    }
  }
  return null;
}

/** Ruta del fotograma `indice` (desde 0) del juego: `…/escritorio/f-001.webp`. */
export function rutaFotograma(juego: JuegoFotogramas, indice: number): string {
  return `assets/media/escaparate/puerta/${juego}/f-${String(indice + 1).padStart(3, '0')}.webp`;
}

/** Tamaño en píxeles del lienzo para un escenario de ancho × alto en CSS, con la densidad limitada a 2. */
export function tamanoLienzo(ancho: number, alto: number, densidad: number): { ancho: number; alto: number } {
  const d = Math.min(densidad > 0 ? densidad : 1, DENSIDAD_MAXIMA);
  return { ancho: Math.round(ancho * d), alto: Math.round(alto * d) };
}

/** Dónde dibujar una imagen para que cubra el lienzo centrada (como `object-fit: cover`). */
export function encuadreCover(
  anchoLienzo: number,
  altoLienzo: number,
  anchoImagen: number,
  altoImagen: number
): { x: number; y: number; ancho: number; alto: number } {
  const escala = Math.max(anchoLienzo / anchoImagen, altoLienzo / altoImagen);
  const ancho = anchoImagen * escala;
  const alto = altoImagen * escala;
  return { x: (anchoLienzo - ancho) / 2, y: (altoLienzo - alto) / 2, ancho, alto };
}
