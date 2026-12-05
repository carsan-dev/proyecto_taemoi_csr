import { Component } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { EscaparateReservaService } from '../escaparate-reserva.service';
import { EscaparateCabeceraComponent, MS_CIERRE_MENU } from './escaparate-cabecera.component';

@Component({ standalone: true, template: '' })
class PaginaFalsaComponent {}

describe('EscaparateCabeceraComponent · menú del móvil', () => {
  let fixture: ComponentFixture<EscaparateCabeceraComponent>;
  let irAReserva: jasmine.Spy;

  const el = () => fixture.nativeElement as HTMLElement;
  const botonMenu = () => el().querySelector<HTMLButtonElement>('.boton-menu')!;
  const panel = () => el().querySelector<HTMLElement>('#menu-movil')!;
  const cabecera = () => el().querySelector<HTMLElement>('header')!;
  /** Cerrado ya para quien lo usa (botón y estado); el panel se oculta al acabar de recogerse (140 ms). */
  const recogiendose = () =>
    botonMenu().getAttribute('aria-expanded') === 'false' && !panel().classList.contains('abierto');

  beforeEach(() => {
    irAReserva = jasmine.createSpy('irAReserva');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'horarios', component: PaginaFalsaComponent }]),
        { provide: EscaparateReservaService, useValue: { irAReserva } },
      ],
    });
    fixture = TestBed.createComponent(EscaparateCabeceraComponent);
    fixture.detectChanges();
  });

  it('cerrado: botón «Menú», aria-expanded=false y panel oculto (no tabulable)', () => {
    expect(botonMenu().textContent!.trim()).toBe('Menú');
    expect(botonMenu().getAttribute('aria-expanded')).toBe('false');
    expect(botonMenu().getAttribute('aria-controls')).toBe('menu-movil');
    expect(panel().hidden).toBeTrue();
    expect(cabecera().classList).not.toContain('es-solida');
  });

  it('el fondo negro es una capa que se funde: a negra en 160 ms y de vuelta a transparente en 120 ms', () => {
    // Pieza 5 del boceto «fase2-movimiento» (decisión del propietario: también en la home). Sin animar el fondo.
    const capa = () => getComputedStyle(cabecera(), '::before');
    expect(getComputedStyle(cabecera()).transitionProperty).not.toContain('background');
    expect(capa().opacity).toBe('0');
    expect(capa().transitionProperty).toBe('opacity');
    expect(parseFloat(capa().transitionDuration)).withContext('a transparente').toBe(0.12);
    fixture.componentRef.setInput('solida', true);
    fixture.detectChanges();
    expect(cabecera().classList).toContain('es-solida');
    expect(parseFloat(capa().transitionDuration)).withContext('a negra').toBe(0.16);
  });

  it('abre y cierra con el botón: texto, aria-expanded y cabecera sólida; el panel se recoge antes de ocultarse', fakeAsync(() => {
    botonMenu().click();
    fixture.detectChanges();
    expect(botonMenu().textContent!.trim()).toBe('Cerrar');
    expect(botonMenu().getAttribute('aria-expanded')).toBe('true');
    expect(panel().hidden).toBeFalse();
    expect(panel().classList).toContain('abierto');
    expect(cabecera().classList).toContain('es-solida');
    expect(cabecera().classList).toContain('con-menu');
    const enlaces = Array.from(panel().querySelectorAll('a')).map((a) => a.textContent!.trim());
    expect(enlaces).toEqual(['Horarios', 'Tarifas', 'Contacto', 'Acceder']);
    expect(panel().lastElementChild!.textContent!.trim()).toBe('Clase gratis');

    botonMenu().click();
    fixture.detectChanges();
    expect(botonMenu().textContent!.trim()).toBe('Menú');
    expect(botonMenu().getAttribute('aria-expanded')).toBe('false');
    expect(panel().classList).not.toContain('abierto');
    expect(panel().hidden).withContext('mientras se recoge').toBeFalse();
    expect(cabecera().classList).withContext('por encima mientras se recoge').toContain('con-menu');
    tick(MS_CIERRE_MENU);
    fixture.detectChanges();
    expect(panel().hidden).toBeTrue();
    expect(cabecera().classList).not.toContain('con-menu');
  }));

  it('si se vuelve a abrir mientras se recoge, no llega a ocultarse', fakeAsync(() => {
    botonMenu().click();
    fixture.detectChanges();
    botonMenu().click();
    fixture.detectChanges();
    tick(MS_CIERRE_MENU / 2);
    botonMenu().click();
    fixture.detectChanges();
    tick(MS_CIERRE_MENU);
    fixture.detectChanges();
    expect(panel().hidden).toBeFalse();
    expect(panel().classList).toContain('abierto');
  }));

  it('los enlaces del panel llevan su orden para entrar escalonados', () => {
    expect(Array.from(panel().children).map((h) => (h as HTMLElement).style.getPropertyValue('--i').trim())).toEqual([
      '0',
      '1',
      '2',
      '3',
      '4',
    ]);
  });

  it('Escape cierra el panel y devuelve el foco al botón', () => {
    botonMenu().click();
    fixture.detectChanges();
    panel().querySelector('a')!.focus();
    panel().querySelector('a')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(recogiendose()).toBeTrue();
    expect(document.activeElement).toBe(botonMenu());
  });

  it('pulsar un enlace cierra el panel', () => {
    botonMenu().click();
    fixture.detectChanges();
    panel().querySelector<HTMLAnchorElement>('a')!.click();
    fixture.detectChanges();
    expect(recogiendose()).toBeTrue();
  });

  it('cambiar de ruta cierra el panel', async () => {
    botonMenu().click();
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/horarios');
    fixture.detectChanges();
    expect(recogiendose()).toBeTrue();
  });

  it('«Clase gratis» del panel va a la reserva y cierra', () => {
    botonMenu().click();
    fixture.detectChanges();
    panel().querySelector<HTMLButtonElement>('button.boton')!.click();
    fixture.detectChanges();
    expect(irAReserva).toHaveBeenCalledTimes(1);
    expect(recogiendose()).toBeTrue();
  });

  describe('marca: escudo decorativo junto al nombre en texto', () => {
    const marca = () => el().querySelector<HTMLElement>('.marca')!;
    const escudo = () => marca().querySelector<HTMLImageElement>('img.escudo')!;

    it('en la home: escudo con alt vacío, medidas fijas y 1x/2x; el nombre sigue en texto y no enlaza', () => {
      expect(marca().tagName).toBe('SPAN');
      expect(escudo().getAttribute('alt')).toBe('');
      expect([escudo().getAttribute('width'), escudo().getAttribute('height')]).toEqual(['40', '40']);
      expect(escudo().getAttribute('src')).toBe('assets/media/logo-moiskimdo-80.webp');
      expect(escudo().getAttribute('srcset')).toBe(
        'assets/media/logo-moiskimdo-80.webp 1x, assets/media/logo-moiskimdo-160.webp 2x'
      );
      expect(marca().textContent!.trim()).toBe("Moi's Kim Do");
    });

    it('en las interiores: la marca (escudo y nombre) enlaza a la home', () => {
      fixture.componentRef.setInput('marcaEnlace', true);
      fixture.detectChanges();
      expect(marca().tagName).toBe('A');
      expect(marca().getAttribute('href')).toBe('/');
      expect(escudo().getAttribute('alt')).toBe('');
      expect(marca().textContent!.trim()).toBe("Moi's Kim Do");
    });
  });

  it('«Clase gratis» de escritorio también va a la reserva', () => {
    el().querySelector<HTMLButtonElement>('.menu button.boton')!.click();
    expect(irAReserva).toHaveBeenCalledTimes(1);
  });
});
