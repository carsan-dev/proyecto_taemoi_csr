import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../core/http-context';
import { Catalogo } from '../../../features/catalogo/catalogo.models';
import { CatalogoService } from '../../../features/catalogo/catalogo.service';
import { AvisosService } from '../../avisos/avisos.service';
import { ponerTokensDePrueba } from '../../capas/tokens-prueba';
import { ConflictoEdicionService } from '../../conflicto/conflicto-edicion.service';
import { DialogoConflictoComponent } from '../../conflicto/dialogo-conflicto.component';
import { ConfirmacionService } from '../../dialogo/confirmacion.service';
import { TarifaEscuela, TarifasDeDeporte, importeDe, importeEnTexto, resumenTarifas, edicionDeTarifas } from './tarifas-escuela';
import { TarifasEscuelaComponent } from './tarifas-escuela.component';

const URL = `${environment.apiUrl}/admin/tarifas`;

function tarifa(id: number, nombre: string, extra: Partial<TarifaEscuela> = {}): TarifaEscuela {
  return {
    id,
    codigo: nombre.toUpperCase().replace(/\W+/g, '_'),
    nombre,
    importe: null,
    importePadre: null,
    importeHijo: null,
    porRol: false,
    activa: false,
    alumnos: 0,
    ...extra,
  };
}

/** Estado 12: escuela nueva, todo sin precio y desactivado. */
function escuelaNueva(): TarifasDeDeporte[] {
  return [
    {
      deporteCodigo: 'TAEKWONDO',
      deporteNombre: 'Taekwondo',
      tarifas: [tarifa(1, 'Adulto'), tarifa(2, 'Infantil'), tarifa(3, 'Hermanos'), tarifa(4, 'Padres e hijos', { porRol: true })],
    },
    { deporteCodigo: 'GIMNASIA', deporteNombre: 'Gimnasia acrobática', tarifas: [tarifa(10, 'Gimnasia acrobática')] },
  ];
}

/** Estado 14: escuela en marcha. */
function escuelaEnMarcha(): TarifasDeDeporte[] {
  return [
    {
      deporteCodigo: 'TAEKWONDO',
      deporteNombre: 'Taekwondo',
      tarifas: [
        tarifa(1, 'Adulto', { importe: 32, activa: true, alumnos: 23 }),
        tarifa(2, 'Familiar', { importe: 0, activa: true, alumnos: 6 }),
        tarifa(3, 'Infantil', { importe: 30, activa: true, alumnos: 64 }),
        tarifa(4, 'Padres e hijos', { porRol: true, importePadre: 28, importeHijo: 26, activa: true, alumnos: 4 }),
      ],
    },
  ];
}

/** Lo leído de una tarifa sin precio y desactivada. */
const SIN_PRECIO = { importe: null, importePadre: null, importeHijo: null, activa: false };

describe('tarifas-escuela (lógica)', () => {
  it('importes con coma o punto, hasta dos decimales; vacío es sin precio', () => {
    expect(importeDe('30,00')).toBe(30);
    expect(importeDe('25.5')).toBe(25.5);
    expect(importeDe(' 0 ')).toBe(0);
    expect(importeDe('')).toBeNull();
    expect(importeDe('-3')).toBeNaN();
    expect(importeDe('3,456')).toBeNaN();
    expect(importeDe('abc')).toBeNaN();
    expect(importeEnTexto(30)).toBe('30,00');
    expect(importeEnTexto(null)).toBe('');
  });

  it('resumen: «0 de 4 activas» y «0 de 1 activa»', () => {
    const lista = escuelaNueva();
    const e = edicionDeTarifas(lista);
    expect(resumenTarifas(lista[0], e)).toBe('0 de 4 activas');
    expect(resumenTarifas(lista[1], e)).toBe('0 de 1 activa');
  });
});

describe('TarifasEscuelaComponent (catálogo común, estados 12-15)', () => {
  let fixture: ComponentFixture<TarifasEscuelaComponent>;
  let http: HttpTestingController;
  let avisos: jasmine.SpyObj<AvisosService>;
  let confirmar: jasmine.Spy;
  let catalogo: jasmine.SpyObj<CatalogoService>;
  let quitarTokens: () => void;

  beforeEach(() => {
    catalogo = jasmine.createSpyObj('Catalogo', ['recargar']);
    catalogo.recargar.and.returnValue(of({} as Catalogo));
    avisos = jasmine.createSpyObj('Avisos', ['exito', 'error', 'info']);
    confirmar = jasmine.createSpy('confirmar').and.resolveTo({ confirmado: false, valor: null });
    TestBed.configureTestingModule({
      imports: [TarifasEscuelaComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AvisosService, useValue: avisos },
        { provide: ConfirmacionService, useValue: { confirmar } },
        { provide: CatalogoService, useValue: catalogo },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    quitarTokens = ponerTokensDePrueba();
    // La ventana, ya cargada: el `import()` del navegador tarda más que `asentar()`.
    const conflictos = TestBed.inject(ConflictoEdicionService) as unknown as { cargarComponente: () => Promise<unknown> };
    conflictos.cargarComponente = () => Promise.resolve(DialogoConflictoComponent);
  });

  afterEach(() => {
    fixture?.destroy();
    quitarTokens();
    http.verify();
  });

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const texto = (n: Element | null | undefined): string => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const fila = (codigo: string): HTMLElement => el().querySelector<HTMLElement>(`[data-tarifa="${codigo}"]`)!;
  const campo = (id: number, c = 'importe'): HTMLInputElement => el().querySelector<HTMLInputElement>(`#tar-${id}-${c}`)!;
  const interruptor = (codigo: string): HTMLButtonElement => fila(codigo).querySelector<HTMLButtonElement>('[role="switch"]')!;
  const barra = (): HTMLElement | null => el().querySelector<HTMLElement>('.conf__cambios');

  function abrir(lista: TarifasDeDeporte[]): void {
    fixture = TestBed.createComponent(TarifasEscuelaComponent);
    fixture.detectChanges();
    const req = http.expectOne(URL);
    expect(req.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    req.flush(lista);
    fixture.detectChanges();
  }

  function escribir(c: HTMLInputElement, valor: string): void {
    c.value = valor;
    c.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function pulsar(b: HTMLElement): void {
    b.click();
    fixture.detectChanges();
  }

  it('estado 12: un bloque por deporte, el primero abierto; sin precio, el interruptor no se activa y lo explica', () => {
    abrir(escuelaNueva());
    const cabeceras = Array.from(el().querySelectorAll('.conf-dep__cab'));
    expect(cabeceras.map((c) => c.getAttribute('aria-expanded'))).toEqual(['true', 'false']);
    expect(texto(cabeceras[0].querySelector('.conf-dep__resumen'))).toBe('0 de 4 activas');
    expect(texto(cabeceras[1].querySelector('.conf-dep__resumen'))).toBe('0 de 1 activa');
    expect(campo(1).placeholder).toBe('Sin precio');
    expect(campo(1).value).toBe('');
    expect(interruptor('ADULTO').getAttribute('aria-disabled')).toBe('true');
    expect(texto(interruptor('ADULTO'))).toContain('Pon un precio para activarla');
    expect(texto(interruptor('PADRES_E_HIJOS'))).toContain('Pon los dos precios para activarla');
    expect(campo(4, 'importePadre')).not.toBeNull();
    expect(campo(4, 'importeHijo')).not.toBeNull();
    expect(texto(fila('PADRES_E_HIJOS'))).toContain('Padre o madre');
    expect(texto(fila('PADRES_E_HIJOS'))).toContain('Hijo o hija');
    expect(texto(fila('ADULTO').querySelector('.tar-alumnos'))).toBe('');
    expect(barra()).toBeNull();
  });

  it('estado 13: precios y activación cuentan por campo; activar sin precio pide el precio en el campo', fakeAsync(() => {
    abrir(escuelaNueva());
    escribir(campo(1), '30,00');
    escribir(campo(2), '25,00');
    expect(interruptor('INFANTIL').getAttribute('aria-disabled')).toBeNull();
    pulsar(interruptor('INFANTIL'));
    expect(interruptor('INFANTIL').getAttribute('aria-checked')).toBe('true');
    expect(texto(barra()!.querySelector('strong'))).toBe('3 cambios sin guardar');
    expect(texto(el().querySelector('.conf-dep__resumen'))).toBe('1 de 4 activas');
    expect(texto(fila('ADULTO'))).toContain('Modificado');
    pulsar(interruptor('HERMANOS'));
    tick();
    expect(interruptor('HERMANOS').getAttribute('aria-checked')).toBe('false');
    expect(campo(3).classList).toContain('es-error');
    expect(campo(3).getAttribute('aria-invalid')).toBe('true');
    expect(texto(fila('HERMANOS').querySelector('.tar-error'))).toBe('Pon un precio para activarla');
    escribir(campo(3), '20');
    expect(fila('HERMANOS').querySelector('.tar-error')).toBeNull();
  }));

  it('Padres e hijos: con un solo precio sigue sin poder activarse', fakeAsync(() => {
    abrir(escuelaNueva());
    escribir(campo(4, 'importePadre'), '28');
    expect(interruptor('PADRES_E_HIJOS').getAttribute('aria-disabled')).toBe('true');
    pulsar(interruptor('PADRES_E_HIJOS'));
    tick();
    expect(campo(4, 'importeHijo').classList).toContain('es-error');
    expect(texto(fila('PADRES_E_HIJOS').querySelector('.tar-error'))).toBe('Pon los dos precios para activarla');
    escribir(campo(4, 'importeHijo'), '26');
    pulsar(interruptor('PADRES_E_HIJOS'));
    expect(interruptor('PADRES_E_HIJOS').getAttribute('aria-checked')).toBe('true');
  }));

  it('estado 14: avisos en la fila al desactivar con alumnos y al cambiar el precio; 0,00 € vale', () => {
    abrir(escuelaEnMarcha());
    expect(campo(2).value).toBe('0,00');
    expect(interruptor('FAMILIAR').getAttribute('aria-checked')).toBe('true');
    expect(texto(fila('ADULTO').querySelector('.tar-alumnos'))).toBe('23 alumnos');
    expect(el().querySelector('.tar-aviso')).toBeNull();
    pulsar(interruptor('ADULTO'));
    expect(texto(fila('ADULTO').querySelector('.tar-aviso'))).toBe('Los 23 alumnos que la tienen la conservan; no se podrá elegir para nadie más.');
    escribir(campo(3), '32,00');
    expect(texto(fila('INFANTIL').querySelector('.tar-aviso'))).toBe(
      'Los 64 alumnos que ya la tienen siguen pagando su cuota actual. El precio nuevo se aplica en las altas y cambios de tarifa a partir de ahora.'
    );
    escribir(campo(3), '30');
    expect(fila('INFANTIL').querySelector('.tar-aviso')).toBeNull();
    expect(texto(barra()!.querySelector('strong'))).toBe('1 cambio sin guardar');
  });

  it('estado 15: Guardar envía solo las cambiadas, avisa «Tarifas guardadas.» y quita la barra', () => {
    abrir(escuelaNueva());
    escribir(campo(1), '30,5');
    pulsar(interruptor('ADULTO'));
    escribir(campo(4, 'importePadre'), '28');
    pulsar(el().querySelector<HTMLButtonElement>('[data-guardar]')!);
    const req = http.expectOne(URL);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual([
      { id: 1, importe: 30.5, importePadre: null, importeHijo: null, activa: true, antes: SIN_PRECIO },
      { id: 4, importe: null, importePadre: 28, importeHijo: null, activa: false, antes: SIN_PRECIO },
    ]);
    const devuelto = escuelaNueva();
    devuelto[0].tarifas[0] = { ...devuelto[0].tarifas[0], importe: 30.5, activa: true };
    devuelto[0].tarifas[3] = { ...devuelto[0].tarifas[3], importePadre: 28 };
    req.flush(devuelto);
    fixture.detectChanges();
    expect(avisos.exito).toHaveBeenCalledWith('Tarifas guardadas.');
    // Los precios nuevos llegan al catálogo de la sesión (la ficha y el alta rellenan la cuantía con él).
    expect(catalogo.recargar).toHaveBeenCalledTimes(1);
    expect(barra()).toBeNull();
    expect(campo(1).value).toBe('30,50');
  });

  /** Pulsa «Guardar» y devuelve el `PUT`. */
  function enviar(): TestRequest {
    pulsar(el().querySelector<HTMLButtonElement>('[data-guardar]')!);
    const req = http.expectOne(URL);
    expect(req.request.method).toBe('PUT');
    return req;
  }

  it('cada tarifa cambiada lleva lo que se leyó de ella: precio, los dos de Padres e hijos y activa', () => {
    const lista = escuelaEnMarcha();
    // El general de una tarifa por rol solo se lee: va igual en los dos lados.
    lista[0].tarifas[3] = { ...lista[0].tarifas[3], importe: 27.5 };
    abrir(lista);
    escribir(campo(1), '40');
    escribir(campo(1), '35');
    pulsar(interruptor('FAMILIAR'));
    escribir(campo(4, 'importeHijo'), '');
    escribir(campo(4, 'importeHijo'), '24,5');
    expect(JSON.stringify(enviar().request.body)).toBe(
      JSON.stringify([
        {
          id: 1, importe: 35, importePadre: null, importeHijo: null, activa: true,
          antes: { importe: 32, importePadre: null, importeHijo: null, activa: true },
        },
        {
          id: 2, importe: 0, importePadre: null, importeHijo: null, activa: false,
          antes: { importe: 0, importePadre: null, importeHijo: null, activa: true },
        },
        {
          id: 4, importe: 27.5, importePadre: 28, importeHijo: 24.5, activa: true,
          antes: { importe: 27.5, importePadre: 28, importeHijo: 26, activa: true },
        },
      ])
    );
  });

  it('tras guardar, lo leído es la respuesta: el segundo guardado compara con ella y no repone el precio anterior', () => {
    abrir(escuelaEnMarcha());
    pulsar(interruptor('ADULTO'));
    const devuelto = escuelaEnMarcha();
    // Otra persona había subido el precio de Adulto y el de Infantil.
    devuelto[0].tarifas[0] = { ...devuelto[0].tarifas[0], importe: 36, activa: false };
    devuelto[0].tarifas[2] = { ...devuelto[0].tarifas[2], importe: 33 };
    enviar().flush(devuelto);
    fixture.detectChanges();
    expect(barra()).toBeNull();
    expect(campo(1).value).toBe('36,00');
    pulsar(interruptor('ADULTO'));
    expect(enviar().request.body).toEqual([
      {
        id: 1, importe: 36, importePadre: null, importeHijo: null, activa: true,
        antes: { importe: 36, importePadre: null, importeHijo: null, activa: false },
      },
    ]);
  });

  it('un 409 relee y pregunta cuál se guarda; volver conserva lo escrito y lo leído, y guardar otra vez vuelve a preguntar', async () => {
    abrir(escuelaEnMarcha());
    escribir(campo(1), '35');
    pulsar(interruptor('INFANTIL'));
    escribir(campo(4, 'importePadre'), '29');
    let peticion = enviar();
    const cuerpo = JSON.stringify(peticion.request.body);
    expect(peticion.request.body.map((t: { antes: unknown }) => t.antes)).toEqual([
      { importe: 32, importePadre: null, importeHijo: null, activa: true },
      { importe: 30, importePadre: null, importeHijo: null, activa: true },
      { importe: null, importePadre: 28, importeHijo: 26, activa: true },
    ]);
    for (const vez of [1, 2]) {
      rechazar(peticion);
      expect(fixture.componentInstance.guardando).withContext('mientras relee').toBeTrue();
      await releer(conCambios({ 1: { importe: 38 } }));
      expect(etiquetas()).toEqual(['Adulto']);
      expect(valores()).toEqual(['35,00 €', '38,00 €']);
      expect(intro()).toBe('Elige qué se guarda. Tus otros cambios se guardan también.');
      pulsar(volver());
      expect(ventana()).toBeNull();
      expect(avisos.error).not.toHaveBeenCalled();
      expect(avisos.exito).not.toHaveBeenCalled();
      expect(catalogo.recargar).not.toHaveBeenCalled();
      expect(campo(1).value).toBe('35');
      expect(campo(1).disabled).toBeFalse();
      expect(interruptor('INFANTIL').getAttribute('aria-checked')).toBe('false');
      expect(campo(4, 'importePadre').value).toBe('29');
      expect(texto(barra()!.querySelector('strong'))).toBe('3 cambios sin guardar');
      expect(fixture.componentInstance.guardando).toBeFalse();
      // Repetir no se salta el conflicto: sigue comparando con lo que se leyó.
      peticion = enviar();
      expect(JSON.stringify(peticion.request.body)).withContext(`vez ${vez}`).toBe(cuerpo);
    }
  });

  // ------------------------------------------------------------------ otra persona cambió lo mismo (pieza 5)

  const MENSAJE_409 =
    'Otra persona ha cambiado el precio de la tarifa «Adulto» mientras la tenías abierta. No se ha guardado nada: copia lo que hayas escrito y recarga la página.';
  const FALLO = 'No se pudieron guardar las tarifas.';
  const ventana = (): HTMLElement | null => document.querySelector<HTMLElement>('pn-dialogo-conflicto');
  const etiquetas = (): string[] => Array.from(ventana()!.querySelectorAll('legend')).map(texto);
  /** De cada dato, lo mío y lo de ahora. */
  const valores = (): string[] => Array.from(ventana()!.querySelectorAll('.conflicto__valor')).map(texto);
  const intro = (): string => texto(ventana()!.querySelector('.conflicto__intro'));
  const volver = (): HTMLButtonElement => ventana()!.querySelector<HTMLButtonElement>('.conflicto__volver')!;
  const guardarVentana = (): HTMLButtonElement => ventana()!.querySelector<HTMLButtonElement>('.conflicto__guardar')!;
  const unaPeticion = (metodo: 'GET' | 'PUT'): TestRequest => http.expectOne((r) => r.url === URL && r.method === metodo);
  const sinPeticiones = (): void => http.expectNone(URL);

  function elegir(etiqueta: string, cual: 'mio' | 'ahora'): void {
    const dato = Array.from(ventana()!.querySelectorAll('fieldset')).find((f) => texto(f.querySelector('legend')) === etiqueta)!;
    dato.querySelector<HTMLInputElement>(`input[value="${cual}"]`)!.click();
  }

  async function asentar(): Promise<void> {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
    if (!fixture.componentRef.hostView.destroyed) {
      fixture.detectChanges();
    }
  }

  function rechazar(peticion: TestRequest): void {
    peticion.flush({ mensaje: MENSAJE_409, codigo: 'EDICION_SIMULTANEA', campos: ['importe'] }, { status: 409, statusText: 'Conflict' });
  }

  /** La escuela en marcha con lo que otra persona cambió en cada tarifa, por su id. */
  function conCambios(cambios: Record<number, Partial<TarifaEscuela>>, lista = escuelaEnMarcha()): TarifasDeDeporte[] {
    return lista.map((d) => ({ ...d, tarifas: d.tarifas.map((t) => ({ ...t, ...cambios[t.id] })) }));
  }

  async function releer(lista: TarifasDeDeporte[]): Promise<void> {
    unaPeticion('GET').flush(lista);
    await asentar();
  }

  /** Pone Adulto a 35 a la vez que otra persona lo pone a 38, y deja la ventana abierta. */
  async function conVentana(): Promise<void> {
    abrir(escuelaEnMarcha());
    escribir(campo(1), '35');
    rechazar(enviar());
    await releer(conCambios({ 1: { importe: 38 } }));
    expect(ventana()).not.toBeNull();
  }

  async function guardarLoElegido(): Promise<void> {
    guardarVentana().click();
    await asentar();
  }

  async function reenviarLoMio(): Promise<TestRequest> {
    elegir('Adulto', 'mio');
    await guardarLoElegido();
    return unaPeticion('PUT');
  }

  it('varias tarifas en conflicto y una mía sin él: pregunta por todas y reenvía solo las que cambian, con lo de ahora completo en «antes»', async () => {
    abrir(escuelaEnMarcha());
    escribir(campo(1), '35');
    escribir(campo(2), '5');
    escribir(campo(3), '31');
    escribir(campo(4, 'importePadre'), '29');
    escribir(campo(4, 'importeHijo'), '27');
    rechazar(enviar());
    // El 409 solo nombra una: la ventana pregunta por las tres. En Adulto, además, la otra persona la desactivó.
    const ahora = conCambios({
      1: { importe: 38, activa: false },
      3: { importe: 33 },
      4: { importe: 25, importePadre: 30, importeHijo: 26 },
    });
    await releer(ahora);
    expect(etiquetas()).toEqual(['Adulto', 'Infantil', 'Padres e hijos · Padre o madre']);
    expect(valores()).toEqual(['35,00 €', '38,00 €', '31,00 €', '33,00 €', '29,00 €', '30,00 €']);
    expect(intro()).toBe('Elige qué se guarda. Tus otros cambios se guardan también.');
    elegir('Adulto', 'mio');
    elegir('Infantil', 'ahora');
    expect(guardarVentana().getAttribute('aria-disabled')).withContext('falta una').toBe('true');
    elegir('Padres e hijos · Padre o madre', 'ahora');
    await guardarLoElegido();
    const r = unaPeticion('PUT');
    expect(JSON.stringify(r.request.body)).toBe(
      JSON.stringify([
        {
          id: 1, importe: 35, importePadre: null, importeHijo: null, activa: false,
          antes: { importe: 38, importePadre: null, importeHijo: null, activa: false },
        },
        {
          id: 2, importe: 5, importePadre: null, importeHijo: null, activa: true,
          antes: { importe: 0, importePadre: null, importeHijo: null, activa: true },
        },
        {
          id: 4, importe: 25, importePadre: 30, importeHijo: 27, activa: true,
          antes: { importe: 25, importePadre: 30, importeHijo: 26, activa: true },
        },
      ])
    );
    r.flush(conCambios({ 1: { importe: 35 }, 2: { importe: 5 }, 4: { importeHijo: 27 } }, ahora));
    await asentar();
    expect(ventana()).toBeNull();
    expect(avisos.exito).toHaveBeenCalledOnceWith('Tarifas guardadas.');
    expect(avisos.error).not.toHaveBeenCalled();
    expect(catalogo.recargar).toHaveBeenCalledTimes(1);
    expect(barra()).toBeNull();
    expect([campo(1), campo(2), campo(3), campo(4, 'importePadre'), campo(4, 'importeHijo')].map((c) => c.value)).toEqual(
      ['35,00', '5,00', '33,00', '30,00', '27,00']
    );
    expect(interruptor('ADULTO').getAttribute('aria-checked')).toBe('false');
  });

  it('por rol: cada precio con su nombre, y solo se envía el que elegí mío', async () => {
    abrir(escuelaEnMarcha());
    escribir(campo(4, 'importePadre'), '29');
    escribir(campo(4, 'importeHijo'), '27');
    rechazar(enviar());
    await releer(conCambios({ 4: { importePadre: 30, importeHijo: 24 } }));
    expect(etiquetas()).toEqual(['Padres e hijos · Padre o madre', 'Padres e hijos · Hijo o hija']);
    expect(valores()).toEqual(['29,00 €', '30,00 €', '27,00 €', '24,00 €']);
    elegir('Padres e hijos · Padre o madre', 'ahora');
    elegir('Padres e hijos · Hijo o hija', 'mio');
    await guardarLoElegido();
    expect(unaPeticion('PUT').request.body).toEqual([
      {
        id: 4, importe: null, importePadre: 30, importeHijo: 27, activa: true,
        antes: { importe: null, importePadre: 30, importeHijo: 24, activa: true },
      },
    ]);
  });

  it('sin precio y con más de 2 decimales: se ven enteros y viajan sin redondear', async () => {
    abrir(escuelaEnMarcha());
    escribir(campo(1), '35');
    pulsar(interruptor('ADULTO'));
    escribir(campo(3), '31');
    pulsar(interruptor('INFANTIL'));
    rechazar(enviar());
    await releer(conCambios({ 1: { importe: 38.125 }, 3: { importe: null } }));
    expect(etiquetas()).toEqual(['Adulto', 'Infantil']);
    expect(valores()).toEqual(['35,00 €', '38,125 €', '31,00 €', 'Sin precio']);
    elegir('Adulto', 'ahora');
    elegir('Infantil', 'ahora');
    await guardarLoElegido();
    expect(unaPeticion('PUT').request.body).toEqual([
      {
        id: 1, importe: 38.125, importePadre: null, importeHijo: null, activa: false,
        antes: { importe: 38.125, importePadre: null, importeHijo: null, activa: true },
      },
      {
        id: 3, importe: null, importePadre: null, importeHijo: null, activa: false,
        antes: { importe: null, importePadre: null, importeHijo: null, activa: true },
      },
    ]);
  });

  it('el mismo nombre en dos deportes lleva el deporte; el que no se repite, no', async () => {
    const lista = escuelaEnMarcha();
    lista.push({ deporteCodigo: 'KICKBOXING', deporteNombre: 'Kickboxing', tarifas: [tarifa(10, 'Adulto', { codigo: 'KB', importe: 20 })] });
    abrir(lista);
    escribir(campo(1), '35');
    escribir(campo(3), '31');
    pulsar(el().querySelectorAll<HTMLElement>('.conf-dep__cab')[1]);
    escribir(campo(10), '21');
    rechazar(enviar());
    await releer(conCambios({ 1: { importe: 38 }, 3: { importe: 33 }, 10: { importe: 22 } }, lista));
    expect(etiquetas()).toEqual(['Adulto · Taekwondo', 'Infantil', 'Adulto · Kickboxing']);
    elegir('Adulto · Taekwondo', 'ahora');
    elegir('Infantil', 'ahora');
    elegir('Adulto · Kickboxing', 'mio');
    await guardarLoElegido();
    expect(unaPeticion('PUT').request.body).toEqual([
      {
        id: 10, importe: 21, importePadre: null, importeHijo: null, activa: false,
        antes: { importe: 22, importePadre: null, importeHijo: null, activa: false },
      },
    ]);
  });

  it('elegir en todo lo de ahora no envía una lista vacía: la pantalla queda con lo de ahora, sin aviso de éxito', async () => {
    await conVentana();
    elegir('Adulto', 'ahora');
    await guardarLoElegido();
    sinPeticiones();
    expect(ventana()).toBeNull();
    expect(avisos.exito).not.toHaveBeenCalled();
    expect(avisos.error).not.toHaveBeenCalled();
    expect(campo(1).value).toBe('38,00');
    expect(barra()).toBeNull();
    expect(fixture.componentInstance.guardando).toBeFalse();
    // La ficha y el alta rellenan la cuantía con el catálogo: también tiene que llevar el precio de ahora.
    expect(catalogo.recargar).toHaveBeenCalledTimes(1);
    escribir(campo(1), '39');
    expect(enviar().request.body[0].antes.importe).toBe(38);
  });

  it('la otra persona ya dejó todo como yo: guardado, sin enviar una lista vacía', async () => {
    abrir(escuelaEnMarcha());
    escribir(campo(1), '35');
    rechazar(enviar());
    await releer(conCambios({ 1: { importe: 35 }, 3: { importe: 33 } }));
    sinPeticiones();
    expect(ventana()).toBeNull();
    expect(avisos.exito).toHaveBeenCalledOnceWith('Tarifas guardadas.');
    expect([campo(1).value, campo(3).value]).toEqual(['35,00', '33,00']);
    expect(barra()).toBeNull();
  });

  it('sin conflicto al releer: reenvía sin preguntar solo la que aún cambia, con lo de ahora en lo que no toqué', async () => {
    abrir(escuelaEnMarcha());
    escribir(campo(1), '35');
    pulsar(interruptor('INFANTIL'));
    rechazar(enviar());
    await releer(conCambios({ 1: { importe: 35 }, 3: { importe: 33 } }));
    expect(ventana()).toBeNull();
    expect(unaPeticion('PUT').request.body).toEqual([
      {
        id: 3, importe: 33, importePadre: null, importeHijo: null, activa: false,
        antes: { importe: 33, importePadre: null, importeHijo: null, activa: true },
      },
    ]);
  });

  it('una tarifa enviada que ya no está: dice el motivo, no reenvía el resto y conserva lo escrito', async () => {
    abrir(escuelaEnMarcha());
    escribir(campo(1), '35');
    escribir(campo(3), '31');
    rechazar(enviar());
    const ahora = escuelaEnMarcha();
    ahora[0].tarifas = ahora[0].tarifas.filter((t) => t.id !== 3);
    await releer(ahora);
    sinPeticiones();
    expect(ventana()).toBeNull();
    expect(avisos.error).toHaveBeenCalledOnceWith('Hay una tarifa que no está en la lista de la escuela.');
    expect(avisos.exito).not.toHaveBeenCalled();
    expect([campo(1).value, campo(3).value]).toEqual(['35', '31']);
    expect(fixture.componentInstance.guardando).toBeFalse();
  });

  it('segundo 409 tras elegir: pregunta otra vez con lo nuevo y dice por qué', async () => {
    await conVentana();
    rechazar(await reenviarLoMio());
    await releer(conCambios({ 1: { importe: 39, activa: false } }));
    expect(intro()).toBe('Ha vuelto a cambiar mientras elegías. Elige qué se guarda.');
    expect(valores()).toEqual(['35,00 €', '39,00 €']);
    expect(ventana()!.querySelector('input:checked')).toBeNull();
    expect((await reenviarLoMio()).request.body).toEqual([
      {
        id: 1, importe: 35, importePadre: null, importeHijo: null, activa: false,
        antes: { importe: 39, importePadre: null, importeHijo: null, activa: false },
      },
    ]);
  });

  it('si no se puede releer (red, 500 o respuesta vacía), «Reintentar» sigue y no dice que ha vuelto a cambiar', async () => {
    abrir(escuelaEnMarcha());
    escribir(campo(1), '35');
    rechazar(enviar());
    const fallos: ((r: TestRequest) => void)[] = [
      (r) => r.error(new ProgressEvent('error')),
      (r) => r.flush({}, { status: 500, statusText: 'Error' }),
      (r) => r.flush(null),
    ];
    for (const fallar of fallos) {
      fallar(unaPeticion('GET'));
      await asentar();
      expect(texto(ventana()!.querySelector('.conflicto__fallo p'))).toContain('No se ha podido ver');
      ventana()!.querySelector<HTMLButtonElement>('.conflicto__fallo button')!.click();
    }
    await releer(conCambios({ 1: { importe: 38 } }));
    expect(intro()).toBe('Elige qué se guarda.');
    expect(valores()).toEqual(['35,00 €', '38,00 €']);
  });

  it('el reenvío falla con 400 e id: cierra la ventana, avisa y marca la fila', async () => {
    await conVentana();
    const mensaje = 'Pon un precio para activar «Adulto».';
    (await reenviarLoMio()).flush({ mensaje, id: 1, codigo: 'ADULTO' }, { status: 400, statusText: 'Bad Request' });
    await asentar();
    expect(ventana()).toBeNull();
    expect(avisos.error).toHaveBeenCalledOnceWith(mensaje);
    expect(campo(1).classList).toContain('es-error');
    expect(texto(fila('ADULTO').querySelector('.tar-error'))).toBe(mensaje);
    expect(campo(1).value).toBe('35');
  });

  it('el reenvío falla con 404, 500 o red caída: cierra la ventana, avisa y conserva lo escrito y lo leído', async () => {
    const ausente = 'Hay una tarifa que no está en la lista de la escuela.';
    const casos: [string, (r: TestRequest) => void][] = [
      [ausente, (r) => r.flush({ mensaje: ausente }, { status: 404, statusText: 'No' })],
      [FALLO, (r) => r.flush(null, { status: 500, statusText: 'Error' })],
      [FALLO, (r) => r.error(new ProgressEvent('error'))],
    ];
    for (const [motivo, fallar] of casos) {
      await conVentana();
      fallar(await reenviarLoMio());
      await asentar();
      expect(ventana()).toBeNull();
      expect(avisos.error).toHaveBeenCalledOnceWith(motivo);
      expect(avisos.exito).not.toHaveBeenCalled();
      expect(catalogo.recargar).not.toHaveBeenCalled();
      expect(campo(1).value).toBe('35');
      expect(fixture.componentInstance.guardando).toBeFalse();
      expect(enviar().request.body[0].antes.importe).toBe(32);
      avisos.error.calls.reset();
      fixture.destroy();
    }
  });

  it('doble clic en «Guardar» de la ventana, un solo reenvío; con ella abierta, la pantalla no guarda por su cuenta', async () => {
    await conVentana();
    pulsar(el().querySelector<HTMLButtonElement>('[data-guardar]')!);
    fixture.componentInstance.guardar();
    sinPeticiones();
    elegir('Adulto', 'mio');
    guardarVentana().click();
    guardarVentana().click();
    fixture.componentInstance.guardar();
    unaPeticion('PUT');
    expect(texto(guardarVentana())).toBe('Guardando…');
  });

  it('puedeSalir y beforeunload siguen preguntando con la ventana abierta y durante el reenvío; seguir editando no la cierra', async () => {
    await conVentana();
    const preguntan = async () => {
      confirmar.calls.reset();
      expect(await fixture.componentInstance.puedeSalir()).toBeFalse();
      expect(confirmar).toHaveBeenCalledTimes(1);
      // Sin lanzarlo en la ventana: Karma lo tomaría por una recarga de la página.
      const cierre = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
      fixture.componentInstance.antesDeDescargar(cierre);
      expect(cierre.defaultPrevented).toBeTrue();
      expect(ventana()).not.toBeNull();
    };
    await preguntan();
    const r = await reenviarLoMio();
    await preguntan();
    r.flush(conCambios({ 1: { importe: 35 } }));
    await asentar();
    expect(await fixture.componentInstance.puedeSalir()).toBeTrue();
  });

  it('salir durante la relectura o con la ventana abierta: la cancela o la cierra, y no envía nada', async () => {
    abrir(escuelaEnMarcha());
    escribir(campo(1), '35');
    rechazar(enviar());
    const lectura = unaPeticion('GET');
    fixture.destroy();
    expect(lectura.cancelled).toBeTrue();
    await conVentana();
    fixture.destroy();
    await asentar();
    expect(ventana()).toBeNull();
    sinPeticiones();
    expect(avisos.exito).not.toHaveBeenCalled();
  });

  it('salir con un guardado en camino no lo cancela: avisa una vez del resultado, sin ventana ni relectura', async () => {
    const casos: { aviso: 'exito' | 'error'; mensaje: string; responder: (r: TestRequest) => void }[] = [
      { aviso: 'exito', mensaje: 'Tarifas guardadas.', responder: (r) => r.flush(conCambios({ 1: { importe: 35 } })) },
      { aviso: 'error', mensaje: MENSAJE_409, responder: rechazar },
      { aviso: 'error', mensaje: FALLO, responder: (r) => r.flush(null, { status: 500, statusText: 'Error' }) },
    ];
    for (const { aviso, mensaje, responder } of casos) {
      for (const esReenvio of [false, true]) {
        let r: TestRequest;
        if (esReenvio) {
          await conVentana();
          r = await reenviarLoMio();
        } else {
          abrir(escuelaEnMarcha());
          escribir(campo(1), '35');
          r = enviar();
        }
        fixture.destroy();
        expect(r.cancelled).toBeFalse();
        responder(r);
        await asentar();
        expect(ventana()).toBeNull();
        sinPeticiones();
        expect(avisos[aviso]).withContext(`${mensaje} ${esReenvio}`).toHaveBeenCalledOnceWith(mensaje);
        expect(avisos[aviso === 'exito' ? 'error' : 'exito']).not.toHaveBeenCalled();
        expect(catalogo.recargar).toHaveBeenCalledTimes(aviso === 'exito' ? 1 : 0);
        avisos.exito.calls.reset();
        avisos.error.calls.reset();
        catalogo.recargar.calls.reset();
      }
    }
  });

  it('un precio mal escrito o una activa sin precio no se envían', fakeAsync(() => {
    abrir(escuelaEnMarcha());
    escribir(campo(1), '3,456');
    escribir(campo(3), '');
    pulsar(el().querySelector<HTMLButtonElement>('[data-guardar]')!);
    tick();
    http.expectNone(URL);
    expect(texto(fila('ADULTO').querySelector('.tar-error'))).toBe('Escribe el precio en euros, por ejemplo 30,00.');
    expect(texto(fila('INFANTIL').querySelector('.tar-error'))).toBe('Pon un precio para activarla');
  }));

  it('un 400 del API se avisa con su mensaje y lo escrito se queda', () => {
    abrir(escuelaEnMarcha());
    escribir(campo(1), '35');
    pulsar(el().querySelector<HTMLButtonElement>('[data-guardar]')!);
    http.expectOne(URL).flush({ mensaje: 'Pon un precio para activar «Adulto».' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(avisos.error).toHaveBeenCalledWith('Pon un precio para activar «Adulto».');
    expect(campo(1).value).toBe('35');
    expect(barra()).not.toBeNull();
    expect(catalogo.recargar).not.toHaveBeenCalled();
  });

  it('un 400 con {id} marca el campo de esa tarifa en su fila y abre su bloque', fakeAsync(() => {
    const lista = escuelaEnMarcha();
    lista.push({ deporteCodigo: 'GIMNASIA', deporteNombre: 'Gimnasia acrobática', tarifas: [tarifa(10, 'Gimnasia acrobática', { codigo: 'GIMNASIA', importe: 20 })] });
    abrir(lista);
    expect(el().querySelectorAll('.conf-dep__cab')[1].getAttribute('aria-expanded')).toBe('false');
    escribir(campo(1), '35');
    pulsar(el().querySelector<HTMLButtonElement>('[data-guardar]')!);
    http
      .expectOne(URL)
      .flush({ mensaje: 'Pon un precio para activar «Gimnasia acrobática».', id: 10, codigo: 'GIMNASIA' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    tick();
    expect(el().querySelectorAll('.conf-dep__cab')[1].getAttribute('aria-expanded')).toBe('true');
    expect(campo(10).classList).toContain('es-error');
    expect(texto(fila('GIMNASIA').querySelector('.tar-error'))).toBe('Pon un precio para activar «Gimnasia acrobática».');
    expect(document.activeElement).toBe(campo(10));
    expect(campo(1).value).toBe('35');
  }));

  it('Descartar vuelve a lo guardado; salir con cambios pide confirmación', async () => {
    abrir(escuelaEnMarcha());
    expect(await fixture.componentInstance.puedeSalir()).toBeTrue();
    escribir(campo(1), '35');
    expect(await fixture.componentInstance.puedeSalir()).toBeFalse();
    expect(confirmar).toHaveBeenCalledWith(jasmine.objectContaining({ mensaje: 'Tienes 1 cambio sin guardar. Si sales, se pierden.' }));
    pulsar(el().querySelector<HTMLButtonElement>('[data-descartar]')!);
    expect(barra()).toBeNull();
    expect(campo(1).value).toBe('32,00');
  });

  it('error al cargar: bloque de error con Reintentar', () => {
    fixture = TestBed.createComponent(TarifasEscuelaComponent);
    fixture.detectChanges();
    http.expectOne(URL).flush(null, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(texto(el().querySelector('pn-bloque-error'))).toContain('No se han podido leer las tarifas.');
  });
});
