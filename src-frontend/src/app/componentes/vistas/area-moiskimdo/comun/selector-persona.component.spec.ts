import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PersonaArea } from './area.service';
import { AreaSelectorPersonaComponent } from './selector-persona.component';

describe('AreaSelectorPersonaComponent (selector de persona)', () => {
  let fixture: ComponentFixture<AreaSelectorPersonaComponent>;
  let elegidas: number[];

  const gente = (n: number): PersonaArea[] =>
    ['Lucía', 'Hugo', 'Daniel', 'Marta', 'Pablo', 'Irene'].slice(0, n).map((nombre, i) => ({ id: i + 1, nombre }));

  function montar(personas: PersonaArea[], elegida: number | null = 1): HTMLElement {
    TestBed.configureTestingModule({ imports: [AreaSelectorPersonaComponent] });
    fixture = TestBed.createComponent(AreaSelectorPersonaComponent);
    fixture.componentRef.setInput('personas', personas);
    fixture.componentRef.setInput('elegida', elegida);
    elegidas = [];
    fixture.componentInstance.elegir.subscribe((id) => elegidas.push(id));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('con una sola persona no sale', () => {
    expect(montar(gente(1)).children.length).toBe(0);
  });

  it('hasta cuatro: chips de radio con leyenda oculta «Elige a quién ver» y la elegida marcada', () => {
    const raiz = montar(gente(3), 2);
    const fieldset = raiz.querySelector('fieldset')!;
    expect(fieldset.querySelector('legend.vh')?.textContent).toBe('Elige a quién ver');
    const radios = Array.from(raiz.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
    expect(radios.map((r) => r.parentElement?.textContent?.trim())).toEqual(['Lucía', 'Hugo', 'Daniel']);
    expect(radios.map((r) => r.checked)).toEqual([false, true, false]);
    expect(new Set(radios.map((r) => r.name)).size).toBe(1);
    expect(raiz.querySelector('select')).toBeNull();
  });

  it('al pulsar otra persona la emite; la misma, no', () => {
    const raiz = montar(gente(4), 1);
    const radios = raiz.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    radios[2].click();
    expect(elegidas).toEqual([3]);
    fixture.componentRef.setInput('elegida', 3);
    fixture.detectChanges();
    radios[2].dispatchEvent(new Event('change'));
    expect(elegidas).toEqual([3]);
  });

  it('con más de cuatro: un desplegable con su etiqueta visible', () => {
    const raiz = montar(gente(6), 5);
    const select = raiz.querySelector<HTMLSelectElement>('select')!;
    const etiqueta = raiz.querySelector('label')!;
    expect(etiqueta.textContent?.trim()).toBe('Elige a quién ver');
    expect(etiqueta.getAttribute('for')).toBe(select.id);
    expect(select.options.length).toBe(6);
    expect(select.value).toBe('5');
    select.value = '2';
    select.dispatchEvent(new Event('change'));
    expect(elegidas).toEqual([2]);
    expect(raiz.querySelector('fieldset')).toBeNull();
  });
});
