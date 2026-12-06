import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AvisoCookiesService } from '../../../../servicios/generales/aviso-cookies.service';
import { EscaparateReservaService } from '../escaparate-reserva.service';
import { EscaparateBarraReservaComponent } from './escaparate-barra-reserva.component';

@Component({
  standalone: true,
  imports: [EscaparateBarraReservaComponent],
  template: `@if (montada()) {
    <app-escaparate-barra-reserva
      [visible]="visible()"
      [inscripcion]="inscripcion()"
      [paramsInscripcion]="params()"
      [mensajeWhatsApp]="mensaje()"
      [ocultarMaki]="ocultarMaki()"
    />
  }`,
})
class AnfitrionComponent {
  readonly montada = signal(true);
  readonly visible = signal(false);
  readonly ocultarMaki = signal(false);
  readonly inscripcion = signal(true);
  readonly params = signal<Record<string, string> | null>(null);
  readonly mensaje = signal("Hola, quiero información sobre las clases de Moi's Kim Do.");
}

describe('EscaparateBarraReservaComponent', () => {
  const marcada = () => document.body.classList.contains('con-barra-reserva');

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: EscaparateReservaService, useValue: { irAReserva: jasmine.createSpy('irAReserva') } },
      ],
    });
  });

  afterEach(() => document.body.classList.remove('con-barra-reserva'));

  it('marca el body mientras se ve (el aviso de cookies sube encima) y lo desmarca al ocultarse o desmontarse', () => {
    const fixture = TestBed.createComponent(AnfitrionComponent);
    fixture.detectChanges();
    expect(marcada()).withContext('oculta').toBeFalse();
    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();
    expect(marcada()).withContext('a la vista').toBeTrue();
    fixture.componentInstance.visible.set(false);
    fixture.detectChanges();
    expect(marcada()).withContext('oculta otra vez').toBeFalse();
    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();
    fixture.componentInstance.montada.set(false);
    fixture.detectChanges();
    expect(marcada()).withContext('desmontada').toBeFalse();
  });

  it('«Clase gratis» va a la reserva', () => {
    const fixture = TestBed.createComponent(AnfitrionComponent);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.barra button')!.click();
    expect(TestBed.inject(EscaparateReservaService).irAReserva).toHaveBeenCalledTimes(1);
  });

  describe('una línea: «Clase gratis», «Inscríbete» y WhatsApp', () => {
    const montar = () => {
      const fixture = TestBed.createComponent(AnfitrionComponent);
      fixture.detectChanges();
      return fixture;
    };
    const barra = (f: { nativeElement: HTMLElement }) => f.nativeElement.querySelector<HTMLElement>('.barra')!;

    it('con preinscripción: primario, «Inscríbete» de contorno a la preinscripción y el icono de WhatsApp, en ese orden', () => {
      const f = montar();
      const hijos = (Array.from(barra(f).children) as HTMLElement[]).filter((h) => !h.classList.contains('maki-asoma'));
      expect(hijos.map((h) => h.className.split(' ')[0])).toEqual(['boton', 'inscribete', 'whatsapp']);
      expect(hijos[0].textContent!.trim()).toBe('Clase gratis');
      expect(hijos[1].textContent!.trim()).toBe('Inscríbete');
      expect(hijos[1].getAttribute('href')).toBe('/preinscripcion');
    });

    it('lleva el deporte de la página a la preinscripción', () => {
      const f = montar();
      f.componentInstance.params.set({ deporte: 'PILATES' });
      f.detectChanges();
      expect(barra(f).querySelector('a.inscribete')!.getAttribute('href')).toBe('/preinscripcion?deporte=PILATES');
    });

    it('sin preinscripción online (Acondicionamiento físico): solo «Clase gratis» y WhatsApp', () => {
      const f = montar();
      f.componentInstance.inscripcion.set(false);
      f.detectChanges();
      expect(barra(f).querySelector('a.inscribete')).toBeNull();
      expect(
        Array.from(barra(f).children)
          .filter((h) => !h.classList.contains('maki-asoma'))
          .map((h) => h.className.split(' ')[0])
      ).toEqual(['boton', 'whatsapp']);
    });

    it('WhatsApp: solo el icono, con nombre accesible, el mensaje ya escrito (codificado) y en otra pestaña', () => {
      const f = montar();
      f.componentInstance.mensaje.set('Hola, quiero información sobre taekwondo.');
      f.detectChanges();
      const wa = barra(f).querySelector<HTMLAnchorElement>('a.whatsapp')!;
      expect(wa.getAttribute('aria-label')).toBe('Escribir por WhatsApp');
      expect(wa.textContent!.trim()).toBe('');
      expect(wa.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
      expect(wa.getAttribute('href')).toBe(
        'https://wa.me/34625752354?text=Hola%2C%20quiero%20informaci%C3%B3n%20sobre%20taekwondo.'
      );
      expect(wa.getAttribute('target')).toBe('_blank');
      expect(wa.getAttribute('rel')).toBe('noopener noreferrer');
    });
  });

  describe('Maki asomado sobre el botón de WhatsApp (solo en el móvil)', () => {
    let escritorio: boolean;
    let avisos: AvisoCookiesService;

    beforeEach(() => {
      escritorio = false;
      const real = window.matchMedia.bind(window);
      spyOn(window, 'matchMedia').and.callFake((q: string) =>
        q.includes('min-width: 960px')
          ? ({
              matches: escritorio,
              addEventListener: () => undefined,
              removeEventListener: () => undefined,
            } as unknown as MediaQueryList)
          : real(q)
      );
      avisos = TestBed.inject(AvisoCookiesService);
    });

    afterEach(() => {
      avisos.marcarEnPantalla(false);
      avisos.soltar();
    });

    const montar = (visible = true) => {
      const fixture = TestBed.createComponent(AnfitrionComponent);
      fixture.componentInstance.visible.set(visible);
      fixture.detectChanges();
      return fixture;
    };
    const asoma = (f: { nativeElement: HTMLElement }) => f.nativeElement.querySelector<HTMLElement>('.barra .maki-asoma');
    const fuera = (f: { nativeElement: HTMLElement }) => asoma(f)!.classList.contains('es-visible');

    it('decorativo: sin texto, oculto a los lectores, sin recibir toques y con carga diferida', () => {
      const f = montar();
      const maki = asoma(f)!.querySelector<HTMLImageElement>('img')!;
      expect(asoma(f)!.getAttribute('aria-hidden')).toBe('true');
      expect(maki.getAttribute('alt')).toBe('');
      expect(maki.getAttribute('src')).toBe('assets/media/escaparate/maki-asomarse-3d-120.webp');
      expect(maki.getAttribute('srcset')).toBe(
        'assets/media/escaparate/maki-asomarse-3d-80.webp 80w, assets/media/escaparate/maki-asomarse-3d-120.webp 120w, assets/media/escaparate/maki-asomarse-3d-180.webp 180w'
      );
      expect(maki.getAttribute('sizes')).toBe('56px');
      expect(maki.getAttribute('width')).toBe('784');
      expect(maki.getAttribute('height')).toBe('840');
      expect(maki.getAttribute('decoding')).toBe('async');
      expect(maki.getAttribute('loading')).toBe('lazy');
      expect(getComputedStyle(asoma(f)!).pointerEvents).toBe('none');
    });

    it('se asoma cuando se ve la barra y se esconde con ella', () => {
      const f = montar(false);
      expect(fuera(f)).withContext('barra oculta').toBeFalse();
      f.componentInstance.visible.set(true);
      f.detectChanges();
      expect(fuera(f)).withContext('barra a la vista').toBeTrue();
      f.componentInstance.visible.set(false);
      f.detectChanges();
      expect(fuera(f)).withContext('barra oculta otra vez').toBeFalse();
    });

    it('se esconde mientras otro Maki está a la vista y vuelve a asomarse cuando sale', () => {
      const f = montar();
      f.componentInstance.ocultarMaki.set(true);
      f.detectChanges();
      expect(fuera(f)).withContext('otro Maki a la vista').toBeFalse();
      f.componentInstance.ocultarMaki.set(false);
      f.detectChanges();
      expect(fuera(f)).withContext('el otro Maki ya no se ve').toBeTrue();
    });

    it('no se asoma con el aviso de cookies en pantalla ni retenido (nunca dos Makis)', () => {
      const f = montar();
      avisos.marcarEnPantalla(true);
      f.detectChanges();
      expect(fuera(f)).withContext('aviso en pantalla').toBeFalse();
      avisos.marcarEnPantalla(false);
      avisos.retener();
      f.detectChanges();
      expect(fuera(f)).withContext('aviso retenido').toBeFalse();
      avisos.soltar();
      f.detectChanges();
      expect(fuera(f)).withContext('aviso resuelto').toBeTrue();
    });

    it('en escritorio (desde 960 px) no está: ni se pinta ni se descarga', () => {
      escritorio = true;
      const f = montar();
      expect(asoma(f)).toBeNull();
      expect(f.nativeElement.querySelector('img')).toBeNull();
    });
  });
});
