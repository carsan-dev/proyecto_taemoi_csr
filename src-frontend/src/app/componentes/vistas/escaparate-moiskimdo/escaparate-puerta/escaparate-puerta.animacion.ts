/**
 * Cálculo de «La puerta»: del progreso del scroll p (0–1) a lo que hace cada capa. Se cruza la puerta con cuatro fotos
 * encadenadas, sin pantalla negra: la fachada se acerca a la hoja pequeña y se funde con la foto de la puerta abierta,
 * colocada para que las dos hojas coincidan; se avanza hacia el hueco, se pasa al umbral y de ahí al tatami. Funciones
 * puras, sin DOM: el componente mide, llama aquí y pinta solo `transform` y `opacity`.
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

/**
 * La hoja pequeña de la puerta (la que se cruza a pie), cerrada, en cada foto de la fachada (`fachada-escritorio-*.webp`,
 * `fachada-movil-*.webp`). Si cambian las fotos, hay que volver a medirla.
 */
export const HUECO: Readonly<Record<Encuadre, HuecoRelativo>> = {
  escritorio: { cx: 0.584, cy: 0.594, ancho: 0.1, alto: 0.465 },
  movil: { cx: 0.634, cy: 0.486, ancho: 0.16, alto: 0.233 },
};

/**
 * El mismo rectángulo en la foto de la puerta abierta (`puerta-abierta-*.webp`): el hueco que deja la hoja, del canto de
 * la hoja grande al marco y hasta el umbral. El ancho y el borde de abajo están medidos; el alto sale de la proporción de
 * la hoja en la fachada (en escritorio la foto corta la parte de arriba de la puerta).
 */
export const HOJA_ABIERTA: Readonly<Record<Encuadre, HuecoRelativo>> = {
  escritorio: { cx: 0.4685, cy: 0.3117, ancho: 0.279, alto: 1.2966 },
  movil: { cx: 0.5465, cy: 0.4867, ancho: 0.635, alto: 0.9247 },
};

/** Hacia dónde se avanza en la foto de la puerta abierta: lo que se ve del interior a través del hueco. */
export const FOCO: Readonly<Record<Encuadre, Punto>> = {
  escritorio: { x: 0.46, y: 0.45 },
  movil: { x: 0.42, y: 0.47 },
};

/** Centro del paso al gimnasio en la foto del umbral: de ahí se asienta su escala. */
export const ORIGEN_UMBRAL: Readonly<Record<Encuadre, Punto>> = {
  escritorio: { x: 0.42, y: 0.6 },
  movil: { x: 0.45, y: 0.6 },
};

/** Fondo de la franja roja del tatami: la mirada va hacia ahí. */
export const ORIGEN_TATAMI: Readonly<Record<Encuadre, Punto>> = {
  escritorio: { x: 0.54, y: 0.56 },
  movil: { x: 0.5, y: 0.46 },
};

/** Escala de la fachada en P_REFERENCIA_CAMARA: fija el ritmo (geométrico) de la cámara; el marco del portón sigue en pantalla. */
export const ESCALA_FACHADA_REFERENCIA = 2.6;

/** Progreso en el que la fachada está a ESCALA_FACHADA_REFERENCIA. */
const P_REFERENCIA_CAMARA = 0.4;

/** Tope de los velos oscuros de los cruces (al umbral y al tatami): tapan el solape sin llegar nunca a negro. */
export const VELO_MAXIMO = 0.5;

/** Tramos del recorrido (progreso p). */
const CAMARA = [0.05, 0.65] as const;
/**
 * La puerta abierta entra cuando su borde de arriba ya casi ha salido de la pantalla: en la foto apaisada el hueco sigue
 * por encima del corte, y antes se veía como una franja borrosa. En vertical el hueco cabe entero y casa antes.
 */
const FUNDIDO_ABIERTA: Readonly<Record<Encuadre, readonly [number, number]>> = {
  escritorio: [0.46, 0.52],
  movil: [0.31, 0.37],
};
const VELO_SUBE = [0.555, 0.585] as const;
const VELO_BAJA = [0.6, 0.64] as const;
const FUNDIDO_UMBRAL = [0.58, 0.64] as const;
const ASIENTO_UMBRAL = [0.64, 0.84] as const;
const VELO_TATAMI_SUBE = [0.725, 0.75] as const;
const VELO_TATAMI_BAJA = [0.76, 0.79] as const;
const FUNDIDO_TATAMI = [0.74, 0.8] as const;
const ASIENTO_TATAMI = [0.7, 0.92] as const;

/** Escalas de llegada del umbral (al entrar y al irse) y del tatami. */
const UMBRAL_ENTRA = 1.15;
const UMBRAL_ENTERO = 1.05;
const TATAMI_ENTRA = 1.12;

/** Qué fotos del paso han llegado ya. Si una falta, se mantiene la anterior. */
export interface FotosListas {
  abierta: boolean;
  umbral: boolean;
  tatami: boolean;
}

export const TODAS_LISTAS: Readonly<FotosListas> = { abierta: true, umbral: true, tatami: true };

/** Valores de cada capa para un progreso dado. */
export interface EstadoPuerta {
  /** «Pasa al tatami.»: se desvanece subiendo (px). */
  titular: { opacidad: number; desplazamiento: number };
  /** «Baja para entrar ↓». */
  aviso: { opacidad: number };
  /** Avance (0–1, lineal) de la cámara que acerca la fachada y la puerta abierta (`camaraPuerta`). */
  camara: number;
  fachada: { opacidad: number };
  abierta: { opacidad: number };
  /** Velo oscuro breve entre la puerta y el umbral (nunca más de VELO_MAXIMO). */
  velo: { opacidad: number };
  /** El mismo velo entre el umbral y el tatami: oscurece el umbral mientras entra el tatami. */
  veloTatami: { opacidad: number };
  umbral: { opacidad: number; escala: number };
  tatami: { opacidad: number; escala: number };
  /** El nombre de la escuela y el lugar, al final. */
  nombre: { opacidad: number; escala: number };
}

const recortar = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Cúbica de entrada y salida. */
export function suavizar(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Entrada de una foto: cúbica de salida, gana opacidad muy deprisa al principio (a un tercio del tramo ya pasa de 0,7).
 * Así las dos fotos se leen a la vez solo un instante, y no en un fundido largo.
 */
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
 * Los tramos de cada capa. Las fotos se apilan (fachada, puerta abierta, umbral, tatami) y cada una se funde encima de
 * la anterior, que sigue entera debajo hasta que la de encima es opaca y cubre: nunca asoma el fondo. La puerta abierta
 * no cubre (lleva los bordes difuminados y empieza más pequeña que la pantalla), así que la fachada sigue debajo hasta
 * que el umbral o el tatami están enteros. Los fundidos son cortos, con la cámara en marcha y con la foto que entra
 * ganando opacidad deprisa (`entrar`): dos fotos no se leen a la vez más de un instante. `|| 0` evita los −0 al
 * multiplicar.
 */
export function estadoPuerta(
  progreso: number,
  listas: Readonly<FotosListas> = TODAS_LISTAS,
  encuadre: Encuadre = 'escritorio'
): EstadoPuerta {
  const p = recortar(progreso);
  const salida = tramo(p, 0, 0.15);
  const nombre = tramo(p, 0.82, 1);

  const abierta = listas.abierta ? entrar(p, ...FUNDIDO_ABIERTA[encuadre]) : 0;
  const umbral = listas.umbral ? entrar(p, ...FUNDIDO_UMBRAL) : 0;
  const tatami = listas.tatami ? entrar(p, ...FUNDIDO_TATAMI) : 0;
  const tapadaPorTatami = tatami === 1;
  const tapadaPorInterior = umbral === 1 || tapadaPorTatami;

  const escalaUmbral =
    p < ASIENTO_UMBRAL[0]
      ? geometrica(UMBRAL_ENTRA, UMBRAL_ENTERO, lineal(p, FUNDIDO_UMBRAL))
      : geometrica(UMBRAL_ENTERO, 1, lineal(p, ASIENTO_UMBRAL));

  return {
    titular: { opacidad: 1 - salida, desplazamiento: -24 * salida || 0 },
    aviso: { opacidad: 1 - salida },
    camara: lineal(p, CAMARA),
    fachada: { opacidad: tapadaPorInterior ? 0 : 1 },
    abierta: { opacidad: tapadaPorInterior ? 0 : abierta },
    velo: { opacidad: VELO_MAXIMO * tramo(p, ...VELO_SUBE) * (1 - tramo(p, ...VELO_BAJA)) || 0 },
    veloTatami: { opacidad: VELO_MAXIMO * tramo(p, ...VELO_TATAMI_SUBE) * (1 - tramo(p, ...VELO_TATAMI_BAJA)) || 0 },
    umbral: { opacidad: tapadaPorTatami ? 0 : umbral, escala: escalaUmbral },
    tatami: { opacidad: tatami, escala: geometrica(TATAMI_ENTRA, 1, lineal(p, ASIENTO_TATAMI)) },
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

/**
 * La transformación que lleva el rectángulo `desde` encima de `hasta`: misma escala en los dos ejes (la del ancho, que
 * es lo medido con más precisión) y los centros superpuestos.
 */
export function coincidencia(desde: HuecoPantalla, hasta: HuecoPantalla): Transformacion {
  const escala = hasta.ancho / desde.ancho;
  return { x: hasta.cx - desde.cx * escala, y: hasta.cy - desde.cy * escala, escala };
}

/** `fuera ∘ dentro`: primero `dentro`, después `fuera`. */
export function componer(fuera: Transformacion, dentro: Transformacion): Transformacion {
  return {
    x: fuera.x + dentro.x * fuera.escala,
    y: fuera.y + dentro.y * fuera.escala,
    escala: fuera.escala * dentro.escala,
  };
}

/** Escalar `escala` veces dejando quieto el punto (px, py). */
export function escalarEn(px: number, py: number, escala: number): Transformacion {
  return { x: px * (1 - escala) || 0, y: py * (1 - escala) || 0, escala };
}

/**
 * Una sola cámara mueve la fachada y la puerta abierta, para que en el fundido la hoja de las dos fotos esté en el mismo
 * sitio. El «mundo» es la foto de la puerta abierta a pantalla completa; la fachada se coloca en él con `coincidencia`
 * (su hoja sobre la hoja abierta). La cámara amplía de forma geométrica, desde la escala que deja la fachada tal cual
 * (u = 0) a la que la tiene a ESCALA_FACHADA_REFERENCIA en P_REFERENCIA_CAMARA, y sigue al mismo ritmo hasta u = 1. A la
 * vez, el foco del hueco viaja en línea recta desde donde está en la fachada hasta el centro de la pantalla.
 */
export function camaraPuerta(
  u: number,
  hojaFachada: HuecoPantalla,
  hojaAbierta: HuecoPantalla,
  foco: Punto,
  ancho: number,
  alto: number
): { fachada: Transformacion; abierta: Transformacion } {
  const t = recortar(u);
  const colocacion = coincidencia(hojaFachada, hojaAbierta);
  const inicial = 1 / colocacion.escala;
  const uReferencia = lineal(P_REFERENCIA_CAMARA, CAMARA);
  const escala = inicial * Math.pow(ESCALA_FACHADA_REFERENCIA, t / uReferencia);
  const focoInicialX = (foco.x - colocacion.x) / colocacion.escala;
  const focoInicialY = (foco.y - colocacion.y) / colocacion.escala;
  const pantallaX = focoInicialX + (ancho / 2 - focoInicialX) * t;
  const pantallaY = focoInicialY + (alto / 2 - focoInicialY) * t;
  const abierta = { x: pantallaX - foco.x * escala, y: pantallaY - foco.y * escala, escala };
  return { abierta, fachada: componer(abierta, colocacion) };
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
