import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';

import { AuthenticationService } from '../../../../servicios/authentication/authentication.service';
import { EscaparateEventosComponent } from './escaparate-eventos.component';
import { EventoApi } from './eventos-escaparate';
import { EventosPublicosService } from './eventos-publicos.service';

const evento = (id: number, extra: Partial<EventoApi> = {}): EventoApi => ({
  id,
  titulo: `Evento ${id}`,
  descripcion: `Texto del evento ${id}`,
  fechaEvento: '2026-11-08',
  fotoEvento: { id: id * 10, url: `http://api/eventos/${id}/imagen` },
  numeroFotos: 0,
  ...extra,
});

/** 25 eventos en el orden de la API (ids 101…125): la página no los reordena. */
const VEINTICINCO = Array.from({ length: 25 }, (_, i) => evento(101 + i));

describe('EscaparateEventosComponent (listado de eventos)', () => {
  let fixture: ComponentFixture<EscaparateEventosComponent>;
  let respuesta: () => Observable<EventoApi[]>;
  let lista: jasmine.Spy;
  let logueado = false;
  const sesion$ = new BehaviorSubject<boolean>(false);

  const el = () => fixture.nativeElement as HTMLElement;
  const todos = (sel: string) => Array.from(el().querySelectorAll<HTMLElement>(sel));
  const limpio = (e: Element | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const texto = (sel: string) => limpio(el().querySelector(sel));
  const boton = (t: string) => todos('button').find((b) => limpio(b) === t) as HTMLButtonElement | undefined;
  const titulosCartelera = () => todos('.cartelera .evento h3').map(limpio);

  function crear(): void {
    lista = jasmine.createSpy('lista').and.callFake(() => respuesta());
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: EventosPublicosService, useValue: { lista } },
        {
          provide: AuthenticationService,
          useValue: {
            comprobarLogueado: () => logueado,
            tieneRolUser: () => true,
            usuarioLogueadoCambio: sesion$,
            rolesCambio: new Subject<string[]>(),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(EscaparateEventosComponent);
    fixture.detectChanges();
  }

  beforeEach(() => {
    logueado = false;
    respuesta = () => of(VEINTICINCO);
  });

  it('cabeza: el h1 y la entrada de la página vieja', () => {
    crear();
    expect(texto('h1')).toBe('Eventos de Taekwondo, Kickboxing y más en Umbrete y Sevilla');
    expect(texto('.cabeza .entrada')).toBe(
      'Descubre competiciones y actividades especiales para alumnado de Umbrete, Aljarafe y Sevilla',
    );
    expect(el().querySelector('.volver-area')).toBeNull();
  });

  it('con sesión de familia: «Volver a mi área» antes del título', () => {
    logueado = true;
    crear();
    const volver = el().querySelector<HTMLAnchorElement>('.volver-area')!;
    expect(limpio(volver)).toBe('Volver a mi área');
    expect(volver.getAttribute('href')).toBe('/userpage');
  });

  describe('con eventos', () => {
    beforeEach(() => crear());

    it('destaca el primero de la API: cinta, cartel entero sin carga diferida, fecha y «Ver detalles»', () => {
      const d = el().querySelector('.destacado')!;
      expect(limpio(d.querySelector('.cinta'))).toBe('Evento destacado');
      expect(limpio(d.querySelector('h2'))).toBe('Evento 101');
      const img = d.querySelector('img')!;
      expect(img.getAttribute('loading')).toBeNull();
      expect(img.getAttribute('width')).toBe('560');
      expect(img.getAttribute('height')).toBe('784');
      expect(img.getAttribute('src')).toBe('http://api/eventos/101/imagen?w=720&v=1010');
      expect(limpio(d.querySelector('.fecha'))).toBe('Realizado 08 nov 2026');
      expect(d.querySelector('time')!.getAttribute('datetime')).toBe('2026-11-08');
      const ver = Array.from(d.querySelectorAll('a')).find((a) => limpio(a) === 'Ver detalles')!;
      expect(ver.getAttribute('href')).toBe('/eventos/101');
    });

    it('cartelera: los 10 siguientes en el orden de la API, sin repetir el destacado y con carga diferida', () => {
      expect(texto('#h2-cartelera')).toBe('Cartelera completa');
      expect(titulosCartelera()).toEqual(VEINTICINCO.slice(1, 11).map((e) => e.titulo));
      expect(todos('.cartelera img').every((i) => i.getAttribute('loading') === 'lazy')).toBeTrue();
      expect(el().querySelector('.cartelera h3 a')!.getAttribute('href')).toBe('/eventos/102');
    });

    it('«Viendo 11 de 25» y «Cargar más eventos» añade 9 y luego el resto; el botón desaparece al final', () => {
      expect(texto('.mas p')).toBe('Viendo 11 de 25');
      boton('Cargar más eventos')!.click();
      fixture.detectChanges();
      expect(texto('.mas p')).toBe('Viendo 20 de 25');
      expect(titulosCartelera().length).toBe(19);
      boton('Cargar más eventos')!.click();
      fixture.detectChanges();
      expect(titulosCartelera().length).toBe(24);
      expect(titulosCartelera().at(-1)).toBe('Evento 125');
      expect(boton('Cargar más eventos')).toBeUndefined();
      expect(el().querySelector('.mas')).toBeNull();
      expect(lista).toHaveBeenCalledTimes(1);
    });

    it('al cargar más, el foco pasa al primero de los nuevos', async () => {
      boton('Cargar más eventos')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.activeElement?.textContent?.trim()).toBe('Evento 112');
    });
  });

  it('número de fotos solo si el evento tiene', () => {
    respuesta = () => of([evento(1, { numeroFotos: 1 }), evento(2, { numeroFotos: 12 }), evento(3)]);
    crear();
    expect(limpio(el().querySelector('.destacado .num-fotos'))).toBe('1 foto');
    expect(todos('.cartelera .num-fotos').map(limpio)).toEqual(['12 fotos']);
    expect(el().querySelector('.mas')).toBeNull();
  });

  it('sin fecha no hay etiqueta; sin imagen, el hueco del cartel', () => {
    respuesta = () => of([evento(1, { fechaEvento: null, fotoEvento: null })]);
    crear();
    expect(el().querySelector('.destacado .fecha')).toBeNull();
    expect(el().querySelector('.destacado .sin-imagen')).not.toBeNull();
    expect(el().querySelector('#h2-cartelera')).toBeNull();
  });

  it('cargando: huecos y aviso para el lector de pantalla', () => {
    respuesta = () => new Subject<EventoApi[]>();
    crear();
    expect(texto('[role="status"]')).toBe('Cargando eventos');
    expect(todos('.cartelera-hueco .evento').length).toBe(5);
    expect(el().querySelector('.destacado[aria-hidden="true"]')).not.toBeNull();
  });

  it('sin eventos: aviso en la página', () => {
    respuesta = () => of([]);
    crear();
    const aviso = el().querySelector('.aviso-hoja')!;
    expect(aviso.getAttribute('role')).toBe('status');
    expect(limpio(aviso.querySelector('h2'))).toBe('No hay eventos disponibles');
    expect(el().querySelector('.destacado')).toBeNull();
  });

  it('error: aviso con «Volver a intentarlo», que vuelve a pedir y pinta los eventos', () => {
    respuesta = () => throwError(() => new Error('red'));
    crear();
    const aviso = el().querySelector('.aviso-hoja')!;
    expect(aviso.getAttribute('role')).toBe('alert');
    expect(limpio(aviso.querySelector('h2'))).toBe('No hemos podido obtener los eventos.');
    expect(limpio(aviso.querySelector('p'))).toBe('Comprueba tu conexión y vuelve a intentarlo.');

    respuesta = () => of(VEINTICINCO);
    boton('Volver a intentarlo')!.click();
    fixture.detectChanges();
    expect(lista).toHaveBeenCalledTimes(2);
    expect(el().querySelector('.aviso-hoja')).toBeNull();
    expect(limpio(el().querySelector('.destacado h2'))).toBe('Evento 101');
  });
});
