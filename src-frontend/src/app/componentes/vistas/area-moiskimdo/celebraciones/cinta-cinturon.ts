import { COLOR_SIN_DATO, DORADO, ElementoCinturon, dibujoCinturon, necesitaHalo } from '../logica/cinturon-dibujo';
import { franjasDoradas } from '../logica/rallitas';
import { GradoCelebrado } from './celebraciones';

/**
 * Cambiar de cinturón (boceto `boceto-celebraciones`): dos tiras enteras que se desenroscan, se van, vuelven y se atan.
 * Solo geometría: cada instante es una lista de trazados SVG, sin tocar el DOM.
 *
 * Todo en las unidades del dibujo (340 × 128). Las dos tiras son espejo una de otra respecto al eje x = 170, así que solo
 * se calcula una: `X` es la distancia al eje por su lado (negativa = ha cruzado) e `y`, la altura. Cada tira es una cinta
 * de largo fijo descrita por su rumbo (0° = por la banda hacia el centro, 90° = cuelga), y eso evita picos.
 *
 * - `giro` (0 a 1): torsión. 0 = cada una cuelga en su lado; 0,5 = un cruce; 1 = dos cruces con un ojo en medio.
 * - `aprieta` (0 a 1): cierra el ojo y junta los cruces en el hueco del nudo. En 1 es, punto por punto, el dibujo de la
 *   hoja con el nudo centrado.
 * - `lejos`: cuánto se ha ido cada tira hacia su lado.
 */

type Punto = readonly [number, number];

/** Lo que se corre el nudo del dibujo de la hoja para quedar en el centro de la banda. */
export const CENTRADO = 80;

/** Segundos desde que se abre. Las fases se pisan a propósito: cada gesto empieza antes de que acabe el anterior. */
export const T = {
  afloja: 0.4,
  flojo: 0.72,
  desenrosca: 0.6,
  suelto: 1.06,
  retira: 0.96,
  fuera: 1.34,
  entra: 1.42,
  llega: 1.92,
  enrosca: 1.74,
  enroscado: 2.52,
  aprieta: 2.44,
  tiron: 2.86,
  fin: 3.4,
} as const;
/** Cuándo se deja de ver el cinturón viejo y empieza el nuevo: los dos están fuera de la pantalla. */
const RELEVO = (T.fuera + T.entra) / 2;
/** Sin cinturón anterior, el reloj empieza aquí: el nuevo entra en cuanto el papel acaba de subir (0,56 s). */
export const INICIO_SIN_VIEJO = T.entra - 0.56;
/** El tirón del nudo: cuánto se abren las puntas, se estira la banda y encoge el nudo. */
export const TIRON = { abre: 8, tira: 3, escala: 0.07 } as const;

const mezcla = (a: number, b: number, k: number): number => a + (b - a) * k;
const entre = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
const suave = (v: number): number => {
  const x = entre(v);
  return x * x * (3 - 2 * x);
};
const frena = (x: number): number => 1 - (1 - entre(x)) ** 3;
const acelera = (x: number): number => entre(x) ** 2;
const recoge = (x: number): number => 1 - (1 - x) ** 2.4;

const EJE = 170;
export const MEDIA = EJE - 6;
const RAD = Math.PI / 180;

/** El tirón se asienta: de 1 a 0 oscilando, desde `T.tiron` hasta `T.fin`. */
export const asienta = (t: number): number =>
  Math.cos((t - T.tiron) * 18) * entre(1 - (t - T.tiron) / (T.fin - T.tiron)) ** 2;

/**
 * a = dónde se dobla la banda (distancia al eje); r1 = rumbo tras doblar; r2 = rumbo tras el ojo; r3 = rumbo del extremo;
 * l1…l4 = largo de la curva, del cruce, del ojo y de la vuelta al eje; largo = la tira entera.
 */
interface Postura {
  readonly a: number;
  readonly r1: number;
  readonly r2: number;
  readonly r3: number;
  readonly l1: number;
  readonly l2: number;
  readonly l3: number;
  readonly l4: number;
  readonly largo: number;
}
const POSTURAS: readonly [Postura, Postura, Postura] = [
  { a: 60, r1: 90, r2: 90, r3: 90, l1: 42, l2: 34, l3: 40, l4: 14, largo: 282 },
  { a: 46, r1: 50, r2: 74, r3: 90, l1: 36, l2: 42, l3: 42, l4: 20, largo: 296 },
  { a: 41, r1: 48, r2: 133, r3: 104, l1: 34, l2: 42, l3: 45, l4: 30, largo: 314 },
];
/** Puntos de cada tramo: banda, curva, cruce, ojo, vuelta y punta. */
const TRAMOS = [14, 14, 8, 18, 8, 16] as const;
const N_BANDA = TRAMOS[0];
/** Índices donde empiezan el ojo y la punta. */
const OJO = 36;
const PUNTA = 62;
/** La misma tira con el nudo apretado: todo lo que no es banda ni punta queda detrás de la cara del nudo. */
const APRETADA: readonly Punto[] = [[16, 34], [4, 34], [-4, 35], [-4, 38], [9, 50], [33, 121]];
/** Las puntas del dibujo, con el nudo centrado: [arriba, abajo] del lado del color 2 y del lado del color 1. */
const PUNTAS: Record<Lado, readonly [readonly [Punto, Punto], readonly [Punto, Punto]]> = {
  izq: [[[146, 50], [124, 118]], [[176, 50], [154, 124]]],
  der: [[[164, 50], [190, 124]], [[194, 50], [220, 118]]],
};

type Lado = 'izq' | 'der';

/** Parábola por las tres posturas: no se para en la de en medio. */
function postura(x: number): Postura {
  const [p, q, r] = POSTURAS;
  const A = 2 * (x - 0.5) * (x - 1);
  const B = 4 * x * (1 - x);
  const C = 2 * x * (x - 0.5);
  const en = (n: keyof Postura): number => A * p[n] + B * q[n] + C * r[n];
  return {
    a: en('a'),
    r1: en('r1'),
    r2: en('r2'),
    r3: en('r3'),
    l1: en('l1'),
    l2: en('l2'),
    l3: en('l3'),
    l4: en('l4'),
    largo: en('largo'),
  };
}

/** Punto del centro de la tira. `ex` = avance por la punta, de 0 a 1 (−1 antes de ella); `s` = distancia al extremo de fuera. */
interface PuntoEje {
  X: number;
  y: number;
  readonly ex: number;
  s: number;
}
interface EstadoTira {
  readonly giro: number;
  readonly aprieta: number;
  readonly lejos: number;
  readonly t: number;
}

function eje({ giro, aprieta, lejos, t }: EstadoTira): PuntoEje[] {
  const p = postura(giro);
  const pts: PuntoEje[] = [];
  const cae = 1 - 0.88 * suave(lejos / 190); // al viajar, la punta se queda atrás casi tendida
  const viaja = 1 - cae;
  const l5 = p.largo - (MEDIA - p.a) - p.l1 - p.l2 - p.l3 - p.l4;
  let X = MEDIA + lejos;
  let y = 34;
  let d = 0;
  for (let i = 0; i < N_BANDA; i++) pts.push({ X: X - ((MEDIA - p.a) * i) / N_BANDA, y, ex: -1, s: 0 });
  X -= MEDIA - p.a;
  const anda = (n: number, largo: number, r0: number, r1: number, punta = false): void => {
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      const onda = viaja * 17 * Math.sin(d / 25 - t * 13) * entre(d / 70);
      pts.push({ X, y, ex: punta ? i / n : -1, s: 0 });
      const r = (mezcla(r0, r1, u) * cae + onda + viaja * entre(d / 150) * 14) * RAD;
      const h = largo / n;
      X -= Math.cos(r) * h;
      y += Math.sin(r) * h;
      d += h;
    }
  };
  anda(TRAMOS[1], p.l1, 0, p.r1);
  anda(TRAMOS[2], p.l2, p.r1, p.r1);
  anda(TRAMOS[3], p.l3, p.r1, p.r2);
  anda(TRAMOS[4], p.l4, p.r2, p.r2);
  anda(TRAMOS[5], l5, p.r2, p.r3, true);
  pts.push({ X, y, ex: 1, s: 0 });

  if (aprieta > 0) {
    let i = 0;
    TRAMOS.forEach((n, tr) => {
      const a = tr ? APRETADA[tr - 1] : ([MEDIA, 34] as const);
      const b = APRETADA[tr];
      for (let j = 0; j < n + (tr === 5 ? 1 : 0); j++, i++) {
        const q = pts[i];
        const k = mezcla(recoge(aprieta), aprieta, entre(q.ex)); // el ojo se cierra antes que la punta, que llega la última
        q.X = mezcla(q.X, mezcla(a[0], b[0], j / n), k);
        q.y = mezcla(q.y, mezcla(a[1], b[1], j / n), k);
      }
    });
  }
  // Las uniones entre tramos se redondean, menos con el nudo ya apretado, que es exacto.
  const f = Math.min(1, 4 * (1 - aprieta)) * 0.5;
  for (let v = 0; v < 6; v++) {
    let a = { X: pts[N_BANDA - 1].X, y: pts[N_BANDA - 1].y };
    for (let j: number = N_BANDA; j < pts.length - 1; j++) {
      const q = pts[j];
      const b = pts[j + 1];
      const nX = mezcla(q.X, (a.X + b.X) / 2, f);
      const nY = mezcla(q.y, (a.y + b.y) / 2, f);
      a = { X: q.X, y: q.y };
      q.X = nX;
      q.y = nY;
    }
  }
  pts.forEach((q, i) => (q.s = i ? pts[i - 1].s + Math.hypot(q.X - pts[i - 1].X, q.y - pts[i - 1].y) : 0));
  return pts;
}

/** Corte de la cinta: su centro `c` y sus dos bordes (e1 = color 2, e2 = color 1), con lo que tapa el nudo. */
interface Corte {
  readonly X: number;
  readonly y: number;
  readonly s: number;
  readonly r: number;
  readonly m: number;
  c: Punto;
  e1: Punto;
  e2: Punto;
  tapado1: boolean;
  tapado2: boolean;
}
type Borde = 'c' | 'e1' | 'e2';

function cinta(lado: Lado, pts: readonly PuntoEje[], { aprieta, tira, abre }: { aprieta: number; tira: number; abre: number }): Corte[] {
  const g = lado === 'izq' ? -1 : 1;
  const n = pts.length;
  const fin = pts[n - 1].s;
  const exacta = suave((aprieta - 0.5) / 0.5);
  const r = pts.map((_, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    return Math.atan2(b.y - a.y, -(b.X - a.X));
  });
  const curva = r.map((_, i) => {
    const a = Math.max(0, i - 2);
    const b = Math.min(n - 1, i + 2);
    return Math.atan2(Math.sin(r[b] - r[a]), Math.cos(r[b] - r[a])) / (pts[b].s - pts[a].s || 1);
  });
  return pts.map((q, i) => {
    const X = q.X + tira * entre((q.X - 20) / 30);
    const x = EJE + g * X;
    const tx = -g * Math.cos(r[i]);
    const ty = Math.sin(r[i]);
    const m = mezcla(14.4, 18, suave((fin - q.s - mezcla(40, 72, aprieta)) / mezcla(100, 46, aprieta)));
    // Borde de fuera y de dentro de la curva: el de dentro nunca pasa del centro de giro, para que no se cruce consigo.
    const k = curva[i];
    const dentro = Math.abs(k) > 1e-4 ? Math.min(m, 0.94 / Math.abs(k)) : m;
    const m1 = k < 0 ? dentro : m;
    const m2 = k > 0 ? dentro : m;
    const nx = -g * ty;
    const ny = g * tx;
    const o: Corte = {
      X,
      y: q.y,
      s: q.s,
      r: r[i],
      m,
      c: [x, q.y],
      e1: [x + nx * m1, q.y + ny * m1],
      e2: [x - nx * m2, q.y - ny * m2],
      tapado1: false,
      tapado2: false,
    };
    if (q.ex >= 0 && exacta > 0) {
      const en = ([a, b]: readonly [Punto, Punto]): Punto => [mezcla(a[0], b[0], q.ex), mezcla(a[1], b[1], q.ex)];
      const [p2, p1] = PUNTAS[lado].map(en);
      const [z1, z2] = lado === 'izq' ? [p1, p2] : [p2, p1];
      o.e1 = [mezcla(o.e1[0], z1[0], exacta), mezcla(o.e1[1], z1[1], exacta)];
      o.e2 = [mezcla(o.e2[0], z2[0], exacta), mezcla(o.e2[1], z2[1], exacta)];
      o.c = [mezcla(x, (z1[0] + z2[0]) / 2, exacta), mezcla(q.y, (z1[1] + z2[1]) / 2, exacta)];
    }
    if (abre && q.ex >= 0) {
      // El tirón: las dos puntas se abren a la vez, cada una hacia su lado.
      const ang = -g * abre * (0.4 + 0.6 * q.ex) * RAD;
      const cs = Math.cos(ang);
      const sn = Math.sin(ang);
      for (const w of ['e1', 'c', 'e2'] as const) {
        const a = o[w][0] - EJE;
        const b = o[w][1] - 44;
        o[w] = [EJE + a * cs - b * sn, 44 + a * sn + b * cs];
      }
    }
    // Con el ojo ya cerrado, su borde de dentro no se ve; con el nudo apretado, tampoco lo que queda tras la cara.
    o.tapado1 = i >= OJO && i < PUNTA && recoge(aprieta) > 0.9;
    o.tapado2 =
      o.tapado1 || (aprieta > 0 && g * (o.e2[0] - EJE) > -0.6 && (m2 < 0.6 * m || (i >= OJO && i < OJO + TRAMOS[3])));
    return o;
  });
}

const fx = (p: Punto): string => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`;
const linea = (ps: readonly Punto[]): string => ps.map(fx).join('L');

interface PuntoBorde {
  readonly p: Punto;
  readonly tapado: boolean;
}
const bordeDe = (ps: readonly Corte[], k: 'e1' | 'e2'): PuntoBorde[] =>
  ps.map((q) => ({ p: q[k], tapado: k === 'e1' ? q.tapado1 : q.tapado2 }));

/** Línea que se interrumpe en los puntos tapados. */
function trazo(ps: readonly PuntoBorde[]): string {
  let s = '';
  let salta = false;
  for (const { p, tapado } of ps) {
    if (tapado) {
      salta = true;
    } else {
      s += (s && (salta ? 'M' : 'L')) + fx(p);
      salta = false;
    }
  }
  return s;
}

const entreBordes = (ps: readonly Corte[], a: Borde, b: Borde): string =>
  ps.length < 2 ? '' : `M${linea([...ps.map((q) => q[a]), ...ps.map((q) => q[b]).reverse()])}Z`;

/** Borde de un trozo: cerrado solo en los extremos de verdad (el de fuera, con su esquina redondeada; la punta, recta). */
function borde(ps: readonly Corte[], fuera: boolean, horario = false): string {
  const e1 = bordeDe(ps, 'e1');
  const e2 = bordeDe(ps, 'e2');
  if (!fuera) return `M${trazo([...e1, ...e2.reverse()])}`;
  const mete = (a: Punto, z: Punto): Punto => {
    const l = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
    return [a[0] + ((z[0] - a[0]) * 3) / l, a[1] + ((z[1] - a[1]) * 3) / l];
  };
  const P = e1[0].p;
  const Q = e2[0].p;
  const arco = (z: Punto): string => `A3 3 0 0 ${horario ? 1 : 0} ${fx(z)}`;
  const ida = linea([...e1.slice(1).reverse().map((q) => q.p), mete(P, e1[1].p)]);
  return `M${ida}${arco(mete(P, Q))}L${fx(mete(Q, P))}${arco(mete(Q, e2[1].p))}L${trazo(e2.slice(1))}`;
}

/** Trozo de cinta entre dos distancias a su extremo de fuera: rayitas y rayas doradas. */
function franja(ps: readonly Corte[], d1: number, d2: number, i: Borde, j: Borde): string {
  const en = (s: number): ((k: Borde) => Punto) => {
    const n = Math.max(1, ps.findIndex((q) => q.s >= s));
    const a = ps[n - 1];
    const b = ps[n];
    const t = (s - a.s) / (b.s - a.s || 1);
    return (k) => [mezcla(a[k][0], b[k][0], t), mezcla(a[k][1], b[k][1], t)];
  };
  const a = en(d1);
  const b = en(d2);
  return `M${linea([a(i), b(i), b(j), a(j)])}Z`;
}

interface Cruce {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly m: number;
}

/**
 * La cara del nudo nace del trozo de tira que pasa por delante en el cruce. Suma (de Minkowski) de ese trozo y del
 * rectángulo del dibujo: los lados en diagonal menguan mientras crecen los rectos, y nunca aparece ni gira una caja.
 */
function caraNudo(k: number, { x, y, r, m }: Cruce, escala: number) {
  const L = 14;
  const lados: { a: number; b: number; largo: boolean }[] = [];
  const u = [Math.cos(r), Math.sin(r)];
  const pon = (a: number, b: number, f: number, largo = false): void => {
    if (f > 1e-4) lados.push({ a: a * f * escala, b: b * f * escala, largo });
  };
  for (const g of [1, -1]) {
    pon(2 * L * u[0] * g, 2 * L * u[1] * g, 1 - k, true);
    pon(-2 * m * u[1] * g, 2 * m * u[0] * g, 1 - k);
    pon(38 * g, 0, k);
    pon(0, 34 * g, k);
    for (let i = 0; i < 12; i++) {
      const a = ((i % 6) * 15 + (i > 5 ? 90 : 0)) * RAD;
      const b = a + 15 * RAD;
      pon(9 * (Math.sin(b) - Math.sin(a)) * g, 9 * (Math.cos(a) - Math.cos(b)) * g, k);
    }
  }
  lados.sort((p, q) => Math.atan2(p.b, p.a) - Math.atan2(q.b, q.a));
  const ps: Punto[] = [];
  let px = 0;
  let py = 0;
  for (const { a, b } of lados) {
    ps.push([px, py]);
    px += a;
    py += b;
  }
  const xs = ps.map((p) => p[0]);
  const ys = ps.map((p) => p[1]);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const my = (Math.min(...ys) + Math.max(...ys)) / 2;
  const forma = ps.map((p): Punto => [p[0] - mx + x, p[1] - my + y]);
  const tras = (i: number): Punto => forma[(i + 1) % forma.length];
  // Mitad del color 1: la línea de la tira, que va de su diagonal a la horizontal del dibujo.
  const ang = mezcla(r, 0, k);
  const nx = -Math.sin(ang);
  const ny = Math.cos(ang);
  const mitad: Punto[] = [];
  forma.forEach((p, i) => {
    const q = tras(i);
    const a = (p[0] - x) * nx + (p[1] - y) * ny;
    const b = (q[0] - x) * nx + (q[1] - y) * ny;
    if (a >= 0) mitad.push(p);
    if (a * b < 0) mitad.push([mezcla(p[0], q[0], a / (a - b)), mezcla(p[1], q[1], a / (a - b))]);
  });
  // El pliegue empieza siendo el borde de abajo de ese trozo y acaba en la diagonal del dibujo.
  const rp = mezcla(r, 45 * RAD, k);
  const lp = mezcla(L, 28.28, k) * escala;
  const sep = m * (1 - k);
  const cx = x - Math.sin(rp) * sep;
  const cy = y + Math.cos(rp) * sep;
  const dx = Math.cos(rp) * lp;
  const dy = Math.sin(rp) * lp;
  return {
    forma: `M${linea(forma)}Z`,
    largos: lados.map((l, i) => (l.largo ? `M${linea([forma[i], tras(i)])}` : '')).join(''),
    mitad: `M${linea(mitad)}Z`,
    pliegue: `M${fx([cx - dx, cy - dy])}L${fx([cx + dx, cy + dy])}`,
  };
}

/** Un cinturón tal como lo necesita el dibujo: colores siempre puestos y sus rayas. */
export interface ColoresCinturon {
  readonly c1: string;
  readonly c2: string;
  /** Rayas doradas de PUM y DAN. */
  readonly doradas: number;
}

export function coloresDe(g: GradoCelebrado): ColoresCinturon {
  const c1 = g.color1 || COLOR_SIN_DATO;
  return { c1, c2: g.color2 || c1, doradas: franjasDoradas(g.codigo) };
}

/** Colores del confeti del cinturón nuevo: los suyos, blanco y crema (en PUM y DAN, negro y dorado). */
export function coloresConfeti({ c1, c2, doradas }: ColoresCinturon): string[] {
  return doradas ? ['#121212', '#d9a12a', '#ffffff', '#121212', '#fff6dc'] : [c1, c2, '#ffffff', c1, c2, '#fff6dc'];
}

/**
 * Capas, de atrás adelante: las dos puntas (a, b), la banda derecha (c) con sus rayas (halo `oh` y `or`), la banda
 * izquierda (d) y la cara del nudo (n, con sus lados largos `lb` y el pliegue `np`). El 2 y el 1 son las mitades de cada
 * color; la b, el borde.
 */
export const CAPAS = [
  'a2', 'a1', 'ab', 'b2', 'b1', 'bb', 'c2', 'c1', 'oh', 'or', 'cb', 'd2', 'd1', 'db', 'n2', 'n1', 'nb', 'lb', 'np',
] as const;
export type CapaCinta = (typeof CAPAS)[number];

export interface OpcionesCambio {
  readonly viejo: ColoresCinturon | null;
  readonly nuevo: ColoresCinturon;
  /** El viejo se va con sus cinco rayitas (salvo PUM y DAN, que llevan las doradas). */
  readonly rayitas: boolean;
  /** Pantalla a cada lado del dibujo. */
  readonly margen: number;
  /** Cuánto sube mientras cuelga suelto, para no tapar el botón. */
  readonly alza: number;
}

export interface FotogramaCinturon {
  readonly colores: ColoresCinturon;
  readonly colorRayas: string;
  readonly trazados: Readonly<Record<CapaCinta, string>>;
  /** Opacidad de la cara del nudo: la de sus lados largos es la contraria. `null` mientras no hay nudo. */
  readonly nudo: number | null;
  /** Desplazamiento vertical del dibujo, en % de su alto. */
  readonly sube: number;
}

/** El cinturón en el segundo `t` del cambio. */
export function fotogramaCinturon(t: number, o: OpcionesCambio): FotogramaCinturon {
  const sale = !!o.viejo && t < RELEVO;
  const g = sale && o.viejo ? o.viejo : o.nuevo;
  const en = (a: keyof typeof T, b: keyof typeof T): number => entre((t - T[a]) / (T[b] - T[a]));
  const lejania = 320 + o.margen;
  let giro: number;
  let aprieta: number;
  let lejos: number;
  let abre = 0;
  let tira = 0;
  let escala = 1;
  if (sale) {
    aprieta = 1 - suave(en('afloja', 'flojo'));
    giro = 1 - suave(en('desenrosca', 'suelto'));
    lejos = lejania * acelera(en('retira', 'fuera'));
  } else {
    lejos = lejania * (1 - frena(en('entra', 'llega')));
    giro = suave(en('enrosca', 'enroscado'));
    aprieta = en('aprieta', 'tiron') ** 1.8;
    const r = t < T.tiron ? aprieta ** 3 : asienta(t);
    abre = TIRON.abre * r;
    tira = TIRON.tira * r;
    escala = 1 - TIRON.escala * r;
  }

  const pts = eje({ giro, aprieta, lejos, t });
  const I = cinta('izq', pts, { aprieta, tira, abre });
  const D = cinta('der', pts, { aprieta, tira, abre });
  const n = pts.length;
  // Cruces con el eje: en el primero pasa delante la izquierda; en el segundo, la derecha. El cambio va en lo más hondo del ojo.
  const i1 = I.findIndex((q, i) => i > 0 && q.X <= 0 && I[i - 1].X > 0);
  const i2 = i1 < 0 ? -1 : I.findIndex((q, i) => i > i1 && q.X >= 0 && I[i - 1].X < 0);
  let medio = n - 2;
  if (i1 > 0) {
    for (let i = i1; i < (i2 < 0 ? n - 1 : i2); i++) if (I[i].X < I[medio].X || medio > (i2 < 0 ? n : i2)) medio = i;
  }
  medio = Math.min(medio, n - 2);
  const I1 = I.slice(0, medio + 1);
  const I2 = I.slice(medio);
  const D1 = D.slice(0, medio + 1);
  const D2 = D.slice(medio);
  // A dos colores, la punta izquierda sale del segundo cruce por el revés: el cambio va tapado por la otra tira.
  const vuelta = i2 < 0 ? I2.length : i2 - medio;

  const cuantas = g.doradas || (sale && o.rayitas ? 5 : 0);
  let halos = '';
  let rayas = '';
  for (let i = 0; i < cuantas; i++) {
    const x = 10 + 19 * i;
    rayas += franja(D1, x, x + 11, 'e1', 'e2');
    if (!g.doradas) {
      if (necesitaHalo(g.c2)) halos += franja(D1, x - 2, x + 13, 'e1', 'c');
      if (necesitaHalo(g.c1)) halos += franja(D1, x - 2, x + 13, 'c', 'e2');
    }
  }

  const cara = suave((recoge(aprieta) - 0.15) / 0.7);
  let nudo: ReturnType<typeof caraNudo> | null = null;
  if (cara > 0 && i1 > 0) {
    const a = I[i1 - 1];
    const b = I[i1];
    const k = a.X / (a.X - b.X);
    const cruce = { x: EJE, y: mezcla(mezcla(a.y, b.y, k), 34, cara), r: mezcla(a.r, b.r, k), m: mezcla(a.m, b.m, k) };
    nudo = caraNudo(cara, cruce, escala);
  }

  return {
    colores: g,
    colorRayas: g.doradas ? DORADO : '#000',
    trazados: {
      a2: entreBordes(I2, 'e1', 'e2'),
      a1: entreBordes(I2.slice(0, vuelta + 1), 'c', 'e2') + entreBordes(I2.slice(vuelta), 'c', 'e1'),
      ab: borde(I2, false),
      b2: entreBordes(D2, 'e1', 'e2'),
      b1: entreBordes(D2, 'c', 'e2'),
      bb: borde(D2, false),
      c2: entreBordes(D1, 'e1', 'e2'),
      c1: entreBordes(D1, 'c', 'e2'),
      oh: halos,
      or: rayas,
      cb: borde(D1, true, true),
      d2: entreBordes(I1, 'e1', 'e2'),
      d1: entreBordes(I1, 'c', 'e2'),
      db: borde(I1, true, false),
      n2: nudo?.forma ?? '',
      n1: nudo?.mitad ?? '',
      nb: nudo?.forma ?? '',
      lb: nudo?.largos ?? '',
      np: nudo?.pliegue ?? '',
    },
    nudo: nudo ? suave(cara / 0.3) : null,
    sube: (-o.alza * suave(1 - aprieta)) / 1.28,
  };
}

/** El dibujo de la hoja partido en lo que se mueve por separado al volar: la banda, las dos puntas y el nudo. */
export interface PiezasReposo {
  readonly tela: readonly ElementoCinturon[];
  readonly puntas: readonly [readonly ElementoCinturon[], readonly ElementoCinturon[]];
  readonly nudo: readonly ElementoCinturon[];
}

/**
 * El cinturón atado y quieto es el mismo dibujo de la hoja «Tu cinturón» (`dibujoCinturon`). Solo cambia la mitad de
 * abajo del nudo, que aquí sigue la esquina redondeada: en grande, la recta de la hoja asomaría por fuera del borde.
 */
export function piezasReposo(g: GradoCelebrado, medias: number | null): PiezasReposo {
  const e = dibujoCinturon({ color1: g.color1, color2: g.color2, codigoGrado: g.codigo, medias });
  const [fondo, mitad, ...resto] = e.slice(-4);
  const abajo: ElementoCinturon = {
    etiqueta: 'path',
    atributos: { d: 'M62 34h56v17a9 9 0 0 1-9 9h-38a9 9 0 0 1-9-9z', fill: mitad.atributos['fill'] },
  };
  return { puntas: [e.slice(0, 3), e.slice(3, 6)], tela: e.slice(6, -4), nudo: [fondo, abajo, ...resto] };
}
