import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { CambiosDeDeporte, DeportesDeEscuela, FichaDeporte } from '../../../servicios/plataforma/deportes-plataforma.service';
import { CatalogoService } from '../../../features/catalogo/catalogo.service';
import { AvisosService } from '../../avisos/avisos.service';
import { EscuelaDeportesComponent } from './escuela-deportes.component';
import { EscuelasPlataformaComponent } from './escuelas-plataforma.component';

const BASE = `${environment.apiUrl}/plataforma`;

@Component({ standalone: true, template: '<p>Otra</p>' })
class OtraFalsa {}

const SIN_CAMBIOS = { nuevos: 0, nombres: 0, ordenes: 0, colores: 0, aplicaA: 0, requiereExamen: 0, quitados: 0, noAplicables: 0 };

function deportesDeEscuela(): DeportesDeEscuela {
  return {
    organizacionId: 2,
    nombre: 'Taekwondo Sierra Sur',
    imparte: [
      {
        deporteId: 1,
        codigo: 'TAEKWONDO',
        nombre: 'Taekwondo',
        nombreVisible: 'Taekwondo',
        tieneGrados: true,
        alumnosActivos: 248,
        grupos: 14,
        grados: 19,
        estado: 'HAY_CAMBIOS',
        cambios: { ...SIN_CAMBIOS, nuevos: 1, colores: 1, quitados: 1, noAplicables: 1 },
        gradosSincronizadosEn: '2026-11-12T10:00:00',
      },
      {
        deporteId: 3,
        codigo: 'PILATES',
        nombre: 'Pilates',
        nombreVisible: 'Pilates',
        tieneGrados: false,
        alumnosActivos: 0,
        grupos: 0,
        grados: 0,
        estado: 'SIN_GRADOS',
        cambios: SIN_CAMBIOS,
        gradosSincronizadosEn: null,
      },
    ],
    noImparte: [{ deporteId: 4, codigo: 'KICKBOXING', nombre: 'Kickboxing', tieneGrados: true, grados: 12 }],
  };
}

const MOLDE: FichaDeporte = {
  id: 1,
  codigo: 'TAEKWONDO',
  nombre: 'Taekwondo',
  tieneGrados: true,
  edadAdulto: 16,
  permiteCompeticion: true,
  requiereLicencia: true,
  activo: true,
  actualizadoEn: null,
  escuelas: [],
  grados: [
    { id: 20, codigo: 'NEGRO_6_DAN', nombre: 'NEGRO 6º DAN', orden: 20, color1: '#000000', color2: null, aplicaA: 'ADULTOS', requiereExamen: true, mesesMinimosMenor: null, mesesMinimosAdulto: 72 },
    { id: 9, codigo: 'AZUL_ROJO', nombre: 'AZUL-ROJO', orden: 9, color1: '#0000FF', color2: '#C8102E', aplicaA: 'TODOS', requiereExamen: true, mesesMinimosMenor: 6, mesesMinimosAdulto: 6 },
  ],
};

const CAMBIOS: CambiosDeDeporte = {
  deporteId: 1,
  nombre: 'Taekwondo',
  gradosSincronizadosEn: '2026-11-12T10:00:00',
  cambios: [
    { tipo: 'NUEVO', deporteGradoId: 20, gradoId: null, codigo: 'NEGRO_6_DAN', nombre: 'NEGRO 6º DAN', despuesDe: 'NEGRO 5º DAN', campos: [], alumnos: 0, conProductos: false, seAplica: true, motivo: null },
    { tipo: 'CAMBIADO', deporteGradoId: 9, gradoId: 109, codigo: 'AZUL_ROJO', nombre: 'AZUL-ROJO', despuesDe: null, campos: [{ campo: 'color2', antes: '#FF0000', despues: '#C8102E' }], alumnos: 3, conProductos: false, seAplica: true, motivo: null },
    { tipo: 'QUITADO', deporteGradoId: 15, gradoId: 115, codigo: 'ROJO_NEGRO', nombre: 'ROJO-NEGRO', despuesDe: null, campos: [], alumnos: 6, conProductos: false, seAplica: false, motivo: 'CON_ALUMNOS' },
  ],
};

describe('EscuelaDeportesComponent (catálogo común, estados 7-10)', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  let avisos: jasmine.SpyObj<AvisosService>;
  /** Escuela de la sesión (la del catálogo cargado). */
  const escuelaDeLaSesion = signal<{ organizacion: { id: number } } | null>(null);
  let recargarCatalogo: jasmine.Spy;

  beforeEach(async () => {
    avisos = jasmine.createSpyObj('Avisos', ['exito', 'error', 'info']);
    escuelaDeLaSesion.set({ organizacion: { id: 2 } });
    recargarCatalogo = jasmine.createSpy('recargar').and.returnValue(of({}));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'plataformaEscuelas', component: OtraFalsa },
          { path: 'plataformaEscuelas/:id', component: EscuelaDeportesComponent },
        ]),
        { provide: AvisosService, useValue: avisos },
        { provide: CatalogoService, useValue: { catalogo: escuelaDeLaSesion, recargar: recargarCatalogo } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  const el = () => harness.routeNativeElement as HTMLElement;
  const texto = (s: string, raiz: ParentNode = el()) => (raiz.querySelector(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const dialogo = () => document.querySelector<HTMLElement>('pn-dialogo-plataforma');

  async function abrir(): Promise<void> {
    await harness.navigateByUrl('/plataformaEscuelas/2', EscuelaDeportesComponent);
    http.expectOne(`${BASE}/escuelas/2/deportes`).flush(deportesDeEscuela());
    harness.detectChanges();
  }

  function pulsar(selector: string, raiz: ParentNode = el()): void {
    raiz.querySelector<HTMLButtonElement>(selector)!.click();
    harness.detectChanges();
  }

  it('estado 7: imparte y no imparte, con cifras y estado de los grados', async () => {
    await abrir();
    expect(texto('.pl-miga')).toBe('Plataforma › Escuelas › Taekwondo Sierra Sur');
    const tk = el().querySelector('[data-deporte="TAEKWONDO"]')!;
    const cifras = Array.from(tk.querySelectorAll('.ed-cifras li')).map((li) => (li.textContent ?? '').replace(/\s+/g, ' ').trim());
    expect(cifras).toEqual(['248 alumnos activos', '14 grupos', '19 grados']);
    expect(texto('.ed-sinc', tk)).toContain('Hay cambios');
    expect(texto('.ed-sinc', tk)).toContain('1 grado nuevo, 1 color cambiado y 1 grado quitado.');
    expect(el().querySelector('[data-deporte="PILATES"] .ed-sinc')).toBeNull();
    expect(texto('[data-deporte="KICKBOXING"]')).toContain('12 grados');
  });

  it('estado 8: activar avisa de que no copia tarifas ni productos y llama a la API', async () => {
    await abrir();
    pulsar('[data-deporte="KICKBOXING"] [data-activar]');
    expect(texto('.dp__titulo', dialogo()!)).toBe('¿Activar Kickboxing en Taekwondo Sierra Sur?');
    expect(dialogo()!.textContent).toContain('No se copian tarifas ni productos de examen.');
    pulsar('[data-confirmar-activar]', dialogo()!);
    const req = http.expectOne(`${BASE}/escuelas/2/deportes/4`);
    expect(req.request.method).toBe('POST');
    req.flush({});
    harness.detectChanges();
    http.expectOne(`${BASE}/escuelas/2/deportes`).flush(deportesDeEscuela());
    expect(avisos.exito).toHaveBeenCalledWith('Kickboxing activado en Taekwondo Sierra Sur.');
    expect(dialogo()).toBeNull();
    // Es la escuela de la sesión: su catálogo se vuelve a pedir.
    expect(recargarCatalogo).toHaveBeenCalledTimes(1);
  });

  it('estado 9: quitar con alumnos y grupos (409) abre el bloqueo con los recuentos', async () => {
    await abrir();
    pulsar('[data-deporte="TAEKWONDO"] [data-quitar]');
    http
      .expectOne(`${BASE}/escuelas/2/deportes/1`)
      .flush({ mensaje: 'No se puede quitar', alumnosActivos: 248, grupos: 14 }, { status: 409, statusText: 'Conflict' });
    harness.detectChanges();
    expect(texto('.dp__titulo', dialogo()!)).toBe('No se puede quitar Taekwondo');
    expect(texto('[data-situacion]', dialogo()!)).toBe('Taekwondo Sierra Sur tiene 248 alumnos activos y 14 grupos activos de taekwondo.');
    expect(Array.from(dialogo()!.querySelectorAll('[data-situacion] strong')).map((s) => s.textContent)).toEqual([
      '248 alumnos activos',
      '14 grupos activos',
    ]);
    pulsar('[data-foco-inicial]', dialogo()!);
    expect(dialogo()).toBeNull();
  });

  it('quitar sin alumnos ni grupos: avisa y recarga (otra escuela: el catálogo de la sesión no se toca)', async () => {
    escuelaDeLaSesion.set({ organizacion: { id: 1 } });
    await abrir();
    pulsar('[data-deporte="PILATES"] [data-quitar]');
    http.expectOne(`${BASE}/escuelas/2/deportes/3`).flush(null);
    harness.detectChanges();
    http.expectOne(`${BASE}/escuelas/2/deportes`).flush(deportesDeEscuela());
    expect(avisos.exito).toHaveBeenCalledWith('Pilates quitado de Taekwondo Sierra Sur.');
    expect(recargarCatalogo).not.toHaveBeenCalled();
  });

  it('estado 10: revisar enseña cada cambio, si se aplicará y por qué no; aplica los aplicables', async () => {
    await abrir();
    pulsar('[data-deporte="TAEKWONDO"] [data-revisar]');
    http.expectOne(`${BASE}/escuelas/2/deportes/1/cambios`).flush(CAMBIOS);
    http.expectOne(`${BASE}/deportes/1`).flush(MOLDE);
    harness.detectChanges();
    const d = dialogo()!;
    expect(texto('.dp__titulo', d)).toBe('Cambios en Taekwondo');
    expect(d.textContent).toContain('desde la última vez (12/11/2026)');
    const filas = d.querySelectorAll('.ed-cambio');
    expect(filas.length).toBe(3);
    expect(texto('.ed-cambio__tipo', filas[0])).toBe('Grado nuevo');
    expect(texto('.ed-cambio__det', filas[0])).toBe('Después de NEGRO 5º DAN.');
    expect(filas[1].querySelectorAll('pn-cinturon').length).toBe(2);
    expect(texto('.ed-cambio__det', filas[1])).toBe('Arriba: #FF0000 → #C8102E.');
    expect(filas[2].classList).toContain('ed-cambio--bloqueado');
    expect(texto('.ed-cambio__res', filas[2])).toBe('No se aplicará');
    expect(texto('[data-motivo]', filas[2])).toContain('No se aplica mientras haya alumnos en ese grado.');
    expect(texto('[data-aplicar]', d)).toBe('Aplicar 2 cambios');
    pulsar('[data-aplicar]', d);
    const req = http.expectOne(`${BASE}/escuelas/2/deportes/1/cambios`);
    expect(req.request.method).toBe('POST');
    req.flush({ deporteId: 1, gradosSincronizadosEn: null, aplicados: CAMBIOS.cambios.slice(0, 2), noAplicados: CAMBIOS.cambios.slice(2) });
    harness.detectChanges();
    http.expectOne(`${BASE}/escuelas/2/deportes`).flush(deportesDeEscuela());
    expect(avisos.exito).toHaveBeenCalledWith('Taekwondo: 2 cambios aplicados; 1 no se ha aplicado.');
    expect(recargarCatalogo).toHaveBeenCalledTimes(1);
  });

  it('error al cargar: bloque de error', async () => {
    await harness.navigateByUrl('/plataformaEscuelas/2', EscuelaDeportesComponent);
    http.expectOne(`${BASE}/escuelas/2/deportes`).flush(null, { status: 500, statusText: 'Error' });
    harness.detectChanges();
    expect(el().querySelector('pn-bloque-error')).not.toBeNull();
  });
});

describe('EscuelasPlataformaComponent (catálogo común, estado 6)', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'plataformaEscuelas', component: EscuelasPlataformaComponent },
          { path: 'plataformaEscuelas/:id', component: OtraFalsa },
        ]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    // PlataformaService crea el servicio de sesión, que comprueba la sesión al nacer.
    http.match((r) => r.url.endsWith('/auth/auth-status')).forEach((r) => r.flush(false));
    http.verify();
  });

  const el = () => harness.routeNativeElement as HTMLElement;
  const texto = (s: string) => (el().querySelector(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();

  it('lista las escuelas con sus deportes y si están al día', async () => {
    await harness.navigateByUrl('/plataformaEscuelas', EscuelasPlataformaComponent);
    http.expectOne(`${BASE}/escuelas/deportes`).flush([
      {
        organizacionId: 1,
        nombre: 'Moiskimdo',
        deportesConCambios: 0,
        deportes: [{ deporteId: 1, codigo: 'TAEKWONDO', nombre: 'Taekwondo', estado: 'AL_DIA' }],
      },
      {
        organizacionId: 2,
        nombre: 'Taekwondo Sierra Sur',
        deportesConCambios: 1,
        deportes: [
          { deporteId: 1, codigo: 'TAEKWONDO', nombre: 'Taekwondo', estado: 'HAY_CAMBIOS' },
          { deporteId: 2, codigo: 'GIMNASIA', nombre: 'Gimnasia acrobática', estado: 'AL_DIA' },
        ],
      },
    ]);
    http.expectOne(`${BASE}/escuelas`).flush([
      { id: 1, nombre: 'Moiskimdo', soyPropietario: true },
      { id: 2, nombre: 'Taekwondo Sierra Sur', soyPropietario: false },
    ]);
    harness.detectChanges();
    expect(texto('.pl-contador')).toBe('2 escuelas');
    expect(texto('[data-escuela="1"]')).toContain('1 deporte: Taekwondo');
    expect(texto('[data-escuela="1"]')).toContain('Al día');
    expect(texto('[data-escuela="2"]')).toContain('2 deportes: Taekwondo y Gimnasia acrobática');
    expect(texto('[data-escuela="2"]')).toContain('Hay cambios en 1');
    expect(el().querySelector('[data-escuela="2"] a')?.getAttribute('href')).toBe('/plataformaEscuelas/2');
  });

  it('error al cargar: bloque de error', async () => {
    await harness.navigateByUrl('/plataformaEscuelas', EscuelasPlataformaComponent);
    http.expectOne(`${BASE}/escuelas/deportes`).flush(null, { status: 500, statusText: 'Error' });
    // forkJoin cancela la otra petición al fallar la primera.
    http.match(`${BASE}/escuelas`);
    harness.detectChanges();
    expect(el().querySelector('pn-bloque-error')).not.toBeNull();
  });
});
