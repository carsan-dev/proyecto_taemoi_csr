import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { NavegacionPreviaService } from '../../../../servicios/generales/navegacion-previa.service';
import { SeoService } from '../../../../servicios/generales/seo.service';
import { EscaparateNoEncontradaComponent } from './escaparate-no-encontrada.component';

@Component({ standalone: true, template: '' })
class VaciaComponent {}

describe('EscaparateNoEncontradaComponent (404 de la web de Moiskimdo)', () => {
  let harness: RouterTestingHarness;
  let seo: jasmine.SpyObj<SeoService>;

  const el = () => harness.routeNativeElement as HTMLElement;
  const todos = (sel: string) => Array.from(el().querySelectorAll<HTMLElement>(sel));
  const texto = (e: Element | null) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const volverAtras = () =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('button')).find((b) => texto(b) === 'Volver atrás');

  beforeEach(async () => {
    seo = jasmine.createSpyObj<SeoService>('SeoService', ['updateDynamicSeo']);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: VaciaComponent },
          { path: 'horarios', component: VaciaComponent },
          { path: 'login', component: VaciaComponent },
          { path: 'privada', component: VaciaComponent, canActivate: [() => true] },
          { path: '**', component: EscaparateNoEncontradaComponent },
        ]),
        { provide: SeoService, useValue: seo },
      ],
    });
    // Como en AppComponent: la cuenta de la página anterior empieza antes de la primera navegación.
    TestBed.inject(NavegacionPreviaService).iniciar();
    harness = await RouterTestingHarness.create();
  });

  describe('al entrar directamente (sin página anterior en el sitio)', () => {
    beforeEach(() => harness.navigateByUrl('/no-existe'));

    it('«404» a mano sobre el h1, y la entrada', () => {
      const h1 = el().querySelector('h1')!;
      expect(texto(h1)).toBe('Esta página no existe');
      const aMano = el().querySelector('.cabeza .a-mano')!;
      expect(texto(aMano)).toBe('404');
      expect(aMano.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(texto(el().querySelector('.entrada'))).toBe(
        'Puede que el enlace esté mal escrito o que hayamos movido la página.'
      );
    });

    it('hoja de papel con «¿Qué buscabas?» y los nueve atajos', () => {
      const hoja = el().querySelector('app-escaparate-hoja')!;
      expect(hoja.classList).toContain('papel');
      expect(texto(hoja.querySelector('h2'))).toBe('¿Qué buscabas?');
      const atajos = todos('ul.atajos a.atajo');
      expect(atajos.map(texto)).toEqual([
        'Horarios',
        'Tarifas',
        'Contacto',
        'Taekwondo',
        'Kickboxing Light',
        'Pilates Balance',
        'Defensa personal femenina',
        'Acondicionamiento físico',
        'Eventos',
      ]);
      expect(atajos.map((a) => a.getAttribute('href'))).toEqual([
        '/horarios',
        '/tarifas',
        '/contacto',
        '/taekwondo',
        '/kickboxing',
        '/pilates',
        '/defensa-personal-femenina',
        '/acondicionamiento-fisico',
        '/eventos',
      ]);
      expect(el().querySelector('ul.atajos')!.getAttribute('aria-labelledby')).toBe(hoja.querySelector('h2')!.id);
    });

    it('Maki buscando, decorativa, sin mover el layout', () => {
      const maki = el().querySelector<HTMLImageElement>('app-escaparate-hoja img.maki-buscar')!;
      expect(maki.getAttribute('src')).toBe('assets/media/escaparate/maki-buscar-3d-240.webp');
      expect(maki.getAttribute('srcset')).toContain('assets/media/escaparate/maki-buscar-3d-400.webp 400w');
      expect(maki.getAttribute('alt')).toBe('');
      expect(maki.getAttribute('width')).toBe('512');
      expect(maki.getAttribute('height')).toBe('512');
      // Se ve sin bajar: sin carga diferida.
      expect(maki.getAttribute('loading')).toBeNull();
      expect(el().querySelector('.pendiente')).toBeNull();
    });

    it('«Ir al inicio» a la home; «Volver atrás» no se muestra', () => {
      const inicio = todos('a.boton-negro').find((a) => texto(a) === 'Ir al inicio')!;
      expect(inicio.getAttribute('href')).toBe('/');
      expect(volverAtras()).toBeUndefined();
    });

    it('cierre común y pie, sin barra de reserva', () => {
      expect(el().querySelector('app-escaparate-cierre')).not.toBeNull();
      expect(el().querySelector('app-escaparate-pie footer')).not.toBeNull();
      expect(el().querySelector('app-escaparate-barra-reserva')).toBeNull();
    });

    it('conserva el title y el noIndex de la página de antes', () => {
      expect(seo.updateDynamicSeo).toHaveBeenCalledWith(
        jasmine.objectContaining({ title: "Página no encontrada (404) | Moi's Kim Do", noIndex: true })
      );
    });
  });

  describe('llegando desde otra página del sitio', () => {
    beforeEach(async () => {
      await harness.navigateByUrl('/horarios');
      await harness.navigateByUrl('/no-existe');
    });

    it('«Volver atrás» se muestra y vuelve a la página anterior', () => {
      const back = spyOn(TestBed.inject(Location), 'back');
      const boton = volverAtras()!;
      expect(boton).withContext('botón visible').toBeDefined();
      expect(boton.type).toBe('button');
      boton.click();
      expect(back).toHaveBeenCalledTimes(1);
      expect(TestBed.inject(Router).url).toBe('/no-existe');
    });
  });

  describe('«Volver atrás» sigue la regla de NavegacionPreviaService', () => {
    it('no se muestra si la página anterior pide sesión', async () => {
      await harness.navigateByUrl('/privada');
      await harness.navigateByUrl('/no-existe');
      expect(volverAtras()).toBeUndefined();
    });

    it('no se muestra si la página anterior es una pantalla de acceso', async () => {
      await harness.navigateByUrl('/login');
      await harness.navigateByUrl('/no-existe');
      expect(volverAtras()).toBeUndefined();
    });
  });
});
