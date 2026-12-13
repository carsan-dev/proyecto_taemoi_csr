import { Observable, Subject, of } from 'rxjs';
import Swal from 'sweetalert2';

import { HTML_NGINX, PantallaAcceso, falloHttp } from '../../../testing/pantalla-acceso';
import { CrearContrasenaComponent } from './crear-contrasena.component';

const CLAVE = 'Segura123';
const ENLACE_NO_VALE = { mensaje: 'El enlace ha caducado o ya se usó. Pide que te lo reenvíen.' };

describe('CrearContrasenaComponent', () => {
  const datos = { email: 'lucia@ejemplo.test', nombre: 'Lucía', escuela: 'Escuela de Prueba' };
  let auth: { datosInvitacion: jasmine.Spy; aceptarInvitacion: jasmine.Spy; resolverRutaInicio: jasmine.Spy };
  let pantalla: PantallaAcceso<CrearContrasenaComponent>;
  let swal: jasmine.Spy;

  beforeEach(() => {
    swal = spyOn(Swal, 'fire').and.resolveTo({} as never);
    auth = {
      datosInvitacion: jasmine.createSpy().and.returnValue(of(datos)),
      aceptarInvitacion: jasmine.createSpy().and.returnValue(of(['ROLE_PROFESOR'])),
      resolverRutaInicio: jasmine.createSpy().and.returnValue(of('/mis-grupos')),
    };
  });

  afterEach(() => {
    pantalla.esperarTextoLimpio();
    expect(swal).withContext('ningún aviso emergente').not.toHaveBeenCalled();
    pantalla.raiz.remove();
    metaReferrer()?.remove();
  });

  function montar(token: string | null = 'tok-123', respuesta: Observable<unknown> = of(datos)): void {
    auth.datosInvitacion.and.returnValue(respuesta);
    pantalla = new PantallaAcceso(CrearContrasenaComponent, auth, token);
  }
  function crear(clave = CLAVE, repetida = clave): void {
    pantalla.escribir('n-clave', clave);
    pantalla.escribir('n-repite', repetida);
    pantalla.enviar();
  }
  function esperarAlLogin(): void {
    pantalla.navigate.calls.reset();
    expect(pantalla.textoBoton).toBe('Iniciar sesión');
    pantalla.pulsar();
    expect(pantalla.navigate).toHaveBeenCalledOnceWith(['/login']);
  }
  function esperarCaducado(): void {
    expect(pantalla.titulo).toBe('Este enlace ha caducado');
    expect(pantalla.texto).toBe(
      'El enlace ha caducado o ya se usó. Pide a la escuela que te lo reenvíe. Si ya creaste tu contraseña, entra con ella.'
    );
    expect(pantalla.focoEnTitulo).toBeTrue();
    expect(pantalla.hoja.querySelector('form')).toBeNull();
    expect(pantalla.secundarios).toEqual([]);
    esperarAlLogin();
  }
  function metaReferrer(): HTMLMetaElement | null {
    return document.head.querySelector<HTMLMetaElement>('meta[name="referrer"]');
  }

  it('quita el token de la barra y del estado del router, y pide los datos con él', () => {
    montar();
    pantalla.esperarTokenFuera('/crear-contrasena');
    expect(auth.datosInvitacion).toHaveBeenCalledOnceWith('tok-123');
  });

  it('pone el meta referrer no-referrer mientras dura la página y lo quita al salir', () => {
    montar();
    expect(metaReferrer()?.content).toBe('no-referrer');
    pantalla.fixture.destroy();
    expect(metaReferrer()).toBeNull();
  });

  it('cargando: «Comprobando el enlace…», sin formulario; con los datos, saluda y enseña email y escuela', () => {
    const respuesta = new Subject<unknown>();
    montar('tok-123', respuesta);
    expect(pantalla.titulo).toBe('Crea tu contraseña');
    expect(pantalla.hoja.querySelector('[role=status]')!.textContent!.trim()).toBe('Comprobando el enlace…');
    expect(pantalla.hoja.querySelector('form')).toBeNull();

    respuesta.next(datos);
    pantalla.pintar();
    expect(pantalla.titulo).toBe('Crea tu contraseña');
    expect(pantalla.hoja.querySelector('[role=status]')).toBeNull();
    expect(pantalla.hoja.querySelector('.saludo')!.textContent).toBe('Hola, Lucía.');
    expect(pantalla.hoja.querySelector('.meta')!.textContent).toBe('lucia@ejemplo.test · Escuela de Prueba');
    expect(pantalla.textoBoton).toBe('Crear contraseña y entrar');
    expect(pantalla.secundarios).toEqual([['Ir a iniciar sesión', '/login']]);
  });

  it('enlace caducado o usado (400 al comprobarlo): sin formulario', () => {
    montar('tok-123', falloHttp(400, ENLACE_NO_VALE));
    esperarCaducado();
  });

  for (const token of [null, ' ']) {
    it(`sin token (${JSON.stringify(token)}): caducado, sin pedir nada`, () => {
      montar(token);
      expect(auth.datosInvitacion).not.toHaveBeenCalled();
      esperarCaducado();
    });
  }

  it('un fallo de red, del servidor o un 429 al comprobar el enlace ofrece reintentar, no lo da por caducado', () => {
    montar('tok-123', falloHttp(0));
    const sinComprobar = (texto: string) => {
      expect(pantalla.titulo).toBe('No hemos podido comprobar el enlace');
      expect(pantalla.texto).toBe(texto);
      expect(pantalla.focoEnTitulo).toBeTrue();
      expect(pantalla.textoBoton).toBe('Volver a intentarlo');
      expect(pantalla.secundarios).toEqual([['Ir a iniciar sesión', '/login']]);
      expect(pantalla.hoja.querySelector('form')).toBeNull();
    };
    sinComprobar('Comprueba tu conexión y vuelve a intentarlo.');
    auth.datosInvitacion.and.returnValue(falloHttp(500, { mensaje: 'boom' }));
    pantalla.pulsar();
    sinComprobar('Comprueba tu conexión y vuelve a intentarlo.');
    auth.datosInvitacion.and.returnValue(falloHttp(429, HTML_NGINX));
    pantalla.pulsar();
    sinComprobar('Demasiados intentos. Espera un minuto y vuelve a intentarlo.');

    const respuesta = new Subject<unknown>();
    auth.datosInvitacion.and.returnValue(respuesta);
    pantalla.pulsar();
    expect(pantalla.hoja.querySelector('[role=status]')).not.toBeNull();
    expect(pantalla.focoEnTitulo).withContext('el foco no se pierde con el botón').toBeTrue();
    respuesta.next(datos);
    pantalla.pintar();
    expect(auth.datosInvitacion.calls.allArgs()).toEqual([['tok-123'], ['tok-123'], ['tok-123'], ['tok-123']]);
    expect(pantalla.hoja.querySelector('form')).not.toBeNull();
  });

  it('contraseñas distintas o débiles: error bajo el campo, con el foco, y no se envía', () => {
    montar();
    expect(pantalla.boton.getAttribute('aria-disabled')).toBeNull();
    crear(CLAVE, 'Segura124');
    expect(pantalla.error('n-repite')).toBe('Las dos contraseñas no son iguales.');
    expect(document.activeElement).toBe(pantalla.campo('n-repite'));
    crear('debil');
    expect(pantalla.error('n-clave')).toBe('A la contraseña le falta algo de la lista.');
    expect(document.activeElement).toBe(pantalla.campo('n-clave'));
    expect(auth.aceptarInvitacion).not.toHaveBeenCalled();
  });

  it('con éxito entra directo donde lo haría el login; mientras, ocupado y sin doble envío', () => {
    const respuesta = new Subject<string[]>();
    auth.aceptarInvitacion.and.returnValue(respuesta);
    montar();
    crear();
    pantalla.enviar();
    expect(auth.aceptarInvitacion).toHaveBeenCalledOnceWith('tok-123', CLAVE, 'lucia@ejemplo.test');
    expect(pantalla.boton.getAttribute('aria-disabled')).toBe('true');
    expect(pantalla.textoBoton).toBe('Creando…');

    respuesta.next(['ROLE_PROFESOR']);
    pantalla.pintar();
    expect(auth.resolverRutaInicio).toHaveBeenCalledOnceWith(['ROLE_PROFESOR']);
    expect(pantalla.navigate).toHaveBeenCalledWith(['/mis-grupos']);
    expect(pantalla.boton.getAttribute('aria-disabled')).withContext('ocupado hasta salir: el enlace ya está usado').toBe('true');
  });

  it('creada, pero sin saber a dónde entrar (falla resolverRutaInicio): lo dice y lleva al login', () => {
    auth.resolverRutaInicio.and.returnValue(falloHttp(500));
    montar();
    crear();
    expect(pantalla.titulo).toBe('Tu contraseña está creada');
    expect(pantalla.texto).toBe('Ya puedes entrar con ella.');
    esperarAlLogin();
  });

  const navegaciones: [string, () => Promise<boolean>][] = [
    ['se cancela', () => Promise.resolve(false)],
    ['falla', () => Promise.reject(new Error('Loading chunk failed'))],
  ];
  for (const [nombre, resultado] of navegaciones) {
    it(`creada, pero la navegación final ${nombre}: suelta el botón y lleva a «Tu contraseña está creada»`, async () => {
      montar();
      pantalla.navigate.and.callFake(resultado);
      crear();
      expect(pantalla.textoBoton).toBe('Creando…');

      await Promise.resolve();
      await Promise.resolve();
      pantalla.pintar();
      expect(pantalla.titulo).toBe('Tu contraseña está creada');
      expect(pantalla.texto).toBe('Ya puedes entrar con ella.');
      esperarAlLogin();
    });
  }

  it('400 del enlace al aceptar (también si la primera respuesta se perdió): caducado', () => {
    auth.aceptarInvitacion.and.returnValue(falloHttp(0));
    montar();
    crear();
    expect(pantalla.aviso).toBe('No se ha podido crear la contraseña. Inténtalo de nuevo.');
    auth.aceptarInvitacion.and.returnValue(falloHttp(400, ENLACE_NO_VALE));
    pantalla.enviar();
    esperarCaducado();
    expect(pantalla.navigate).not.toHaveBeenCalledWith(['/mis-grupos']);
  });

  const motivos: [string, unknown, string][] = [
    ['con el motivo del servidor', { mensaje: 'Tu rol en esta escuela todavía no tiene acceso a la aplicación.' }, 'Tu rol en esta escuela todavía no tiene acceso a la aplicación.'],
    ['sin motivo legible', HTML_NGINX, 'Habla con la escuela.'],
  ];
  for (const [nombre, cuerpo, motivo] of motivos) {
    it(`403 al aceptar, ${nombre}: la contraseña está creada, pero sin acceso`, () => {
      auth.aceptarInvitacion.and.returnValue(falloHttp(403, cuerpo));
      montar();
      crear();
      expect(pantalla.titulo).toBe('Tu contraseña está creada');
      expect(pantalla.texto).toBe(`Pero todavía no puedes entrar. ${motivo}`);
      expect(pantalla.hoja.querySelector('form')).toBeNull();
      expect(pantalla.secundarios).toEqual([]);
      esperarAlLogin();
    });
  }

  const casos: [string, number, unknown, string][] = [
    ['400 de las reglas de la contraseña (sin `mensaje`)', 400, { status: 400, error: 'Bad Request' }, 'No se ha podido crear la contraseña. Revisa que la contraseña cumpla todo lo de la lista y vuelve a intentarlo.'],
    ['500 con texto', 500, 'NullPointerException <html>', 'No se ha podido crear la contraseña. Inténtalo de nuevo.'],
    ['429 (HTML de nginx)', 429, HTML_NGINX, 'Demasiados intentos. Espera un minuto y vuelve a intentarlo.'],
  ];
  for (const [nombre, status, cuerpo, aviso] of casos) {
    it(`error ${nombre}: aviso en la hoja, datos conservados y se puede reintentar`, () => {
      auth.aceptarInvitacion.and.returnValue(falloHttp(status, cuerpo));
      montar();
      crear();
      expect(pantalla.aviso).toBe(aviso);
      expect([pantalla.campo('n-clave').value, pantalla.campo('n-repite').value]).toEqual([CLAVE, CLAVE]);
      expect(pantalla.boton.getAttribute('aria-disabled')).toBeNull();

      auth.aceptarInvitacion.and.returnValue(of(['ROLE_PROFESOR']));
      pantalla.enviar();
      expect(pantalla.navigate).toHaveBeenCalledWith(['/mis-grupos']);
    });
  }
});
