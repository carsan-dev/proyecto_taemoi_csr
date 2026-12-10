import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../core/http-context';
import { Catalogo } from '../../../features/catalogo/catalogo.models';
import { CatalogoService } from '../../../features/catalogo/catalogo.service';
import { AvisosService } from '../../avisos/avisos.service';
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
  });

  afterEach(() => http.verify());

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
      { id: 1, importe: 30.5, importePadre: null, importeHijo: null, activa: true },
      { id: 4, importe: null, importePadre: 28, importeHijo: null, activa: false },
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
