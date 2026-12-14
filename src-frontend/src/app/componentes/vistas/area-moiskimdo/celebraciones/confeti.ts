/** Confeti de papel del boceto: un lienzo y 120 piezas como mucho. La física va aparte del pintado. */
export const MAX_PIEZAS = 120;
/** Lo más que vive una pieza, en segundos. */
export const VIDA_PIEZA = 5;

export interface PiezaConfeti {
  x: number;
  y: number;
  t: number;
  vx: number;
  vy: number;
  readonly g: number;
  readonly roce: number;
  readonly f: number;
  readonly fase: number;
  readonly vaiven: number;
  giro: number;
  readonly vg: number;
  vuelta: number;
  readonly vv: number;
  readonly a: number;
  readonly tira: boolean;
  readonly color: string;
  /** Papel claro: lleva un borde fino para verse sobre el papel. */
  readonly claro: boolean;
}

export interface Rafaga {
  readonly x: number;
  readonly y: number;
  readonly n: number;
  /** Grados (−90 = arriba). */
  readonly ang: number;
  /** Apertura del abanico, en grados. */
  readonly abre: number;
  readonly fuerza: number;
  readonly colores: readonly string[];
}

export const COLORES_FIESTA = ['#c8102e', '#1f5fbf', '#1e9e4a', '#ffffff', '#e8527a', '#f5921e'] as const;
export const COLORES_TOQUE = ['#c8102e', '#ffc400', '#1e9e4a', '#ffffff', '#e8527a', '#f5921e'] as const;

const esClaro = (c: string): boolean => /^#f/i.test(c) && c.length === 7 && parseInt(c.slice(5), 16) > 200;

/** Las piezas de una ráfaga que caben con las `hay` que ya vuelan. `azar` da números en [0, 1). */
export function piezasDeRafaga(r: Rafaga, hay: number, azar: () => number = Math.random): PiezaConfeti[] {
  const n = Math.max(0, Math.min(r.n, MAX_PIEZAS - hay));
  return Array.from({ length: n }, (_, i) => {
    const a = ((r.ang + (azar() - 0.5) * r.abre) * Math.PI) / 180;
    const v = r.fuerza * (0.45 + azar() * 0.65);
    const color = r.colores[i % r.colores.length];
    const claro = esClaro(color);
    return {
      x: r.x,
      y: r.y,
      t: -azar() * 0.09,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      g: 620 + azar() * 260,
      roce: 1.7 + azar() * 1.1,
      f: 4 + azar() * 4,
      fase: azar() * 6.3,
      vaiven: 26 + azar() * 46,
      giro: azar() * 6.3,
      vg: (azar() - 0.5) * 9,
      vuelta: azar() * 6.3,
      vv: 5 + azar() * 9,
      a: 10 + azar() * 8,
      tira: azar() < 0.22 && !claro,
      color,
      claro,
    };
  });
}

/** Avanza una pieza `dt` segundos; `false` si ya ha salido por abajo o ha cumplido su vida. */
export function avanzaPieza(p: PiezaConfeti, dt: number, alto: number): boolean {
  p.t += dt;
  if (p.t < 0) return true;
  const roce = Math.exp(-p.roce * dt);
  p.vx *= roce;
  p.vy = p.vy * roce + p.g * dt;
  p.x += (p.vx + Math.sin(p.t * p.f + p.fase) * p.vaiven) * dt;
  p.y += p.vy * dt;
  p.giro += p.vg * dt;
  p.vuelta += p.vv * dt;
  return p.y <= alto + 20 && p.t <= VIDA_PIEZA;
}

function pintaPieza(ctx: CanvasRenderingContext2D, p: PiezaConfeti): void {
  const c = Math.cos(p.vuelta);
  const [x, y, w, h] = p.tira ? [-p.a * 0.25, -p.a, p.a * 0.5, p.a * 2] : [-p.a / 2, -p.a * 0.36, p.a, p.a * 0.72];
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.giro);
  ctx.scale(1, Math.abs(c) < 0.08 ? 0.08 : c);
  ctx.globalAlpha = p.t > 4.4 ? Math.max(0, (VIDA_PIEZA - p.t) / 0.6) : 1;
  ctx.fillStyle = p.color;
  ctx.fillRect(x, y, w, h);
  // El revés, en sombra; la cara, con un punto de luz.
  ctx.fillStyle = c < 0 ? (p.claro ? 'rgba(60,50,20,.1)' : 'rgba(0,0,0,.2)') : 'rgba(255,255,255,.12)';
  ctx.fillRect(x, y, w, h);
  if (p.claro) {
    ctx.strokeStyle = 'rgba(90,80,50,.35)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(x, y, w, h);
  }
  ctx.restore();
}

/** Pinta el confeti en un lienzo a pantalla completa. En reposo, el lienzo no ocupa memoria. */
export class LienzoConfeti {
  private piezas: PiezaConfeti[] = [];
  private cuadro = 0;
  private antes = 0;
  private ancho = 0;
  private alto = 0;
  private readonly alEsconder = () => {
    if (document.hidden) this.para();
  };

  constructor(private readonly lienzo: HTMLCanvasElement) {
    this.para();
  }

  get cuantas(): number {
    return this.piezas.length;
  }

  lanza(rafaga: Rafaga): void {
    const ctx = this.lienzo.getContext('2d');
    if (!ctx || document.hidden) return;
    this.mide(ctx);
    this.piezas.push(...piezasDeRafaga(rafaga, this.piezas.length));
    if (!this.cuadro && this.piezas.length) {
      // Al pasar a segundo plano se quita: no quedan piezas congeladas para la vuelta.
      document.addEventListener('visibilitychange', this.alEsconder);
      this.antes = performance.now();
      this.cuadro = requestAnimationFrame((t) => this.paso(ctx, t));
    }
  }

  para(): void {
    document.removeEventListener('visibilitychange', this.alEsconder);
    cancelAnimationFrame(this.cuadro);
    this.cuadro = 0;
    this.piezas = [];
    this.lienzo.width = this.lienzo.height = 0;
  }

  private mide(ctx: CanvasRenderingContext2D): void {
    const d = Math.min(2, window.devicePixelRatio || 1);
    this.ancho = this.lienzo.offsetWidth;
    this.alto = this.lienzo.offsetHeight;
    const w = Math.round(this.ancho * d);
    const h = Math.round(this.alto * d);
    if (this.lienzo.width !== w || this.lienzo.height !== h) {
      this.lienzo.width = w;
      this.lienzo.height = h;
    }
    ctx.setTransform(d, 0, 0, d, 0, 0);
  }

  private paso(ctx: CanvasRenderingContext2D, t: number): void {
    const dt = Math.min(0.034, (t - this.antes) / 1000 || 0.016);
    this.antes = t;
    ctx.clearRect(0, 0, this.ancho, this.alto);
    this.piezas = this.piezas.filter((p) => avanzaPieza(p, dt, this.alto));
    for (const p of this.piezas) if (p.t >= 0) pintaPieza(ctx, p);
    if (this.piezas.length) this.cuadro = requestAnimationFrame((s) => this.paso(ctx, s));
    else this.para();
  }
}
