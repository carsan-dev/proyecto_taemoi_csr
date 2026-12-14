import { TestBed } from '@angular/core/testing';

import { PagoAlumnoComponent } from './pago-alumno.component';
import { estadoPago } from './pago-alumno';

describe('estadoPago (aviso de pago en la hoja de rayas y en «Mis grupos»)', () => {
  it('un texto por cada combinación, sin depender del orden', () => {
    expect(estadoPago([])).toEqual({ debe: false, texto: 'Pago al día' });
    expect(estadoPago(['MENSUALIDAD'])).toEqual({ debe: true, texto: 'Mensualidad sin pagar' });
    expect(estadoPago(['EXAMEN'])).toEqual({ debe: true, texto: 'Examen sin pagar' });
    expect(estadoPago(['MENSUALIDAD', 'EXAMEN'])).toEqual({ debe: true, texto: 'Mensualidad y examen sin pagar' });
    expect(estadoPago(['EXAMEN', 'MENSUALIDAD'])).toEqual({ debe: true, texto: 'Mensualidad y examen sin pagar' });
  });

  it('sin el dato no se inventa nada: ni al día ni deuda', () => {
    expect(estadoPago(null)).toBeNull();
    expect(estadoPago(undefined)).toBeNull();
  });
});

describe('PagoAlumnoComponent', () => {
  it('icono decorativo y el texto visible, una sola vez y al alcance del lector', () => {
    const fixture = TestBed.createComponent(PagoAlumnoComponent);
    const el = fixture.nativeElement as HTMLElement;
    for (const [pagos, marca] of [[[], 'si'], [['EXAMEN'], 'aviso']] as const) {
      const estado = estadoPago(pagos)!;
      fixture.componentRef.setInput('estado', estado);
      fixture.detectChanges();
      expect(el.textContent!.trim()).toBe(estado.texto);
      expect(el.querySelectorAll('svg').length).toBe(1);
      expect(el.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
      expect(el.querySelector('svg')!.classList).toContain(`marca--${marca}`);
      expect(el.querySelector('[data-pago]')!.closest('[aria-hidden="true"]')).toBeNull();
      expect(getComputedStyle(el.querySelector('[data-pago]')!).fontWeight).toBe(estado.debe ? '600' : '400');
    }
  });
});
