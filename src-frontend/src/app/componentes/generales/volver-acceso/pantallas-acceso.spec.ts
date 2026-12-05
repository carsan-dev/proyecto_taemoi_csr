import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { NEVER, of } from 'rxjs';

import { AuthenticationService } from '../../../servicios/authentication/authentication.service';
import { NavegacionPreviaService } from '../../../servicios/generales/navegacion-previa.service';
import { MarcaEscuelaLoginService } from '../../vistas/vista-login/marca-escuela-login.service';
import { VistaLoginComponent } from '../../vistas/vista-login/vista-login.component';
import { RecuperarContrasenaComponent } from '../../vistas/recuperar-contrasena/recuperar-contrasena.component';
import { ResetPasswordComponent } from '../../vistas/reset-password/reset-password.component';
import { CrearContrasenaComponent } from '../../vistas/crear-contrasena/crear-contrasena.component';
import { RegistroConfirmarComponent } from '../../vistas/registro-confirmar/registro-confirmar.component';

/**
 * Las cinco pantallas comunes de acceso pintan el mismo «Volver» (arriba, fuera de la tarjeta) y ningún enlace propio
 * al inicio. Se montan sin token: no se llama a nada.
 */
describe('Pantallas de acceso · «Volver»', () => {
  function montar<T>(componente: Type<T>): HTMLElement {
    TestBed.configureTestingModule({
      imports: [componente],
      providers: [
        { provide: AuthenticationService, useValue: { comprobarLogueado: () => false } },
        { provide: Location, useValue: jasmine.createSpyObj<Location>('Location', ['replaceState', 'back']) },
        { provide: Router, useValue: jasmine.createSpyObj<Router>('Router', { navigate: Promise.resolve(true), navigateByUrl: Promise.resolve(true) }) },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) }, queryParams: of({}) } },
        { provide: MarcaEscuelaLoginService, useValue: { escuela: () => NEVER } },
        { provide: NavegacionPreviaService, useValue: { vuelveAtras: () => false } },
      ],
    });
    const fixture = TestBed.createComponent(componente);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const pantallas: [string, Type<unknown>, string][] = [
    ['login', VistaLoginComponent, '.login-page'],
    ['recuperar contraseña', RecuperarContrasenaComponent, '.auth-page'],
    ['nueva contraseña', ResetPasswordComponent, '.auth-page'],
    ['crear contraseña', CrearContrasenaComponent, '.auth-page'],
    ['confirmar registro', RegistroConfirmarComponent, '.auth-page'],
  ];

  for (const [nombre, componente, pagina] of pantallas) {
    it(`${nombre}: «Volver» es lo primero de la página, fuera de la tarjeta`, () => {
      const raiz = montar(componente);
      const volver = raiz.querySelectorAll('app-volver-acceso');
      expect(volver.length).toBe(1);
      expect(raiz.querySelector(pagina)?.firstElementChild?.tagName).toBe('APP-VOLVER-ACCESO');
      const enlace = volver[0].querySelector('a')!;
      expect(enlace.getAttribute('href')).toBe('/');
      expect(enlace.textContent?.trim()).toBe('Volver');
    });
  }

  it('login: sin «Volver al inicio» en los dos formularios ni la pastilla «Inicio» de móvil', () => {
    const raiz = montar(VistaLoginComponent);
    expect(raiz.querySelector('.mobile-back-link')).toBeNull();
    expect(raiz.querySelector('.form-footer')).toBeNull();
    expect(raiz.textContent).not.toContain('Volver al inicio');
    const alInicio = Array.from(raiz.querySelectorAll('a[href="/"]'));
    expect(alInicio.length).withContext('solo el «Volver» nuevo enlaza al inicio').toBe(1);
    // Lo demás de la tarjeta sigue: los dos formularios y Google.
    expect(raiz.querySelector('#login-panel')).not.toBeNull();
    expect(raiz.querySelector('#register-panel')).not.toBeNull();
    expect(raiz.querySelector('.btn-google')).not.toBeNull();
  });

  it('recuperar contraseña: conserva «Volver al login»', () => {
    const raiz = montar(RecuperarContrasenaComponent);
    expect(raiz.querySelector('.auth-footer .link-button')?.textContent?.trim()).toBe('Volver al login');
  });
});
