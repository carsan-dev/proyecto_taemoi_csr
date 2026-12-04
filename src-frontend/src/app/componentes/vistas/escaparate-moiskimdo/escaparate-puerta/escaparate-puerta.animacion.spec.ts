import {
  ABERTURA,
  aplicarAHueco,
  ASPECTO_FOTO,
  camaraFachada,
  dentroDeVentana,
  Encuadre,
  ESCALA_ENTRADA,
  ESCALA_FACHADA_MAXIMA,
  escalarEn,
  estadoPuerta,
  HUECO,
  HuecoPantalla,
  huecoEnPantalla,
  MARGEN_VENTANA,
  pasoInercia,
  progresoPuerta,
  puntoEnPantalla,
  RENDIJA,
  suavizar,
  Transformacion,
  tramo,
  ventana,
  ventanaEnPantalla,
} from './escaparate-puerta.animacion';

/** Progresos de 0 a 1 en pasos de 0,01. */
const PROGRESOS = Array.from({ length: 101 }, (_, i) => i / 100);
/** Progresos de 0 a 1 en pasos de 0,001. */
const FINOS = Array.from({ length: 1001 }, (_, i) => i / 1000);

/** Dónde cae en pantalla un punto de la capa con la transformación (origen arriba a la izquierda). */
const aplicar = (t: Transformacion, px: number, py: number) => ({ x: t.x + px * t.escala, y: t.y + py * t.escala });

const PANTALLAS = [
  { encuadre: 'escritorio', ancho: 1440, alto: 900 },
  { encuadre: 'escritorio', ancho: 2560, alto: 1300 },
  { encuadre: 'movil', ancho: 390, alto: 844 },
] as const;

const ENCUADRES: readonly Encuadre[] = ['escritorio', 'movil'];

const bordes = (h: HuecoPantalla) => ({
  izq: h.cx - h.ancho / 2,
  der: h.cx + h.ancho / 2,
  arriba: h.cy - h.alto / 2,
  abajo: h.cy + h.alto / 2,
});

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
    it('en 0: solo la fachada, con titular y pista; sin umbral, sin tatami y sin nombre', () => {
      const e = estadoPuerta(0);
      expect(e.titular).toEqual({ opacidad: 1, desplazamiento: 0 });
      expect(e.aviso.opacidad).toBe(1);
      expect(e.camara).toBe(0);
      expect(e.fachada.opacidad).toBe(1);
      expect(e.umbral).toEqual({ opacidad: 0, escala: 1, apertura: 0 });
      expect(e.tatami).toEqual({ opacidad: 0, escala: 1, apertura: 0 });
      expect(e.nombre).toEqual({ opacidad: 0, escala: 1.06 });
    });

    it('ya no hay puerta abierta aparte ni velos: la fachada trae el hueco abierto', () => {
      const e = estadoPuerta(0.5) as unknown as Record<string, unknown>;
      for (const fuera of ['abierta', 'velo', 'veloTatami', 'maki']) {
        expect(fuera in e).withContext(fuera).toBeFalse();
      }
    });

    it('el umbral sube dentro del hueco (0,14–0,34), aún sin salir de él', () => {
      expect(estadoPuerta(0.13).umbral.opacidad).toBe(0);
      const mitad = estadoPuerta(0.24).umbral;
      expect(mitad.opacidad).toBeGreaterThan(0.5);
      expect(mitad.opacidad).toBeLessThan(1);
      expect(mitad.apertura).toBe(0);
      expect(estadoPuerta(0.34).umbral.opacidad).toBe(1);
      expect(estadoPuerta(0.4).umbral.apertura).toBe(0);
    });

    it('el umbral se abre del hueco a toda la pantalla (0,40–0,62); entonces la fachada ya no hace falta', () => {
      const a = estadoPuerta(0.5);
      expect(a.umbral.apertura).toBeGreaterThan(0);
      expect(a.umbral.apertura).toBeLessThan(1);
      expect(a.fachada.opacidad).toBe(1);
      const b = estadoPuerta(0.62);
      expect(b.umbral.apertura).toBe(1);
      expect(b.fachada.opacidad).toBe(0);
    });

    it('el tatami se abre en el paso del umbral (0,66–0,86): entero o nada, nunca a medias', () => {
      expect(estadoPuerta(0.66).tatami.opacidad).toBe(0);
      const a = estadoPuerta(0.75);
      expect(a.tatami.opacidad).toBe(1);
      expect(a.tatami.apertura).toBeGreaterThan(0);
      expect(a.tatami.apertura).toBeLessThan(1);
      expect(a.umbral.opacidad).toBe(1);
      const b = estadoPuerta(0.86);
      expect(b.tatami.apertura).toBe(1);
      expect(b.umbral.opacidad).toBe(0);
    });

    for (const encuadre of ENCUADRES) {
      it(`${encuadre}: sin doble exposición fuera del hueco: una foto que ya se abre está entera`, () => {
        for (const p of FINOS) {
          const e = estadoPuerta(p, undefined, encuadre);
          if (e.umbral.apertura > 0) {
            // Entero mientras se ve; apagado cuando el tatami ya lo tapa del todo.
            expect(e.umbral.opacidad).withContext(`p=${p}`).toBe(e.tatami.apertura === 1 ? 0 : 1);
          }
          expect([0, 1]).withContext(`p=${p} tatami`).toContain(e.tatami.opacidad);
          expect(e.tatami.opacidad === 1).withContext(`p=${p}`).toBe(e.tatami.apertura > 0);
        }
      });
    }

    it('por defecto, el encuadre de escritorio; los dos encuadres llevan los mismos tramos', () => {
      expect(estadoPuerta(0.48)).toEqual(estadoPuerta(0.48, undefined, 'escritorio'));
      expect(estadoPuerta(0.48, undefined, 'movil')).toEqual(estadoPuerta(0.48, undefined, 'escritorio'));
    });

    it('en 1: el tatami entero, con el nombre; nada más', () => {
      const e = estadoPuerta(1);
      expect(e.tatami.opacidad).toBe(1);
      expect(e.tatami.apertura).toBe(1);
      expect(e.umbral.opacidad).toBe(0);
      expect(e.fachada.opacidad).toBe(0);
      expect(e.nombre).toEqual({ opacidad: 1, escala: 1 });
    });

    it('recorta el progreso fuera de 0–1', () => {
      expect(estadoPuerta(-1)).toEqual(estadoPuerta(0));
      expect(estadoPuerta(2)).toEqual(estadoPuerta(1));
    });

    it('monótono: lo que se va solo baja, lo que llega solo sube y la cámara solo avanza', () => {
      for (let i = 1; i < FINOS.length; i++) {
        const antes = estadoPuerta(FINOS[i - 1]);
        const ahora = estadoPuerta(FINOS[i]);
        const ctx = `p=${FINOS[i]}`;
        expect(ahora.titular.opacidad).withContext(ctx).toBeLessThanOrEqual(antes.titular.opacidad);
        expect(ahora.fachada.opacidad).withContext(ctx).toBeLessThanOrEqual(antes.fachada.opacidad);
        expect(ahora.camara).withContext(ctx).toBeGreaterThanOrEqual(antes.camara);
        expect(ahora.umbral.apertura).withContext(ctx).toBeGreaterThanOrEqual(antes.umbral.apertura);
        expect(ahora.umbral.escala).withContext(ctx).toBeGreaterThanOrEqual(antes.umbral.escala);
        expect(ahora.tatami.apertura).withContext(ctx).toBeGreaterThanOrEqual(antes.tatami.apertura);
        expect(ahora.tatami.escala).withContext(ctx).toBeGreaterThanOrEqual(antes.tatami.escala);
        expect(ahora.tatami.opacidad).withContext(ctx).toBeGreaterThanOrEqual(antes.tatami.opacidad);
        expect(ahora.nombre.opacidad).withContext(ctx).toBeGreaterThanOrEqual(antes.nombre.opacidad);
      }
    });

    it('la cámara sigue avanzando (umbral y tatami se acercan despacio), con escalas suaves', () => {
      expect(estadoPuerta(0.4).umbral.escala).toBe(1);
      expect(estadoPuerta(0.84).umbral.escala).toBeCloseTo(1.12, 6);
      expect(estadoPuerta(0.66).tatami.escala).toBe(1);
      expect(estadoPuerta(1).tatami.escala).toBeCloseTo(1.06, 6);
    });

    it('mientras se ve algo de la fachada, el nombre aún no aparece', () => {
      for (const p of PROGRESOS) {
        if (estadoPuerta(p).fachada.opacidad > 0) {
          expect(estadoPuerta(p).nombre.opacidad).withContext(`p=${p}`).toBe(0);
        }
      }
    });

    it('si una foto no ha llegado se mantiene la anterior: sin huecos ni fondo', () => {
      const ninguna = { umbral: false, tatami: false };
      const sinTatami = { umbral: true, tatami: false };
      for (const p of PROGRESOS) {
        const n = estadoPuerta(p, ninguna);
        expect(n.fachada.opacidad).withContext(`p=${p}`).toBe(1);
        expect(n.umbral.opacidad + n.tatami.opacidad).withContext(`p=${p}`).toBe(0);
        // Sin umbral no hay paso al que anclar el tatami: sigue la fachada.
        const u = estadoPuerta(p, { umbral: false, tatami: true });
        expect(u.fachada.opacidad).withContext(`p=${p}`).toBe(1);
        expect(u.tatami.opacidad).withContext(`p=${p}`).toBe(0);
        const t = estadoPuerta(p, sinTatami);
        expect(t.tatami.opacidad).withContext(`p=${p}`).toBe(0);
        expect(t.fachada.opacidad === 1 || t.umbral.opacidad === 1).withContext(`p=${p}`).toBeTrue();
      }
      expect(estadoPuerta(1, sinTatami).umbral.opacidad).toBe(1);
    });
  });

  describe('medidas de las fotos', () => {
    it('el hueco abierto de la fachada, medido en las fotos nuevas', () => {
      expect(HUECO.escritorio).toEqual({ cx: 0.5853, cy: 0.5928, ancho: 0.0944, alto: 0.4497 });
      expect(HUECO.movil).toEqual({ cx: 0.6356, cy: 0.4852, ancho: 0.1517, alto: 0.2258 });
    });

    it('el hueco y la abertura del umbral caben en su foto', () => {
      for (const encuadre of ENCUADRES) {
        for (const h of [HUECO[encuadre], ABERTURA[encuadre]]) {
          expect(h.cx - h.ancho / 2).withContext(encuadre).toBeGreaterThanOrEqual(0);
          expect(h.cx + h.ancho / 2).withContext(encuadre).toBeLessThanOrEqual(1);
          expect(h.cy - h.alto / 2).withContext(encuadre).toBeGreaterThanOrEqual(0);
          expect(h.cy + h.alto / 2).withContext(encuadre).toBeLessThanOrEqual(1);
        }
      }
    });

    it('huecoEnPantalla sigue el recorte de object-fit: cover (imagen más ancha: recorta los lados)', () => {
      const h = huecoEnPantalla(1600, 1000, 16 / 9, { cx: 0.5, cy: 0.5, ancho: 0.1, alto: 0.2 });
      expect(h.cx).toBeCloseTo(800, 5);
      expect(h.cy).toBeCloseTo(500, 5);
      expect(h.ancho).toBeCloseTo(177.78, 1);
      expect(h.alto).toBeCloseTo(200, 5);
    });

    it('huecoEnPantalla con la imagen más alta que la pantalla recorta arriba y abajo', () => {
      const h = huecoEnPantalla(1000, 400, 16 / 9, { cx: 0.25, cy: 0.25, ancho: 0.1, alto: 0.1 });
      expect(h.cx).toBeCloseTo(250, 5);
      expect(h.cy).toBeCloseTo(0.25 * 562.5 - 81.25, 5);
      expect(h.ancho).toBeCloseTo(100, 5);
      expect(h.alto).toBeCloseTo(56.25, 5);
    });

    it('puntoEnPantalla es el centro de un hueco sin tamaño', () => {
      const p = puntoEnPantalla(1000, 400, 16 / 9, { x: 0.25, y: 0.25 });
      expect(p.x).toBeCloseTo(250, 5);
      expect(p.y).toBeCloseTo(0.25 * 562.5 - 81.25, 5);
    });
  });

  describe('transformaciones', () => {
    it('escalarEn deja quieto su punto', () => {
      const t = escalarEn(300, 200, 1.15);
      expect(aplicar(t, 300, 200).x).toBeCloseTo(300, 10);
      expect(aplicar(t, 300, 200).y).toBeCloseTo(200, 10);
      expect(t.escala).toBe(1.15);
    });

    it('aplicarAHueco lleva centro y tamaño con la transformación', () => {
      const h = aplicarAHueco({ x: 10, y: -20, escala: 2 }, { cx: 100, cy: 50, ancho: 30, alto: 40 });
      expect(h).toEqual({ cx: 210, cy: 80, ancho: 60, alto: 80 });
    });
  });

  describe('ventana', () => {
    const base: HuecoPantalla = { cx: 700, cy: 500, ancho: 100, alto: 300 };
    const ancho = 1440;
    const alto = 900;
    const entera = { cx: 720, cy: 450, ancho: ancho * (1 + 2 * MARGEN_VENTANA), alto: alto * (1 + 2 * MARGEN_VENTANA) };

    it('cerrada es el hueco; abierta, la pantalla con un margen que deja fuera el difuminado', () => {
      expect(ventana(base, 0, ancho, alto)).toEqual(base);
      const v = ventana(base, 1, ancho, alto);
      expect(v.cx).toBeCloseTo(entera.cx, 6);
      expect(v.cy).toBeCloseTo(entera.cy, 6);
      expect(v.ancho).toBeCloseTo(entera.ancho, 6);
      expect(v.alto).toBeCloseTo(entera.alto, 6);
      expect(MARGEN_VENTANA).toBeGreaterThanOrEqual(0.03);
    });

    it('con rendija: se abre desde el centro del paso hasta su ancho y luego a la pantalla', () => {
      const cerrada = ventana(base, 0, ancho, alto, true);
      expect(cerrada.ancho).toBe(0);
      expect(cerrada.alto).toBe(base.alto);
      expect(cerrada.cx).toBe(base.cx);
      const paso = ventana(base, RENDIJA, ancho, alto, true);
      expect(paso.ancho).toBeCloseTo(base.ancho, 6);
      const v = ventana(base, 1, ancho, alto, true);
      expect(v.ancho).toBeCloseTo(entera.ancho, 6);
    });

    it('siempre crece: cada paso contiene al anterior', () => {
      for (const rendija of [false, true]) {
        let anterior = bordes(ventana(base, 0, ancho, alto, rendija));
        for (const a of PROGRESOS.slice(1)) {
          const b = bordes(ventana(base, a, ancho, alto, rendija));
          expect(b.izq).withContext(`a=${a}`).toBeLessThanOrEqual(anterior.izq + 1e-9);
          expect(b.der).withContext(`a=${a}`).toBeGreaterThanOrEqual(anterior.der - 1e-9);
          expect(b.arriba).withContext(`a=${a}`).toBeLessThanOrEqual(anterior.arriba + 1e-9);
          expect(b.abajo).withContext(`a=${a}`).toBeGreaterThanOrEqual(anterior.abajo - 1e-9);
          anterior = b;
        }
      }
    });

    it('ventana y foto de dentro: la foto cae donde pide su transformación, sin deformarse', () => {
      const v = ventanaEnPantalla({ cx: 700, cy: 500, ancho: 120, alto: 400 }, ancho, alto);
      expect(v.sx).toBeCloseTo(120 / ancho, 10);
      expect(v.sy).toBeCloseTo(400 / alto, 10);
      const foto = { x: -30, y: -12, escala: 1.12 };
      const d = dentroDeVentana(v, foto);
      for (const [px, py] of [
        [0, 0],
        [300, 700],
        [1440, 900],
      ]) {
        // Primero la foto dentro de la ventana, después la ventana.
        const lx = d.x + px * d.sx;
        const ly = d.y + py * d.sy;
        const x = v.x + lx * v.sx;
        const y = v.y + ly * v.sy;
        expect(x).toBeCloseTo(foto.x + px * foto.escala, 6);
        expect(y).toBeCloseTo(foto.y + py * foto.escala, 6);
      }
    });
  });

  describe('camaraFachada', () => {
    for (const { encuadre, ancho, alto } of PANTALLAS) {
      describe(`${encuadre} ${ancho}×${alto}`, () => {
        const aspecto = ASPECTO_FOTO[encuadre];
        const h = huecoEnPantalla(ancho, alto, aspecto, HUECO[encuadre]);
        const hoja = { ...h, ancho: h.ancho * ESCALA_ENTRADA, alto: h.alto * ESCALA_ENTRADA };
        const camara = (u: number) => camaraFachada(u, hoja, ancho, alto);

        it('en 0 la fachada no se mueve y el hueco es el de la foto', () => {
          const c = camara(0);
          expect(c.fachada.x).toBeCloseTo(0, 6);
          expect(c.fachada.y).toBeCloseTo(0, 6);
          expect(c.fachada.escala).toBeCloseTo(1, 6);
          expect(c.hueco.cx).toBeCloseTo(hoja.cx, 6);
          expect(c.hueco.ancho).toBeCloseTo(hoja.ancho, 6);
        });

        it(`la fachada no pasa de ${ESCALA_FACHADA_MAXIMA}× (con el acercamiento de entrada) y crece a ritmo constante`, () => {
          expect(camara(1).fachada.escala * ESCALA_ENTRADA).toBeCloseTo(ESCALA_FACHADA_MAXIMA, 6);
          let anterior = camara(0).fachada.escala;
          const ritmo = camara(0.01).fachada.escala / anterior;
          for (const u of PROGRESOS.slice(1)) {
            const c = camara(u);
            expect(c.fachada.escala / anterior).withContext(`u=${u}`).toBeCloseTo(ritmo, 6);
            anterior = c.fachada.escala;
          }
        });

        it('la fachada cubre siempre la pantalla y el hueco viaja con ella hasta el centro', () => {
          for (const u of PROGRESOS) {
            const c = camara(u);
            expect(c.fachada.x).withContext(`u=${u}`).toBeLessThanOrEqual(1e-6);
            expect(c.fachada.y).withContext(`u=${u}`).toBeLessThanOrEqual(1e-6);
            expect(c.fachada.x + ancho * c.fachada.escala).withContext(`u=${u}`).toBeGreaterThanOrEqual(ancho - 1e-6);
            expect(c.fachada.y + alto * c.fachada.escala).withContext(`u=${u}`).toBeGreaterThanOrEqual(alto - 1e-6);
            // El hueco en pantalla es el de la foto con la transformación de la capa (su centro es el del acercamiento).
            const centro = aplicar(c.fachada, hoja.cx, hoja.cy);
            expect(c.hueco.cx).withContext(`u=${u}`).toBeCloseTo(centro.x, 6);
            expect(c.hueco.cy).withContext(`u=${u}`).toBeCloseTo(centro.y, 6);
            expect(c.hueco.ancho).withContext(`u=${u}`).toBeCloseTo(hoja.ancho * c.fachada.escala, 6);
          }
          const fin = camara(1);
          expect(fin.hueco.cx).toBeCloseTo(ancho / 2, 6);
          expect(fin.hueco.cy).toBeCloseTo(alto / 2, 6);
        });
      });
    }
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
