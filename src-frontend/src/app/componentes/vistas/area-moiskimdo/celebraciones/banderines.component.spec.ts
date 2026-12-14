import { TestBed } from '@angular/core/testing';

import { tramosBanderines } from './banderines';
import { AreaBanderinesComponent } from './banderines.component';

describe('Banderines del cumpleaños', () => {
  it('2 tramos en el móvil, 3 en tableta y 5 en escritorio, de lado a lado', () => {
    expect(tramosBanderines(0)).toEqual([]);
    for (const [ancho, n] of [[360, 2], [390, 2], [844, 3], [1280, 5]]) {
      const tramos = tramosBanderines(ancho);
      expect(tramos.length).withContext(`${ancho}`).toBe(n);
      expect(tramos[0].x).toBe(14);
      expect(tramos[n - 1].x + tramos[n - 1].ancho).toBeCloseTo(ancho - 14, 5);
      expect(tramos.every((t) => t.banderines.length >= 4)).toBeTrue();
    }
  });

  it('se pintan al conocer el ancho, decorativos y con una chincheta más que tramos', async () => {
    const fixture = TestBed.createComponent(AreaBanderinesComponent);
    const el = fixture.nativeElement as HTMLElement;
    el.style.cssText = 'display:block;position:fixed;left:0;right:auto;width:390px';
    document.body.append(el);
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 60));
    fixture.detectChanges();
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelectorAll('svg.tramo').length).toBe(2);
    expect(el.querySelectorAll('.chincheta').length).toBe(3);
    expect(el.querySelectorAll('.banderin').length).toBe(10);
    fixture.destroy();
  });
});
