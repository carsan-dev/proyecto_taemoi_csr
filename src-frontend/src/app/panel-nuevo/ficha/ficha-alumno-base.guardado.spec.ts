import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ResolveEnd, Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import Swal from 'sweetalert2';

import { environment } from '../../../environments/environment';
import { errorInterceptor } from '../../core/interceptors/error.interceptor';
import { proveerCatalogoTesting } from '../../features/catalogo/testing/catalogo-service.testing';
import { CATALOGO_TAEMOI } from '../../features/catalogo/testing/catalogo.fixtures';
import { AuthenticationService } from '../../servicios/authentication/authentication.service';
import { PermisosSesionService } from '../../servicios/authentication/permisos-sesion.service';
import { EndpointsService } from '../../servicios/endpoints/endpoints.service';
import { AvisosService } from '../avisos/avisos.service';
import { ConflictoEdicionService } from '../conflicto/conflicto-edicion.service';
import { DialogoConflictoComponent } from '../conflicto/dialogo-conflicto.component';
import { estilosPanelGuard } from '../estilos-panel.guard';
import { EstilosPanelService } from '../estilos-panel.service';
import { DIALOGOS_FICHA } from './dialogos-ficha.port';
import { DialogosFichaPanel } from './dialogos/dialogos-ficha-panel';
import { FichaAlumnoBase } from './ficha-alumno-base';

@Component({ standalone: true, template: '<p>Ficha</p>' })
class PantallaFicha {}

const URL_FICHA = `${environment.apiUrl}/alumnos/7`;
const MENSAJE = 'Otra persona ha cambiado el teléfono mientras editabas.';
const CONFLICTO = { mensaje: MENSAJE, codigo: 'EDICION_SIMULTANEA', campos: ['telefono'] };

/** Como la API: fechas en milisegundos o con hora, teléfonos como texto y datos vacíos en nulo. */
const FICHA = (cambios: object = {}) => ({
  id: 7, nombre: 'Rubén', apellidos: 'Prueba Ficticia', direccion: 'Calle Inventada 1', fechaNacimiento: new Date(2018, 2, 5).getTime(),
  nif: '12345678z', email: 'ruben@ejemplo.test', telefono: '+34600000000', telefono2: null, responsableLegalNombre: null,
  responsableLegalNif: null, autorizacionWeb: true, fechaBaja: null, observaciones: null, tipoTarifa: 'INFANTIL', cuantiaTarifa: 28,
  rolFamiliar: null, grupoFamiliar: null, fechaAlta: '2022-10-08T12:00:00', fechaAltaInicial: null, fotoAlumno: null, activo: true,
  ...cambios,
});

const URL_OTRO = `${environment.apiUrl}/alumnos/8`;
const OTRO = FICHA({ id: 8, nombre: 'Berta', email: 'berta@ejemplo.test', telefono: '655555555' });

const EXITO = 'Observaciones actualizadas';
const MOTIVO = 'Otra persona ha cambiado las observaciones de este alumno mientras lo tenías abierto.';
const ERROR_500 = { status: 500, statusText: 'Error' };

/** El 409 de las observaciones cuando otra persona las cambió a la vez. */
const rechazar = (r: TestRequest): void =>
  r.flush(
    { mensaje: MOTIVO, codigo: 'EDICION_SIMULTANEA', campos: ['observaciones'] },
    { status: 409, statusText: 'Conflict' }
  );

/** Los fallos que no son de edición simultánea, con el motivo que da la API (nulo: el texto de siempre). */
const FALLOS: readonly [string, string | null, (r: TestRequest) => void][] = [
  ['400 con motivo', 'Ese dato no vale.', (r) => r.flush({ mensaje: 'Ese dato no vale.' }, { status: 400, statusText: 'Bad Request' })],
  ['403 sin cuerpo', null, (r) => r.flush(null, { status: 403, statusText: 'Forbidden' })],
  ['404 sin cuerpo', null, (r) => r.flush(null, { status: 404, statusText: 'Not Found' })],
  [
    '409 de otro tipo',
    'El alumno está dado de baja.',
    (r) => r.flush({ mensaje: 'El alumno está dado de baja.' }, { status: 409, statusText: 'Conflict' }),
  ],
  [
    '413 con la página del proxy',
    null,
    (r) => r.flush('<html><body>413 Request Entity Too Large</body></html>', { status: 413, statusText: 'Payload Too Large' }),
  ],
  ['500 sin motivo', null, (r) => r.flush({}, ERROR_500)],
  ['sin conexión', null, (r) => r.error(new ProgressEvent('error'))],
];

/** Los `PUT` de la ficha llevan lo leído y sus errores se dicen una vez: con el interceptor y los avisos de verdad. */
describe('FichaAlumnoBase: guardar sin pisar lo que cambió otra persona', () => {
  let ficha: FichaAlumnoBase;
  let http: HttpTestingController;
  let avisos: AvisosService;
  let sesion: { viva: boolean; cierres: number };

  beforeEach(async () => {
    sesion = { viva: false, cierres: 0 };
    // Sin animación, para que cerrar el SweetAlert2 del interceptor sea inmediato.
    const abrir = Swal.fire as any;
    spyOn(Swal, 'fire').and.callFake(((opciones: object) =>
      abrir.call(Swal, { ...opciones, showClass: { popup: '' }, hideClass: { popup: '' } })) as any);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([{ path: 'alumnosEditar/:id', canMatch: [estilosPanelGuard], component: PantallaFicha }]),
        { provide: PermisosSesionService, useValue: { tiene: () => false, obtener: () => of({}) } },
        {
          provide: AuthenticationService,
          useValue: {
            comprobarLogueado: () => sesion.viva,
            rolesEstanCargados: () => sesion.viva,
            forzarCierreSesion: () => (sesion.cierres++, Promise.resolve()),
          },
        },
        { provide: EstilosPanelService, useValue: { cargar: () => Promise.resolve() } },
        { provide: DIALOGOS_FICHA, useClass: DialogosFichaPanel },
        proveerCatalogoTesting(CATALOGO_TAEMOI),
      ],
    });
    await (await RouterTestingHarness.create()).navigateByUrl('/alumnosEditar/7');
    http = TestBed.inject(HttpTestingController);
    avisos = TestBed.inject(AvisosService);
    // La ventana, ya cargada: el `import()` del navegador tarda más que `asentar()`.
    const conflictos = TestBed.inject(ConflictoEdicionService) as unknown as { cargarComponente: () => Promise<unknown> };
    conflictos.cargarComponente = () => Promise.resolve(DialogoConflictoComponent);
    const scroll = { captureSnapshot: () => null, restoreSnapshotAfterNextRender: () => Promise.resolve(true) };
    ficha = TestBed.runInInjectionContext(
      () =>
        new FichaAlumnoBase(
          TestBed.inject(EndpointsService), {} as any, new FormBuilder(), {} as any, {} as any, {} as any, scroll as any
        )
    );
    // Las demás lecturas de la ficha quedan fuera de estas pruebas.
    for (const metodo of [
      'cargarCatalogoGruposYTurnos', 'cargarDocumentosAlumno', 'obtenerProductosAlumno', 'cargarConvocatoriasDelAlumno',
      'cargarDeportesDelAlumno', 'cargarGruposYTurnos',
    ]) {
      spyOn<any>(ficha, metodo);
    }
    ficha.cargarAlumno(7);
    leer(FICHA());
  });

  afterEach(() => {
    avisos.cerrarTodos();
    Swal.close();
    document.querySelectorAll('.swal2-container, pn-avisos, pn-dialogo').forEach((n) => n.remove());
  });

  const peticion = (metodo: string): TestRequest => http.expectOne({ method: metodo, url: URL_FICHA });
  const leer = (datos: object): void => peticion('GET').flush(datos);
  const parte = (r: TestRequest, nombre: string): any => JSON.parse((r.request.body as FormData).get(nombre) as string);
  const escribir = (campo: string, value: string): void =>
    ficha.onBasicInfoChange(campo, { target: { type: 'text', value } } as unknown as Event);

  /** Los campos que la API verá cambiados: lo nuevo que difiere de lo leído. */
  function cambiados(r: TestRequest): Record<string, unknown> {
    const leido = parte(r, 'alumnoLeido');
    const nuevo = parte(r, 'alumnoEditado');
    expect(Object.keys(nuevo)).withContext('misma forma').toEqual(Object.keys(leido));
    return Object.fromEntries(Object.entries(nuevo).filter(([campo, valor]) => valor !== leido[campo]));
  }

  /** Edita el teléfono y guarda; devuelve el `PUT`, sin responder. */
  function guardarTelefono(valor = '611111111'): TestRequest {
    ficha.editingBasicInfo = true;
    escribir('telefono', valor);
    ficha.applyBasicInfoChanges();
    return peticion('PUT');
  }

  function abrirFormulario(): void {
    ficha.alternarFormulario(ficha.alumno);
  }

  function eventoConJpg(): Event {
    const entrada = document.createElement('input');
    entrada.type = 'file';
    const lista = new DataTransfer();
    lista.items.add(new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'foto-ficticia.jpg', { type: 'image/jpeg' }));
    entrada.files = lista.files;
    return { target: entrada } as unknown as Event;
  }

  function elegirFoto(): Promise<void> {
    return ficha.onFileSelected(eventoConJpg());
  }

  async function subirFoto(): Promise<TestRequest> {
    await elegirFoto();
    return peticion('PUT');
  }

  function unSoloAviso(texto: string): void {
    expect(avisos.lista().map((a) => [a.tipo, a.texto])).toEqual([['error', texto]]);
    expect(Swal.isVisible()).withContext('SweetAlert2 del interceptor').toBeFalse();
  }

  /** Ni un instante: el aviso de la ficha cierra el SweetAlert2 del interceptor, así que mirar si se ve no basta. */
  const sinModalDelInterceptor = (): void => expect(Swal.fire).not.toHaveBeenCalled();
  const putObservaciones = (): TestRequest => http.expectOne({ method: 'PUT', url: `${URL_FICHA}/observaciones` });
  const sinPutObservaciones = (): void => http.expectNone({ method: 'PUT', url: `${URL_FICHA}/observaciones` });
  const unSoloExito = (): void => expect(avisos.lista().map((a) => [a.tipo, a.texto])).toEqual([['exito', EXITO]]);
  const ventana = (): HTMLElement | null => document.querySelector<HTMLElement>('pn-dialogo-conflicto');
  const pulsar = (selector: string): void => ventana()!.querySelector<HTMLElement>(selector)!.click();

  /** Escribe y guarda; devuelve el `PUT`, sin responder. */
  function guardarObservaciones(texto: string): TestRequest {
    ficha.observacionesDraft = texto;
    ficha.guardarObservaciones();
    return putObservaciones();
  }

  /** Lo que se ve y lo leído son `texto`, y se puede volver a guardar. */
  function quedan(texto: string): void {
    expect(ficha.observacionesDraft).toBe(texto);
    expect(ficha.alumno.observaciones).toBe(texto);
    expect(ficha.guardandoObservaciones).toBeFalse();
    expect(ficha.resolviendoConflicto).toBeFalse();
    expect(guardarObservaciones('Después').request.body.antes).toEqual({ observaciones: texto });
  }

  async function asentar(): Promise<void> {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
  }

  /** Escribo «Lo mío» sobre unas vacías a la vez que otra persona guarda «Lo suyo», y queda la ventana abierta. */
  async function conVentana(): Promise<void> {
    rechazar(guardarObservaciones('Lo mío'));
    expect(ficha.guardandoObservaciones).withContext('releyendo').toBeTrue();
    leer(FICHA({ observaciones: 'Lo suyo', telefono: '+34699999999' }));
    await asentar();
    expect(ventana()).not.toBeNull();
    expect(Swal.isVisible()).toBeFalse();
    expect(avisos.lista()).toEqual([]);
  }

  function elegir(cual: 'mio' | 'ahora'): void {
    pulsar(`input[value="${cual}"]`);
    pulsar('.conflicto__guardar');
  }

  /** Como el cambio de ruta: la ficha queda en nulo hasta que llega la pedida. */
  function irA(id: number): void {
    ficha.alumnosIds = [7, 8];
    (ficha as any).alumnosIds$ = of([7, 8]);
    (ficha as any).procesarParametroRuta(id);
  }

  function pasarAlOtro(): void {
    irA(8);
    http.expectOne({ method: 'GET', url: URL_OTRO }).flush({ ...OTRO });
    expect(ficha.alumno.id).toBe(8);
    expect(ficha.alumnoId).toBe(8);
  }

  it('datos: lo leído sale de la API y editar un campo solo cambia ese', () => {
    const r = guardarTelefono();
    expect(cambiados(r)).toEqual({ telefono: '611111111' });
    expect(parte(r, 'alumnoLeido')).toEqual({
      nombre: 'Rubén', apellidos: 'Prueba Ficticia', direccion: 'Calle Inventada 1', fechaNacimiento: '2018-03-05', nif: '12345678Z',
      email: 'ruben@ejemplo.test', telefono: '+34600000000', telefono2: null, responsableLegalNombre: null, responsableLegalNif: null,
      autorizacionWeb: true, fechaBaja: null, observaciones: '', tipoTarifa: 'INFANTIL', cuantiaTarifa: 28, rolFamiliar: null,
      grupoFamiliar: null, fechaAlta: '2022-10-08', fechaAltaInicial: null,
    });
  });

  it('datos: escribir lo mismo con otro formato, o vaciar lo vacío, no es un cambio', () => {
    escribir('nif', ' 12345678Z ');
    escribir('telefono2', '');
    escribir('fechaBaja', '');
    escribir('fechaNacimiento', '2018-03-05');
    escribir('responsableLegalNif', '');
    ficha.applyBasicInfoChanges();
    expect(cambiados(peticion('PUT'))).toEqual({});
  });

  it('datos: quitar la fecha de baja se envía como cambio', () => {
    ficha.cargarAlumno(7);
    leer(FICHA({ fechaBaja: '2026-11-30T12:00:00' }));
    escribir('fechaBaja', '');
    ficha.applyBasicInfoChanges();
    const r = peticion('PUT');
    expect(parte(r, 'alumnoLeido').fechaBaja).toBe('2026-11-30');
    expect(cambiados(r)).toEqual({ fechaBaja: null });
  });

  it('formulario: abrir y guardar no cambia nada; editar un campo solo cambia ese', () => {
    abrirFormulario();
    ficha.actualizarAlumno(7);
    expect(cambiados(peticion('PUT'))).toEqual({});
    ficha.alumnoForm.patchValue({ email: 'nuevo@ejemplo.test' });
    ficha.actualizarAlumno(7);
    expect(cambiados(peticion('PUT'))).toEqual({ email: 'nuevo@ejemplo.test' });
  });

  it('formulario: si la ficha se relee con él abierto, sus campos viejos no parecen cambios', () => {
    abrirFormulario();
    ficha.cargarAlumno(7);
    leer(FICHA({ email: 'otra-persona@ejemplo.test' }));
    ficha.alumnoForm.patchValue({ nombre: 'Rubén Ficticio' });
    ficha.actualizarAlumno(7);
    expect(cambiados(peticion('PUT'))).toEqual({ nombre: 'Rubén Ficticio' });
  });

  it('foto: no marca ningún campo como cambiado, ni con datos a medio editar', async () => {
    escribir('nombre', 'Sin guardar');
    const r = await subirFoto();
    expect(cambiados(r)).toEqual({});
    expect(parte(r, 'alumnoLeido').nombre).toBe('Rubén');
    expect((r.request.body as FormData).get('file')).toEqual(jasmine.any(File));
  });

  it('cambiar en memoria el alumno que se enseña no cambia lo leído', () => {
    ficha.alumno.email = 'en-memoria@ejemplo.test';
    expect(parte(guardarTelefono(), 'alumnoLeido').email).toBe('ruben@ejemplo.test');
  });

  it('tras guardar, lo leído se renueva: con lo guardado al momento y con la relectura después', () => {
    guardarTelefono('611111111').flush({});
    const relectura = peticion('GET');
    const segundo = guardarTelefono('622222222');
    expect(parte(segundo, 'alumnoLeido').telefono).toBe('611111111');
    relectura.flush(FICHA({ telefono: '611111111', email: 'otra-persona@ejemplo.test' }));
    segundo.flush({}, ERROR_500);
    // La segunda edición sigue abierta con su copia: la nueva es la que parte de la relectura.
    ficha.cancelBasicInfoChanges();
    const tercero = guardarTelefono('633333333');
    expect(parte(tercero, 'alumnoLeido').email).toBe('otra-persona@ejemplo.test');
    expect(cambiados(tercero)).toEqual({ telefono: '633333333' });
  });

  it('datos: si la ficha se relee a media edición, lo leído es lo del principio; al volver a editar, lo nuevo', () => {
    ficha.toggleEditBasicInfo();
    escribir('telefono', '611111111');
    ficha.cargarAlumno(7);
    leer(FICHA({ telefono: '+34699999999' }));
    ficha.applyBasicInfoChanges();
    const primero = peticion('PUT');
    expect(parte(primero, 'alumnoLeido').telefono).toBe('+34600000000');
    primero.flush({}, ERROR_500);

    ficha.cancelBasicInfoChanges();
    ficha.toggleEditBasicInfo();
    escribir('telefono', '611111111');
    ficha.applyBasicInfoChanges();
    expect(parte(peticion('PUT'), 'alumnoLeido').telefono).toBe('+34699999999');
  });

  it('dar de baja: enseña el motivo de la API, una sola vez', () => {
    ficha.deportesDelAlumno = [{ id: 3, deporte: 'TAEKWONDO', activo: true }] as any;
    (ficha as any).darDeBajaAlumno();
    http
      .expectOne({ method: 'PUT', url: `${URL_FICHA}/baja` })
      .flush({ mensaje: 'El alumno tiene cargos pendientes.' }, { status: 409, statusText: 'Conflict' });
    unSoloAviso('El alumno tiene cargos pendientes.');
  });

  it('convocatoria desde la ficha: enseña el motivo de la API, una sola vez', () => {
    ficha.deportesDelAlumno = [{ id: 3, deporte: 'TAEKWONDO', grado: 'BLANCO', activo: true }] as any;
    ficha.agregarAConvocatoriaPorDeporte({ id: 9, deporte: 'TAEKWONDO' });
    http
      .expectOne((r) => r.method === 'POST' && r.url.endsWith('/9/alumno/7'))
      .flush({ mensaje: 'El alumno ya está en la convocatoria.' }, { status: 409, statusText: 'Conflict' });
    unSoloAviso('El alumno ya está en la convocatoria.');
  });

  it('guardar las observaciones aparte también renueva lo leído', () => {
    ficha.observacionesDraft = 'Nota ficticia';
    ficha.guardarObservaciones();
    http.expectOne({ method: 'PUT', url: `${URL_FICHA}/observaciones` }).flush({});
    const r = guardarTelefono();
    expect(parte(r, 'alumnoLeido').observaciones).toBe('Nota ficticia');
    expect(cambiados(r)).toEqual({ telefono: '611111111' });
  });

  describe('observaciones aparte', () => {
    it('envían lo leído: vacío si no había y, tras guardar, lo guardado', () => {
      const primero = guardarObservaciones('Nota ficticia');
      expect(primero.request.body).toEqual({ observaciones: 'Nota ficticia', antes: { observaciones: '' } });
      primero.flush({});
      expect(guardarObservaciones('').request.body).toEqual({ observaciones: '', antes: { observaciones: 'Nota ficticia' } });
    });

    it('409: pregunta y, si elijo lo mío, lo reenvía con lo de ahora en «antes»', async () => {
      await conVentana();
      elegir('mio');
      const r = putObservaciones();
      expect(r.request.body).toEqual({ observaciones: 'Lo mío', antes: { observaciones: 'Lo suyo' } });
      r.flush({});
      await asentar();
      expect(ventana()).toBeNull();
      unSoloExito();
      expect(ficha.hasObservacionesChanges()).toBeFalse();
      expect(guardarObservaciones('Otra').request.body.antes).toEqual({ observaciones: 'Lo mío' });
    });

    it('409: volver a la ficha conserva lo escrito y lo leído, así que guardar otra vez vuelve a dar 409', async () => {
      await conVentana();
      pulsar('.conflicto__volver');
      expect(ventana()).toBeNull();
      expect(avisos.lista()).toEqual([]);
      expect(ficha.observacionesDraft).toBe('Lo mío');
      expect(ficha.guardandoObservaciones).toBeFalse();
      expect(guardarObservaciones('Lo mío').request.body.antes).toEqual({ observaciones: '' });
    });

    it('error sin motivo: el texto de siempre', () => {
      guardarObservaciones('Nota ficticia').flush({}, { status: 500, statusText: 'Error' });
      unSoloAviso('Error al actualizar las observaciones');
      expect(ficha.observacionesDraft).toBe('Nota ficticia');
    });

    it('si la ficha se relee mientras se guardan, lo leído es lo de esa lectura', () => {
      const r = guardarObservaciones('Nota ficticia');
      ficha.cargarAlumno(7);
      leer(FICHA({ observaciones: 'Lo de antes de guardar' }));
      r.flush({});
      expect(ficha.guardandoObservaciones).toBeFalse();
      expect(ficha.hasObservacionesChanges()).toBeFalse();
      expect(guardarObservaciones('Otra').request.body.antes).toEqual({ observaciones: 'Lo de antes de guardar' });
    });

    it('409: si elijo lo de ahora, ni se envía ni se avisa, y la ficha pasa a lo de ahora', async () => {
      await conVentana();
      elegir('ahora');
      await asentar();
      sinPutObservaciones();
      expect(ventana()).toBeNull();
      expect(avisos.lista()).toEqual([]);
      quedan('Lo suyo');
    });

    it('409: si la otra persona escribió lo mismo, cuenta como guardado sin volver a enviar', async () => {
      rechazar(guardarObservaciones('Lo mío\nen dos líneas'));
      // Para la API es el mismo texto: no cuentan los extremos ni el tipo de salto de línea.
      leer(FICHA({ observaciones: ' Lo mío\r\nen dos líneas ' }));
      await asentar();
      sinPutObservaciones();
      expect(ventana()).toBeNull();
      unSoloExito();
      quedan(' Lo mío\r\nen dos líneas ');
    });

    for (const [caso, motivo, fallar] of FALLOS) {
      it(`el reenvío falla (${caso}): cierra la ventana, dice por qué y conserva lo escrito y lo leído`, async () => {
        await conVentana();
        elegir('mio');
        fallar(putObservaciones());
        await asentar();
        expect(ventana()).toBeNull();
        unSoloAviso(motivo ?? 'Error al actualizar las observaciones');
        sinModalDelInterceptor();
        expect(ficha.observacionesDraft).toBe('Lo mío');
        expect(ficha.guardandoObservaciones).toBeFalse();
        expect(ficha.resolviendoConflicto).toBeFalse();
        expect(guardarObservaciones('Lo mío').request.body.antes).toEqual({ observaciones: '' });
      });
    }

    it('409 y el alumno ya no existe al releer (404): avisa, sin ventana ni reenvío', async () => {
      rechazar(guardarObservaciones('Lo mío'));
      peticion('GET').flush(null, { status: 404, statusText: 'Not Found' });
      await asentar();
      sinPutObservaciones();
      expect(ventana()).toBeNull();
      unSoloAviso('Error al actualizar las observaciones');
      expect(ficha.observacionesDraft).toBe('Lo mío');
      expect(ficha.guardandoObservaciones).toBeFalse();
    });

    it('409 y una respuesta sin el alumno al releer: no parece que lo hayan vaciado, y «Reintentar» sigue', async () => {
      rechazar(guardarObservaciones('Lo mío'));
      leer({});
      await asentar();
      sinPutObservaciones();
      expect(ventana()!.querySelector('.conflicto__fallo')).not.toBeNull();
      pulsar('.conflicto__fallo button');
      leer(FICHA({ observaciones: 'Lo suyo' }));
      await asentar();
      elegir('mio');
      expect(putObservaciones().request.body.antes).toEqual({ observaciones: 'Lo suyo' });
    });

    it('segundo 409 tras elegir lo mío: vuelve a preguntar con lo último y lo reenvía con ello en «antes»', async () => {
      await conVentana();
      elegir('mio');
      rechazar(putObservaciones());
      leer(FICHA({ observaciones: 'Lo suyo, otra vez' }));
      await asentar();
      expect(ventana()!.querySelector('.conflicto__intro')!.textContent).toContain('Ha vuelto a cambiar mientras elegías.');
      elegir('mio');
      expect(putObservaciones().request.body).toEqual({ observaciones: 'Lo mío', antes: { observaciones: 'Lo suyo, otra vez' } });
    });

    describe('lo que se escribe después de pulsar no se pisa ni se envía', () => {
      const DESPUES = 'Lo mío y algo más';

      function sigueSinGuardar(leido: string): void {
        expect(ficha.observacionesDraft).toBe(DESPUES);
        expect(ficha.hasObservacionesChanges()).toBeTrue();
        ficha.guardarObservaciones();
        expect(putObservaciones().request.body).toEqual({ observaciones: DESPUES, antes: { observaciones: leido } });
      }

      it('en el primer envío', () => {
        const r = guardarObservaciones('Lo mío');
        ficha.observacionesDraft = DESPUES;
        r.flush({});
        unSoloExito();
        sigueSinGuardar('Lo mío');
      });

      it('en el reenvío de lo mío', async () => {
        await conVentana();
        ficha.observacionesDraft = DESPUES;
        elegir('mio');
        const r = putObservaciones();
        expect(r.request.body.observaciones).toBe('Lo mío');
        r.flush({});
        await asentar();
        unSoloExito();
        sigueSinGuardar('Lo mío');
      });

      it('al elegir lo de ahora', async () => {
        await conVentana();
        ficha.observacionesDraft = DESPUES;
        elegir('ahora');
        await asentar();
        sigueSinGuardar('Lo suyo');
      });
    });

    for (const cual of ['ahora', 'mio'] as const) {
      it(`si la ficha se relee con la ventana abierta y elijo ${cual}, queda lo de esa lectura`, async () => {
        await conVentana();
        ficha.cargarAlumno(7);
        leer(FICHA({ observaciones: 'Lo de la relectura' }));
        expect(ventana()).withContext('es el mismo alumno').not.toBeNull();
        elegir(cual);
        if (cual === 'mio') {
          const r = putObservaciones();
          expect(r.request.body).toEqual({ observaciones: 'Lo mío', antes: { observaciones: 'Lo suyo' } });
          r.flush({});
        }
        await asentar();
        expect(avisos.lista().length).toBe(cual === 'mio' ? 1 : 0);
        quedan('Lo de la relectura');
      });
    }

    it('pulsar otra vez mientras se guarda, se relee, se elige o se reenvía no envía nada más', async () => {
      const otraVez = (cuando: string): void => {
        ficha.observacionesDraft = `Escrito ${cuando}`;
        ficha.guardarObservaciones();
        sinPutObservaciones();
      };
      const primero = guardarObservaciones('Lo mío');
      otraVez('al guardar');
      rechazar(primero);
      otraVez('al releer');
      expect(ficha.resolviendoConflicto).toBeTrue();
      leer(FICHA({ observaciones: 'Lo suyo' }));
      await asentar();
      expect(ficha.guardandoObservaciones).withContext('la ventana espera a la persona').toBeFalse();
      otraVez('con la ventana');
      elegir('mio');
      pulsar('.conflicto__guardar');
      const reenvio = putObservaciones();
      expect(ficha.guardandoObservaciones).toBeTrue();
      otraVez('al reenviar');
      reenvio.flush({});
      await asentar();
      expect(ficha.resolviendoConflicto).toBeFalse();
      unSoloExito();
    });

    describe('al dejar de ver al alumno', () => {
      /** Ni la ventana ni lo del 7 tocan al 8, y sus observaciones se pueden guardar. */
      function elOtroSigueIgual(): void {
        expect(ventana()).toBeNull();
        expect(ficha.alumno.id).toBe(8);
        expect(ficha.alumno.observaciones).toBeNull();
        expect(ficha.observacionesDraft).toBe('');
        expect(ficha.guardandoObservaciones).toBeFalse();
        expect(ficha.resolviendoConflicto).toBeFalse();
        http.expectNone(URL_FICHA);
        sinPutObservaciones();
        ficha.observacionesDraft = 'Nota de Berta';
        ficha.guardarObservaciones();
        expect(http.expectOne({ method: 'PUT', url: `${URL_OTRO}/observaciones` }).request.body).toEqual({
          observaciones: 'Nota de Berta',
          antes: { observaciones: '' },
        });
      }

      it('el 409 que llega con otro alumno en pantalla solo avisa: ni relee ni pregunta', async () => {
        const r = guardarObservaciones('Lo mío');
        pasarAlOtro();
        rechazar(r);
        await asentar();
        unSoloAviso(MOTIVO);
        elOtroSigueIgual();
      });

      it('otro alumno mientras se relee: la lectura se corta y se avisa de que no se guardó', async () => {
        rechazar(guardarObservaciones('Lo mío'));
        const lectura = peticion('GET');
        pasarAlOtro();
        expect(lectura.cancelled).toBeTrue();
        await asentar();
        unSoloAviso(MOTIVO);
        elOtroSigueIgual();
      });

      it('otro alumno con la ventana abierta: se cierra ya, sin esperar a que cargue, y se avisa', async () => {
        await conVentana();
        irA(8);
        expect(ventana()).toBeNull();
        unSoloAviso(MOTIVO);
        http.expectOne({ method: 'GET', url: URL_OTRO }).flush({ ...OTRO });
        await asentar();
        unSoloAviso(MOTIVO);
        elOtroSigueIgual();
      });

      for (const [caso, tipo, aviso, responder] of [
        ['bien', 'exito', EXITO, (r: TestRequest) => r.flush({})],
        ['con otro 409', 'error', MOTIVO, rechazar],
        ['con un 500', 'error', 'Error al actualizar las observaciones', (r: TestRequest) => r.flush({}, ERROR_500)],
      ] as const) {
        it(`otro alumno durante el reenvío, que acaba ${caso}: solo avisa del resultado`, async () => {
          await conVentana();
          elegir('mio');
          const reenvio = putObservaciones();
          pasarAlOtro();
          expect(reenvio.cancelled).toBeFalse();
          expect(avisos.lista()).withContext('aún no se sabe').toEqual([]);
          responder(reenvio);
          await asentar();
          expect(avisos.lista().map((a) => [a.tipo, a.texto])).toEqual([[tipo, aviso]]);
          elOtroSigueIgual();
        });

        it(`ir a otro y volver durante el reenvío, que acaba ${caso}: solo avisa, y quedan las de la última lectura`, async () => {
          await conVentana();
          elegir('mio');
          const reenvio = putObservaciones();
          irA(8);
          irA(7);
          leer(FICHA({ observaciones: 'Las de la vuelta' }));
          expect(ficha.guardandoObservaciones).toBeFalse();
          responder(reenvio);
          await asentar();
          expect(ventana()).toBeNull();
          expect(avisos.lista().map((a) => [a.tipo, a.texto])).toEqual([[tipo, aviso]]);
          http.expectNone(URL_FICHA);
          quedan('Las de la vuelta');
        });
      }

      it('ir a otro y volver antes de que llegue el 409: solo avisa', async () => {
        const r = guardarObservaciones('Lo mío');
        irA(8);
        irA(7);
        leer(FICHA({ observaciones: 'Las de la vuelta' }));
        rechazar(r);
        await asentar();
        expect(ventana()).toBeNull();
        unSoloAviso(MOTIVO);
        http.expectNone(URL_FICHA);
        quedan('Las de la vuelta');
      });

      for (const [caso, ruta, dejar] of [
        ['salir de la ficha', '/otra', () => ficha.ngOnDestroy()],
        ['pasar a otro alumno', '/alumnosEditar/8', () => irA(8)],
      ] as const) {
        it(`${caso} navegando con la ventana abierta: se cierra y el aviso sale al llegar`, async () => {
          await conVentana();
          const router = TestBed.inject(Router);
          router.resetConfig([{ path: 'otra', children: [] }, { path: 'alumnosEditar/:id', children: [] }]);
          let porElCamino: unknown;
          const salida = router.events.subscribe((e) => {
            if (e instanceof ResolveEnd) {
              dejar();
              expect(ventana()).toBeNull();
              porElCamino = avisos.lista();
            }
          });
          await router.navigateByUrl(ruta);
          salida.unsubscribe();
          expect(porElCamino).withContext('durante la navegación').toEqual([]);
          unSoloAviso(MOTIVO);
          sinPutObservaciones();
        });
      }

      it('salir de la ficha durante el reenvío no lo corta: solo avisa del resultado', async () => {
        await conVentana();
        elegir('mio');
        const reenvio = putObservaciones();
        ficha.ngOnDestroy();
        expect(reenvio.cancelled).toBeFalse();
        expect(ventana()).toBeNull();
        expect(avisos.lista()).toEqual([]);
        reenvio.flush({});
        await asentar();
        unSoloExito();
      });
    });
  });

  describe('fallos de los guardados: siempre con un motivo, una sola vez y sin SweetAlert2', () => {
    /** Guarda y devuelve el `PUT`, el texto de siempre y lo que va delante del motivo. */
    const GUARDADOS: readonly [string, string, string, () => TestRequest | Promise<TestRequest>][] = [
      ['datos', 'Error al actualizar la información', '', () => guardarTelefono()],
      [
        'formulario',
        'Error al actualizar al alumno',
        'Error al actualizar. ',
        () => {
          abrirFormulario();
          ficha.actualizarAlumno(7);
          return peticion('PUT');
        },
      ],
      ['foto', 'No se pudo actualizar la imagen', '', () => subirFoto()],
      ['observaciones', 'Error al actualizar las observaciones', '', () => guardarObservaciones('Lo mío')],
    ];

    for (const [guardado, porDefecto, delante, guardar] of GUARDADOS) {
      for (const [caso, motivo, fallar] of FALLOS) {
        it(`${guardado}: ${caso}`, async () => {
          fallar(await guardar());
          await asentar();
          unSoloAviso(delante + (motivo ?? porDefecto));
          sinModalDelInterceptor();
          expect(ventana()).toBeNull();
          http.expectNone(URL_FICHA);
          sinPutObservaciones();
        });
      }

      it(`${guardado}: el 401 de una sesión caducada la cierra y lleva al login, como el resto de pantallas`, async () => {
        const r = await guardar();
        let navegar!: jasmine.Spy;
        const alLogin = new Promise<void>((listo) => {
          navegar = spyOn(TestBed.inject(Router), 'navigate').and.callFake(() => (listo(), Promise.resolve(true)));
        });
        sesion.viva = true;
        r.flush({}, { status: 401, statusText: 'Unauthorized' });
        await asentar();
        expect(sesion.cierres).toBe(1);
        expect(Swal.getTitle()?.textContent).toBe('Sesión Expirada');
        expect(ventana()).toBeNull();
        Swal.clickConfirm();
        await alLogin;
        expect(navegar).toHaveBeenCalledOnceWith(['/login']);
      });
    }
  });

  describe('409 en los datos', () => {
    /** Lo que se lee al abrir, ya como lo envía la ficha. */
    const LEIDO = {
      nombre: 'Rubén', apellidos: 'Prueba Ficticia', direccion: 'Calle Inventada 1', fechaNacimiento: '2018-03-05', nif: '12345678Z',
      email: 'ruben@ejemplo.test', telefono: '+34600000000', telefono2: null, responsableLegalNombre: null, responsableLegalNif: null,
      autorizacionWeb: true, fechaBaja: null, observaciones: '', tipoTarifa: 'INFANTIL', cuantiaTarifa: 28, rolFamiliar: null,
      grupoFamiliar: null, fechaAlta: '2022-10-08', fechaAltaInicial: null,
    };
    const GUARDADO = 'Información actualizada correctamente';
    const rechazarDatos = (r: TestRequest): void => r.flush(CONFLICTO, { status: 409, statusText: 'Conflict' });
    const marcar = (campo: string, checked: boolean): void =>
      ficha.onBasicInfoChange(campo, { target: { type: 'checkbox', checked } } as unknown as Event);
    const avisados = (): string[][] => avisos.lista().map((a) => [a.tipo, a.texto]);
    const sinPeticiones = (): void => http.expectNone(URL_FICHA);
    const preguntas = (): string[] =>
      Array.from(ventana()!.querySelectorAll('.conflicto__dato')).map((n) => n.textContent!.replace(/\s+/g, ' ').trim());

    /** El envío lleva los 19 campos en los dos lados, exactos, y nunca la foto. */
    function lleva(r: TestRequest, editado: object, leido: object): void {
      expect(parte(r, 'alumnoEditado')).toEqual(editado);
      expect(parte(r, 'alumnoLeido')).toEqual(leido);
      expect((r.request.body as FormData).has('file')).toBeFalse();
      expect(Object.keys(parte(r, 'alumnoEditado')).length).toBe(19);
    }

    function editar(cambios: Record<string, string | boolean>): void {
      ficha.toggleEditBasicInfo();
      for (const [campo, valor] of Object.entries(cambios)) {
        typeof valor === 'boolean' ? marcar(campo, valor) : escribir(campo, valor);
      }
    }

    function guardar(): TestRequest {
      ficha.applyBasicInfoChanges();
      return peticion('PUT');
    }

    /** Cambio el teléfono a la vez que otra persona, y queda la ventana abierta. */
    async function preguntar(ajeno: object = {}, propio: Record<string, string | boolean> = {}): Promise<void> {
      editar({ telefono: '611111111', ...propio });
      rechazarDatos(guardar());
      expect(ficha.guardandoDatos).withContext('releyendo').toBeTrue();
      leer(FICHA({ telefono: '+34699999999', ...ajeno }));
      await asentar();
      expect(ventana()).not.toBeNull();
      expect(ficha.guardandoDatos).withContext('la ventana espera a la persona').toBeFalse();
      expect(avisados()).toEqual([]);
      sinModalDelInterceptor();
    }

    /** La edición sigue como estaba: guardar otra vez envía lo mismo. */
    function sigueEditando(): void {
      expect(ventana()).toBeNull();
      expect(ficha.editingBasicInfo).toBeTrue();
      expect(ficha.pendingBasicInfoChanges).toEqual({ telefono: '611111111' });
      expect(ficha.guardandoDatos).toBeFalse();
      expect(ficha.resolviendoConflicto).toBeFalse();
      lleva(guardar(), { ...LEIDO, telefono: '611111111' }, LEIDO);
    }

    it('elijo lo mío: se reenvía entero, con lo de ahora en «antes», y la ficha se relee', async () => {
      await preguntar({ direccion: 'Calle Nueva 2', cuantiaTarifa: 31, fechaAltaInicial: '2020-01-02T12:00:00' });
      expect(preguntas().length).toBe(1);
      expect(preguntas()[0]).toContain('Teléfono principal');
      expect(preguntas()[0]).toContain('611111111');
      expect(preguntas()[0]).toContain('699999999');
      elegir('mio');
      const r = peticion('PUT');
      const ahora = {
        ...LEIDO, telefono: '+34699999999', direccion: 'Calle Nueva 2', cuantiaTarifa: 31, fechaAltaInicial: '2020-01-02',
      };
      lleva(r, { ...ahora, telefono: '611111111' }, ahora);
      expect(ficha.guardandoDatos).toBeTrue();
      r.flush({});
      await asentar();
      expect(ventana()).toBeNull();
      expect(avisados()).toEqual([['exito', GUARDADO]]);
      expect(ficha.editingBasicInfo).toBeFalse();
      expect(ficha.pendingBasicInfoChanges).toEqual({});
      expect(ficha.guardandoDatos).toBeFalse();
      leer(FICHA({ telefono: '611111111', direccion: 'Calle Nueva 2' }));
      expect(ficha.alumno.direccion).toBe('Calle Nueva 2');
    });

    it('elijo lo de ahora: ni se envía ni se avisa; se cierra la edición y se relee', async () => {
      await preguntar();
      elegir('ahora');
      await asentar();
      http.expectNone({ method: 'PUT', url: URL_FICHA });
      expect(ventana()).toBeNull();
      expect(avisados()).toEqual([]);
      expect(ficha.editingBasicInfo).toBeFalse();
      expect(ficha.pendingBasicInfoChanges).toEqual({});
      expect(ficha.resolviendoConflicto).toBeFalse();
      leer(FICHA({ telefono: '+34699999999' }));
      expect(ficha.alumno.telefono).toBe('+34699999999');
      expect(parte(guardarTelefono(), 'alumnoLeido').telefono).toBe('+34699999999');
    });

    it('vuelvo a la ficha: lo escrito y lo leído siguen, y guardar otra vez envía el mismo «antes»', async () => {
      await preguntar({ direccion: 'Calle Nueva 2' });
      pulsar('.conflicto__volver');
      expect(avisados()).toEqual([]);
      sinPeticiones();
      expect((ficha as any).fichaLeida.telefono).toBe('+34600000000');
      expect(ficha.alumno.telefono).toBe('+34600000000');
      sigueEditando();
    });

    for (const [caso, motivo, fallar] of FALLOS) {
      it(`el reenvío falla (${caso}): dice por qué y lo escrito sigue`, async () => {
        await preguntar();
        elegir('mio');
        fallar(peticion('PUT'));
        await asentar();
        unSoloAviso(motivo ?? 'Error al actualizar la información');
        sinModalDelInterceptor();
        sinPeticiones();
        sigueEditando();
      });
    }

    it('la otra persona escribió lo mismo, con prefijo: cuenta como guardado sin reenviar', async () => {
      editar({ telefono: '611111111' });
      rechazarDatos(guardar());
      leer(FICHA({ telefono: '+34611111111' }));
      await asentar();
      http.expectNone({ method: 'PUT', url: URL_FICHA });
      expect(ventana()).toBeNull();
      expect(avisados()).toEqual([['exito', GUARDADO]]);
      expect(ficha.editingBasicInfo).toBeFalse();
      peticion('GET');
    });

    it('la otra persona solo cambió otros datos: se reenvía sin preguntar, con lo suyo igual en los dos lados', async () => {
      editar({ telefono: '611111111' });
      rechazarDatos(guardar());
      // El teléfono y la fecha, con otro formato: es la misma lectura.
      leer(FICHA({
        telefono: '600000000', email: 'otra@ejemplo.test', fechaNacimiento: '2018-03-05T12:00:00', nif: '12345678Z',
        fechaBaja: '2026-11-30T12:00:00', autorizacionWeb: false, responsableLegalNombre: 'Ana Ficticia', observaciones: 'Lo suyo',
      }));
      await asentar();
      expect(ventana()).toBeNull();
      const ahora = {
        ...LEIDO, telefono: '600000000', email: 'otra@ejemplo.test', fechaBaja: '2026-11-30', autorizacionWeb: false,
        responsableLegalNombre: 'Ana Ficticia', observaciones: 'Lo suyo',
      };
      const r = peticion('PUT');
      lleva(r, { ...ahora, telefono: '611111111' }, ahora);
      r.flush({});
      await asentar();
      expect(avisados()).toEqual([['exito', GUARDADO]]);
      sinModalDelInterceptor();
    });

    it('la fecha y el DNI sin tocar no cuentan como cambio de nadie, aunque la relectura los traiga en crudo', async () => {
      editar({ telefono: '611111111', fechaNacimiento: '2018-03-06', nif: '87654321x' });
      rechazarDatos(guardar());
      leer(FICHA({ telefono: '+34699999999' }));
      await asentar();
      expect(preguntas().length).withContext('solo el teléfono').toBe(1);
      elegir('mio');
      const ahora = { ...LEIDO, telefono: '+34699999999' };
      lleva(peticion('PUT'), { ...ahora, telefono: '611111111', fechaNacimiento: '2018-03-06', nif: '87654321X' }, ahora);
    });

    for (const cual of ['mio', 'ahora'] as const) {
      it(`choca solo el teléfono y elijo ${cual}: mi baja general y mi autorización web llegan en el reenvío`, async () => {
        await preguntar({}, { fechaBaja: '2026-12-01', autorizacionWeb: false });
        expect(preguntas().length).toBe(1);
        elegir(cual);
        const ahora = { ...LEIDO, telefono: '+34699999999' };
        lleva(
          peticion('PUT'),
          { ...ahora, telefono: cual === 'mio' ? '611111111' : '+34699999999', fechaBaja: '2026-12-01', autorizacionWeb: false },
          ahora
        );
      });
    }

    it('quito la fecha de baja y choca otro dato: quitarla también llega', async () => {
      ficha.cargarAlumno(7);
      leer(FICHA({ fechaBaja: '2026-11-30T12:00:00' }));
      await preguntar({ fechaBaja: '2026-11-30T12:00:00' }, { fechaBaja: '' });
      elegir('mio');
      const r = peticion('PUT');
      expect(parte(r, 'alumnoEditado').fechaBaja).toBeNull();
      expect(parte(r, 'alumnoLeido').fechaBaja).toBe('2026-11-30');
    });

    for (const cual of ['mio', 'ahora'] as const) {
      it(`responsable legal, yo el nombre y la otra persona el DNI: una pregunta, y con ${cual} viaja una sola persona`, async () => {
        const antes = { responsableLegalNombre: 'Ana Ficticia', responsableLegalNif: '12345678Z' };
        ficha.cargarAlumno(7);
        leer(FICHA(antes));
        editar({ responsableLegalNombre: 'Eva Ficticia', direccion: 'Calle Mía 3' });
        rechazarDatos(guardar());
        leer(FICHA({ ...antes, responsableLegalNif: '87654321X' }));
        await asentar();
        expect(preguntas().length).toBe(1);
        expect(preguntas()[0]).toContain('Eva Ficticia · 12345678Z');
        expect(preguntas()[0]).toContain('Ana Ficticia · 87654321X');
        elegir(cual);
        const ahora = { ...LEIDO, ...antes, responsableLegalNif: '87654321X' };
        const mia = { responsableLegalNombre: 'Eva Ficticia', responsableLegalNif: '12345678Z' };
        lleva(peticion('PUT'), { ...ahora, direccion: 'Calle Mía 3', ...(cual === 'mio' ? mia : {}) }, ahora);
      });
    }

    it('un DNI «00000000Z» es «sin DNI»: si la otra persona lo puso, no choca con el mío', async () => {
      ficha.cargarAlumno(7);
      leer(FICHA({ nif: null }));
      editar({ nif: '12345678Z' });
      rechazarDatos(guardar());
      leer(FICHA({ nif: '00000000Z' }));
      await asentar();
      expect(ventana()).toBeNull();
      lleva(peticion('PUT'), LEIDO, { ...LEIDO, nif: '00000000Z' });
    });

    it('pulsar otra vez mientras se guarda, se relee, se elige o se reenvía no envía nada más', async () => {
      editar({ telefono: '611111111' });
      const primero = guardar();
      const otraVez = (): void => {
        ficha.applyBasicInfoChanges();
        http.expectNone({ method: 'PUT', url: URL_FICHA });
      };
      expect(ficha.guardandoDatos).toBeTrue();
      otraVez();
      rechazarDatos(primero);
      otraVez();
      leer(FICHA({ telefono: '+34699999999' }));
      await asentar();
      otraVez();
      elegir('mio');
      const reenvio = peticion('PUT');
      otraVez();
      reenvio.flush({});
      await asentar();
      expect(ficha.guardandoDatos).toBeFalse();
      expect(avisados()).toEqual([['exito', GUARDADO]]);
    });

    it('si falla, se puede volver a guardar', () => {
      editar({ telefono: '611111111' });
      guardar().flush({}, ERROR_500);
      sigueEditando();
    });

    it('con la ventana de los datos abierta no se envían las observaciones, ni al revés', async () => {
      await preguntar();
      ficha.observacionesDraft = 'Lo mío';
      ficha.guardarObservaciones();
      sinPutObservaciones();
      pulsar('.conflicto__volver');
      await conVentana();
      ficha.applyBasicInfoChanges();
      sinPeticiones();
    });

    describe('si se cancela la edición', () => {
      const sinEdicion = (): void => {
        expect(ventana()).toBeNull();
        expect(ficha.editingBasicInfo).toBeFalse();
        expect(ficha.pendingBasicInfoChanges).toEqual({});
        expect(ficha.guardandoDatos).toBeFalse();
        expect(ficha.resolviendoConflicto).toBeFalse();
        sinPeticiones();
      };

      it('antes de que llegue el 409: ni relee ni pregunta, solo avisa', async () => {
        editar({ telefono: '611111111' });
        const r = guardar();
        ficha.cancelBasicInfoChanges();
        rechazarDatos(r);
        await asentar();
        unSoloAviso(MENSAJE);
        sinEdicion();
      });

      it('y se empieza otra antes de que llegue el 409: la nueva sigue igual', async () => {
        editar({ telefono: '611111111' });
        const r = guardar();
        ficha.cancelBasicInfoChanges();
        editar({ email: 'nuevo@ejemplo.test' });
        rechazarDatos(r);
        await asentar();
        expect(ventana()).toBeNull();
        unSoloAviso(MENSAJE);
        lleva(guardar(), { ...LEIDO, email: 'nuevo@ejemplo.test' }, LEIDO);
      });

      it('mientras se relee: la lectura se corta y se avisa', async () => {
        editar({ telefono: '611111111' });
        rechazarDatos(guardar());
        const lectura = peticion('GET');
        ficha.cancelBasicInfoChanges();
        expect(lectura.cancelled).toBeTrue();
        await asentar();
        unSoloAviso(MENSAJE);
        sinEdicion();
      });

      it('entre la lectura y la ventana: no se abre', async () => {
        editar({ telefono: '611111111' });
        rechazarDatos(guardar());
        leer(FICHA({ telefono: '+34699999999' }));
        ficha.cancelBasicInfoChanges();
        await asentar();
        unSoloAviso(MENSAJE);
        sinEdicion();
      });

      it('durante el reenvío, que acaba con otro 409: no vuelve a preguntar', async () => {
        await preguntar();
        elegir('mio');
        const r = peticion('PUT');
        ficha.cancelBasicInfoChanges();
        expect(r.cancelled).toBeFalse();
        expect(avisados()).toEqual([]);
        rechazarDatos(r);
        await asentar();
        unSoloAviso(MENSAJE);
        sinEdicion();
      });

      it('durante el reenvío, que acaba bien: se avisa y la ficha se relee', async () => {
        await preguntar();
        elegir('mio');
        const r = peticion('PUT');
        ficha.cancelBasicInfoChanges();
        r.flush({});
        await asentar();
        expect(avisados()).toEqual([['exito', GUARDADO]]);
        leer(FICHA({ telefono: '611111111' }));
        sinEdicion();
      });

      it('no cierra la ventana de las observaciones', async () => {
        await conVentana();
        ficha.cancelBasicInfoChanges();
        expect(ventana()).not.toBeNull();
      });
    });

    describe('lo escrito mientras se guarda no se pierde', () => {
      it('en otro campo y en el mismo: la edición sigue abierta solo con eso, y lo guardado ya es lo leído', () => {
        editar({ telefono: '611111111', direccion: 'Calle Mía 3' });
        const r = guardar();
        escribir('email', 'nuevo@ejemplo.test');
        escribir('telefono', '622222222');
        r.flush({});
        expect(avisados()).toEqual([['exito', GUARDADO]]);
        leer(FICHA({ telefono: '611111111', direccion: 'Calle Mía 3' }));
        expect(ficha.editingBasicInfo).toBeTrue();
        expect(ficha.pendingBasicInfoChanges).toEqual({ email: 'nuevo@ejemplo.test', telefono: '622222222' });
        const leido = { ...LEIDO, telefono: '611111111', direccion: 'Calle Mía 3' };
        lleva(guardar(), { ...leido, telefono: '622222222', email: 'nuevo@ejemplo.test' }, leido);
      });

      for (const cual of ['mio', 'ahora'] as const) {
        it(`mientras se relee, y luego elijo ${cual}: sigue sin guardar, sin dar por visto lo que otra persona cambió ahí`, async () => {
          editar({ telefono: '611111111' });
          rechazarDatos(guardar());
          escribir('email', 'nuevo@ejemplo.test');
          leer(FICHA({ telefono: '+34699999999', email: 'otra@ejemplo.test' }));
          await asentar();
          elegir(cual);
          if (cual === 'mio') {
            const r = peticion('PUT');
            expect(parte(r, 'alumnoEditado').email).withContext('lo suyo se conserva').toBe('otra@ejemplo.test');
            r.flush({});
          }
          await asentar();
          const telefono = cual === 'mio' ? '611111111' : '+34699999999';
          leer(FICHA({ telefono, email: 'otra@ejemplo.test' }));
          expect(ficha.pendingBasicInfoChanges).toEqual({ email: 'nuevo@ejemplo.test' });
          // Con el email de antes en «alumnoLeido», la API dará 409 y se preguntará.
          lleva(guardar(), { ...LEIDO, telefono, email: 'nuevo@ejemplo.test' }, { ...LEIDO, telefono });
        });
      }

      it('en una edición nueva tras cancelar: sigue abierta, y volver al valor de antes también se guarda', () => {
        editar({ telefono: '611111111' });
        const r = guardar();
        ficha.cancelBasicInfoChanges();
        editar({ telefono: '600000000' });
        r.flush({});
        leer(FICHA({ telefono: '611111111' }));
        lleva(guardar(), { ...LEIDO, telefono: '600000000' }, { ...LEIDO, telefono: '611111111' });
      });
    });

    describe('al dejar de ver al alumno', () => {
      function elOtroSigueIgual(): void {
        expect(ventana()).toBeNull();
        expect(ficha.alumno.id).toBe(8);
        expect(ficha.editingBasicInfo).toBeFalse();
        expect(ficha.guardandoDatos).toBeFalse();
        expect(ficha.resolviendoConflicto).toBeFalse();
        sinPeticiones();
        editar({ direccion: 'Calle de Berta 8' });
        ficha.applyBasicInfoChanges();
        const suyo = { ...LEIDO, nombre: 'Berta', email: 'berta@ejemplo.test', telefono: '655555555' };
        lleva(http.expectOne({ method: 'PUT', url: URL_OTRO }), { ...suyo, direccion: 'Calle de Berta 8' }, suyo);
      }

      it('con la ventana abierta: se cierra y se avisa de que no se guardó', async () => {
        await preguntar();
        irA(8);
        expect(ventana()).toBeNull();
        unSoloAviso(MENSAJE);
        http.expectOne({ method: 'GET', url: URL_OTRO }).flush({ ...OTRO });
        await asentar();
        unSoloAviso(MENSAJE);
        elOtroSigueIgual();
      });

      it('mientras se relee: la lectura se corta y se avisa', async () => {
        editar({ telefono: '611111111' });
        rechazarDatos(guardar());
        const lectura = peticion('GET');
        pasarAlOtro();
        expect(lectura.cancelled).toBeTrue();
        await asentar();
        unSoloAviso(MENSAJE);
        elOtroSigueIgual();
      });

      for (const [caso, aviso, responder] of [
        ['bien', ['exito', GUARDADO], (r: TestRequest) => r.flush({})],
        ['con otro 409', ['error', MENSAJE], rechazarDatos],
        ['con un 500', ['error', 'Error al actualizar la información'], (r: TestRequest) => r.flush({}, ERROR_500)],
      ] as const) {
        it(`durante el reenvío, que acaba ${caso}: solo avisa del resultado`, async () => {
          await preguntar();
          elegir('mio');
          const reenvio = peticion('PUT');
          pasarAlOtro();
          expect(reenvio.cancelled).toBeFalse();
          expect(ficha.guardandoDatos).withContext('es del otro').toBeFalse();
          responder(reenvio);
          await asentar();
          expect(avisados()).toEqual([[...aviso]]);
          elOtroSigueIgual();
        });
      }

      it('al salir de la ficha con la ventana abierta: se cierra, se avisa y no se queda ocupada', async () => {
        await preguntar();
        ficha.ngOnDestroy();
        expect(ventana()).toBeNull();
        unSoloAviso(MENSAJE);
        expect(ficha.guardandoDatos).toBeFalse();
        sinPeticiones();
      });

      it('al salir mientras se relee: no se queda ocupada', () => {
        editar({ telefono: '611111111' });
        rechazarDatos(guardar());
        ficha.ngOnDestroy();
        expect(peticion('GET').cancelled).toBeTrue();
        expect(ficha.guardandoDatos).toBeFalse();
        unSoloAviso(MENSAJE);
      });
    });
  });

  it('409 en el formulario: el mensaje una sola vez y sigue abierto con lo escrito', () => {
    abrirFormulario();
    ficha.alumnoForm.patchValue({ telefono: '611111111' });
    ficha.actualizarAlumno(7);
    peticion('PUT').flush(CONFLICTO, { status: 409, statusText: 'Conflict' });
    unSoloAviso(`Error al actualizar. ${MENSAJE}`);
    expect(ficha.mostrarFormulario).toBeTrue();
    expect(ficha.alumnoForm.value.telefono).toBe('611111111');
    http.expectNone(URL_FICHA);
  });

  it('un motivo que llega como texto también se enseña', () => {
    guardarTelefono().flush('El alumno con NIF ficticio ya existe.', { status: 409, statusText: 'Conflict' });
    unSoloAviso('El alumno con NIF ficticio ya existe.');
  });

  for (const [caso, cuerpo, status] of [
    ['sin mensaje', {}, 500],
    ['con la página de un proxy', '<html><body>502 Bad Gateway</body></html>', 502],
  ] as const) {
    it(`error ${caso}: el texto de siempre, una sola vez`, () => {
      guardarTelefono().flush(cuerpo, { status, statusText: 'Error' });
      unSoloAviso('Error al actualizar la información');
      expect(ficha.editingBasicInfo).toBeTrue();
    });
  }

  describe('al pasar a otro alumno', () => {
    function editarEmailDelOtro(): void {
      ficha.toggleEditBasicInfo();
      escribir('email', 'berta-nuevo@ejemplo.test');
    }

    function sigueEditandoElOtro(): void {
      expect(ficha.editingBasicInfo).toBeTrue();
      expect(ficha.pendingBasicInfoChanges).toEqual({ email: 'berta-nuevo@ejemplo.test' });
      http.expectNone(URL_FICHA);
      ficha.applyBasicInfoChanges();
      const r = http.expectOne({ method: 'PUT', url: URL_OTRO });
      expect(parte(r, 'alumnoLeido').nombre).toBe('Berta');
      expect(cambiados(r)).toEqual({ email: 'berta-nuevo@ejemplo.test' });
    }

    it('lo escrito, sus errores, la edición y la foto del anterior no pasan al nuevo', () => {
      ficha.toggleEditBasicInfo();
      escribir('telefono', '611111111');
      escribir('email', 'no-es-un-correo');
      ficha.imagenPreview = 'data:image/jpeg;base64,ficticia';
      pasarAlOtro();
      expect(ficha.editingBasicInfo).toBeFalse();
      expect(ficha.pendingBasicInfoChanges).toEqual({});
      expect(ficha.hasBasicInfoErrors()).toBeFalse();
      expect(ficha.imagenPreview).toBeNull();
      expect(ficha.getDisplayedBasicInfo('email')).toBe('berta@ejemplo.test');
      ficha.applyBasicInfoChanges();
      http.expectNone((r) => r.method === 'PUT');
      editarEmailDelOtro();
      sigueEditandoElOtro();
    });

    for (const [caso, releer] of [
      ['al recargarla', () => ficha.cargarAlumno(7)],
      ['pasando por la ficha en nulo', () => irA(7)],
    ] as const) {
      it(`releer al MISMO alumno ${caso} conserva lo que se está escribiendo`, () => {
        ficha.toggleEditBasicInfo();
        escribir('telefono', '611111111');
        escribir('email', 'no-es-un-correo');
        releer();
        leer(FICHA({ telefono: '+34699999999' }));
        expect(ficha.editingBasicInfo).toBeTrue();
        expect(ficha.pendingBasicInfoChanges).toEqual({ telefono: '611111111', email: 'no-es-un-correo' });
        expect(ficha.hasBasicInfoError('email')).toBeTrue();
        escribir('email', 'ruben@ejemplo.test');
        ficha.applyBasicInfoChanges();
        const r = peticion('PUT');
        expect(parte(r, 'alumnoLeido').telefono).withContext('lo leído al empezar').toBe('+34600000000');
        expect(cambiados(r)).toEqual({ telefono: '611111111' });
      });
    }

    it('mientras carga el nuevo no se envía lo escrito para el anterior', () => {
      ficha.toggleEditBasicInfo();
      escribir('telefono', '611111111');
      irA(8);
      ficha.applyBasicInfoChanges();
      http.expectNone((r) => r.method === 'PUT');
    });

    it('si `alumnoId` ya es el del nuevo, los datos y la foto van al alumno del que son', async () => {
      ficha.alumnoId = 8;
      expect(cambiados(guardarTelefono())).toEqual({ telefono: '611111111' });
      expect(parte(await subirFoto(), 'alumnoLeido').nombre).toBe('Rubén');
      http.expectNone(URL_OTRO);
    });

    it('datos: el guardado del anterior que acaba bien solo avisa', () => {
      const r = guardarTelefono();
      pasarAlOtro();
      editarEmailDelOtro();
      r.flush({});
      expect(avisos.lista().map((a) => a.texto)).toEqual(['Información actualizada correctamente']);
      sigueEditandoElOtro();
    });

    it('datos: el guardado del anterior que falla avisa y no toca lo del nuevo', () => {
      const r = guardarTelefono();
      pasarAlOtro();
      editarEmailDelOtro();
      r.flush(CONFLICTO, { status: 409, statusText: 'Conflict' });
      unSoloAviso(MENSAJE);
      sigueEditandoElOtro();
    });

    it('datos: si acaba mientras carga el nuevo, no relee al anterior y su edición queda cerrada', () => {
      const r = guardarTelefono();
      irA(8);
      r.flush({});
      http.expectNone(URL_FICHA);
      expect(ficha.editingBasicInfo).toBeFalse();
      expect(ficha.pendingBasicInfoChanges).toEqual({});
    });

    it('formulario: el guardado del anterior que acaba bien no cierra el del nuevo ni relee', () => {
      abrirFormulario();
      ficha.actualizarAlumno(7);
      const r = peticion('PUT');
      ficha.mostrarFormulario = false;
      pasarAlOtro();
      abrirFormulario();
      r.flush({});
      expect(ficha.mostrarFormulario).toBeTrue();
      expect(ficha.alumno.id).toBe(8);
      http.expectNone(URL_FICHA);
    });

    it('foto: si al terminar de leerla ya se ve otro, no se envía y se avisa', async () => {
      const eleccion = elegirFoto();
      pasarAlOtro();
      await eleccion;
      http.expectNone((r) => r.method === 'PUT');
      expect(ficha.imagenPreview).toBeNull();
      unSoloAviso('No se pudo actualizar la imagen');
    });

    it('foto: la subida del anterior que acaba después no cambia la vista previa del nuevo ni relee', async () => {
      const r = await subirFoto();
      pasarAlOtro();
      r.flush({});
      // Margen para que el lector de la vista previa termine.
      await new Promise((listo) => setTimeout(listo, 50));
      expect(ficha.imagenPreview).toBeNull();
      http.expectNone(URL_FICHA);
    });

    it('documento: si al terminar de leerlo ya se ve otro, no se sube y se avisa', async () => {
      const eleccion = ficha.onDocumentoSelected(eventoConJpg());
      pasarAlOtro();
      await eleccion;
      http.expectNone((r) => r.method === 'POST');
      unSoloAviso('No se pudo subir el documento');
    });

    it('documento: la subida del anterior que acaba después no toca los documentos del nuevo', async () => {
      await ficha.onDocumentoSelected(eventoConJpg());
      const r = http.expectOne({ method: 'POST', url: `${URL_FICHA}/documentos` });
      pasarAlOtro();
      const releerDocumentos = (ficha as any).cargarDocumentosAlumno as jasmine.Spy;
      releerDocumentos.calls.reset();
      r.flush({ id: 1 });
      expect(releerDocumentos).not.toHaveBeenCalled();
      expect(avisos.lista().length).toBe(1);
    });

    it('relectura del anterior que llega con el nuevo en pantalla: se descarta y no borra lo escrito', () => {
      ficha.cargarAlumno(7);
      const tardia = peticion('GET');
      pasarAlOtro();
      editarEmailDelOtro();
      tardia.flush(FICHA());
      // Pedirla cuando ya se ve otro, tampoco.
      ficha.cargarAlumno(7);
      expect(ficha.alumno.id).toBe(8);
      expect(ficha.alumnoId).toBe(8);
      expect(ficha.cargando).toBeFalse();
      expect(ficha.refrescando).toBeFalse();
      sigueEditandoElOtro();
    });

    it('relectura del anterior que falla mientras carga el nuevo: ni avisa ni quita su carga', () => {
      ficha.cargarAlumno(7);
      const tardia = peticion('GET');
      irA(8);
      tardia.flush({}, { status: 500, statusText: 'Error' });
      expect(avisos.lista()).toEqual([]);
      expect(ficha.cargando).toBeTrue();
      http.expectOne({ method: 'GET', url: URL_OTRO }).flush({ ...OTRO });
      expect(ficha.alumno.id).toBe(8);
      expect(ficha.cargando).toBeFalse();
      expect(ficha.refrescando).toBeFalse();
    });

    it('ir y volver: se ve el de la ruta, aunque el otro llegue después', () => {
      ficha.cargarAlumno(7);
      const relectura = peticion('GET');
      irA(8);
      const delOtro = http.expectOne({ method: 'GET', url: URL_OTRO });
      irA(7);
      const vuelta = peticion('GET');
      relectura.flush(FICHA());
      expect(ficha.alumno.id).toBe(7);
      delOtro.flush({ ...OTRO });
      expect(ficha.alumno.id).toBe(7);
      vuelta.flush(FICHA({ telefono: '+34699999999' }));
      expect(ficha.alumno.telefono).toBe('+34699999999');
      expect(ficha.cargando).toBeFalse();
      expect(ficha.refrescando).toBeFalse();
    });

    it('observaciones: el guardado del anterior que acaba después solo avisa', () => {
      ficha.observacionesDraft = 'Nota ficticia';
      ficha.guardarObservaciones();
      const r = http.expectOne({ method: 'PUT', url: `${URL_FICHA}/observaciones` });
      pasarAlOtro();
      r.flush({});
      expect(avisos.lista().map((a) => a.texto)).toEqual(['Observaciones actualizadas']);
      expect(ficha.alumno.observaciones).toBeNull();
      expect(ficha.guardandoObservaciones).toBeFalse();
      editarEmailDelOtro();
      sigueEditandoElOtro();
    });

    it('observaciones: «Guardando…» del anterior no pasa al nuevo ni apaga el suyo al acabar', () => {
      ficha.observacionesDraft = 'Nota ficticia';
      ficha.guardarObservaciones();
      const delAnterior = http.expectOne({ method: 'PUT', url: `${URL_FICHA}/observaciones` });
      expect(ficha.guardandoObservaciones).toBeTrue();
      pasarAlOtro();
      expect(ficha.guardandoObservaciones).toBeFalse();

      ficha.observacionesDraft = 'Nota de Berta';
      ficha.guardarObservaciones();
      const delNuevo = http.expectOne({ method: 'PUT', url: `${URL_OTRO}/observaciones` });
      delAnterior.flush({});
      expect(ficha.guardandoObservaciones).toBeTrue();
      delNuevo.flush({});
      expect(ficha.guardandoObservaciones).toBeFalse();
      expect(ficha.alumno.observaciones).toBe('Nota de Berta');
    });

    it('quitar la foto: si acaba después, solo avisa', () => {
      ficha.inputFile = { nativeElement: { value: '' } };
      ficha.eliminarFoto(7);
      const r = http.expectOne({ method: 'DELETE', url: `${URL_FICHA}/imagen` });
      pasarAlOtro();
      r.flush({});
      expect(avisos.lista().map((a) => a.texto)).toEqual(['Imagen eliminada']);
      expect(ficha.imagenPreview).toBeNull();
      http.expectNone(URL_FICHA);
    });
  });

  describe('eliminar al alumno', () => {
    async function eliminar(cuerpo: object): Promise<void> {
      const dialogos = TestBed.inject(DIALOGOS_FICHA);
      const avisar = dialogos.fire.bind(dialogos);
      // La confirmación se acepta sola; los avisos, los de verdad.
      spyOn(dialogos, 'fire').and.callFake((opciones, id) =>
        opciones.showCancelButton ? Promise.resolve({ isConfirmed: true, isDenied: false, isDismissed: false }) : avisar(opciones, id)
      );
      (ficha as any).eliminarAlumnoCompletamente();
      await Promise.resolve();
      await Promise.resolve();
      peticion('DELETE').flush(cuerpo, { status: 409, statusText: 'Conflict' });
    }

    it('409: enseña el motivo de la API, una sola vez', async () => {
      await eliminar({ mensaje: 'El alumno tiene cobros y no se puede eliminar.' });
      unSoloAviso('El alumno tiene cobros y no se puede eliminar.');
    });

    it('sin motivo: el texto de siempre', async () => {
      await eliminar({});
      unSoloAviso('No se pudo eliminar al alumno');
    });
  });
});
