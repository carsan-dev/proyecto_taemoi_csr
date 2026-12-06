import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { BehaviorSubject, NEVER } from 'rxjs';

import { BotonscrollComponent } from '../../../generales/botonscroll/botonscroll.component';
import { AuthenticationService } from '../../../../servicios/authentication/authentication.service';
import { PermisosSesionService } from '../../../../servicios/authentication/permisos-sesion.service';
import { EstilosPanelService } from '../../../../panel-nuevo/estilos-panel.service';
import { HeaderComponent } from '../header/header.component';
import { SkeletonComponent, rutaSinMarcoGlobal } from './skeleton.component';
import { ponerMetaWebPlantilla } from '../../../../testing/meta-web-plantilla';

@Component({ selector: 'app-header', standalone: true, template: '' })
class HeaderFalsoComponent {}

@Component({ selector: 'app-botonscroll', standalone: true, template: '' })
class BotonscrollFalsoComponent {}

@Component({ standalone: true, template: '' })
class PantallaFalsaComponent {}

/**
 * `data.sinMarcoGlobal`: las pantallas comunes de acceso (login, recuperar, restablecer y crear contraseña, confirmar
 * registro) no pintan la cabecera, el botón de subir ni el pie globales de Moiskimdo; el resto de rutas, sí.
 */
describe('SkeletonComponent · rutas sin el marco global (data.sinMarcoGlobal)', () => {
  let fixture: ComponentFixture<SkeletonComponent>;

  async function montar(ruta: string): Promise<HTMLElement> {
    localStorage.setItem('cookieConsent', 'rejected');
    TestBed.configureTestingModule({
      imports: [SkeletonComponent],
      providers: [
        provideRouter([
          { path: 'login', component: PantallaFalsaComponent, data: { sinMarcoGlobal: true } },
          { path: 'horarios', component: PantallaFalsaComponent },
          // Como el área nueva de usuario: la marca va en la ruta padre y sus hijas no la repiten.
          {
            path: 'area',
            component: PantallaFalsaComponent,
            data: { sinMarcoGlobal: true },
            children: [
              { path: '', pathMatch: 'full', component: PantallaFalsaComponent },
              { path: 'clases', component: PantallaFalsaComponent },
              { path: 'reto', component: PantallaFalsaComponent },
              { path: 'con-marco', component: PantallaFalsaComponent, data: { sinMarcoGlobal: false } },
            ],
          },
          { path: '**', component: PantallaFalsaComponent },
        ]),
        { provide: PermisosSesionService, useValue: { obtener: () => NEVER } },
        { provide: EstilosPanelService, useValue: { cargar: () => Promise.resolve() } },
        {
          provide: AuthenticationService,
          useValue: {
            usuarioLogueadoCambio: new BehaviorSubject(false),
            tieneAccesoAdmin: () => false,
            tieneRolResponsable: () => false,
            esSoloProfesor: () => false,
          },
        },
      ],
    });
    TestBed.overrideComponent(SkeletonComponent, {
      remove: { imports: [HeaderComponent, BotonscrollComponent] },
      add: { imports: [HeaderFalsoComponent, BotonscrollFalsoComponent] },
    });
    await TestBed.inject(Router).navigateByUrl(ruta);
    fixture = TestBed.createComponent(SkeletonComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => localStorage.removeItem('cookieConsent'));

  function marcoGlobal(raiz: HTMLElement) {
    return {
      cabecera: raiz.querySelector('app-header'),
      subir: raiz.querySelector('app-botonscroll'),
      pie: raiz.querySelector('app-footer'),
      contenido: raiz.querySelector('main#content'),
    };
  }

  it('con sinMarcoGlobal: sin cabecera, botón de subir ni pie; el contenido sigue en <main>', async () => {
    const marco = marcoGlobal(await montar('/login'));
    expect(fixture.componentInstance.modo()).toBe('hoy');
    expect(fixture.componentInstance.sinMarcoGlobal()).toBeTrue();
    expect(marco.cabecera).withContext('cabecera').toBeNull();
    expect(marco.subir).withContext('botón de subir').toBeNull();
    expect(marco.pie).withContext('pie').toBeNull();
    expect(marco.contenido).not.toBeNull();
  });

  it('sin sinMarcoGlobal: cabecera, botón de subir y pie de siempre', async () => {
    const marco = marcoGlobal(await montar('/horarios'));
    expect(fixture.componentInstance.sinMarcoGlobal()).toBeFalse();
    expect(marco.cabecera).not.toBeNull();
    expect(marco.subir).not.toBeNull();
    expect(marco.pie).not.toBeNull();
  });

  it('al salir del acceso a otra página vuelven cabecera y pie', async () => {
    await montar('/login');
    await TestBed.inject(Router).navigateByUrl('/horarios');
    fixture.detectChanges();
    const marco = marcoGlobal(fixture.nativeElement as HTMLElement);
    expect(marco.cabecera).not.toBeNull();
    expect(marco.pie).not.toBeNull();
  });

  it('hijas de una ruta padre con la marca (el área nueva): sin cabecera ni pie al navegar entre ellas; al salir, vuelven', async () => {
    await montar('/area');
    const router = TestBed.inject(Router);
    for (const url of ['/area', '/area/clases', '/area/reto', '/area/clases?alumnoId=3', '/area']) {
      await router.navigateByUrl(url);
      fixture.detectChanges();
      const marco = marcoGlobal(fixture.nativeElement as HTMLElement);
      expect(fixture.componentInstance.sinMarcoGlobal()).withContext(url).toBeTrue();
      expect(marco.cabecera).withContext(`${url}: cabecera`).toBeNull();
      expect(marco.pie).withContext(`${url}: pie`).toBeNull();
    }
    await router.navigateByUrl('/horarios');
    fixture.detectChanges();
    expect(marcoGlobal(fixture.nativeElement as HTMLElement).cabecera).not.toBeNull();
  });

  it('carga directa de una hija del área: sin el marco global desde el principio', async () => {
    const marco = marcoGlobal(await montar('/area/reto'));
    expect(fixture.componentInstance.sinMarcoGlobal()).toBeTrue();
    expect(marco.cabecera).toBeNull();
    expect(marco.pie).toBeNull();
  });

  it('la marca más cercana a la hoja manda: una hija que dice false conserva el marco global', async () => {
    const marco = marcoGlobal(await montar('/area/con-marco'));
    expect(fixture.componentInstance.sinMarcoGlobal()).toBeFalse();
    expect(marco.cabecera).not.toBeNull();
  });

  it('rutaSinMarcoGlobal (carga directa, antes de la primera navegación): las cinco pantallas de acceso de app.routes', () => {
    for (const url of ['/login', '/login?modo=registro', '/recuperar-contrasena', '/reset-password?token=x', '/crear-contrasena?token=x', '/registro-confirmar?token=x']) {
      expect(rutaSinMarcoGlobal(url)).withContext(url).toBeTrue();
    }
    // La home y las páginas interiores nuevas de la web también traen su marco: las cubre skeleton.web-plantilla.spec.
    for (const url of ['/login/google', '/elegir-escuela', '/adminpage']) {
      expect(rutaSinMarcoGlobal(url)).withContext(url).toBeFalse();
    }
  });

  it('rutaSinMarcoGlobal: el área nueva de Moiskimdo trae su marco (sus rutas no llevan canMatch; las clásicas, sí)', () => {
    for (const url of ['/userpage', '/userpage?alumnoId=3', '/userpage/clases', '/userpage/examen', '/userpage/documentos', '/userpage/reto', '/userpage/turnos']) {
      expect(rutaSinMarcoGlobal(url)).withContext(url).toBeTrue();
    }
    // Lo que no es una pantalla del área no cuenta (como con las rutas planas de antes).
    for (const url of ['/userpage/no-existe', '/userpage/clases/3']) {
      expect(rutaSinMarcoGlobal(url)).withContext(url).toBeFalse();
    }
    // Si solo hubiera la ruta clásica (con su canMatch), la carga directa pintaría el marco global, como hoy.
    const soloClasica = [{ path: 'userpage', canMatch: [() => true], data: { sinMarcoGlobal: true } }];
    expect(rutaSinMarcoGlobal('/userpage', soloClasica)).toBeFalse();
  });

  it('rutaSinMarcoGlobal con una ruta padre: sus hijas declaradas cuentan solo si el padre lleva la marca y no lleva canMatch', () => {
    const hijas = [{ path: '', pathMatch: 'full' as const, component: PantallaFalsaComponent }, { path: 'clases', component: PantallaFalsaComponent }, { path: 'ficha/:id', component: PantallaFalsaComponent }];
    const padre = [{ path: 'area', data: { sinMarcoGlobal: true }, children: hijas }];
    for (const url of ['/area', '/area/clases', '/area/clases?x=1', '/area/ficha/4']) {
      expect(rutaSinMarcoGlobal(url, padre)).withContext(url).toBeTrue();
    }
    for (const url of ['/area/otra', '/area/clases/2', '/otra/clases']) {
      expect(rutaSinMarcoGlobal(url, padre)).withContext(url).toBeFalse();
    }
    expect(rutaSinMarcoGlobal('/area/clases', [{ ...padre[0], canMatch: [() => true] }])).toBeFalse();
    expect(rutaSinMarcoGlobal('/area/clases', [{ ...padre[0], data: {} }])).toBeFalse();
    // Hijas perezosas (loadChildren) no se miran: no se conocen sin descargarlas.
    expect(rutaSinMarcoGlobal('/area/clases', [{ path: 'area', data: { sinMarcoGlobal: true }, loadChildren: () => Promise.resolve(hijas) }])).toBeFalse();
  });

  describe('área de usuario con la meta de la web por plantilla (Sierra Sur)', () => {
    let quitarMeta: (() => void) | null = null;
    afterEach(() => {
      quitarMeta?.();
      quitarMeta = null;
    });

    it('con la meta, /userpage nunca pierde el marco global aunque la ruta lo pida', async () => {
      quitarMeta = ponerMetaWebPlantilla();
      localStorage.setItem('cookieConsent', 'rejected');
      TestBed.configureTestingModule({
        imports: [SkeletonComponent],
        providers: [
          provideRouter([{ path: 'userpage', component: PantallaFalsaComponent, data: { sinMarcoGlobal: true } }]),
          { provide: PermisosSesionService, useValue: { obtener: () => NEVER } },
          { provide: EstilosPanelService, useValue: { cargar: () => Promise.resolve() } },
          {
            provide: AuthenticationService,
            useValue: {
              usuarioLogueadoCambio: new BehaviorSubject(false),
              tieneAccesoAdmin: () => false,
              tieneRolResponsable: () => false,
              esSoloProfesor: () => false,
            },
          },
        ],
      });
      TestBed.overrideComponent(SkeletonComponent, {
        remove: { imports: [HeaderComponent, BotonscrollComponent] },
        add: { imports: [HeaderFalsoComponent, BotonscrollFalsoComponent] },
      });
      await TestBed.inject(Router).navigateByUrl('/userpage');
      const f = TestBed.createComponent(SkeletonComponent);
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
      expect(f.componentInstance.sinMarcoGlobal()).toBeFalse();
    });

    it('con la meta, tampoco en las hijas de una ruta padre con la marca', async () => {
      quitarMeta = ponerMetaWebPlantilla();
      localStorage.setItem('cookieConsent', 'rejected');
      TestBed.configureTestingModule({
        imports: [SkeletonComponent],
        providers: [
          provideRouter([
            {
              path: 'userpage',
              component: PantallaFalsaComponent,
              data: { sinMarcoGlobal: true },
              children: [
                { path: '', pathMatch: 'full', component: PantallaFalsaComponent },
                { path: 'reto', component: PantallaFalsaComponent },
              ],
            },
          ]),
          { provide: PermisosSesionService, useValue: { obtener: () => NEVER } },
          { provide: EstilosPanelService, useValue: { cargar: () => Promise.resolve() } },
          {
            provide: AuthenticationService,
            useValue: {
              usuarioLogueadoCambio: new BehaviorSubject(false),
              tieneAccesoAdmin: () => false,
              tieneRolResponsable: () => false,
              esSoloProfesor: () => false,
            },
          },
        ],
      });
      TestBed.overrideComponent(SkeletonComponent, {
        remove: { imports: [HeaderComponent, BotonscrollComponent] },
        add: { imports: [HeaderFalsoComponent, BotonscrollFalsoComponent] },
      });
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/userpage');
      const f = TestBed.createComponent(SkeletonComponent);
      f.detectChanges();
      await f.whenStable();
      await router.navigateByUrl('/userpage/reto');
      f.detectChanges();
      expect(f.componentInstance.sinMarcoGlobal()).toBeFalse();
      localStorage.removeItem('cookieConsent');
    });
  });
});
