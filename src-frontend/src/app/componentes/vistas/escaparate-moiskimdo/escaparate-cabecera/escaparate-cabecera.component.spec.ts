import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { EscaparateReservaService } from '../escaparate-reserva.service';
import { EscaparateCabeceraComponent } from './escaparate-cabecera.component';

@Component({ standalone: true, template: '' })
class PaginaFalsaComponent {}

describe('EscaparateCabeceraComponent · menú del móvil', () => {
  let fixture: ComponentFixture<EscaparateCabeceraComponent>;
  let irAReserva: jasmine.Spy;

  const el = () => fixture.nativeElement as HTMLElement;
  const botonMenu = () => el().querySelector<HTMLButtonElement>('.boton-menu')!;
  const panel = () => el().querySelector<HTMLElement>('#menu-movil')!;
  const cabecera = () => el().querySelector<HTMLElement>('header')!;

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

  it('se vuelve sólida al instante (el botón de la puerta no se ve detrás) y vuelve a transparente con fundido', () => {
    const duraciones = () => getComputedStyle(cabecera()).transitionDuration.split(',').map((d) => parseFloat(d));
    expect(duraciones().some((d) => d > 0)).withContext('a transparente, con fundido').toBeTrue();
    fixture.componentRef.setInput('solida', true);
    fixture.detectChanges();
    expect(cabecera().classList).toContain('es-solida');
    expect(duraciones().every((d) => d === 0)).withContext('a sólida, sin fundido').toBeTrue();
  });

  it('abre y cierra con el botón: texto, aria-expanded y cabecera sólida', () => {
    botonMenu().click();
    fixture.detectChanges();
    expect(botonMenu().textContent!.trim()).toBe('Cerrar');
    expect(botonMenu().getAttribute('aria-expanded')).toBe('true');
    expect(panel().hidden).toBeFalse();
    expect(cabecera().classList).toContain('es-solida');
    const enlaces = Array.from(panel().querySelectorAll('a')).map((a) => a.textContent!.trim());
    expect(enlaces).toEqual(['Horarios', 'Tarifas', 'Contacto', 'Acceder']);
    expect(panel().lastElementChild!.textContent!.trim()).toBe('Clase gratis');

    botonMenu().click();
    fixture.detectChanges();
    expect(botonMenu().textContent!.trim()).toBe('Menú');
    expect(panel().hidden).toBeTrue();
  });

  it('Escape cierra el panel y devuelve el foco al botón', () => {
    botonMenu().click();
    fixture.detectChanges();
    panel().querySelector('a')!.focus();
    panel().querySelector('a')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(panel().hidden).toBeTrue();
    expect(document.activeElement).toBe(botonMenu());
  });

  it('pulsar un enlace cierra el panel', () => {
    botonMenu().click();
    fixture.detectChanges();
    panel().querySelector<HTMLAnchorElement>('a')!.click();
    fixture.detectChanges();
    expect(panel().hidden).toBeTrue();
  });

  it('cambiar de ruta cierra el panel', async () => {
    botonMenu().click();
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/horarios');
    fixture.detectChanges();
    expect(panel().hidden).toBeTrue();
  });

  it('«Clase gratis» del panel va a la reserva y cierra', () => {
    botonMenu().click();
    fixture.detectChanges();
    panel().querySelector<HTMLButtonElement>('button.boton')!.click();
    fixture.detectChanges();
    expect(irAReserva).toHaveBeenCalledTimes(1);
    expect(panel().hidden).toBeTrue();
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
