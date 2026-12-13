import { TestBed } from '@angular/core/testing';

import { RequisitosGradoComponent } from './requisitos-grado.component';
import { etiquetaApto, requisitosGrado } from './requisitos-grado';

describe('requisitosGrado (Alumnos y «Mis grupos»)', () => {
  it('sin tiempo, sin apto y sin todas las rayas, nada', () => {
    expect(requisitosGrado(false, false, 9, null)).toBeNull();
    expect(requisitosGrado(false, false, null, null)).toBeNull();
  });

  it('completos solo con tiempo y apto', () => {
    expect(requisitosGrado(true, true, 10, 'FEMENINO')).toEqual({
      tiempo: true, examen: 'si', textoExamen: 'Apta', completos: true,
      textoOculto: 'Para pasar de grado: tiempo cumplido; apta para examen.',
    });
    expect(requisitosGrado(true, false, 4, null)).toEqual(jasmine.objectContaining({ examen: 'no', textoExamen: 'Apto', completos: false }));
    expect(requisitosGrado(false, true, 4, null)).toEqual(jasmine.objectContaining({ examen: 'si', completos: false }));
  });

  it('todas las rayas sin apto: «Listo» o «Lista»; con tiempo tampoco es completo', () => {
    expect(requisitosGrado(true, false, 10, null)).toEqual(jasmine.objectContaining({ examen: 'lista', textoExamen: 'Listo', completos: false }));
    expect(requisitosGrado(false, false, 10, 'FEMENINO')?.textoExamen).toBe('Lista');
  });

  it('etiquetaApto con mayúscula inicial', () => {
    expect([etiquetaApto('FEMENINO'), etiquetaApto(null)]).toEqual(['Apta', 'Apto']);
  });
});

describe('RequisitosGradoComponent', () => {
  it('pinta cada marca y solo el texto oculto llega al lector', () => {
    const fixture = TestBed.createComponent(RequisitosGradoComponent);
    const el = fixture.nativeElement as HTMLElement;
    const marcas = () => Array.from(el.querySelectorAll('svg')).map((s) => s.getAttribute('class'));
    const casos: [boolean, boolean, string[]][] = [
      [true, true, ['marca marca--si', 'marca marca--si']],
      [true, false, ['marca marca--si', 'marca marca--lista']],
      [false, true, ['marca marca--no', 'marca marca--si']],
    ];
    for (const [tiempo, apto, esperadas] of casos) {
      fixture.componentRef.setInput('requisitos', requisitosGrado(tiempo, apto, 10, null));
      fixture.detectChanges();
      expect(marcas()).toEqual(esperadas);
    }
    const visibles = Array.from(el.children).filter((c) => c.getAttribute('aria-hidden') !== 'true');
    expect(visibles.map((c) => c.textContent!.trim())).toEqual(['Para pasar de grado: tiempo sin cumplir; apto para examen.']);
  });
});
