import { ComponentRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EMPTY, Subject, Subscription } from 'rxjs';

import { itSinReloj } from '../../testing/reloj-prueba';
import { ponerTokensDePrueba } from '../capas/tokens-prueba';
import { DatoAusenteError, mismoPrecio } from './comparar-edicion';
import { ConflictoEdicionService, DatoDePantalla, DesenlaceConflicto, PeticionConflicto } from './conflicto-edicion.service';
import { DialogoConflictoComponent } from './dialogo-conflicto.component';

interface Producto {
  nombre: string;
  precio: number | null;
  notas: string | null;
}

const LEIDO: Producto = { nombre: 'Peto', precio: 30, notas: null };
const conflicto409 = (n = 1) => ({ status: 409, error: { codigo: 'EDICION_SIMULTANEA', mensaje: `Conflicto ${n}` } });
const DATOS: DatoDePantalla<Producto>[] = [
  { clave: 'nombre', campos: ['nombre'], etiqueta: 'Nombre', mostrar: (p) => ({ texto: p.nombre }) },
  {
    clave: 'precio',
    campos: ['precio'],
    etiqueta: 'Precio',
    iguales: (a, b) => mismoPrecio(a.precio, b.precio),
    mostrar: (p) => ({ texto: p.precio === null ? 'Sin precio' : `${p.precio} €` }),
  },
  { clave: 'notas', campos: ['notas'], etiqueta: 'Notas', mostrar: (p) => ({ texto: p.notas ?? 'Sin notas', largo: true }) },
];

type Carga = () => Promise<typeof DialogoConflictoComponent>;

describe('ConflictoEdicionService (pieza 5)', () => {
  let servicio: ConflictoEdicionService;
  let quitarTokens: () => void;
  let boton: HTMLButtonElement;
  let lecturas: Subject<Producto>[];
  let envios: { valores: Producto; antes: Producto; respuesta: Subject<string> }[];
  let desenlaces: DesenlaceConflicto<Producto, string>[];
  let completado: boolean;
  let ocupado: boolean[];
  let suscripcion: Subscription;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    servicio = TestBed.inject(ConflictoEdicionService);
    // El `import()` del navegador resuelve fuera del reloj simulado: aquí, ya cargado.
    ponerCarga(() => Promise.resolve(DialogoConflictoComponent));
    quitarTokens = ponerTokensDePrueba();
    boton = document.createElement('button');
    document.body.appendChild(boton);
    boton.focus();
    lecturas = [];
    envios = [];
    desenlaces = [];
    ocupado = [];
    completado = false;
  });

  afterEach(() => {
    suscripcion?.unsubscribe();
    boton.remove();
    quitarTokens();
    expect(ventana()).toBeNull();
  });

  const ponerCarga = (carga: Carga) => ((servicio as unknown as { cargarComponente: Carga }).cargarComponente = carga);
  const asentar = () => new Promise<void>((r) => setTimeout(r));
  const ventana = () => document.querySelector<HTMLElement>('pn-dialogo-conflicto');
  const el = <E extends HTMLElement>(selector: string) => ventana()!.querySelector<E>(selector)!;
  const guardar = () => el<HTMLButtonElement>('.conflicto__guardar');
  const textos = () => Array.from(ventana()!.querySelectorAll('.conflicto__valor')).map((v) => v.textContent);
  const elegir = (etiqueta: string, i: 0 | 1) => {
    const grupo = Array.from(ventana()!.querySelectorAll('fieldset')).find((f) => f.querySelector('legend')!.textContent === etiqueta)!;
    grupo.querySelectorAll('input')[i].click();
  };

  function empezar(mio: Producto, extra: Partial<PeticionConflicto<Producto, string>> = {}): void {
    suscripcion = servicio
      .resolver<Producto, string>({
        error: conflicto409(),
        leido: LEIDO,
        mio,
        datos: DATOS,
        volver: 'Volver al producto',
        leer: () => {
          const lectura = new Subject<Producto>();
          lecturas.push(lectura);
          return lectura;
        },
        enviar: (valores, antes) => {
          const respuesta = new Subject<string>();
          envios.push({ valores, antes, respuesta });
          return respuesta;
        },
        alOcupar: (o) => ocupado.push(o),
        ...extra,
      })
      .subscribe({ next: (d) => desenlaces.push(d), complete: () => (completado = true) });
  }

  const releido = async (ahora: Producto) => {
    lecturas[lecturas.length - 1].next(ahora);
    await asentar();
  };
  const rechazado = async (n: number) => {
    envios[envios.length - 1].respuesta.error(conflicto409(n));
    await asentar();
  };
  const aceptado = async () => {
    envios[envios.length - 1].respuesta.next('ok');
    await asentar();
  };

  it('no hace nada hasta que alguien se suscribe', () => {
    const leer = jasmine.createSpy('leer');
    servicio.resolver({ error: null, leido: LEIDO, mio: LEIDO, datos: DATOS, volver: '', leer, enviar: () => EMPTY });
    expect(leer).not.toHaveBeenCalled();
  });

  itSinReloj('sin conflicto reenvía una vez, sin preguntar, con lo de ahora en lo que no toqué', async () => {
    empezar({ ...LEIDO, precio: 35 });
    const ahora = { nombre: 'Peto azul', precio: 30, notas: 'Suya' };
    await releido(ahora);

    expect(ventana()).toBeNull();
    expect(envios.map(({ valores, antes }) => ({ valores, antes }))).toEqual([
      { valores: { nombre: 'Peto azul', precio: 35, notas: 'Suya' }, antes: ahora },
    ]);
    await aceptado();
    expect(desenlaces).toEqual([{ tipo: 'guardado', valores: envios[0].valores, envio: { respuesta: 'ok' } }]);
    expect(completado).toBeTrue();
  });

  itSinReloj('si las dos personas escribieron lo mismo, cuenta como guardado y no envía nada', async () => {
    empezar({ ...LEIDO, precio: 35 });
    await releido({ ...LEIDO, precio: 35 });
    expect(envios.length).toBe(0);
    expect(desenlaces).toEqual([{ tipo: 'guardado', valores: { ...LEIDO, precio: 35 } }]);
  });

  itSinReloj('pregunta por el conflicto, no envía sin elegir y guarda lo elegido con mis otros cambios', async () => {
    empezar({ nombre: 'Peto rojo', precio: 35, notas: null });
    const ahora = { nombre: 'Peto', precio: 38, notas: 'Suya' };
    await releido(ahora);

    expect(textos()).toEqual(['35 €', '38 €']);
    expect(el('.conflicto__intro').textContent).toContain('Tus otros cambios se guardan también.');
    expect(ocupado).toEqual([false]);
    guardar().click();
    expect(envios.length).withContext('sin elegir').toBe(0);

    elegir('Precio', 0);
    guardar().click();
    expect(ocupado).toEqual([false, true]);
    expect(guardar().textContent).toContain('Guardando…');
    expect(envios[0].valores).toEqual({ nombre: 'Peto rojo', precio: 35, notas: 'Suya' });
    expect(envios[0].antes).toEqual(ahora);

    await aceptado();
    expect(ventana()).toBeNull();
    expect(document.activeElement).toBe(boton);
    expect(desenlaces.map((d) => d.tipo)).toEqual(['guardado']);
  });

  itSinReloj('una elección que falte no se envía aunque la ventana la deje pasar', async () => {
    empezar({ ...LEIDO, precio: 35 });
    await releido({ ...LEIDO, precio: 38 });
    componente().guardar.emit({});
    expect(envios.length).toBe(0);
    expect(desenlaces.map((d) => d.tipo)).toEqual(['error']);
  });

  itSinReloj('elegir en todo lo de la otra persona no envía nada', async () => {
    empezar({ ...LEIDO, precio: 35 });
    const ahora = { ...LEIDO, precio: 38 };
    await releido(ahora);
    elegir('Precio', 1);
    guardar().click();
    expect(envios.length).toBe(0);
    expect(desenlaces).toEqual([{ tipo: 'sinCambios', ahora }]);
  });

  itSinReloj('un doble clic en «Guardar» es un solo envío', async () => {
    empezar({ ...LEIDO, precio: 35 });
    await releido({ ...LEIDO, precio: 38 });
    elegir('Precio', 0);
    guardar().click();
    guardar().click();
    expect(envios.length).toBe(1);
    // Aunque los dos clics lleguen antes de que la ventana se pinte ocupada.
    componente().guardar.emit({ precio: 'mio' });
    expect(envios.length).toBe(1);
  });

  itSinReloj('segundo 409: elegí lo de la otra persona, lo cambia otra vez, y no se envía un valor viejo como mío', async () => {
    empezar({ nombre: 'Peto rojo', precio: 35, notas: null });
    await releido({ nombre: 'Peto azul', precio: 38, notas: null });
    elegir('Nombre', 0);
    elegir('Precio', 1);
    guardar().click();
    expect(envios[0].valores).toEqual({ nombre: 'Peto rojo', precio: 38, notas: null });

    // Lo deja como estaba al principio: con la primera lectura como base, 35 o 38 volverían a parecer cosa mía.
    await rechazado(2);
    await releido({ nombre: 'Peto azul', precio: 30, notas: null });

    expect(envios.length).toBe(2);
    expect(envios[1].valores).toEqual({ nombre: 'Peto rojo', precio: 30, notas: null });
    expect(envios[1].antes).toEqual({ nombre: 'Peto azul', precio: 30, notas: null });
    await aceptado();
    expect(desenlaces.map((d) => d.tipo)).toEqual(['guardado']);
  });

  itSinReloj('segundo 409: elegí lo mío y la otra persona lo cambia otra vez, así que se vuelve a preguntar con lo nuevo', async () => {
    empezar({ ...LEIDO, precio: 35 });
    await releido({ ...LEIDO, precio: 38 });
    elegir('Precio', 0);
    guardar().click();
    await rechazado(2);
    // Vuelve al valor que leí al principio: tampoco se pisa sin preguntar.
    await releido({ ...LEIDO, precio: 30 });

    expect(envios.length).toBe(1);
    expect(textos()).toEqual(['35 €', '30 €']);
    expect(el('input:checked')).toBeNull();
    expect(ocupado).toEqual([false, true, false]);
    elegir('Precio', 0);
    guardar().click();
    expect(envios[1].valores.precio).toBe(35);
    expect(envios[1].antes.precio).toBe(30);
    await aceptado();
  });

  itSinReloj('un segundo 409 sin haber preguntado enseña la ventana si ahora sí hay conflicto', async () => {
    empezar({ ...LEIDO, precio: 35 });
    await releido({ ...LEIDO, notas: 'Suya' });
    await rechazado(2);
    await releido({ ...LEIDO, notas: 'Suya', precio: 38 });
    expect(envios.length).toBe(1);
    expect(textos()).toEqual(['35 €', '38 €']);
  });

  itSinReloj('«Ha vuelto a cambiar» solo sale tras elegir y otro 409: ni al principio, ni tras un reenvío sin preguntar', async () => {
    const intro = () => el('.conflicto__intro').textContent;
    const HA_VUELTO = 'Ha vuelto a cambiar mientras elegías.';
    empezar({ ...LEIDO, precio: 35 });
    await releido({ ...LEIDO, precio: 38 });
    expect(intro()).withContext('primer 409').not.toContain(HA_VUELTO);
    suscripcion.unsubscribe();

    empezar({ ...LEIDO, precio: 35 });
    await releido({ ...LEIDO, notas: 'Suya' });
    await rechazado(2);
    await releido({ ...LEIDO, notas: 'Suya', precio: 38 });
    expect(intro()).withContext('segundo 409 sin haber elegido').not.toContain(HA_VUELTO);

    elegir('Precio', 0);
    guardar().click();
    await rechazado(3);
    await releido({ ...LEIDO, notas: 'Suya', precio: 39 });
    expect(intro()).withContext('otro 409 después de elegir').toContain(HA_VUELTO);
  });

  itSinReloj('no reenvía sin preguntar más de una vez por pulsación: al segundo 409 sin conflicto, error', async () => {
    empezar({ ...LEIDO, precio: 35 });
    await releido({ ...LEIDO, notas: 'Una' });
    await rechazado(2);
    await releido({ ...LEIDO, notas: 'Dos' });
    expect(envios.length).toBe(1);
    expect(desenlaces).toEqual([{ tipo: 'error', error: conflicto409(2) }]);
  });

  itSinReloj('pulsar «Guardar» en la ventana da derecho a otro reenvío, y solo a uno', async () => {
    empezar({ ...LEIDO, precio: 35 });
    await releido({ ...LEIDO, precio: 38 });
    elegir('Precio', 0);
    guardar().click();
    await rechazado(2);
    await releido({ ...LEIDO, precio: 38, notas: 'Una' });
    expect(envios.length).toBe(2);
    await rechazado(3);
    await releido({ ...LEIDO, precio: 38, notas: 'Dos' });
    expect(envios.length).toBe(2);
    expect(desenlaces).toEqual([{ tipo: 'error', error: conflicto409(3) }]);
  });

  itSinReloj('si la lectura falla lo dice y «Reintentar» sigue donde estaba', async () => {
    empezar({ ...LEIDO, precio: 35 });
    lecturas[0].error({ status: 0 });
    await asentar();
    expect(el('.conflicto__fallo p').textContent).toContain('No se ha podido ver');
    expect(envios.length).toBe(0);

    const reintentar = () => el<HTMLButtonElement>('.conflicto__fallo button');
    reintentar().click();
    reintentar().click();
    expect(lecturas.length).withContext('un clic, una lectura').toBe(2);
    lecturas[1].error({ status: 500 });
    await asentar();
    expect(reintentar().textContent!.trim()).toBe('Reintentar');
    reintentar().click();
    await releido({ ...LEIDO, precio: 38 });
    expect(textos()).toEqual(['35 €', '38 €']);
    expect(ocupado).toEqual([false, true, false, true, false]);
  });

  itSinReloj('una lectura que acaba sin nada cuenta como fallida', async () => {
    empezar({ ...LEIDO, precio: 35 }, { leer: () => EMPTY });
    await asentar();
    expect(el('.conflicto__fallo')).not.toBeNull();
  });

  itSinReloj('si ya no existe, o le falta un dato, acaba en error sin reenviar el resto', async () => {
    empezar({ ...LEIDO, precio: 35 });
    lecturas[0].error({ status: 404 });
    await asentar();
    expect(desenlaces).toEqual([{ tipo: 'error', error: { status: 404 } }]);

    desenlaces = [];
    empezar({ ...LEIDO, nombre: 'Otro', precio: 35 });
    await releido({ nombre: 'Peto', notas: null } as unknown as Producto);
    expect(envios.length).toBe(0);
    expect((desenlaces[0] as { error: unknown }).error).toBeInstanceOf(DatoAusenteError);
  });

  for (const status of [401, 403]) {
    itSinReloj(`un ${status} al releer acaba en error, también tras «Reintentar», y cierra la ventana`, async () => {
      empezar({ ...LEIDO, precio: 35 });
      lecturas[0].error({ status });
      await asentar();
      expect(ventana()).toBeNull();
      expect(desenlaces).toEqual([{ tipo: 'error', error: { status } }]);

      desenlaces = [];
      empezar({ ...LEIDO, precio: 35 });
      lecturas[1].error({ status: 0 });
      await asentar();
      el<HTMLButtonElement>('.conflicto__fallo button').click();
      lecturas[2].error({ status });
      await asentar();
      expect(ventana()).toBeNull();
      expect(desenlaces).toEqual([{ tipo: 'error', error: { status } }]);
      expect(envios.length).toBe(0);
    });
  }

  itSinReloj('otro error al reenviar cierra la ventana y se lo da a la pantalla', async () => {
    empezar({ ...LEIDO, precio: 35 });
    await releido({ ...LEIDO, precio: 38 });
    elegir('Precio', 0);
    guardar().click();
    envios[0].respuesta.error({ status: 500 });
    await asentar();
    expect(ventana()).toBeNull();
    expect(desenlaces).toEqual([{ tipo: 'error', error: { status: 500 } }]);
  });

  itSinReloj('volver acaba en «cerrado» sin enviar; mientras guarda no se cierra', async () => {
    empezar({ ...LEIDO, precio: 35 });
    await releido({ ...LEIDO, precio: 38 });
    elegir('Precio', 0);
    el('.conflicto__volver').click();
    expect(envios.length).toBe(0);
    expect(desenlaces).toEqual([{ tipo: 'cerrado' }]);

    desenlaces = [];
    empezar({ ...LEIDO, precio: 35 });
    await releido({ ...LEIDO, precio: 38 });
    elegir('Precio', 0);
    guardar().click();
    componente().cerrar.emit();
    expect(ventana()).not.toBeNull();
    expect(desenlaces).toEqual([]);
    await aceptado();
  });

  itSinReloj('cancelar cierra la ventana, sin desenlace y sin cortar un guardado ya enviado', async () => {
    empezar({ ...LEIDO, precio: 35 });
    await releido({ ...LEIDO, precio: 38 });
    elegir('Precio', 0);
    guardar().click();
    suscripcion.unsubscribe();
    expect(ventana()).toBeNull();
    expect(envios[0].respuesta.observed).toBeTrue();
    await rechazado(2);
    expect(lecturas.length).withContext('nadie sigue el flujo').toBe(1);
    expect(desenlaces).toEqual([]);
  });

  itSinReloj('cancelar durante la lectura o la carga de la ventana no la abre después', async () => {
    empezar({ ...LEIDO, precio: 35 });
    suscripcion.unsubscribe();
    expect(lecturas[0].observed).toBeFalse();

    let cargar!: (c: typeof DialogoConflictoComponent) => void;
    ponerCarga(() => new Promise((r) => (cargar = r)));
    empezar({ ...LEIDO, precio: 35 });
    await releido({ ...LEIDO, precio: 38 });
    suscripcion.unsubscribe();
    cargar(DialogoConflictoComponent);
    await asentar();
    expect(ventana()).toBeNull();
  });

  itSinReloj('si la ventana no carga ni al segundo intento, acaba en error con el 409 original', async () => {
    let cargas = 0;
    ponerCarga(() => (cargas++, Promise.reject(new Error('sin conexión'))));
    empezar({ ...LEIDO, precio: 35 });
    await releido({ ...LEIDO, precio: 38 });
    expect(cargas).toBe(2);
    expect(desenlaces).toEqual([{ tipo: 'error', error: conflicto409(1) }]);
  });

  itSinReloj('lo que se escriba en la pantalla después de guardar no entra en el reenvío', async () => {
    const mio = { ...LEIDO, precio: 35 };
    empezar(mio);
    mio.precio = 99;
    await releido({ ...LEIDO, notas: 'Suya' });
    expect(envios[0].valores.precio).toBe(35);
  });

  it('carga la ventana de verdad con import()', async () => {
    const carga = (ConflictoEdicionService.prototype as unknown as { cargarComponente: Carga }).cargarComponente;
    expect(await carga.call(servicio)).toBe(DialogoConflictoComponent);
  });

  function componente(): DialogoConflictoComponent {
    const ng = (globalThis as unknown as { ng: { getComponent(e: Element): ComponentRef<unknown>['instance'] } }).ng;
    return ng.getComponent(ventana()!) as DialogoConflictoComponent;
  }
});
