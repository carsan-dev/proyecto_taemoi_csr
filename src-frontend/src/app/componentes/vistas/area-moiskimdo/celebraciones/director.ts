import { ApplicationRef, ComponentRef, EnvironmentInjector, NgZone, createComponent, inject } from '@angular/core';

import { ScrollLockService } from '../../../../servicios/generales/scroll-lock.service';
import { Acto, CAE, SUBE, VAIVEN } from './acto';
import { CapaCelebracionesComponent } from './capa-celebraciones.component';
import { Celebracion, TipoCelebracion } from './celebraciones';
import { COLORES_TOQUE, LienzoConfeti } from './confeti';
import { escenaCinturon } from './escena-cinturon';
import { escenaCumpleanos } from './escena-cumpleanos';
import { Escenario, caja, desvanece } from './escenario';
import { hayEstorbo, sinEstorbos } from './estorbos';
import { PersonaCelebrada, textosMomento } from './momento-textos';

/** El cumpleaños se cierra solo; el cinturón espera a «Seguir». */
export const MS_CUMPLEANOS = 6000;
const MS_SUBE = 560;
const MS_REDUCIDO = 200;
/** Lo más que se espera a las imágenes y a la letra del titular antes de salir. */
const MS_PREPARA = 1500;
/** Respiro entre una celebración y la siguiente: se ve llegar el cinturón a la hoja. */
const MS_RESPIRO = 600;
/** Hasta este alto (móvil apaisado) el cinturón encoge y sube un poco. */
const ALTO_APAISADO = 500;

export interface GuionCelebracion {
  /** El host de Inicio. */
  readonly raiz: HTMLElement;
  readonly persona: PersonaCelebrada;
  /** ¿Sigue pendiente? Se mira justo antes de salir: mientras se espera pueden cambiar la persona o el día. */
  readonly vigente: () => boolean;
  /** Acaba de aparecer. */
  readonly alAparecer: () => void;
  /** El papel ya lo tapa todo (o se cierra antes): momento de preparar lo de debajo. */
  readonly alCubrir: () => void;
}

/**
 * Pone en escena las celebraciones de Inicio (boceto `boceto-celebraciones`). Llega en su propio fichero, solo si hay
 * algo que celebrar. Trabaja fuera de la zona de Angular: ni las animaciones ni el confeti disparan la detección de
 * cambios. Todo cuelga de un `Acto`: `cancela()` deja la página como estaba (foco, desplazamiento y fondo).
 *
 * Se crea en un contexto de inyección.
 */
export class DirectorCelebraciones {
  private readonly app = inject(ApplicationRef);
  private readonly entorno = inject(EnvironmentInjector);
  private readonly zona = inject(NgZone);
  private readonly scrollLock = inject(ScrollLockService);

  private acto = new Acto();
  private capa: ComponentRef<CapaCelebracionesComponent> | null = null;
  private lienzo: LienzoConfeti | null = null;
  private ultimoFin = -Infinity;

  /**
   * Se cumple cuando el momento se ha ido, o sin llegar a salir si deja de estar vigente o se cancela. Si algo falla, se
   * rechaza con la página ya como estaba.
   */
  celebra(celebracion: Celebracion, guion: GuionCelebracion): Promise<void> {
    this.cancela();
    const acto = this.acto;
    return this.zona.runOutsideAngular(async () => {
      await Promise.all([this.prepara(acto, celebracion.tipo), this.respiro(acto)]);
      // Mientras se espera el pintado puede abrirse algo: se mira otra vez justo antes de salir.
      do {
        await sinEstorbos(acto);
        await pintada(acto);
      } while (acto.vivo && hayEstorbo());
      if (!acto.vivo || !guion.vigente()) return;
      await this.momento(acto, celebracion, guion);
      this.ultimoFin = performance.now();
    });
  }

  /** Tocar a Maki en su cumpleaños: salta y suelta confeti. Con movimiento reducido, quieta. */
  tocaMaki(raiz: HTMLElement): void {
    const maki = raiz.querySelector<HTMLElement>('.maki-boton img');
    if (!maki || reducido()) return;
    this.zona.runOutsideAngular(() => {
      const c = caja(maki);
      maki.style.transformOrigin = '50% 90%';
      this.acto.anima(
        maki,
        [
          { transform: 'none', easing: SUBE },
          { transform: 'scale(1.1,.86)', offset: 0.2, easing: SUBE },
          { transform: 'translateY(-16px) scale(.96,1.06)', offset: 0.5, easing: CAE },
          { transform: 'scale(1.06,.93)', offset: 0.76, easing: VAIVEN },
          { transform: 'none' },
        ],
        { duration: 560 }
      );
      this.confeti().lanza({
        x: c.x + c.w / 2,
        y: c.y + c.h / 2,
        n: 44,
        ang: -108,
        abre: 110,
        fuerza: 620,
        colores: COLORES_TOQUE,
      });
      mece(this.acto, raiz, 0, 0.7);
    });
  }

  /** Corta lo que haya en marcha y deja la página como estaba. */
  cancela(): void {
    this.acto.cancela();
    this.acto = new Acto();
    this.lienzo?.para();
  }

  /** Cancela y, además, quita la capa. */
  destruye(): void {
    this.acto.cancela();
    this.lienzo?.para();
    this.lienzo = null;
    this.capa?.destroy();
    this.capa = null;
  }

  private montaCapa(): ComponentRef<CapaCelebracionesComponent> {
    if (!this.capa) {
      this.capa = createComponent(CapaCelebracionesComponent, { environmentInjector: this.entorno });
      this.app.attachView(this.capa.hostView);
      document.body.append(this.capa.location.nativeElement);
      this.capa.changeDetectorRef.detectChanges();
    }
    return this.capa;
  }

  private confeti(): LienzoConfeti {
    this.lienzo ??= new LienzoConfeti(this.montaCapa().instance.el.querySelector('canvas')!);
    return this.lienzo;
  }

  private prepara(acto: Acto, tipo: TipoCelebracion): Promise<unknown> {
    const { instance } = this.montaCapa();
    const imagen = new Image();
    imagen.src = tipo === 'CUMPLEANOS' ? instance.makiCumpleanos : instance.makiCinturon;
    const listas = [imagen.decode(), document.fonts?.load('800 40px "Bricolage Grotesque"')];
    return Promise.race([Promise.allSettled(listas), espera(acto, MS_PREPARA)]);
  }

  private respiro(acto: Acto): Promise<void> {
    const falta = MS_RESPIRO - (performance.now() - this.ultimoFin);
    return falta > 0 ? espera(acto, falta) : Promise.resolve();
  }

  /** Momento a pantalla completa: diálogo, foco y cierre. */
  private momento(acto: Acto, celebracion: Celebracion, guion: GuionCelebracion): Promise<void> {
    const sinMovimiento = reducido();
    const esCumpleanos = celebracion.tipo === 'CUMPLEANOS';
    const capa = this.montaCapa();
    const confeti = this.confeti();
    const { el } = capa.instance;
    const activo = document.activeElement;
    const volver = activo instanceof HTMLElement && activo !== document.body ? activo : null;


    return new Promise<void>((listo, rechaza) => {
      // Cómo deshacer cada cosa, apuntado en cuanto se hace: si la siguiente falla, la página no se queda bloqueada.
      let destine: () => void = () => undefined;
      let enciende: () => void = () => undefined;
      let sueltaScroll: () => void = () => undefined;
      let devuelto = false;
      /** Fondo, desplazamiento y foco, como estaban. */
      const devuelve = (): void => {
        if (devuelto) return;
        devuelto = true;
        destine();
        enciende();
        sueltaScroll();
        const enfocado = document.activeElement;
        if (!(enfocado instanceof HTMLElement) || !el.contains(enfocado)) return;
        if (volver?.isConnected) volver.focus({ preventScroll: true });
        else enfocado.blur();
      };
      let cerrado = false;
      let quitado = false;
      const fin = (): void => {
        if (quitado) return;
        quitado = true;
        olvidaCancelar();
        acto.alFallar = null;
        capa.instance.momento.set(null);
        capa.changeDetectorRef.detectChanges();
        listo();
      };
      const olvidaCancelar = acto.alCancelar(() => {
        try {
          devuelve();
        } finally {
          fin();
        }
      });
      // Falle donde falle, el papel se quita y la promesa termina.
      acto.alFallar = (error) => {
        rechaza(error);
        this.cancela();
      };
      acto.intenta(() => {
        capa.instance.momento.set({ tipo: celebracion.tipo, textos: textosMomento(celebracion, guion.persona) });
        capa.changeDetectorRef.detectChanges();
        const momento = el.querySelector<HTMLElement>('.momento')!;
        const boton = momento.querySelector('button')!;
        mide(el, celebracion.tipo);

        enciende = apaga(el);
        sueltaScroll = this.scrollLock.lock();
        boton.focus({ preventScroll: true });
        this.zona.run(guion.alAparecer);

        let papelArriba = false;
        let preparado = false;
        const preparaDebajo = (): void => {
          if (preparado) return;
          preparado = true;
          this.zona.run(guion.alCubrir);
        };
        const entrada = sinMovimiento
          ? acto.anima(momento, [{ opacity: 0 }, { opacity: 1 }], { duration: MS_REDUCIDO, easing: 'linear' })
          : acto.anima(
              momento.querySelector('.hoja-entera'),
              [{ transform: `translateY(${el.offsetHeight + 40}px)` }, { transform: 'none' }],
              { duration: MS_SUBE }
            );
        // Con el reloj de la propia animación: si el primer fotograma tarda, lo demás espera con ella.
        acto.alAcabar(entrada, () => {
          papelArriba = true;
          if (!cerrado) destine = tine(momento);
          preparaDebajo();
        });

        const escenario: Escenario = {
          acto,
          momento,
          confeti,
          raiz: guion.raiz,
          reducido: sinMovimiento,
          enMarcha: (f) => void entrada?.ready.then(() => acto.intenta(f), () => undefined),
          ancho: el.offsetWidth,
          alto: el.offsetHeight,
          mece: (desde, fuerza) => mece(acto, guion.raiz, desde, fuerza),
        };
        if (!sinMovimiento) {
          acto.anima(boton, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, delay: 60, easing: 'linear' });
        }
        const escena = esCumpleanos ? escenaCumpleanos(escenario) : escenaCinturon(escenario, celebracion);

        const cierra = (): void => {
          if (cerrado) return;
          cerrado = true;
          if (reloj) acto.olvida(reloj);
          preparaDebajo();
          momento.style.pointerEvents = 'none';
          devuelve();
          momento.removeAttribute('aria-modal');
          momento.setAttribute('aria-hidden', 'true');
          // La página recupera su desplazamiento en este fotograma (`ScrollLockService` también vigila los diálogos): se
          // mide en el siguiente, con el papel aún puesto.
          acto.cuadro(() => {
            if (papelArriba) escena.trae();
            if (!sinMovimiento) {
              escena.cierra(fin);
              return;
            }
            acto.alAcabar(desvanece(acto, momento, MS_REDUCIDO), fin);
          });
        };
        const reloj = esCumpleanos ? acto.tras(MS_CUMPLEANOS, cierra) : null;
        acto.oye(boton, 'click', cierra);
        acto.oye(document, 'keydown', (ev) => {
          if ((ev as KeyboardEvent).key !== 'Escape' || cerrado) return;
          ev.preventDefault();
          cierra();
        });
        if (esCumpleanos) acto.oye(momento, 'click', cierra);
        // Al girar el móvil se recoloca; si ya volaba, termina su vuelo.
        acto.oye(window, 'resize', () => {
          if (!cerrado) mide(el, celebracion.tipo);
        });
      });
    });
  }
}

function reducido(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * En escritorio, el hueco de la barra de desplazamiento (`scrollbar-gutter: stable`) se queda con el fondo de la página
 * y nada puede pintar encima: con el papel arriba, toma su color. Devuelve cómo deshacerlo.
 */
function tine(momento: HTMLElement): () => void {
  const { style } = document.documentElement;
  const antes = style.backgroundColor;
  style.backgroundColor = getComputedStyle(momento).getPropertyValue('--c').trim();
  return () => (style.backgroundColor = antes);
}

/** Inicio ya pintado: así el papel no sube a tirones mientras el navegador acaba la página. */
function pintada(acto: Acto): Promise<void> {
  return new Promise((listo) => {
    if (!acto.vivo) return listo();
    const quita = acto.alCancelar(listo);
    acto.cuadro(() =>
      acto.cuadro(() => {
        quita();
        listo();
      })
    );
  });
}

/** Una espera que no se queda colgada si el acto se cancela. */
function espera(acto: Acto, ms: number): Promise<void> {
  return new Promise((listo) => {
    if (!acto.vivo) return listo();
    const quita = acto.alCancelar(listo);
    acto.tras(ms, () => {
      quita();
      listo();
    });
  });
}

/** Todo lo demás de la página queda inerte (ni foco, ni lector de pantalla, ni toques); devuelve cómo deshacerlo. */
function apaga(menos: HTMLElement): () => void {
  const apagados = (Array.from(document.body.children) as HTMLElement[]).filter((el) => el !== menos && !el.inert);
  apagados.forEach((el) => (el.inert = true));
  return () => apagados.splice(0).forEach((el) => (el.inert = false));
}

/** Mece los banderines: se desplazan y se van parando. */
function mece(acto: Acto, raiz: HTMLElement, desde: number, fuerza: number): void {
  raiz.querySelectorAll('.banderin').forEach((b, i) => {
    const f = fuerza * (0.8 + (i % 3) * 0.25);
    acto.anima(
      b,
      [0, 5, -4, 2.8, -1.8, 0.9, 0].map((g) => ({ transform: `rotate(${g * f}deg)`, easing: 'ease-in-out' })),
      { duration: 4600, delay: desde + (i % 7) * 70, fill: 'none' }
    );
  });
}

/** Medidas del cinturón según la ventana y, si el texto es largo, un titular que no pise el dibujo. */
function mide(el: HTMLElement, tipo: TipoCelebracion): void {
  const W = el.offsetWidth;
  const H = el.offsetHeight;
  const apaisado = H <= ALTO_APAISADO;
  const yCinto = Math.round(H * (apaisado ? 0.56 : W >= 900 ? 0.62 : 0.6));
  el.style.setProperty('--y-cinto', `${yCinto}px`);
  el.style.setProperty('--w-cinto', `${Math.round(Math.min(W * 0.95, 700, H * (apaisado ? 0.8 : 0.95)))}px`);
  const texto = el.querySelector<HTMLElement>('.texto-momento');
  if (!texto) return;
  // Donde empieza Maki, sin el aire transparente de su imagen.
  const limite =
    tipo === 'CUMPLEANOS' ? H * 0.6 - Math.min(W, H * 0.56) * 0.44 : yCinto - Math.min(W * 0.64, H * 0.38) * 0.78;
  texto.style.removeProperty('--ajuste');
  for (let ajuste = 0.94; ajuste >= 0.5 && texto.offsetTop + texto.offsetHeight > limite; ajuste -= 0.06) {
    texto.style.setProperty('--ajuste', ajuste.toFixed(2));
  }
}
