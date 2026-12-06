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
        provideRouter(
          [
            'horarios',
            'taekwondo',
            'kickboxing',
            'pilates',
            'defensa-personal-femenina',
            'acondicionamiento-fisico',
          ].map((path) => ({
            path,
            component: PaginaFalsaComponent,
          }))
        ),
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
    const enlaces = Array.from(panel().querySelectorAll(':scope > a')).map((a) => a.textContent!.trim());
    expect(enlaces).toEqual(['Horarios', 'Tarifas', 'Contacto', 'Acceder']);
    const acciones = panel().lastElementChild!;
    expect(acciones.querySelector('button.boton')!.textContent!.trim()).toBe('Clase gratis');
    expect(acciones.querySelector('a.boton-gemelo')!.textContent!.trim()).toBe('Inscríbete');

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

  it('los enlaces del panel llevan su orden para entrar escalonados («Clases» el primero)', () => {
    expect(Array.from(panel().children).map((h) => (h as HTMLElement).style.getPropertyValue('--i').trim())).toEqual([
      '0',
      '1',
      '2',
      '3',
      '4',
      '5',
    ]);
  });

  it('Escape cierra el panel y devuelve el foco al botón', () => {
    botonMenu().click();
    fixture.detectChanges();
    const horarios = panel().querySelector<HTMLAnchorElement>(':scope > a')!;
    horarios.focus();
    horarios.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(recogiendose()).toBeTrue();
    expect(document.activeElement).toBe(botonMenu());
  });

  it('pulsar un enlace cierra el panel', () => {
    botonMenu().click();
    fixture.detectChanges();
    panel().querySelector<HTMLAnchorElement>(':scope > a')!.click();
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

  it('«Inscríbete» del panel, justo antes de «Clase gratis», lleva a la preinscripción y cierra', () => {
    botonMenu().click();
    fixture.detectChanges();
    const inscribete = panel().querySelector<HTMLAnchorElement>('a.boton-gemelo')!;
    expect(inscribete.textContent!.trim()).toBe('Inscríbete');
    expect(inscribete.getAttribute('href')).toBe('/preinscripcion');
    expect(inscribete.nextElementSibling!.matches('button.boton')).toBeTrue();
    inscribete.click();
    fixture.detectChanges();
    expect(recogiendose()).toBeTrue();
    expect(irAReserva).not.toHaveBeenCalled();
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

  it('escritorio: «Inscríbete» (contorno) va justo antes de «Clase gratis» (relleno) y lleva a la preinscripción', () => {
    const inscribete = el().querySelector<HTMLAnchorElement>('.menu a.boton-gemelo')!;
    expect(inscribete.textContent!.trim()).toBe('Inscríbete');
    expect(inscribete.getAttribute('href')).toBe('/preinscripcion');
    expect(inscribete.classList).not.toContain('boton');
    expect(inscribete.nextElementSibling!.matches('button.boton')).toBeTrue();
  });

  it('«Clase gratis» de escritorio también va a la reserva', () => {
    el().querySelector<HTMLButtonElement>('.menu button.boton')!.click();
    expect(irAReserva).toHaveBeenCalledTimes(1);
  });

  it('«Clase gratis» rueda al pasar el ratón: la copia es contenido generado, el texto del botón no cambia', () => {
    const botones = Array.from(el().querySelectorAll<HTMLButtonElement>('button.boton'));
    expect(botones.length).toBe(2);
    for (const b of botones) {
      expect(b.textContent!.trim()).toBe('Clase gratis');
      const rueda = b.querySelector<HTMLElement>('.rueda')!;
      expect(rueda.dataset['rueda']).toBe('Clase gratis');
      expect(rueda.querySelector('.rueda-a')!.textContent).toBe('Clase gratis');
    }
  });

  const RUTAS_DEPORTES = [
    '/taekwondo',
    '/kickboxing',
    '/pilates',
    '/defensa-personal-femenina',
    '/acondicionamiento-fisico',
  ];
  const NOMBRES_DEPORTES = [
    'Taekwondo',
    'Kickboxing Light',
    'Pilates Balance',
    'Defensa personal femenina',
    'Acondicionamiento físico',
  ];
  const SELLOS_DEPORTES = ['d-tkd', 'd-kick', 'd-pilates', 'd-dpf', 'd-acond'];

  describe('«Clases» en el menú de escritorio', () => {
    const menu = () => el().querySelector<HTMLElement>('nav.menu')!;
    const boton = () => el().querySelector<HTMLButtonElement>('.clases-boton')!;
    const lista = () => el().querySelector<HTMLElement>('#clases-lista')!;
    const enlaces = () => Array.from(lista().querySelectorAll<HTMLAnchorElement>('a'));
    const tecla = (destino: Element, key: string) => {
      destino.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      fixture.detectChanges();
    };

    // En Karma la ventana es estrecha: se fuerza el menú de escritorio a la vista para poder darle el foco.
    beforeEach(() => (menu().style.display = 'flex'));

    it('es la primera entrada, antes de Horarios: botón plegado que controla la lista oculta', () => {
      expect(menu().firstElementChild!.contains(boton())).toBeTrue();
      expect(boton().textContent!.trim()).toBe('Clases');
      expect(boton().getAttribute('type')).toBe('button');
      expect(boton().getAttribute('aria-expanded')).toBe('false');
      expect(boton().getAttribute('aria-controls')).toBe('clases-lista');
      expect(lista().hidden).toBeTrue();
      const resto = Array.from(menu().querySelectorAll(':scope > a')).map((a) => a.textContent!.trim());
      expect(resto).toEqual(['Horarios', 'Tarifas', 'Contacto', 'Acceder']);
    });

    it('un clic lo abre con los cinco deportes (sello e icono, nombre y su página); otro lo recoge', fakeAsync(() => {
      boton().click();
      fixture.detectChanges();
      expect(boton().getAttribute('aria-expanded')).toBe('true');
      expect(lista().hidden).toBeFalse();
      expect(lista().classList).toContain('abierto');
      expect(enlaces().map((a) => a.getAttribute('href'))).toEqual(RUTAS_DEPORTES);
      expect(enlaces().map((a) => a.querySelector('.nombre')!.textContent!.trim())).toEqual(NOMBRES_DEPORTES);
      enlaces().forEach((a, i) => {
        const sello = a.querySelector('.sello')!;
        expect(sello.classList).toContain(SELLOS_DEPORTES[i]);
        expect(sello.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
      });
      expect(
        Array.from(lista().children).map((li) => (li as HTMLElement).style.getPropertyValue('--i').trim())
      ).toEqual(['0', '1', '2', '3', '4']);

      boton().click();
      fixture.detectChanges();
      expect(boton().getAttribute('aria-expanded')).toBe('false');
      expect(lista().classList).not.toContain('abierto');
      expect(lista().hidden).withContext('mientras se recoge').toBeFalse();
      tick(MS_CIERRE_MENU);
      fixture.detectChanges();
      expect(lista().hidden).toBeTrue();
    }));

    it('Escape lo cierra y devuelve el foco a «Clases»', () => {
      boton().click();
      fixture.detectChanges();
      enlaces()[1].focus();
      tecla(enlaces()[1], 'Escape');
      expect(boton().getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(boton());
    });

    it('↓ sobre «Clases» lo abre y entra en el primero; ↓ ↑ recorren la lista; Inicio y Fin van a los extremos', () => {
      tecla(boton(), 'ArrowDown');
      expect(boton().getAttribute('aria-expanded')).toBe('true');
      expect(document.activeElement).toBe(enlaces()[0]);
      tecla(enlaces()[0], 'ArrowDown');
      expect(document.activeElement).toBe(enlaces()[1]);
      tecla(enlaces()[1], 'ArrowUp');
      expect(document.activeElement).toBe(enlaces()[0]);
      tecla(enlaces()[0], 'ArrowUp');
      expect(document.activeElement).withContext('↑ en el primero da la vuelta').toBe(enlaces()[4]);
      tecla(enlaces()[4], 'Home');
      expect(document.activeElement).toBe(enlaces()[0]);
      tecla(enlaces()[0], 'End');
      expect(document.activeElement).toBe(enlaces()[4]);
    });

    it('↑ sobre «Clases» lo abre y entra en el último', () => {
      tecla(boton(), 'ArrowUp');
      expect(boton().getAttribute('aria-expanded')).toBe('true');
      expect(document.activeElement).toBe(enlaces()[4]);
    });

    it('un clic fuera lo cierra; dentro, no', () => {
      boton().click();
      fixture.detectChanges();
      lista().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      fixture.detectChanges();
      expect(boton().getAttribute('aria-expanded')).toBe('true');
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      fixture.detectChanges();
      expect(boton().getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).not.toBe(boton());
    });

    it('salir con Tab (el foco a Horarios) lo cierra', () => {
      tecla(boton(), 'ArrowDown');
      menu().querySelector<HTMLAnchorElement>(':scope > a')!.focus();
      fixture.detectChanges();
      expect(boton().getAttribute('aria-expanded')).toBe('false');
    });

    it('elegir un deporte lo cierra', () => {
      boton().click();
      fixture.detectChanges();
      enlaces()[2].click();
      fixture.detectChanges();
      expect(boton().getAttribute('aria-expanded')).toBe('false');
    });

    it('en una página de deporte, «Clases» lleva la barra de «estás aquí» y su deporte sale marcado', async () => {
      expect(boton().classList).not.toContain('es-actual');
      await TestBed.inject(Router).navigateByUrl('/kickboxing');
      fixture.detectChanges();
      expect(boton().classList).toContain('es-actual');
      expect(enlaces().map((a) => a.getAttribute('aria-current'))).toEqual([null, 'page', null, null, null]);
      await TestBed.inject(Router).navigateByUrl('/acondicionamiento-fisico');
      fixture.detectChanges();
      expect(boton().classList).withContext('Acondicionamiento físico también es un deporte').toContain('es-actual');
      expect(enlaces().map((a) => a.getAttribute('aria-current'))).toEqual([null, null, null, null, 'page']);
      await TestBed.inject(Router).navigateByUrl('/horarios');
      fixture.detectChanges();
      expect(boton().classList).not.toContain('es-actual');
    });
  });

  describe('«Clases» en el menú del móvil', () => {
    const fila = () => panel().querySelector<HTMLButtonElement>('.clases-fila')!;
    const sub = () => panel().querySelector<HTMLElement>('#clases-sub')!;

    beforeEach(() => {
      botonMenu().click();
      fixture.detectChanges();
    });

    it('es la primera fila del panel y empieza plegada', () => {
      expect(panel().firstElementChild!.contains(fila())).toBeTrue();
      expect(fila().textContent!.trim()).toBe('Clases');
      expect(fila().getAttribute('aria-expanded')).toBe('false');
      expect(fila().getAttribute('aria-controls')).toBe('clases-sub');
      expect(sub().hidden).toBeTrue();
    });

    it('se despliega en el sitio con los cinco deportes y se vuelve a plegar', () => {
      fila().click();
      fixture.detectChanges();
      expect(fila().getAttribute('aria-expanded')).toBe('true');
      expect(sub().hidden).toBeFalse();
      expect(sub().classList).toContain('abierto');
      const enlaces = Array.from(sub().querySelectorAll<HTMLAnchorElement>('a'));
      expect(enlaces.map((a) => a.getAttribute('href'))).toEqual(RUTAS_DEPORTES);
      expect(enlaces.map((a) => a.querySelector('.nombre')!.textContent!.trim())).toEqual(NOMBRES_DEPORTES);
      expect(enlaces.map((a) => SELLOS_DEPORTES.find((c) => a.querySelector('.sello')!.classList.contains(c)))).toEqual(
        SELLOS_DEPORTES
      );

      fila().click();
      fixture.detectChanges();
      expect(fila().getAttribute('aria-expanded')).toBe('false');
      expect(sub().hidden).toBeTrue();
    });

    it('al cerrar el menú «Clases» se pliega: al volver a abrirlo empieza plegada', fakeAsync(() => {
      fila().click();
      fixture.detectChanges();
      botonMenu().click();
      fixture.detectChanges();
      tick(MS_CIERRE_MENU);
      botonMenu().click();
      fixture.detectChanges();
      expect(fila().getAttribute('aria-expanded')).toBe('false');
      expect(sub().hidden).toBeTrue();
    }));

    it('elegir un deporte cierra el panel', () => {
      fila().click();
      fixture.detectChanges();
      sub().querySelector<HTMLAnchorElement>('a')!.click();
      fixture.detectChanges();
      expect(recogiendose()).toBeTrue();
    });
  });
});
