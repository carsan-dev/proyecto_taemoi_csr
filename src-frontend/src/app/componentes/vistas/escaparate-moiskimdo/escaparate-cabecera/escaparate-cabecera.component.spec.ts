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

  it('«Clase gratis» de escritorio también va a la reserva', () => {
    el().querySelector<HTMLButtonElement>('.menu button.boton')!.click();
    expect(irAReserva).toHaveBeenCalledTimes(1);
  });
});
