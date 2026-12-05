import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AreaVerMasComponent } from './ver-mas.component';

describe('AreaVerMasComponent (contador «Viendo N de M» y «Ver más …»)', () => {
  let fixture: ComponentFixture<AreaVerMasComponent>;
  let pulsado: number;

  function montar(visibles: number, total: number): HTMLElement {
    TestBed.configureTestingModule({ imports: [AreaVerMasComponent] });
    fixture = TestBed.createComponent(AreaVerMasComponent);
    fixture.componentRef.setInput('visibles', visibles);
    fixture.componentRef.setInput('total', total);
    fixture.componentRef.setInput('texto', 'Ver más documentos');
    pulsado = 0;
    fixture.componentInstance.verMas.subscribe(() => pulsado++);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('con 8 o menos no sale', () => {
    expect(montar(8, 8).textContent?.trim()).toBe('');
  });

  it('con más de 8: «Viendo 8 de 13» como estado y el botón, que avisa', () => {
    const raiz = montar(8, 13);
    const contador = raiz.querySelector('.contador')!;
    expect(contador.textContent?.trim()).toBe('Viendo 8 de 13');
    expect(contador.getAttribute('role')).toBe('status');
    const boton = raiz.querySelector<HTMLButtonElement>('button')!;
    expect(boton.textContent?.trim()).toBe('Ver más documentos');
    boton.click();
    expect(pulsado).toBe(1);
  });

  it('con todo a la vista: «Viendo 13 de 13» y sin botón', () => {
    const raiz = montar(13, 13);
    expect(raiz.querySelector('.contador')?.textContent?.trim()).toBe('Viendo 13 de 13');
    expect(raiz.querySelector('button')).toBeNull();
  });
});
