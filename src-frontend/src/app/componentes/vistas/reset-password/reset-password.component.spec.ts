import { Subject, of } from 'rxjs';
import Swal from 'sweetalert2';

import { HTML_NGINX, PantallaAcceso, falloHttp } from '../../../testing/pantalla-acceso';
import { ResetPasswordComponent } from './reset-password.component';

const CLAVE = 'Segura123';

describe('ResetPasswordComponent', () => {
  let resetear: jasmine.Spy;
  let pantalla: PantallaAcceso<ResetPasswordComponent>;
  let swal: jasmine.Spy;

  beforeEach(() => {
    swal = spyOn(Swal, 'fire').and.resolveTo({} as never);
    resetear = jasmine.createSpy().and.returnValue(of(undefined));
  });

  afterEach(() => {
    pantalla.esperarTextoLimpio();
    expect(swal).withContext('ningún aviso emergente').not.toHaveBeenCalled();
    pantalla.raiz.remove();
  });

  function montar(token: string | null = 'tok-123'): void {
    pantalla = new PantallaAcceso(ResetPasswordComponent, { resetearContrasena: resetear }, token);
  }
  function guardar(clave = CLAVE, repetida = clave): void {
    pantalla.escribir('n-clave', clave);
    pantalla.escribir('n-repite', repetida);
    pantalla.enviar();
  }
  function esperarCaducado(): void {
    expect(pantalla.titulo).toBe('Este enlace ha caducado');
    expect(pantalla.texto).toBe(
      'Los enlaces para cambiar la contraseña caducan pronto y solo sirven una vez. Si ya la cambiaste, entra con ella. Si no, pide uno nuevo y ábrelo en cuanto te llegue.'
    );
    expect(pantalla.focoEnTitulo).toBeTrue();
    expect(pantalla.hoja.querySelector('form')).withContext('sin formulario debajo').toBeNull();
    expect(pantalla.secundarios).toEqual([['Volver a iniciar sesión', '/login']]);
    pantalla.navigate.calls.reset();
    expect(pantalla.textoBoton).toBe('Pedir un enlace nuevo');
    pantalla.pulsar();
    expect(pantalla.navigate).toHaveBeenCalledOnceWith(['/recuperar-contrasena']);
  }

  // Los eventos automáticos de Google Analytics (formularios, scroll) usan la URL del documento: no deben llevarlo.
  it('quita el token de la barra y del estado del router, y lo usa al guardar', () => {
    montar();
    pantalla.esperarTokenFuera('/reset-password');
    guardar();
    expect(resetear).toHaveBeenCalledOnceWith('tok-123', CLAVE);
  });

  for (const token of [null, '', ' ']) {
    it(`sin token (${JSON.stringify(token)}; por ejemplo, al recargar): solo «Este enlace ha caducado», y limpia la barra igual`, () => {
      montar(token);
      pantalla.esperarTokenFuera('/reset-password');
      esperarCaducado();
      expect(resetear).not.toHaveBeenCalled();
    });
  }

  it('formulario: dos campos con un solo «Mostrar» y los requisitos', () => {
    montar();
    expect(pantalla.titulo).toBe('Nueva contraseña');
    expect(pantalla.secundarios).toEqual([['Volver a iniciar sesión', '/login']]);
    expect([pantalla.campo('n-clave').autocomplete, pantalla.campo('n-repite').autocomplete]).toEqual(['new-password', 'new-password']);
    const mostrar = pantalla.hoja.querySelectorAll<HTMLButtonElement>('.mostrar');
    expect(mostrar.length).toBe(1);
    mostrar[0].click();
    pantalla.pintar();
    expect([pantalla.campo('n-clave').type, pantalla.campo('n-repite').type]).toEqual(['text', 'text']);

    pantalla.escribir('n-clave', 'Segura');
    expect(pantalla.hoja.querySelectorAll('.requisitos .ok').length).toBe(2);
    pantalla.escribir('n-repite', 'Segu');
    expect(pantalla.hoja.querySelector('.coincide')!.textContent!.trim()).toBe('Todavía no coinciden');
  });

  it('errores de campo al pulsar, foco en el primero y nada se envía', () => {
    montar();
    expect(pantalla.boton.getAttribute('aria-disabled')).toBeNull();
    pantalla.enviar();
    expect(pantalla.error('n-clave')).toBe('Escribe una contraseña.');
    expect(pantalla.error('n-repite')).toBe('Repite la contraseña.');
    expect(document.activeElement).toBe(pantalla.campo('n-clave'));

    guardar('debil', 'debil');
    expect(pantalla.error('n-clave')).toBe('A la contraseña le falta algo de la lista.');
    expect(pantalla.error('n-repite')).toBe('');

    guardar(CLAVE, 'Segura124');
    expect(pantalla.error('n-repite')).toBe('Las dos contraseñas no son iguales.');
    expect(document.activeElement).toBe(pantalla.campo('n-repite'));
    pantalla.escribir('n-clave', 'Segura124');
    expect(pantalla.error('n-repite')).withContext('al cambiar la primera').toBe('');
    expect(resetear).not.toHaveBeenCalled();
  });

  it('guardando: botón ocupado y sin doble envío; después, «Contraseña cambiada»', () => {
    const respuesta = new Subject<void>();
    resetear.and.returnValue(respuesta);
    montar();
    guardar();
    pantalla.enviar();
    expect(resetear).toHaveBeenCalledTimes(1);
    expect(pantalla.boton.getAttribute('aria-disabled')).toBe('true');
    expect(pantalla.textoBoton).toBe('Guardando…');

    respuesta.next();
    pantalla.pintar();
    expect(pantalla.titulo).toBe('Contraseña cambiada');
    expect(pantalla.texto).toBe('Ya puedes entrar con tu contraseña nueva.');
    expect(pantalla.focoEnTitulo).toBeTrue();
    expect(pantalla.secundarios).toEqual([]);
    pantalla.navigate.calls.reset();
    pantalla.pulsar();
    expect(pantalla.navigate).toHaveBeenCalledOnceWith(['/login']);
  });

  it('400 «Token invalido o caducado.» al guardar: solo «Este enlace ha caducado»', () => {
    resetear.and.returnValue(falloHttp(400, { mensaje: 'Token invalido o caducado.' }));
    montar();
    guardar();
    esperarCaducado();
  });

  const casos: [string, number, unknown, string][] = [
    ['400 de las reglas de la contraseña (sin `mensaje`)', 400, { status: 400, error: 'Bad Request' }, 'No se ha podido cambiar la contraseña. Revisa que la contraseña cumpla todo lo de la lista y vuelve a intentarlo.'],
    ['sin conexión', 0, null, 'No se ha podido cambiar la contraseña. Comprueba tu conexión y vuelve a intentarlo.'],
    ['502 con HTML', 502, HTML_NGINX, 'No se ha podido cambiar la contraseña. Comprueba tu conexión y vuelve a intentarlo.'],
    ['429 (HTML de nginx)', 429, HTML_NGINX, 'Demasiados intentos. Espera un minuto y vuelve a intentarlo.'],
  ];
  for (const [nombre, status, cuerpo, aviso] of casos) {
    it(`error ${nombre}: aviso en la hoja, datos conservados y se puede reintentar`, () => {
      resetear.and.returnValue(falloHttp(status, cuerpo));
      montar();
      guardar();
      expect(pantalla.aviso).toBe(aviso);
      expect([pantalla.campo('n-clave').value, pantalla.campo('n-repite').value]).toEqual([CLAVE, CLAVE]);

      const respuesta = new Subject<void>();
      resetear.and.returnValue(respuesta);
      pantalla.enviar();
      expect(pantalla.aviso).withContext('el aviso se quita al reintentar').toBe('');
      respuesta.next();
      pantalla.pintar();
      expect(pantalla.titulo).toBe('Contraseña cambiada');
    });
  }
});
