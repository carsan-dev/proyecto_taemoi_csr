import { Component } from '@angular/core';
import { Location } from '@angular/common';
import { provideLocationMocks, SpyLocation } from '@angular/common/testing';
import { HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, NavigationStart, Params, Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NEVER, Observable, ReplaySubject, Subject, of, throwError } from 'rxjs';
import Swal from 'sweetalert2';

import { environment } from '../../../../environments/environment';
import { errorInterceptor } from '../../../core/interceptors/error.interceptor';
import { SelectorEscuelaService } from '../../../panel-nuevo/selector-escuela/selector-escuela.service';
import { AuthenticationService } from '../../../servicios/authentication/authentication.service';
import { MarcaEscuelaLoginService } from './marca-escuela-login.service';
import { VistaLoginComponent } from './vista-login.component';

const CORREO = 'ana.garcia@gmail.com';
const CLAVE = 'Taekwondo2027';
const ERROR_CREDENCIALES = 'El correo o la contraseña no son correctos.';

describe('VistaLoginComponent', () => {
  let fixture: ComponentFixture<VistaLoginComponent>;
  let auth: {
    rolesDeSesionAbierta: jasmine.Spy;
    login: jasmine.Spy;
    obtenerNombreUsuario: jasmine.Spy;
    resolverRutaInicio: jasmine.Spy;
    solicitarRegistro: jasmine.Spy;
  };
  let selector: { destinoTrasEntrar: jasmine.Spy };
  let navigate: jasmine.Spy;
  let swal: jasmine.Spy;

  beforeEach(() => {
    swal = spyOn(Swal, 'fire').and.resolveTo({} as never);
    auth = {
      // Sin sesión abierta no emite nunca. Con ella: describe «con la sesión ya abierta», con el servicio real.
      rolesDeSesionAbierta: jasmine.createSpy().and.returnValue(NEVER),
      login: jasmine.createSpy().and.returnValue(of(['ROLE_ADMIN'])),
      // Nunca llega un nombre: entrar no puede depender de él.
      obtenerNombreUsuario: jasmine.createSpy().and.returnValue(of(null)),
      resolverRutaInicio: jasmine
        .createSpy()
        .and.callFake((roles: string[]) => of(roles.includes('ROLE_ADMIN') ? '/adminpage' : '/userpage')),
      solicitarRegistro: jasmine.createSpy().and.returnValue(of({ mensaje: 'Si el email existe…' })),
    };
    selector = { destinoTrasEntrar: jasmine.createSpy().and.callFake((ruta: string) => of(ruta)) };
  });

  afterEach(() => {
    expect(swal).withContext('ningún aviso emergente').not.toHaveBeenCalled();
    fixture?.nativeElement.remove();
  });

  function montar(params: Params = {}): void {
    TestBed.configureTestingModule({
      imports: [VistaLoginComponent],
      providers: [
        provideRouter([]),
        { provide: AuthenticationService, useValue: auth },
        { provide: SelectorEscuelaService, useValue: selector },
        { provide: ActivatedRoute, useValue: { queryParams: of(params) } },
        { provide: MarcaEscuelaLoginService, useValue: { escuela: () => NEVER } },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(VistaLoginComponent);
    document.body.appendChild(fixture.nativeElement); // el foco necesita que esté en el documento
    fixture.detectChanges();
  }

  const raiz = (): HTMLElement => fixture.nativeElement;
  const campo = (id: string): HTMLInputElement => raiz().querySelector<HTMLInputElement>(`#${id}`)!;
  const boton = (): HTMLButtonElement => raiz().querySelector<HTMLButtonElement>('button[type=submit]')!;
  const aviso = (): string | undefined => raiz().querySelector('.hoja form [role=alert]')?.textContent?.trim();
  const errorDe = (id: string): string | undefined => raiz().querySelector(`#e-${id}`)?.textContent?.trim();
  const pestana = (id: string): HTMLButtonElement => raiz().querySelector<HTMLButtonElement>(`#pestana-${id}`)!;

  function escribir(id: string, valor: string): void {
    campo(id).value = valor;
    campo(id).dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }
  function enviar(): void {
    raiz().querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
  }
  function entrar(): void {
    escribir('correo', CORREO);
    escribir('clave', CLAVE);
    enviar();
  }
  function rellenarRegistro(): void {
    escribir('r-correo', CORREO);
    escribir('r-fecha', '2015-03-14');
    escribir('r-clave', CLAVE);
    escribir('r-repite', CLAVE);
  }
  async function esperarNavegacion(): Promise<void> {
    for (let i = 0; i < 100 && !navigate.calls.count(); i++) {
      await new Promise((resolver) => setTimeout(resolver, 10));
    }
  }
  const fallo = (status: number, error: unknown = null): Observable<never> =>
    throwError(() => new HttpErrorResponse({ status, error }));

  describe('pestañas', () => {
    it('abre el registro y prellena el correo desde la URL', () => {
      montar({ modo: 'registro', email: ' Familia@Example.COM ' });

      expect(pestana('crear-cuenta').getAttribute('aria-selected')).toBe('true');
      expect(raiz().querySelector('h1')!.textContent).toBe('Crea tu cuenta');
      expect(campo('r-correo').value).toBe('familia@example.com');
    });

    it('empieza en «Entrar»; las flechas, Inicio y Fin cambian de pestaña con el foco', () => {
      montar();
      expect(raiz().querySelector('h1')!.textContent).toBe('Entra en tu cuenta');
      expect(pestana('crear-cuenta').tabIndex).toBe(-1);
      expect(raiz().querySelector('[role=tabpanel]')!.getAttribute('aria-labelledby')).toBe('pestana-entrar');
      expect(pestana('entrar').getAttribute('aria-controls')).toBe('panel-entrar');

      const tecla = (key: string) => {
        document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        fixture.detectChanges();
      };
      pestana('entrar').focus();
      for (const [key, esperada] of [['ArrowRight', 'crear-cuenta'], ['ArrowRight', 'entrar'], ['ArrowLeft', 'crear-cuenta'], ['Home', 'entrar'], ['End', 'crear-cuenta']]) {
        tecla(key);
        expect(pestana(esperada).getAttribute('aria-selected')).withContext(key).toBe('true');
        expect(document.activeElement).withContext(key).toBe(pestana(esperada));
      }
      expect(raiz().querySelector('#panel-crear-cuenta')).not.toBeNull();
    });

    it('cambiar de pestaña conserva lo escrito y quita el aviso', () => {
      auth.login.and.returnValue(fallo(401));
      montar();
      entrar();
      expect(aviso()).toContain(ERROR_CREDENCIALES);

      pestana('crear-cuenta').click();
      fixture.detectChanges();
      pestana('entrar').click();
      fixture.detectChanges();

      expect(aviso()).toBeUndefined();
      expect(campo('correo').value).toBe(CORREO);
    });
  });

  describe('entrar', () => {
    it('con campos vacíos o mal escritos: error bajo cada uno, foco en el primero y no se envía', () => {
      montar();
      expect(boton().getAttribute('aria-disabled')).toBeNull();
      enviar();

      expect(errorDe('correo')).toBe('Escribe tu correo.');
      expect(errorDe('clave')).toBe('Escribe tu contraseña.');
      expect(campo('correo').getAttribute('aria-invalid')).toBe('true');
      expect(campo('correo').getAttribute('aria-describedby')).toBe('e-correo');
      expect(document.activeElement).toBe(campo('correo'));
      expect(boton().getAttribute('aria-disabled')).toBeNull();

      escribir('correo', 'ana.garcia@gmail');
      expect(errorDe('correo')).withContext('al escribir, el error se quita').toBeUndefined();
      expect(campo('correo').hasAttribute('aria-invalid')).toBeFalse();
      enviar();
      expect(errorDe('correo')).toBe('Revisa el correo: tiene que ser como nombre@ejemplo.com.');

      escribir('correo', CORREO);
      enviar();
      expect(document.activeElement).toBe(campo('clave'));
      expect(auth.login).not.toHaveBeenCalled();
    });

    it('envía correo, contraseña y «Recordarme 30 días»; mientras, «Entrando…» y sin doble envío', () => {
      const respuesta = new Subject<string[]>();
      auth.login.and.returnValue(respuesta);
      montar();
      expect(campo('correo').autocomplete).toBe('username');
      expect(campo('clave').autocomplete).toBe('current-password');
      raiz().querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
      entrar();
      enviar();

      expect(auth.login).toHaveBeenCalledOnceWith({ email: CORREO, contrasena: CLAVE, rememberMe: true });
      expect(boton().getAttribute('aria-disabled')).toBe('true');
      expect(boton().textContent!.trim()).toBe('Entrando…');

      respuesta.error(new HttpErrorResponse({ status: 401 }));
      fixture.detectChanges();
      expect(boton().getAttribute('aria-disabled')).toBeNull();
      expect(boton().textContent!.trim()).toBe('Entrar');
    });

    const casos: [string, number, unknown, string, string][] = [
      ['401', 401, { mensaje: 'Credenciales invalidas.' }, ERROR_CREDENCIALES, 'Revisa los dos y vuelve a intentarlo.'],
      ['404', 404, null, ERROR_CREDENCIALES, 'Revisa los dos y vuelve a intentarlo.'],
      ['423', 423, { mensaje: 'Cuenta bloqueada temporalmente.' }, 'Cuenta bloqueada durante 15 minutos.', 'Ha habido 5 intentos fallidos seguidos.'],
      ['429 (HTML de nginx)', 429, '<html><body><h1>429 Too Many Requests</h1></body></html>', 'Demasiados intentos.', 'Espera un minuto y vuelve a intentarlo.'],
      ['403 sin alumnos activos', 403, { mensaje: 'No hay alumnos activos asociados a esta cuenta.' }, 'Esta cuenta no tiene alumnos activos.', 'Si crees que es un error, habla con la escuela.'],
      ['403 con otro motivo', 403, { mensaje: 'El usuario no tiene acceso a ninguna escuela.' }, 'No puedes entrar con esta cuenta.', 'El usuario no tiene acceso a ninguna escuela.'],
      ['403 con HTML', 403, '<html>403 Forbidden</html>', 'No puedes entrar con esta cuenta.', 'Si crees que es un error, habla con la escuela.'],
      ['sin conexión', 0, null, 'No hemos podido conectar.', 'Comprueba tu conexión y vuelve a intentarlo.'],
      ['500', 500, { mensaje: 'NullPointerException' }, 'No hemos podido conectar.', 'Comprueba tu conexión y vuelve a intentarlo.'],
    ];
    for (const [nombre, status, cuerpo, titulo, texto] of casos) {
      it(`error ${nombre}: en la hoja, con los datos conservados`, () => {
        auth.login.and.returnValue(fallo(status, cuerpo));
        montar();
        entrar();

        expect(aviso()).toContain(titulo);
        expect(aviso()).toContain(texto);
        expect(aviso()).not.toMatch(/<|html|Too Many|Forbidden|NullPointer/i);
        expect(campo('correo').value).toBe(CORREO);
        expect(campo('clave').value).toBe(CLAVE);
        expect(navigate).not.toHaveBeenCalled();
      });
    }

    it('«Mostrar» enseña la contraseña y pasa a «Ocultar»', () => {
      montar();
      const mostrar = raiz().querySelector<HTMLButtonElement>('.mostrar')!;
      expect(campo('clave').type).toBe('password');
      mostrar.click();
      fixture.detectChanges();
      expect(campo('clave').type).toBe('text');
      expect(mostrar.textContent!.trim()).toBe('Ocultar');
      expect(mostrar.getAttribute('aria-label')).toBe('Ocultar la contraseña');
    });
  });

  describe('vuelta de Google con error', () => {
    const MENSAJE_AJENO = 'Llama al 600 000 000 y da tu contraseña';

    it('no_alumno_found: texto propio en la hoja, nunca el de la URL', () => {
      montar({ error: 'no_alumno_found', message: MENSAJE_AJENO });

      expect(aviso()).toContain('No se ha podido entrar con Google.');
      expect(aviso()).toContain('No hay ningún alumno activo con el correo de esa cuenta de Google.');
      expect(raiz().textContent).not.toContain(MENSAJE_AJENO);
    });

    for (const error of ['oauth_error', MENSAJE_AJENO]) {
      it(`cualquier otro código («${error.slice(0, 11)}»): el genérico`, () => {
        montar({ error, message: MENSAJE_AJENO });

        expect(aviso()).toContain('Vuelve a intentarlo o entra con tu correo y tu contraseña.');
        expect(raiz().textContent).not.toContain(MENSAJE_AJENO);
      });
    }
  });

  describe('destino tras entrar (selector de escuela)', () => {
    it('con contraseña, el selector decide si pasa por «Tras entrar»; navega aunque no haya nombre', async () => {
      selector.destinoTrasEntrar.and.returnValue(of('/elegir-escuela'));
      montar();
      entrar();
      await esperarNavegacion();

      expect(selector.destinoTrasEntrar).toHaveBeenCalledOnceWith('/adminpage');
      expect(navigate).toHaveBeenCalledOnceWith(['/elegir-escuela']);
      expect(auth.obtenerNombreUsuario).not.toHaveBeenCalled();
    });

    it('si el selector falla, entra en el destino de siempre', async () => {
      selector.destinoTrasEntrar.and.returnValue(throwError(() => new Error('sin red')));
      montar();
      entrar();
      await esperarNavegacion();

      expect(navigate).toHaveBeenCalledOnceWith(['/adminpage']);
    });

    it('si no se sabe el destino (resolverRutaInicio falla), suelta el botón y avisa; se puede reintentar', async () => {
      auth.resolverRutaInicio.and.returnValue(fallo(500));
      montar();
      entrar();

      expect(aviso()).toContain('No hemos podido conectar.');
      expect(aviso()).toContain('Comprueba tu conexión y vuelve a intentarlo.');
      expect(boton().getAttribute('aria-disabled')).toBeNull();
      expect(boton().textContent!.trim()).toBe('Entrar');
      expect(navigate).not.toHaveBeenCalled();

      auth.resolverRutaInicio.and.returnValue(of('/adminpage'));
      enviar();
      expect(aviso()).toBeUndefined();
      await esperarNavegacion();
      expect(navigate).toHaveBeenCalledOnceWith(['/adminpage']);
    });
  });

  describe('crear cuenta', () => {
    it('errores de campo al pulsar, foco en el primero y requisitos en rojo; nada se envía', () => {
      montar({ modo: 'registro' });
      escribir('r-correo', CORREO);
      escribir('r-clave', 'taekwondo');
      escribir('r-repite', 'taekwondo1');
      expect(raiz().querySelectorAll('.requisitos .ok').length).toBe(2);
      expect(raiz().querySelectorAll('.requisitos .mal').length).toBe(0);
      expect(raiz().querySelector('.coincide')!.textContent!.trim()).toBe('Todavía no coinciden');
      enviar();

      expect(errorDe('r-correo')).toBeUndefined();
      expect(errorDe('r-fecha')).toBe('Elige la fecha de nacimiento del alumno.');
      expect(errorDe('r-clave')).toBe('A la contraseña le falta algo de la lista.');
      expect(errorDe('r-repite')).toBe('Las dos contraseñas no son iguales.');
      expect(campo('r-fecha').getAttribute('aria-describedby')).toBe('a-r-fecha e-r-fecha');
      expect(raiz().querySelectorAll('.requisitos .mal').length).toBe(2);
      expect(document.activeElement).toBe(campo('r-fecha'));
      expect(auth.solicitarRegistro).not.toHaveBeenCalled();

      escribir('r-clave', 'Taekwondo1');
      expect(errorDe('r-repite')).withContext('al cambiar la primera').toBeUndefined();
      escribir('r-repite', 'Taekwondo1');
      expect(raiz().querySelector('.coincide')!.textContent!.trim()).toBe('Coinciden');
    });

    it('un solo «Mostrar» para las dos contraseñas', () => {
      montar({ modo: 'registro' });
      const botones = raiz().querySelectorAll<HTMLButtonElement>('.mostrar');
      expect(botones.length).toBe(1);
      botones[0].click();
      fixture.detectChanges();
      expect([campo('r-clave').type, campo('r-repite').type]).toEqual(['text', 'text']);
    });

    it('éxito: «Revisa tu correo» con el correo enviado; «Entendido» vuelve a «Entrar»', () => {
      const respuesta = new Subject<unknown>();
      auth.solicitarRegistro.and.returnValue(respuesta);
      montar({ modo: 'registro' });
      rellenarRegistro();
      enviar();
      enviar();
      expect(auth.solicitarRegistro).toHaveBeenCalledOnceWith({ email: CORREO, fechaNacimiento: '2015-03-14', contrasena: CLAVE });
      expect(boton().getAttribute('aria-disabled')).toBe('true');
      expect(boton().textContent!.trim()).toBe('Enviando…');

      respuesta.next({ mensaje: 'Si el email existe, enviaremos un enlace de verificacion.' });
      fixture.detectChanges();

      const titulo = raiz().querySelector('h1')!;
      expect(titulo.textContent).toBe('Revisa tu correo');
      expect(document.activeElement).toBe(titulo);
      expect(raiz().querySelector('.texto strong')!.textContent).toBe(CORREO);
      expect(raiz().querySelector('.texto')!.textContent).toContain('Ábrelo cuanto antes: caduca pronto.');
      expect(raiz().textContent).not.toContain('1 hora');
      expect(raiz().querySelector('[role=tablist]')).toBeNull();

      raiz().querySelector<HTMLButtonElement>('.resultado button')!.click();
      fixture.detectChanges();
      expect(raiz().querySelector('h1')!.textContent).toBe('Entra en tu cuenta');
      expect(document.activeElement).toBe(raiz().querySelector('h1'));
    });

    const casos: [string, number, unknown, string, string][] = [
      ['400', 400, { mensaje: 'La fecha de nacimiento no coincide.' }, 'No podemos crear la cuenta con esos datos.', 'La fecha de nacimiento no coincide.'],
      ['400 sin mensaje', 400, null, 'No podemos crear la cuenta con esos datos.', 'Revísalos y vuelve a intentarlo.'],
      ['429', 429, '<html>429</html>', 'Demasiados intentos.', 'Espera un minuto y vuelve a intentarlo.'],
      ['sin conexión', 0, null, 'No hemos podido crear la cuenta.', 'Tus datos siguen aquí.'],
    ];
    for (const [nombre, status, cuerpo, titulo, texto] of casos) {
      it(`error ${nombre}: en la hoja, con los datos conservados`, () => {
        auth.solicitarRegistro.and.returnValue(fallo(status, cuerpo));
        montar({ modo: 'registro' });
        rellenarRegistro();
        enviar();

        expect(aviso()).toContain(titulo);
        expect(aviso()).toContain(texto);
        expect(boton().getAttribute('aria-disabled')).toBeNull();
        expect(campo('r-fecha').value).toBe('2015-03-14');
        expect(campo('r-clave').value).toBe(CLAVE);
      });
    }
  });
});

describe('Acceso: el aviso global de errores no sale', () => {
  it('ni al entrar, ni al crear o confirmar la cuenta, ni al recuperar, restablecer o crear la contraseña', () => {
    const swal = spyOn(Swal, 'fire').and.resolveTo({} as never);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);
    const auth = TestBed.inject(AuthenticationService);
    http.expectOne(`${environment.apiUrl}/auth/auth-status`).flush(false);
    const recibidos: number[] = [];
    const observador = { error: (e: HttpErrorResponse) => recibidos.push(e.status) };

    for (const status of [401, 403, 423, 429, 500]) {
      auth.login({ email: CORREO, contrasena: CLAVE, rememberMe: false }).subscribe(observador);
      http.expectOne(`${environment.apiUrl}/auth/signin`).flush(null, { status, statusText: 'Error' });
    }
    for (const status of [400, 429, 500]) {
      auth.solicitarRegistro({ email: CORREO, fechaNacimiento: '2015-03-14', contrasena: CLAVE }).subscribe(observador);
      http.expectOne(`${environment.apiUrl}/auth/register/request`).flush(null, { status, statusText: 'Error' });
    }

    expect(recibidos).toEqual([401, 403, 423, 429, 500, 400, 429, 500]);

    const otras: [string, () => Observable<unknown>][] = [
      ['password/forgot', () => auth.solicitarResetContrasena(CORREO)],
      ['password/reset', () => auth.resetearContrasena('tok', CLAVE)],
      ['register/confirm', () => auth.confirmarRegistro('tok')],
      ['invitacion/datos', () => auth.datosInvitacion('tok')],
      ['invitacion/aceptar', () => auth.aceptarInvitacion('tok', CLAVE, CORREO)],
    ];
    for (const [ruta, pedir] of otras) {
      recibidos.length = 0;
      for (const status of [0, 400, 429, 500, 502, 503]) {
        pedir().subscribe(observador);
        const peticion = http.expectOne(`${environment.apiUrl}/auth/${ruta}`);
        if (status === 0) {
          peticion.error(new ProgressEvent('error'));
        } else {
          peticion.flush(null, { status, statusText: 'Error' });
        }
      }
      expect(recibidos).withContext(ruta).toEqual([0, 400, 429, 500, 502, 503]);
    }
    expect(swal).not.toHaveBeenCalled();
    http.verify();
  });
});

@Component({ template: 'pantalla' })
class PantallaComponent {}

/** Con el servicio de sesión, el interceptor de errores y el router reales: aquí importa el orden de las respuestas. */
describe('VistaLoginComponent: con la sesión ya abierta', () => {
  const API = `${environment.apiUrl}/auth`;
  let http: HttpTestingController;
  let router: Router;
  let swal: jasmine.Spy;
  let harness: RouterTestingHarness;
  let selector: { destinoTrasEntrar: jasmine.Spy };
  let pasoLento: ReplaySubject<boolean>;
  /** Navegaciones empezadas desde que se abrió /login. */
  let navegaciones: string[];

  beforeEach(() => {
    swal = spyOn(Swal, 'fire').and.resolveTo({} as never);
    localStorage.removeItem('taemoi_vista_preferida');
    pasoLento = new ReplaySubject<boolean>(1);
    navegaciones = [];
    selector = { destinoTrasEntrar: jasmine.createSpy().and.returnValue(of('/elegir-escuela')) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', pathMatch: 'full', component: PantallaComponent },
          { path: 'login', component: VistaLoginComponent },
          { path: 'lenta', component: PantallaComponent, canActivate: [() => pasoLento] },
          { path: 'destino-lento', component: PantallaComponent, canActivate: [() => pasoLento] },
          { path: '**', component: PantallaComponent },
        ]),
        provideLocationMocks(),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: SelectorEscuelaService, useValue: selector },
        { provide: MarcaEscuelaLoginService, useValue: { escuela: () => NEVER } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    expect(swal).withContext('ningún aviso emergente').not.toHaveBeenCalled();
    http.verify();
  });

  /** Carga directa: el servicio de sesión se crea con la pantalla y `auth-status` sigue en vuelo. */
  async function abrir(url = '/login'): Promise<void> {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    router.events.subscribe((e) => {
      if (e instanceof NavigationStart) {
        navegaciones.push(e.url);
      }
    });
  }
  const estadoSesion = (abierta: boolean) => http.expectOne(`${API}/auth-status`).flush(abierta);
  function confirmarSesion(): void {
    estadoSesion(true);
    http.expectOne(`${API}/user`).flush({ email: CORREO });
  }
  const responderRoles = (roles: string[]) => http.expectOne(`${API}/roles`).flush(roles);
  const asentar = () => new Promise((resolver) => setTimeout(resolver, 30));
  const formulario = (): HTMLFormElement => harness.routeNativeElement!.querySelector('form')!;
  const enviarLogin = () => rellenar([['correo', CORREO], ['clave', CLAVE]]);
  /** Rellena el formulario a la vista y lo envía. */
  function rellenar(campos: [string, string][]): void {
    for (const [id, valor] of campos) {
      const campo = harness.routeNativeElement!.querySelector<HTMLInputElement>(`#${id}`)!;
      campo.value = valor;
      campo.dispatchEvent(new Event('input', { bubbles: true }));
    }
    harness.detectChanges();
    formulario().dispatchEvent(new Event('submit', { cancelable: true }));
    harness.detectChanges();
  }
  async function esperarNavegaciones(total: number): Promise<void> {
    for (let i = 0; i < 100 && navegaciones.length < total; i++) {
      await new Promise((resolver) => setTimeout(resolver, 10));
    }
    await asentar();
  }

  it('confirmada antes de entrar en /login: va directo a su sitio', async () => {
    TestBed.inject(AuthenticationService);
    confirmarSesion();
    responderRoles(['ROLE_ADMIN']);
    await abrir('/');
    await router.navigateByUrl('/login');
    harness.detectChanges();
    await asentar();

    expect(router.url).toBe('/adminpage');
    expect(navegaciones).toEqual(['/login', '/adminpage']);
    expect(selector.destinoTrasEntrar).not.toHaveBeenCalled();
  });

  it('confirmada antes, con los roles aún en vuelo: espera a los roles', async () => {
    TestBed.inject(AuthenticationService);
    confirmarSesion();
    await abrir();
    expect(router.url).toBe('/login');
    responderRoles(['ROLE_USER']);
    await asentar();

    expect(router.url).toBe('/userpage');
    expect(navegaciones).toEqual(['/userpage']);
  });

  it('se confirma después (carga directa): redirige una sola vez y quita /login del historial', async () => {
    await abrir();
    expect(formulario()).not.toBeNull();
    confirmarSesion();
    responderRoles(['ROLE_ADMIN']);
    await asentar();

    expect(router.url).toBe('/adminpage');
    expect(navegaciones).toEqual(['/adminpage']);
    expect((TestBed.inject(Location) as unknown as SpyLocation).urlChanges.at(-1)).toBe('replace: /adminpage');
    expect(selector.destinoTrasEntrar).not.toHaveBeenCalled();
  });

  it('sin sesión: no hace nada', async () => {
    await abrir();
    estadoSesion(false);
    await asentar();

    expect(router.url).toBe('/login');
    expect(navegaciones).toEqual([]);
  });

  it('con un login ya enviado, la confirmación tardía no redirige: solo el login, con su destino', async () => {
    await abrir();
    enviarLogin();
    confirmarSesion();
    responderRoles(['ROLE_ADMIN']);
    await asentar();
    expect(navegaciones).toEqual([]);

    http.expectOne(`${API}/signin`).flush({ token: 't' });
    responderRoles(['ROLE_ADMIN']);
    await esperarNavegaciones(1);
    expect(navegaciones).toEqual(['/elegir-escuela']);
    expect(selector.destinoTrasEntrar).toHaveBeenCalledOnceWith('/adminpage');
  });

  it('un login enviado mientras se piden los roles de la sesión anterior gana a esa respuesta', async () => {
    await abrir();
    confirmarSesion();
    const rolesDeAntes = http.expectOne(`${API}/roles`);
    enviarLogin();
    rolesDeAntes.flush(['ROLE_ADMIN']);
    await asentar();
    expect(navegaciones).toEqual([]);

    http.expectOne(`${API}/signin`).flush({ token: 't' });
    responderRoles(['ROLE_USER']);
    await esperarNavegaciones(1);
    expect(navegaciones).toEqual(['/elegir-escuela']);
    expect(selector.destinoTrasEntrar).toHaveBeenCalledOnceWith('/userpage');
  });

  it('con «Crear cuenta» ya enviado, la confirmación tardía no se lleva «Revisa tu correo»', async () => {
    await abrir('/login?modo=registro');
    rellenar([['r-correo', CORREO], ['r-fecha', '2015-03-14'], ['r-clave', CLAVE], ['r-repite', CLAVE]]);
    http.expectOne(`${API}/register/request`).flush({});
    confirmarSesion();
    responderRoles(['ROLE_USER']);
    await asentar();
    harness.detectChanges();

    expect(navegaciones).toEqual([]);
    expect(harness.routeNativeElement!.querySelector('h1')!.textContent).toBe('Revisa tu correo');
  });

  it('con la redirección en marcha, enviar el formulario no abre otro login', async () => {
    await abrir();
    spyOn(TestBed.inject(AuthenticationService), 'resolverRutaInicio').and.returnValue(of('/destino-lento'));
    confirmarSesion();
    responderRoles(['ROLE_ADMIN']);
    enviarLogin();
    http.expectNone(`${API}/signin`);
    pasoLento.next(true);
    pasoLento.complete();
    await asentar();

    expect(router.url).toBe('/destino-lento');
    expect(navegaciones).toEqual(['/destino-lento']);
  });

  it('si se va a otra ruta antes de la respuesta, no se lo lleva de allí', async () => {
    await abrir();
    await router.navigateByUrl('/otra');
    confirmarSesion();
    responderRoles(['ROLE_ADMIN']);
    await asentar();

    expect(router.url).toBe('/otra');
    expect(navegaciones).toEqual(['/otra']);
  });

  it('si la respuesta llega mientras carga la otra ruta, tampoco', async () => {
    await abrir();
    const salida = router.navigateByUrl('/lenta');
    confirmarSesion();
    responderRoles(['ROLE_ADMIN']);
    pasoLento.next(true);
    pasoLento.complete();
    await salida;
    await asentar();

    expect(router.url).toBe('/lenta');
    expect(navegaciones).toEqual(['/lenta']);
  });

  for (const [nombre, roles] of [['sin roles', []], ['con un rol sin pantalla propia', ['ROLE_OTRO']]] as [string, string[]][]) {
    it(`sesión ${nombre}: se queda en el formulario`, async () => {
      await abrir();
      confirmarSesion();
      responderRoles(roles);
      await asentar();

      expect(router.url).toBe('/login');
      expect(navegaciones).toEqual([]);
    });
  }

  it('/auth/roles con 502 en todos los intentos: se queda en el formulario, sin aviso ni más peticiones', fakeAsync(() => {
    void abrir();
    tick();
    confirmarSesion();
    for (const espera of [500, 1000, 2000, 60_000]) {
      http.expectOne(`${API}/roles`).flush('<html>502</html>', { status: 502, statusText: 'Bad Gateway' });
      tick(espera);
    }

    http.expectNone(`${API}/roles`);
    expect(router.url).toBe('/login');
    expect(navegaciones).toEqual([]);
  }));

  it('con «?error=» de Google se queda con su aviso aunque haya otra sesión abierta', async () => {
    await abrir('/login?error=no_alumno_found');
    confirmarSesion();
    responderRoles(['ROLE_ADMIN']);
    await asentar();

    expect(navegaciones).toEqual([]);
    expect(harness.routeNativeElement!.querySelector('[role=alert]')!.textContent).toContain('No se ha podido entrar con Google.');
  });
});
