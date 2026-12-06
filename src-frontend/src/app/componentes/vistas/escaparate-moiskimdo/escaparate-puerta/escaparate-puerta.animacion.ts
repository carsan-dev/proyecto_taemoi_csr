/**
 * Cálculo de «La puerta»: un solo travelling hacia delante que entra en la escuela, conducido por el scroll. Es el clip
 * aprobado (HyperFrames, 5,5 s) llevado al navegador: una cámara en perspectiva y tres planos paralelos a la pantalla,
 * la fachada (con el hueco de la hoja pequeña recortado), el umbral (con el paso al tatami recortado hasta el suelo) y
 * el tatami al fondo. El progreso del scroll ocupa el lugar del tiempo del clip. Funciones puras, sin DOM: el
 * componente mide, llama aquí y pinta solo `transform` y `opacity`.
 */

/** Las fotos de cada paso: apaisadas y verticales. */
export type Encuadre = 'escritorio' | 'movil';

/** Pantallas que usan las fotos verticales: la misma consulta que el `media` de los `<source>`. */
export const CONSULTA_MOVIL = '(max-width: 767px), (orientation: portrait)';

/** Un par (x, y). */
export type Par = readonly [number, number];
/** Un rectángulo [x0, y0, x1, y1] en píxeles de la foto original (sin margen). */
export type Rect = readonly [number, number, number, number];

/**
 * Una foto colocada como plano. `ancho` y `alto` son los de la foto original; `margen`, lo que el fichero añade por
 * cada lado para que ningún encuadre deje ver su borde, y `margenAlto`, el de arriba y abajo si es distinto. El
 * elemento mide (ancho + 2·margen) × (alto + 2·margenAlto) px CSS (en el umbral y el tatami, entre REDUCCION_INTERIOR)
 * y el componente lo escala.
 *
 * `fundido` dice qué hay en el margen de cada lado [izquierda, derecha, arriba, abajo]: con un valor mayor que 0, una
 * penumbra lisa casi negra (rgb 20, 16, 13) en la que la foto se funde a lo largo de esos píxeles por dentro de la
 * foto, así que el margen se puede ver; con 0 (o sin `fundido`), un margen que nunca debe verse (un corte recto a la
 * penumbra o la foto reflejada). Ningún encuadre puede dejar ver contenido reflejado.
 */
export interface Plano {
  ancho: number;
  alto: number;
  margen: number;
  margenAlto?: number;
  fundido?: readonly [number, number, number, number];
}

/** Margen del fichero de un plano: [a cada lado, arriba y abajo]. */
export const margenes = (p: Plano): Par => [p.margen, p.margenAlto ?? p.margen];

export interface ConfigEncuadre {
  /** `hueco`: la hoja pequeña abierta, transparente. `mirada`: el punto al centro de la pantalla al empezar. */
  fachada: Plano & { hueco: Rect; mirada: Par; aumento: number };
  /**
   * `paso`: el vano al tatami, transparente hasta el borde inferior del fichero.
   * `miradaHueco`: el punto del umbral que se ve en el centro del hueco de la fachada. `centroPaso`: hacia donde gira
   * la cámara al cruzar. `ancla`: el punto del umbral que casa con el `ancla` del tatami. `tamanoReal`: lo que mide de
   * verdad un píxel de la foto del umbral, en píxeles de la foto de la fachada (medido en las grabaciones).
   * `aumento`: su encuadre desde donde se hizo la foto. `enFoto`, en su lugar: la profundidad de la cámara a la que se
   * casa el tatami, cuando la foto no tiene la forma de la pantalla (en escritorio, la foto vertical de la puerta de
   * cristal entera; se toma la profundidad desde la que se hizo la apaisada que se usaba antes, así que el tatami queda
   * donde estaba).
   */
  umbral: Plano & {
    paso: Rect;
    miradaHueco: Par;
    centroPaso: Par;
    ancla: Par;
    tamanoReal: number;
  } & ({ aumento: number; enFoto?: undefined } | { enFoto: number; aumento?: undefined });
  /**
   * `proporcion`: escala del tatami respecto al umbral desde donde se hizo la foto del umbral; `aumentoFinal`: su
   * encuadre al acabar.
   */
  tatami: Plano & { ancla: Par; proporcion: number; aumentoFinal: number };
  /** Distancia de la fachada al umbral, profundidad de la cámara en el hueco y al acabar. */
  separacion: number;
  enHueco: number;
  final: number;
}

/** Distancia focal de la cámara: un plano a esta distancia se ve a su tamaño. */
export const FOCAL = 1000;
/** Profundidad de la fachada. */
export const Z_FACHADA = 1000;
/** Duración del clip aprobado (s): el progreso 0–1 recorre este tiempo. */
export const DURACION = 5.5;
/** Arranque y fin del movimiento, y tramos de arranque suave y de frenada (s). */
const T_INICIO = 0.2;
const T_MOVIMIENTO = 5;
const T_ARRANQUE = 1.1;
const T_FRENADA = 1.6;

/** Balanceo del paso: altura (px) y frecuencia por segundo de clip; vaivén lateral (px) a la mitad. */
export const BALANCEO_PX = 1.8;
export const VAIVEN_PX = 1;
const PASOS_POR_SEGUNDO = 1.85;
/** Escala del conjunto, para que el balanceo no deje ver el borde de la pantalla. */
export const HOLGURA = 1.006;

/** Margen (px) con el que un hueco tiene que pasarse de la pantalla para ocultar su pared. */
const MARGEN_OCULTAR = 4;

/**
 * Distancia real de la puerta naranja a la puerta de cristal, en partes de la distancia de la cámara a la fachada al
 * empezar: 0,21–0,25 en las dos grabaciones del propietario entrando a paso constante (escala aparente de los dos planos
 * y momentos en que se cruzan); se toma 0,23.
 */
export const SEPARACION_REAL = 0.23;

/**
 * Las medidas del clip aprobado (generador `gen.mjs`), en píxeles de las fotos originales, con dos correcciones del
 * propietario en el paso del umbral: llega hasta el borde inferior del fichero (dentro del vano el suelo es siempre el
 * tatami, sin el suelo de la recepción ni el felpudo) y a la derecha llega hasta el marco de la otra hoja de cristal
 * (fuera la pancarta del club y los adornos que tiene delante). El umbral está a la distancia real
 * (`SEPARACION_REAL`) y con su tamaño real (`tamanoReal`, medido contra la fachada en el primer fotograma de las
 * grabaciones). Los márgenes son los mínimos con los que ningún encuadre deja ver el fondo. Si cambian las fotos, hay
 * que volver a medir.
 *
 * El umbral es en los dos encuadres la foto vertical de la puerta de cristal entera, con su montante y el suelo (la
 * apaisada era un primer plano: desde la puerta naranja no llenaba la vista). En escritorio la apaisada sigue siendo la
 * referencia: sus medidas se pasan a la vertical con la similitud que casa las dos fotos en el plano de la puerta (0,5167
 * px de la vertical por px de la apaisada, sin el interior, que está a otra profundidad), así que el tamaño real, lo que
 * se ve por el hueco, el giro hacia el paso y el tatami quedan donde estaban.
 *
 * El `ancla` del tatami está corrida respecto a la del clip (escritorio 90 px hacia arriba; móvil 220 px a la izquierda
 * y 545 px hacia abajo) para que, desde que el tatami es lo único que se ve hasta el final, su foto cubra la pantalla
 * entera en cualquier tamaño.
 *
 * Ningún margen es la foto reflejada en un lado que pueda verse: ahí el fichero es penumbra lisa y la foto se funde en
 * ella por dentro (`fundido`), en el tatami el techo con el cuadro de arriba y el suelo de abajo (en móvil, también la
 * columna de la derecha); esos márgenes solo asoman por el paso antes de cruzar, y los fundidos quedan fuera del
 * fotograma final. En móvil, la fachada se funde igual por arriba (los primeros fotogramas ven algo por encima).
 */
export const ESCENAS: Readonly<Record<Encuadre, ConfigEncuadre>> = {
  escritorio: {
    fachada: { ancho: 4000, alto: 1848, margen: 100, hueco: [1946, 682, 2254, 1510], mirada: [2060, 944], aumento: 1.04 },
    umbral: {
      ancho: 1848,
      alto: 4000,
      margen: 1000,
      margenAlto: 120,
      fundido: [540, 420, 300, 0],
      paso: [506, 1046, 1480, 4120],
      miradaHueco: [700, 2048],
      centroPaso: [754, 2028],
      enFoto: 1051.4,
      ancla: [621, 1956],
      tamanoReal: 0.3522,
    },
    tatami: {
      ancho: 4000,
      alto: 1848,
      margen: 400,
      margenAlto: 700,
      fundido: [0, 0, 160, 180],
      ancla: [1623, 762],
      proporcion: 0.4774,
      aumentoFinal: 1.25,
    },
    separacion: 230,
    enHueco: 870,
    final: 1250,
  },
  movil: {
    fachada: { ancho: 1848, alto: 4000, margen: 180, fundido: [0, 0, 260, 0], hueco: [938, 1708, 1190, 2379], mirada: [950, 1820], aumento: 1.04 },
    umbral: {
      ancho: 1848,
      alto: 4000,
      margen: 320,
      margenAlto: 800,
      fundido: [300, 300, 340, 300],
      paso: [506, 1046, 1480, 4800],
      miradaHueco: [880, 2000],
      centroPaso: [836, 1900],
      aumento: 1.06,
      ancla: [821, 2130],
      tamanoReal: 0.277,
    },
    tatami: {
      ancho: 1848,
      alto: 4000,
      margen: 500,
      margenAlto: 760,
      fundido: [0, 150, 0, 300],
      ancla: [868, 2209],
      proporcion: 0.805,
      aumentoFinal: 1.25,
    },
    separacion: 230,
    enHueco: 870,
    final: 1250,
  },
};

/** Un plano colocado en el mundo: profundidad, unidades de mundo por píxel de foto y esquina del fichero. */
export interface PlanoEnMundo {
  z: number;
  s: number;
  origen: Par;
}

/** La escena montada para una pantalla de ancho × alto: se recalcula solo si cambian el encuadre o las medidas. */
export interface Escena {
  encuadre: Encuadre;
  ancho: number;
  alto: number;
  cfg: ConfigEncuadre;
  fachada: PlanoEnMundo;
  umbral: PlanoEnMundo;
  tatami: PlanoEnMundo;
  /** Profundidad de la cámara desde la que el umbral se ve como en su foto (donde se hizo). */
  enFotoUmbral: number;
  /** Nudos de la trayectoria lateral: [profundidad, x, y]. */
  nudos: readonly (readonly [number, number, number])[];
  tangentes: readonly Par[];
}

const recortar = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Escala de `object-fit: cover` de una foto en la pantalla. */
const cubrir = (p: Plano, ancho: number, alto: number) => Math.max(ancho / p.ancho, alto / p.alto);

/**
 * Coloca los tres planos con las medidas reales: la fachada llena la pantalla con `mirada` en el centro; el umbral,
 * detrás a `separacion`, con su tamaño real respecto a la fachada (`tamanoReal`), así que por el hueco se ve pequeño y
 * llena la pantalla solo cuando la cámara llega a donde se hizo su foto (`enFotoUmbral`); el tatami, a la distancia en
 * la que, visto desde ahí, casa con el paso del umbral y, al acabar, tiene su encuadre final.
 */
export function montarEscena(encuadre: Encuadre, ancho: number, alto: number): Escena {
  const cfg = ESCENAS[encuadre];
  const fa = cfg.fachada;
  const um = cfg.umbral;
  const ta = cfg.tatami;
  const [mxF, myF] = margenes(fa);
  const [mxU, myU] = margenes(um);
  const [mxT, myT] = margenes(ta);

  const sF = cubrir(fa, ancho, alto) * fa.aumento;
  const oF: Par = [-(fa.mirada[0] + mxF) * sF, -(fa.mirada[1] + myF) * sF];
  const hueco: Par = [
    ((fa.hueco[0] + fa.hueco[2]) / 2 - fa.mirada[0]) * sF,
    ((fa.hueco[1] + fa.hueco[3]) / 2 - fa.mirada[1]) * sF,
  ];

  const zU = Z_FACHADA + cfg.separacion;
  const ca = cfg.enHueco;
  const sU = um.tamanoReal * sF;
  const cU = um.enFoto ?? zU - (sU * FOCAL) / (cubrir(um, ancho, alto) * um.aumento);
  const sigU = (sU * FOCAL) / (zU - cU);
  const oU: Par = [hueco[0] - (um.miradaHueco[0] + mxU) * sU, hueco[1] - (um.miradaHueco[1] + myU) * sU];
  const pasoW: Par = [
    hueco[0] + (um.centroPaso[0] - um.miradaHueco[0]) * sU,
    hueco[1] + (um.centroPaso[1] - um.miradaHueco[1]) * sU,
  ];

  const nudos = [
    [0, 0, 0],
    [ca, hueco[0], hueco[1]],
    [zU - 130, pasoW[0], pasoW[1]],
    [cfg.final, pasoW[0], pasoW[1] - 6],
  ] as const;
  const tangentes = nudos.map((k, i): Par => {
    if (i === 0 || i === nudos.length - 1) {
      return [0, 0];
    }
    const a = nudos[i - 1];
    const b = nudos[i + 1];
    return [(b[1] - a[1]) / (b[0] - a[0]), (b[2] - a[2]) / (b[0] - a[0])];
  });

  // El tatami: desde donde se hizo la foto del umbral se ve con `proporcion` y su `ancla` detrás de la del umbral; al
  // acabar, con su encuadre final.
  const sigTa = ta.proporcion * sigU;
  const sigTe = cubrir(ta, ancho, alto) * ta.aumentoFinal;
  const r = sigTe / sigTa;
  const zT = (r * cfg.final - cU) / (r - 1);
  const sT = (sigTa * (zT - cU)) / FOCAL;
  const ojo = lateral({ nudos, tangentes } as Pick<Escena, 'nudos' | 'tangentes'> as Escena, cU);
  const anclaU: Par = [
    hueco[0] + (um.ancla[0] - um.miradaHueco[0]) * sU,
    hueco[1] + (um.ancla[1] - um.miradaHueco[1]) * sU,
  ];
  const k = (zT - cU) / (zU - cU);
  const anclaT: Par = [ojo[0] + (anclaU[0] - ojo[0]) * k, ojo[1] + (anclaU[1] - ojo[1]) * k];
  const oT: Par = [anclaT[0] - (ta.ancla[0] + mxT) * sT, anclaT[1] - (ta.ancla[1] + myT) * sT];

  return {
    encuadre,
    ancho,
    alto,
    cfg,
    fachada: { z: Z_FACHADA, s: sF, origen: oF },
    umbral: { z: zU, s: sU, origen: oU },
    tatami: { z: zT, s: sT, origen: oT },
    enFotoUmbral: cU,
    nudos,
    tangentes,
  };
}

/** Posición lateral de la cámara a la profundidad c: Hermite con tangentes de Catmull-Rom entre los nudos. */
export function lateral(escena: Escena, c: number): Par {
  const { nudos, tangentes } = escena;
  let i = 0;
  while (i < nudos.length - 2 && c > nudos[i + 1][0]) {
    i++;
  }
  const a = nudos[i];
  const b = nudos[i + 1];
  const h = b[0] - a[0];
  const u = recortar((c - a[0]) / h);
  const h00 = 2 * u ** 3 - 3 * u ** 2 + 1;
  const h10 = u ** 3 - 2 * u ** 2 + u;
  const h01 = -2 * u ** 3 + 3 * u ** 2;
  const h11 = u ** 3 - u ** 2;
  const eje = (j: 0 | 1) => h00 * a[j + 1] + h10 * h * tangentes[i][j] + h01 * b[j + 1] + h11 * h * tangentes[i + 1][j];
  return [eje(0), eje(1)];
}

const V_MAXIMA = (final: number) => final / (T_MOVIMIENTO - T_ARRANQUE / 2 - T_FRENADA / 2);

/** Profundidad de la cámara en el segundo t del clip: arranque suave, paso constante y frenada (como al andar). */
export function profundidad(t: number, final = ESCENAS.escritorio.final): number {
  const v = V_MAXIMA(final);
  const s = Math.min(Math.max(t - T_INICIO, 0), T_MOVIMIENTO);
  if (s < T_ARRANQUE) {
    return (v / 2) * (s - (T_ARRANQUE / Math.PI) * Math.sin((Math.PI * s) / T_ARRANQUE));
  }
  const cA = (v * T_ARRANQUE) / 2;
  if (s < T_MOVIMIENTO - T_FRENADA) {
    return cA + v * (s - T_ARRANQUE);
  }
  const q = s - (T_MOVIMIENTO - T_FRENADA);
  return (
    cA + v * (T_MOVIMIENTO - T_FRENADA - T_ARRANQUE) + (v / 2) * (q + (T_FRENADA / Math.PI) * Math.sin((Math.PI * q) / T_FRENADA))
  );
}

/** Velocidad relativa (0–1) en el segundo t: escala el balanceo, que no existe parado. */
export function velocidad(t: number, final = ESCENAS.escritorio.final): number {
  const e = 1e-3;
  return recortar((profundidad(t + e, final) - profundidad(t - e, final)) / (2 * e) / V_MAXIMA(final));
}

export function pasoSuave(a: number, b: number, x: number): number {
  const u = recortar((x - a) / (b - a));
  return u * u * (3 - 2 * u);
}

/** Qué fotos del interior han llegado ya. */
export interface FotosListas {
  umbral: boolean;
  tatami: boolean;
}

export const TODAS_LISTAS: Readonly<FotosListas> = { umbral: true, tatami: true };

/**
 * Hasta dónde avanza la cámara si falta una foto del interior: sigue ante la fachada, con el hueco pequeño y oscuro
 * (el fondo del escenario es negro), y no la cruza hasta que lleguen las dos.
 */
export const TOPE_SIN_INTERIOR = 400;

/** Una capa: `translate(x, y) scale(escala)` con el origen arriba a la izquierda; oculta, opacity 0. */
export interface Capa {
  x: number;
  y: number;
  escala: number;
  visible: boolean;
}

export interface Fotograma {
  /** Profundidad de la cámara y su posición lateral. */
  c: number;
  camara: Par;
  fachada: Capa;
  umbral: Capa;
  tatami: Capa;
  /** Velo negro sobre el interior (entre el umbral y la fachada): de la calle soleada se ve oscuro. */
  penumbra: number;
  /** Destello cálido breve al cruzar el umbral. */
  destello: number;
  /** Balanceo del paso aplicado (px). */
  balanceo: Par;
}

/** Un plano visto desde la cámara: su capa, o null si la cámara ya lo ha pasado. */
function colocar(escena: Escena, plano: PlanoEnMundo, cam: Par, c: number, mueve: Par): Capa | null {
  const d = plano.z - c;
  if (d < 2) {
    return null;
  }
  const k = (FOCAL / d) * HOLGURA;
  return {
    x: escena.ancho / 2 + (plano.origen[0] - cam[0]) * k + mueve[0] || 0,
    y: escena.alto / 2 + (plano.origen[1] - cam[1]) * k + mueve[1] || 0,
    escala: plano.s * k,
    visible: true,
  };
}

const OCULTA: Capa = { x: 0, y: 0, escala: 0, visible: false };

/** Un rectángulo de la foto (sin margen) en la pantalla, con la capa `capa`. */
export function rectEnPantalla(_escena: Escena, capa: Capa, plano: Plano, r: Rect): Rect {
  const [mx, my] = margenes(plano);
  const px = (v: number) => capa.x + (v + mx) * capa.escala;
  const py = (v: number) => capa.y + (v + my) * capa.escala;
  return [px(r[0]), py(r[1]), px(r[2]), py(r[3])];
}

/** El hueco cubre ya toda la pantalla: su pared se oculta (sin fundido; no se nota). */
function huecoCubre(escena: Escena, capa: Capa, plano: Plano, r: Rect): boolean {
  const [x0, y0, x1, y1] = rectEnPantalla(escena, capa, plano, r);
  const m = MARGEN_OCULTAR;
  return x0 < -m && x1 > escena.ancho + m && y0 < -m && y1 > escena.alto + m;
}

/** El fotograma del progreso p (0–1): el segundo p·DURACION del clip. Sin balanceo, la cámara va sobre raíles. */
export function fotograma(
  escena: Escena,
  progreso: number,
  listas: Readonly<FotosListas> = TODAS_LISTAS,
  conBalanceo = true
): Fotograma {
  const cfg = escena.cfg;
  const t = recortar(progreso) * DURACION;
  const interior = listas.umbral && listas.tatami;
  const c = Math.min(profundidad(t, cfg.final), interior ? Infinity : TOPE_SIN_INTERIOR);
  const cam = lateral(escena, c);

  const v = interior || c < TOPE_SIN_INTERIOR ? velocidad(t, cfg.final) : 0;
  const fase = PASOS_POR_SEGUNDO * (t - T_INICIO);
  const balanceo: Par = conBalanceo
    ? [VAIVEN_PX * v * Math.sin(Math.PI * fase) || 0, BALANCEO_PX * v * Math.sin(2 * Math.PI * fase) || 0]
    : [0, 0];

  const fachada = colocar(escena, escena.fachada, cam, c, balanceo);
  const umbral = colocar(escena, escena.umbral, cam, c, balanceo);
  const tatami = colocar(escena, escena.tatami, cam, c, balanceo);

  return {
    c,
    camara: cam,
    fachada: fachada && !huecoCubre(escena, fachada, cfg.fachada, cfg.fachada.hueco) ? fachada : OCULTA,
    umbral: umbral && !huecoCubre(escena, umbral, cfg.umbral, cfg.umbral.paso) ? umbral : OCULTA,
    tatami: tatami ?? OCULTA,
    // La vista se acostumbra: el interior se ve oscuro desde la calle y se abre al cruzar.
    penumbra: 0.8 * (1 - pasoSuave(380, 990, c)),
    destello: 0.09 * pasoSuave(930, 1010, c) * (1 - pasoSuave(1010, 1180, c)),
    balanceo,
  };
}

/**
 * Dónde pone la hoja de estilos la fachada antes de cualquier script (`fachada-inicial`): el fotograma 0, sin
 * balanceo. El componente escribe la transformación de la fachada relativa a esta caja.
 */
export function baseFachada(escena: Escena): Capa {
  return colocar(escena, escena.fachada, [0, 0], 0, [0, 0]) as Capa;
}

/** Las fotos del interior, que la hoja de estilos dibuja en una caja reducida. */
export type PlanoInterior = 'umbral' | 'tatami';

/**
 * Cuánto se reduce la caja del umbral y del tatami respecto a su fichero en px de foto (la hoja de estilos usa las
 * mismas medidas). Con `will-change` el navegador rasteriza cada plano a su caja (1 px CSS por px de foto, por los px
 * de pantalla de cada px CSS), y luego lo escala hacia abajo: en móvil el tatami ocupaba 8010 × 15525 px de pantalla,
 * más memoria de la GPU de la que hay, y el navegador desalojaba teselas de la cabecera y del titular. Con la caja
 * reducida se pinta igual (la escala se multiplica por lo mismo), y rasterizada sigue teniendo al menos los píxeles de
 * la foto mayor que se sirve: en móvil (fotos de 1080 px, pantallas de 2 px o más por px CSS), 4; en escritorio (1 px
 * por px CSS), el tatami 2 (2400 px para su foto de 2560) y el umbral nada, porque su foto mayor llega a 3848 px y en
 * pantalla se ve ampliado.
 */
export const REDUCCION_INTERIOR: Readonly<Record<Encuadre, Readonly<Record<PlanoInterior, number>>>> = {
  escritorio: { umbral: 1, tatami: 2 },
  movil: { umbral: 4, tatami: 4 },
};

/** Caja (ancho, alto) en px CSS de un plano reducido `reduccion` veces: su fichero, márgenes incluidos, entre `reduccion`. */
export function cajaInterior(p: Plano, reduccion: number): Par {
  const [mx, my] = margenes(p);
  return [(p.ancho + 2 * mx) / reduccion, (p.alto + 2 * my) / reduccion];
}

/** Dónde pone la hoja de estilos el umbral o el tatami: arriba a la izquierda, con su caja reducida. */
export function baseInterior(escena: Escena, plano: PlanoInterior): Capa {
  return { x: 0, y: 0, escala: 1 / REDUCCION_INTERIOR[escena.encuadre][plano], visible: true };
}

/** La capa como transformación de una caja que la hoja de estilos ya coloca en `base` (origen arriba a la izquierda). */
export function relativaABase(capa: Capa, base: Capa): Capa {
  return { x: capa.x - base.x || 0, y: capa.y - base.y || 0, escala: capa.escala / base.escala, visible: capa.visible };
}

/**
 * Qué capa se ve en el punto (x, y) de la pantalla, de delante atrás; null si ahí se vería el borde de un fichero (el
 * fondo o un corte recto). Un recorte que llega al borde del fichero sigue abierto más allá: por él se ve lo de detrás.
 */
export function capaEn(escena: Escena, f: Fotograma, x: number, y: number): 'fachada' | 'umbral' | 'tatami' | null {
  const cfg = escena.cfg;
  const dentro = (r: Rect) => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3];
  const entero = (p: Plano): Rect => {
    const [mx, my] = margenes(p);
    return [-mx, -my, p.ancho + mx, p.alto + my];
  };
  const abierto = (p: Plano, r: Rect): Rect => {
    const [mx, my] = margenes(p);
    return [
      r[0] <= -mx ? -Infinity : r[0],
      r[1] <= -my ? -Infinity : r[1],
      r[2] >= p.ancho + mx ? Infinity : r[2],
      r[3] >= p.alto + my ? Infinity : r[3],
    ];
  };
  const pared = (capa: Capa, p: Plano, hueco: Rect): 'pared' | 'hueco' | null => {
    if (dentro(rectEnPantalla(escena, capa, p, abierto(p, hueco)))) {
      return 'hueco';
    }
    return dentro(rectEnPantalla(escena, capa, p, entero(p))) ? 'pared' : null;
  };
  if (f.fachada.visible) {
    const v = pared(f.fachada, cfg.fachada, cfg.fachada.hueco);
    if (v !== 'hueco') {
      return v && 'fachada';
    }
  }
  if (f.umbral.visible) {
    const v = pared(f.umbral, cfg.umbral, cfg.umbral.paso);
    if (v !== 'hueco') {
      return v && 'umbral';
    }
  }
  if (f.tatami.visible && dentro(rectEnPantalla(escena, f.tatami, cfg.tatami, entero(cfg.tatami)))) {
    return 'tatami';
  }
  return null;
}

/** Valores del texto del héroe para un progreso dado. */
export interface EstadoTexto {
  /**
   * «Pasa al tatami.»: se desvanece subiendo (px). Antes, al empezar a bajar, sus letras separadas se juntan (`junta`,
   * 0 separadas → 1 juntas) y crece hasta `escala` (boceto «fase2-texto-animado», scroll de la home).
   */
  titular: { opacidad: number; desplazamiento: number; junta: number; escala: number };
  /** «Baja para entrar ↓». */
  aviso: { opacidad: number };
  /** El nombre de la escuela y el lugar, al final. */
  nombre: { opacidad: number; escala: number };
}

/** Cúbica de entrada y salida. */
export function suavizar(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** Avance suavizado (0–1) de p dentro del tramo [a, b]. */
export function tramo(p: number, a: number, b: number): number {
  return suavizar(recortar((p - a) / (b - a)));
}

/**
 * «PASA AL TATAMI.» sigue los tramos del boceto «fase2-texto-animado» (pestaña «Scroll de la home»): juntarse en el
 * 36 % de su recorrido, quedarse quieto hasta el 40 % y salir entre el 40 % y el 62 %. En la web el titular ha de estar
 * fuera al 0,26 del recorrido de la puerta, así que los tres tramos se escalan por 0,26 / 0,62 (0,15, 0,17 y 0,26).
 */
export const FIN_JUNTA_TITULAR = 0.15;
/** La salida (sube y se funde) empieza cuando las letras ya llevan un rato juntas y a opacidad 1. */
export const INICIO_SALIDA_TITULAR = 0.17;
export const FIN_SALIDA_TITULAR = 0.26;
/** Lo que crece el titular al juntarse. */
export const CRECE_TITULAR = 0.12;

export function estadoTexto(progreso: number): EstadoTexto {
  const p = recortar(progreso);
  const salida = tramo(p, INICIO_SALIDA_TITULAR, FIN_SALIDA_TITULAR);
  // «Baja para entrar ↓» se va en cuanto se empieza a bajar, como siempre.
  const salidaAviso = tramo(p, 0, 0.15);
  // Va pegado al scroll, lineal: si se para, se para; si se sube, deshace.
  const junta = recortar(p / FIN_JUNTA_TITULAR);
  const nombre = tramo(p, 0.82, 1);
  return {
    titular: { opacidad: 1 - salida, desplazamiento: -24 * salida || 0, junta, escala: 1 + CRECE_TITULAR * junta },
    aviso: { opacidad: 1 - salidaAviso },
    nombre: { opacidad: nombre, escala: 1 + 0.06 * (1 - nombre) },
  };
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
