import {
  BALANCEO_PX,
  baseFachada,
  baseInterior,
  cajaInterior,
  capaEn,
  DURACION,
  Encuadre,
  ESCENAS,
  estadoTexto,
  FIN_JUNTA_TITULAR,
  FIN_SALIDA_TITULAR,
  fotograma,
  FOCAL,
  HOLGURA,
  INICIO_SALIDA_TITULAR,
  lateral,
  margenes,
  montarEscena,
  pasoInercia,
  profundidad,
  progresoPuerta,
  rectEnPantalla,
  REDUCCION_INTERIOR,
  relativaABase,
  SEPARACION_REAL,
  suavizar,
  TOPE_SIN_INTERIOR,
  tramo,
  VAIVEN_PX,
  velocidad,
  Z_FACHADA,
} from './escaparate-puerta.animacion';

/** Progresos de 0 a 1 en pasos de 0,01. */
const PROGRESOS = Array.from({ length: 101 }, (_, i) => i / 100);
/** Progresos de 0 a 1 en pasos de 0,0025. */
const FINOS = Array.from({ length: 401 }, (_, i) => i / 400);

const PANTALLAS = [
  { encuadre: 'escritorio', ancho: 1920, alto: 1080 },
  { encuadre: 'escritorio', ancho: 1440, alto: 900 },
  { encuadre: 'escritorio', ancho: 2560, alto: 1300 },
  { encuadre: 'escritorio', ancho: 1280, alto: 1024 },
  { encuadre: 'movil', ancho: 390, alto: 844 },
  { encuadre: 'movil', ancho: 360, alto: 640 },
  { encuadre: 'movil', ancho: 768, alto: 1024 },
] as const;

const cubrir = (encuadre: Encuadre, plano: 'fachada' | 'umbral' | 'tatami', ancho: number, alto: number) =>
  Math.max(ancho / ESCENAS[encuadre][plano].ancho, alto / ESCENAS[encuadre][plano].alto);

/** Puntos de una rejilla de n × n sobre la pantalla (bordes incluidos). */
function rejilla(ancho: number, alto: number, n: number): [number, number][] {
  const puntos: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= n; j++) {
      puntos.push([(i * ancho) / n, (j * alto) / n]);
    }
  }
  return puntos;
}

describe('escaparate-puerta.animacion', () => {
  describe('curvas', () => {
    it('suavizar va de 0 a 1 pasando por 0,5 en el centro; tramo recorta fuera del intervalo', () => {
      expect(suavizar(0)).toBe(0);
      expect(suavizar(0.5)).toBe(0.5);
      expect(suavizar(1)).toBe(1);
      expect(tramo(0.1, 0.2, 0.4)).toBe(0);
      expect(tramo(0.3, 0.2, 0.4)).toBeCloseTo(0.5, 10);
      expect(tramo(0.9, 0.2, 0.4)).toBe(1);
    });

    it('la profundidad es la del clip: quieta al empezar, arranque suave, paso constante, frenada y quieta al acabar', () => {
      const final = ESCENAS.escritorio.final;
      expect(profundidad(0)).toBe(0);
      expect(profundidad(0.2)).toBe(0);
      expect(profundidad(5.2)).toBeCloseTo(final, 6);
      expect(profundidad(DURACION)).toBeCloseTo(final, 6);
      let antes = -1;
      for (const p of FINOS) {
        const c = profundidad(p * DURACION);
        expect(c).toBeGreaterThanOrEqual(antes);
        antes = c;
      }
      // Velocidad: 0 parada, 1 en crucero (entre el arranque y la frenada).
      expect(velocidad(0)).toBe(0);
      expect(velocidad(0.25)).toBeLessThan(0.05);
      expect(velocidad(2.5)).toBeCloseTo(1, 3);
      expect(velocidad(DURACION)).toBe(0);
    });
  });

  describe('montarEscena', () => {
    for (const { encuadre, ancho, alto } of PANTALLAS) {
      it(`${encuadre} ${ancho}×${alto}: los planos están donde los pone el clip`, () => {
        const e = montarEscena(encuadre, ancho, alto);
        const cfg = ESCENAS[encuadre];
        // La fachada a la distancia focal, a pantalla completa con un 4 % de aumento.
        expect(e.fachada.z).toBe(Z_FACHADA);
        expect(e.fachada.s).toBeCloseTo(cubrir(encuadre, 'fachada', ancho, alto) * cfg.fachada.aumento, 10);
        // El umbral detrás, a la distancia real, y con su tamaño real respecto a la fachada.
        expect(e.umbral.z).toBe(Z_FACHADA + cfg.separacion);
        expect(cfg.separacion / Z_FACHADA).toBeCloseTo(SEPARACION_REAL, 10);
        expect(e.umbral.s).toBeCloseTo(cfg.umbral.tamanoReal * e.fachada.s, 10);
        // Se ve con su encuadre desde donde se hizo la foto: pasada la cámara por el hueco y antes de la puerta de cristal.
        // (en escritorio, la profundidad fijada en `enFoto`: la de la foto apaisada que se usaba antes).
        const kFoto = FOCAL / (e.umbral.z - e.enFotoUmbral);
        if (cfg.umbral.enFoto === undefined) {
          expect(e.umbral.s * kFoto).toBeCloseTo(cubrir(encuadre, 'umbral', ancho, alto) * cfg.umbral.aumento, 10);
        } else {
          expect(e.enFotoUmbral).toBe(cfg.umbral.enFoto);
        }
        expect(e.enFotoUmbral).toBeGreaterThan(cfg.enHueco);
        expect(e.enFotoUmbral).toBeLessThan(e.umbral.z);
        // Visto desde ahí, el ancla del tatami queda justo detrás de la del umbral.
        const ojo = lateral(e, e.enFotoUmbral);
        const proyectar = (plano: 'umbral' | 'tatami') => {
          const p = cfg[plano];
          const [mx, my] = margenes(p);
          const mundo = e[plano];
          const d = mundo.z - e.enFotoUmbral;
          return [
            (mundo.origen[0] + (p.ancla[0] + mx) * mundo.s - ojo[0]) / d,
            (mundo.origen[1] + (p.ancla[1] + my) * mundo.s - ojo[1]) / d,
          ];
        };
        const [ux, uy] = proyectar('umbral');
        const [tx, ty] = proyectar('tatami');
        expect(tx).toBeCloseTo(ux, 8);
        expect(ty).toBeCloseTo(uy, 8);
        // El tatami, al final, con su encuadre final.
        const kFinal = FOCAL / (e.tatami.z - cfg.final);
        expect(e.tatami.s * kFinal).toBeCloseTo(cubrir(encuadre, 'tatami', ancho, alto) * cfg.tatami.aumentoFinal, 8);
        expect(e.tatami.z).toBeGreaterThan(e.umbral.z);
        // La cámara sale del centro, pasa por el hueco y gira hacia el paso.
        expect(lateral(e, 0)).toEqual([0, 0]);
        expect(lateral(e, cfg.enHueco)[0]).toBeCloseTo(e.nudos[1][1], 8);
        expect(lateral(e, cfg.final)[1]).toBeCloseTo(e.nudos[3][2], 8);
      });
    }

    it('la escena depende del encuadre: las fotos verticales en móvil', () => {
      expect(montarEscena('movil', 390, 844).fachada.s).not.toBeCloseTo(montarEscena('escritorio', 390, 844).fachada.s, 6);
    });
  });

  describe('fotograma', () => {
    it('en 0 (escritorio 1920×1080): la fachada con `mirada` en el centro, el interior visto por el hueco, oscuro', () => {
      const e = montarEscena('escritorio', 1920, 1080);
      const f = fotograma(e, 0);
      expect(f.c).toBe(0);
      expect(f.balanceo).toEqual([0, 0]);
      expect(f.fachada.visible && f.umbral.visible && f.tatami.visible).toBeTrue();
      const fa = ESCENAS.escritorio.fachada;
      // El punto `mirada` de la fachada cae en el centro de la pantalla.
      const centro = rectEnPantalla(e, f.fachada, fa, [fa.mirada[0], fa.mirada[1], fa.mirada[0], fa.mirada[1]]);
      expect(centro[0]).toBeCloseTo(960, 6);
      expect(centro[1]).toBeCloseTo(540, 6);
      expect(f.fachada.escala).toBeCloseTo(e.fachada.s * HOLGURA, 10);
      // La caja de la hoja de estilos es este mismo fotograma: relativa a ella, la identidad.
      expect(relativaABase(f.fachada, baseFachada(e))).toEqual({ x: 0, y: 0, escala: 1, visible: true });
      expect(f.penumbra).toBeCloseTo(0.8, 10);
      expect(f.destello).toBe(0);
      // Por el hueco se ve el umbral; fuera, la fachada.
      const hueco = rectEnPantalla(e, f.fachada, fa, fa.hueco);
      expect(capaEn(e, f, (hueco[0] + hueco[2]) / 2, (hueco[1] + hueco[3]) / 2)).not.toBe('fachada');
      expect(capaEn(e, f, 10, 10)).toBe('fachada');
      // La puerta de cristal, al fondo y con su tamaño real: respecto a la fachada, más pequeña que en su foto.
      const real = (ESCENAS.escritorio.umbral.tamanoReal * Z_FACHADA) / e.umbral.z;
      expect(f.umbral.escala / f.fachada.escala).toBeCloseTo(real, 10);
    });

    it('a mitad (escritorio 1920×1080): la fachada muy cerca, aún a la vista; por el paso se ve el tatami', () => {
      const e = montarEscena('escritorio', 1920, 1080);
      const f = fotograma(e, 0.5);
      expect(f.c).toBeCloseTo(profundidad(0.5 * DURACION), 10);
      expect(f.c).toBeGreaterThan(600);
      expect(f.c).toBeLessThan(Z_FACHADA);
      expect(f.fachada.visible).toBeTrue();
      expect(f.fachada.escala / (e.fachada.s * HOLGURA)).toBeGreaterThan(3);
      expect(f.penumbra).toBeGreaterThan(0.3);
      expect(f.penumbra).toBeLessThan(0.5);
      expect(Math.abs(f.balanceo[0])).toBeLessThanOrEqual(VAIVEN_PX);
      expect(Math.abs(f.balanceo[1])).toBeLessThanOrEqual(BALANCEO_PX);
      expect(capaEn(e, f, 960, 540)).toBe('tatami');
    });

    it('al final: solo el tatami, con su encuadre final y luz plena', () => {
      for (const { encuadre, ancho, alto } of PANTALLAS) {
        const e = montarEscena(encuadre, ancho, alto);
        const f = fotograma(e, 1);
        expect(f.c).toBeCloseTo(ESCENAS[encuadre].final, 6);
        expect(f.fachada.visible).toBeFalse();
        expect(f.umbral.visible).toBeFalse();
        expect(f.tatami.visible).toBeTrue();
        expect(f.tatami.escala).toBeCloseTo(cubrir(encuadre, 'tatami', ancho, alto) * 1.25 * HOLGURA, 6);
        expect(f.penumbra).toBe(0);
        expect(f.destello).toBe(0);
        expect(f.balanceo).toEqual([0, 0]);
      }
    });

    it('desde que solo queda el tatami hasta el final, su foto cubre la pantalla entera (sin penumbra ni reflejos)', () => {
      // Los tamaños de pantalla, con el encuadre que les da CONSULTA_MOVIL (estrecha o en vertical: fotos verticales).
      const tamanos: [number, number][] = [
        [390, 844],
        [360, 800],
        [414, 896],
        [360, 640],
        [768, 1024],
        [1024, 768],
        [1440, 900],
        [1920, 1080],
        [2560, 1300],
      ];
      for (const [ancho, alto] of tamanos) {
        const encuadre: Encuadre = ancho <= 767 || alto >= ancho ? 'movil' : 'escritorio';
        const e = montarEscena(encuadre, ancho, alto);
        const ta = ESCENAS[encuadre].tatami;
        const [mx, my] = margenes(ta);
        // Las cuatro esquinas de la pantalla, en píxeles de la foto del tatami: dentro de la foto (no en su margen).
        const esquinasDentro = (f: ReturnType<typeof fotograma>, contexto: string) => {
          for (const [x, y] of [
            [0, 0],
            [ancho, 0],
            [0, alto],
            [ancho, alto],
          ]) {
            const u = (x - f.tatami.x) / f.tatami.escala - mx;
            const v = (y - f.tatami.y) / f.tatami.escala - my;
            const donde = `${encuadre} ${ancho}×${alto} ${contexto} esquina (${x}, ${y}) → (${u.toFixed(0)}, ${v.toFixed(0)})`;
            expect(u).withContext(donde).toBeGreaterThanOrEqual(0);
            expect(u).withContext(donde).toBeLessThanOrEqual(ta.ancho);
            expect(v).withContext(donde).toBeGreaterThanOrEqual(0);
            expect(v).withContext(donde).toBeLessThanOrEqual(ta.alto);
          }
        };
        esquinasDentro(fotograma(e, 1), 'p 1');
        for (const p of FINOS) {
          for (const conBalanceo of [true, false]) {
            const f = fotograma(e, p, undefined, conBalanceo);
            if (!f.fachada.visible && !f.umbral.visible) {
              esquinasDentro(f, `p ${p}${conBalanceo ? ' con balanceo' : ''}`);
            }
          }
        }
      }
    });

    it('nunca se ve un margen que no sea penumbra (sin reflejos ni cortes) en ningún plano, progreso ni pantalla', () => {
      // Lo visible de cada plano está dentro de su foto o, pasado un borde, en un margen de penumbra en el que la foto
      // se funde (`fundido` > 0 en ese lado). Un margen reflejado o un corte recto nunca deben verse.
      const tamanos: [number, number][] = [
        [390, 844],
        [360, 800],
        [414, 896],
        [360, 640],
        [768, 1024],
        [1024, 768],
        [1280, 1024],
        [1440, 900],
        [1830, 1075],
        [1920, 1080],
        [2560, 1300],
      ];
      // Cada fallo, con el primer progreso en que se ve.
      const fallos = new Map<string, number>();
      for (const [ancho, alto] of tamanos) {
        const encuadre: Encuadre = ancho <= 767 || alto >= ancho ? 'movil' : 'escritorio';
        const e = montarEscena(encuadre, ancho, alto);
        const puntos = rejilla(ancho, alto, 32);
        for (const p of PROGRESOS) {
          for (const conBalanceo of [true, false]) {
            const f = fotograma(e, p, undefined, conBalanceo);
            for (const [x, y] of puntos) {
              const plano = capaEn(e, f, x, y);
              if (plano === null) {
                continue;
              }
              const pl = ESCENAS[encuadre][plano];
              const [mx, my] = margenes(pl);
              const u = (x - f[plano].x) / f[plano].escala - mx;
              const v = (y - f[plano].y) / f[plano].escala - my;
              const [izq, der, arriba, abajo] = pl.fundido ?? [0, 0, 0, 0];
              const lados: [boolean, number, string][] = [
                [u < 0, izq, 'izquierda'],
                [u > pl.ancho, der, 'derecha'],
                [v < 0, arriba, 'arriba'],
                [v > pl.alto, abajo, 'abajo'],
              ];
              for (const [pasado, fundido, lado] of lados) {
                const clave = `${encuadre} ${ancho}×${alto} ${plano} ${lado}`;
                if (pasado && !(fundido > 0) && !fallos.has(clave)) {
                  fallos.set(clave, p);
                }
              }
            }
          }
        }
        // Al final, la foto del tatami limpia hasta los cuatro bordes: ni el margen ni el fundido a la penumbra.
        const ta = ESCENAS[encuadre].tatami;
        const [mx, my] = margenes(ta);
        const [izq, der, arriba, abajo] = ta.fundido ?? [0, 0, 0, 0];
        const fin = fotograma(e, 1);
        for (const [x, y] of [
          [0, 0],
          [ancho, alto],
        ]) {
          const u = (x - fin.tatami.x) / fin.tatami.escala - mx;
          const v = (y - fin.tatami.y) / fin.tatami.escala - my;
          if (u < izq || u > ta.ancho - der || v < arriba || v > ta.alto - abajo) {
            fallos.set(`${encuadre} ${ancho}×${alto} tatami al final con penumbra en (${x}, ${y})`, 1);
          }
        }
      }
      expect([...fallos].map(([clave, p]) => `${clave} (p ${p})`)).toEqual([]);
    });

    it('en móvil (390×844): mismos tramos, con las fotos verticales', () => {
      const e = montarEscena('movil', 390, 844);
      const enCero = fotograma(e, 0);
      const fa = ESCENAS.movil.fachada;
      const centro = rectEnPantalla(e, enCero.fachada, fa, [fa.mirada[0], fa.mirada[1], fa.mirada[0], fa.mirada[1]]);
      expect(centro[0]).toBeCloseTo(195, 6);
      expect(centro[1]).toBeCloseTo(422, 6);
      const mitad = fotograma(e, 0.5);
      expect(mitad.fachada.visible).toBeTrue();
      expect(capaEn(e, mitad, 195, 422)).toBe('tatami');
      expect(fotograma(e, 1).fachada.visible).toBeFalse();
    });

    for (const { encuadre, ancho, alto } of PANTALLAS) {
      it(`${encuadre} ${ancho}×${alto}: cada pared se oculta solo cuando su hueco ya cubre la pantalla, y no vuelve`, () => {
        const e = montarEscena(encuadre, ancho, alto);
        const cfg = ESCENAS[encuadre];
        let fachadaOculta = -1;
        let umbralOculto = -1;
        for (const p of FINOS) {
          const f = fotograma(e, p);
          if (!f.fachada.visible && fachadaOculta < 0) {
            fachadaOculta = p;
            // Justo antes se veía, con su hueco ya casi a pantalla completa.
            const antes = fotograma(e, p - 1 / 400);
            const [x0, y0, x1, y1] = rectEnPantalla(e, antes.fachada, cfg.fachada, cfg.fachada.hueco);
            expect(x1 - x0).toBeGreaterThan(ancho * 0.9);
            expect(y1 - y0).toBeGreaterThan(alto * 0.9);
          }
          if (!f.umbral.visible && umbralOculto < 0) {
            umbralOculto = p;
          }
          if (fachadaOculta >= 0) {
            expect(f.fachada.visible).withContext(`fachada en ${p}`).toBeFalse();
          }
          if (umbralOculto >= 0) {
            expect(f.umbral.visible).withContext(`umbral en ${p}`).toBeFalse();
          }
          expect(f.tatami.visible).toBeTrue();
        }
        // Primero la fachada (a ~0,6) y, tras recorrer la recepción (más del 14 % del recorrido), el umbral.
        expect(fachadaOculta).toBeGreaterThan(0.55);
        expect(fachadaOculta).toBeLessThan(0.66);
        expect(umbralOculto - fachadaOculta).toBeGreaterThan(0.14);
        expect(umbralOculto).toBeLessThan(0.85);
      });

      it(`${encuadre} ${ancho}×${alto}: nunca se ve el fondo ni el borde de un plano`, () => {
        const e = montarEscena(encuadre, ancho, alto);
        const puntos = rejilla(ancho, alto, 24);
        for (const p of PROGRESOS) {
          const f = fotograma(e, p);
          const huecos = puntos.filter(([x, y]) => capaEn(e, f, x, y) === null);
          expect(huecos.length).withContext(`p ${p}: ${JSON.stringify(huecos.slice(0, 3))}`).toBe(0);
        }
      });
    }

    it('dentro del vano el suelo es siempre tatami (sin el suelo de la recepción) y sin la pancarta a la derecha', () => {
      for (const { encuadre, ancho, alto } of PANTALLAS) {
        const e = montarEscena(encuadre, ancho, alto);
        const um = ESCENAS[encuadre].umbral;
        for (const p of [0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7]) {
          const f = fotograma(e, p);
          if (!f.umbral.visible) {
            continue;
          }
          // El paso del umbral en pantalla, recortado a la pantalla: todo lo que se ve dentro es tatami (o la fachada
          // por delante), incluida la franja inferior y el lado derecho, donde estaban el felpudo y la pancarta.
          const [x0, y0, x1, y1] = rectEnPantalla(e, f.umbral, um, um.paso);
          const izq = Math.max(x0 + 2, 0);
          const der = Math.min(x1 - 2, ancho);
          const abajo = Math.min(y1, alto) - 1;
          for (let i = 0; i <= 8; i++) {
            const x = izq + ((der - izq) * i) / 8;
            for (const y of [abajo, Math.max(y0, 0) + (abajo - Math.max(y0, 0)) * 0.75]) {
              expect(capaEn(e, f, x, y)).withContext(`${encuadre} p ${p} (${x}, ${y})`).not.toBe('umbral');
              expect(capaEn(e, f, x, y)).not.toBeNull();
            }
          }
        }
      }
      // El paso llega al borde inferior del fichero y, a la derecha, hasta el marco de la otra hoja de cristal.
      expect(ESCENAS.escritorio.umbral.paso[3]).toBe(ESCENAS.escritorio.umbral.alto + margenes(ESCENAS.escritorio.umbral)[1]);
      expect(ESCENAS.movil.umbral.paso[3]).toBe(ESCENAS.movil.umbral.alto + margenes(ESCENAS.movil.umbral)[1]);
      expect(ESCENAS.escritorio.umbral.paso[2]).toBe(1480);
      expect(ESCENAS.movil.umbral.paso[2]).toBe(1480);
    });

    it('el umbral es la foto vertical de la puerta de cristal entera: en escritorio, arriba y abajo siempre es foto', () => {
      // La misma foto en los dos encuadres, con el mismo paso.
      for (const encuadre of ['escritorio', 'movil'] as const) {
        const um = ESCENAS[encuadre].umbral;
        expect([um.ancho, um.alto]).toEqual([1848, 4000]);
        expect(um.paso.slice(0, 3)).toEqual([506, 1046, 1480]);
      }
      // En escritorio, lo que se ve del umbral nunca cae en su margen de arriba ni en el de abajo (por el paso, abajo, se
      // ve el tatami); a los lados, sí: ahí la recepción se funde en la penumbra del margen.
      const um = ESCENAS.escritorio.umbral;
      const [mx, my] = margenes(um);
      for (const { encuadre, ancho, alto } of PANTALLAS) {
        if (encuadre !== 'escritorio') {
          continue;
        }
        const e = montarEscena(encuadre, ancho, alto);
        const puntos = rejilla(ancho, alto, 24);
        for (const p of PROGRESOS) {
          const f = fotograma(e, p);
          for (const [x, y] of puntos) {
            if (capaEn(e, f, x, y) !== 'umbral') {
              continue;
            }
            const v = (y - f.umbral.y) / f.umbral.escala - my;
            expect(v).withContext(`${ancho}×${alto} p ${p} (${x}, ${y})`).toBeGreaterThanOrEqual(0);
            expect(v).withContext(`${ancho}×${alto} p ${p} (${x}, ${y})`).toBeLessThanOrEqual(um.alto);
            const u = (x - f.umbral.x) / f.umbral.escala - mx;
            expect(u).toBeGreaterThan(-mx);
            expect(u).toBeLessThan(um.ancho + mx);
          }
        }
      }
    });

    it('si falta una foto del interior, la cámara no pasa de la fachada (por el hueco, el fondo oscuro)', () => {
      const e = montarEscena('escritorio', 1440, 900);
      for (const listas of [
        { umbral: false, tatami: false },
        { umbral: true, tatami: false },
        { umbral: false, tatami: true },
      ]) {
        for (const p of PROGRESOS) {
          const f = fotograma(e, p, listas);
          expect(f.c).toBeLessThanOrEqual(TOPE_SIN_INTERIOR);
          expect(f.fachada.visible).toBeTrue();
        }
        // Parada en el tope: sin balanceo.
        expect(fotograma(e, 1, listas).balanceo).toEqual([0, 0]);
      }
      expect(fotograma(e, 1, { umbral: true, tatami: true }).fachada.visible).toBeFalse();
    });

    it('la luz: el interior oscuro se abre al cruzar, con un destello breve y suave', () => {
      const e = montarEscena('escritorio', 1920, 1080);
      let pico = 0;
      let antes = 1;
      for (const p of FINOS) {
        const f = fotograma(e, p);
        expect(f.penumbra).toBeLessThanOrEqual(antes + 1e-12);
        antes = f.penumbra;
        pico = Math.max(pico, f.destello);
      }
      expect(pico).toBeGreaterThan(0.05);
      expect(pico).toBeLessThanOrEqual(0.09);
    });

    it('el balanceo del paso va atado al progreso, es pequeño y se puede quitar', () => {
      const e = montarEscena('escritorio', 1920, 1080);
      for (const p of FINOS) {
        const f = fotograma(e, p);
        expect(Math.abs(f.balanceo[0])).toBeLessThanOrEqual(VAIVEN_PX);
        expect(Math.abs(f.balanceo[1])).toBeLessThanOrEqual(BALANCEO_PX);
        // El mismo progreso da siempre el mismo balanceo.
        expect(fotograma(e, p).balanceo).toEqual(f.balanceo);
        expect(fotograma(e, p, undefined, false).balanceo).toEqual([0, 0]);
      }
      expect(FINOS.some((p) => Math.abs(fotograma(e, p).balanceo[1]) > 1)).toBeTrue();
    });
  });

  describe('cajas del umbral y del tatami', () => {
    /** Ancho de la foto más grande que se sirve de cada plano (srcset de la plantilla). */
    const FOTO_MAYOR: Record<Encuadre, Record<'umbral' | 'tatami', number>> = {
      escritorio: { umbral: 3848, tatami: 2560 },
      movil: { umbral: 1080, tatami: 1080 },
    };

    for (const encuadre of ['escritorio', 'movil'] as const) {
      it(`${encuadre}: la caja es el fichero reducido, en px enteros, con su misma proporción y sin perder la foto`, () => {
        for (const plano of ['umbral', 'tatami'] as const) {
          const k = REDUCCION_INTERIOR[encuadre][plano];
          expect(k).withContext(plano).toBeGreaterThanOrEqual(1);
          const [ancho, alto] = cajaInterior(ESCENAS[encuadre][plano], k);
          const [anchoFichero, altoFichero] = cajaInterior(ESCENAS[encuadre][plano], 1);
          expect(Number.isInteger(ancho) && Number.isInteger(alto)).withContext(`${plano}: ${ancho}×${alto}`).toBeTrue();
          expect(ancho * k).toBe(anchoFichero);
          expect(alto * k).toBe(altoFichero);
          // Rasterizada a 1:1 con 2 px de pantalla por px CSS (los móviles; el escritorio, a 1), la caja tiene al menos los
          // píxeles de la foto mayor: reducirla no le quita detalle.
          const dpr = encuadre === 'movil' ? 2 : 1;
          expect(ancho * dpr).withContext(plano).toBeGreaterThanOrEqual(FOTO_MAYOR[encuadre][plano] * 0.9);
        }
      });
    }

    it('en móvil las dos cajas, rasterizadas a 2,8125 px por px CSS, se quedan en una fracción de las de antes', () => {
      for (const plano of ['umbral', 'tatami'] as const) {
        const area = (k: number) => {
          const [a, b] = cajaInterior(ESCENAS.movil[plano], k);
          return a * b * 2.8125 ** 2;
        };
        expect(area(1) / 1e6).withContext(plano).toBeGreaterThan(100);
        expect(area(REDUCCION_INTERIOR.movil[plano]) / 1e6).withContext(plano).toBeLessThan(10);
      }
    });

    it('la base del interior es la caja reducida: la escala pintada es la de la cámara por la reducción, en el mismo sitio', () => {
      for (const { encuadre, ancho, alto } of PANTALLAS) {
        const e = montarEscena(encuadre, ancho, alto);
        for (const p of [0, 0.5, 0.9]) {
          const f = fotograma(e, p);
          for (const plano of ['umbral', 'tatami'] as const) {
            const k = REDUCCION_INTERIOR[encuadre][plano];
            expect(baseInterior(e, plano)).toEqual({ x: 0, y: 0, escala: 1 / k, visible: true });
            const r = relativaABase(f[plano], baseInterior(e, plano));
            expect(r.x).toBeCloseTo(f[plano].x, 10);
            expect(r.y).toBeCloseTo(f[plano].y, 10);
            expect(r.escala).toBeCloseTo(f[plano].escala * k, 12);
          }
        }
      }
    });
  });

  describe('estadoTexto', () => {
    it('el titular y la pista se van al empezar; el nombre llega al final', () => {
      expect(estadoTexto(0).titular).toEqual({ opacidad: 1, desplazamiento: 0, junta: 0, escala: 1 });
      expect(estadoTexto(0).aviso.opacidad).toBe(1);
      expect(estadoTexto(0).nombre.opacidad).toBe(0);
      expect(estadoTexto(0.15).aviso.opacidad).toBe(0);
      expect(estadoTexto(FIN_SALIDA_TITULAR).titular.opacidad).toBe(0);
      expect(estadoTexto(FIN_SALIDA_TITULAR).titular.desplazamiento).toBe(-24);
      expect(estadoTexto(0.8).nombre.opacidad).toBe(0);
      expect(estadoTexto(1).nombre).toEqual({ opacidad: 1, escala: 1 });
      expect(estadoTexto(2)).toEqual(estadoTexto(1));
    });

    it('«PASA AL TATAMI.» arranca con las letras separadas, se junta y crece un 12 % al empezar a bajar', () => {
      expect(estadoTexto(0).titular.junta).toBe(0);
      expect(estadoTexto(0.05).titular.junta).toBeGreaterThan(0);
      expect(estadoTexto(0.05).titular.junta).toBeLessThan(1);
      expect(estadoTexto(0.05).titular.opacidad).withContext('se lee mientras se junta').toBeGreaterThan(0.5);
      expect(estadoTexto(0.15).titular.junta).toBe(1);
      expect(estadoTexto(0.15).titular.escala).toBeCloseTo(1.12, 5);
      expect(estadoTexto(1).titular).toEqual(jasmine.objectContaining({ junta: 1, escala: 1.12 }));
    });

    it('«PASA AL TATAMI.» se lee junta y entera, a opacidad 1, durante un tramo claro antes de irse', () => {
      // Boceto: se junta en el 36 % del recorrido, queda quieto hasta el 40 % y sale hasta el 62 %; escalado a 0,26.
      expect(FIN_JUNTA_TITULAR).toBe(0.15);
      expect(FIN_SALIDA_TITULAR).toBe(0.26);
      expect(FIN_JUNTA_TITULAR / FIN_SALIDA_TITULAR).toBeCloseTo(0.36 / 0.62, 1);
      expect(INICIO_SALIDA_TITULAR / FIN_SALIDA_TITULAR).toBeCloseTo(0.4 / 0.62, 1);
      expect(INICIO_SALIDA_TITULAR - FIN_JUNTA_TITULAR).withContext('tramo quieto, junta y entera').toBeGreaterThanOrEqual(0.02);
      for (let i = Math.round(FIN_JUNTA_TITULAR * 100); i <= Math.round(INICIO_SALIDA_TITULAR * 100); i++) {
        const p = i / 100;
        expect(estadoTexto(p).titular).withContext(`p ${p}`).toEqual({ opacidad: 1, desplazamiento: 0, junta: 1, escala: 1.12 });
      }
      // Mientras se junta no se desvanece.
      expect(estadoTexto(0.05).titular.opacidad).toBe(1);
      const media = estadoTexto((INICIO_SALIDA_TITULAR + FIN_SALIDA_TITULAR) / 2).titular.opacidad;
      expect(media).toBeCloseTo(0.5, 5);
      expect(estadoTexto(FIN_SALIDA_TITULAR).titular.opacidad).toBe(0);
    });

    it('mientras se ve algo de la fachada, el nombre aún no aparece', () => {
      for (const { encuadre, ancho, alto } of PANTALLAS) {
        const e = montarEscena(encuadre, ancho, alto);
        for (const p of PROGRESOS) {
          if (fotograma(e, p).fachada.visible) {
            expect(estadoTexto(p).nombre.opacidad).withContext(`${encuadre} ${p}`).toBe(0);
          }
        }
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

  describe('pasoInercia', () => {
    it('se acerca al objetivo sin pasarse y no depende de la tasa de refresco', () => {
      const uno = pasoInercia(0, 1, 32);
      const dos = pasoInercia(pasoInercia(0, 1, 16), 1, 16);
      expect(uno).toBeGreaterThan(0);
      expect(uno).toBeLessThan(1);
      expect(dos).toBeCloseTo(uno, 10);
    });

    it('sin tiempo no se mueve', () => {
      expect(pasoInercia(0.3, 1, 0)).toBe(0.3);
      expect(pasoInercia(0.3, 1, -5)).toBe(0.3);
    });

    it('tras 1 s está prácticamente en el objetivo', () => {
      expect(pasoInercia(0, 1, 1000)).toBeGreaterThan(0.9999);
    });
  });
});
