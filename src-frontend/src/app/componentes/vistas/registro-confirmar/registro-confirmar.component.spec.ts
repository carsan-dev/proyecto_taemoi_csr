import { Subject, of } from 'rxjs';
import Swal from 'sweetalert2';

import { HTML_NGINX, PantallaAcceso, falloHttp } from '../../../testing/pantalla-acceso';
import { RegistroConfirmarComponent } from './registro-confirmar.component';

const CADUCADO = { mensaje: 'Token invalido o caducado.' };

describe('RegistroConfirmarComponent', () => {
  let confirmar: jasmine.Spy;
  let pantalla: PantallaAcceso<RegistroConfirmarComponent>;
  let swal: jasmine.Spy;

  beforeEach(() => {
    swal = spyOn(Swal, 'fire').and.resolveTo({} as never);
    confirmar = jasmine.createSpy().and.returnValue(of({ mensaje: 'Registro confirmado.' }));
  });

  afterEach(() => {
    pantalla.esperarTextoLimpio();
    expect(swal).withContext('ningún aviso emergente').not.toHaveBeenCalled();
    pantalla.raiz.remove();
  });

  function montar(token: string | null = 'tok-789'): void {
    pantalla = new PantallaAcceso(RegistroConfirmarComponent, { confirmarRegistro: confirmar }, token);
  }
  function esperarResultado(titulo: string, texto: string, secundarios: string[][] = []): void {
    expect(pantalla.titulo).toBe(titulo);
    expect(pantalla.texto).toBe(texto);
    expect(pantalla.focoEnTitulo).toBeTrue();
    expect(pantalla.secundarios).toEqual(secundarios);
  }
  function esperarCaducado(): void {
    esperarResultado(
      'Este enlace ha caducado',
      'Los enlaces para activar la cuenta caducan pronto y solo sirven una vez. Si ya la activaste, entra con tu contraseña. Si no, vuelve a crear la cuenta y te enviaremos otro.',
      [['Ir a iniciar sesión', '/login']]
    );
    pantalla.navigate.calls.reset();
    expect(pantalla.textoBoton).toBe('Crear la cuenta otra vez');
    pantalla.pulsar();
    expect(pantalla.navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: { modo: 'registro' } });
  }
  function esperarAlLogin(): void {
    pantalla.navigate.calls.reset();
    expect(pantalla.textoBoton).toBe('Iniciar sesión');
    pantalla.pulsar();
    expect(pantalla.navigate).toHaveBeenCalledOnceWith(['/login']);
  }

  it('confirmando y, después, «Cuenta confirmada»', () => {
    const respuesta = new Subject<unknown>();
    confirmar.and.returnValue(respuesta);
    montar();
    expect(pantalla.titulo).toBe('Confirmar registro');
    expect(pantalla.hoja.querySelector('[role=status]')!.textContent!.trim()).toBe('Estamos confirmando tu cuenta…');
    expect(pantalla.hoja.querySelector('button')).toBeNull();

    respuesta.next({ mensaje: 'Registro confirmado.' });
    pantalla.pintar();
    esperarResultado('Cuenta confirmada', 'Tu cuenta ya está activa. Entra con tu correo y la contraseña que elegiste.');
    esperarAlLogin();
  });

  it('400 «Ya existe una cuenta con ese email.»: ya tienes una cuenta', () => {
    confirmar.and.returnValue(falloHttp(400, { mensaje: 'Ya existe una cuenta con ese email.' }));
    montar();
    esperarResultado('Ya tienes una cuenta', 'Ya existe una cuenta con ese correo. Entra con tu contraseña o con Google.', [
      ['¿Has olvidado tu contraseña?', '/recuperar-contrasena'],
    ]);
    esperarAlLogin();
  });

  it('400 «Token invalido o caducado.»: caducado, con «Crear la cuenta otra vez»', () => {
    confirmar.and.returnValue(falloHttp(400, CADUCADO));
    montar();
    esperarCaducado();
  });

  for (const token of [null, ' ']) {
    it(`sin token (${JSON.stringify(token)}): caducado, sin llamar a la API`, () => {
      montar(token);
      expect(confirmar).not.toHaveBeenCalled();
      esperarCaducado();
    });
  }

  for (const [mensaje, motivo] of [
    ['Alumno no encontrado.', 'No encontramos la ficha del alumno de esta cuenta.'],
    ['El alumno ya tiene usuario asociado.', 'El alumno ya tiene otra cuenta.'],
  ]) {
    it(`400 «${mensaje}»: «No podemos activar esta cuenta», en lenguaje claro`, () => {
      confirmar.and.returnValue(falloHttp(400, { mensaje }));
      montar();
      esperarResultado('No podemos activar esta cuenta', `${motivo} Habla con la escuela.`);
      esperarAlLogin();
    });
  }

  for (const [nombre, status, cuerpo, texto] of [
    ['sin conexión', 0, null, 'Comprueba tu conexión y vuelve a intentarlo.'],
    ['500', 500, { mensaje: 'could not execute statement' }, 'Comprueba tu conexión y vuelve a intentarlo.'],
    ['429 (HTML de nginx)', 429, HTML_NGINX, 'Demasiados intentos. Espera un minuto y vuelve a intentarlo.'],
  ] as [string, number, unknown, string][]) {
    it(`error ${nombre}: se puede volver a intentar con el mismo token`, () => {
      confirmar.and.returnValue(falloHttp(status, cuerpo));
      montar();
      esperarResultado('No hemos podido confirmar tu cuenta', texto, [['Ir a iniciar sesión', '/login']]);
      expect(pantalla.textoBoton).toBe('Volver a intentarlo');

      const respuesta = new Subject<unknown>();
      confirmar.and.returnValue(respuesta);
      pantalla.pulsar();
      expect(pantalla.titulo).toBe('Confirmar registro');
      expect(pantalla.focoEnTitulo).withContext('el foco no se pierde con el botón').toBeTrue();
      respuesta.next({});
      pantalla.pintar();
      expect(pantalla.titulo).toBe('Cuenta confirmada');
      expect(confirmar.calls.allArgs()).toEqual([['tok-789'], ['tok-789']]);
    });
  }

  it('si se perdió la respuesta y el token ya está gastado, el reintento no dice nada falso', () => {
    confirmar.and.returnValue(falloHttp(0));
    montar();
    confirmar.and.returnValue(falloHttp(400, CADUCADO));
    pantalla.pulsar();
    expect(pantalla.texto).toContain('Si ya la activaste, entra con tu contraseña.');
    esperarCaducado();
  });
});
