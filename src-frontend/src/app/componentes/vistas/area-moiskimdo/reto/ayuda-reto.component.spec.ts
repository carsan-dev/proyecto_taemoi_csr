import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ScrollLockService } from '../../../../servicios/generales/scroll-lock.service';
import { AreaAyudaRetoComponent } from './ayuda-reto.component';

@Component({
  standalone: true,
  imports: [AreaAyudaRetoComponent],
  template: `
    <button type="button" id="origen" (click)="ayuda.abrir(origen)" #origen>¿Cómo se hace?</button>
    <app-area-ayuda-reto #ayuda [reto]="reto()" [nombreDeporte]="deporte()" />
  `,
})
class AnfitrionComponent {
  readonly reto = signal('Burpees: 2 series de 8');
  readonly deporte = signal<string | null>('Taekwondo');
  readonly ayuda = viewChild.required(AreaAyudaRetoComponent);
}

describe('AreaAyudaRetoComponent («¿Cómo se hace?», boceto fase3-bloque1)', () => {
  let fixture: ComponentFixture<AnfitrionComponent>;
  let soltar: jasmine.Spy;

  const doc = () => fixture.nativeElement as HTMLElement;
  const dialogo = () => document.querySelector<HTMLElement>('[role="dialog"]');
  const texto = (sel: string) => (dialogo()?.querySelector(sel)?.textContent ?? '').replace(/\s+/g, ' ').trim();

  beforeEach(() => {
    soltar = jasmine.createSpy('soltar');
    TestBed.configureTestingModule({
      imports: [AnfitrionComponent],
      providers: [{ provide: ScrollLockService, useValue: { lock: () => soltar } }],
    });
    fixture = TestBed.createComponent(AnfitrionComponent);
    fixture.detectChanges();
  });

  function abrir(): void {
    doc().querySelector<HTMLButtonElement>('#origen')!.click();
    fixture.detectChanges();
    TestBed.flushEffects();
    fixture.detectChanges();
  }

  it('cerrada no pinta nada', () => {
    expect(dialogo()).toBeNull();
  });

  it('pinta título, volumen, objetivo, 4 pasos, errores y «Si te cuesta» con los textos de la app', () => {
    abrir();
    expect(dialogo()!.getAttribute('aria-modal')).toBe('true');
    expect(texto('h2')).toBe('Burpees');
    expect(texto('.ayuda-volumen')).toBe('2 series de 8');
    expect(texto('.ayuda-que')).toBe('Mantener el hábito diario y activar el cuerpo con buena técnica.');
    const h3 = Array.from(dialogo()!.querySelectorAll('h3')).map((h) => h.textContent?.trim());
    expect(h3).toEqual(['Paso a paso', 'Errores típicos']);
    expect(dialogo()!.querySelectorAll('.ayuda-pasos li').length).toBe(4);
    expect(texto('.ayuda-pasos li')).toBe('Realiza "Burpees" respetando 2 series de 8.');
    expect(dialogo()!.querySelectorAll('.ayuda-errores li').length).toBe(3);
    expect(texto('.ayuda-facil')).toBe(
      'Si te cuesta: haz 1 serie de 8 a ritmo suave. Si dudas, reduce repeticiones antes que técnica.'
    );
  });

  it('«Buscar un vídeo» abre Google vídeos en otra pestaña y lo dice al lector de pantalla', () => {
    abrir();
    const enlace = dialogo()!.querySelector<HTMLAnchorElement>('a.boton-contorno')!;
    expect(enlace.textContent?.replace(/\s+/g, ' ').trim()).toBe('Buscar un vídeo (se abre en otra pestaña)');
    expect(enlace.querySelector('.vh')?.textContent).toBe(' (se abre en otra pestaña)');
    expect(enlace.target).toBe('_blank');
    expect(enlace.rel).toContain('noopener');
    expect(enlace.href).toContain('tbm=vid');
    expect(decodeURIComponent(enlace.href)).toContain('Burpees tecnica correcta taekwondo paso a paso');
  });

  it('el foco va al título al abrir; «Entendido» cierra y lo devuelve a «¿Cómo se hace?»', async () => {
    abrir();
    await fixture.whenStable();
    expect(document.activeElement).toBe(dialogo()!.querySelector('h2'));
    const entendido = Array.from(dialogo()!.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Entendido')!;
    entendido.click();
    fixture.detectChanges();
    expect(dialogo()).toBeNull();
    expect(document.activeElement).toBe(doc().querySelector('#origen'));
    expect(soltar).toHaveBeenCalled();
  });

  it('Escape cierra', () => {
    abrir();
    dialogo()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(dialogo()).toBeNull();
  });

  it('Tab desde «Entendido» vuelve al primer control (no sale de la hoja)', () => {
    abrir();
    const botones = Array.from(dialogo()!.querySelectorAll<HTMLElement>('a[href], button'));
    const ultimo = botones[botones.length - 1];
    expect(ultimo.textContent?.trim()).toBe('Entendido');
    ultimo.focus();
    const evento = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    ultimo.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBeTrue();
    expect(document.activeElement).toBe(botones[0]);
  });

  it('sin deporte, busca «entrenamiento deportivo»', () => {
    fixture.componentInstance.deporte.set(null);
    abrir();
    const enlace = dialogo()!.querySelector<HTMLAnchorElement>('a.boton-contorno')!;
    expect(decodeURIComponent(enlace.href)).toContain('tecnica correcta entrenamiento deportivo paso a paso');
  });
});
