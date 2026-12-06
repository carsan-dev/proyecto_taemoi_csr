import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MS_SALUDO_MAKI, MakiSaludaDirective } from './maki-saluda.directive';

@Component({
  standalone: true,
  imports: [MakiSaludaDirective],
  template: `<img escaparateMakiSaluda alt="" width="10" height="10" />`,
})
class AnfitrionComponent {}

describe('MakiSaludaDirective (pieza 7)', () => {
  let fixture: ComponentFixture<AnfitrionComponent>;
  let maki: HTMLImageElement;
  let reducido: boolean;

  beforeEach(() => {
    reducido = false;
    spyOn(window, 'matchMedia').and.callFake(
      (q: string) => ({ matches: q.includes('reduce') && reducido }) as MediaQueryList,
    );
    fixture = TestBed.createComponent(AnfitrionComponent);
    fixture.detectChanges();
    maki = fixture.nativeElement.querySelector('img');
  });

  const saludos = () => maki.getAnimations().length;

  it('saluda al tocarlo: giro de 4° en 240 ms que se suma al gesto en curso', () => {
    const animar = spyOn(maki, 'animate').and.callThrough();
    maki.click();
    expect(animar).toHaveBeenCalledTimes(1);
    const [fotogramas, opciones] = animar.calls.mostRecent().args as [Keyframe[], KeyframeAnimationOptions];
    expect(fotogramas.map((f) => f['transform'])).toEqual(['rotate(0deg)', 'rotate(4deg)', 'rotate(0deg)']);
    expect(opciones).toEqual(jasmine.objectContaining({ duration: MS_SALUDO_MAKI, easing: 'ease-in-out', composite: 'add' }));
  });

  it('no se apila: mientras saluda, otro toque no hace nada', () => {
    maki.click();
    maki.click();
    maki.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    expect(saludos()).toBe(1);
  });

  it('con el ratón saluda al entrar; con el dedo, solo al tocar', () => {
    maki.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }));
    expect(saludos()).toBe(0);
    maki.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    expect(saludos()).toBe(1);
  });

  it('con movimiento reducido se queda quieto', () => {
    reducido = true;
    maki.click();
    maki.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    expect(saludos()).toBe(0);
  });
});
