import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed, fakeAsync, flush } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { FichaDeporte, GradoMolde } from '../../../servicios/plataforma/deportes-plataforma.service';
import { AvisosService } from '../../avisos/avisos.service';
import { ConfirmacionService } from '../../dialogo/confirmacion.service';
import { MarcaEscuelaPanelService } from '../../marca-escuela-panel.service';
import { salirSinGuardarGuard } from '../../productos-alumno/salir-sin-guardar.guard';
import { DeportesPlataformaComponent } from './deportes-plataforma.component';
import { FichaDeporteComponent } from './ficha-deporte.component';

const BASE = `${environment.apiUrl}/plataforma/deportes`;

@Component({ standalone: true, template: '<p>Otra</p>' })
class OtraFalsa {}

function grado(id: number, nombre: string, extra: Partial<GradoMolde> = {}): GradoMolde {
  return {
    id,
    codigo: nombre.toUpperCase().replace(/\W+/g, '_'),
    nombre,
    orden: id,
    color1: '#FFFFFF',
    color2: null,
    aplicaA: 'TODOS',
    requiereExamen: true,
    mesesMinimosMenor: 4,
    mesesMinimosAdulto: 3,
    ...extra,
  };
}

function ficha(extra: Partial<FichaDeporte> = {}): FichaDeporte {
  return {
    id: 1,
    codigo: 'TAEKWONDO',
    nombre: 'Taekwondo',
    tieneGrados: true,
    edadAdulto: 16,
    permiteCompeticion: true,
    requiereLicencia: true,
    activo: true,
    actualizadoEn: null,
    grados: [
      grado(1, 'BLANCO'),
      grado(2, 'BLANCO-AMARILLO', { color2: '#FFD700', aplicaA: 'MENORES', mesesMinimosAdulto: null }),
      grado(3, 'AMARILLO', { color1: '#FFD700' }),
    ],
    escuelas: [
      { id: 1, nombre: 'Moiskimdo' },
      { id: 2, nombre: 'Taekwondo Sierra Sur' },
    ],
    ...extra,
  };
}

describe('FichaDeporteComponent (catálogo común, estados 3-5)', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  let avisos: jasmine.SpyObj<AvisosService>;
  let confirmar: jasmine.Spy;

  beforeEach(async () => {
    avisos = jasmine.createSpyObj('Avisos', ['exito', 'error', 'info']);
    confirmar = jasmine.createSpy('confirmar').and.resolveTo({ confirmado: false, valor: null });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'plataformaDeportes', component: OtraFalsa },
          { path: 'plataformaDeportes/:id', component: FichaDeporteComponent, canDeactivate: [salirSinGuardarGuard] },
          { path: 'plataformaEscuelas', component: OtraFalsa },
          { path: 'otra', component: OtraFalsa },
        ]),
        { provide: AvisosService, useValue: avisos },
        { provide: ConfirmacionService, useValue: { confirmar } },
        { provide: MarcaEscuelaPanelService, useValue: { marca: () => of(null), urlLogo: () => null } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  const el = () => harness.routeNativeElement as HTMLElement;
  const q = <T extends HTMLElement>(s: string) => el().querySelector<T>(s)!;
  const texto = (s: string) => (el().querySelector(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const barra = () => el().querySelector<HTMLElement>('.pl-barra');

  async function abrir(respuesta: FichaDeporte = ficha()): Promise<FichaDeporteComponent> {
    const pantalla = await harness.navigateByUrl('/plataformaDeportes/1', FichaDeporteComponent);
    http.expectOne(`${BASE}/1`).flush(respuesta);
    harness.detectChanges();
    return pantalla;
  }

  function escribir(selector: string, valor: string): void {
    const entrada = q<HTMLInputElement>(selector);
    entrada.value = valor;
    entrada.dispatchEvent(new Event('input'));
    harness.detectChanges();
  }

  function pulsar(selector: string): void {
    q<HTMLButtonElement>(selector).click();
    harness.detectChanges();
  }

  it('estado 3: datos, grados en orden y entradilla con las escuelas', async () => {
    await abrir();
    expect(texto('h1')).toBe('Taekwondo');
    expect(texto('[data-entradilla]')).toContain('Moiskimdo y Taekwondo Sierra Sur');
    expect(q<HTMLInputElement>('#fd-nombre').value).toBe('Taekwondo');
    expect(el().querySelectorAll('.fd-grado').length).toBe(3);
    expect(q<HTMLButtonElement>('[data-seg="tieneGrados-si"]').getAttribute('aria-checked')).toBe('true');
    expect(barra()).toBeNull();
  });

  it('d591: el mes de adultos de un grado solo de menores está deshabilitado', async () => {
    await abrir();
    expect(q<HTMLInputElement>('#fd-adulto-g2').disabled).toBeTrue();
    expect(q<HTMLInputElement>('#fd-menor-g2').disabled).toBeFalse();
    const select = el().querySelectorAll<HTMLSelectElement>('.fd-grado__aplica select')[0];
    select.value = 'ADULTOS';
    select.dispatchEvent(new Event('change'));
    harness.detectChanges();
    expect(q<HTMLInputElement>('#fd-menor-g1').disabled).toBeTrue();
    expect(q<HTMLInputElement>('#fd-menor-g1').value).toBe('');
  });

  it('estado 4: cada cambio suma en la barra; quitar deja el grado tachado con Deshacer', async () => {
    await abrir();
    escribir('#fd-nombre-g3', 'AMARILLO NUEVO');
    expect(barra()).not.toBeNull();
    expect(texto('.pl-barra__resumen')).toBe('1 cambio sin guardar. Las escuelas no cambian hasta que sincronices.');
    pulsar('[data-quitar="g1"]');
    expect(texto('.fd-grado--quitado')).toContain('Se quitará al guardar');
    expect(texto('.pl-barra__resumen')).toContain('2 cambios sin guardar.');
    pulsar('[data-deshacer="g1"]');
    expect(el().querySelector('.fd-grado--quitado')).toBeNull();
    pulsar('[data-anadir], #fd-anadir');
    expect(texto('.pl-barra__resumen')).toContain('2 cambios sin guardar.');
    expect(texto('.fd-pastilla')).toContain('Nuevo');
    pulsar('[data-descartar]');
    expect(barra()).toBeNull();
    expect(el().querySelectorAll('.fd-grado').length).toBe(3);
  });

  it('subir y bajar: el primero no sube y el último no baja', async () => {
    await abrir();
    expect(q<HTMLButtonElement>('[data-mover="subir"][data-grado="g1"]').disabled).toBeTrue();
    expect(q<HTMLButtonElement>('[data-mover="bajar"][data-grado="g3"]').disabled).toBeTrue();
    pulsar('[data-mover="bajar"][data-grado="g1"]');
    const nombres = Array.from(el().querySelectorAll<HTMLInputElement>('.fd-grado__nombre input')).map((i) => i.value);
    expect(nombres).toEqual(['BLANCO-AMARILLO', 'BLANCO', 'AMARILLO']);
    expect(barra()).not.toBeNull();
  });

  it('el cinturón abre el editor de color y el hex cambia el color', async () => {
    await abrir();
    pulsar('#fd-cinto-g1');
    expect(q('#fd-cinto-g1').getAttribute('aria-expanded')).toBe('true');
    expect(el().querySelector('#fd-editor-color')).not.toBeNull();
    escribir('#fd-c2-g1', '#c8102e');
    expect(texto('.fd-pastilla')).toBe('Color cambiado');
  });

  it('validación: sin nombre no guarda, avisa y marca el campo', async () => {
    await abrir();
    escribir('#fd-nombre', '  ');
    pulsar('[data-guardar]');
    expect(avisos.error).toHaveBeenCalledWith('El nombre del deporte es obligatorio.');
    expect(q('#fd-nombre').getAttribute('aria-invalid')).toBe('true');
    http.expectNone(`${BASE}/1`);
  });

  it('estado 5: guarda con PUT, quita la barra y avisa de que las escuelas no cambian hasta sincronizar', async () => {
    await abrir();
    escribir('#fd-menor-g1', '5');
    pulsar('[data-guardar]');
    const req = http.expectOne(`${BASE}/1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body.grados[0]).toEqual(jasmine.objectContaining({ id: 1, mesesMinimosMenor: 5, mesesMinimosAdulto: 3 }));
    req.flush(ficha({ grados: [grado(1, 'BLANCO', { mesesMinimosMenor: 5 }), ...ficha().grados.slice(1)] }));
    harness.detectChanges();
    expect(barra()).toBeNull();
    const [mensaje, accion] = avisos.exito.calls.mostRecent().args;
    expect(mensaje).toBe('Taekwondo guardado. Las 2 escuelas que lo imparten no cambian hasta que sincronices.');
    expect(accion?.texto).toBe('Ver escuelas');
  });

  it('un 400 de la API deja lo escrito y avisa con su mensaje', async () => {
    await abrir();
    escribir('#fd-menor-g1', '5');
    pulsar('[data-guardar]');
    http.expectOne(`${BASE}/1`).flush({ mensaje: 'Los meses van de 0 a 120.' }, { status: 400, statusText: 'Bad Request' });
    harness.detectChanges();
    expect(avisos.error).toHaveBeenCalledWith('Los meses van de 0 a 120.');
    expect(q<HTMLInputElement>('#fd-menor-g1').value).toBe('5');
    expect(barra()).not.toBeNull();
  });

  it('error al cargar: bloque de error con Reintentar', async () => {
    await harness.navigateByUrl('/plataformaDeportes/1', FichaDeporteComponent);
    http.expectOne(`${BASE}/1`).flush(null, { status: 500, statusText: 'Error' });
    harness.detectChanges();
    expect(el().querySelector('pn-bloque-error')).not.toBeNull();
  });

  it('nuevo deporte: ficha vacía sin grados y alta con POST', async () => {
    await harness.navigateByUrl('/plataformaDeportes/nuevo', FichaDeporteComponent);
    harness.detectChanges();
    http.expectNone(`${BASE}/nuevo`);
    expect(texto('h1')).toBe('Nuevo deporte');
    escribir('#fd-nombre', 'Pilates');
    escribir('#fd-edad', '16');
    pulsar('[data-seg="tieneGrados-no"]');
    pulsar('[data-seg="permiteCompeticion-no"]');
    pulsar('[data-seg="requiereLicencia-no"]');
    expect(el().querySelector('.fd-grados')).toBeNull();
    pulsar('[data-guardar]');
    const req = http.expectOne(BASE);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(
      jasmine.objectContaining({ nombre: 'Pilates', tieneGrados: false, edadAdulto: 16, permiteCompeticion: false, requiereLicencia: false, grados: [] })
    );
    const navegar = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    req.flush(ficha({ id: 7, nombre: 'Pilates', tieneGrados: false, grados: [], escuelas: [] }));
    harness.detectChanges();
    expect(avisos.exito).toHaveBeenCalledWith('Pilates guardado.');
    expect(navegar).toHaveBeenCalledWith(['/plataformaDeportes', 7], { replaceUrl: true });
  });

  it('salir con cambios pide confirmación; sin ellos sale', fakeAsync(() => {
    void abrir();
    flush();
    escribir('#fd-nombre', 'Taekwondo WT');
    let salio: boolean | undefined;
    void TestBed.inject(Router).navigateByUrl('/otra').then((r) => (salio = r));
    flush();
    expect(confirmar).toHaveBeenCalled();
    expect(salio).toBeFalse();
  }));
});

describe('DeportesPlataformaComponent (catálogo común, estado 2)', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'plataformaDeportes', component: DeportesPlataformaComponent },
          { path: 'plataformaDeportes/:id', component: OtraFalsa },
        ]),
        { provide: MarcaEscuelaPanelService, useValue: { marca: () => of(null), urlLogo: () => null } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  const el = () => harness.routeNativeElement as HTMLElement;
  const texto = (s: string) => (el().querySelector(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();

  it('lista el catálogo con grados y escuelas, y «Nuevo deporte»', async () => {
    await harness.navigateByUrl('/plataformaDeportes', DeportesPlataformaComponent);
    expect(el().querySelector('.pl-esqueleto')).not.toBeNull();
    http.expectOne(BASE).flush([
      { id: 1, codigo: 'TAEKWONDO', nombre: 'Taekwondo', tieneGrados: true, grados: 19, activo: true, orden: 1, escuelas: [{ id: 1, nombre: 'Moiskimdo' }, { id: 2, nombre: 'Sierra Sur' }] },
      { id: 2, codigo: 'PILATES', nombre: 'Pilates', tieneGrados: false, grados: 0, activo: true, orden: 2, escuelas: [] },
    ]);
    harness.detectChanges();
    expect(texto('.pl-contador')).toBe('2 deportes');
    expect(texto('[data-deporte="TAEKWONDO"]')).toContain('19 grados');
    expect(texto('[data-deporte="TAEKWONDO"]')).toContain('Moiskimdo y Sierra Sur');
    expect(texto('[data-deporte="PILATES"]')).toContain('Sin grados');
    expect(texto('[data-deporte="PILATES"]')).toContain('Ninguna escuela');
    expect(el().querySelector('[data-nuevo-deporte]')?.getAttribute('href')).toBe('/plataformaDeportes/nuevo');
  });

  it('error al cargar: bloque de error', async () => {
    await harness.navigateByUrl('/plataformaDeportes', DeportesPlataformaComponent);
    http.expectOne(BASE).flush(null, { status: 500, statusText: 'Error' });
    harness.detectChanges();
    expect(el().querySelector('pn-bloque-error')).not.toBeNull();
  });
});
