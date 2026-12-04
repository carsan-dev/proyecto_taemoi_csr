/**
 * Cálculo de «La puerta»: del progreso del scroll p (0–1) a lo que hace cada capa. Se cruza la puerta con tres fotos y
 * sin fundidos de foto entera: la fachada (que ya trae la hoja pequeña abierta) se acerca al hueco; el umbral aparece
 * dentro del hueco y se abre desde él hasta llenar la pantalla; el tatami aparece del mismo modo en el paso que se ve
 * en el umbral. Dentro de cada abertura, la foto nueva entera; fuera, la anterior entera. Funciones puras, sin DOM: el
 * componente mide, llama aquí y pinta solo `transform` y `opacity`.
 */

/** Las fotos de cada paso: apaisadas (16:9) y verticales (9:16). */
export type Encuadre = 'escritorio' | 'movil';

/** Pantallas que usan las fotos verticales: la misma consulta que el `media` de los `<source>`. */
export const CONSULTA_MOVIL = '(max-width: 767px), (orientation: portrait)';

/** Proporción (ancho / alto) de todas las fotos de la puerta. */
export const ASPECTO_FOTO: Readonly<Record<Encuadre, number>> = { escritorio: 16 / 9, movil: 9 / 16 };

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

/** Un punto en fracciones (0–1) de la imagen o en píxeles del escenario. */
export interface Punto {
  x: number;
  y: number;
}

/** `translate(x, y) scale(escala)` con el origen arriba a la izquierda: un punto p de la capa cae en x + p·escala. */
export interface Transformacion {
  x: number;
  y: number;
  escala: number;
}

/** `translate(x, y) scale(sx, sy)`: la de las ventanas, que toman la forma de su abertura. */
export interface TransformacionLibre {
  x: number;
  y: number;
  sx: number;
  sy: number;
}

/**
 * El hueco de la hoja pequeña, abierta, en cada foto de la fachada (`fachada-escritorio-*.webp`, `fachada-movil-*.webp`):
 * el interior oscuro de la recepción, del marco al umbral. Medido en las fotos con la puerta abierta (lo único que
 * cambia respecto a la fachada cerrada). Si cambian las fotos, hay que volver a medirlo.
 */
export const HUECO: Readonly<Record<Encuadre, HuecoRelativo>> = {
  escritorio: { cx: 0.5853, cy: 0.5928, ancho: 0.0944, alto: 0.4497 },
  movil: { cx: 0.6356, cy: 0.4852, ancho: 0.1517, alto: 0.2258 },
};

/**
 * El paso al gimnasio en la foto del umbral (`umbral-*.webp`): el vano abierto entre el marco blanco de la puerta y el
 * cartel. En la foto apaisada el vano llega de arriba abajo; en la vertical empieza bajo el dintel.
 */
export const ABERTURA: Readonly<Record<Encuadre, HuecoRelativo>> = {
  escritorio: { cx: 0.4305, cy: 0.5, ancho: 0.307, alto: 1 },
  movil: { cx: 0.4545, cy: 0.6035, ancho: 0.361, alto: 0.793 },
};

/** Centro del paso al gimnasio en la foto del umbral: hacia ahí avanza su escala. */
export const ORIGEN_UMBRAL: Readonly<Record<Encuadre, Punto>> = {
  escritorio: { x: 0.43, y: 0.55 },
  movil: { x: 0.45, y: 0.6 },
};

/** Fondo de la franja roja del tatami: la mirada va hacia ahí. */
export const ORIGEN_TATAMI: Readonly<Record<Encuadre, Punto>> = {
  escritorio: { x: 0.54, y: 0.56 },
  movil: { x: 0.5, y: 0.46 },
};

/** Escala final del acercamiento lento de la fachada al cargar (`@keyframes acercar`). */
export const ESCALA_ENTRADA = 1.06;

/**
 * Escala máxima a la que se ve la fachada (con el acercamiento de entrada): la foto mide 2560 px de ancho y más allá se
 * vería blanda. Cuando llega, el umbral ya ha llenado la pantalla.
 */
export const ESCALA_FACHADA_MAXIMA = 2.2;

/**
 * Margen (por lado, en fracción de la pantalla) con el que una ventana abierta se pasa de la pantalla: su borde
 * difuminado queda fuera y dentro solo se ve la foto nueva.
 */
export const MARGEN_VENTANA = 0.04;

/** Parte de la apertura con rendija en la que el paso se abre desde su centro hasta su ancho (luego, a la pantalla). */
export const RENDIJA = 0.3;

/** Tramos del recorrido (progreso p). Los mismos en los dos encuadres. */
const CAMARA = [0.05, 0.6] as const;
/** El umbral gana opacidad dentro del hueco, que es oscuro y pequeño: el interior se ilumina, no se funden dos fotos. */
const UMBRAL_EN_HUECO = [0.14, 0.34] as const;
const APERTURA_UMBRAL = [0.4, 0.62] as const;
const AVANCE_UMBRAL = [0.4, 0.84] as const;
const APERTURA_TATAMI = [0.66, 0.86] as const;
const AVANCE_TATAMI = [0.66, 1] as const;

/** Escalas a las que llegan el umbral y el tatami: la cámara sigue avanzando despacio dentro. */
const UMBRAL_FINAL = 1.12;
const TATAMI_FINAL = 1.06;

/** Qué fotos del paso han llegado ya. Si una falta, se mantiene la anterior. */
export interface FotosListas {
  umbral: boolean;
  tatami: boolean;
}

export const TODAS_LISTAS: Readonly<FotosListas> = { umbral: true, tatami: true };

/** Valores de cada capa para un progreso dado. */
export interface EstadoPuerta {
  /** «Pasa al tatami.»: se desvanece subiendo (px). */
  titular: { opacidad: number; desplazamiento: number };
  /** «Baja para entrar ↓». */
  aviso: { opacidad: number };
  /** Avance (0–1, lineal) de la cámara que acerca la fachada (`camaraFachada`). */
  camara: number;
  fachada: { opacidad: number };
  /** apertura: 0 = ventana sobre el hueco de la fachada; 1 = toda la pantalla (`ventana`). */
  umbral: { opacidad: number; escala: number; apertura: number };
  /** apertura: 0 = paso cerrado (rendija); 1 = toda la pantalla. Opacidad 0 o 1: nunca se funde. */
  tatami: { opacidad: number; escala: number; apertura: number };
  /** El nombre de la escuela y el lugar, al final. */
  nombre: { opacidad: number; escala: number };
}

const recortar = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Cúbica de entrada y salida. */
export function suavizar(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** Entrada de una foto: cúbica de salida, gana opacidad deprisa al principio. */
export function entrar(p: number, a: number, b: number): number {
  return 1 - Math.pow(1 - recortar((p - a) / (b - a)), 3);
}

/** Avance suavizado (0–1) de p dentro del tramo [a, b]. */
export function tramo(p: number, a: number, b: number): number {
  return suavizar(recortar((p - a) / (b - a)));
}

/** Avance lineal (0–1) de p dentro del tramo [a, b]. */
function lineal(p: number, [a, b]: readonly [number, number]): number {
  return recortar((p - a) / (b - a));
}

/** De `desde` a `hasta` en escala geométrica: pasos iguales de t multiplican lo mismo (velocidad de cámara constante). */
function geometrica(desde: number, hasta: number, t: number): number {
  return desde * Math.pow(hasta / desde, t);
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

/**
 * Los tramos de cada capa. Fachada, umbral y tatami se apilan; el umbral y el tatami van dentro de una ventana que
 * empieza en su abertura (el hueco de la fachada, el paso del umbral) y crece hasta pasarse de la pantalla. Dentro de
 * la ventana, la foto nueva entera; fuera, la anterior entera: no hay doble exposición. La única opacidad intermedia es
 * la del umbral mientras está aún dentro del hueco oscuro. Cuando una ventana cubre la pantalla, la capa de debajo se
 * apaga. Sin el umbral no hay paso al que anclar el tatami: se mantiene la fachada. `|| 0` evita los −0.
 */
export function estadoPuerta(
  progreso: number,
  listas: Readonly<FotosListas> = TODAS_LISTAS,
  // El encuadre no cambia los tramos; se mantiene en la firma para que el componente no dependa de ello.
  _encuadre: Encuadre = 'escritorio'
): EstadoPuerta {
  const p = recortar(progreso);
  const salida = tramo(p, 0, 0.15);
  const nombre = tramo(p, 0.82, 1);

  const conUmbral = listas.umbral;
  const conTatami = listas.umbral && listas.tatami;
  const aperturaUmbral = conUmbral ? tramo(p, ...APERTURA_UMBRAL) : 0;
  const aperturaTatami = conTatami ? tramo(p, ...APERTURA_TATAMI) : 0;

  return {
    titular: { opacidad: 1 - salida, desplazamiento: -24 * salida || 0 },
    aviso: { opacidad: 1 - salida },
    camara: lineal(p, CAMARA),
    fachada: { opacidad: aperturaUmbral === 1 ? 0 : 1 },
    umbral: {
      opacidad: !conUmbral || aperturaTatami === 1 ? 0 : entrar(p, ...UMBRAL_EN_HUECO),
      escala: geometrica(1, UMBRAL_FINAL, lineal(p, AVANCE_UMBRAL)),
      apertura: aperturaUmbral,
    },
    tatami: {
      opacidad: aperturaTatami > 0 ? 1 : 0,
      escala: geometrica(1, TATAMI_FINAL, lineal(p, AVANCE_TATAMI)),
      apertura: aperturaTatami,
    },
    nombre: { opacidad: nombre, escala: 1 + 0.06 * (1 - nombre) },
  };
}

/** Dónde cae un rectángulo de la foto en un escenario de ancho × alto con `object-fit: cover` centrado. */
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

/** Dónde cae un punto de la foto en el escenario (mismo recorte que `huecoEnPantalla`). */
export function puntoEnPantalla(ancho: number, alto: number, aspecto: number, punto: Punto): Punto {
  const h = huecoEnPantalla(ancho, alto, aspecto, { cx: punto.x, cy: punto.y, ancho: 0, alto: 0 });
  return { x: h.cx, y: h.cy };
}

/** Escalar `escala` veces dejando quieto el punto (px, py). */
export function escalarEn(px: number, py: number, escala: number): Transformacion {
  return { x: px * (1 - escala) || 0, y: py * (1 - escala) || 0, escala };
}

/** Un rectángulo de la capa, en pantalla tras la transformación. */
export function aplicarAHueco(t: Transformacion, h: HuecoPantalla): HuecoPantalla {
  return { cx: t.x + h.cx * t.escala, cy: t.y + h.cy * t.escala, ancho: h.ancho * t.escala, alto: h.alto * t.escala };
}

/**
 * La cámara de la fachada: amplía de forma geométrica (ritmo constante) desde la foto tal cual (u = 0) hasta
 * ESCALA_FACHADA_MAXIMA (u = 1, contando el acercamiento de entrada), mientras el hueco viaja en línea recta hasta el
 * centro de la pantalla. `hoja` es el hueco tal como se ve en reposo (con el acercamiento de entrada, que se centra en
 * él). Devuelve la transformación de la capa y dónde queda el hueco en pantalla.
 */
export function camaraFachada(
  u: number,
  hoja: HuecoPantalla,
  ancho: number,
  alto: number
): { fachada: Transformacion; hueco: HuecoPantalla } {
  const t = recortar(u);
  const escala = geometrica(1, ESCALA_FACHADA_MAXIMA / ESCALA_ENTRADA, t);
  const cx = hoja.cx + (ancho / 2 - hoja.cx) * t;
  const cy = hoja.cy + (alto / 2 - hoja.cy) * t;
  return {
    fachada: { x: cx - hoja.cx * escala || 0, y: cy - hoja.cy * escala || 0, escala },
    hueco: { cx, cy, ancho: hoja.ancho * escala, alto: hoja.alto * escala },
  };
}

const mezclar = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * La ventana de una foto que entra, en pantalla. Con apertura 0 es su abertura (`base`); con 1, la pantalla y un margen
 * de MARGEN_VENTANA por lado. Con rendija, primero se abre desde la línea central del paso hasta su ancho (hasta
 * RENDIJA) y después crece hasta la pantalla, como una segunda puerta. Siempre crece: cada paso contiene al anterior.
 */
export function ventana(base: HuecoPantalla, apertura: number, ancho: number, alto: number, rendija = false): HuecoPantalla {
  const a = recortar(apertura);
  const entera = { cx: ancho / 2, cy: alto / 2, ancho: ancho * (1 + 2 * MARGEN_VENTANA), alto: alto * (1 + 2 * MARGEN_VENTANA) };
  let t = a;
  if (rendija) {
    if (a < RENDIJA) {
      return { ...base, ancho: base.ancho * (a / RENDIJA) };
    }
    t = (a - RENDIJA) / (1 - RENDIJA);
  }
  if (t === 0) {
    return { ...base };
  }
  // Por bordes: si la abertura queda dentro de la pantalla, cada borde solo se aleja.
  const izq = mezclar(base.cx - base.ancho / 2, entera.cx - entera.ancho / 2, t);
  const der = mezclar(base.cx + base.ancho / 2, entera.cx + entera.ancho / 2, t);
  const arriba = mezclar(base.cy - base.alto / 2, entera.cy - entera.alto / 2, t);
  const abajo = mezclar(base.cy + base.alto / 2, entera.cy + entera.alto / 2, t);
  return { cx: (izq + der) / 2, cy: (arriba + abajo) / 2, ancho: der - izq, alto: abajo - arriba };
}

/** La transformación que lleva una capa del tamaño del escenario (origen arriba a la izquierda) al rectángulo `v`. */
export function ventanaEnPantalla(v: HuecoPantalla, ancho: number, alto: number): TransformacionLibre {
  return { x: v.cx - v.ancho / 2, y: v.cy - v.alto / 2, sx: v.ancho / ancho, sy: v.alto / alto };
}

/**
 * La transformación de la foto dentro de la ventana para que en pantalla quede en `foto`: la inversa de la ventana
 * compuesta con `foto`. El resultado en pantalla no se deforma (misma escala en los dos ejes).
 */
export function dentroDeVentana(v: TransformacionLibre, foto: Transformacion): TransformacionLibre {
  return {
    x: (foto.x - v.x) / v.sx,
    y: (foto.y - v.y) / v.sy,
    sx: foto.escala / v.sx,
    sy: foto.escala / v.sy,
  };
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
