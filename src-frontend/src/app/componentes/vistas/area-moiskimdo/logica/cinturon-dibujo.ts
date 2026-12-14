import { franjasDoradas, MEDIAS_COMPLETAS } from './rallitas';

/**
 * Cinturón dibujado del área (boceto fase3-bloque1, `cinturonSVG`; el bloque 4 lo copia literal): banda en dos mitades
 * (color 2 arriba, color 1 abajo), nudo encima y dos puntas colgando. Rallas negras desde la punta derecha de la banda
 * (media rallita = mitad de abajo), con halo blanco si el color de debajo contrasta poco con el negro. En PUM y DAN,
 * una raya dorada por número con la forma de una ralla entera y ninguna ralla. Decorativo: el texto lo dicen el grado y
 * las rallitas.
 *
 * Aquí solo está la geometría: una lista ordenada de elementos SVG (el orden es el de pintado). El componente que lo
 * pinta no es de este fichero; `marcadoCinturon` da el mismo marcado que el boceto (sirve para comprobarlo).
 */

/** Color de un grado sin color en el catálogo: el gris de `coloresGrado` (`features/catalogo/catalogo-reglas.ts`). */
export const COLOR_SIN_DATO = '#CCCCCC';
const BORDE = { stroke: 'rgba(18,18,18,0.55)', 'stroke-width': '1.5', 'stroke-linejoin': 'round' } as const;
export const DORADO = '#D9A12A';

export const VIEWBOX_CINTURON = '0 0 340 128';

export interface EntradaCinturon {
  /** Color base (mitad de abajo) del grado en el catálogo (`CatalogoGrado.color1`). */
  color1: string | null | undefined;
  /** Mitad de arriba (`CatalogoGrado.color2`); sin él, cinturón de un solo color. */
  color2?: string | null;
  /** Código del grado: decide las rayas doradas de PUM/DAN. */
  codigoGrado: string | null | undefined;
  /** Medias rallitas a pintar (0-10) o `null` sin rallitas (ver `mediasVisibles`). */
  medias: number | null;
}

export interface ElementoCinturon {
  etiqueta: 'rect' | 'polygon' | 'path';
  /** Atributos SVG en el orden en que los escribe el boceto. */
  atributos: Readonly<Record<string, string | number>>;
}

type Punto = readonly [number, number];

/** ¿Contrasta el color menos de 3:1 con el negro? Entonces la ralla lleva halo blanco (`necesitaHalo` del boceto). */
export function necesitaHalo(hex: string): boolean {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4]
    .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (l + 0.05) / 0.05 < 3;
}

const rect = (atributos: Record<string, string | number>): ElementoCinturon => ({ etiqueta: 'rect', atributos });
const puntos = (pts: readonly Punto[]): string => pts.map((q) => q.join(',')).join(' ');

/** Elementos del cinturón, en orden de pintado. */
export function dibujoCinturon(entrada: EntradaCinturon): ElementoCinturon[] {
  const c1 = entrada.color1 || COLOR_SIN_DATO;
  const c2 = entrada.color2 || c1;
  const y = 16;
  const alto = 36;
  const mitad = alto / 2;
  const x1 = 6;
  const x2 = 334;
  const s: ElementoCinturon[] = [];

  // Puntas: cada una en dos tiras, color 2 a la izquierda y color 1 a la derecha, como las mitades de la banda.
  const punta = (a: Punto, b: Punto, c: Punto, d: Punto): void => {
    const m1: Punto = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const m2: Punto = [(d[0] + c[0]) / 2, (d[1] + c[1]) / 2];
    s.push({ etiqueta: 'polygon', atributos: { points: puntos([a, m1, m2, d]), fill: c2 } });
    s.push({ etiqueta: 'polygon', atributos: { points: puntos([m1, b, c, m2]), fill: c1 } });
    s.push({ etiqueta: 'polygon', atributos: { points: puntos([a, b, c, d]), fill: 'none', ...BORDE } });
  };
  punta([66, 50], [96, 50], [74, 124], [44, 118]);
  punta([84, 50], [114, 50], [140, 118], [110, 124]);

  // Banda.
  s.push(rect({ x: x1, y, width: x2 - x1, height: mitad, fill: c2 }));
  s.push(rect({ x: x1, y: y + mitad, width: x2 - x1, height: mitad, fill: c1 }));

  // Rallas o rayas doradas en la punta derecha.
  const ancho = 11;
  const paso = 19;
  const x0 = x2 - 10 - ancho;
  const doradas = franjasDoradas(entrada.codigoGrado);
  for (let k = 0; k < doradas; k++) {
    s.push(rect({ x: x0 - paso * k, y, width: ancho, height: alto, fill: DORADO }));
  }
  if (!doradas && entrada.medias !== null) {
    const n = Math.min(MEDIAS_COMPLETAS, Math.max(0, entrada.medias));
    const halo = (x: number, yy: number, h: number, color: string): void => {
      if (necesitaHalo(color)) s.push(rect({ x: x - 2, y: yy, width: ancho + 4, height: h, fill: '#fff' }));
    };
    for (let k = 0; k < (n + 1) >> 1; k++) {
      const x = x0 - paso * k;
      const media = k === n >> 1 && (n & 1) === 1;
      if (media) {
        halo(x, y + mitad, mitad, c1);
        s.push(rect({ x, y: y + mitad, width: ancho, height: mitad, fill: '#000' }));
      } else {
        halo(x, y, mitad, c2);
        halo(x, y + mitad, mitad, c1);
        s.push(rect({ x, y, width: ancho, height: alto, fill: '#000' }));
      }
    }
  }
  s.push(rect({ x: x1, y, width: x2 - x1, height: alto, rx: 3, fill: 'none', ...BORDE }));

  // Nudo encima.
  s.push(rect({ x: 62, y: 8, width: 56, height: 52, rx: 9, fill: c2 }));
  s.push(rect({ x: 62, y: 34, width: 56, height: 26, fill: c1 }));
  s.push(rect({ x: 62, y: 8, width: 56, height: 52, rx: 9, fill: 'none', ...BORDE }));
  s.push({
    etiqueta: 'path',
    atributos: { d: 'M70 14 110 54', stroke: 'rgba(18,18,18,0.3)', 'stroke-width': '2', 'stroke-linecap': 'round' },
  });
  return s;
}

/** Marcado SVG completo (`svg.cinturon`), igual que el que escribe el boceto. */
export function marcadoCinturon(entrada: EntradaCinturon): string {
  const cuerpo = dibujoCinturon(entrada)
    .map((e) => {
      const attrs = Object.entries(e.atributos)
        .map(([k, v]) => `${k}="${v}"`)
        .join(' ');
      return `<${e.etiqueta} ${attrs}/>`;
    })
    .join('');
  return `<svg class="cinturon" viewBox="${VIEWBOX_CINTURON}" aria-hidden="true" focusable="false">${cuerpo}</svg>`;
}
