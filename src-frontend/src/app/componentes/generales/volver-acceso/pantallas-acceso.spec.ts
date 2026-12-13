import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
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
 * Las cinco pantallas comunes de acceso van dentro del mismo marco (`app-acceso-marco`), con un solo «Volver» arriba,
 * fuera de la hoja, y ningún enlace propio al inicio. Se montan sin token: no se llama a nada.
 */
describe('Pantallas de acceso · «Volver»', () => {
  function montar<T>(componente: Type<T>): HTMLElement {
    TestBed.configureTestingModule({
      imports: [componente],
      providers: [
        { provide: AuthenticationService, useValue: { rolesDeSesionAbierta: () => NEVER } },
        { provide: Location, useValue: jasmine.createSpyObj<Location>('Location', ['replaceState', 'back']) },
        provideRouter([]),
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
    ['login', VistaLoginComponent, 'Entra en tu cuenta'],
    ['recuperar contraseña', RecuperarContrasenaComponent, '¿Has olvidado tu contraseña?'],
    ['nueva contraseña', ResetPasswordComponent, 'Este enlace ha caducado'],
    ['crear contraseña', CrearContrasenaComponent, 'Este enlace ha caducado'],
    ['confirmar registro', RegistroConfirmarComponent, 'Este enlace ha caducado'],
  ];

  for (const [nombre, componente, titulo] of pantallas) {
    it(`${nombre}: «Volver» es lo primero de la página, fuera de la hoja, que tiene un solo título`, () => {
      const raiz = montar(componente);
      const volver = raiz.querySelectorAll('app-volver-acceso');
      expect(volver.length).toBe(1);
      expect(raiz.querySelector('.acceso a, .acceso button, .acceso h1')?.closest('app-volver-acceso')).toBe(volver[0]);
      expect(volver[0].closest('.hoja')).toBeNull();
      expect(Array.from(raiz.querySelectorAll('.hoja h1')).map((h) => h.textContent)).toEqual([titulo]);
      expect(raiz.querySelector('.hoja h1')?.id).toBe('h1-acceso');
      const enlace = volver[0].querySelector('a')!;
      expect(enlace.getAttribute('href')).toBe('/');
      expect(enlace.textContent?.trim()).toBe('Volver');
    });
  }

  it('login: sin «Volver al inicio» en ninguno de los dos formularios; sin marca, solo «Volver» enlaza al inicio', () => {
    const raiz = montar(VistaLoginComponent);
    expect(raiz.textContent).not.toContain('Volver al inicio');
    const alInicio = Array.from(raiz.querySelectorAll('a[href="/"]'));
    expect(alInicio.length).withContext('solo el «Volver» nuevo enlaza al inicio').toBe(1);
    // Lo demás de la hoja sigue: las dos pestañas, el formulario, recuperar la contraseña y Google.
    expect(raiz.querySelectorAll('[role=tab]').length).toBe(2);
    expect(raiz.querySelector('#panel-entrar form')).not.toBeNull();
    expect(raiz.querySelector('.olvido')?.getAttribute('href')).toBe('/recuperar-contrasena');
    expect(raiz.textContent).toContain('Continuar con Google');
  });

  it('recuperar contraseña: «Volver a iniciar sesión», bajo la hoja', () => {
    const raiz = montar(RecuperarContrasenaComponent);
    const enlace = raiz.querySelector('.centro > nav.secundarios a');
    expect(enlace?.textContent?.trim()).toBe('Volver a iniciar sesión');
    expect(enlace?.getAttribute('href')).toBe('/login');
  });
});
