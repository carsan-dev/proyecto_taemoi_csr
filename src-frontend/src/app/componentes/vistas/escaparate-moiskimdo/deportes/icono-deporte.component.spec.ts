import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { DEPORTES, IconoDeporte, deporte } from './deportes';
import { IconoDeporteComponent } from './icono-deporte.component';

@Component({
  standalone: true,
  imports: [IconoDeporteComponent],
  template: `<svg escaparateIconoDeporte class="icono" [icono]="icono()"></svg>`,
})
class AnfitrionComponent {
  readonly icono = signal<IconoDeporte>('pesa');
}

describe('IconoDeporteComponent', () => {
  function pintar(icono: IconoDeporte): SVGSVGElement {
    const fixture = TestBed.createComponent(AnfitrionComponent);
    fixture.componentInstance.icono.set(icono);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('svg') as SVGSVGElement;
  }

  beforeEach(() => TestBed.configureTestingModule({ imports: [AnfitrionComponent] }));

  it('dibuja la mancuerna de Acondicionamiento físico: una barra y cuatro discos, decorativa', () => {
    const svg = pintar('pesa');
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.querySelectorAll('path').length).toBe(1);
    expect(svg.querySelector('path')?.getAttribute('d')).toBe('M8.8 12h6.4');
    expect(svg.querySelectorAll('rect').length).toBe(4);
  });

  it('cada deporte de la web tiene dibujo', () => {
    for (const d of DEPORTES) {
      const svg = pintar(d.icono);
      expect(svg.querySelectorAll('path, rect, circle').length).withContext(d.clave).toBeGreaterThan(0);
    }
  });

  it('Acondicionamiento físico lleva la mancuerna, el amarillo y su página', () => {
    const acond = deporte('acondicionamiento');
    expect(acond.icono).toBe('pesa');
    expect(acond.clase).toBe('d-acond');
    expect(acond.pagina).toBe('/acondicionamiento-fisico');
    expect(acond.edad).toBe('todas las edades');
    expect(acond.precio).toBe('desde 20 €/mes');
    expect(DEPORTES.at(-1)).toBe(acond);
  });

  it('el precio corto de cada deporte sale de las tarifas (sin cifras copiadas a mano)', () => {
    expect(DEPORTES.map((d) => d.precio)).toEqual([
      'desde 30 €/mes',
      'desde 32 €/mes',
      '32 €/mes',
      'desde 30 €/mes',
      '25 €/mes',
      'desde 20 €/mes',
    ]);
  });
});
