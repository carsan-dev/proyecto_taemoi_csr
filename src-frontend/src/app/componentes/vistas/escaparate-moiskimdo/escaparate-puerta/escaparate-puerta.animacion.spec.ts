import { estadoPuerta, progresoPuerta, suavizar, tramo } from './escaparate-puerta.animacion';

/** Compara campo a campo con tolerancia (los tramos cortan en decimales que no son exactos en coma flotante). */
function cerca(real: object, esperado: Record<string, number>): void {
  for (const [clave, valor] of Object.entries(esperado)) {
    expect((real as Record<string, number>)[clave]).withContext(clave).toBeCloseTo(valor, 6);
  }
}

describe('Animación de «La puerta» (funciones puras)', () => {
  describe('progresoPuerta', () => {
    it('va de 0 a 1 mientras el contenedor alto recorre lo que sobra del escenario', () => {
      // Contenedor de 1900 px con un escenario de 1000: 900 px de recorrido.
      expect(progresoPuerta(0, 1900, 1000)).toBe(0);
      expect(progresoPuerta(-450, 1900, 1000)).toBe(0.5);
      expect(progresoPuerta(-900, 1900, 1000)).toBe(1);
    });

    it('se queda en 0 antes de llegar y en 1 al pasarla', () => {
      expect(progresoPuerta(300, 1900, 1000)).toBe(0);
      expect(progresoPuerta(-2000, 1900, 1000)).toBe(1);
    });

    it('sin recorrido (contenedor no más alto que el escenario, como con menos movimiento) no hay progreso', () => {
      expect(progresoPuerta(0, 1000, 1000)).toBeNull();
      expect(progresoPuerta(-100, 800, 1000)).toBeNull();
    });
  });

  describe('suavizar y tramo (la curva de la maqueta)', () => {
    it('suavizar es la curva cúbica de entrada y salida', () => {
      expect(suavizar(0)).toBe(0);
      expect(suavizar(0.5)).toBe(0.5);
      expect(suavizar(1)).toBe(1);
      expect(suavizar(0.25)).toBeCloseTo(4 * 0.25 ** 3, 10);
      expect(suavizar(0.75)).toBeCloseTo(1 - (-2 * 0.75 + 2) ** 3 / 2, 10);
    });

    it('tramo recorta fuera de su intervalo y suaviza dentro', () => {
      expect(tramo(0.1, 0.2, 0.4)).toBe(0);
      expect(tramo(0.5, 0.2, 0.4)).toBe(1);
      expect(tramo(0.3, 0.2, 0.4)).toBeCloseTo(0.5, 6);
    });
  });

  describe('estadoPuerta', () => {
    it('al principio: fachada entera, titular y aviso visibles, nombre oculto, interior ampliado', () => {
      const e = estadoPuerta(0);
      cerca(e.fachada, { escala: 1, opacidad: 1 });
      expect(e.interior.escala).toBe(1.18);
      cerca(e.titular, { opacidad: 1, desplazamiento: 0 });
      expect(e.aviso.opacidad).toBe(1);
      cerca(e.nombre, { opacidad: 0, escala: 1.06 });
    });

    it('0–0,08: la fachada retrocede hasta 0,985', () => {
      expect(estadoPuerta(0.04).fachada.escala).toBeCloseTo(1 - 0.015 * 0.5, 10);
      expect(estadoPuerta(0.08).fachada.escala).toBeCloseTo(0.985, 10);
    });

    it('0,08–0,80: zoom de la fachada hasta 14', () => {
      expect(estadoPuerta(0.44).fachada.escala).toBeCloseTo(0.985 + (14 - 0.985) * 0.5, 10);
      expect(estadoPuerta(0.8).fachada.escala).toBeCloseTo(14, 10);
      expect(estadoPuerta(1).fachada.escala).toBeCloseTo(14, 10);
    });

    it('0,60–0,80: la fachada se desvanece', () => {
      expect(estadoPuerta(0.6).fachada.opacidad).toBeCloseTo(1, 6);
      expect(estadoPuerta(0.7).fachada.opacidad).toBeCloseTo(0.5, 10);
      expect(estadoPuerta(0.8).fachada.opacidad).toBeCloseTo(0, 6);
    });

    it('0,05–0,30: el titular se desvanece subiendo 24 px', () => {
      cerca(estadoPuerta(0.05).titular, { opacidad: 1, desplazamiento: 0 });
      const medio = estadoPuerta(0.175).titular;
      expect(medio.opacidad).toBeCloseTo(0.5, 10);
      expect(medio.desplazamiento).toBeCloseTo(-12, 10);
      cerca(estadoPuerta(0.3).titular, { opacidad: 0, desplazamiento: -24 });
    });

    it('0–0,15: «Baja para entrar» se desvanece', () => {
      expect(estadoPuerta(0.075).aviso.opacidad).toBeCloseTo(0.5, 10);
      expect(estadoPuerta(0.15).aviso.opacidad).toBeCloseTo(0, 6);
    });

    it('0,45–1: el interior pasa de 1,18 a 1', () => {
      expect(estadoPuerta(0.45).interior.escala).toBeCloseTo(1.18, 6);
      expect(estadoPuerta(0.725).interior.escala).toBeCloseTo(1.09, 10);
      expect(estadoPuerta(1).interior.escala).toBeCloseTo(1, 6);
    });

    it('0,72–0,90: aparece el nombre de la escuela (escala 1,06 → 1)', () => {
      cerca(estadoPuerta(0.72).nombre, { opacidad: 0, escala: 1.06 });
      const medio = estadoPuerta(0.81).nombre;
      expect(medio.opacidad).toBeCloseTo(0.5, 10);
      expect(medio.escala).toBeCloseTo(1.03, 10);
      cerca(estadoPuerta(0.9).nombre, { opacidad: 1, escala: 1 });
    });

    it('recorta el progreso fuera de 0–1', () => {
      expect(estadoPuerta(-1)).toEqual(estadoPuerta(0));
      expect(estadoPuerta(2)).toEqual(estadoPuerta(1));
    });
  });
});
