import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, flush } from '@angular/core/testing';

import { ScrollLockService } from '../../../../servicios/generales/scroll-lock.service';
import { EscaparateEventoVisorComponent, FotoVisor, indiceDestino } from './escaparate-evento-visor.component';

@Component({
  standalone: true,
  imports: [EscaparateEventoVisorComponent],
  template: `
    <button type="button" id="origen">Abrir</button>
    @if (abierto()) {
      <app-escaparate-evento-visor
        [fotos]="fotos"
        titulo="Copa de Andalucía"
        etiqueta="Fotos del evento Copa de Andalucía"
        [indiceInicial]="inicio"
        (cerrar)="abierto.set(false)"
      />
    }
  `,
})
class AnfitrionComponent {
  readonly abierto = signal(false);
  fotos: FotoVisor[] = [];
  inicio = 0;
}

const fotos = (n: number): FotoVisor[] =>
  Array.from({ length: n }, (_, i) => ({ url: `http://api/fotos/${i + 1}`, alt: `Foto ${i + 1} de ${n}` }));

describe('EscaparateEventoVisorComponent (visor de las páginas de eventos)', () => {
  let fixture: ComponentFixture<AnfitrionComponent>;
  let liberar: jasmine.Spy;

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(sel: string) => el().querySelector<T>(sel);
  const boton = (etiqueta: string) => q<HTMLButtonElement>(`button[aria-label="${etiqueta}"]`)!;
  const tecla = (key: string, shiftKey = false) => {
    const e = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true });
    document.dispatchEvent(e);
    fixture.detectChanges();
    return e;
  };
  const contador = () => q('.visor-barra .visor-contador')!.textContent!.trim();

  function abrir(n: number, inicio = 0): void {
    liberar = jasmine.createSpy('liberar');
    TestBed.configureTestingModule({
      providers: [{ provide: ScrollLockService, useValue: { lock: () => liberar } }],
    });
    fixture = TestBed.createComponent(AnfitrionComponent);
    fixture.componentInstance.fotos = fotos(n);
    fixture.componentInstance.inicio = inicio;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    q<HTMLButtonElement>('#origen')!.focus();
    fixture.componentInstance.abierto.set(true);
    fixture.detectChanges();
  }

  afterEach(() => fixture?.nativeElement.remove());

  it('el destino de una flecha no da la vuelta', () => {
    expect(indiceDestino(0, -1, 5)).toBe(0);
    expect(indiceDestino(4, 1, 5)).toBe(4);
    expect(indiceDestino(2, 1, 5)).toBe(3);
  });

  it('el contador con aria-live existe una sola vez y el repetido del pie va oculto al lector', () => {
    abrir(5);
    expect(el().querySelectorAll('[aria-live]').length).toBe(1);
    expect(q('.visor-barra .visor-contador')!.getAttribute('aria-live')).toBe('polite');
    expect(q('.visor-pie .visor-contador')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('abre en la foto pedida, con el contador, el título y la URL de 1800 px', () => {
    abrir(12, 3);
    expect(q('[role="dialog"]')!.getAttribute('aria-label')).toBe('Fotos del evento Copa de Andalucía');
    expect(q('[role="dialog"]')!.getAttribute('aria-modal')).toBe('true');
    expect(contador()).toBe('4 de 12');
    expect(q('.visor-titulo')!.textContent!.trim()).toBe('Copa de Andalucía');
    const img = q<HTMLImageElement>('.visor-img')!;
    expect(img.getAttribute('src')).toBe('http://api/fotos/4?w=1800');
    expect(img.alt).toBe('Foto 4 de 12');
    expect(document.activeElement).toBe(boton('Cerrar el visor'));
  });

  it('←/→ cambian de foto sin bucle; en los extremos la flecha se esconde', () => {
    abrir(3);
    expect(boton('Foto anterior').hidden).toBeTrue();
    tecla('ArrowLeft');
    expect(contador()).toBe('1 de 3');
    tecla('ArrowRight');
    tecla('ArrowRight');
    expect(contador()).toBe('3 de 3');
    expect(boton('Foto siguiente').hidden).toBeTrue();
    tecla('ArrowRight');
    expect(contador()).toBe('3 de 3');
    boton('Foto anterior').click();
    fixture.detectChanges();
    expect(contador()).toBe('2 de 3');
  });

  it('una sola foto (el cartel): sin contador ni flechas', () => {
    abrir(1);
    expect(contador()).toBe('');
    expect(boton('Foto anterior').hidden).toBeTrue();
    expect(boton('Foto siguiente').hidden).toBeTrue();
  });

  it('si la flecha pulsada desaparece, el foco pasa a «Cerrar»', fakeAsync(() => {
    abrir(2);
    const siguiente = boton('Foto siguiente');
    siguiente.focus();
    siguiente.click();
    fixture.detectChanges();
    flush();
    expect(document.activeElement).toBe(boton('Cerrar el visor'));
  }));

  it('Tab no sale del visor (entre los botones visibles)', () => {
    abrir(3);
    const cerrar = boton('Cerrar el visor');
    const siguiente = boton('Foto siguiente');
    siguiente.focus();
    expect(tecla('Tab').defaultPrevented).toBeTrue();
    expect(document.activeElement).toBe(cerrar);
    expect(tecla('Tab', true).defaultPrevented).toBeTrue();
    expect(document.activeElement).toBe(siguiente);
  });

  it('Esc cierra, libera el scroll y devuelve el foco a quien lo abrió', () => {
    abrir(3);
    tecla('Escape');
    expect(q('[role="dialog"]')).toBeNull();
    expect(liberar).toHaveBeenCalled();
    expect(document.activeElement).toBe(q('#origen'));
  });

  it('deslizar a la izquierda pasa a la siguiente; un toque corto no', () => {
    abrir(3);
    const dialogo = q('[role="dialog"]')!;
    const toque = (tipo: string, x: number) =>
      dialogo.dispatchEvent(
        new TouchEvent(tipo, {
          changedTouches: [new Touch({ identifier: 1, target: dialogo, clientX: x, clientY: 100 })],
        }),
      );
    toque('touchstart', 300);
    toque('touchend', 280);
    fixture.detectChanges();
    expect(contador()).toBe('1 de 3');
    toque('touchstart', 300);
    toque('touchend', 200);
    fixture.detectChanges();
    expect(contador()).toBe('2 de 3');
  });
});
