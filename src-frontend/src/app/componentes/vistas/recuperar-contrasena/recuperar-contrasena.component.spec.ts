import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import Swal from 'sweetalert2';

import { HTML_NGINX, PantallaAcceso, falloHttp } from '../../../testing/pantalla-acceso';
import { RecuperarContrasenaComponent } from './recuperar-contrasena.component';

const CORREO = 'ana.garcia@gmail.com';

describe('RecuperarContrasenaComponent', () => {
  let solicitar: jasmine.Spy;
  let pantalla: PantallaAcceso<RecuperarContrasenaComponent>;
  let swal: jasmine.Spy;

  beforeEach(() => {
    swal = spyOn(Swal, 'fire').and.resolveTo({} as never);
    solicitar = jasmine.createSpy().and.returnValue(of(undefined));
    pantalla = new PantallaAcceso(RecuperarContrasenaComponent, { solicitarResetContrasena: solicitar });
  });

  afterEach(() => {
    pantalla.esperarTextoLimpio();
    expect(swal).withContext('ningún aviso emergente').not.toHaveBeenCalled();
    pantalla.raiz.remove();
    TestBed.resetTestingModule();
  });

  it('formulario: título, correo, nota de Google y «Volver a iniciar sesión»', () => {
    expect(pantalla.titulo).toBe('¿Has olvidado tu contraseña?');
    expect(pantalla.campo('p-correo').autocomplete).toBe('username');
    expect(pantalla.campo('p-correo').type).toBe('email');
    expect(pantalla.textoBoton).toBe('Enviar enlace');
    expect(pantalla.hoja.querySelector('.nota')!.textContent).toContain('Podrás seguir entrando con Google.');
    expect(pantalla.secundarios).toEqual([['Volver a iniciar sesión', '/login']]);
  });

  it('vacío o mal escrito: error bajo el campo, con el foco, y no se envía', () => {
    expect(pantalla.boton.getAttribute('aria-disabled')).toBeNull();
    pantalla.enviar();
    expect(pantalla.error('p-correo')).toBe('Escribe tu correo.');
    expect(document.activeElement).toBe(pantalla.campo('p-correo'));
    expect(pantalla.campo('p-correo').getAttribute('aria-describedby')).toBe('e-p-correo');

    pantalla.escribir('p-correo', 'ana.garcia@gmail');
    expect(pantalla.error('p-correo')).toBe('');
    pantalla.enviar();
    expect(pantalla.error('p-correo')).toContain('Revisa el correo');
    expect(solicitar).not.toHaveBeenCalled();
  });

  it('enviando: botón ocupado y sin doble envío; después, el resultado, que no dice si hay cuenta', () => {
    const respuesta = new Subject<void>();
    solicitar.and.returnValue(respuesta);
    pantalla.escribir('p-correo', ` ${CORREO} `);
    pantalla.enviar();
    pantalla.enviar();
    expect(solicitar).toHaveBeenCalledOnceWith(CORREO);
    expect(pantalla.boton.getAttribute('aria-disabled')).toBe('true');
    expect(pantalla.textoBoton).toBe('Enviando…');

    respuesta.next();
    pantalla.pintar();
    expect(pantalla.titulo).toBe('Te hemos enviado un correo');
    expect(pantalla.focoEnTitulo).toBeTrue();
    expect(pantalla.texto).toBe(
      `Si hay una cuenta con ${CORREO}, te llegará un enlace para crear una contraseña nueva. Ábrelo cuanto antes: caduca pronto. Si no lo ves, mira en el correo no deseado.`
    );
    expect(pantalla.hoja.querySelector('form')).toBeNull();
    expect(pantalla.secundarios).toEqual([]);

    pantalla.pulsar();
    expect(pantalla.navigate).toHaveBeenCalledOnceWith(['/login']);
  });

  const casos: [string, number, unknown, string][] = [
    ['sin conexión', 0, null, 'No hemos podido enviar el correo. Comprueba tu conexión y vuelve a intentarlo.'],
    ['500', 500, { mensaje: 'NullPointerException' }, 'No hemos podido enviar el correo. Comprueba tu conexión y vuelve a intentarlo.'],
    ['429 (HTML de nginx)', 429, HTML_NGINX, 'Demasiados intentos. Espera un minuto y vuelve a intentarlo.'],
  ];
  for (const [nombre, status, cuerpo, aviso] of casos) {
    it(`error ${nombre}: aviso en la hoja, correo conservado y se puede reintentar`, () => {
      solicitar.and.returnValue(falloHttp(status, cuerpo));
      pantalla.escribir('p-correo', CORREO);
      pantalla.enviar();
      expect(pantalla.aviso).toBe(aviso);
      expect(pantalla.campo('p-correo').value).toBe(CORREO);
      expect(pantalla.boton.getAttribute('aria-disabled')).toBeNull();

      solicitar.and.returnValue(of(undefined));
      pantalla.enviar();
      expect(pantalla.titulo).toBe('Te hemos enviado un correo');
    });
  }

  it('400 (el servidor da el correo por mal escrito): error bajo el campo, no «conexión»', () => {
    solicitar.and.returnValue(falloHttp(400, { status: 400, error: 'Bad Request' }));
    pantalla.escribir('p-correo', 'ana..garcia@gmail.com');
    pantalla.enviar();
    expect(pantalla.error('p-correo')).toContain('Revisa el correo');
    expect(pantalla.aviso).toBe('');
    expect(document.activeElement).toBe(pantalla.campo('p-correo'));
  });
});
