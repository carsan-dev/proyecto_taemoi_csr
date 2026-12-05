import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';

import {
  CLAVE_INTRO_VISTA,
  DURACION_INTRO_MS,
  DURACION_SALTO_MS,
  EscaparateIntroComponent,
} from './escaparate-intro.component';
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

  it('se muestra en la primera visita: capa oculta a lectores, Maki decorativo y «Moi\'s Kim Do · Umbrete»', fakeAsync(() => {
    const { fixture, raiz } = montar();
    const intro = capa(raiz);
    expect(intro).not.toBeNull();
    expect(intro!.getAttribute('aria-hidden')).toBe('true');
    const maki = intro!.querySelector('img') as HTMLImageElement;
    expect(maki.getAttribute('src')).toBe('assets/media/escaparate/maki-saludar-3d.webp');
    expect(maki.getAttribute('alt')).toBe('');
    expect(intro!.textContent?.trim()).toBe("Moi's Kim Do · Umbrete");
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
    const telon = intro.querySelector<HTMLElement>('.telon.izquierda')!;
    expect(getComputedStyle(telon).position).withContext('el telón azul también tiene sus estilos').toBe('absolute');
    fixture.destroy();
  }));

  it('no se muestra en la segunda visita de la sesión', fakeAsync(() => {
    sessionStorage.setItem(CLAVE_INTRO_VISTA, '1');
    const { raiz } = montar();
    expect(capa(raiz)).toBeNull();
    expect(raiz.querySelector('img')).withContext('ni siquiera pide a Maki').toBeNull();
  }));

  it('no se muestra con menos movimiento', fakeAsync(() => {
    menosMovimiento = true;
    const { raiz } = montar();
    expect(capa(raiz)).toBeNull();
    expect(sessionStorage.getItem(CLAVE_INTRO_VISTA)).toBeNull();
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

  it(`se retira sola al acabar (${DURACION_INTRO_MS} ms, no más de 1,5 s) y no deja nodos`, fakeAsync(() => {
    expect(DURACION_INTRO_MS).toBeLessThanOrEqual(1500);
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

    it('sin intro (segunda visita o menos movimiento) no lo retiene nunca', fakeAsync(() => {
      sessionStorage.setItem(CLAVE_INTRO_VISTA, '1');
      montar();
      expect(enEspera()).toBeFalse();
      TestBed.resetTestingModule();
      sessionStorage.removeItem(CLAVE_INTRO_VISTA);
      menosMovimiento = true;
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

  it('al destruirse deja de escuchar y no deja temporizadores', fakeAsync(() => {
    const { fixture } = montar();
    const quitar = spyOn(globalThis, 'removeEventListener').and.callThrough();
    fixture.destroy();
    expect(quitar).toHaveBeenCalledWith('pointerdown', jasmine.any(Function), jasmine.anything());
  }));
});
