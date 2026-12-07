import { PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';

import {
  CLAVE_INTRO_VISTA,
  CLASE_INTRO_PENDIENTE,
  DURACION_INTRO_MS,
  DURACION_INTRO_REDUCIDA_MS,
  DURACION_SALTO_MS,
  EscaparateIntroComponent,
} from './escaparate-intro.component';
import { EscaparateIntroService } from './escaparate-intro.service';
import { AvisoCookiesService } from '../../../../servicios/generales/aviso-cookies.service';

describe('EscaparateIntroComponent', () => {
  let menosMovimiento: boolean;
  let hashOriginal: string;
  let desplazamiento: jasmine.Spy;

  function montar(): { fixture: ComponentFixture<EscaparateIntroComponent>; raiz: HTMLElement } {
    TestBed.configureTestingModule({ imports: [EscaparateIntroComponent] });
    const fixture = TestBed.createComponent(EscaparateIntroComponent);
    fixture.detectChanges();
    return { fixture, raiz: fixture.nativeElement };
  }

  const capa = (raiz: HTMLElement) => raiz.querySelector<HTMLElement>('.intro');

  beforeEach(() => {
    menosMovimiento = false;
    hashOriginal = location.hash;
    sessionStorage.removeItem(CLAVE_INTRO_VISTA);
    spyOn(globalThis, 'matchMedia').and.callFake(
      (consulta: string) =>
        ({
          matches: consulta.includes('reduce') ? menosMovimiento : false,
          media: consulta,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList
    );
    desplazamiento = spyOnProperty(globalThis, 'scrollY').and.returnValue(0);
  });

  afterEach(() => {
    sessionStorage.removeItem(CLAVE_INTRO_VISTA);
    if (location.hash !== hashOriginal) {
      history.replaceState(history.state, '', `${location.pathname}${location.search}${hashOriginal}`);
    }
  });

  it('se muestra en la primera visita: capa oculta a lectores, Maki decorativo, «¡Hola!», el nombre y «Umbrete»', fakeAsync(() => {
    const { fixture, raiz } = montar();
    const intro = capa(raiz);
    expect(intro).not.toBeNull();
    expect(intro!.getAttribute('aria-hidden')).toBe('true');
    const maki = intro!.querySelector('img') as HTMLImageElement;
    expect(maki.getAttribute('src')).toBe('assets/media/escaparate/maki-saludar-3d-240.webp');
    // Es el LCP de la home en el móvil.
    expect(maki.getAttribute('fetchpriority')).toBe('high');
    expect(maki.getAttribute('loading')).toBeNull();
    expect(maki.getAttribute('sizes')).toBe('clamp(132px, 16vw, 196px)');
    expect(maki.getAttribute('alt')).toBe('');
    expect(intro!.querySelector('.hola')!.textContent!.trim()).toBe('¡Hola!');
    expect(intro!.querySelector('.nombre-intro')!.textContent!.trim()).toBe("Moi's Kim Do");
    expect(intro!.querySelector('.lugar')!.textContent!.trim()).toBe('Umbrete');
    expect(intro!.querySelectorAll('button, a, [tabindex]').length).withContext('nada enfocable').toBe(0);
    expect(sessionStorage.getItem(CLAVE_INTRO_VISTA)).withContext('queda marcada como vista').toBe('1');
    fixture.destroy();
  }));

  it('la capa es fija y cubre toda la pantalla, por encima de la página (sus estilos llegan al componente)', fakeAsync(() => {
    const { fixture, raiz } = montar();
    const intro = capa(raiz)!;
    const estilo = getComputedStyle(intro);
    expect(estilo.position).withContext('capa fija, no empuja la portada').toBe('fixed');
    expect(Number(estilo.zIndex)).withContext('encima de cabecera y barra de reserva').toBeGreaterThanOrEqual(50);
    const caja = intro.getBoundingClientRect();
    expect(caja.top).toBe(0);
    expect(caja.left).toBe(0);
    // Viewport sin barras de desplazamiento: es lo que cubre una capa fija con inset 0.
    expect(caja.width).withContext('ancho del viewport').toBe(document.documentElement.clientWidth);
    expect(caja.height).withContext('alto del viewport').toBe(document.documentElement.clientHeight);
    const telon = intro.querySelector<HTMLElement>('.mitad.arriba')!;
    expect(getComputedStyle(telon).position).withContext('el telón azul también tiene sus estilos').toBe('absolute');
    fixture.destroy();
  }));

  it('no se muestra en la segunda visita de la sesión', fakeAsync(() => {
    sessionStorage.setItem(CLAVE_INTRO_VISTA, '1');
    const { raiz } = montar();
    expect(capa(raiz)).toBeNull();
    expect(raiz.querySelector('img')).withContext('ni siquiera pide a Maki').toBeNull();
  }));

  it(`con menos movimiento es un fundido corto de la escena final, quieta (${DURACION_INTRO_REDUCIDA_MS} ms)`, fakeAsync(() => {
    menosMovimiento = true;
    const { fixture, raiz } = montar();
    const intro = capa(raiz)!;
    expect(intro).not.toBeNull();
    expect(intro.classList).toContain('reducida');
    const letra = intro.querySelector<HTMLElement>('.letra')!;
    expect(getComputedStyle(letra).animationName).withContext('sin movimiento').toBe('none');
    expect(getComputedStyle(intro).animationName).toContain('fundido-salida');
    tick(DURACION_INTRO_REDUCIDA_MS - 1);
    fixture.detectChanges();
    expect(capa(raiz)).not.toBeNull();
    tick(1);
    fixture.detectChanges();
    expect(capa(raiz)).toBeNull();
  }));

  it('variante A · Cinturón: dos mitades del azul, la banda en dos mitades que se encuentran, nudo y dos puntas', fakeAsync(() => {
    const { fixture, raiz } = montar();
    const intro = capa(raiz)!;
    expect(intro.querySelectorAll('.mitad').length).toBe(2);
    expect(intro.querySelectorAll('.banda-intro.izq, .banda-intro.der').length).toBe(2);
    expect(intro.querySelector('.nudo-intro .lazada')).not.toBeNull();
    expect(intro.querySelectorAll('.nudo-intro .punta').length).toBe(2);
    const letras = Array.from(intro.querySelectorAll<HTMLElement>('.letra'));
    expect(letras.map((l) => l.textContent).join('')).toBe("Moi'sKimDo");
    expect(letras.map((l) => l.style.getPropertyValue('--i'))).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
    expect(getComputedStyle(intro.querySelector('.lazada')!).animationDelay)
      .withContext('el nudo, cuando la banda llega al centro (120 + 500 ms)')
      .toBe('0.62s');
    fixture.destroy();
  }));

  it('las rayas de la banda son un mosaico SVG, no degradados (compilarlos en la GPU daba tirones al tenderla)', fakeAsync(() => {
    const { fixture, raiz } = montar();
    const banda = getComputedStyle(capa(raiz)!.querySelector('.banda-intro')!);
    expect(banda.backgroundImage).not.toContain('gradient');
    expect(banda.backgroundImage).toContain('data:image/svg+xml');
    expect(banda.backgroundSize).withContext('una baldosa de 10 px (6 de raya y 4 de hueco) por el alto de la banda').toBe('10px 28px');
    expect(banda.backgroundRepeat).toBe('repeat-x');
    fixture.destroy();
  }));

  it('la salida (fundido del cinturón y telón) espera 800 ms tras la escena completa', fakeAsync(() => {
    const { fixture, raiz } = montar();
    const intro = capa(raiz)!;
    expect(getComputedStyle(intro.querySelector('.cinturon-intro')!).animationDelay).toBe('2.04s');
    expect(getComputedStyle(intro.querySelector('.mitad.arriba')!).animationDelay).toBe('2.06s');
    expect(getComputedStyle(intro.querySelector('.mitad.abajo')!).animationDelay).toBe('2.06s');
    expect(getComputedStyle(intro.querySelector('.lugar .escribe')!).animationDelay).withContext('las entradas no cambian').toBe('0.92s');
    fixture.destroy();
  }));

  it('un gesto durante la pausa la salta igual', fakeAsync(() => {
    const { fixture, raiz } = montar();
    tick(1600);
    globalThis.dispatchEvent(new Event('pointerdown'));
    fixture.detectChanges();
    expect(capa(raiz)?.classList).toContain('saltando');
    tick(DURACION_SALTO_MS);
    fixture.detectChanges();
    expect(capa(raiz)).toBeNull();
  }));

  it('no se muestra con ahorro de datos', fakeAsync(() => {
    spyOnProperty(navigator as Navigator & { connection?: unknown }, 'connection').and.returnValue({ saveData: true });
    const { raiz } = montar();
    expect(capa(raiz)).toBeNull();
  }));

  it('no aparece si se llega con la página ya desplazada', fakeAsync(() => {
    desplazamiento.and.returnValue(240);
    const { raiz } = montar();
    expect(capa(raiz)).toBeNull();
  }));

  it('no aparece si se llega a un ancla de la página', fakeAsync(() => {
    history.replaceState(history.state, '', `${location.pathname}${location.search}#reserva`);
    const { raiz } = montar();
    expect(capa(raiz)).toBeNull();
  }));

  it('si el almacenamiento de la sesión falla, se muestra igual y no rompe', fakeAsync(() => {
    spyOn(Storage.prototype, 'getItem').and.throwError('bloqueado');
    spyOn(Storage.prototype, 'setItem').and.throwError('bloqueado');
    const { fixture, raiz } = montar();
    expect(capa(raiz)).not.toBeNull();
    tick(DURACION_INTRO_MS);
    fixture.detectChanges();
    expect(capa(raiz)).toBeNull();
  }));

  it(`se retira sola al acabar (${DURACION_INTRO_MS} ms, con la pausa de 800 ms) y no deja nodos`, fakeAsync(() => {
    expect(DURACION_INTRO_MS).toBe(2600);
    const { fixture, raiz } = montar();
    tick(DURACION_INTRO_MS - 1);
    fixture.detectChanges();
    expect(capa(raiz)).not.toBeNull();
    tick(1);
    fixture.detectChanges();
    expect(capa(raiz)).toBeNull();
    expect(raiz.children.length).toBe(0);
  }));

  for (const [gesto, lanzar] of [
    ['al tocar', () => globalThis.dispatchEvent(new Event('pointerdown'))],
    ['con una tecla', () => globalThis.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))],
    ['con la rueda', () => globalThis.dispatchEvent(new WheelEvent('wheel', { deltaY: 40 }))],
    ['al deslizar', () => globalThis.dispatchEvent(new Event('touchstart'))],
  ] as const) {
    it(`se salta ${gesto}: se retira en ${DURACION_SALTO_MS} ms (≤ 150 ms)`, fakeAsync(() => {
      expect(DURACION_SALTO_MS).toBeLessThanOrEqual(150);
      const { fixture, raiz } = montar();
      tick(200);
      lanzar();
      fixture.detectChanges();
      expect(capa(raiz)?.classList).withContext('se desvanece al momento').toContain('saltando');
      tick(DURACION_SALTO_MS);
      fixture.detectChanges();
      expect(capa(raiz)).toBeNull();
      // Retirada: un gesto más no hace nada ni deja temporizadores colgados.
      lanzar();
      tick(DURACION_INTRO_MS);
      fixture.detectChanges();
      expect(capa(raiz)).toBeNull();
    }));
  }

  describe('el aviso de cookies espera a que acabe', () => {
    const enEspera = () => TestBed.inject(AvisoCookiesService).enEspera();

    it('lo retiene mientras está en pantalla y lo suelta al retirarse sola', fakeAsync(() => {
      const { fixture } = montar();
      expect(enEspera()).withContext('con la intro en pantalla').toBeTrue();
      tick(DURACION_INTRO_MS - 1);
      expect(enEspera()).toBeTrue();
      tick(1);
      fixture.detectChanges();
      expect(enEspera()).withContext('al acabar').toBeFalse();
    }));

    it('lo suelta al saltarla, en cuanto se retira', fakeAsync(() => {
      const { fixture } = montar();
      tick(200);
      globalThis.dispatchEvent(new Event('pointerdown'));
      expect(enEspera()).withContext('mientras se desvanece').toBeTrue();
      tick(DURACION_SALTO_MS);
      fixture.detectChanges();
      expect(enEspera()).toBeFalse();
    }));

    it('sin intro (segunda visita) no lo retiene nunca', fakeAsync(() => {
      sessionStorage.setItem(CLAVE_INTRO_VISTA, '1');
      montar();
      expect(enEspera()).toBeFalse();
    }));

    it('si se destruye a mitad (se navega fuera), lo suelta', fakeAsync(() => {
      const { fixture } = montar();
      tick(300);
      fixture.destroy();
      expect(enEspera()).toBeFalse();
    }));
  });

  describe('dice a la puerta cuándo está en pantalla (para que prepare su interior al acabar)', () => {
    const enCurso = () => TestBed.inject(EscaparateIntroService).enCurso();

    it('en curso mientras está en pantalla; acabada al retirarse sola', fakeAsync(() => {
      const { fixture } = montar();
      expect(enCurso()).toBeTrue();
      tick(DURACION_INTRO_MS - 1);
      expect(enCurso()).toBeTrue();
      tick(1);
      fixture.detectChanges();
      expect(enCurso()).toBeFalse();
    }));

    it('acabada al saltarla, en cuanto se retira', fakeAsync(() => {
      montar();
      tick(200);
      globalThis.dispatchEvent(new Event('pointerdown'));
      expect(enCurso()).toBeTrue();
      tick(DURACION_SALTO_MS);
      expect(enCurso()).toBeFalse();
    }));

    it('sin intro (segunda visita) nunca está en curso', fakeAsync(() => {
      sessionStorage.setItem(CLAVE_INTRO_VISTA, '1');
      montar();
      expect(enCurso()).toBeFalse();
    }));

    it('si se destruye a mitad, acaba', fakeAsync(() => {
      const { fixture } = montar();
      tick(300);
      fixture.destroy();
      expect(enCurso()).toBeFalse();
    }));
  });

  it('al destruirse deja de escuchar y no deja temporizadores', fakeAsync(() => {
    const { fixture } = montar();
    const quitar = spyOn(globalThis, 'removeEventListener').and.callThrough();
    fixture.destroy();
    expect(quitar).toHaveBeenCalledWith('pointerdown', jasmine.any(Function), jasmine.anything());
  }));

  /**
   * Home prerenderizada (decisión d573): el script de index.html tapa de azul la primera visita con
   * `html.escaparate-intro-pendiente` hasta que la introducción arranca. Ella quita la clase al montarse.
   */
  describe('el azul de la home prerenderizada (clase del index.html)', () => {
    const html = document.documentElement;

    afterEach(() => html.classList.remove(CLASE_INTRO_PENDIENTE));

    it('la clase es la que pone el script de index.html', () => {
      expect(CLASE_INTRO_PENDIENTE).toBe('escaparate-intro-pendiente');
    });

    it('navegador, primera visita: la quita al montarse y la capa de la intro ya está pintada', fakeAsync(() => {
      html.classList.add(CLASE_INTRO_PENDIENTE);
      const { fixture, raiz } = montar();
      expect(html.classList).not.toContain(CLASE_INTRO_PENDIENTE);
      expect(capa(raiz)).not.toBeNull();
      fixture.destroy();
    }));

    it('navegador, sin intro (segunda visita): la quita igual, para que se vea la home', fakeAsync(() => {
      sessionStorage.setItem(CLAVE_INTRO_VISTA, '1');
      html.classList.add(CLASE_INTRO_PENDIENTE);
      const { raiz } = montar();
      expect(html.classList).not.toContain(CLASE_INTRO_PENDIENTE);
      expect(capa(raiz)).toBeNull();
    }));

    it('servidor (prerender): ni capa ni toca el documento', fakeAsync(() => {
      html.classList.add(CLASE_INTRO_PENDIENTE);
      TestBed.configureTestingModule({
        imports: [EscaparateIntroComponent],
        providers: [{ provide: PLATFORM_ID, useValue: 'server' }],
      });
      const fixture = TestBed.createComponent(EscaparateIntroComponent);
      fixture.detectChanges();
      expect(capa(fixture.nativeElement)).toBeNull();
      expect(html.classList).toContain(CLASE_INTRO_PENDIENTE);
      expect(sessionStorage.getItem(CLAVE_INTRO_VISTA)).withContext('no la marca como vista').toBeNull();
    }));
  });
});
