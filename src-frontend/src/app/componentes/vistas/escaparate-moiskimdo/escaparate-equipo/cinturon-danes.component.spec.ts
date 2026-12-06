import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { CinturonDanesComponent } from './cinturon-danes.component';

@Component({
  standalone: true,
  imports: [CinturonDanesComponent],
  template: `<app-escaparate-cinturon-danes [danes]="danes()" />`,
})
class AnfitrionComponent {
  readonly danes = signal(6);
}

describe('CinturonDanesComponent', () => {
  let fixture: ComponentFixture<AnfitrionComponent>;

  const svg = (): SVGSVGElement => fixture.nativeElement.querySelector('svg');
  const barras = (): NodeListOf<SVGRectElement> => fixture.nativeElement.querySelectorAll('rect.barra');

  function pintar(danes: number): void {
    fixture.componentInstance.danes.set(danes);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [AnfitrionComponent] });
    fixture = TestBed.createComponent(AnfitrionComponent);
    fixture.detectChanges();
  });

  it('borda una barra dorada por dan', () => {
    pintar(6);
    expect(barras().length).toBe(6);
    pintar(2);
    expect(barras().length).toBe(2);
  });

  it('se queda entre 1 y 9 danes', () => {
    pintar(0);
    expect(barras().length).toBe(1);
    pintar(12);
    expect(barras().length).toBe(9);
    pintar(3.7);
    expect(barras().length).toBe(3);
  });

  it('pone la primera barra junto al remate y las siguientes hacia el nudo', () => {
    pintar(3);
    const ys = Array.from(barras()).map((b) => Number(b.getAttribute('y')));
    expect(ys[0]).toBeCloseTo(161.7, 5);
    expect(ys[1]).toBeLessThan(ys[0]);
    expect(ys[2]).toBeLessThan(ys[1]);
  });

  it('es decorativo: el grado ya va en el texto', () => {
    expect(svg().getAttribute('aria-hidden')).toBe('true');
    expect(svg().getAttribute('focusable')).toBe('false');
  });

  it('rellena las barras con su propio degradado dorado', () => {
    const id = fixture.nativeElement.querySelector('linearGradient').getAttribute('id');
    expect(id).toMatch(/^oro-/);
    expect(barras()[0].getAttribute('fill')).toBe(`url(#${id})`);
  });
});
