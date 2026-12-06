import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AreaCabezaComponent } from './area-cabeza.component';
import { AreaService } from './area.service';
import { AreaCargandoComponent, AreaEsqueletoHojaComponent } from './esqueletos.component';

@Component({
  standalone: true,
  imports: [AreaCabezaComponent],
  template: `
    <app-area-cabeza titulo="El área de Hugo" idTitulo="h1-inicio" [largo]="true" aMano="¡Hola!" maki="saludar" [volver]="volver">
      <p class="proyectado">Selector</p>
    </app-area-cabeza>
  `,
})
class AnfitrionComponent {
  volver = false;
}

describe('AreaCabezaComponent (cabeza de cada pantalla)', () => {
  function montar(volver: boolean): HTMLElement {
    TestBed.configureTestingModule({
      imports: [AnfitrionComponent],
      providers: [provideRouter([]), { provide: AreaService, useValue: { consulta: signal({ alumnoId: 7 }) } }],
    });
    const fixture = TestBed.createComponent(AnfitrionComponent);
    fixture.componentInstance.volver = volver;
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('h1 enfocable por programa (tabindex -1), texto a mano, Maki decorativa y lo proyectado debajo', () => {
    const raiz = montar(false);
    const h1 = raiz.querySelector('h1')!;
    expect(h1.textContent?.trim()).toBe('El área de Hugo');
    expect(h1.id).toBe('h1-inicio');
    expect(h1.getAttribute('tabindex')).toBe('-1');
    expect(h1.classList).toContain('largo');
    expect(raiz.querySelector('.a-mano')?.textContent?.trim()).toBe('¡Hola!');
    const maki = raiz.querySelector('img.maki')!;
    expect(maki.getAttribute('src')).toBe('assets/media/escaparate/maki-saludar-3d.webp');
    expect(maki.getAttribute('alt')).toBe('');
    expect(raiz.querySelector('.proyectado')).not.toBeNull();
    expect(raiz.querySelector('a.volver')).toBeNull();
  });

  it('con «Volver a Inicio» (pantalla del reto): enlace a Inicio con la persona elegida', () => {
    const volver = montar(true).querySelector<HTMLAnchorElement>('a.volver')!;
    expect(volver.textContent?.trim()).toBe('Volver a Inicio');
    expect(volver.getAttribute('href')).toBe('/userpage?alumnoId=7');
  });
});

describe('Esqueletos del área', () => {
  @Component({
    standalone: true,
    imports: [AreaCargandoComponent, AreaEsqueletoHojaComponent],
    template: `
      <app-area-cargando texto="Cargando tus clases…">
        <app-area-esqueleto-hoja [forma]="['t', 'fila', 'l corta']" />
      </app-area-cargando>
    `,
  })
  class CargandoComponent {}

  it('ocupado para el lector de pantalla con su aviso oculto; las hojas de esqueleto, ocultas', () => {
    TestBed.configureTestingModule({ imports: [CargandoComponent] });
    const fixture = TestBed.createComponent(CargandoComponent);
    fixture.detectChanges();
    const raiz = fixture.nativeElement as HTMLElement;
    const cargando = raiz.querySelector('app-area-cargando')!;
    expect(cargando.getAttribute('aria-busy')).toBe('true');
    expect(cargando.querySelector('[role="status"]')?.textContent).toBe('Cargando tus clases…');
    const hoja = raiz.querySelector('app-area-esqueleto-hoja')!;
    expect(hoja.getAttribute('aria-hidden')).toBe('true');
    expect(hoja.querySelectorAll('.esq').length).toBe(5);
    expect(hoja.querySelector('.esq-fila .esq.cuadro')).not.toBeNull();
  });
});
