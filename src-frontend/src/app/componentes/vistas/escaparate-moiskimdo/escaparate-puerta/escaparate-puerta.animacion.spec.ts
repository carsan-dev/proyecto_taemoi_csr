import {
  encuadreCover,
  estadoPuerta,
  FOTOGRAMAS,
  fotogramaCercano,
  indiceFotograma,
  progresoPuerta,
  rutaFotograma,
  suavizar,
  tamanoLienzo,
  tramo,
} from './escaparate-puerta.animacion';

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
    it('al principio: titular, velo y aviso visibles, nombre oculto', () => {
      const e = estadoPuerta(0);
      cerca(e.titular, { opacidad: 1, desplazamiento: 0 });
      expect(e.velo.opacidad).toBe(1);
      expect(e.aviso.opacidad).toBe(1);
      cerca(e.nombre, { opacidad: 0, escala: 1.06 });
    });

    it('ya no hay zoom ni fundido de fotos: solo capas de texto y el velo', () => {
      expect(Object.keys(estadoPuerta(0.5)).sort()).toEqual(['aviso', 'nombre', 'titular', 'velo']);
    });

    it('0,05–0,30: el titular se desvanece subiendo 24 px y el velo se va con él', () => {
      cerca(estadoPuerta(0.05).titular, { opacidad: 1, desplazamiento: 0 });
      const medio = estadoPuerta(0.175);
      expect(medio.titular.opacidad).toBeCloseTo(0.5, 10);
      expect(medio.titular.desplazamiento).toBeCloseTo(-12, 10);
      expect(medio.velo.opacidad).toBeCloseTo(0.5, 10);
      cerca(estadoPuerta(0.3).titular, { opacidad: 0, desplazamiento: -24 });
      expect(estadoPuerta(0.3).velo.opacidad).toBeCloseTo(0, 6);
    });

    it('0–0,15: «Baja para entrar» se desvanece', () => {
      expect(estadoPuerta(0.075).aviso.opacidad).toBeCloseTo(0.5, 10);
      expect(estadoPuerta(0.15).aviso.opacidad).toBeCloseTo(0, 6);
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

  describe('indiceFotograma (paseo de 0,08 a 0,88)', () => {
    for (const total of [90, 80]) {
      it(`con ${total} fotogramas: el primero hasta 0,08 y el último desde 0,88`, () => {
        expect(indiceFotograma(0, total)).toBe(0);
        expect(indiceFotograma(0.08, total)).toBe(0);
        expect(indiceFotograma(0.88, total)).toBe(total - 1);
        expect(indiceFotograma(1, total)).toBe(total - 1);
        expect(indiceFotograma(-3, total)).toBe(0);
        expect(indiceFotograma(3, total)).toBe(total - 1);
      });

      it(`con ${total} fotogramas: mapa lineal, sin suavizar (el paseo grabado ya es lineal)`, () => {
        for (const p of [0.1, 0.25, 0.48, 0.6, 0.77]) {
          expect(indiceFotograma(p, total))
            .withContext(`p=${p}`)
            .toBe(Math.round(((p - 0.08) / 0.8) * (total - 1)));
        }
        // Un cuarto del paseo es un cuarto de los fotogramas (con la curva cúbica sería bastante menos).
        expect(indiceFotograma(0.28, total)).toBe(Math.round(0.25 * (total - 1)));
        // A mitad del paseo, el fotograma central (± medio por el redondeo).
        expect(Math.abs(indiceFotograma(0.48, total) - (total - 1) / 2)).toBeLessThanOrEqual(0.5);
      });

      it(`con ${total} fotogramas: nunca retrocede al avanzar y pasa por todos`, () => {
        let anterior = 0;
        const vistos = new Set<number>();
        for (let i = 0; i <= 10000; i++) {
          const indice = indiceFotograma(i / 10000, total);
          expect(indice).toBeGreaterThanOrEqual(anterior);
          expect(Number.isInteger(indice)).toBeTrue();
          anterior = indice;
          vistos.add(indice);
        }
        expect(vistos.size).toBe(total);
      });
    }

    it('con un solo fotograma siempre es el 0', () => {
      expect(indiceFotograma(0.5, 1)).toBe(0);
    });
  });

  describe('fotogramaCercano', () => {
    const cargados = (total: number, indices: number[]) => Array.from({ length: total }, (_, i) => indices.includes(i));

    it('el pedido si ya está', () => {
      expect(fotogramaCercano(5, cargados(10, [0, 5, 9]))).toBe(5);
    });

    it('si no, el más cercano; a igual distancia, el de atrás', () => {
      expect(fotogramaCercano(5, cargados(10, [0, 7]))).toBe(7);
      expect(fotogramaCercano(5, cargados(10, [2, 9]))).toBe(2);
      expect(fotogramaCercano(5, cargados(10, [3, 7]))).toBe(3);
    });

    it('busca hacia delante cuando atrás no hay ninguno', () => {
      expect(fotogramaCercano(2, cargados(10, [8]))).toBe(8);
    });

    it('null si no hay ninguno cargado', () => {
      expect(fotogramaCercano(4, cargados(10, []))).toBeNull();
    });
  });

  describe('rutaFotograma', () => {
    it('numera desde f-001 con tres cifras y elige la carpeta del juego', () => {
      expect(rutaFotograma('escritorio', 0)).toBe('assets/media/escaparate/puerta/escritorio/f-001.webp');
      expect(rutaFotograma('escritorio', 89)).toBe('assets/media/escaparate/puerta/escritorio/f-090.webp');
      expect(rutaFotograma('movil', 9)).toBe('assets/media/escaparate/puerta/movil/f-010.webp');
      expect(FOTOGRAMAS).toEqual({ escritorio: 90, movil: 80 });
    });
  });

  describe('tamanoLienzo y encuadreCover', () => {
    it('multiplica por la densidad de píxeles, como mucho 2', () => {
      expect(tamanoLienzo(400, 800, 1)).toEqual({ ancho: 400, alto: 800 });
      expect(tamanoLienzo(400, 800, 1.5)).toEqual({ ancho: 600, alto: 1200 });
      expect(tamanoLienzo(400, 800, 3)).toEqual({ ancho: 800, alto: 1600 });
      expect(tamanoLienzo(400.4, 800, 0)).toEqual({ ancho: 400, alto: 800 });
    });

    it('cubre el lienzo centrado, recortando lo que sobra', () => {
      // Lienzo vertical con fotograma apaisado: se ajusta al alto y se recorta por los lados.
      cerca(encuadreCover(900, 1600, 1600, 900), { x: (900 - 1600 * (16 / 9)) / 2, y: 0, ancho: 1600 * (16 / 9), alto: 1600 });
      // Lienzo apaisado más ancho que el fotograma: se ajusta al ancho y se recorta arriba y abajo.
      cerca(encuadreCover(2000, 900, 1600, 900), { x: 0, y: (900 - 1125) / 2, ancho: 2000, alto: 1125 });
    });
  });
});
