import {
  ASPECTO_FOTO,
  camaraPuerta,
  coincidencia,
  componer,
  Encuadre,
  ESCALA_FACHADA_REFERENCIA,
  escalarEn,
  estadoPuerta,
  EstadoPuerta,
  FOCO,
  HOJA_ABIERTA,
  HUECO,
  huecoEnPantalla,
  pasoInercia,
  progresoPuerta,
  puntoEnPantalla,
  suavizar,
  Transformacion,
  tramo,
  VELO_MAXIMO,
} from './escaparate-puerta.animacion';

/** Progresos de 0 a 1 en pasos de 0,01. */
const PROGRESOS = Array.from({ length: 101 }, (_, i) => i / 100);

/** Dónde cae en pantalla un punto de la capa con la transformación (origen arriba a la izquierda). */
const aplicar = (t: Transformacion, px: number, py: number) => ({ x: t.x + px * t.escala, y: t.y + py * t.escala });

const PANTALLAS = [
  { encuadre: 'escritorio', ancho: 1440, alto: 900 },
  { encuadre: 'movil', ancho: 390, alto: 844 },
] as const;

/** Capas de foto de abajo arriba. */
const CAPAS = ['fachada', 'abierta', 'umbral', 'tatami'] as const;
const opacidad = (e: EstadoPuerta, capa: (typeof CAPAS)[number]) => e[capa].opacidad;

const ENCUADRES: readonly Encuadre[] = ['escritorio', 'movil'];

/** Por debajo de esta parte de la pantalla una foto no se lee; por encima, sí. */
const LEGIBLE = 0.15;

/**
 * Cuánto se ve de cada foto con las capas apiladas: la de encima tapa a las de debajo en su opacidad. Devuelve las que se
 * leen (al menos LEGIBLE).
 */
function legibles(e: EstadoPuerta): string[] {
  let encima = 1;
  const vistas: string[] = [];
  for (const capa of [...CAPAS].reverse()) {
    const vista = opacidad(e, capa) * encima;
    if (vista >= LEGIBLE) {
      vistas.push(capa);
    }
    encima *= 1 - opacidad(e, capa);
  }
  return vistas;
}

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
    it('en 0: solo la fachada, con titular y pista; sin velo, sin fotos del paso y sin nombre', () => {
      const e = estadoPuerta(0);
      expect(e.titular).toEqual({ opacidad: 1, desplazamiento: 0 });
      expect(e.aviso.opacidad).toBe(1);
      expect(e.camara).toBe(0);
      expect(e.fachada.opacidad).toBe(1);
      expect(e.abierta.opacidad).toBe(0);
      expect(e.velo.opacidad).toBe(0);
      expect(e.umbral.opacidad).toBe(0);
      expect(e.tatami.opacidad).toBe(0);
      expect(e.nombre).toEqual({ opacidad: 0, escala: 1.06 });
    });

    it('ya no mueve a Maki: la portada no lo lleva', () => {
      expect('maki' in estadoPuerta(0)).toBeFalse();
    });

    it('escritorio: la puerta abierta entra tarde (0,46–0,52), cuando su borde de arriba ya casi sale de la pantalla', () => {
      expect(estadoPuerta(0.45, undefined, 'escritorio').abierta.opacidad).toBe(0);
      const mitad = estadoPuerta(0.48, undefined, 'escritorio');
      expect(mitad.abierta.opacidad).toBeGreaterThan(0.5);
      expect(mitad.abierta.opacidad).toBeLessThan(1);
      expect(mitad.fachada.opacidad).toBe(1);
      expect(estadoPuerta(0.52, undefined, 'escritorio').abierta.opacidad).toBe(1);
    });

    it('móvil: la puerta abierta entra antes (0,31–0,37), como casaba bien', () => {
      expect(estadoPuerta(0.3, undefined, 'movil').abierta.opacidad).toBe(0);
      expect(estadoPuerta(0.33, undefined, 'movil').abierta.opacidad).toBeGreaterThan(0.5);
      expect(estadoPuerta(0.37, undefined, 'movil').abierta.opacidad).toBe(1);
    });

    it('por defecto, el encuadre de escritorio', () => {
      expect(estadoPuerta(0.48)).toEqual(estadoPuerta(0.48, undefined, 'escritorio'));
    });

    for (const encuadre of ENCUADRES) {
      it(`${encuadre}: en 0,55 la puerta abierta entera (con la fachada casada debajo), aún sin umbral`, () => {
        const e = estadoPuerta(0.55, undefined, encuadre);
        expect(e.titular.opacidad).toBe(0);
        expect(e.abierta.opacidad).toBe(1);
        expect(e.fachada.opacidad).toBe(1);
        expect(e.umbral.opacidad).toBe(0);
        expect(e.tatami.opacidad).toBe(0);
        expect(e.camara).toBeGreaterThan(0.6);
        expect(e.camara).toBeLessThan(1);
      });

      it(`${encuadre}: dos fotos no se leen a la vez más de un 6 % del recorrido seguido (ni un 12 % en total)`, () => {
        const paso = 0.0005;
        let seguido = 0;
        let peor = 0;
        let total = 0;
        for (let p = 0; p <= 1 + 1e-9; p += paso) {
          if (legibles(estadoPuerta(p, undefined, encuadre)).length >= 2) {
            seguido += paso;
            total += paso;
            peor = Math.max(peor, seguido);
          } else {
            seguido = 0;
          }
        }
        expect(peor).toBeLessThanOrEqual(0.06);
        expect(total).toBeLessThanOrEqual(0.12);
      });

      it(`${encuadre}: la foto que entra gana opacidad deprisa (a la mitad del tramo ya pasa de 0,8)`, () => {
        // Puerta abierta, umbral y tatami: a mitad de su tramo de fundido.
        const mitades = encuadre === 'escritorio' ? [0.49, 0.61, 0.77] : [0.34, 0.61, 0.77];
        const capas = ['abierta', 'umbral', 'tatami'] as const;
        mitades.forEach((p, i) =>
          expect(estadoPuerta(p, undefined, encuadre)[capas[i]].opacidad).withContext(capas[i]).toBeGreaterThan(0.8)
        );
      });
    }

    it('en 0,75: el umbral entero y el tatami llegando; la fachada y la puerta ya no hacen falta', () => {
      const e = estadoPuerta(0.75);
      expect(e.umbral.opacidad).toBe(1);
      expect(e.tatami.opacidad).toBeGreaterThan(0);
      expect(e.tatami.opacidad).toBeLessThan(1);
      expect(e.fachada.opacidad).toBe(0);
      expect(e.abierta.opacidad).toBe(0);
      expect(e.camara).toBe(1);
    });

    it('en 1: el tatami entero y sin escala, con el nombre; nada más', () => {
      const e = estadoPuerta(1);
      expect(e.tatami).toEqual({ opacidad: 1, escala: 1 });
      expect(e.umbral.opacidad).toBe(0);
      expect(e.abierta.opacidad).toBe(0);
      expect(e.fachada.opacidad).toBe(0);
      expect(e.velo.opacidad).toBe(0);
      expect(e.veloTatami.opacidad).toBe(0);
      expect(e.nombre).toEqual({ opacidad: 1, escala: 1 });
    });

    it('recorta el progreso fuera de 0–1', () => {
      expect(estadoPuerta(-1)).toEqual(estadoPuerta(0));
      expect(estadoPuerta(2)).toEqual(estadoPuerta(1));
    });

    for (const [velo, antes, despues] of [
      ['velo', 0.55, 0.65],
      ['veloTatami', 0.72, 0.8],
    ] as const) {
      it(`${velo}: sube solo en su cruce, en una ventana corta, y nunca pasa de 0,5 (no hay pantalla negra)`, () => {
        expect(VELO_MAXIMO).toBeLessThanOrEqual(0.5);
        const finos = Array.from({ length: 1001 }, (_, i) => i / 1000);
        const conVelo = finos.filter((p) => estadoPuerta(p)[velo].opacidad > 0);
        expect(conVelo.length).toBeGreaterThan(0);
        expect(conVelo[conVelo.length - 1] - conVelo[0]).toBeLessThanOrEqual(0.1);
        const maximo = Math.max(...finos.map((p) => estadoPuerta(p)[velo].opacidad));
        expect(maximo).toBeGreaterThan(0.4);
        expect(maximo).toBeLessThanOrEqual(0.5);
        // Arranca justo antes de que llegue la foto y se ha ido cuando ya tapa.
        expect(estadoPuerta(antes)[velo].opacidad).toBe(0);
        expect(estadoPuerta(despues)[velo].opacidad).toBe(0);
      });
    }

    it('nunca se ve el fondo: siempre hay una foto opaca debajo de las que se funden', () => {
      for (const p of PROGRESOS.flatMap((p) => ENCUADRES.map((encuadre) => [p, encuadre] as const))) {
        const e = estadoPuerta(p[0], undefined, p[1]);
        const opaca = CAPAS.findIndex((c) => opacidad(e, c) === 1);
        expect(opaca).withContext(`p=${p.join(' ')}: alguna foto opaca`).toBeGreaterThanOrEqual(0);
        // Lo que queda por debajo de la primera opaca está apagado o tapado; lo de encima solo se funde sobre ella.
        for (let i = 0; i < opaca; i++) {
          expect(opacidad(e, CAPAS[i])).withContext(`p=${p.join(' ')} ${CAPAS[i]} bajo la opaca`).toBe(0);
        }
      }
    });

    it('monótono: lo que se va solo baja, lo que llega solo sube y las escalas de llegada solo se asientan', () => {
      for (let i = 1; i < PROGRESOS.length; i++) {
        const antes = estadoPuerta(PROGRESOS[i - 1]);
        const ahora = estadoPuerta(PROGRESOS[i]);
        const ctx = `p=${PROGRESOS[i]}`;
        expect(ahora.titular.opacidad).withContext(ctx).toBeLessThanOrEqual(antes.titular.opacidad);
        expect(ahora.fachada.opacidad).withContext(ctx).toBeLessThanOrEqual(antes.fachada.opacidad);
        expect(ahora.camara).withContext(ctx).toBeGreaterThanOrEqual(antes.camara);
        expect(ahora.umbral.escala).withContext(ctx).toBeLessThanOrEqual(antes.umbral.escala);
        expect(ahora.tatami.escala).withContext(ctx).toBeLessThanOrEqual(antes.tatami.escala);
        expect(ahora.tatami.opacidad).withContext(ctx).toBeGreaterThanOrEqual(antes.tatami.opacidad);
        expect(ahora.nombre.opacidad).withContext(ctx).toBeGreaterThanOrEqual(antes.nombre.opacidad);
      }
    });

    it('escalas de llegada geométricas: el umbral 1,15 → 1,05 al entrar y el tatami 1,12 → 1', () => {
      expect(estadoPuerta(0.58).umbral.escala).toBeCloseTo(1.15, 6);
      expect(estadoPuerta(0.64).umbral.escala).toBeCloseTo(1.05, 6);
      expect(estadoPuerta(0.61).umbral.escala).toBeCloseTo(Math.sqrt(1.15 * 1.05), 6);
      expect(estadoPuerta(0.84).umbral.escala).toBeCloseTo(1, 6);
      expect(estadoPuerta(0.7).tatami.escala).toBeCloseTo(1.12, 6);
      expect(estadoPuerta(0.92).tatami.escala).toBeCloseTo(1, 6);
      // Mismo cociente en pasos iguales: velocidad de escala constante.
      const r1 = estadoPuerta(0.72).tatami.escala / estadoPuerta(0.76).tatami.escala;
      const r2 = estadoPuerta(0.84).tatami.escala / estadoPuerta(0.88).tatami.escala;
      expect(r1).toBeCloseTo(r2, 6);
    });

    it('mientras se ve algo de la fachada, el nombre aún no aparece', () => {
      for (const p of PROGRESOS) {
        const e = estadoPuerta(p, undefined, 'movil');
        if (e.fachada.opacidad > 0 || estadoPuerta(p).fachada.opacidad > 0) {
          expect(e.nombre.opacidad).withContext(`p=${p}`).toBe(0);
        }
      }
    });

    it('si una foto no ha llegado se mantiene la anterior: sin huecos ni fondo', () => {
      const sinUmbral = { abierta: true, umbral: false, tatami: true };
      const e = estadoPuerta(0.7, sinUmbral);
      expect(e.umbral.opacidad).toBe(0);
      expect(e.abierta.opacidad).toBe(1);
      expect(e.fachada.opacidad).toBe(1);

      const ninguna = { abierta: false, umbral: false, tatami: false };
      for (const p of PROGRESOS) {
        const n = estadoPuerta(p, ninguna);
        expect(n.fachada.opacidad).withContext(`p=${p}`).toBe(1);
        expect(n.abierta.opacidad + n.umbral.opacidad + n.tatami.opacidad).withContext(`p=${p}`).toBe(0);
      }
      for (const listas of [sinUmbral, { abierta: false, umbral: true, tatami: false }, { abierta: true, umbral: true, tatami: false }]) {
        for (const p of PROGRESOS) {
          const s = estadoPuerta(p, listas);
          expect(CAPAS.some((c) => opacidad(s, c) === 1)).withContext(`p=${p} ${JSON.stringify(listas)}`).toBeTrue();
        }
      }
    });
  });

  describe('medidas de las fotos', () => {
    it('la hoja pequeña y el foco quedan dentro de cada foto (la hoja abierta puede salirse por arriba)', () => {
      for (const encuadre of ['escritorio', 'movil'] as const) {
        const h = HUECO[encuadre];
        expect(h.cx - h.ancho / 2).withContext(encuadre).toBeGreaterThan(0);
        expect(h.cx + h.ancho / 2).withContext(encuadre).toBeLessThan(1);
        expect(h.cy - h.alto / 2).withContext(encuadre).toBeGreaterThan(0);
        expect(h.cy + h.alto / 2).withContext(encuadre).toBeLessThan(1);
        const a = HOJA_ABIERTA[encuadre];
        expect(a.cx - a.ancho / 2).withContext(encuadre).toBeGreaterThan(0);
        expect(a.cx + a.ancho / 2).withContext(encuadre).toBeLessThan(1);
        expect(a.cy + a.alto / 2).withContext(encuadre).toBeLessThan(1);
        // La misma puerta: igual proporción en píxeles en las dos fotos.
        const aspecto = ASPECTO_FOTO[encuadre];
        expect(a.alto / (a.ancho * aspecto)).withContext(encuadre).toBeCloseTo(h.alto / (h.ancho * aspecto), 2);
        const f = FOCO[encuadre];
        expect(f.x).toBeGreaterThan(a.cx - a.ancho / 2);
        expect(f.x).toBeLessThan(a.cx + a.ancho / 2);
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

  describe('coincidencia y composición', () => {
    for (const { encuadre, ancho, alto } of PANTALLAS) {
      it(`${encuadre}: la hoja de la fachada cae exactamente sobre la de la puerta abierta`, () => {
        const desde = huecoEnPantalla(ancho, alto, ASPECTO_FOTO[encuadre], HUECO[encuadre]);
        const hasta = huecoEnPantalla(ancho, alto, ASPECTO_FOTO[encuadre], HOJA_ABIERTA[encuadre]);
        const t = coincidencia(desde, hasta);
        const ai = aplicar(t, desde.cx - desde.ancho / 2, desde.cy - desde.alto / 2);
        const ad = aplicar(t, desde.cx + desde.ancho / 2, desde.cy + desde.alto / 2);
        expect(ai.x).toBeCloseTo(hasta.cx - hasta.ancho / 2, 6);
        expect(ad.x).toBeCloseTo(hasta.cx + hasta.ancho / 2, 6);
        // Alto: la misma puerta, a menos de un 2 % del alto medido.
        expect(Math.abs(ai.y - (hasta.cy - hasta.alto / 2))).toBeLessThan(hasta.alto * 0.02);
        expect(Math.abs(ad.y - (hasta.cy + hasta.alto / 2))).toBeLessThan(hasta.alto * 0.02);
      });
    }

    it('componer aplica primero la de dentro', () => {
      const a = { x: 10, y: 20, escala: 2 };
      const b = { x: -5, y: 3, escala: 3 };
      const c = componer(a, b);
      const directo = aplicar(a, aplicar(b, 7, 11).x, aplicar(b, 7, 11).y);
      expect(aplicar(c, 7, 11).x).toBeCloseTo(directo.x, 10);
      expect(aplicar(c, 7, 11).y).toBeCloseTo(directo.y, 10);
    });

    it('escalarEn deja quieto su punto', () => {
      const t = escalarEn(300, 200, 1.15);
      expect(aplicar(t, 300, 200).x).toBeCloseTo(300, 10);
      expect(aplicar(t, 300, 200).y).toBeCloseTo(200, 10);
      expect(t.escala).toBe(1.15);
    });
  });

  describe('camaraPuerta', () => {
    for (const { encuadre, ancho, alto } of PANTALLAS) {
      describe(encuadre, () => {
        const aspecto = ASPECTO_FOTO[encuadre];
        const hojaFachada = huecoEnPantalla(ancho, alto, aspecto, HUECO[encuadre]);
        const hojaAbierta = huecoEnPantalla(ancho, alto, aspecto, HOJA_ABIERTA[encuadre]);
        const foco = puntoEnPantalla(ancho, alto, aspecto, FOCO[encuadre]);
        const camara = (u: number) => camaraPuerta(u, hojaFachada, hojaAbierta, foco, ancho, alto);
        const uReferencia = estadoPuerta(0.4).camara;

        it('en 0 la fachada no se mueve', () => {
          const c = camara(0);
          expect(c.fachada.x).toBeCloseTo(0, 6);
          expect(c.fachada.y).toBeCloseTo(0, 6);
          expect(c.fachada.escala).toBeCloseTo(1, 6);
        });

        it('las dos fotos llevan la hoja al mismo sitio en todo el recorrido', () => {
          for (const u of PROGRESOS) {
            const c = camara(u);
            const f = aplicar(c.fachada, hojaFachada.cx - hojaFachada.ancho / 2, hojaFachada.cy);
            const a = aplicar(c.abierta, hojaAbierta.cx - hojaAbierta.ancho / 2, hojaAbierta.cy);
            expect(f.x).withContext(`u=${u}`).toBeCloseTo(a.x, 6);
            expect(f.y).withContext(`u=${u}`).toBeCloseTo(a.y, 6);
          }
        });

        it(`en 0,4 la fachada está a ${ESCALA_FACHADA_REFERENCIA}× y el marco del portón sigue a la vista`, () => {
          const c = camara(uReferencia);
          expect(c.fachada.escala).toBeCloseTo(ESCALA_FACHADA_REFERENCIA, 6);
          expect(c.fachada.escala).toBeGreaterThanOrEqual(2);
          expect(c.fachada.escala).toBeLessThanOrEqual(3);
          // Los dos cantos verticales de la hoja, en pantalla.
          const izq = aplicar(c.fachada, hojaFachada.cx - hojaFachada.ancho / 2, hojaFachada.cy);
          const der = aplicar(c.fachada, hojaFachada.cx + hojaFachada.ancho / 2, hojaFachada.cy);
          expect(izq.x).toBeGreaterThan(0);
          expect(der.x).toBeLessThan(ancho);
        });

        it('escala geométrica: crece siempre al mismo ritmo y la fachada cubre la pantalla', () => {
          let anterior = camara(0).abierta.escala;
          const ritmo = camara(0.01).abierta.escala / anterior;
          for (const u of PROGRESOS.slice(1)) {
            const c = camara(u);
            expect(c.abierta.escala / anterior).withContext(`u=${u}`).toBeCloseTo(ritmo, 6);
            anterior = c.abierta.escala;
            expect(c.fachada.x).withContext(`u=${u}`).toBeLessThanOrEqual(1e-6);
            expect(c.fachada.y).withContext(`u=${u}`).toBeLessThanOrEqual(1e-6);
            expect(c.fachada.x + ancho * c.fachada.escala).withContext(`u=${u}`).toBeGreaterThanOrEqual(ancho - 1e-6);
            expect(c.fachada.y + alto * c.fachada.escala).withContext(`u=${u}`).toBeGreaterThanOrEqual(alto - 1e-6);
          }
        });

        if (encuadre === 'escritorio') {
          it('la puerta abierta solo se lee cuando su borde de arriba (cortado en la foto) está casi fuera de la pantalla', () => {
            for (let i = 0; i <= 1000; i++) {
              const e = estadoPuerta(i / 1000, undefined, encuadre);
              if (e.abierta.opacidad >= 0.15) {
                expect(camara(e.camara).abierta.y).withContext(`p=${i / 1000}`).toBeLessThanOrEqual(60);
              }
            }
          });
        }

        it('en 1 el foco del hueco queda en el centro y la puerta abierta cubre la pantalla', () => {
          const c = camara(1);
          const centro = aplicar(c.abierta, foco.x, foco.y);
          expect(centro.x).toBeCloseTo(ancho / 2, 6);
          expect(centro.y).toBeCloseTo(alto / 2, 6);
          expect(c.abierta.x).toBeLessThanOrEqual(0);
          expect(c.abierta.y).toBeLessThanOrEqual(0);
          expect(c.abierta.x + ancho * c.abierta.escala).toBeGreaterThanOrEqual(ancho);
          expect(c.abierta.y + alto * c.abierta.escala).toBeGreaterThanOrEqual(alto);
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
