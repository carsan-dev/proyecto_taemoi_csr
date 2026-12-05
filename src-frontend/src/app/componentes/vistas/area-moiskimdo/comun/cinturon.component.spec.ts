import { ComponentFixture, TestBed } from '@angular/core/testing';

import { dibujoCinturon } from '../logica/cinturon-dibujo';
import { AreaCinturonComponent } from './cinturon.component';

describe('AreaCinturonComponent (cinturón dibujado del área)', () => {
  let fixture: ComponentFixture<AreaCinturonComponent>;

  function pintar(entradas: { color1: string | null; color2?: string | null; codigoGrado: string | null; medias?: number | null }) {
    fixture = TestBed.createComponent(AreaCinturonComponent);
    fixture.componentRef.setInput('color1', entradas.color1);
    fixture.componentRef.setInput('color2', entradas.color2 ?? null);
    fixture.componentRef.setInput('codigoGrado', entradas.codigoGrado);
    if (entradas.medias !== undefined) fixture.componentRef.setInput('medias', entradas.medias);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const rects = (raiz: HTMLElement, fill: string) =>
    Array.from(raiz.querySelectorAll('rect')).filter((r) => r.getAttribute('fill') === fill);

  it('es decorativo (aria-hidden, sin foco) y pinta los mismos elementos que la geometría, en orden', () => {
    const raiz = pintar({ color1: '#FFFF00', codigoGrado: 'AMARILLO', medias: 7 });
    const svg = raiz.querySelector('svg.cinturon')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.getAttribute('viewBox')).toBe('0 0 340 128');
    const esperado = dibujoCinturon({ color1: '#FFFF00', color2: null, codigoGrado: 'AMARILLO', medias: 7 });
    const pintado = Array.from(svg.children);
    expect(pintado.length).toBe(esperado.length);
    pintado.forEach((el, i) => {
      expect(el.tagName.toLowerCase()).toBe(esperado[i].etiqueta);
      expect(el.namespaceURI).toBe('http://www.w3.org/2000/svg');
      for (const [k, v] of Object.entries(esperado[i].atributos)) {
        expect(el.getAttribute(k)).toBe(String(v));
      }
    });
  });

  it('amarillo con 3 rallitas y media: 3 rallas enteras y una media en negro', () => {
    const raiz = pintar({ color1: '#FFFF00', codigoGrado: 'AMARILLO', medias: 7 });
    const negras = rects(raiz, '#000');
    expect(negras.length).toBe(4);
    expect(negras.filter((r) => r.getAttribute('height') === '18').length).toBe(1);
  });

  it('sin medias (el siguiente cinturón): sin rallas', () => {
    const raiz = pintar({ color1: '#FFFF00', color2: '#FFA500', codigoGrado: 'AMARILLO_NARANJA' });
    expect(rects(raiz, '#000').length).toBe(0);
    expect(rects(raiz, '#FFA500').length).toBeGreaterThan(0);
  });

  it('DAN: una raya dorada por número y ninguna ralla aunque lleguen medias', () => {
    const raiz = pintar({ color1: '#000000', codigoGrado: 'NEGRO_2_DAN', medias: 6 });
    expect(rects(raiz, '#D9A12A').length).toBe(2);
    expect(rects(raiz, '#000').length).toBe(0);
  });
});
