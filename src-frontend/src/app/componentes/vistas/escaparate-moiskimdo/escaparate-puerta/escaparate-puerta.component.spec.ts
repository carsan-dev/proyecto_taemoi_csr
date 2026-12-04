import { TestBed } from '@angular/core/testing';

import { EscaparateReservaService } from '../escaparate-reserva.service';
import { EscaparatePuertaComponent } from './escaparate-puerta.component';

describe('EscaparatePuertaComponent', () => {
  let menosMovimiento: boolean;

  function montar() {
    TestBed.configureTestingModule({
      imports: [EscaparatePuertaComponent],
      providers: [EscaparateReservaService],
    });
    const fixture = TestBed.createComponent(EscaparatePuertaComponent);
    fixture.detectChanges();
    const raiz: HTMLElement = fixture.nativeElement;
    return { componente: fixture.componentInstance, raiz };
  }

  const capa = (raiz: HTMLElement, selector: string) => raiz.querySelector<HTMLElement>(selector)!;

  beforeEach(() => {
    menosMovimiento = false;
    spyOn(globalThis, 'matchMedia').and.callFake(
      (consulta: string) =>
        ({ matches: consulta.includes('reduce') && menosMovimiento, media: consulta }) as MediaQueryList
    );
  });

  it('un solo h1 con el nombre (accesible aunque se vea al final), el titular y «Baja para entrar ↓»', () => {
    const { raiz } = montar();
    expect(raiz.querySelectorAll('h1').length).toBe(1);
    expect(raiz.querySelector('h1')?.textContent).toContain("Moi's Kim Do");
    expect(raiz.textContent).toContain('Pasa al tatami.');
    expect(raiz.textContent).toContain('Baja para entrar ↓');
  });

  it('pinta cada capa solo con transform y opacity según el progreso', () => {
    const { componente, raiz } = montar();
    componente.pintar(1);
    expect(capa(raiz, '.fuera').style.transform).toBe('scale(14)');
    expect(capa(raiz, '.fuera').style.opacity).toBe('0');
    expect(capa(raiz, '.dentro').style.transform).toBe('scale(1)');
    expect(capa(raiz, '.texto-a').style.opacity).toBe('0');
    expect(capa(raiz, '.texto-a').style.transform).toBe('translateY(-24px)');
    expect(capa(raiz, '.texto-b').style.opacity).toBe('1');
    expect(capa(raiz, '.texto-b').style.transform).toBe('scale(1)');
    expect(capa(raiz, '.aviso').style.opacity).toBe('0');
    for (const selector of ['.fuera', '.dentro', '.texto-a', '.texto-b', '.aviso']) {
      const estilo = capa(raiz, selector).style;
      const propiedades = Array.from({ length: estilo.length }, (_, i) => estilo.item(i));
      expect(propiedades.every((p) => p === 'transform' || p === 'opacity'))
        .withContext(`${selector}: ${propiedades.join(', ')}`)
        .toBeTrue();
    }
  });

  it('sin progreso (no hay recorrido) no pinta nada', () => {
    const { componente, raiz } = montar();
    componente.pintar(null);
    expect(capa(raiz, '.fuera').getAttribute('style')).toBeNull();
    expect(capa(raiz, '.texto-b').getAttribute('style')).toBeNull();
  });

  it('con menos movimiento no pinta nada: se queda el estado estático de la hoja de estilos', () => {
    menosMovimiento = true;
    const { componente, raiz } = montar();
    componente.pintar(0.5);
    for (const selector of ['.fuera', '.dentro', '.texto-a', '.texto-b', '.aviso']) {
      expect(capa(raiz, selector).getAttribute('style')).withContext(selector).toBeNull();
    }
  });

  it('progreso mide el contenedor y el escenario', () => {
    const { componente, raiz } = montar();
    const puerta = capa(raiz, '.puerta');
    const escenario = capa(raiz, '.escenario');
    spyOn(puerta, 'getBoundingClientRect').and.returnValue({ top: -450 } as DOMRect);
    spyOnProperty(puerta, 'offsetHeight').and.returnValue(1900);
    spyOnProperty(escenario, 'offsetHeight').and.returnValue(1000);
    expect(componente.progreso()).toBe(0.5);
  });

  it('bordeSuperiorCta es el borde superior del botón del héroe', () => {
    const { componente, raiz } = montar();
    spyOn(capa(raiz, '.cta'), 'getBoundingClientRect').and.returnValue({ top: 321 } as DOMRect);
    expect(componente.bordeSuperiorCta()).toBe(321);
  });
});
