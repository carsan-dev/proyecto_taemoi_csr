import { GradoCelebrado } from './celebraciones';
import { CAPAS, INICIO_SIN_VIEJO, OpcionesCambio, T, coloresConfeti, coloresDe, fotogramaCinturon, piezasReposo } from './cinta-cinturon';

const grado = (codigo: string, color1: string | null, color2: string | null = null): GradoCelebrado => ({ codigo, nombre: codigo, color1, color2 });
const NARANJA = grado('NARANJA', '#FFA500');
const VERDE_AZUL = grado('VERDE_AZUL', '#008000', '#0000FF');
const DAN = grado('NEGRO_1_DAN', '#000000');

const opciones = (extra: Partial<OpcionesCambio> = {}): OpcionesCambio => ({
  viejo: coloresDe(NARANJA),
  nuevo: coloresDe(VERDE_AZUL),
  rayitas: true,
  margen: 10,
  alza: 40,
  ...extra,
});
/** Puntos de un trazado sin arcos. */
function puntos(d: string): number[][] {
  const n = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  return Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i], n[2 * i + 1]]);
}
const marco = (d: string) => {
  const ps = puntos(d);
  const xs = ps.map((p) => p[0]);
  const ys = ps.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((n) => Math.round(n));
};
const trozos = (d: string) => (d.match(/M/g) ?? []).length;
const pasaPor = (d: string, [x, y]: number[]) => puntos(d).some((p) => Math.hypot(p[0] - x, p[1] - y) < 0.1);

describe('Geometría del cambio de cinturón', () => {
  it('atado es, punto por punto, el dibujo de la hoja con el nudo en el centro', () => {
    const { trazados, nudo, sube, colores } = fotogramaCinturon(T.fin, opciones());
    expect(colores).toEqual({ c1: '#008000', c2: '#0000FF', doradas: 0 });
    expect(nudo).toBe(1);
    expect(Math.abs(sube)).toBe(0);
    expect(marco(trazados.nb)).toEqual([142, 8, 198, 60]);
    expect(marco(trazados.n1)).toEqual([142, 34, 198, 60]);
    expect(marco(trazados.np)).toEqual([150, 14, 190, 54]);
    // Las puntas acaban en las esquinas del dibujo y la banda, en sus extremos.
    for (const esquina of [[124, 118], [154, 124]]) expect(pasaPor(trazados.a2, esquina)).withContext(`${esquina}`).toBeTrue();
    for (const esquina of [[190, 124], [220, 118]]) expect(pasaPor(trazados.b2, esquina)).withContext(`${esquina}`).toBeTrue();
    expect(marco(trazados.d2).slice(0, 2)).toEqual([6, 16]);
    expect(marco(trazados.c2)[2]).toBe(334);
  });

  it('empieza con el viejo atado y sus cinco rayitas', () => {
    const f = fotogramaCinturon(0, opciones());
    expect(f.colores.c1).toBe('#FFA500');
    expect(f.nudo).toBe(1);
    expect(trozos(f.trazados.or)).toBe(5);
    expect(f.colorRayas).toBe('#000');
    expect(marco(f.trazados.or)).toEqual([237, 16, 324, 52]);
  });

  it('el relevo ocurre con los dos cinturones fuera de la pantalla', () => {
    for (const t of [1.379, 1.381]) {
      const { trazados } = fotogramaCinturon(t, opciones());
      for (const n of CAPAS.filter((c) => c !== 'cb' && c !== 'db')) {
        const fuera = puntos(trazados[n]).every(([x]) => x < -10 || x > 350);
        expect(fuera).withContext(`${n} en ${t}`).toBeTrue();
      }
    }
    expect(fotogramaCinturon(1.379, opciones()).colores.c1).toBe('#FFA500');
    expect(fotogramaCinturon(1.381, opciones()).colores.c1).toBe('#008000');
  });

  it('todos los trazados son números finitos, a 60 por segundo y con cualquier cinturón viejo', () => {
    const rotos: number[] = [];
    for (const viejo of [null, coloresDe(NARANJA), coloresDe(DAN)]) {
      for (let t = 0; t <= T.fin + 0.1; t += 1 / 60) {
        const f = fotogramaCinturon(t, opciones({ viejo }));
        if (/NaN|Infinity|undefined/.test(CAPAS.map((n) => f.trazados[n]).join(''))) rotos.push(t);
      }
    }
    expect(rotos).toEqual([]);
  });

  it('ya en su sitio, la banda no da saltos entre fotogramas', () => {
    let mayor = 0;
    for (let t: number = T.llega; t < T.fin; t += 1 / 60) {
      const [a] = puntos(fotogramaCinturon(t, opciones()).trazados.d2);
      const [b] = puntos(fotogramaCinturon(t + 1 / 60, opciones()).trazados.d2);
      mayor = Math.max(mayor, Math.hypot(a[0] - b[0], a[1] - b[1]));
    }
    expect(mayor).toBeLessThan(6);
  });

  it('sin cinturón anterior solo existe el nuevo, que entra cuando el papel ya ha subido', () => {
    const o = opciones({ viejo: null });
    expect(INICIO_SIN_VIEJO + 0.56).toBeCloseTo(T.entra, 5);
    for (const t of [0, INICIO_SIN_VIEJO, 1.2, 1.5, 3]) expect(fotogramaCinturon(t, o).colores.c1).toBe('#008000');
    expect(marco(fotogramaCinturon(INICIO_SIN_VIEJO, o).trazados.c2)[0]).toBeGreaterThan(340);
    expect(fotogramaCinturon(INICIO_SIN_VIEJO, o).trazados.or).toBe('');
  });

  it('PUM y DAN llevan sus rayas doradas; sin rayitas en el deporte, el viejo no lleva ninguna', () => {
    const dan = fotogramaCinturon(T.fin, opciones({ nuevo: coloresDe(DAN) }));
    expect(trozos(dan.trazados.or)).toBe(1);
    expect(dan.colorRayas).toBe('#D9A12A');
    expect(marco(dan.trazados.or)).toEqual([313, 16, 324, 52]);
    expect(fotogramaCinturon(0, opciones({ rayitas: false })).trazados.or).toBe('');
  });

  it('sobre colores oscuros las rayitas llevan halo blanco', () => {
    expect(fotogramaCinturon(0, opciones()).trazados.oh).toBe('');
    const azul = coloresDe(grado('AZUL', '#0000FF'));
    expect(trozos(fotogramaCinturon(0, opciones({ viejo: azul })).trazados.oh)).toBe(10);
  });

  it('en reposo usa el dibujo de la hoja, por piezas', () => {
    const p = piezasReposo(VERDE_AZUL, null);
    expect(p.puntas.map((x) => x.length)).toEqual([3, 3]);
    expect(p.tela.map((e) => e.atributos['fill'])).toEqual(['#0000FF', '#008000', 'none']);
    expect(p.nudo.map((e) => e.etiqueta)).toEqual(['rect', 'path', 'rect', 'path']);
    expect(p.nudo[1].atributos['fill']).toBe('#008000');
    expect(piezasReposo(DAN, null).tela.some((e) => e.atributos['fill'] === '#D9A12A')).toBeTrue();
  });

  it('colores del confeti: los del cinturón; en PUM y DAN, negro y dorado. Sin color en el catálogo, gris', () => {
    expect(coloresConfeti(coloresDe(VERDE_AZUL)).slice(0, 2)).toEqual(['#008000', '#0000FF']);
    expect(coloresConfeti(coloresDe(DAN))).toContain('#d9a12a');
    expect(coloresDe(grado('X', null))).toEqual({ c1: '#CCCCCC', c2: '#CCCCCC', doradas: 0 });
  });
});
