import { InjectionToken } from '@angular/core';

/**
 * Avión de papel del botón de enviar (boceto «fase2-movimiento», pieza 6). Mientras dura el envío el avión hace rizos
 * (único bucle permitido: indica progreso) y deja una estela de rayas; al llegar la respuesta acaba el rizo en curso
 * (el primero siempre entero) y, si fue bien, sale volando en arco hacia la derecha; si falló, vuelve a su sitio.
 *
 * Va por JS (`requestAnimationFrame`) porque el avión y su estela leen la misma posición en cada cuadro. Solo cambia
 * transform y opacity: el avión se traslada y gira; cada raya de la estela, fija en su sitio, se enciende o se apaga.
 * Geometría y tiempos copiados del boceto (`crearVuelo`, `RIZO_T`, `medirSalida`).
 */

/** Fotogramas, hora y preferencia de movimiento: el del navegador, o uno manual en los tests. */
export interface RelojAvion {
  pedir(cb: (t: number) => void): number;
  cancelar(id: number): void;
  ahora(): number;
  reducido(): boolean;
}

export const RELOJ_AVION = new InjectionToken<RelojAvion>('RELOJ_AVION', {
  providedIn: 'root',
  factory: () => ({
    pedir: (cb) => requestAnimationFrame(cb),
    cancelar: (id) => cancelAnimationFrame(id),
    ahora: () => performance.now(),
    reducido: () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  }),
});

export const RIZO_MS = 900;
export const SALIDA_MS = 500;
export const VUELTA_MS = 160;
const ESCALA_MS = 160;
/** Margen sobre un rizo y la salida antes de que el tope de seguridad entregue el resultado. */
const TOPE_EXTRA_MS = 500;

// Rizo de 9 px de radio con el centro 9 px a la izquierda del icono, en la línea media del botón y del texto: el avión
// en reposo es su punto derecho, así que el rizo queda en el hueco del icono, centrado en vertical.
const R = 9;
const C = 2 * Math.PI * R;
/** En vuelo el avión encoge un poco para caber en el botón. */
const ESCALA = 0.8;
/** Estela: 10 rayas por rizo, rayas de 2 px (más las puntas redondas). */
const N = 10;
const PASO = C / N;
const RAYA = 2;
/** La estela empieza 4 px detrás del centro (la cola) y mide 34 px como mucho (5-6 rayas). */
const COLA = 4;
const LARGO = 34;
/** En reposo el morro mira arriba a la derecha; en el rizo, hacia donde vuela. */
const GIRO_DESPEGUE = -45;
/** Salida: arco de 160 px a la derecha y 58 hacia arriba (186 px de recorrido). */
const SALIDA_DX = 160;

/** Curva bezier cúbica como función de progreso (las de entrada y salida de la web, desde JS). */
function curva(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const b = (t: number, p1: number, p2: number) => 3 * (1 - t) * (1 - t) * t * p1 + 3 * (1 - t) * t * t * p2 + t * t * t;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0,
      hi = 1,
      t = x;
    for (let i = 0; i < 24; i++) {
      t = (lo + hi) / 2;
      if (b(t, x1, x2) < x) lo = t;
      else hi = t;
    }
    return b(t, y1, y2);
  };
}
const fEntra = curva(0.16, 1, 0.3, 1);
const fSale = curva(0.4, 0, 1, 1);

// Ritmo de un rizo: el avión arranca en el punto derecho del rizo (su sitio en reposo) subiendo, pasa por arriba a la
// mitad de velocidad y baja deprisa. Velocidad v² = 1 − 0,375·(1 − cos α), α medido desde el punto más bajo del rizo.
// RIZO_T[i] = fracción del tiempo del rizo en que lleva i·10° recorridos.
const RIZO_T = (() => {
  const marcas = [0];
  let t = 0;
  for (let i = 1; i <= 36; i++) {
    const a = ((90 + (i - 0.5) * 10) * Math.PI) / 180;
    t += 1 / Math.sqrt(1 - 0.375 * (1 - Math.cos(a)));
    marcas.push(t);
  }
  return marcas.map((m) => m / t);
})();
function gradosRizo(f: number): number {
  let i = 1;
  while (i < 36 && RIZO_T[i] < f) i++;
  return (i - 1 + (f - RIZO_T[i - 1]) / (RIZO_T[i] - RIZO_T[i - 1])) * 10;
}
/** Punto del rizo tras recorrer d px (sube por la derecha), con el origen en el centro del icono en reposo. */
function enRizo(d: number): [number, number] {
  const g = -d / R;
  return [-R + R * Math.cos(g), R * Math.sin(g)];
}
// Velocidad al acabar un rizo (último tramo de 10°), en px por ms de salida: la salida arranca a esa velocidad y
// acelera de forma constante hasta el final, así no hay frenazo ni tirón al dejar el rizo.
const ARRANQUE = ((R * Math.PI) / 18 / ((1 - RIZO_T[35]) * RIZO_MS)) * SALIDA_MS;

interface PuntoSalida {
  x: number;
  y: number;
  l: number;
}
interface Raya {
  d: number;
  el: SVGLineElement;
}

export type FaseVuelo = 'rizo' | 'sale' | 'vuelve' | null;

export interface PiezasAvion {
  boton: HTMLElement;
  /** `.vuelo`: capa del avión y la estela, encima de los campos y sin recibir clics. */
  capa: HTMLElement;
  avion: HTMLElement;
  estela: SVGSVGElement;
}

export class VueloAvion {
  private faseActual: FaseVuelo = null;
  private inicio = 0;
  private largoFase = 0;
  private vueltas = 0;
  private pendiente: { ok: boolean; listo: () => void } | null = null;
  private raf = 0;
  private tope: ReturnType<typeof setTimeout> | undefined;
  private curvaSalida: PuntoSalida[] = [];
  private salida = 0;
  private rayasSalida: Raya[] = [];
  private readonly rayasRizo: Raya[];

  constructor(
    private readonly piezas: PiezasAvion,
    private readonly reloj: RelojAvion,
  ) {
    // Las rayas están fijas en su sitio: aparecen cuando la cola del avión las deja atrás y se apagan al quedar fuera
    // del largo.
    this.rayasRizo = Array.from({ length: N }, (_, k) => ({
      d: k * PASO,
      el: this.raya(enRizo(k * PASO), enRizo(k * PASO + RAYA)),
    }));
    this.trazarSalida(1);
  }

  get fase(): FaseVuelo {
    return this.faseActual;
  }

  /** Empieza a rizar desde el icono en reposo. Con movimiento reducido, el avión se queda quieto. */
  despegar(): void {
    this.reposo();
    this.soltarAviso();
    this.vueltas = 0;
    if (this.reloj.reducido()) return;
    this.trazarSalida(this.medirSalida());
    this.empezar('rizo', RIZO_MS, this.reloj.ahora());
    this.raf = this.reloj.pedir(this.bucle);
  }

  /**
   * Llega la respuesta: `listo` se llama cuando el avión ha salido (ok) o ha vuelto a su sitio (fallo). Sin vuelo en
   * marcha (movimiento reducido), al momento y en la misma llamada.
   */
  aterrizar(ok: boolean, listo: () => void): void {
    if (this.faseActual !== 'rizo') {
      this.reposo();
      listo();
      return;
    }
    if (document.hidden) {
      // Con la pestaña oculta los fotogramas se detienen: se entrega el resultado sin esperar a la animación.
      this.pendiente = { ok, listo };
      this.entregarYa();
      return;
    }
    this.pendiente = { ok, listo };
    // Red de seguridad: si la animación no entrega el resultado (fotogramas parados), lo entrega el tope. Y si la
    // pestaña se oculta en pleno vuelo, se entrega en el acto.
    this.tope = setTimeout(() => this.entregarYa(), RIZO_MS + SALIDA_MS + TOPE_EXTRA_MS);
    document.addEventListener('visibilitychange', this.alOcultar);
  }

  /** Corta el vuelo (el componente se destruye o el envío se da por acabado) sin avisar. */
  parar(): void {
    this.soltarAviso();
    this.reposo();
  }

  private readonly alOcultar = (): void => {
    if (document.hidden) this.entregarYa();
  };

  /** Quita el aviso pendiente, el temporizador de seguridad y el listener de visibilidad. */
  private soltarAviso(): void {
    this.pendiente = null;
    clearTimeout(this.tope);
    this.tope = undefined;
    document.removeEventListener('visibilitychange', this.alOcultar);
  }

  /** Termina el vuelo sin animar (estado final limpio) y entrega el resultado una sola vez. */
  private entregarYa(): void {
    const listo = this.pendiente?.listo;
    this.soltarAviso();
    this.reposo();
    listo?.();
  }

  private readonly bucle = (ahora: number): void => {
    this.cuadro(ahora);
    if (this.faseActual) this.raf = this.reloj.pedir(this.bucle);
  };

  private cuadro(ahora: number): void {
    const t = Math.min(Math.max((ahora - this.inicio) / this.largoFase, 0), 1);
    if (this.faseActual === 'rizo') {
      // Despegue: el primer rizo arranca parado desde el icono en reposo (mismo sitio, tamaño y giro en el cuadro 0) y
      // coge velocidad (2t² − t³: velocidad 0 al empezar y la normal al acabar el rizo); a la vez encoge de 1 a 0,8 y
      // endereza el morro hacia arriba en 160 ms.
      const primero = this.vueltas === 0;
      const d = (this.vueltas + gradosRizo(primero ? 2 * t * t - t * t * t : t) / 360) * C;
      const k = primero ? fEntra((ahora - this.inicio) / ESCALA_MS) : 1;
      const [x, y] = enRizo(d);
      this.ponerAvion(x, y, GIRO_DESPEGUE * k - (d / R) * (180 / Math.PI), 1 - (1 - ESCALA) * k, 1);
      this.pintarEstela(d, d, false);
      if (t < 1) return;
      this.vueltas++;
      const pendiente = this.pendiente;
      if (pendiente) this.empezar(pendiente.ok ? 'sale' : 'vuelve', pendiente.ok ? SALIDA_MS : VUELTA_MS, ahora);
      else if (this.reloj.reducido()) this.reposo(); // se pidió menos movimiento en pleno vuelo: para al acabar el rizo
      else this.empezar('rizo', RIZO_MS, ahora);
    } else if (this.faseActual === 'sale') {
      // Sale desde el rizo hacia arriba, cruza el borde del botón y se va arriba a la derecha acelerando. Opaco los dos
      // primeros tercios; en el último se desvanece y encoge de 0,8 a 0,55, y la estela con él.
      const e = ARRANQUE * t + (this.salida - ARRANQUE) * t * t,
        dRizo = this.vueltas * C;
      const q = Math.max(0, (t - 2 / 3) * 3);
      const [x, y, rumbo] = this.enSalida(e);
      this.ponerAvion(x, y, rumbo + 45, ESCALA - 0.25 * q, 1 - q); // el SVG ya apunta a −45° (arriba a la derecha)
      this.piezas.estela.style.opacity = String(1 - q);
      this.pintarEstela(dRizo + e, dRizo, true);
      if (t === 1) this.acabar();
    } else if (this.faseActual === 'vuelve') {
      // Envío fallido: ya está en su sitio; recupera su tamaño y su giro de reposo, y la estela se funde.
      const k = fEntra(t);
      this.ponerAvion(0, 0, GIRO_DESPEGUE * (1 - k), ESCALA + (1 - ESCALA) * k, 1);
      this.piezas.estela.style.opacity = String(1 - fSale(t));
      if (t === 1) this.acabar();
    }
  }

  private acabar(): void {
    this.entregarYa();
  }

  private empezar(fase: Exclude<FaseVuelo, null>, ms: number, ahora: number): void {
    this.faseActual = fase;
    this.inicio = ahora;
    this.largoFase = ms;
    this.piezas.capa.classList.toggle('saliendo', fase === 'sale');
  }

  private reposo(): void {
    this.reloj.cancelar(this.raf);
    this.faseActual = null;
    const { capa, avion, estela } = this.piezas;
    capa.classList.remove('saliendo');
    avion.style.transform = '';
    avion.style.opacity = '';
    estela.style.opacity = '';
    for (const r of [...this.rayasRizo, ...this.rayasSalida]) r.el.style.opacity = '0';
  }

  private ponerAvion(x: number, y: number, grados: number, escala: number, opacidad: number): void {
    const { avion } = this.piezas;
    avion.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${grados.toFixed(1)}deg) scale(${escala.toFixed(3)})`;
    avion.style.opacity = String(opacidad);
  }

  private pintarEstela(d: number, dRizo: number, saliendo: boolean): void {
    const fin = d - COLA,
      ini = fin - LARGO;
    for (const r of this.rayasRizo) {
      const m = Math.floor((Math.min(fin, dRizo) - r.d - RAYA) / C); // última pasada del avión que ya dejó atrás la raya
      r.el.style.opacity = m >= 0 && r.d + m * C >= ini ? '1' : '0';
    }
    for (const r of this.rayasSalida) {
      const x = dRizo + r.d;
      r.el.style.opacity = saliendo && x + RAYA <= fin && x >= ini ? '1' : '0';
    }
  }

  // Salida: arco amplio que parte del punto derecho del rizo hacia arriba (sin cambio de rumbo), cruza pronto el borde
  // superior del botón y se tumba a la derecha hasta volar casi horizontal. Bezier cúbica (0,0) → (0,−40) → (35,−52) →
  // (160,−58), muestreada para recorrerla por longitud; `fx` la estrecha si no cabe en la hoja.
  private trazarSalida(fx: number): void {
    const pts: PuntoSalida[] = [];
    for (let i = 0; i <= 80; i++) {
      const t = i / 80,
        u = 1 - t;
      pts.push({
        x: fx * (3 * u * t * t * 35 + t * t * t * SALIDA_DX),
        y: 3 * u * u * t * -40 + 3 * u * t * t * -52 + t * t * t * -58,
        l: 0,
      });
    }
    let l = 0;
    pts.forEach((p, i) => {
      if (i) l += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
      p.l = l;
    });
    this.curvaSalida = pts;
    this.salida = l;
    this.rayasSalida.forEach((r) => r.el.remove());
    this.rayasSalida = Array.from({ length: Math.ceil(this.salida / PASO) }, (_, j) => {
      const [x1, y1] = this.enSalida(j * PASO),
        [x2, y2] = this.enSalida(j * PASO + RAYA);
      return { d: j * PASO, el: this.raya([x1, y1], [x2, y2]) };
    });
  }

  /** Si a la derecha del icono no caben 160 px + medio avión dentro de la hoja, el arco se estrecha en proporción. */
  private medirSalida(): number {
    const icono = this.piezas.avion.getBoundingClientRect();
    const hoja = this.piezas.boton.closest('app-escaparate-hoja') ?? document.documentElement;
    const sitio = hoja.getBoundingClientRect().right - (icono.left + icono.width / 2) - 12; // medio avión y un margen
    return Math.max(0.3, Math.min(1, sitio / SALIDA_DX));
  }

  /** [x, y, rumbo en grados] tras recorrer e px de la salida. */
  private enSalida(e: number): [number, number, number] {
    const pts = this.curvaSalida;
    let i = 1;
    while (i < pts.length - 1 && pts[i].l < e) i++;
    const a = pts[i - 1],
      b = pts[i],
      f = Math.min(Math.max((e - a.l) / (b.l - a.l), 0), 1);
    return [a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI];
  }

  private raya([x1, y1]: [number, number], [x2, y2]: [number, number]): SVGLineElement {
    const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l.setAttribute('x1', x1.toFixed(2));
    l.setAttribute('y1', y1.toFixed(2));
    l.setAttribute('x2', x2.toFixed(2));
    l.setAttribute('y2', y2.toFixed(2));
    l.style.opacity = '0';
    this.piezas.estela.append(l);
    return l;
  }
}
