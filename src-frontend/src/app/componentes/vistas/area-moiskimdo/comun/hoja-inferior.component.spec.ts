import { Component, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ScrollLockService } from '../../../../servicios/generales/scroll-lock.service';
import { AreaHojaInferiorComponent } from './hoja-inferior.component';

@Component({
  standalone: true,
  imports: [AreaHojaInferiorComponent],
  template: `
    <button id="origen" type="button" (click)="hoja.abrir(origen)" #origen>¿Cómo se hace?</button>
    <app-area-hoja-inferior #hoja titulo="Sentadillas" [visor]="visor" (cerrada)="cerradas = cerradas + 1">
      <p>Paso a paso</p>
      <a id="video" href="https://example.org">Buscar un vídeo</a>
      <button id="entendido" type="button" (click)="hoja.cerrar()">Entendido</button>
    </app-area-hoja-inferior>
  `,
})
class AnfitrionComponent {
  readonly hoja = viewChild.required(AreaHojaInferiorComponent);
  visor = false;
  cerradas = 0;
}

describe('AreaHojaInferiorComponent (hoja inferior / diálogo accesible)', () => {
  let fixture: ComponentFixture<AnfitrionComponent>;
  let raiz: HTMLElement;
  let soltar: jasmine.Spy;
  let lock: jasmine.Spy;

  beforeEach(() => {
    soltar = jasmine.createSpy('soltar');
    lock = jasmine.createSpy('lock').and.returnValue(soltar);
    TestBed.configureTestingModule({
      imports: [AnfitrionComponent],
      providers: [{ provide: ScrollLockService, useValue: { lock } }],
    });
    fixture = TestBed.createComponent(AnfitrionComponent);
    raiz = fixture.nativeElement as HTMLElement;
    document.body.appendChild(raiz);
    fixture.detectChanges();
  });

  afterEach(() => raiz.remove());

  async function abrir(): Promise<void> {
    const origen = raiz.querySelector<HTMLButtonElement>('#origen')!;
    origen.focus();
    origen.click();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const dialogo = () => raiz.querySelector<HTMLElement>('[role="dialog"]');
  const tecla = (key: string, shiftKey = false) => {
    const e = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true });
    (document.activeElement ?? raiz).dispatchEvent(e);
    fixture.detectChanges();
    return e;
  };

  it('cerrada no pinta nada; al abrir: diálogo modal etiquetado por su título, que recibe el foco', async () => {
    expect(dialogo()).toBeNull();
    await abrir();
    const d = dialogo()!;
    expect(d.getAttribute('aria-modal')).toBe('true');
    const titulo = d.querySelector('h2')!;
    expect(titulo.textContent?.trim()).toBe('Sentadillas');
    expect(d.getAttribute('aria-labelledby')).toBe(titulo.id);
    expect(document.activeElement).toBe(titulo);
    expect(d.textContent).toContain('Paso a paso');
  });

  it('bloquea el desplazamiento de la página mientras está abierta', async () => {
    await abrir();
    expect(lock).toHaveBeenCalledTimes(1);
    expect(soltar).not.toHaveBeenCalled();
    fixture.componentInstance.hoja().cerrar();
    expect(soltar).toHaveBeenCalledTimes(1);
  });

  it('Escape cierra y el foco vuelve al botón que la abrió', async () => {
    await abrir();
    tecla('Escape');
    expect(dialogo()).toBeNull();
    expect(document.activeElement).toBe(raiz.querySelector('#origen'));
    expect(fixture.componentInstance.cerradas).toBe(1);
  });

  it('«Cerrar» y el botón final cierran', async () => {
    await abrir();
    raiz.querySelector<HTMLButtonElement>('.cerrar')!.click();
    fixture.detectChanges();
    expect(dialogo()).toBeNull();
    await abrir();
    raiz.querySelector<HTMLButtonElement>('#entendido')!.click();
    fixture.detectChanges();
    expect(dialogo()).toBeNull();
    expect(fixture.componentInstance.cerradas).toBe(2);
  });

  it('el fondo cierra; un clic dentro de la hoja, no', async () => {
    await abrir();
    dialogo()!.querySelector('p')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(dialogo()).not.toBeNull();
    raiz.querySelector<HTMLElement>('.capa-ayuda')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(dialogo()).toBeNull();
  });

  it('Tab no sale: del último vuelve al primero y con Mayúsculas desde el título va al último', async () => {
    await abrir();
    const cerrar = raiz.querySelector<HTMLElement>('.cerrar')!;
    const entendido = raiz.querySelector<HTMLElement>('#entendido')!;
    let e = tecla('Tab', true);
    expect(e.defaultPrevented).toBeTrue();
    expect(document.activeElement).toBe(entendido);
    e = tecla('Tab');
    expect(e.defaultPrevented).toBeTrue();
    expect(document.activeElement).toBe(cerrar);
    e = tecla('Tab');
    expect(e.defaultPrevented).toBeFalse();
  });

  it('variante visor: la hoja lleva la clase del diálogo de 760 px', async () => {
    fixture.componentInstance.visor = true;
    fixture.detectChanges();
    await abrir();
    expect(dialogo()!.classList).toContain('visor');
  });

  it('si se destruye abierta, suelta el bloqueo del desplazamiento', async () => {
    await abrir();
    fixture.destroy();
    expect(soltar).toHaveBeenCalledTimes(1);
  });
});
