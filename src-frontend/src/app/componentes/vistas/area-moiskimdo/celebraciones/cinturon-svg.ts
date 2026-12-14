import { ElementoCinturon, VIEWBOX_CINTURON } from '../logica/cinturon-dibujo';
import { CAPAS, CENTRADO, CapaCinta, FotogramaCinturon, PiezasReposo } from './cinta-cinturon';

const SVG = 'http://www.w3.org/2000/svg';
type Atributos = Readonly<Record<string, string | number>>;

const TRAZO: Atributos = { fill: 'none', stroke: 'rgba(18,18,18,0.55)', 'stroke-width': '1.5', 'stroke-linejoin': 'round' };
const PLIEGUE: Atributos = { fill: 'none', stroke: 'rgba(18,18,18,0.3)', 'stroke-width': '2', 'stroke-linecap': 'round' };

function nodo(etiqueta: string, atributos: Atributos = {}, hijos: readonly Node[] = []): SVGElement {
  const el = document.createElementNS(SVG, etiqueta) as SVGElement;
  for (const [k, v] of Object.entries(atributos)) el.setAttribute(k, String(v));
  el.append(...hijos);
  return el;
}

function lienzo(hijos: readonly Node[]): SVGElement {
  const svg = nodo('svg', { viewBox: VIEWBOX_CINTURON, 'aria-hidden': 'true', focusable: 'false' }, hijos);
  Object.assign(svg.style, { position: 'absolute', inset: '0', display: 'block', width: '100%', height: '100%', overflow: 'visible' });
  return svg;
}

/** El cinturón atado con el nudo en el centro, con cada pieza en su grupo para poder correr el nudo por la banda. */
export interface CinturonFijo {
  readonly svg: SVGElement;
  readonly tela: SVGElement;
  readonly atadura: SVGElement;
  readonly puntas: SVGElement;
  readonly cadaPunta: readonly SVGElement[];
  readonly nudo: SVGElement;
}

export function creaCinturonFijo(piezas: PiezasReposo): CinturonFijo {
  const grupo = (es: readonly ElementoCinturon[]) => nodo('g', {}, es.map((e) => nodo(e.etiqueta, e.atributos)));
  const tela = grupo(piezas.tela);
  const cadaPunta = piezas.puntas.map(grupo);
  const puntas = nodo('g', {}, cadaPunta);
  const nudo = grupo(piezas.nudo);
  const atadura = nodo('g', { transform: `translate(${CENTRADO} 0)` }, [puntas, nudo]);
  return { svg: lienzo([tela, atadura]), tela, atadura, puntas, cadaPunta, nudo };
}

export interface CinturonVivo {
  readonly svg: SVGElement;
  pinta(f: FotogramaCinturon): void;
}

/** El cinturón en movimiento: un `path` por capa, que se repinta en cada fotograma. */
export function creaCinturonVivo(): CinturonVivo {
  const atributos = (n: CapaCinta): Atributos =>
    n.endsWith('b') ? TRAZO : n === 'np' ? PLIEGUE : n === 'oh' ? { fill: '#fff' } : {};
  const el = Object.fromEntries(CAPAS.map((n) => [n, nodo('path', atributos(n))])) as Record<CapaCinta, SVGElement>;
  const svg = lienzo(CAPAS.map((n) => el[n]));
  let puestos: FotogramaCinturon['colores'] | null = null;
  return {
    svg,
    pinta(f) {
      if (puestos !== f.colores) {
        puestos = f.colores;
        for (const n of CAPAS) {
          if (/^[abcdn][12]$/.test(n)) el[n].setAttribute('fill', n.endsWith('2') ? f.colores.c2 : f.colores.c1);
        }
        el.or.setAttribute('fill', f.colorRayas);
      }
      for (const n of CAPAS) el[n].setAttribute('d', f.trazados[n]);
      const opaco = f.nudo ?? 0;
      el.nb.setAttribute('opacity', String(opaco));
      el.np.setAttribute('opacity', String(opaco));
      el.lb.setAttribute('opacity', String(1 - opaco));
      svg.style.transform = f.sube ? `translateY(${f.sube.toFixed(3)}%)` : '';
    },
  };
}
