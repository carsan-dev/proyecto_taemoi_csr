import { LienzoConfeti, MAX_PIEZAS, Rafaga, avanzaPieza, piezasDeRafaga } from './confeti';

const RAFAGA: Rafaga = { x: 10, y: 800, n: 60, ang: -90, abre: 0, fuerza: 1000, colores: ['#c8102e', '#ffffff'] };

describe('Confeti', () => {
  it('reparte los colores y no pasa de 120 piezas', () => {
    const piezas = piezasDeRafaga(RAFAGA, 0);
    expect(piezas.length).toBe(60);
    expect(piezas[0].color).toBe('#c8102e');
    expect(piezas[1].color).toBe('#ffffff');
    expect(piezas[1].claro).toBeTrue();
    expect(piezas.some((p) => p.claro && p.tira)).toBeFalse();
    expect(piezasDeRafaga(RAFAGA, MAX_PIEZAS - 20).length).toBe(20);
    expect(piezasDeRafaga(RAFAGA, MAX_PIEZAS + 5).length).toBe(0);
  });

  it('sale hacia donde apunta, cae y se acaba al salir por abajo o a los 5 s', () => {
    const [p] = piezasDeRafaga({ ...RAFAGA, n: 1 }, 0, () => 0.5);
    expect(p.vy).toBeLessThan(0);
    expect(Math.abs(p.vx)).toBeLessThan(1);
    let cima = p.y;
    let pasos = 0;
    while (avanzaPieza(p, 1 / 60, 820) && pasos++ < 1000) cima = Math.min(cima, p.y);
    expect(cima).toBeLessThan(800);
    expect(p.y > 840 || p.t > 5).toBeTrue();
    expect(pasos).toBeLessThan(310);
  });

  it('el lienzo se para solo o a mano, y en reposo no ocupa', async () => {
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;inset:0;width:200px;height:100px';
    document.body.append(canvas);
    try {
      const lienzo = new LienzoConfeti(canvas);
      lienzo.lanza(RAFAGA);
      expect(lienzo.cuantas).toBe(60);
      expect(canvas.width).toBeGreaterThan(0);
      lienzo.para();
      expect(lienzo.cuantas).toBe(0);
      expect(canvas.width).toBe(0);
      // Nace por debajo del borde: en cuanto avanza, se acaba.
      lienzo.lanza({ ...RAFAGA, y: 4000, fuerza: 0 });
      await new Promise((r) => setTimeout(r, 400));
      expect(lienzo.cuantas).toBe(0);
      expect(canvas.width).toBe(0);
    } finally {
      canvas.remove();
    }
  });
});
