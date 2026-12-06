import { dibujoCinturon, marcadoCinturon, necesitaHalo } from './cinturon-dibujo';

/** Colores del catálogo (V30__catalogo_visual.sql) usados en el boceto fase3-bloque1. */
const GRADOS: Record<string, { c1: string; c2?: string }> = {
  BLANCO: { c1: '#FFFFFF' },
  BLANCO_AMARILLO: { c1: '#FFFFFF', c2: '#FFFF00' },
  AMARILLO: { c1: '#FFFF00' },
  NARANJA_VERDE: { c1: '#FFA500', c2: '#008000' },
  NEGRO_1_DAN: { c1: '#000000' },
};

/** Copia literal de `cinturonSVG` del boceto fase3-bloque1 (oráculo del spec). */
function cinturonSVGBoceto(codigo: string, medias: number | null): string {
  const MEDIAS_COMPLETAS = 10;
  const franjasDoradas = (c: string) => {
    const m = /_(\d+)_(PUM|DAN)$/.exec(c || '');
    return m ? Number(m[1]) : 0;
  };
  const halo0 = (hex: string) => {
    const h = hex.replace('#', '');
    const [r, g, b] = [0, 2, 4]
      .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return (l + 0.05) / 0.05 < 3;
  };
  const g = GRADOS[codigo];
  const c1 = g.c1;
  const c2 = g.c2 || g.c1;
  const borde = 'stroke="rgba(18,18,18,0.55)" stroke-width="1.5" stroke-linejoin="round"';
  const y = 16, alto = 36, mitad = alto / 2, x1 = 6, x2 = 334;
  let s = `<svg class="cinturon" viewBox="0 0 340 128" aria-hidden="true" focusable="false">`;
  const punta = (a: number[], b: number[], c: number[], d: number[]) => {
    const m1 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m2 = [(d[0] + c[0]) / 2, (d[1] + c[1]) / 2];
    const p = (pts: number[][]) => pts.map((q) => q.join(',')).join(' ');
    return `<polygon points="${p([a, m1, m2, d])}" fill="${c2}"/><polygon points="${p([m1, b, c, m2])}" fill="${c1}"/><polygon points="${p([a, b, c, d])}" fill="none" ${borde}/>`;
  };
  s += punta([66, 50], [96, 50], [74, 124], [44, 118]);
  s += punta([84, 50], [114, 50], [140, 118], [110, 124]);
  s += `<rect x="${x1}" y="${y}" width="${x2 - x1}" height="${mitad}" fill="${c2}"/><rect x="${x1}" y="${y + mitad}" width="${x2 - x1}" height="${mitad}" fill="${c1}"/>`;
  const ancho = 11, paso = 19, x0 = x2 - 10 - ancho;
  const doradas = franjasDoradas(codigo);
  for (let k = 0; k < doradas; k++) s += `<rect x="${x0 - paso * k}" y="${y}" width="${ancho}" height="${alto}" fill="#D9A12A"/>`;
  if (!doradas && medias !== null) {
    const n = Math.min(MEDIAS_COMPLETAS, Math.max(0, medias));
    const halo = (x: number, yy: number, h: number, color: string) => (halo0(color) ? `<rect x="${x - 2}" y="${yy}" width="${ancho + 4}" height="${h}" fill="#fff"/>` : '');
    for (let k = 0; k < (n + 1) >> 1; k++) {
      const x = x0 - paso * k, media = k === n >> 1 && n & 1;
      s += media ? halo(x, y + mitad, mitad, c1) + `<rect x="${x}" y="${y + mitad}" width="${ancho}" height="${mitad}" fill="#000"/>`
        : halo(x, y, mitad, c2) + halo(x, y + mitad, mitad, c1) + `<rect x="${x}" y="${y}" width="${ancho}" height="${alto}" fill="#000"/>`;
    }
  }
  s += `<rect x="${x1}" y="${y}" width="${x2 - x1}" height="${alto}" rx="3" fill="none" ${borde}/>`;
  s += `<rect x="62" y="8" width="56" height="52" rx="9" fill="${c2}"/><rect x="62" y="34" width="56" height="26" fill="${c1}"/>`;
  s += `<rect x="62" y="8" width="56" height="52" rx="9" fill="none" ${borde}/><path d="M70 14 110 54" stroke="rgba(18,18,18,0.3)" stroke-width="2" stroke-linecap="round"/>`;
  return s + '</svg>';
}

const entrada = (codigo: string, medias: number | null) => ({
  color1: GRADOS[codigo].c1,
  color2: GRADOS[codigo].c2 ?? null,
  codigoGrado: codigo,
  medias,
});

const rallasNegras = (codigo: string, medias: number | null) =>
  dibujoCinturon(entrada(codigo, medias)).filter((e) => e.etiqueta === 'rect' && e.atributos['fill'] === '#000');

describe('Área de Moiskimdo · cinturón dibujado', () => {
  const casos: Array<[string, number | null]> = [
    ['BLANCO', 0],
    ['AMARILLO', 7],
    ['NARANJA_VERDE', 10],
    ['NEGRO_1_DAN', null],
    ['BLANCO_AMARILLO', null],
  ];
  for (const [codigo, medias] of casos) {
    it(`${codigo} con ${medias} medias da el mismo marcado que el boceto`, () => {
      expect(marcadoCinturon(entrada(codigo, medias))).toBe(cinturonSVGBoceto(codigo, medias));
    });
  }

  it('BLANCO 0: sin rallas', () => {
    expect(rallasNegras('BLANCO', 0).length).toBe(0);
  });

  it('AMARILLO 7: 3 rallas enteras desde la punta derecha y la media en la mitad de abajo, sin halo', () => {
    const rallas = rallasNegras('AMARILLO', 7);
    expect(rallas.map((r) => r.atributos['x'])).toEqual([313, 294, 275, 256]);
    expect(rallas.slice(0, 3).every((r) => r.atributos['height'] === 36)).toBeTrue();
    expect(rallas[3].atributos).toEqual(jasmine.objectContaining({ y: 34, height: 18 }));
    const halos = dibujoCinturon(entrada('AMARILLO', 7)).filter((e) => e.atributos['fill'] === '#fff');
    expect(halos.length).toBe(0);
  });

  it('NARANJA_VERDE 10: 5 rallas enteras', () => {
    expect(rallasNegras('NARANJA_VERDE', 10).length).toBe(5);
  });

  it('en un cinturón oscuro las rallas llevan halo blanco en cada mitad que tapan', () => {
    const halos = dibujoCinturon({ color1: '#000000', codigoGrado: 'NEGRO', medias: 3 }).filter(
      (e) => e.atributos['fill'] === '#fff'
    );
    // Ralla entera: halo arriba y abajo; media: solo abajo.
    expect(halos.map((h) => [h.atributos['x'], h.atributos['y']])).toEqual([
      [311, 16],
      [311, 34],
      [292, 34],
    ]);
  });

  it('NEGRO_1_DAN: una raya dorada y ninguna ralla aunque lleguen medias', () => {
    const elementos = dibujoCinturon({ ...entrada('NEGRO_1_DAN', 6) });
    expect(elementos.filter((e) => e.atributos['fill'] === '#D9A12A').length).toBe(1);
    expect(elementos.filter((e) => e.atributos['fill'] === '#000').length).toBe(0);
  });

  it('BLANCO_AMARILLO: dos colores, amarillo arriba y blanco abajo', () => {
    const banda = dibujoCinturon(entrada('BLANCO_AMARILLO', null)).filter(
      (e) => e.etiqueta === 'rect' && e.atributos['x'] === 6 && e.atributos['fill'] !== 'none'
    );
    expect(banda.map((b) => [b.atributos['y'], b.atributos['fill']])).toEqual([
      [16, '#FFFF00'],
      [34, '#FFFFFF'],
    ]);
  });

  it('sin color en el catálogo, gris', () => {
    const banda = dibujoCinturon({ color1: null, codigoGrado: 'X', medias: null });
    expect(banda.some((e) => e.atributos['fill'] === '#CCCCCC')).toBeTrue();
  });

  it('halo: los oscuros sí, los claros no', () => {
    expect(necesitaHalo('#000000')).toBeTrue();
    expect(necesitaHalo('#008000')).toBeFalse();
    expect(necesitaHalo('#FFFF00')).toBeFalse();
  });
});
