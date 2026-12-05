import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { BehaviorSubject, of } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { AuthenticationService } from '../../../../servicios/authentication/authentication.service';
import { Capacidad, PermisosSesionService } from '../../../../servicios/authentication/permisos-sesion.service';
import { AvisoCookiesService } from '../../../../servicios/generales/aviso-cookies.service';
import { NavegacionPreviaService, PaginaVisitada } from '../../../../servicios/generales/navegacion-previa.service';
import { CLASE_WEB } from '../../escaparate-moiskimdo/marca-web';
import { AreaService, VistaPreviaArea } from '../comun/area.service';
import { AreaMoiskimdoComponent, esPaginaDelPanel, seccionDeUrl } from './area-moiskimdo.component';

@Component({ standalone: true, template: '<h1 tabindex="-1">Pantalla</h1>' })
class PantallaFalsaComponent {}

describe('AreaMoiskimdoComponent (marco del área de familias)', () => {
  let roles: BehaviorSubject<string[]>;
  let capacidades: Capacidad[];
  let logueado: BehaviorSubject<boolean>;
  let auth: Record<string, jasmine.Spy | unknown>;
  let reabrir: jasmine.Spy;
  let nombreCuenta: ReturnType<typeof signal<string | null>>;
  let consulta: ReturnType<typeof signal<{ alumnoId?: number }>>;
  let vistaPrevia: ReturnType<typeof signal<VistaPreviaArea | null>>;
  let anterior: PaginaVisitada | null;

  // Como en app.routes: una ruta padre con el marco y las pantallas como hijas.
  const area = {
    path: 'userpage',
    component: AreaMoiskimdoComponent,
    children: [
      { path: '', pathMatch: 'full' as const, component: PantallaFalsaComponent },
      ...['clases', 'examen', 'documentos', 'reto'].map((path) => ({ path, component: PantallaFalsaComponent })),
    ],
  };

  beforeEach(() => {
    roles = new BehaviorSubject<string[]>(['ROLE_USER']);
    capacidades = [];
    logueado = new BehaviorSubject(true);
    reabrir = jasmine.createSpy('reabrir');
    nombreCuenta = signal<string | null>(null);
    consulta = signal<{ alumnoId?: number }>({});
    vistaPrevia = signal<VistaPreviaArea | null>(null);
    anterior = null;
    auth = {
      getRoles: () => roles,
      tieneAccesoAdmin: (r: string[]) => r.includes('ROLE_ADMIN') || r.includes('ROLE_MANAGER'),
      tieneAccesoDual: (r: string[], c: readonly Capacidad[]) =>
        ((r.includes('ROLE_ADMIN') || r.includes('ROLE_MANAGER')) && r.includes('ROLE_USER')) || c.includes('ELEGIR_VISTA'),
      tieneRolProfesor: (r: string[]) => r.includes('ROLE_PROFESOR'),
      marcarVistaPreferidaSegunRuta: jasmine.createSpy('marcarVistaPreferidaSegunRuta'),
      guardarVistaPreferida: jasmine.createSpy('guardarVistaPreferida'),
      logout: jasmine.createSpy('logout').and.callFake(() => logueado.next(false)),
      usuarioLogueadoCambio: logueado,
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([area, { path: '**', component: PantallaFalsaComponent }]),
        { provide: AuthenticationService, useValue: auth },
        { provide: PermisosSesionService, useValue: { capacidades: () => of(capacidades) } },
        { provide: AvisoCookiesService, useValue: { reabrir } },
        { provide: NavegacionPreviaService, useValue: { get anterior() { return anterior; } } },
      ],
    });
    TestBed.overrideComponent(AreaMoiskimdoComponent, {
      set: { providers: [{ provide: AreaService, useValue: { nombreCuenta, consulta, vistaPrevia } }] },
    });
  });

  afterEach(() => document.body.classList.remove(CLASE_WEB));

  async function abrir(url: string): Promise<{ harness: RouterTestingHarness; raiz: HTMLElement }> {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    harness.fixture.detectChanges();
    return { harness, raiz: harness.fixture.nativeElement as HTMLElement };
  }

  const textos = (raiz: HTMLElement, selector: string) =>
    Array.from(raiz.querySelectorAll(selector)).map((n) => n.textContent?.replace(/\s+/g, ' ').trim());

  function abrirMenu(raiz: HTMLElement, harness: RouterTestingHarness): void {
    raiz.querySelector<HTMLButtonElement>('.boton-cuenta')!.click();
    harness.fixture.detectChanges();
  }

  it('cabecera con el escudo y «Moi\'s Kim Do» hacia la web pública; marca el body como página de la web', async () => {
    const { raiz } = await abrir('/userpage');
    const marca = raiz.querySelector<HTMLAnchorElement>('a.marca')!;
    expect(marca.textContent?.trim()).toBe("Moi's Kim Do");
    expect(marca.getAttribute('href')).toBe('/');
    expect(marca.querySelector('img.escudo')?.getAttribute('width')).toBe('40');
    expect(document.body.classList.contains(CLASE_WEB)).toBeTrue();
    expect(auth['marcarVistaPreferidaSegunRuta']).toHaveBeenCalledWith('/userpage');
  });

  it('el botón «Cuenta» sin nombre (la API aún no lo da) y con nombre si llega', async () => {
    const { raiz, harness } = await abrir('/userpage');
    const boton = raiz.querySelector<HTMLButtonElement>('.boton-cuenta')!;
    expect(boton.textContent?.trim()).toBe('Cuenta');
    expect(boton.getAttribute('aria-label')).toBe('Cuenta');
    nombreCuenta.set('Marta');
    harness.fixture.detectChanges();
    expect(boton.textContent?.trim()).toBe('Marta');
    expect(boton.getAttribute('aria-label')).toBe('Cuenta de Marta');
  });

  it('familia: el menú abre con «Volver a la web» y «Cerrar sesión»; Escape lo cierra y devuelve el foco', async () => {
    const { raiz, harness } = await abrir('/userpage');
    const boton = raiz.querySelector<HTMLButtonElement>('.boton-cuenta')!;
    const menu = raiz.querySelector<HTMLElement>('#menu-cuenta')!;
    expect(menu.hidden).toBeTrue();
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    abrirMenu(raiz, harness);
    expect(menu.hidden).toBeFalse();
    expect(boton.getAttribute('aria-expanded')).toBe('true');
    expect(textos(raiz, '#menu-cuenta li')).toEqual(['Volver a la web', 'Cerrar sesión']);
    menu.querySelector<HTMLElement>('a')!.focus();
    raiz.querySelector('.cabecera')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    harness.fixture.detectChanges();
    expect(menu.hidden).toBeTrue();
    expect(document.activeElement).toBe(boton);
  });

  it('un clic fuera del menú lo cierra; dentro, no', async () => {
    const { raiz, harness } = await abrir('/userpage');
    abrirMenu(raiz, harness);
    raiz.querySelector<HTMLElement>('#menu-cuenta')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    harness.fixture.detectChanges();
    expect(raiz.querySelector<HTMLElement>('#menu-cuenta')!.hidden).toBeFalse();
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    harness.fixture.detectChanges();
    expect(raiz.querySelector<HTMLElement>('#menu-cuenta')!.hidden).toBeTrue();
  });

  it('adulto profesor (sin acceso dual): «Mis grupos» y «Mi caja» en su grupo', async () => {
    roles.next(['ROLE_USER', 'ROLE_PROFESOR']);
    capacidades = ['MIS_GRUPOS'];
    const { raiz, harness } = await abrir('/userpage');
    abrirMenu(raiz, harness);
    expect(textos(raiz, '#menu-cuenta li')).toEqual(['Volver a la web', 'Mis grupos', 'Mi caja', 'Cerrar sesión']);
    expect(raiz.querySelectorAll('#menu-cuenta li.separa').length).toBe(2);
  });

  it('profesor + familia con ELEGIR_VISTA: «Cambiar a profesor» lleva a Mis grupos y recuerda la vista', async () => {
    roles.next(['ROLE_USER', 'ROLE_PROFESOR']);
    capacidades = ['MIS_GRUPOS', 'ELEGIR_VISTA'];
    const { raiz, harness } = await abrir('/userpage');
    abrirMenu(raiz, harness);
    expect(textos(raiz, '#menu-cuenta li')).toEqual(['Volver a la web', 'Mi caja', 'Cambiar a profesor', 'Cerrar sesión']);
    const router = TestBed.inject(Router);
    const navegar = spyOn(router, 'navigate').and.resolveTo(true);
    Array.from(raiz.querySelectorAll<HTMLButtonElement>('#menu-cuenta button')).find((b) => b.textContent?.includes('Cambiar'))!.click();
    expect(auth['guardarVistaPreferida']).toHaveBeenCalledWith('admin');
    expect(navegar).toHaveBeenCalledWith(['/mis-grupos']);
  });

  it('gestión + familia: «Cambiar a admin» lleva al panel', async () => {
    roles.next(['ROLE_USER', 'ROLE_ADMIN']);
    const { raiz, harness } = await abrir('/userpage');
    abrirMenu(raiz, harness);
    expect(textos(raiz, '#menu-cuenta li')).toEqual(['Volver a la web', 'Cambiar a admin', 'Cerrar sesión']);
  });

  it('«Cerrar sesión» sale a la web pública sin aviso emergente', async () => {
    const { raiz, harness } = await abrir('/userpage');
    abrirMenu(raiz, harness);
    const navegar = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    Array.from(raiz.querySelectorAll<HTMLButtonElement>('#menu-cuenta button')).find((b) => b.textContent?.includes('Cerrar sesión'))!.click();
    expect(auth['logout']).toHaveBeenCalled();
    expect(navegar).toHaveBeenCalledWith(['/']);
    expect(document.querySelector('.swal2-container')).toBeNull();
  });

  it('navegación del área: cuatro pestañas con la actual marcada; el reto marca Inicio', async () => {
    const { raiz, harness } = await abrir('/userpage/clases');
    expect(raiz.querySelector('nav.nav-area')?.getAttribute('aria-label')).toBe('Tu área');
    expect(textos(raiz, '.nav-area a')).toEqual(['Inicio', 'Clases', 'Examen', 'Documentos']);
    expect(textos(raiz, '.nav-area a[aria-current="page"]')).toEqual(['Clases']);
    await harness.navigateByUrl('/userpage/reto');
    harness.fixture.detectChanges();
    expect(textos(harness.fixture.nativeElement, '.nav-area a[aria-current="page"]')).toEqual(['Inicio']);
  });

  it('los enlaces de la navegación llevan la persona elegida', async () => {
    consulta.set({ alumnoId: 7 });
    const { raiz } = await abrir('/userpage');
    expect(raiz.querySelector('.nav-area a[href^="/userpage/examen"]')?.getAttribute('href')).toBe('/userpage/examen?alumnoId=7');
  });

  it('al llegar desde otra pantalla el foco va al h1; en la carga directa, no', async () => {
    const { harness } = await abrir('/userpage');
    expect(document.activeElement?.tagName).not.toBe('H1');
    await harness.navigateByUrl('/userpage/documentos');
    harness.fixture.detectChanges();
    await harness.fixture.whenStable();
    const h1 = (harness.fixture.nativeElement as HTMLElement).querySelector('.pantalla h1');
    expect(document.activeElement).toBe(h1);
  });

  it('con el marco vivo: cada cambio de pantalla lleva el foco al h1 nuevo; cambiar solo de persona, no', async () => {
    const { harness } = await abrir('/userpage');
    const marco = harness.fixture.debugElement.query(By.directive(AreaMoiskimdoComponent)).componentInstance;
    for (const url of ['/userpage/clases', '/userpage/reto', '/userpage']) {
      (document.activeElement as HTMLElement | null)?.blur();
      await harness.navigateByUrl(url);
      harness.fixture.detectChanges();
      await harness.fixture.whenStable();
      const raiz = harness.fixture.nativeElement as HTMLElement;
      expect(document.activeElement).withContext(url).toBe(raiz.querySelector('.pantalla h1'));
      expect(harness.fixture.debugElement.query(By.directive(AreaMoiskimdoComponent)).componentInstance).withContext(url).toBe(marco);
    }
    const boton = (harness.fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.boton-cuenta')!;
    boton.focus();
    await harness.navigateByUrl('/userpage?alumnoId=7');
    harness.fixture.detectChanges();
    await harness.fixture.whenStable();
    expect(document.activeElement).toBe(boton);
  });

  it('pie corto: escudo de 56 px, dirección, legales y «Configurar cookies» reabre el aviso', async () => {
    const { raiz } = await abrir('/userpage');
    expect(raiz.querySelector('.pie .firma')?.textContent?.trim()).toBe("Moi's Kim Do");
    expect(raiz.querySelector('.pie .firma img')?.getAttribute('width')).toBe('56');
    expect(raiz.querySelector('.pie .direccion')?.textContent).toContain('41806 Umbrete, Sevilla');
    expect(textos(raiz, '.pie li')).toEqual(['Privacidad', 'Cookies', 'Aviso legal', 'Configurar cookies']);
    raiz.querySelector<HTMLButtonElement>('.pie .enlace')!.click();
    expect(reabrir).toHaveBeenCalled();
  });

  /** Lo que reserva el boceto 1 (`html { scroll-padding-top }`): 76 px y, desde 960 px, 132 px. */
  const base = () => (window.matchMedia('(min-width: 960px)').matches ? 132 : 76);
  const dosFotogramas = () =>
    new Promise<void>((listo) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(listo))));

  it('scroll-padding-top del documento como el boceto 1 mientras el área está abierta; al salir, se quita', async () => {
    const { harness } = await abrir('/userpage');
    await dosFotogramas();
    expect(document.documentElement.style.scrollPaddingTop).toBe(`${base()}px`);
    await harness.navigateByUrl('/fuera');
    expect(document.documentElement.style.scrollPaddingTop).toBe('');
  });

  describe('franja de vista previa del panel', () => {
    const previa: VistaPreviaArea = { alumnoId: 99, nombreCompleto: 'Hugo Ruiz Gómez' };

    it('fuera de la vista previa no hay franja', async () => {
      const { raiz } = await abrir('/userpage');
      expect(raiz.querySelector('.franja-previa')).toBeNull();
    });

    it('en la vista previa: región «Vista previa» encima de la cabecera, con el texto exacto y «Volver al panel»', async () => {
      roles.next(['ROLE_ADMIN']);
      vistaPrevia.set(previa);
      consulta.set({ alumnoId: 99 });
      const { raiz } = await abrir('/userpage?alumnoId=99');
      const franja = raiz.querySelector<HTMLElement>('section.franja-previa')!;
      expect(franja).not.toBeNull();
      expect(franja.getAttribute('aria-label')).toBe('Vista previa');
      expect(franja.compareDocumentPosition(raiz.querySelector('.cabecera')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(franja.querySelector('.texto-previa')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'Vista previa. Así ve su área Hugo Ruiz Gómez.'
      );
      expect(franja.querySelector('strong')?.textContent).toBe('Vista previa.');
      expect(franja.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
      const volver = franja.querySelector<HTMLAnchorElement>('a.volver-panel')!;
      expect(volver.textContent?.trim()).toBe('Volver al panel');
      // Sin página previa del panel: el destino del panel de la cuenta.
      expect(volver.getAttribute('href')).toBe('/adminpage');
      volver.click();
      expect(auth['guardarVistaPreferida']).toHaveBeenCalledWith('admin');
    });

    it('«Volver al panel» vuelve a la pantalla del panel desde la que se abrió', async () => {
      roles.next(['ROLE_ADMIN']);
      vistaPrevia.set(previa);
      anterior = { url: '/alumnos/99?pestana=datos', privada: true };
      const { raiz, harness } = await abrir('/userpage?alumnoId=99');
      expect(raiz.querySelector('a.volver-panel')?.getAttribute('href')).toBe('/alumnos/99?pestana=datos');
      // Al cambiar de pestaña se conserva el origen.
      anterior = { url: '/userpage?alumnoId=99', privada: true };
      await harness.navigateByUrl('/userpage/clases?alumnoId=99');
      harness.fixture.detectChanges();
      expect(raiz.querySelector('a.volver-panel')?.getAttribute('href')).toBe('/alumnos/99?pestana=datos');
    });

    it('la franja sigue en todas las pestañas y la navegación conserva el alumnoId', async () => {
      roles.next(['ROLE_ADMIN']);
      vistaPrevia.set(previa);
      consulta.set({ alumnoId: 99 });
      const { raiz, harness } = await abrir('/userpage/clases?alumnoId=99');
      for (const url of ['/userpage/examen?alumnoId=99', '/userpage/documentos?alumnoId=99', '/userpage/reto?alumnoId=99']) {
        await harness.navigateByUrl(url);
        harness.fixture.detectChanges();
        expect(raiz.querySelector('.franja-previa')).withContext(url).not.toBeNull();
      }
      const enlaces = Array.from(raiz.querySelectorAll<HTMLAnchorElement>('.nav-area a')).map((a) => a.getAttribute('href'));
      expect(enlaces).toEqual([
        '/userpage?alumnoId=99',
        '/userpage/clases?alumnoId=99',
        '/userpage/examen?alumnoId=99',
        '/userpage/documentos?alumnoId=99',
      ]);
    });

    it('el scroll-padding-top del documento suma el alto de la franja', async () => {
      roles.next(['ROLE_ADMIN']);
      vistaPrevia.set(previa);
      const { raiz } = await abrir('/userpage?alumnoId=99');
      await dosFotogramas();
      const alto = raiz.querySelector<HTMLElement>('.franja-previa')!.getBoundingClientRect().height;
      expect(alto).toBeGreaterThan(0);
      expect(document.documentElement.style.scrollPaddingTop).toBe(`${Math.round(base() + alto)}px`);
    });

    it('esPaginaDelPanel: privada y fuera del área', () => {
      expect(esPaginaDelPanel({ url: '/adminpage', privada: true })).toBeTrue();
      expect(esPaginaDelPanel({ url: '/userpage/clases', privada: true })).toBeFalse();
      expect(esPaginaDelPanel({ url: '/', privada: false })).toBeFalse();
      expect(esPaginaDelPanel(null)).toBeFalse();
    });
  });

  it('seccionDeUrl: cada pestaña por su ruta, con o sin consulta; el reto y lo demás, Inicio', () => {
    expect(seccionDeUrl('/userpage')).toBe('inicio');
    expect(seccionDeUrl('/userpage/clases?alumnoId=3')).toBe('clases');
    expect(seccionDeUrl('/userpage/examen')).toBe('examen');
    expect(seccionDeUrl('/userpage/documentos#x')).toBe('documentos');
    expect(seccionDeUrl('/userpage/reto')).toBe('inicio');
  });
});

/**
 * El marco es la ruta padre de las pantallas: al cambiar de pestaña no se vuelve a crear, ni su `AreaService` (las
 * personas no se vuelven a pedir y la caché sigue). Al salir del área, los dos se destruyen (cerrar sesión o cambiar de
 * escuela salen del área).
 */
describe('AreaMoiskimdoComponent · un marco y un AreaService vivos mientras se navega por el área', () => {
  const api = environment.apiUrl;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          {
            path: 'userpage',
            component: AreaMoiskimdoComponent,
            children: [
              { path: '', pathMatch: 'full', component: PantallaFalsaComponent },
              ...['clases', 'examen', 'documentos', 'reto'].map((path) => ({ path, component: PantallaFalsaComponent })),
            ],
          },
          { path: 'fuera', component: PantallaFalsaComponent },
        ]),
        {
          provide: AuthenticationService,
          useValue: {
            getRoles: () => of(['ROLE_USER']),
            tieneAccesoAdmin: () => false,
            tieneAccesoDual: () => false,
            tieneRolProfesor: () => false,
            marcarVistaPreferidaSegunRuta: () => undefined,
            usuarioLogueadoCambio: of(true),
            emailCambio: of('m@x.es'),
          },
        },
        { provide: PermisosSesionService, useValue: { capacidades: () => of([]) } },
        { provide: AvisoCookiesService, useValue: { reabrir: () => undefined } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    document.body.classList.remove(CLASE_WEB);
  });

  const marcoDe = (harness: RouterTestingHarness) => harness.fixture.debugElement.query(By.directive(AreaMoiskimdoComponent));
  const servicioDe = (harness: RouterTestingHarness) => marcoDe(harness).injector.get(AreaService);

  it('de Inicio a Clases, Reto y Documentos: el mismo marco, el mismo AreaService y las personas una sola vez', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/userpage');
    http.expectOne(`${api}/auth/user`).flush({ id: 1, email: 'm@x.es', nombreCorto: 'Marta' });
    http.expectOne(`${api}/auth/user/alumnos`).flush([{ id: 3, nombre: 'Lucía' }, { id: 7, nombre: 'Hugo' }]);
    const marco = marcoDe(harness).componentInstance;
    const servicio = servicioDe(harness);
    servicio.elegir(7);
    await harness.fixture.whenStable();
    for (const url of ['/userpage/clases?alumnoId=7', '/userpage/reto?alumnoId=7', '/userpage/documentos?alumnoId=7']) {
      await harness.navigateByUrl(url);
      expect(marcoDe(harness).componentInstance).withContext(url).toBe(marco);
      expect(servicioDe(harness)).withContext(url).toBe(servicio);
    }
    http.expectNone(`${api}/auth/user/alumnos`);
    expect(servicio.elegida()?.id).toBe(7);
    expect(servicio.nombreCuenta()).toBe('Marta');
  });

  it('elegir persona en una pantalla hija se queda en esa pantalla con su alumnoId', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/userpage/clases');
    http.expectOne(`${api}/auth/user`).flush({});
    http.expectOne(`${api}/auth/user/alumnos`).flush([{ id: 3, nombre: 'Lucía' }, { id: 7, nombre: 'Hugo' }]);
    servicioDe(harness).elegir(7);
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/userpage/clases?alumnoId=7');
  });

  it('al salir del área el AreaService se destruye: corta lo pendiente y al volver pide todo de nuevo', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/userpage');
    http.expectOne(`${api}/auth/user`).flush({});
    const personas = http.expectOne(`${api}/auth/user/alumnos`);
    const servicio = servicioDe(harness);
    await harness.navigateByUrl('/fuera');
    expect(personas.cancelled).toBeTrue();
    expect(marcoDe(harness)).toBeNull();
    await harness.navigateByUrl('/userpage');
    http.expectOne(`${api}/auth/user`).flush({});
    http.expectOne(`${api}/auth/user/alumnos`).flush([]);
    expect(servicioDe(harness)).not.toBe(servicio);
  });
});
