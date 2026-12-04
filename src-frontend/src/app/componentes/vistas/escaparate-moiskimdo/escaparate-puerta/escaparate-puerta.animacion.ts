/**
 * Cálculo de «La puerta» (maqueta «Tablón de club», pestaña 10): del progreso del scroll p (0–1) a los valores de cada
 * capa. Funciones puras, sin DOM: el componente mide, llama a `estadoPuerta` y pinta solo `transform` y `opacity`.
 */

/** Valores de cada capa para un progreso dado. */
export interface EstadoPuerta {
  /** Foto de la fachada: retrocede un poco, se acerca hasta la puerta naranja y se desvanece. */
  fachada: { escala: number; opacidad: number };
  /** Foto del interior: se asienta de 1,18 a 1. */
  interior: { escala: number };
  /** «Pasa al tatami.»: se desvanece subiendo (px). */
  titular: { opacidad: number; desplazamiento: number };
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
 * empieza a irse. Sin recorrido (con menos movimiento el contenedor mide lo que el escenario) devuelve null.
 */
export function progresoPuerta(bordeSuperior: number, altoPuerta: number, altoEscenario: number): number | null {
  const recorrido = altoPuerta - altoEscenario;
  if (recorrido <= 0) {
    return null;
  }
  return recortar(-bordeSuperior / recorrido);
}

/** Los mismos tramos que la maqueta. */
export function estadoPuerta(progreso: number): EstadoPuerta {
  const p = recortar(progreso);
  const escalaFachada = p < 0.08 ? 1 - 0.015 * tramo(p, 0, 0.08) : 0.985 + (14 - 0.985) * tramo(p, 0.08, 0.8);
  const titular = tramo(p, 0.05, 0.3);
  const nombre = tramo(p, 0.72, 0.9);
  return {
    fachada: { escala: escalaFachada, opacidad: 1 - tramo(p, 0.6, 0.8) },
    interior: { escala: 1.18 - 0.18 * tramo(p, 0.45, 1) },
    titular: { opacidad: 1 - titular, desplazamiento: -24 * titular },
    aviso: { opacidad: 1 - tramo(p, 0, 0.15) },
    nombre: { opacidad: nombre, escala: 1.06 - 0.06 * nombre },
  };
}
