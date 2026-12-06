import { Component } from '@angular/core';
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
 * Boceto «fase2-bloque4», «Aviso de cookies»: en la web de Moiskimdo (también el acceso y el área de usuarios) el aviso
 * nuevo; en el panel de gestión, el de siempre. La lógica del consentimiento no cambia.
 */
describe('SkeletonComponent · aviso de cookies nuevo en la web de Moiskimdo', () => {
  let consentimientoAnterior: string | null;

  async function montar(ruta: string): Promise<{ raiz: HTMLElement; detectar: () => void }> {
    TestBed.configureTestingModule({
      imports: [SkeletonComponent],
      providers: [
        provideRouter([{ path: '**', component: PantallaFalsaComponent }]),
        { provide: PermisosSesionService, useValue: { obtener: () => of(PERMISOS) } },
        { provide: EstilosPanelService, useValue: { cargar: () => Promise.resolve() } },
        {
          provide: AuthenticationService,
          useValue: {
            usuarioLogueadoCambio: new BehaviorSubject<boolean>(true),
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
    spyOn(SkeletonComponent.prototype as any, 'cargarScript');
    await TestBed.inject(Router).navigateByUrl(ruta);
    const fixture = TestBed.createComponent(SkeletonComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { raiz: fixture.nativeElement as HTMLElement, detectar: () => fixture.detectChanges() };
  }

  const global = globalThis as any;
  let gtagAnterior: unknown;

  beforeEach(() => {
    gtagAnterior = global.gtag;
    global.gtag = jasmine.createSpy('gtag');
    consentimientoAnterior = localStorage.getItem('cookieConsent');
    localStorage.removeItem('cookieConsent');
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

  for (const ruta of ['/horarios', '/login', '/userpage']) {
    itSinReloj(`${ruta}: la nota de papel, una región que no atrapa el foco`, async () => {
      const { raiz } = await montar(ruta);
      const aviso = raiz.querySelector('app-escaparate-aviso-cookies #cookie-consent')!;
      expect(aviso).withContext('aviso nuevo').not.toBeNull();
      expect(aviso.getAttribute('role')).toBe('region');
      expect(raiz.querySelector('.cookie-consent')).withContext('sin el aviso de siempre').toBeNull();
    });
  }

  itSinReloj('rechazar en el aviso nuevo guarda la decisión de siempre y lo cierra', async () => {
    const { raiz, detectar } = await montar('/horarios');
    raiz.querySelector<HTMLButtonElement>('#cookie-consent-reject')!.click();
    detectar();
    expect(localStorage.getItem('cookieConsent')).toBe('rejected');
    expect(raiz.querySelector('#cookie-consent')).toBeNull();
  });

  itSinReloj('aceptar en el aviso nuevo guarda la decisión de siempre y lo cierra', async () => {
    const { raiz, detectar } = await montar('/horarios');
    raiz.querySelector<HTMLButtonElement>('#cookie-consent-accept')!.click();
    detectar();
    expect(localStorage.getItem('cookieConsent')).toBe('accepted');
    expect(raiz.querySelector('#cookie-consent')).toBeNull();
  });

  itSinReloj('panel de gestión: el aviso de siempre, sin cambios', async () => {
    const { raiz } = await montar('/adminpage');
    expect(raiz.querySelector('app-escaparate-aviso-cookies')).toBeNull();
    const aviso = raiz.querySelector('div.cookie-consent#cookie-consent')!;
    expect(aviso).not.toBeNull();
    expect(aviso.getAttribute('role')).toBe('dialog');
    expect(aviso.querySelector('h2')!.textContent!.trim()).toBe('Cookies y privacidad');
    expect(Array.from(aviso.querySelectorAll('.cookie-consent__links a')).map((a) => a.getAttribute('href'))).toEqual([
      '/politica-privacidad',
      '/politica-cookies',
    ]);
  });
});
