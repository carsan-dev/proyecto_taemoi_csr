import { HttpRequest, HttpResponse } from '@angular/common/http';
import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { servidorSinApiInterceptor } from './servidor-sin-api.interceptor';

describe('servidorSinApiInterceptor', () => {
  function interceptar(plataforma: 'server' | 'browser', url: string) {
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: plataforma }] });
    const respuesta = new HttpResponse({ status: 200, body: { ok: true } });
    const siguiente = jasmine.createSpy('next').and.returnValue(of(respuesta));
    const peticion = new HttpRequest('GET', url);
    const valores: unknown[] = [];
    let completa = false;
    TestBed.runInInjectionContext(() => servidorSinApiInterceptor(peticion, siguiente)).subscribe({
      next: (v) => valores.push(v),
      complete: () => (completa = true),
    });
    return { siguiente, peticion, valores, completa, respuesta };
  }

  it('en el servidor no deja salir ninguna petición a la API: termina vacía y sin error', () => {
    const r = interceptar('server', '/api/turnos/dto');
    expect(r.siguiente).not.toHaveBeenCalled();
    expect(r.valores).toEqual([]);
    expect(r.completa).toBeTrue();
  });

  it('en el servidor tampoco sale ninguna otra petición (no hay red en el build)', () => {
    const r = interceptar('server', 'https://example.org/algo.json');
    expect(r.siguiente).not.toHaveBeenCalled();
    expect(r.completa).toBeTrue();
  });

  it('en el navegador pasa la misma petición, sin tocarla', () => {
    const r = interceptar('browser', '/api/auth/auth-status');
    expect(r.siguiente).toHaveBeenCalledOnceWith(r.peticion);
    expect(r.valores).toEqual([r.respuesta]);
  });
});
