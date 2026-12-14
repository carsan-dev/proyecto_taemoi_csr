import { CelebracionCinturon } from './celebraciones';
import {
  CENTRADO,
  INICIO_SIN_VIEJO,
  MEDIA,
  T,
  TIRON,
  asienta,
  coloresConfeti,
  coloresDe,
  fotogramaCinturon,
  piezasReposo,
} from './cinta-cinturon';
import { creaCinturonFijo, creaCinturonVivo } from './cinturon-svg';
import { Escena, Escenario, caja, desvanece, entranPalabras, llevaALaVista, oculta, retira, salto, seVe } from './escenario';

/** Cinturón: desatarse el viejo y atarse el nuevo. Al cerrar, vuela a la hoja «Tu cinturón» y releva al suyo. */
export function escenaCinturon(e: Escenario, c: CelebracionCinturon): Escena {
  const { acto, momento, confeti } = e;
  const cinto = momento.querySelector<HTMLElement>('.cinto')!;
  const fijo = creaCinturonFijo(piezasReposo(c.nuevo, null));
  cinto.append(fijo.svg);
  const deLaHoja = () => e.raiz.querySelector<SVGElement>('#hoja-cinturon svg.cinturon');
  const desfase = c.viejo ? 0 : INICIO_SIN_VIEJO;
  let atado = e.reducido;
  let cuadro = 0;
  let ahora = 0;
  let releva = (): void => undefined;

  if (!e.reducido) {
    anuda();
  } else if (c.viejo) {
    // Sin recorrido: el dibujo viejo se funde en el nuevo, ya atado.
    const viejo = creaCinturonFijo(piezasReposo(c.viejo, c.conRayitas ? 10 : null));
    cinto.append(viejo.svg);
    const funde: KeyframeAnimationOptions = { duration: 200, delay: 700, easing: 'linear', fill: 'both' };
    acto.anima(viejo.svg, [{ opacity: 1 }, { opacity: 0 }], funde);
    acto.anima(fijo.svg, [{ opacity: 0 }, { opacity: 1 }], funde);
  }

  function anuda(): void {
    const vivo = creaCinturonVivo();
    cinto.append(vivo.svg);
    fijo.svg.style.visibility = 'hidden';
    releva = () => {
      fijo.svg.style.visibility = '';
      vivo.svg.style.display = 'none';
    };
    const o = caja(cinto);
    const u = o.w / 340;
    const boton = caja(momento.querySelector('.pie-momento button')!);
    const opciones = {
      viejo: c.viejo && coloresDe(c.viejo),
      nuevo: coloresDe(c.nuevo),
      rayitas: c.conRayitas,
      margen: o.x / u,
      alza: Math.max(0, (o.y + 12 - boton.y) / u + 200),
    };
    vivo.pinta(fotogramaCinturon(desfase, opciones));
    // El reloj es el de la subida del papel: si el primer fotograma tarda, todo espera a la vez.
    const sube = acto.anima(cinto, [{ transform: `translateY(${e.alto}px)` }, { transform: 'none' }], { duration: 560 });
    const paso = (t: number): void => {
      const desde = sube?.startTime;
      ahora = desfase + (typeof desde === 'number' ? Math.max(0, (t - desde) / 1000) : 0);
      vivo.pinta(fotogramaCinturon(ahora, opciones));
      if (ahora >= T.tiron && !atado) climax();
      if (ahora < T.fin) cuadro = acto.cuadro(paso);
      else releva();
    };
    cuadro = acto.cuadro(paso);

    const nudoCerrado = (T.tiron - desfase) * 1000;
    salto(acto, momento.querySelector('.tras img'), nudoCerrado + 40, e.alto * 0.45, 900);
    entranPalabras(e, nudoCerrado + 90);
    acto.anima(
      momento.querySelector('.texto-momento p'),
      [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
      { duration: 420, delay: nudoCerrado + 480 }
    );
  }

  function climax(): void {
    atado = true;
    const o = caja(cinto);
    const rafaga = {
      x: o.x + o.w / 2,
      y: o.y + (30 / 340) * o.w,
      n: 60,
      abre: 64,
      fuerza: 1600,
      colores: coloresConfeti(coloresDe(c.nuevo)),
    };
    confeti.lanza({ ...rafaga, ang: -119 });
    confeti.lanza({ ...rafaga, ang: -61 });
  }

  /** El nudo corre por la banda del centro a su sitio de la hoja, con el reloj del vuelo; las puntas se quedan un poco atrás. */
  function correNudo(): void {
    acto.olvidaCuadro(cuadro);
    releva();
    const resto = (T.fin - ahora) * 1000;
    if (resto > 0) {
      // Se cierra con el tirón aún asentándose: el dibujo fijo lo termina donde iba.
      const sigue = (el: SVGElement, origen: string, f: (r: number) => string): void => {
        el.style.transformOrigin = origen;
        const fotogramas = Array.from({ length: 13 }, (_, i) => ({
          transform: f(asienta(ahora + ((T.fin - ahora) * i) / 12)),
        }));
        acto.anima(el, fotogramas, { duration: resto, easing: 'linear' });
      };
      sigue(fijo.tela, '170px 34px', (r) => `scaleX(${1 + (TIRON.tira * r) / MEDIA})`);
      sigue(fijo.nudo, '90px 34px', (r) => `scale(${1 - TIRON.escala * r})`);
      fijo.cadaPunta.forEach((p, i) => sigue(p, '90px 44px', (r) => `rotate(${(i ? -1 : 1) * TIRON.abre * r}deg)`));
    }
    acto.anima(fijo.atadura, [{ transform: `translateX(${CENTRADO}px)` }, { transform: 'translateX(0px)' }], {
      duration: 580,
      easing: 'cubic-bezier(.45,0,.2,1)',
      fill: 'forwards',
    });
    fijo.puntas.style.transformOrigin = '90px 50px';
    acto.anima(
      fijo.puntas,
      [
        { transform: 'rotate(0deg)', easing: 'ease-in-out' },
        { transform: 'rotate(-6deg)', offset: 0.42, easing: 'ease-in-out' },
        { transform: 'rotate(0deg)' },
      ],
      { duration: 580, easing: 'linear' }
    );
  }

  return {
    trae() {
      const destino = deLaHoja();
      if (destino) llevaALaVista(destino, destino.closest('#hoja-cinturon')!);
    },
    cierra(fin) {
      const destino = deLaHoja();
      retira(e);
      if (!atado || !destino || !seVe(destino)) {
        desvanece(acto, cinto, 160);
        acto.tras(420, fin);
        return;
      }
      // El mismo dibujo cambia de tamaño hasta el de la hoja y lo releva al llegar.
      const o = caja(cinto);
      const d = caja(destino);
      const muestra = oculta(acto, destino);
      correNudo();
      acto
        .anima(cinto, [{ transform: 'none' }, { transform: `translate(${d.x - o.x}px,${d.y - o.y}px) scale(${d.w / o.w})` }], {
          duration: 620,
          easing: 'cubic-bezier(.6,0,.15,1)',
          fill: 'forwards',
        })
        ?.finished.then(
          () => {
            muestra();
            fin();
          },
          () => undefined
        );
    },
  };
}
