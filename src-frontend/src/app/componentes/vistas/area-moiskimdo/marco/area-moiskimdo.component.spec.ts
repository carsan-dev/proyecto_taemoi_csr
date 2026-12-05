import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BehaviorSubject, of } from 'rxjs';

import { AuthenticationService } from '../../../../servicios/authentication/authentication.service';
import { Capacidad, PermisosSesionService } from '../../../../servicios/authentication/permisos-sesion.service';
import { AvisoCookiesService } from '../../../../servicios/generales/aviso-cookies.service';
import { CLASE_WEB } from '../../escaparate-moiskimdo/marca-web';
import { AreaService } from '../comun/area.service';
import { AreaMoiskimdoComponent, seccionDeUrl } from './area-moiskimdo.component';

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

  const conMarco = (path: string) => ({ path, component: AreaMoiskimdoComponent, children: [{ path: '', component: PantallaFalsaComponent }] });

  beforeEach(() => {
    roles = new BehaviorSubject<string[]>(['ROLE_USER']);
    capacidades = [];
    logueado = new BehaviorSubject(true);
    reabrir = jasmine.createSpy('reabrir');
    nombreCuenta = signal<string | null>(null);
    consulta = signal<{ alumnoId?: number }>({});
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
        provideRouter([
          conMarco('userpage'),
          conMarco('userpage/clases'),
          conMarco('userpage/examen'),
          conMarco('userpage/documentos'),
          conMarco('userpage/reto'),
          { path: '**', component: PantallaFalsaComponent },
        ]),
        { provide: AuthenticationService, useValue: auth },
        { provide: PermisosSesionService, useValue: { capacidades: () => of(capacidades) } },
        { provide: AvisoCookiesService, useValue: { reabrir } },
      ],
    });
    TestBed.overrideComponent(AreaMoiskimdoComponent, {
      set: { providers: [{ provide: AreaService, useValue: { nombreCuenta, consulta } }] },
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

  it('pie corto: escudo de 56 px, dirección, legales y «Configurar cookies» reabre el aviso', async () => {
    const { raiz } = await abrir('/userpage');
    expect(raiz.querySelector('.pie .firma')?.textContent?.trim()).toBe("Moi's Kim Do");
    expect(raiz.querySelector('.pie .firma img')?.getAttribute('width')).toBe('56');
    expect(raiz.querySelector('.pie .direccion')?.textContent).toContain('41806 Umbrete, Sevilla');
    expect(textos(raiz, '.pie li')).toEqual(['Privacidad', 'Cookies', 'Aviso legal', 'Configurar cookies']);
    raiz.querySelector<HTMLButtonElement>('.pie .enlace')!.click();
    expect(reabrir).toHaveBeenCalled();
  });

  it('seccionDeUrl: cada pestaña por su ruta, con o sin consulta; el reto y lo demás, Inicio', () => {
    expect(seccionDeUrl('/userpage')).toBe('inicio');
    expect(seccionDeUrl('/userpage/clases?alumnoId=3')).toBe('clases');
    expect(seccionDeUrl('/userpage/examen')).toBe('examen');
    expect(seccionDeUrl('/userpage/documentos#x')).toBe('documentos');
    expect(seccionDeUrl('/userpage/reto')).toBe('inicio');
  });
});
