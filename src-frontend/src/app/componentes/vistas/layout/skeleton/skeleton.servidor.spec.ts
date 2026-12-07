import { Component, PLATFORM_ID } from '@angular/core';
import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { BotonscrollComponent } from '../../../generales/botonscroll/botonscroll.component';
import { AuthenticationService } from '../../../../servicios/authentication/authentication.service';
import { PermisosSesion, PermisosSesionService } from '../../../../servicios/authentication/permisos-sesion.service';
import { EstilosPanelService } from '../../../../panel-nuevo/estilos-panel.service';
import { HeaderComponent } from '../header/header.component';
import { SkeletonComponent } from './skeleton.component';
import { itSinReloj } from '../../../../testing/reloj-prueba';

@Component({ selector: 'app-header', standalone: true, template: '' })
class HeaderFalsoComponent {}

@Component({ selector: 'app-botonscroll', standalone: true, template: '' })
class BotonscrollFalsoComponent {}

@Component({ standalone: true, template: '' })
class PantallaFalsaComponent {}

const PERMISOS: PermisosSesion = {
  roles: ['PROPIETARIO'],
  esAdminPlataforma: false,
  sedes: [],
  variasSedes: false,
  tieneGrupos: false,
  capacidades: [],
};

/**
 * Prerender de las páginas públicas (outputMode static): en el servidor no hay almacenamiento ni consentimiento que
 * leer, así que el aviso de cookies y la analítica se quedan para el navegador. Si no, el aviso quedaría dentro del
 * HTML y quien ya eligió lo vería un instante hasta que arranca la app.
 */
describe('SkeletonComponent · en el servidor (prerender) y en el navegador', () => {
  const global = globalThis as any;
  let gtagAnterior: unknown;
  let consentimientoAnterior: string | null;

  async function montar(plataforma: 'server' | 'browser', ruta: string) {
    TestBed.configureTestingModule({
      imports: [SkeletonComponent],
      providers: [
        { provide: PLATFORM_ID, useValue: plataforma },
        provideRouter([{ path: '**', component: PantallaFalsaComponent }]),
        { provide: PermisosSesionService, useValue: { obtener: () => of(PERMISOS) } },
        { provide: EstilosPanelService, useValue: { cargar: () => Promise.resolve() } },
        {
          provide: AuthenticationService,
          useValue: {
            usuarioLogueadoCambio: new BehaviorSubject<boolean>(false),
            tieneAccesoAdmin: () => false,
            tieneRolResponsable: () => false,
            esSoloProfesor: () => false,
          },
        },
      ],
      deferBlockBehavior: DeferBlockBehavior.Manual,
    });
    TestBed.overrideComponent(SkeletonComponent, {
      remove: { imports: [HeaderComponent, BotonscrollComponent] },
      add: { imports: [HeaderFalsoComponent, BotonscrollFalsoComponent] },
    });
    const cargarScript = spyOn(SkeletonComponent.prototype as any, 'cargarScript');
    const leerAlmacen = spyOn(Storage.prototype, 'getItem').and.callThrough();
    await TestBed.inject(Router).navigateByUrl(ruta);
    const fixture = TestBed.createComponent(SkeletonComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return {
      raiz: fixture.nativeElement as HTMLElement,
      componente: fixture.componentInstance,
      cargarScript,
      leyoConsentimiento: () => leerAlmacen.calls.allArgs().some(([clave]) => clave === 'cookieConsent'),
    };
  }

  beforeEach(() => {
    gtagAnterior = global.gtag;
    global.gtag = jasmine.createSpy('gtag');
    consentimientoAnterior = localStorage.getItem('cookieConsent');
  });

  afterEach(() => {
    global.gtag = gtagAnterior;
    delete global['ga-disable-G-R3H7GC1T4X'];
    if (consentimientoAnterior === null) {
      localStorage.removeItem('cookieConsent');
    } else {
      localStorage.setItem('cookieConsent', consentimientoAnterior);
    }
  });

  for (const ruta of ['/', '/horarios', '/taekwondo']) {
    itSinReloj(`servidor, ${ruta}: sin aviso de cookies en el HTML, sin leer el consentimiento y sin analítica`, async () => {
      localStorage.removeItem('cookieConsent');
      const { raiz, componente, cargarScript, leyoConsentimiento } = await montar('server', ruta);
      expect(componente.showCookieBanner).toBeFalse();
      expect(raiz.querySelector('#cookie-consent')).withContext('ningún aviso').toBeNull();
      expect(leyoConsentimiento()).withContext('no lee localStorage').toBeFalse();
      expect(global.gtag).not.toHaveBeenCalled();
      expect(cargarScript).not.toHaveBeenCalled();
    });
  }

  itSinReloj('servidor: aunque haya una decisión guardada, ni se aplica ni carga gtag.js', async () => {
    localStorage.setItem('cookieConsent', 'accepted');
    const { cargarScript } = await montar('server', '/horarios');
    expect(cargarScript).not.toHaveBeenCalled();
    expect(global.gtag).not.toHaveBeenCalled();
  });

  itSinReloj('navegador, /horarios: sin decisión guardada, el aviso sale como siempre', async () => {
    localStorage.removeItem('cookieConsent');
    const { raiz, componente, leyoConsentimiento } = await montar('browser', '/horarios');
    expect(componente.showCookieBanner).toBeTrue();
    expect(raiz.querySelector('app-escaparate-aviso-cookies #cookie-consent')).not.toBeNull();
    expect(leyoConsentimiento()).toBeTrue();
  });

  itSinReloj('navegador, /horarios: con la decisión «accepted» guardada, sin aviso y con analítica', async () => {
    localStorage.setItem('cookieConsent', 'accepted');
    const { raiz, cargarScript } = await montar('browser', '/horarios');
    expect(raiz.querySelector('#cookie-consent')).toBeNull();
    expect(cargarScript).toHaveBeenCalled();
  });
});
