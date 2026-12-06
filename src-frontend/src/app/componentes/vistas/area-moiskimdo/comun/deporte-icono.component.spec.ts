import { TestBed } from '@angular/core/testing';

import { AreaDeporteIconoComponent, identidadDeporte } from './deporte-icono.component';

describe('AreaDeporteIconoComponent (icono de deporte del área)', () => {
  it('mapea los códigos del catálogo de Moiskimdo a la identidad de Horarios de la fase 2', () => {
    expect(identidadDeporte('TAEKWONDO')).toEqual({ icono: 'cinturon', clase: 'd-tkd' });
    expect(identidadDeporte('KICKBOXING')).toEqual({ icono: 'guante', clase: 'd-kick' });
    expect(identidadDeporte('PILATES')).toEqual({ icono: 'equilibrio', clase: 'd-pilates' });
    expect(identidadDeporte('DEFENSA_PERSONAL_FEMENINA')).toEqual({ icono: 'escudo', clase: 'd-dpf' });
    expect(identidadDeporte('taekwondo')?.icono).toBe('cinturon');
    expect(identidadDeporte('OTRO')).toBeNull();
    expect(identidadDeporte(null)).toBeNull();
  });

  function montar(codigo: string | null): HTMLElement {
    TestBed.configureTestingModule({ imports: [AreaDeporteIconoComponent] });
    const fixture = TestBed.createComponent(AreaDeporteIconoComponent);
    fixture.componentRef.setInput('codigo', codigo);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('pinta la caja con su color y el dibujo, decorativa', () => {
    const caja = montar('KICKBOXING').querySelector('.deporte-icono')!;
    expect(caja.classList).toContain('d-kick');
    expect(caja.getAttribute('aria-hidden')).toBe('true');
    expect(caja.querySelector('svg path')).not.toBeNull();
  });

  it('un deporte sin dibujo propio no pinta nada', () => {
    expect(montar('OTRO').querySelector('.deporte-icono')).toBeNull();
  });
});
