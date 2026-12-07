import { ApplicationRef, PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { EscaparateHojaComponent } from './escaparate-hoja.component';

const esperar = (ms = 30) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * La hoja programa su revelado al bajar con un `requestAnimationFrame` tras el primer pintado. Eso solo ocurre en el
 * navegador: en el servidor (prerender de moiskimdo.es) no hay fotogramas.
 */
describe('EscaparateHojaComponent · fotogramas solo en el navegador', () => {
  function crear(plataforma: 'browser' | 'server') {
    TestBed.configureTestingModule({
      imports: [EscaparateHojaComponent],
      providers: [{ provide: PLATFORM_ID, useValue: plataforma }],
    });
    const fixture = TestBed.createComponent(EscaparateHojaComponent);
    fixture.detectChanges();
    TestBed.inject(ApplicationRef).tick();
    return fixture;
  }

  it('en el navegador pide un fotograma tras el primer pintado y lo cancela al destruirse', async () => {
    const pedir = spyOn(globalThis, 'requestAnimationFrame').and.returnValue(7);
    const cancelar = spyOn(globalThis, 'cancelAnimationFrame');
    const fixture = crear('browser');
    await esperar();
    expect(pedir).toHaveBeenCalledTimes(1);
    fixture.destroy();
    expect(cancelar).toHaveBeenCalledOnceWith(7);
  });

  it('en el servidor no pide ni cancela fotogramas', async () => {
    const pedir = spyOn(globalThis, 'requestAnimationFrame');
    const cancelar = spyOn(globalThis, 'cancelAnimationFrame');
    const fixture = crear('server');
    await esperar();
    fixture.destroy();
    expect(pedir).not.toHaveBeenCalled();
    expect(cancelar).not.toHaveBeenCalled();
  });
});
