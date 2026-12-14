import { SUBE, VAIVEN } from './acto';
import { COLORES_FIESTA } from './confeti';
import { Escena, Escenario, caja, desvanece, entranPalabras, oculta, retira, salto, seVe } from './escenario';

/** Cumpleaños: la fiesta en el tablón. Al cerrar, Maki vuela a su sitio de la cabecera. */
export function escenaCumpleanos(e: Escenario): Escena {
  const { acto, momento, confeti, ancho, alto } = e;
  const deLaCabecera = () => e.raiz.querySelector<HTMLElement>('.maki-boton img');

  if (!e.reducido) {
    acto.anima(
      momento.querySelector('.recorte'),
      [{ transform: 'scale(.3) rotate(-25deg)', opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 620, delay: 240 }
    );
    salto(acto, momento.querySelector('.vuela img'), 340, alto * 0.62, 980);
    acto.anima(momento.querySelector('.suelo'), [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'none' }], {
      duration: 260,
      delay: 820,
    });
    entranPalabras(e, 620);
    const rafaga = { y: alto + 4, n: 60, abre: 36, fuerza: alto * 2.75, colores: COLORES_FIESTA };
    e.enMarcha(() => {
      acto.tras(920, () => confeti.lanza({ ...rafaga, x: -6, ang: -66 }));
      acto.tras(1120, () => confeti.lanza({ ...rafaga, x: ancho + 6, ang: -114 }));
    });
  }

  return {
    trae() {
      const maki = deLaCabecera();
      if (maki && !seVe(maki)) scrollTo({ top: 0, behavior: 'instant' });
    },
    cierra(fin) {
      const vuela = momento.querySelector<HTMLElement>('.vuela')!;
      const maki = deLaCabecera();
      if (!maki || !seVe(maki)) {
        retira(e);
        desvanece(acto, vuela, 130);
        acto.tras(420, fin);
        return;
      }
      // FLIP: del sitio donde esté ahora mismo hasta la cabecera.
      const base = caja(vuela);
      const ahora = caja(vuela.querySelector('img')!);
      const meta = caja(maki);
      acto.corta(momento);
      const s0 = Math.min(1, ahora.h / base.h);
      const x0 = ahora.x + ahora.w / 2 - (base.w * s0) / 2 - base.x;
      const y0 = ahora.y + ahora.h - base.h * s0 - base.y;
      const x1 = meta.x - base.x;
      const y1 = meta.y - base.y;
      const s1 = meta.w / base.w;
      const muestra = oculta(acto, maki);
      retira(e);
      const medio = { x: x0 + (x1 - x0) * 0.42, y: y0 + (y1 - y0) * 0.72, s: s0 + (s1 - s0) * 0.6 };
      const vuelo = acto.anima(
        vuela,
        [
          { transform: `translate(${x0}px,${y0}px) scale(${s0})`, easing: 'cubic-bezier(.45,0,.75,.6)' },
          { transform: `translate(${medio.x}px,${medio.y}px) scale(${medio.s})`, easing: 'cubic-bezier(.2,.6,.3,1)', offset: 0.45 },
          { transform: `translate(${x1}px,${y1}px) scale(${s1})` },
        ],
        { duration: 640, fill: 'forwards' }
      );
      e.mece(200, 1);
      vuelo?.finished.then(
        () => {
          muestra();
          maki.style.transformOrigin = '50% 90%';
          acto.anima(
            maki,
            [{ transform: 'scale(1.07,.92)', easing: SUBE }, { transform: 'scale(.98,1.03)', easing: VAIVEN }, { transform: 'none' }],
            { duration: 320 }
          );
          fin();
        },
        () => undefined
      );
    },
  };
}
