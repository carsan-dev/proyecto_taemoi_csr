import { EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ScrollLockService } from '../../../../servicios/generales/scroll-lock.service';
import { marcadoCinturon } from '../logica/cinturon-dibujo';
import { Acto } from './acto';
import { Celebracion, GradoCelebrado } from './celebraciones';
import { DirectorCelebraciones, GuionCelebracion } from './director';
import { hayEstorbo } from './estorbos';

const grado = (codigo: string, color1: string): GradoCelebrado => ({ codigo, nombre: codigo, color1, color2: null });
const CUMPLE: Celebracion = { tipo: 'CUMPLEANOS', alumnoId: 1, clave: 2026 };
const CINTO: Celebracion = {
  tipo: 'CINTURON',
  alumnoId: 1,
  clave: 12,
  deporte: 'TAEKWONDO',
  viejo: grado('NARANJA', '#FFA500'),
  nuevo: grado('VERDE', '#008000'),
  conRayitas: true,
};
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function hasta(cond: () => unknown, que: string, ms = 4500): Promise<void> {
  const fin = performance.now() + ms;
  while (!cond()) {
    if (performance.now() > fin) throw new Error(`No ha llegado: ${que}`);
    await pausa(10);
  }
}

describe('DirectorCelebraciones (momentos a pantalla completa)', () => {
  let director: DirectorCelebraciones;
  let raiz: HTMLElement;
  let origen: HTMLButtonElement;
  let bloqueos: number;
  let reducido: boolean;
  let vigente: boolean;
  let guion: GuionCelebracion & { alAparecer: jasmine.Spy; alCubrir: jasmine.Spy };

  const capa = () => document.querySelector<HTMLElement>('app-area-capa-celebraciones');
  const momento = () => document.querySelector<HTMLElement>('.momento');
  const boton = () => momento()!.querySelector('button')!;
  const lienzo = () => capa()!.querySelector('canvas')!;
  const maki = () => raiz.querySelector<HTMLElement>('.maki-boton img')!;
  const enLaHoja = () => raiz.querySelector<SVGElement>('#hoja-cinturon svg.cinturon');
  const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  /** La página está como antes de empezar. */
  function comoEstaba(): void {
    expect(momento()).toBeNull();
    expect(raiz.inert).toBeFalse();
    expect(bloqueos).toBe(0);
    expect(document.documentElement.style.backgroundColor).toBe('');
    expect(maki().style.opacity).toBe('');
    expect(enLaHoja()?.style.opacity ?? '').toBe('');
  }

  beforeEach(() => {
    bloqueos = 0;
    reducido = false;
    vigente = true;
    const real = window.matchMedia.bind(window);
    spyOn(window, 'matchMedia').and.callFake((q: string) =>
      q.includes('prefers-reduced-motion') ? ({ matches: reducido } as MediaQueryList) : real(q)
    );
    const lock = () => {
      bloqueos++;
      let suelto = false;
      return () => {
        if (!suelto) bloqueos--;
        suelto = true;
      };
    };
    TestBed.configureTestingModule({ providers: [{ provide: ScrollLockService, useValue: { lock } }] });
    director = runInInjectionContext(TestBed.inject(EnvironmentInjector), () => new DirectorCelebraciones());
    raiz = document.createElement('div');
    raiz.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:200px';
    raiz.innerHTML =
      '<button class="origen">Origen</button>' +
      '<button class="maki-boton"><img style="width:60px;height:60px" alt=""></button>' +
      `<div id="hoja-cinturon" style="width:200px">${marcadoCinturon({ color1: '#008000', codigoGrado: 'VERDE', medias: 0 })}</div>` +
      '<svg><g class="banderin"><path d="M0 0H10"/></g></svg>';
    document.body.append(raiz);
    origen = raiz.querySelector('.origen')!;
    origen.focus();
    guion = {
      raiz,
      persona: { nombre: 'Lucía', propia: true },
      vigente: () => vigente,
      alAparecer: jasmine.createSpy('alAparecer'),
      alCubrir: jasmine.createSpy('alCubrir'),
    };
  });

  afterEach(() => {
    director.destruye();
    raiz.remove();
    expect(capa()).toBeNull();
  });

  it('cumpleaños: diálogo con nombre, foco dentro, fondo inerte y sin desplazamiento; Maki vuela a la cabecera', async () => {
    const fin = director.celebra(CUMPLE, guion);
    await hasta(momento, 'el momento');
    expect(guion.alAparecer).toHaveBeenCalledTimes(1);
    expect(momento()!.getAttribute('role')).toBe('dialog');
    expect(momento()!.getAttribute('aria-modal')).toBe('true');
    const titulo = document.getElementById(momento()!.getAttribute('aria-labelledby')!)!;
    expect(titulo.textContent!.replace(/\s+/g, ' ').trim()).toBe('¡Feliz cumpleaños, Lucía!');
    expect(document.activeElement).toBe(boton());
    expect(boton().textContent).toBe('Gracias, Maki');
    expect(boton().offsetHeight).toBeGreaterThanOrEqual(44);
    expect(raiz.inert).toBeTrue();
    expect(bloqueos).toBe(1);

    expect(document.documentElement.style.backgroundColor).toBe('');
    await hasta(() => guion.alCubrir.calls.count(), 'el papel arriba');
    // También el hueco de la barra de desplazamiento.
    expect(document.documentElement.style.backgroundColor).not.toBe('');
    await hasta(() => lienzo().width > 0, 'el confeti');
    boton().click();
    expect(raiz.inert).toBeFalse();
    expect(bloqueos).toBe(0);
    expect(document.activeElement).toBe(origen);
    await hasta(() => maki().style.opacity === '0', 'el vuelo');
    await fin;
    comoEstaba();
    expect(guion.alAparecer).toHaveBeenCalledTimes(1);
    expect(guion.alCubrir).toHaveBeenCalledTimes(1);
  });

  it('cumpleaños: también se cierra con Escape o tocando fuera, aunque sea nada más salir', async () => {
    for (const cierra of [escape, () => momento()!.click()]) {
      const fin = director.celebra(CUMPLE, guion);
      await hasta(momento, 'el momento');
      cierra();
      await fin;
      comoEstaba();
    }
    expect(guion.alAparecer).toHaveBeenCalledTimes(2);
  });

  it('cumpleaños: se cierra solo a los 6 s', async () => {
    const fin = director.celebra(CUMPLE, guion);
    await hasta(momento, 'el momento');
    await pausa(5600);
    expect(momento()!.hasAttribute('aria-hidden')).toBeFalse();
    await fin;
    comoEstaba();
  }, 12000);

  it('cinturón: se desata el viejo, se ata el nuevo con confeti y vuela a la hoja; tocar fuera no lo cierra', async () => {
    const fin = director.celebra(CINTO, guion);
    await hasta(momento, 'el momento');
    const [fijo, vivo] = Array.from(momento()!.querySelectorAll<SVGElement>('.cinto svg'));
    const relleno = () => vivo.querySelector('path')!.getAttribute('fill');
    expect(fijo.style.visibility).toBe('hidden');
    expect(relleno()).toBe('#FFA500');
    momento()!.click();
    expect(momento()!.hasAttribute('aria-hidden')).toBeFalse();
    await hasta(() => relleno() === '#008000', 'el relevo');
    expect(lienzo().width).toBe(0);
    await hasta(() => lienzo().width > 0, 'el confeti del nudo');
    await hasta(() => vivo.style.display === 'none', 'el dibujo fijo');
    expect(fijo.style.visibility).toBe('');
    boton().click();
    await hasta(() => enLaHoja()!.style.opacity === '0', 'el vuelo');
    await fin;
    comoEstaba();
  }, 12000);

  it('cinturón saltado antes de atarse: se desvanece, sin confeti ni vuelo', async () => {
    const fin = director.celebra(CINTO, guion);
    await hasta(() => guion.alCubrir.calls.count(), 'el papel arriba');
    escape();
    await pausa(120);
    expect(enLaHoja()!.style.opacity).toBe('');
    await fin;
    expect(lienzo().width).toBe(0);
    comoEstaba();
  });

  it('cinturón sin anterior: empieza con el nuevo y no dice de dónde viene', async () => {
    void director.celebra({ ...CINTO, viejo: null }, guion);
    await hasta(momento, 'el momento');
    expect(momento()!.querySelector('.cinto svg + svg path')!.getAttribute('fill')).toBe('#008000');
    expect(momento()!.querySelector('.texto-momento p')).toBeNull();
    expect(momento()!.hasAttribute('aria-describedby')).toBeFalse();
  });

  it('sin hoja a la que volar, termina igual', async () => {
    raiz.querySelector('#hoja-cinturon')!.remove();
    const fin = director.celebra(CINTO, guion);
    await hasta(() => momento() && lienzo().width > 0, 'el nudo');
    boton().click();
    await fin;
    comoEstaba();
  }, 12000);

  it('movimiento reducido: escena quieta y sin confeti; tocar a Maki no la mueve', async () => {
    reducido = true;
    const fin = director.celebra(CUMPLE, guion);
    await hasta(momento, 'el momento');
    await pausa(1200);
    expect(lienzo().width).toBe(0);
    expect(momento()!.querySelector('.vuela img')!.getAnimations().length).toBe(0);
    boton().click();
    await fin;
    comoEstaba();
    director.tocaMaki(raiz);
    expect(maki().getAnimations().length).toBe(0);
    expect(lienzo().width).toBe(0);

    const cinto = director.celebra(CINTO, guion);
    await hasta(momento, 'el cinturón');
    expect(momento()!.querySelectorAll('.cinto svg').length).toBe(2);
    boton().click();
    await cinto;
    comoEstaba();
  }, 12000);

  it('cancelar a medias lo deja todo como estaba y no llega nada tarde', async () => {
    const fin = director.celebra(CUMPLE, guion);
    await hasta(momento, 'el momento');
    await hasta(() => lienzo().width > 0, 'el confeti');
    director.cancela();
    await fin;
    comoEstaba();
    expect(document.activeElement).toBe(origen);
    expect(lienzo().width).toBe(0);
    await pausa(500);
    expect(lienzo().width).toBe(0);
    expect(momento()).toBeNull();
  });

  it('destruir en pleno vuelo: ni capa, ni fondo inerte, ni original escondido', async () => {
    const fin = director.celebra(CUMPLE, guion);
    await hasta(() => guion.alCubrir.calls.count(), 'el papel arriba');
    boton().click();
    await hasta(() => maki().style.opacity === '0', 'el vuelo');
    director.destruye();
    await fin;
    expect(capa()).toBeNull();
    comoEstaba();
  });

  it('espera a que se cierre lo que ya hubiera abierto, sin marcar nada mientras', async () => {
    const estorbo = document.createElement('div');
    estorbo.id = 'cookie-consent';
    estorbo.textContent = 'Cookies';
    document.body.append(estorbo);
    const fin = director.celebra(CUMPLE, guion);
    await pausa(400);
    expect(momento()).toBeNull();
    expect(guion.alAparecer).not.toHaveBeenCalled();
    estorbo.remove();
    await hasta(momento, 'el momento');
    expect(guion.alAparecer).toHaveBeenCalledTimes(1);
    escape();
    await fin;
  });

  it('si mientras espera se cancela o deja de estar pendiente, no sale', async () => {
    const estorbo = document.createElement('div');
    estorbo.setAttribute('aria-modal', 'true');
    estorbo.textContent = 'Ayuda';
    document.body.append(estorbo);
    const cancelada = director.celebra(CUMPLE, guion);
    await pausa(50);
    director.cancela();
    await cancelada;
    const caducada = director.celebra(CUMPLE, guion);
    await pausa(50);
    vigente = false;
    estorbo.remove();
    await caducada;
    expect(momento()).toBeNull();
    expect(guion.alAparecer).not.toHaveBeenCalled();
  });

  it('si se abre algo mientras se espera el pintado, tampoco sale hasta que se cierra', async () => {
    const estorbo = document.createElement('div');
    estorbo.setAttribute('aria-modal', 'true');
    estorbo.textContent = 'Ayuda';
    let abierto = false;
    const real = window.requestAnimationFrame.bind(window);
    spyOn(window, 'requestAnimationFrame').and.callFake((f) =>
      real((t) => {
        if (!abierto) document.body.append(estorbo);
        abierto = true;
        f(t);
      })
    );
    const fin = director.celebra(CUMPLE, guion);
    await hasta(() => abierto, 'el estorbo');
    await pausa(300);
    expect(momento()).toBeNull();
    expect(guion.alAparecer).not.toHaveBeenCalled();
    estorbo.remove();
    await hasta(momento, 'el momento');
    escape();
    await fin;
    comoEstaba();
  });

  describe('si algo se rompe, se desmonta, termina con el error y la página queda como estaba', () => {
    const rota = () => {
      throw new Error('rota');
    };
    /** Sin ayuda de quien llama: nadie cancela al director. */
    async function termina(fin: Promise<void>): Promise<void> {
      await expectAsync(Promise.race([fin, pausa(2500)])).toBeRejectedWithError('rota');
      comoEstaba();
      expect(document.activeElement).toBe(origen);
    }

    it('al dar el foco', async () => {
      const enfoca = HTMLElement.prototype.focus;
      spyOn(HTMLElement.prototype, 'focus').and.callFake(function (this: HTMLElement, opciones?: FocusOptions) {
        if (this.closest('.momento')) rota();
        enfoca.call(this, opciones);
      });
      await termina(director.celebra(CUMPLE, guion));
    });

    it('al avisar de que ha aparecido', async () => {
      guion.alAparecer.and.callFake(rota);
      await termina(director.celebra(CINTO, guion));
    });

    it('al preparar lo de debajo, también cerrando antes de que el papel llegue arriba', async () => {
      guion.alCubrir.and.callFake(rota);
      await termina(director.celebra(CUMPLE, guion));
      const fin = director.celebra(CUMPLE, guion);
      await hasta(momento, 'el momento');
      escape();
      await termina(fin);
    });

    for (const [caso, celebracion] of [['cumpleaños', CUMPLE], ['cinturón', CINTO]] as const) {
      it(`al traer el sitio o al cerrar, en el fotograma siguiente (${caso})`, async () => {
        const fin = director.celebra(celebracion, guion);
        await hasta(() => guion.alCubrir.calls.count(), 'el papel arriba');
        const busca = raiz.querySelector.bind(raiz);
        spyOn(raiz, 'querySelector').and.callFake(rota);
        boton().click();
        fin.catch(() => (raiz.querySelector = busca));
        await termina(fin);
      });
    }

    it('y después se puede celebrar otra vez', async () => {
      guion.alAparecer.and.callFake(rota);
      await termina(director.celebra(CUMPLE, guion));
      guion.alAparecer.and.stub();
      const fin = director.celebra(CUMPLE, guion);
      await hasta(momento, 'el momento');
      escape();
      await fin;
      comoEstaba();
    });
  });

  it('estorban los diálogos, los avisos y el menú «Cuenta» abiertos; lo escondido, no', () => {
    const el = document.createElement('div');
    document.body.append(el);
    for (const [html, estorba] of [
      ['<section aria-modal="true">x</section>', true],
      ['<section aria-modal="true" style="display:none">x</section>', false],
      ['<dialog open>x</dialog>', true],
      ['<div class="swal2-container">x</div>', true],
      ['<button class="boton-cuenta" aria-expanded="true">x</button>', true],
      ['<button class="boton-cuenta" aria-expanded="false">x</button>', false],
      ['', false],
    ] as const) {
      el.innerHTML = html;
      expect(hayEstorbo()).withContext(html).toBe(estorba);
    }
    el.remove();
  });

  it('tocar a Maki: salta, suelta confeti y mece los banderines; al cancelar se corta', () => {
    const banderin = raiz.querySelector('.banderin')!;
    director.tocaMaki(raiz);
    expect(maki().getAnimations().length).toBe(1);
    expect(banderin.getAnimations().length).toBe(1);
    expect(lienzo().width).toBeGreaterThan(0);
    director.cancela();
    expect(maki().getAnimations().length).toBe(0);
    expect(banderin.getAnimations().length).toBe(0);
    expect(lienzo().width).toBe(0);
  });
});

describe('Acto (lo que se mueve o espera, cancelable de una vez)', () => {
  it('cancela relojes, fotogramas, animaciones y oyentes, y deshace lo pendiente una sola vez', async () => {
    const acto = new Acto();
    const tarde = jasmine.createSpy('tarde');
    const deshace = jasmine.createSpy('deshace');
    const quitado = jasmine.createSpy('quitado');
    const el = document.createElement('div');
    document.body.append(el);
    acto.tras(20, tarde);
    acto.cuadro(tarde);
    acto.oye(el, 'click', tarde);
    acto.anima(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 5000, fill: 'forwards' });
    acto.alCancelar(deshace);
    acto.alCancelar(quitado)();
    acto.cancela();
    acto.cancela();
    el.click();
    await pausa(60);
    expect(tarde).not.toHaveBeenCalled();
    expect(deshace).toHaveBeenCalledTimes(1);
    expect(quitado).not.toHaveBeenCalled();
    expect(el.getAnimations().length).toBe(0);
    expect(acto.anima(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 10 })).toBeNull();
    el.remove();
  });
});
