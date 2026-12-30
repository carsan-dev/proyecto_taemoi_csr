import { TestBed } from '@angular/core/testing';
import { NavigationCancel, NavigationEnd, NavigationError, ResolveStart, Router, provideRouter } from '@angular/router';

import { alLlegar } from './al-llegar';

describe('alLlegar (pieza 5)', () => {
  let router: Router;
  let pasos: string[];

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'una', children: [] },
          { path: 'otra', children: [] },
          { path: 'cerrada', canActivate: [() => false], children: [] },
          { path: 'rota', resolve: { nada: () => Promise.reject(new Error('fallo ficticio')) }, children: [] },
        ]),
      ],
    });
    router = TestBed.inject(Router);
    pasos = [];
    await router.navigateByUrl('/una');
  });

  it('sin navegación en marcha, lo hace ya y una sola vez', async () => {
    alLlegar(router, () => pasos.push('aviso'));
    expect(pasos).toEqual(['aviso']);
    await router.navigateByUrl('/otra');
    expect(pasos).toEqual(['aviso']);
  });

  it('durante una navegación espera a llegar; las siguientes no lo repiten', async () => {
    const eventos = router.events.subscribe((e) => {
      if (e instanceof ResolveStart) {
        alLlegar(router, () => pasos.push('aviso'));
        pasos.push('por el camino');
      } else if (e instanceof NavigationEnd) {
        pasos.push('llegada');
      }
    });
    await router.navigateByUrl('/otra');
    eventos.unsubscribe();
    expect(pasos).toEqual(['por el camino', 'llegada', 'aviso']);
    await router.navigateByUrl('/una');
    expect(pasos.length).toBe(3);
  });

  for (const [caso, ruta, final] of [
    ['se cancela', '/cerrada', NavigationCancel],
    ['falla', '/rota', NavigationError],
  ] as const) {
    it(`si la navegación ${caso}, no se queda sin hacer`, async () => {
      const eventos = router.events.subscribe((e) => {
        if (e instanceof final) {
          pasos.push('fin');
        }
      });
      const navegacion = router.navigateByUrl(ruta).catch(() => false);
      expect(router.currentNavigation()).not.toBeNull();
      alLlegar(router, () => pasos.push('aviso'));
      expect(pasos).toEqual([]);
      await navegacion;
      eventos.unsubscribe();
      expect(pasos).toEqual(['fin', 'aviso']);
    });
  }
});
