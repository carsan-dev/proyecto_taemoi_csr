import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router, Scroll, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';

import { AuthenticationService } from '../../../servicios/authentication/authentication.service';
import { reiniciarRedireccionEscaparate } from '../../../servicios/generales/redireccion-escaparate.service';
import { CLAVE_INTRO_VISTA } from './escaparate-intro/escaparate-intro.component';
import { EscaparateMoiskimdoComponent } from './escaparate-moiskimdo.component';
import { EscaparateReservaService } from './escaparate-reserva.service';

describe('EscaparateMoiskimdoComponent', () => {
  let router: Router;
  let navegar: jasmine.Spy;
  let roles$: Subject<string[]>;

  async function montar(logueado = false, url = '/') {
    roles$ = new Subject<string[]>();
    await TestBed.configureTestingModule({
      imports: [EscaparateMoiskimdoComponent],
      providers: [
        provideRouter([{ path: '**', component: EscaparateMoiskimdoComponent }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthenticationService,
          useValue: {
            comprobarLogueado: () => logueado,
            usuarioLogueadoCambio: new Subject<boolean>(),
            rolesCambio: roles$,
            getRolesActuales: () => ['ROLE_ADMIN'],
            resolverRutaInicio: () => of('/adminpage'),
          },
        },
      ],
    }).compileComponents();
    router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    navegar = spyOn(router, 'navigate').and.resolveTo(true);
    const fixture = TestBed.createComponent(EscaparateMoiskimdoComponent);
    fixture.detectChanges();
    roles$.next(['ROLE_ADMIN']);
    return fixture;
  }

  beforeEach(() => {
    reiniciarRedireccionEscaparate();
    // La introducción de la primera visita no es de estos tests: se da por vista.
    sessionStorage.setItem(CLAVE_INTRO_VISTA, '1');
  });
  afterEach(() => {
    reiniciarRedireccionEscaparate();
    sessionStorage.removeItem(CLAVE_INTRO_VISTA);
  });

  it('pinta todos los bloques con un solo h1 y los encabezados de cada uno', async () => {
    const raiz: HTMLElement = (await montar()).nativeElement;
    expect(raiz.querySelectorAll('h1').length).toBe(1);
    expect(raiz.querySelector('h1')?.textContent).toContain("Moi's Kim Do");
    // El documento de la reserva («Leer el documento») lleva su propio h2 dentro de un <dialog> cerrado: no cuenta.
    const h2 = Array.from(raiz.querySelectorAll('h2:not(dialog h2)')).map((h) => h.textContent?.trim());
    expect(raiz.querySelectorAll('dialog h2').length).toBe(1);
    expect(h2).toEqual([
      '¿Quién viene?',
      'Así es tu primera clase',
      'Conoce a quienes te van a enseñar',
      'Lo que dicen quienes entrenan aquí',
      '¿Qué grupo te encaja?',
      'Pide tu clase de prueba gratis',
    ]);
    const texto = raiz.textContent ?? '';
    for (const esperado of [
      'Pasa al tatami.',
      '¡Anímate a probar!',
      'Conoce a quienes te van a enseñar',
      '4,9 en Google · 50 reseñas',
      'Sin permanencia y sin compromiso.',
      'Prefiero WhatsApp',
    ]) {
      expect(texto).toContain(esperado);
    }
    expect(texto).not.toContain('Maqueta');
    expect(raiz.querySelectorAll('app-escaparate-cinturon').length).toBe(2);
  });

  it('«Cómo llegar» de la reserva abre la ficha de la escuela en Google Maps, en otra pestaña', async () => {
    const raiz: HTMLElement = (await montar()).nativeElement;
    const mapa = raiz.querySelector<HTMLAnchorElement>('app-escaparate-reserva .donde a')!;
    expect(mapa.href).toBe('https://maps.google.com/?cid=10210107733786484991');
    expect(mapa.target).toBe('_blank');
    expect(mapa.rel).toContain('noopener');
  });

  it('las reseñas llevan cuatro fotos clavadas con pie y ninguna se repite en la página', async () => {
    const raiz: HTMLElement = (await montar()).nativeElement;
    const fotos = Array.from(raiz.querySelectorAll('app-escaparate-resenas figure.foto'));
    expect(fotos.map((f) => f.querySelector('figcaption')?.textContent?.trim())).toEqual([
      'Cambio de cinturón',
      'Día de competición',
      'Defensa personal',
      'Estiramientos',
    ]);
    const srcResenas = fotos.map((f) => f.querySelector('img')!.getAttribute('src'));
    const todas = Array.from(raiz.querySelectorAll('img')).map((i) => i.getAttribute('src'));
    for (const src of srcResenas) {
      expect(todas.filter((s) => s === src).length).withContext(src!).toBe(1);
    }
  });

  it('la cabecera enlaza a rutas reales de la aplicación', async () => {
    const raiz: HTMLElement = (await montar()).nativeElement;
    const esperadas = [
      '/taekwondo',
      '/kickboxing',
      '/pilates',
      '/defensa-personal-femenina',
      '/acondicionamiento-fisico',
      '/horarios',
      '/tarifas',
      '/contacto',
      '/login',
      '/preinscripcion',
    ];
    const hrefs = (selector: string) =>
      Array.from(raiz.querySelectorAll(`app-escaparate-cabecera ${selector} a`)).map((a) => a.getAttribute('href'));
    expect(hrefs('nav.menu')).toEqual(esperadas);
    expect(hrefs('nav.panel')).toEqual(esperadas);
    expect(new Set(hrefs('nav'))).toEqual(new Set(esperadas));
  });

  it('el desplegable «Clases» queda por encima de la foto de la puerta (cabecera transparente)', async () => {
    const fixture = await montar();
    const raiz: HTMLElement = fixture.nativeElement;
    // En Karma la ventana es estrecha: se fuerza el menú de escritorio a la vista.
    raiz.querySelector<HTMLElement>('app-escaparate-cabecera nav.menu')!.style.display = 'flex';
    raiz.querySelector<HTMLButtonElement>('.clases-boton')!.click();
    fixture.detectChanges();
    expect(raiz.querySelector('header.cabecera')!.classList).not.toContain('es-solida');
    for (const a of Array.from(raiz.querySelectorAll<HTMLAnchorElement>('#clases-lista a'))) {
      const r = a.getBoundingClientRect();
      const encima = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      expect(a.contains(encima)).withContext(a.textContent!.trim()).toBeTrue();
    }
  });

  it('pone el formulario de la clase de prueba dentro del panel de reserva', async () => {
    const raiz: HTMLElement = (await montar()).nativeElement;
    const hueco = raiz.querySelector('#reserva #reserva-formulario');
    expect(hueco).not.toBeNull();
    expect(hueco!.querySelector('app-escaparate-reserva-formulario form')).not.toBeNull();
    expect(raiz.querySelectorAll('form').length).toBe(1);
  });

  it('bajo la tarjeta del formulario, la vía directa: «¿Ya nos conoces?» y el botón de contorno «Inscríbete ya»', async () => {
    const raiz: HTMLElement = (await montar()).nativeElement;
    const linea = raiz.querySelector<HTMLElement>('#reserva-formulario > .ya-conoces')!;
    expect(linea).not.toBeNull();
    expect(linea.previousElementSibling!.tagName).toBe('APP-ESCAPARATE-RESERVA-FORMULARIO');
    expect(linea.textContent!.replace(/\s+/g, ' ').trim()).toBe('¿Ya nos conoces? Inscríbete ya');
    const enlace = linea.querySelector('a')!;
    expect(enlace.getAttribute('href')).toBe('/preinscripcion');
    expect(enlace.classList).toContain('boton-gemelo');
    expect(enlace.classList).not.toContain('boton');
  });

  it('«Pide tu clase gratis» de la puerta lleva al lado su gemelo «Inscríbete ya»', async () => {
    const raiz: HTMLElement = (await montar()).nativeElement;
    const gemelo = raiz.querySelector<HTMLAnchorElement>('app-escaparate-puerta a.boton-gemelo')!;
    expect(gemelo.textContent!.trim()).toBe('Inscríbete ya');
    expect(gemelo.getAttribute('href')).toBe('/preinscripcion');
  });

  it('WhatsApp con el mensaje genérico: en la barra del móvil, en el botón flotante y en «Prefiero WhatsApp»', async () => {
    const raiz: HTMLElement = (await montar()).nativeElement;
    const esperado = `https://wa.me/34625752354?text=${encodeURIComponent(
      "Hola, quiero información sobre las clases de Moi's Kim Do."
    )}`;
    expect(raiz.querySelector('app-escaparate-barra-reserva a.whatsapp')!.getAttribute('href')).toBe(esperado);
    expect(raiz.querySelector('app-escaparate-barra-reserva a.inscribete')!.getAttribute('href')).toBe('/preinscripcion');
    expect(raiz.querySelector('app-escaparate-whatsapp a')!.getAttribute('href')).toBe(esperado);
    expect(raiz.querySelector('#reserva a.whatsapp')!.getAttribute('href')).toBe('https://wa.me/34625752354');
  });

  it('«Pide tu clase gratis», «Clase gratis» y la barra llevan al panel de reserva', async () => {
    const fixture = await montar();
    const raiz: HTMLElement = fixture.nativeElement;
    const panel = raiz.querySelector<HTMLElement>('#reserva')!;
    const scroll = spyOn(panel, 'scrollIntoView');
    const botones = Array.from(raiz.querySelectorAll('button')).filter((b) =>
      ['Pide tu clase gratis', 'Clase gratis'].includes(b.textContent?.trim() ?? '')
    );
    // cabecera (barra), cabecera (panel móvil), puerta y barra de reserva
    expect(botones.length).toBe(4);
    expect(botones.filter((b) => b.closest('app-escaparate-cabecera nav.menu')).length).toBe(1);
    expect(botones.filter((b) => b.closest('app-escaparate-cabecera nav.panel')).length).toBe(1);
    expect(botones.filter((b) => b.closest('app-escaparate-puerta')).length).toBe(1);
    expect(botones.filter((b) => b.closest('app-escaparate-barra-reserva')).length).toBe(1);
    botones.forEach((b) => b.click());
    expect(scroll).toHaveBeenCalledTimes(4);
  });

  it('«Probar gratis →» deja la clase elegida en el estado compartido', async () => {
    const fixture = await montar();
    const raiz: HTMLElement = fixture.nativeElement;
    const reserva = fixture.debugElement.injector.get(EscaparateReservaService);
    raiz.querySelector<HTMLElement>('#reserva')!.scrollIntoView = () => undefined;
    raiz.querySelectorAll<HTMLButtonElement>('button.probar')[0].click();
    expect(reserva.clase()).toBe('tkd-inf');
    expect(reserva.quien()).toBe('peque');
  });

  describe('clase elegida desde una página de disciplina (?clase=)', () => {
    async function claseAlLlegar(url: string) {
      const fixture = await montar(false, url);
      return fixture.debugElement.injector.get(EscaparateReservaService);
    }

    it('una clase de la reserva queda elegida', async () => {
      const reserva = await claseAlLlegar('/?clase=pilates#reserva');
      expect(reserva.clase()).toBe('pilates');
      expect(reserva.quien()).toBe('yo');
    });

    it('Taekwondo infantil deja también «Para mi hijo o hija»', async () => {
      const reserva = await claseAlLlegar('/?clase=tkd-inf#reserva');
      expect(reserva.clase()).toBe('tkd-inf');
      expect(reserva.quien()).toBe('peque');
    });

    it('un valor desconocido se ignora', async () => {
      expect((await claseAlLlegar('/?clase=karate#reserva')).clase()).toBe('nose');
    });

    it('sin parámetro sigue en «Aún no lo sé»', async () => {
      expect((await claseAlLlegar('/#reserva')).clase()).toBe('nose');
    });
  });

  describe('llegada a /#reserva desde una página interior', () => {
    async function llegar(url: string) {
      const fixture = await montar();
      const irAReserva = spyOn(fixture.debugElement.injector.get(EscaparateReservaService), 'irAReserva');
      // El desplazamiento corrige en el segundo fotograma: se ejecutan a mano.
      spyOn(window, 'requestAnimationFrame').and.callFake((cb: FrameRequestCallback) => (cb(0), 0));
      const evento = new Scroll(new NavigationEnd(1, url, url), null, null);
      (router.events as unknown as Subject<unknown>).next(evento);
      return irAReserva;
    }

    it('con el fragmento «reserva» lleva al panel de reserva', async () => {
      expect(await llegar('/#reserva')).toHaveBeenCalledTimes(1);
    });

    it('con otro fragmento no hace nada', async () => {
      expect(await llegar('/#otro')).not.toHaveBeenCalled();
    });

    it('sin fragmento no hace nada', async () => {
      expect(await llegar('/')).not.toHaveBeenCalled();
    });
  });

  it('con sesión de gestión va a su panel, igual que la home de hoy', async () => {
    await montar(true);
    expect(navegar).toHaveBeenCalledWith(['/adminpage']);
  });

  it('sin sesión no redirige', async () => {
    await montar(false);
    expect(navegar).not.toHaveBeenCalled();
  });
});
