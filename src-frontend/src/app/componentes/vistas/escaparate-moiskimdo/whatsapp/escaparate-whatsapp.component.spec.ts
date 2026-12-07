import { Component, PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { AvisoCookiesService } from '../../../../servicios/generales/aviso-cookies.service';
import { MakiSaludaDirective } from '../maki/maki-saluda.directive';
import { EscaparateWhatsappComponent, RUTAS_SIN_WHATSAPP, UMBRAL_SCROLL_WHATSAPP } from './escaparate-whatsapp.component';

@Component({
  standalone: true,
  imports: [EscaparateWhatsappComponent],
  template: `<app-escaparate-whatsapp [visible]="visible()" [ocultarMaki]="ocultarMaki()" [mensaje]="mensaje()" />`,
})
class AnfitrionComponent {
  readonly visible = signal(true);
  readonly ocultarMaki = signal(false);
  readonly mensaje = signal("Hola, quiero información sobre las clases de Moi's Kim Do.");
}

describe('EscaparateWhatsappComponent (botón flotante de WhatsApp del escritorio)', () => {
  let harness: RouterTestingHarness;
  let avisos: AvisoCookiesService;

  const el = () => harness.routeNativeElement as HTMLElement;
  const flotante = () => el().querySelector<HTMLElement>('.flotante');
  const enlace = () => flotante()!.querySelector<HTMLAnchorElement>('a')!;
  const anfitrion = () => harness.routeDebugElement!.componentInstance as AnfitrionComponent;
  const visible = () => flotante()!.classList.contains('es-visible');

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          ['', 'pilates', 'preinscripcion', 'contacto'].map((path) => ({ path, component: AnfitrionComponent }))
        ),
      ],
    });
    avisos = TestBed.inject(AvisoCookiesService);
    harness = await RouterTestingHarness.create('/pilates');
  });

  afterEach(() => {
    avisos.marcarEnPantalla(false);
    avisos.soltar();
  });

  it('un enlace normal a wa.me con el mensaje ya escrito y codificado, en otra pestaña y con nombre accesible', () => {
    expect(enlace().getAttribute('href')).toBe(
      "https://wa.me/34625752354?text=Hola%2C%20quiero%20informaci%C3%B3n%20sobre%20las%20clases%20de%20Moi's%20Kim%20Do."
    );
    expect(enlace().getAttribute('target')).toBe('_blank');
    expect(enlace().getAttribute('rel')).toBe('noopener noreferrer');
    expect(enlace().getAttribute('aria-label')).toBe('Escribir por WhatsApp');
    expect(enlace().querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('con el mensaje de un deporte, el enlace cambia', () => {
    anfitrion().mensaje.set('Hola, quiero información sobre taekwondo.');
    harness.detectChanges();
    expect(enlace().getAttribute('href')).toBe(
      'https://wa.me/34625752354?text=Hola%2C%20quiero%20informaci%C3%B3n%20sobre%20taekwondo.'
    );
  });

  it('Maki asoma detrás, decorativo (alt vacío) y es la imagen del aviso de cookies', () => {
    const maki = flotante()!.querySelector<HTMLImageElement>('img.maki')!;
    expect(maki.getAttribute('src')).toBe('assets/media/escaparate/maki-invitar-3d-240.webp');
    expect(maki.getAttribute('srcset')).toContain('assets/media/escaparate/maki-invitar-3d-160.webp 160w');
    expect(maki.getAttribute('sizes')).toBe('104px');
    // Fijo en pantalla: en escritorio queda sobre el pliegue, así que no espera a la carga diferida.
    expect(maki.getAttribute('loading')).toBeNull();
    expect(maki.getAttribute('alt')).toBe('');
  });

  it('sale cuando la página lo pide (tras el primer pantallazo, sin reserva ni pie a la vista); si no, oculto e inerte', () => {
    expect(visible()).toBeTrue();
    expect(flotante()!.hasAttribute('inert')).toBeFalse();
    anfitrion().visible.set(false);
    harness.detectChanges();
    expect(visible()).toBeFalse();
    expect(flotante()!.hasAttribute('inert')).toBeTrue();
  });

  it('no sale mientras el aviso de cookies está en pantalla o retenido (no coinciden dos Makis)', () => {
    avisos.marcarEnPantalla(true);
    harness.detectChanges();
    expect(visible()).withContext('aviso a la vista').toBeFalse();
    avisos.marcarEnPantalla(false);
    avisos.retener();
    harness.detectChanges();
    expect(visible()).withContext('aviso retenido, aún sin decidir').toBeFalse();
    avisos.soltar();
    harness.detectChanges();
    expect(visible()).withContext('ya ha decidido').toBeTrue();
  });

  it('con otro Maki a la vista el botón se queda y solo se esconde el Maki del botón (nada parpadea)', () => {
    anfitrion().ocultarMaki.set(true);
    harness.detectChanges();
    expect(visible()).withContext('el botón sigue visible').toBeTrue();
    expect(flotante()!.hasAttribute('inert')).toBeFalse();
    expect(flotante()!.classList).toContain('sin-maki');
    anfitrion().ocultarMaki.set(false);
    harness.detectChanges();
    expect(flotante()!.classList).not.toContain('sin-maki');
  });

  it('en las páginas interiores sale a los 250 px de scroll', () => {
    expect(UMBRAL_SCROLL_WHATSAPP).toBe(250);
  });

  it('no está en la preinscripción ni en contacto', async () => {
    expect(RUTAS_SIN_WHATSAPP).toEqual(['/preinscripcion', '/contacto']);
    for (const ruta of RUTAS_SIN_WHATSAPP) {
      await harness.navigateByUrl(ruta);
      expect(flotante()).withContext(ruta).toBeNull();
      await harness.navigateByUrl(`${ruta}?deporte=PILATES`);
      expect(flotante()).withContext(`${ruta} con parámetros`).toBeNull();
    }
    await harness.navigateByUrl('/');
    expect(flotante()).not.toBeNull();
  });

  it('se aparta si el foco cae debajo de él (WCAG 2.4.11) y vuelve cuando el foco se va', () => {
    const debajo = document.createElement('button');
    debajo.textContent = 'debajo';
    document.body.appendChild(debajo);
    const lejos = document.createElement('button');
    lejos.textContent = 'lejos';
    document.body.appendChild(lejos);
    try {
      spyOn(flotante()!, 'getBoundingClientRect').and.returnValue(new DOMRect(1000, 600, 140, 110));
      spyOn(debajo, 'getBoundingClientRect').and.returnValue(new DOMRect(1050, 650, 40, 20));
      spyOn(lejos, 'getBoundingClientRect').and.returnValue(new DOMRect(0, 0, 10, 10));
      debajo.focus();
      harness.detectChanges();
      expect(visible()).withContext('foco debajo').toBeFalse();
      lejos.focus();
      harness.detectChanges();
      expect(visible()).withContext('foco lejos').toBeTrue();
    } finally {
      debajo.remove();
      lejos.remove();
    }
  });

  it('Maki saluda al pasar el ratón por el botón o al enfocarlo', () => {
    const maki = harness.routeDebugElement!.query((d) => d.name === 'img')!.injector.get(MakiSaludaDirective);
    const saludar = spyOn(maki, 'saludar');
    enlace().dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    expect(saludar).toHaveBeenCalledTimes(1);
    enlace().dispatchEvent(new FocusEvent('focus'));
    expect(saludar).toHaveBeenCalledTimes(2);
  });
});

describe('EscaparateWhatsappComponent · plataforma', () => {
  const escuchas = () => {
    const enDocumento = spyOn(document, 'addEventListener').and.callThrough();
    const enVentana = spyOn(globalThis, 'addEventListener').and.callThrough();
    return {
      foco: () => enDocumento.calls.allArgs().some(([tipo]) => tipo === 'focusin'),
      scroll: () => enVentana.calls.allArgs().some(([tipo]) => tipo === 'scroll'),
    };
  };

  it('en el navegador escucha el foco del documento y el scroll de la ventana', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: PLATFORM_ID, useValue: 'browser' }] });
    const espias = escuchas();
    const fixture = TestBed.createComponent(EscaparateWhatsappComponent);
    expect(espias.foco()).toBeTrue();
    expect(espias.scroll()).toBeTrue();
    fixture.destroy();
  });

  it('en el servidor (prerender) se crea sin tocar document ni window', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: PLATFORM_ID, useValue: 'server' }] });
    const espias = escuchas();
    const quitar = spyOn(document, 'removeEventListener').and.callThrough();
    const fixture = TestBed.createComponent(EscaparateWhatsappComponent);
    expect(espias.foco()).toBeFalse();
    expect(espias.scroll()).toBeFalse();
    fixture.destroy();
    expect(quitar.calls.allArgs().some(([tipo]) => tipo === 'focusin')).toBeFalse();
  });
});
