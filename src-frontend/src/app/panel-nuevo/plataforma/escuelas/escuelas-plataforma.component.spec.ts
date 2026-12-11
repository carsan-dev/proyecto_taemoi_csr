import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom, of, throwError } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { AccionAviso, AvisosService } from '../../avisos/avisos.service';
import { ConfirmacionService } from '../../dialogo/confirmacion.service';
import { OpcionesConfirmacion, ResultadoConfirmacion } from '../../dialogo/dialogo.component';
import { SelectorEscuelaService } from '../../selector-escuela/selector-escuela.service';
import { EscuelasPlataformaComponent } from './escuelas-plataforma.component';

const BASE = `${environment.apiUrl}/plataforma`;

@Component({ standalone: true, template: '<p>Otra</p>' })
class OtraFalsa {}

const DEPORTES = [
  {
    organizacionId: 1,
    nombre: 'Moiskimdo',
    deportesConCambios: 0,
    deportes: [{ deporteId: 1, codigo: 'TAEKWONDO', nombre: 'Taekwondo', estado: 'AL_DIA' }],
  },
  {
    organizacionId: 2,
    nombre: 'Taekwondo Sierra Sur',
    deportesConCambios: 0,
    deportes: [{ deporteId: 1, codigo: 'TAEKWONDO', nombre: 'Taekwondo', estado: 'AL_DIA' }],
  },
];

const ESCUELAS = [
  { id: 1, nombre: 'Moiskimdo', tieneLogo: true, marcaHeredada: true, colorPrimario: '#1A2230', soyPropietario: true },
  { id: 2, nombre: 'Taekwondo Sierra Sur', tieneLogo: true, marcaHeredada: false, colorPrimario: '#C8102E', soyPropietario: false },
];

/** Cómo contesta el diálogo falso: cancelar, aceptar (y ejecutar la petición) o quedarse abierto. */
type Respuesta = 'cancelar' | 'aceptar' | 'abierto';

describe('EscuelasPlataformaComponent: «Darme acceso» (boceto fase4-darme-acceso)', () => {
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  let avisos: jasmine.SpyObj<AvisosService>;
  let cambiar: jasmine.Spy;
  let recargar: jasmine.Spy;
  let confirmar: jasmine.Spy;
  let opcionesVistas: OpcionesConfirmacion[];
  let respuesta: Respuesta;

  beforeEach(async () => {
    opcionesVistas = [];
    respuesta = 'aceptar';
    avisos = jasmine.createSpyObj<AvisosService>('AvisosService', ['exito', 'error']);
    cambiar = jasmine.createSpy('cambiar').and.returnValue(of(true));
    recargar = jasmine.createSpy('recargarOrganizaciones').and.returnValue(of([]));
    // Como ConfirmacionService: con `ejecutar`, el diálogo espera a la petición y resuelve con su respuesta o su error.
    confirmar = jasmine.createSpy('confirmar').and.callFake((opciones: OpcionesConfirmacion) => {
      opcionesVistas.push(opciones);
      if (respuesta === 'cancelar') return Promise.resolve({ confirmado: false, valor: null });
      if (respuesta === 'abierto') return new Promise(() => undefined);
      return firstValueFrom(opciones.ejecutar!(null)).then(
        (r): ResultadoConfirmacion => ({ confirmado: true, valor: null, respuesta: r }),
        (error: unknown): ResultadoConfirmacion => ({ confirmado: true, valor: null, error })
      );
    });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'plataformaEscuelas', component: EscuelasPlataformaComponent },
          { path: 'plataformaEscuelas/:id', component: OtraFalsa },
        ]),
        { provide: AvisosService, useValue: avisos },
        { provide: ConfirmacionService, useValue: { confirmar } },
        { provide: SelectorEscuelaService, useValue: { cambiar, recargarOrganizaciones: recargar } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/plataformaEscuelas', EscuelasPlataformaComponent);
    http.expectOne(`${BASE}/escuelas/deportes`).flush(DEPORTES);
    http.expectOne(`${BASE}/escuelas`).flush(ESCUELAS);
    harness.detectChanges();
  });

  afterEach(() => {
    // PlataformaService crea el servicio de sesión, que comprueba la sesión al nacer.
    http.match((r) => r.url.endsWith('/auth/auth-status')).forEach((r) => r.flush(false));
    http.verify();
  });

  const el = () => harness.routeNativeElement as HTMLElement;
  const fila = (id: number) => el().querySelector<HTMLElement>(`[data-escuela="${id}"]`)!;
  const botonAcceso = (id: number) => fila(id).querySelector<HTMLButtonElement>('button.esc-fila__acceso');
  const propietario = (id: number) => fila(id).querySelector<HTMLElement>('.esc-fila__propietario');
  const tick = () => new Promise<void>((r) => setTimeout(r));

  it('con soyPropietario, «Eres propietario»; sin él, el botón «Darme acceso» con el nombre de la escuela', () => {
    expect(propietario(1)?.textContent?.trim()).toBe('Eres propietario');
    expect(propietario(1)?.querySelector('.bi-person-check')).not.toBeNull();
    expect(botonAcceso(1)).toBeNull();

    const boton = botonAcceso(2)!;
    expect(boton.textContent?.trim()).toBe('Darme acceso');
    expect(boton.querySelector('.bi-key')).not.toBeNull();
    expect(boton.classList).toContain('pl-btn--secundario');
    expect(boton.classList).toContain('pl-btn--pequeno');
    expect(boton.getAttribute('aria-label')).toBe('Darme acceso a Taekwondo Sierra Sur');
    expect(propietario(2)).toBeNull();
  });

  it('abre la confirmación normal con los textos del boceto', () => {
    respuesta = 'abierto';
    botonAcceso(2)!.click();

    expect(confirmar).toHaveBeenCalledTimes(1);
    const o = opcionesVistas[0];
    expect(o.titulo).toBe('¿Darte acceso a Taekwondo Sierra Sur?');
    expect(o.mensaje).toBe('Entrarás como propietario y podrás gestionarlo todo: sedes, grupos, alumnos y cobros.');
    expect(o.bloques).toEqual([
      {
        tipo: 'parrafo',
        partes: ['La escuela te verá en Miembros y en su registro de acciones, y cualquier propietario podrá quitarte el acceso.'],
      },
    ]);
    expect(o.accion).toBe('Sí, darme acceso');
    expect(o.accionOcupada).toBe('Dando acceso…');
    expect(o.cancelar).toBe('Cancelar');
    expect(o.destructivo).toBeFalsy();
  });

  it('cancelar no pide nada y deja la fila igual', async () => {
    respuesta = 'cancelar';
    botonAcceso(2)!.click();
    await tick();
    harness.detectChanges();

    http.expectNone(`${BASE}/escuelas/2/acceso`);
    expect(botonAcceso(2)).not.toBeNull();
    expect(avisos.exito).not.toHaveBeenCalled();
  });

  it('aceptar: POST sin cuerpo, la fila pasa a «Eres propietario» sin recargar y sale el aviso con «Entrar en la escuela»', async () => {
    botonAcceso(2)!.click();
    const req = http.expectOne(`${BASE}/escuelas/2/acceso`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBeNull();
    req.flush({ organizacionId: 2, nombre: 'Taekwondo Sierra Sur', rol: 'PROPIETARIO' });
    await tick();
    harness.detectChanges();
    await tick();

    http.expectNone(`${BASE}/escuelas/deportes`);
    expect(botonAcceso(2)).toBeNull();
    expect(propietario(2)?.textContent?.trim()).toBe('Eres propietario');
    expect(document.activeElement).toBe(propietario(2));
    expect(avisos.exito).toHaveBeenCalledOnceWith('Ya eres propietario de Taekwondo Sierra Sur.', jasmine.any(Object));
    const accion = avisos.exito.calls.mostRecent().args[1] as AccionAviso;
    expect(accion.texto).toBe('Entrar en la escuela');
  });

  it('aceptar: pide recargar las escuelas del selector de la cabecera', async () => {
    botonAcceso(2)!.click();
    http.expectOne(`${BASE}/escuelas/2/acceso`).flush({ organizacionId: 2, nombre: 'Taekwondo Sierra Sur', rol: 'PROPIETARIO' });
    await tick();

    expect(recargar).toHaveBeenCalledTimes(1);
  });

  it('error: no recarga las escuelas del selector', async () => {
    botonAcceso(2)!.click();
    http.expectOne(`${BASE}/escuelas/2/acceso`).flush(null, { status: 500, statusText: 'Error' });
    await tick();

    expect(recargar).not.toHaveBeenCalled();
  });

  it('si la recarga de escuelas falla, el aviso de éxito sale igual y no sale el de error', async () => {
    recargar.and.returnValue(throwError(() => new Error('sin red')));
    botonAcceso(2)!.click();
    http.expectOne(`${BASE}/escuelas/2/acceso`).flush({ organizacionId: 2, nombre: 'Taekwondo Sierra Sur', rol: 'PROPIETARIO' });
    await tick();
    harness.detectChanges();

    expect(recargar).toHaveBeenCalledTimes(1);
    expect(avisos.exito).toHaveBeenCalledOnceWith('Ya eres propietario de Taekwondo Sierra Sur.', jasmine.any(Object));
    expect(avisos.error).not.toHaveBeenCalled();
    expect(propietario(2)).not.toBeNull();
  });

  it('«Entrar en la escuela» cambia a esa escuela con el selector de escuela', async () => {
    botonAcceso(2)!.click();
    http.expectOne(`${BASE}/escuelas/2/acceso`).flush({ organizacionId: 2, nombre: 'Taekwondo Sierra Sur', rol: 'PROPIETARIO' });
    await tick();
    harness.detectChanges();

    (avisos.exito.calls.mostRecent().args[1] as AccionAviso).alPulsar();

    expect(cambiar).toHaveBeenCalledTimes(1);
    const escuela = cambiar.calls.mostRecent().args[0];
    expect(escuela.id).toBe(2);
    expect(escuela.nombre).toBe('Taekwondo Sierra Sur');
    expect(escuela.colorPrimario).toBe('#C8102E');
    // Con logo subido, «Entrando en …» enseña el logo y no las iniciales.
    expect(escuela.logo).toBe('SUBIDO');
    expect(escuela.logoVersion).toEqual(jasmine.any(Number));
  });

  it('error: aviso de error y la fila sigue con el botón', async () => {
    botonAcceso(2)!.click();
    http.expectOne(`${BASE}/escuelas/2/acceso`).flush(null, { status: 500, statusText: 'Error' });
    await tick();
    harness.detectChanges();

    expect(avisos.error).toHaveBeenCalledOnceWith('No se ha podido darte acceso. Inténtalo otra vez.');
    expect(avisos.exito).not.toHaveBeenCalled();
    expect(botonAcceso(2)).not.toBeNull();
    expect(propietario(2)).toBeNull();
  });

  it('sin doble envío: un segundo clic con el diálogo abierto no abre otro', () => {
    respuesta = 'abierto';
    botonAcceso(2)!.click();
    botonAcceso(2)!.click();

    expect(confirmar).toHaveBeenCalledTimes(1);
  });
});
