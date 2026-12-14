import { Acto, CAE, SUBE, VAIVEN } from './acto';
import { LienzoConfeti } from './confeti';

export interface Caja {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Lo que comparten las dos escenas: el acto que las mueve, la capa, el confeti y la pantalla Inicio de debajo. */
export interface Escenario {
  readonly acto: Acto;
  /** `div.momento`. */
  readonly momento: HTMLElement;
  readonly confeti: LienzoConfeti;
  /** El host de Inicio: ahí están la cabeza con Maki y la hoja del cinturón. */
  readonly raiz: HTMLElement;
  readonly reducido: boolean;
  /** Llama a `f` cuando el papel empieza a subir de verdad (el primer fotograma puede tardar). */
  readonly enMarcha: (f: () => void) => void;
  readonly ancho: number;
  readonly alto: number;
  /** Mece los banderines. */
  readonly mece: (desde: number, fuerza: number) => void;
}

/** Cómo termina una escena. */
export interface Escena {
  /** Trae a la vista el sitio de la página al que va a volar. Solo se llama con el papel tapándolo todo. */
  trae(): void;
  /** La salida con movimiento. `fin` quita el momento: es obligatorio llamarlo. */
  cierra(fin: () => void): void;
}

/** La capa empieza en la esquina de la ventana: las medidas de la ventana son las suyas. */
export function caja(el: Element): Caja {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

export function desvanece(acto: Acto, el: Element | null, ms: number): Animation | null {
  return acto.anima(el, [{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'linear', fill: 'forwards' });
}

/** Baja el papel y desvanece lo que no viaja. */
export function retira({ acto, momento, alto }: Escenario): void {
  acto.anima(momento.querySelector('.hoja-entera'), [{ transform: 'none' }, { transform: `translateY(${alto + 50}px)` }], {
    duration: 400,
    easing: 'cubic-bezier(.5,0,.8,.4)',
    fill: 'forwards',
  });
  for (const s of ['.texto-momento', '.pie-momento', '.suelo', '.recorte', '.tras']) {
    desvanece(acto, momento.querySelector(s), 130);
  }
}

export function entranPalabras({ acto, momento }: Escenario, desde: number): void {
  momento.querySelectorAll('h2 span').forEach((p, i) =>
    acto.anima(p, [{ opacity: 0, transform: 'translateY(.55em) rotate(4deg)' }, { opacity: 1, transform: 'none' }], {
      duration: 460,
      delay: desde + i * 85,
    })
  );
}

/** Salto con aplastamiento: sube estirada, cae, se aplasta y se asienta con un rebote corto. */
export function salto(acto: Acto, el: Element | null, desde: number, alto: number, duracion: number): void {
  acto.anima(
    el,
    [
      { transform: `translateY(${alto}px) scale(.92,1.1)`, easing: SUBE, offset: 0 },
      { transform: 'translateY(-9%) scale(.96,1.05)', easing: CAE, offset: 0.42 },
      { transform: 'translateY(0) scale(1.1,.87)', easing: SUBE, offset: 0.62 },
      { transform: 'translateY(-2.4%) scale(.985,1.02)', easing: VAIVEN, offset: 0.79 },
      { transform: 'translateY(0) scale(1.02,.98)', easing: VAIVEN, offset: 0.91 },
      { transform: 'none', offset: 1 },
    ],
    { duration: duracion, delay: desde }
  );
}

/** Esconde el original mientras su copia viaja hasta él; al llegar (o al cancelar) vuelve a verse. */
export function oculta(acto: Acto, el: HTMLElement | SVGElement): () => void {
  el.style.opacity = '0';
  const muestra = () => el.style.removeProperty('opacity');
  const quita = acto.alCancelar(muestra);
  return () => {
    quita();
    muestra();
  };
}

/** Lo que dejan libre la cabecera pegada y la barra de navegación del móvil. */
function ventanaLibre(): { arriba: number; abajo: number } {
  const arriba = document.querySelector('.arriba')?.getBoundingClientRect().bottom ?? 0;
  const nav = document.querySelector('.nav-area')?.getBoundingClientRect();
  return { arriba: Math.max(0, arriba), abajo: nav && nav.top > innerHeight / 2 ? nav.top : innerHeight };
}

export function seVe(el: Element): boolean {
  const { arriba, abajo } = ventanaLibre();
  const c = caja(el);
  return c.w > 0 && c.y >= arriba && c.y + c.h <= abajo;
}

/** Desplaza la página, de golpe, hasta que se vea `el`; si cabe, con el principio de `hoja`. */
export function llevaALaVista(el: Element, hoja: Element): void {
  if (seVe(el)) return;
  const { arriba, abajo } = ventanaLibre();
  const c = caja(el);
  const inicio = caja(hoja).y - 24;
  const cabe = c.y + c.h - inicio <= abajo - arriba - 12;
  scrollBy({ top: cabe ? inicio - arriba : c.y + c.h / 2 - (arriba + abajo) / 2, behavior: 'instant' });
}
