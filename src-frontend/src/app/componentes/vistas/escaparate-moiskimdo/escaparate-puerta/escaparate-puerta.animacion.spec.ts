import {
  acercamientoFachada,
  ASPECTO_FACHADA,
  escalaFinal,
  estadoPuerta,
  HUECO,
  huecoEnPantalla,
  MARGEN_HUECO,
  pasoInercia,
  progresoPuerta,
  suavizar,
  tramo,
  tramoEntrada,
} from './escaparate-puerta.animacion';

/** Progresos de 0 a 1 en pasos de 0,01. */
const PROGRESOS = Array.from({ length: 101 }, (_, i) => i / 100);

describe('escaparate-puerta.animacion', () => {
  describe('curvas y tramos', () => {
    it('suavizar va de 0 a 1 pasando por 0,5 en el centro', () => {
      expect(suavizar(0)).toBe(0);
      expect(suavizar(0.5)).toBe(0.5);
      expect(suavizar(1)).toBe(1);
    });

    it('tramo recorta fuera del intervalo', () => {
      expect(tramo(0.1, 0.2, 0.4)).toBe(0);
      expect(tramo(0.3, 0.2, 0.4)).toBeCloseTo(0.5, 10);
      expect(tramo(0.9, 0.2, 0.4)).toBe(1);
    });

    it('tramoEntrada empieza despacio y acelera (ease-in): por debajo de la recta en todo el tramo', () => {
      expect(tramoEntrada(0.05, 0.05, 0.75)).toBe(0);
      expect(tramoEntrada(0.75, 0.05, 0.75)).toBe(1);
      for (const t of [0.1, 0.25, 0.5, 0.75, 0.9]) {
        const p = 0.05 + 0.7 * t;
        expect(tramoEntrada(p, 0.05, 0.75)).toBeLessThan(t);
      }
    });
  });

  describe('progresoPuerta', () => {
    it('0 arriba, 1 al acabar el recorrido y recortado fuera', () => {
      expect(progresoPuerta(0, 1700, 1000)).toBe(0);
      expect(progresoPuerta(-350, 1700, 1000)).toBe(0.5);
      expect(progresoPuerta(-700, 1700, 1000)).toBe(1);
      expect(progresoPuerta(-900, 1700, 1000)).toBe(1);
      expect(progresoPuerta(200, 1700, 1000)).toBe(0);
    });

    it('sin recorrido (menos movimiento) devuelve null', () => {
      expect(progresoPuerta(0, 1000, 1000)).toBeNull();
      expect(progresoPuerta(0, 900, 1000)).toBeNull();
    });
  });

  describe('estadoPuerta', () => {
    it('en 0: fachada a la vista, titular, pista y Maki presentes; sin velo, sin interior y sin nombre', () => {
      const e = estadoPuerta(0);
      expect(e.titular).toEqual({ opacidad: 1, desplazamiento: 0 });
      expect(e.aviso.opacidad).toBe(1);
      expect(e.maki).toEqual({ opacidad: 1, desplazamiento: 0 });
      expect(e.acercamiento).toBe(0);
      expect(e.fachada.opacidad).toBe(1);
      expect(e.velo.opacidad).toBe(0);
      expect(e.interior).toEqual({ opacidad: 0, escala: 1.15 });
      expect(e.nombre).toEqual({ opacidad: 0, escala: 1.06 });
    });

    it('en 0,15 el titular, la pista y Maki ya se han ido (Maki hacia abajo, el titular hacia arriba)', () => {
      const e = estadoPuerta(0.15);
      expect(e.titular.opacidad).toBe(0);
      expect(e.titular.desplazamiento).toBeLessThan(0);
      expect(e.aviso.opacidad).toBe(0);
      expect(e.maki.opacidad).toBe(0);
      expect(e.maki.desplazamiento).toBeGreaterThan(0);
    });

    it('en 0,5: a medio acercamiento (aún por debajo de la mitad: ease-in), sin velo ni interior', () => {
      const e = estadoPuerta(0.5);
      expect(e.acercamiento).toBeGreaterThan(0.2);
      expect(e.acercamiento).toBeLessThan(0.5);
      expect(e.velo.opacidad).toBe(0);
      expect(e.interior.opacidad).toBe(0);
      expect(e.fachada.opacidad).toBe(1);
    });

    it('en 0,75 el acercamiento ha terminado y el velo casi tapa la fachada', () => {
      const e = estadoPuerta(0.75);
      expect(e.acercamiento).toBe(1);
      expect(e.velo.opacidad).toBeGreaterThan(0.9);
    });

    it('en 0,8 el velo es opaco y la fachada ampliada se quita detrás de él', () => {
      const e = estadoPuerta(0.8);
      expect(e.velo.opacidad).toBe(1);
      expect(e.fachada.opacidad).toBe(0);
    });

    it('en 1: el interior entero y sin escala, sin velo, con el nombre', () => {
      const e = estadoPuerta(1);
      expect(e.acercamiento).toBe(1);
      expect(e.velo.opacidad).toBe(0);
      expect(e.fachada.opacidad).toBe(0);
      expect(e.interior).toEqual({ opacidad: 1, escala: 1 });
      expect(e.nombre).toEqual({ opacidad: 1, escala: 1 });
    });

    it('recorta el progreso fuera de 0–1', () => {
      expect(estadoPuerta(-1)).toEqual(estadoPuerta(0));
      expect(estadoPuerta(2)).toEqual(estadoPuerta(1));
    });

    it('monótono: lo que se va solo baja y lo que llega solo sube a lo largo del recorrido', () => {
      for (let i = 1; i < PROGRESOS.length; i++) {
        const antes = estadoPuerta(PROGRESOS[i - 1]);
        const ahora = estadoPuerta(PROGRESOS[i]);
        const ctx = `p=${PROGRESOS[i]}`;
        expect(ahora.titular.opacidad).withContext(ctx).toBeLessThanOrEqual(antes.titular.opacidad);
        expect(ahora.aviso.opacidad).withContext(ctx).toBeLessThanOrEqual(antes.aviso.opacidad);
        expect(ahora.maki.opacidad).withContext(ctx).toBeLessThanOrEqual(antes.maki.opacidad);
        expect(ahora.fachada.opacidad).withContext(ctx).toBeLessThanOrEqual(antes.fachada.opacidad);
        expect(ahora.acercamiento).withContext(ctx).toBeGreaterThanOrEqual(antes.acercamiento);
        expect(ahora.interior.opacidad).withContext(ctx).toBeGreaterThanOrEqual(antes.interior.opacidad);
        expect(ahora.interior.escala).withContext(ctx).toBeLessThanOrEqual(antes.interior.escala);
        expect(ahora.nombre.opacidad).withContext(ctx).toBeGreaterThanOrEqual(antes.nombre.opacidad);
      }
    });

    it('el velo sube hasta 0,8 y baja después (se entra en lo oscuro y se sale al tatami)', () => {
      for (const p of PROGRESOS) {
        const anterior = estadoPuerta(p - 0.01).velo.opacidad;
        const velo = estadoPuerta(p).velo.opacidad;
        if (p > 0 && p <= 0.8) {
          expect(velo).withContext(`p=${p}`).toBeGreaterThanOrEqual(anterior);
        } else if (p > 0.8) {
          expect(velo).withContext(`p=${p}`).toBeLessThanOrEqual(anterior);
        }
      }
      expect(estadoPuerta(0.55).velo.opacidad).toBe(0);
    });

    it('mientras se ve algo de la fachada (velo no opaco), el nombre aún no aparece', () => {
      for (const p of PROGRESOS) {
        const e = estadoPuerta(p);
        if (e.fachada.opacidad > 0) {
          expect(e.nombre.opacidad).withContext(`p=${p}`).toBe(0);
        }
      }
    });
  });

  describe('hueco de la puerta', () => {
    it('las medidas del hueco quedan dentro de cada fachada', () => {
      for (const encuadre of ['escritorio', 'movil'] as const) {
        const h = HUECO[encuadre];
        expect(h.cx - h.ancho / 2).withContext(encuadre).toBeGreaterThan(0);
        expect(h.cx + h.ancho / 2).withContext(encuadre).toBeLessThan(1);
        expect(h.cy - h.alto / 2).withContext(encuadre).toBeGreaterThan(0);
        expect(h.cy + h.alto / 2).withContext(encuadre).toBeLessThan(1);
      }
    });

    it('huecoEnPantalla sigue el recorte de object-fit: cover (imagen más ancha: recorta los lados)', () => {
      const h = huecoEnPantalla(1600, 1000, 16 / 9, { cx: 0.5, cy: 0.5, ancho: 0.1, alto: 0.2 });
      // Cubre a 1000 de alto: 1777,8 de ancho, centrada (sobran 88,9 a cada lado).
      expect(h.cx).toBeCloseTo(800, 5);
      expect(h.cy).toBeCloseTo(500, 5);
      expect(h.ancho).toBeCloseTo(177.78, 1);
      expect(h.alto).toBeCloseTo(200, 5);
    });

    it('huecoEnPantalla con la imagen más alta que la pantalla recorta arriba y abajo', () => {
      const h = huecoEnPantalla(1000, 400, 16 / 9, { cx: 0.25, cy: 0.25, ancho: 0.1, alto: 0.1 });
      // Cubre a 1000 de ancho: 562,5 de alto, centrada (sobran 81,25 arriba).
      expect(h.cx).toBeCloseTo(250, 5);
      expect(h.cy).toBeCloseTo(0.25 * 562.5 - 81.25, 5);
      expect(h.ancho).toBeCloseTo(100, 5);
      expect(h.alto).toBeCloseTo(56.25, 5);
    });

    it('escalaFinal: escritorio 1440×900, el hueco estrecho manda por el ancho', () => {
      const h = huecoEnPantalla(1440, 900, ASPECTO_FACHADA.escritorio, HUECO.escritorio);
      const s = escalaFinal(h.ancho, h.alto, 1440, 900);
      expect(s).toBeCloseTo(Math.max(1440 / h.ancho, 900 / h.alto) * MARGEN_HUECO, 6);
      expect(s).toBeCloseTo((1440 / h.ancho) * MARGEN_HUECO, 6);
      expect(h.ancho * s).toBeGreaterThanOrEqual(1440);
      expect(h.alto * s).toBeGreaterThanOrEqual(900);
    });

    it('escalaFinal: móvil 390×844 cubre ancho y alto con margen', () => {
      const h = huecoEnPantalla(390, 844, ASPECTO_FACHADA.movil, HUECO.movil);
      const s = escalaFinal(h.ancho, h.alto, 390, 844);
      expect(h.ancho * s).toBeGreaterThanOrEqual(390 * MARGEN_HUECO - 1e-9);
      expect(h.alto * s).toBeGreaterThanOrEqual(844 * MARGEN_HUECO - 1e-9);
      expect(Math.min(h.ancho * s - 390 * MARGEN_HUECO, h.alto * s - 844 * MARGEN_HUECO)).toBeCloseTo(0, 6);
    });

    it('escalaFinal sin medidas (escenario aún sin tamaño) no amplía', () => {
      expect(escalaFinal(0, 0, 1440, 900)).toBe(1);
      expect(escalaFinal(100, 100, 0, 0)).toBe(1);
    });
  });

  describe('acercamientoFachada', () => {
    const vw = 1440;
    const vh = 900;
    const hueco = huecoEnPantalla(vw, vh, ASPECTO_FACHADA.escritorio, HUECO.escritorio);
    /** Dónde cae en pantalla un punto del escenario con la transformación (origen arriba a la izquierda). */
    const aplicar = (t: { x: number; y: number; escala: number }, px: number, py: number) => ({
      x: t.x + px * t.escala,
      y: t.y + py * t.escala,
    });

    it('en 0 no transforma nada', () => {
      expect(acercamientoFachada(0, hueco, vw, vh)).toEqual({ x: 0, y: 0, escala: 1 });
    });

    it('en 1 el hueco queda centrado y cubre toda la pantalla', () => {
      const t = acercamientoFachada(1, hueco, vw, vh);
      expect(t.escala).toBeCloseTo(escalaFinal(hueco.ancho, hueco.alto, vw, vh), 6);
      const arribaIzquierda = aplicar(t, hueco.cx - hueco.ancho / 2, hueco.cy - hueco.alto / 2);
      const abajoDerecha = aplicar(t, hueco.cx + hueco.ancho / 2, hueco.cy + hueco.alto / 2);
      expect(arribaIzquierda.x).toBeLessThanOrEqual(0);
      expect(arribaIzquierda.y).toBeLessThanOrEqual(0);
      expect(abajoDerecha.x).toBeGreaterThanOrEqual(vw);
      expect(abajoDerecha.y).toBeGreaterThanOrEqual(vh);
      const centro = aplicar(t, hueco.cx, hueco.cy);
      expect(centro.x).toBeCloseTo(vw / 2, 6);
      expect(centro.y).toBeCloseTo(vh / 2, 6);
    });

    it('la escala crece de forma monótona y el centro del hueco va hacia el centro de la pantalla', () => {
      let escala = 1;
      let distancia = Infinity;
      for (const a of PROGRESOS) {
        const t = acercamientoFachada(a, hueco, vw, vh);
        const c = aplicar(t, hueco.cx, hueco.cy);
        const d = Math.hypot(c.x - vw / 2, c.y - vh / 2);
        expect(t.escala).withContext(`a=${a}`).toBeGreaterThanOrEqual(escala);
        expect(d).withContext(`a=${a}`).toBeLessThanOrEqual(distancia + 1e-9);
        escala = t.escala;
        distancia = d;
      }
    });
  });

  describe('pasoInercia', () => {
    it('se acerca al objetivo sin pasarse y no depende de la tasa de refresco', () => {
      const uno = pasoInercia(0, 1, 32);
      const dos = pasoInercia(pasoInercia(0, 1, 16), 1, 16);
      expect(uno).toBeGreaterThan(0);
      expect(uno).toBeLessThan(1);
      expect(dos).toBeCloseTo(uno, 10);
    });

    it('sin tiempo transcurrido no se mueve', () => {
      expect(pasoInercia(0.3, 1, 0)).toBe(0.3);
      expect(pasoInercia(0.3, 1, -5)).toBe(0.3);
    });

    it('tras 1 s está prácticamente en el objetivo', () => {
      expect(pasoInercia(0, 1, 1000)).toBeGreaterThan(0.9999);
    });
  });
});
