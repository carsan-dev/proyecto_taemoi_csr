import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../core/http-context';
import { SaludAlumno } from '../../../interfaces/profesor';
import { AvisosService } from '../../avisos/avisos.service';
import { ConflictoEdicionService } from '../../conflicto/conflicto-edicion.service';
import { DialogoConflictoComponent } from '../../conflicto/dialogo-conflicto.component';
import { SaludAlumnoService } from '../../salud/salud-alumno.service';
import { FichaAlumnoComponent } from '../ficha-alumno.component';
import { FichaSaludComponent } from './ficha-salud.component';

const URL = environment.apiUrl + '/alumnos/7/salud';
const DTO: SaludAlumno = {
  alumnoId: 7, registrado: true, tieneDiscapacidad: true, discapacidadTipos: ['FISICA'], discapacidadOtra: null,
  lesionEnfermedad: true, descripcion: 'Descripción ficticia', impideActividad: true, impideDetalle: 'Detalle ficticio', alergias: 'Alergia ficticia',
};
/** Lo que va en `antes`: los campos de salud leídos, sin metadatos. */
const LEIDO = {
  tieneDiscapacidad: true, discapacidadTipos: ['FISICA'], discapacidadOtra: null, lesionEnfermedad: true, descripcion: 'Descripción ficticia',
  impideActividad: true, impideDetalle: 'Detalle ficticio', alergias: 'Alergia ficticia',
};

describe('FichaSaludComponent', () => {
  let fixture: ComponentFixture<FichaSaludComponent>;
  let c: FichaSaludComponent;
  let http: HttpTestingController;
  let avisos: jasmine.SpyObj<AvisosService>;
  const el = (): HTMLElement => fixture.nativeElement;
  const botones = () => Array.from(el().querySelectorAll('button')).map(b => b.textContent!.trim());
  function abrir(dto: SaludAlumno = DTO): void {
    c.conmutarSalud(); http.expectOne(URL).flush(dto); fixture.detectChanges();
  }
  beforeEach(() => {
    avisos = jasmine.createSpyObj<AvisosService>('AvisosService', ['exito', 'error']);
    TestBed.configureTestingModule({ imports: [FichaSaludComponent], providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AvisosService, useValue: avisos }] });
    fixture = TestBed.createComponent(FichaSaludComponent);
    c = fixture.componentInstance;
    fixture.componentRef.setInput('ficha', { alumno: { id: 7, tieneDiscapacidad: true }, bloqueSalud: null } as unknown as FichaAlumnoComponent);
    fixture.componentRef.setInput('alumnoId', 7);
    fixture.detectChanges();
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { fixture.destroy(); http.verify(); });

  it('empieza plegado sin petición; cada apertura hace un GET nuevo con contexto local', () => {
    http.expectNone(URL);
    expect(el().querySelector('[aria-controls]')!.getAttribute('aria-expanded')).toBe('false');
    c.conmutarSalud(); fixture.detectChanges();
    expect(el().querySelector('[role="status"]')!.textContent).toBe('Cargando…');
    const req = http.expectOne(URL);
    expect(req.request.withCredentials).toBeTrue(); expect(req.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    req.flush(DTO); c.conmutarSalud();
    expect(c.salud).toBeNull(); expect(c.formulario).toBeNull();
    c.conmutarSalud(); http.expectOne(URL).flush(DTO);
  });
  it('plegar cancela la petición en vuelo y descarta todos los datos', () => {
    c.conmutarSalud(); const req = http.expectOne(URL); c.conmutarSalud();
    expect(req.cancelled).toBeTrue(); expect(c.salud).toBeNull(); expect(c.cargando).toBeFalse();
  });
  it('carrera 7 a 9: cancela 7 y nunca pinta su respuesta vieja', () => {
    const vieja = new Subject<SaludAlumno>();
    const api = TestBed.inject(SaludAlumnoService);
    const get = spyOn(api, 'obtener').and.returnValue(vieja);
    c.conmutarSalud();
    fixture.componentRef.setInput('alumnoId', 9); fixture.detectChanges();
    expect(vieja.observed).toBeFalse(); expect(c.saludAbierta).toBeFalse();
    get.and.returnValue(of({ ...DTO, alumnoId: 9, alergias: 'Solo nueve' }));
    c.conmutarSalud(); vieja.next(DTO); fixture.detectChanges();
    expect(c.salud?.alumnoId).toBe(9); expect(el().textContent).toContain('Solo nueve');
    expect(el().textContent).not.toContain('Alergia ficticia');
  });
  it('cambiar soloLectura no cierra el bloque ni pierde lo que se edita', () => {
    abrir(); c.editar(); c.formulario!.alergias = 'No perder';
    fixture.componentRef.setInput('soloLectura', true); fixture.detectChanges();
    expect(c.saludAbierta).toBeTrue(); expect(c.editando).toBeTrue(); expect(c.salud).toEqual(DTO);
    expect(c.formulario!.alergias).toBe('No perder');
  });
  it('cambiar alumnoId cierra el bloque y descarta los datos', () => {
    abrir(); c.editar();
    fixture.componentRef.setInput('alumnoId', 9); fixture.detectChanges();
    expect(c.saludAbierta).toBeFalse(); expect(c.editando).toBeFalse(); expect(c.salud).toBeNull(); expect(c.formulario).toBeNull();
  });
  it('sin datos ofrece añadir; con discapacidad sin registro muestra la lista', () => {
    abrir({ ...DTO, registrado: false, tieneDiscapacidad: false, discapacidadTipos: [] });
    expect(el().textContent).toContain('Sin datos de salud registrados.');
    expect(botones()).toContain('Añadir datos de salud');
    c.conmutarSalud(); abrir({ ...DTO, registrado: false, discapacidadTipos: [] });
    expect(el().querySelector('dl')!.textContent).toContain('Sin indicar');
  });
  it('otra sede solo lee, sin Editar ni Añadir', () => {
    fixture.componentRef.setInput('soloLectura', true); fixture.detectChanges(); abrir();
    expect(botones()).not.toContain('Editar'); c.editar(); expect(c.editando).toBeFalse();
    c.conmutarSalud(); abrir({ ...DTO, registrado: false, tieneDiscapacidad: false });
    expect(botones()).not.toContain('Añadir datos de salud');
  });
  it('anonimizada no muestra bloque ni pide salud', () => {
    fixture.componentRef.setInput('anonimizado', true); fixture.detectChanges(); c.conmutarSalud(); c.pedirSalud();
    expect(el().querySelector('section')).toBeNull(); http.expectNone(URL);
  });
  it('cuenta cinco grupos de cambios y descartar vuelve a lectura sin GET', () => {
    abrir(); c.editar(); expect(c.cambios).toBe(0);
    const f = c.formulario!;
    f.tieneDiscapacidad = false; f.discapacidadTipos = ['AUDITIVA']; f.descripcion = 'Otra'; f.impideDetalle = 'Otro'; f.alergias = 'Otra';
    expect(c.cambios).toBe(5);
    c.descartarEdicion(); fixture.detectChanges();
    expect(c.cambios).toBe(0); expect(c.editando).toBeFalse(); expect(c.salud).toEqual(DTO); http.expectNone(URL);
  });
  it('no cuenta reordenar tipos como cambio', () => {
    abrir({ ...DTO, discapacidadTipos: ['FISICA', 'AUDITIVA'] }); c.editar();
    c.formulario!.discapacidadTipos = ['AUDITIVA', 'FISICA']; expect(c.cambios).toBe(0);
  });
  it('Otra vacía no envía y muestra el error junto al campo', () => {
    abrir(); c.editar(); c.formulario!.discapacidadTipos = ['OTRA']; c.formulario!.discapacidadOtra = '   ';
    c.guardar(); fixture.detectChanges(); http.expectNone(URL);
    expect(el().textContent).toContain('Indica cuál es la discapacidad.');
  });
  it('con un tipo sin Otra el detalle se enseña, se envía recortado y cuenta como cambio', () => {
    abrir({ ...DTO, discapacidadTipos: ['INTELECTUAL'], discapacidadOtra: 'Detalle guardado' });
    expect(el().querySelector('dl')!.textContent).toContain('Detalle guardado');
    c.editar(); fixture.detectChanges();
    expect((el().querySelector('#ficha-discapacidad-otra') as HTMLInputElement).value).toBe('Detalle guardado');
    c.formulario!.discapacidadOtra = '  Detalle nuevo  '; expect(c.cambios).toBe(1);
    c.guardar();
    const req = http.expectOne(URL);
    expect(req.request.body.discapacidadTipos).toEqual(['INTELECTUAL']);
    expect(req.request.body.discapacidadOtra).toBe('Detalle nuevo');
    req.flush({ ...DTO, discapacidadTipos: ['INTELECTUAL'], discapacidadOtra: 'Detalle nuevo' });
  });
  it('sin Otra el detalle es opcional: vaciarlo guarda y lo borra', () => {
    abrir({ ...DTO, discapacidadOtra: 'Detalle guardado' });
    c.editar(); c.formulario!.discapacidadOtra = '   '; c.guardar();
    const req = http.expectOne(URL);
    expect(req.request.body.discapacidadOtra).toBeNull();
    req.flush(DTO);
  });
  it('sin tipos o con No, el detalle no se envía', () => {
    abrir(); c.editar(); c.formulario!.discapacidadTipos = []; c.formulario!.discapacidadOtra = 'Resto'; c.guardar();
    const sinTipos = http.expectOne(URL);
    expect(sinTipos.request.body.discapacidadOtra).toBeNull();
    sinTipos.flush({ ...DTO, discapacidadTipos: [] });
    c.editar(); c.formulario!.tieneDiscapacidad = false; c.formulario!.discapacidadOtra = 'Resto'; c.guardar();
    const conNo = http.expectOne(URL);
    expect(conNo.request.body.discapacidadTipos).toEqual([]);
    expect(conNo.request.body.discapacidadOtra).toBeNull();
    conNo.flush({ ...DTO, tieneDiscapacidad: false, discapacidadTipos: [] });
  });
  it('PUT exacto, sin metadatos de lectura; al terminar sale de la edición', () => {
    abrir(); c.editar(); c.formulario!.tieneDiscapacidad = false; c.guardar();
    const req = http.expectOne(URL);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ tieneDiscapacidad: false, discapacidadTipos: [], discapacidadOtra: null,
      lesionEnfermedad: true, descripcion: DTO.descripcion, impideActividad: true, impideDetalle: DTO.impideDetalle, alergias: DTO.alergias, antes: LEIDO });
    expect(c.guardando).toBeTrue();
    c.guardar(); http.expectNone(URL);
    req.flush({ ...DTO, tieneDiscapacidad: false, discapacidadTipos: [] });
    expect(c.editando).toBeFalse();
    expect(avisos.exito).toHaveBeenCalledWith('Datos de salud guardados.'); http.expectNone(URL);
  });
  it('editar en la app no reenvía el origen anterior', () => {
    abrir({ ...DTO, origen: 'PREINSCRIPCION' }); c.editar(); c.formulario!.alergias = 'Otra'; c.guardar();
    const req = http.expectOne(URL);
    expect('origen' in req.request.body).toBeFalse();
    req.flush({ ...DTO, alergias: 'Otra', origen: 'APP' });
  });
  it('sin cambios el botón interno dice Cancelar; con cambios no se ve y manda la barra', () => {
    abrir(); c.editar(); fixture.detectChanges();
    expect(botones()).toContain('Cancelar'); expect(botones()).not.toContain('Descartar');
    c.formulario!.alergias = 'Otra'; fixture.detectChanges();
    expect(botones()).not.toContain('Cancelar'); expect(botones()).not.toContain('Descartar');
  });
  it('Editar lleva el lápiz y sigue siendo un botón aparte de Ocultar salud', () => {
    abrir();
    const editar = Array.from(el().querySelectorAll('button')).find(b => b.textContent!.trim() === 'Editar')!;
    expect(editar.querySelector('i.bi.bi-pencil')).not.toBeNull();
    expect(botones()).toContain('Ocultar salud');
  });
  it('con No envía los textos asociados como null, aunque hubiese texto guardado', () => {
    abrir(); c.editar(); c.formulario!.lesionEnfermedad = false; c.formulario!.impideActividad = false; c.guardar();
    const req = http.expectOne(URL);
    expect(req.request.body.descripcion).toBeNull(); expect(req.request.body.impideDetalle).toBeNull();
    req.flush({ ...DTO, lesionEnfermedad: false, descripcion: null, impideActividad: false, impideDetalle: null });
  });
  it('el error del servidor conserva la edición y todo lo escrito', () => {
    abrir(); c.editar(); c.formulario!.alergias = 'No perder'; c.guardar();
    http.expectOne(URL).flush({ mensaje: 'No se pudo guardar.' }, { status: 500, statusText: 'Error' });
    expect(c.editando).toBeTrue(); expect(c.formulario!.alergias).toBe('No perder');
    expect(avisos.error).toHaveBeenCalledWith('No se pudo guardar.'); expect(c.guardando).toBeFalse();
  });
  it('cambiar un dato solo cambia ese: lo demás es igual en lo nuevo y en lo leído, aunque se reordenen los tipos', () => {
    abrir({ ...DTO, discapacidadTipos: ['AUDITIVA', 'FISICA'], discapacidadOtra: ' Detalle ', descripcion: ' Con espacios ' });
    c.editar(); c.formulario!.discapacidadTipos = ['FISICA', 'AUDITIVA']; c.formulario!.alergias = 'Otra'; c.guardar();
    const req = http.expectOne(URL), { antes, ...nuevo } = req.request.body;
    expect(antes.alergias).toBe('Alergia ficticia');
    expect(nuevo).toEqual({ ...antes, alergias: 'Otra' });
    req.flush({ ...DTO, alergias: 'Otra' });
  });
  it('textos de papel sin un «Sí» van igual en lo nuevo y en lo leído', () => {
    abrir({ ...DTO, lesionEnfermedad: null, descripcion: ' Texto de papel ', impideActividad: false, impideDetalle: 'Detalle de papel' });
    c.editar(); c.formulario!.alergias = 'Otra'; c.guardar();
    const req = http.expectOne(URL), { antes, ...nuevo } = req.request.body;
    expect(antes.descripcion).toBe(' Texto de papel ');
    expect(nuevo).toEqual({ ...antes, alergias: 'Otra' });
    req.flush(DTO);
  });
  it('tras guardar, lo leído es lo que devolvió el servidor', () => {
    abrir(); c.editar(); c.formulario!.alergias = 'Segunda'; c.guardar();
    http.expectOne(URL).flush({ ...DTO, alergias: 'Segunda', descripcion: 'De otra persona' });
    c.editar(); c.formulario!.alergias = 'Tercera'; c.guardar();
    const req = http.expectOne(URL);
    expect(req.request.body.antes).toEqual({ ...LEIDO, alergias: 'Segunda', descripcion: 'De otra persona' });
    req.flush(DTO);
  });
  it('error de lectura permite reintentar sin conservar datos', () => {
    c.conmutarSalud(); http.expectOne(URL).flush({}, { status: 500, statusText: 'Error' }); fixture.detectChanges();
    expect(el().querySelector('pn-bloque-error')!.textContent).toContain('No se han podido leer los datos de salud.');
    c.pedirSalud(); http.expectOne(URL).flush(DTO); expect(c.error).toBeNull();
  });
  it('destruir con el bloque abierto y el formulario poblado cancela lo que va en vuelo y borra el DTO y el formulario', () => {
    const ficha = c.ficha; expect(ficha.bloqueSalud).toBe(c);
    abrir(); c.editar(); c.formulario!.alergias = 'Otra'; c.guardar();
    const req = http.expectOne(URL);
    expect(c.salud).not.toBeNull(); expect(c.formulario).not.toBeNull(); expect(req.cancelled).toBeFalse();
    fixture.destroy();
    expect(req.cancelled).toBeTrue(); expect(c.salud).toBeNull(); expect(c.formulario).toBeNull();
    expect(ficha.bloqueSalud).toBeNull();
  });
  it('pasar a anonimizado con el bloque abierto cancela y borra los datos, y no deja cambios pendientes', () => {
    abrir(); c.editar(); c.formulario!.alergias = 'Otra'; c.guardar();
    const req = http.expectOne(URL);
    fixture.componentRef.setInput('anonimizado', true); fixture.detectChanges();
    expect(req.cancelled).toBeTrue(); expect(c.saludAbierta).toBeFalse(); expect(c.guardando).toBeFalse();
    expect(c.salud).toBeNull(); expect(c.formulario).toBeNull(); expect(c.cambios).toBe(0);
    expect(el().querySelector('section')).toBeNull();
  });

  describe('textos sin respuesta afirmativa (fichas importadas de papel)', () => {
    const CUERPO = { tieneDiscapacidad: true, discapacidadTipos: ['FISICA'], discapacidadOtra: null, alergias: 'Otra' };
    function guardarCuerpo(): unknown {
      c.formulario!.alergias = 'Otra'; c.guardar();
      const req = http.expectOne(URL), { antes: _antes, ...cuerpo } = req.request.body;
      req.flush(DTO);
      return cuerpo;
    }
    for (const leido of [null, false]) {
      const papel: SaludAlumno = { ...DTO, lesionEnfermedad: leido, descripcion: '  Texto de papel ', impideActividad: leido, impideDetalle: 'Detalle de papel' };
      it(`con ${leido} sin cambiar envía el texto original tal cual y no cuenta cambios`, () => {
        abrir(papel); c.editar(); expect(c.cambios).toBe(0);
        expect(guardarCuerpo()).toEqual({ ...CUERPO, lesionEnfermedad: leido, descripcion: '  Texto de papel ', impideActividad: leido, impideDetalle: 'Detalle de papel' });
      });
      it(`de ${leido} a Sí envía el texto del formulario`, () => {
        abrir(papel); c.editar();
        c.formulario!.lesionEnfermedad = true; c.formulario!.impideActividad = true; c.formulario!.impideDetalle = ' Otro detalle ';
        expect(guardarCuerpo()).toEqual({ ...CUERPO, lesionEnfermedad: true, descripcion: 'Texto de papel', impideActividad: true, impideDetalle: 'Otro detalle' });
      });
      it(`con ${leido}, marcar Sí, escribir y volver atrás conserva el texto original`, () => {
        abrir(papel); c.editar();
        c.formulario!.lesionEnfermedad = true; c.formulario!.descripcion = 'Escrito';
        c.formulario!.lesionEnfermedad = leido;
        expect(guardarCuerpo()).toEqual({ ...CUERPO, lesionEnfermedad: leido, descripcion: '  Texto de papel ', impideActividad: leido, impideDetalle: 'Detalle de papel' });
      });
    }
    it('de sin indicar a No conserva el texto, que nadie ha visto ni pedido borrar', () => {
      abrir({ ...DTO, lesionEnfermedad: null, descripcion: 'Texto de papel', impideActividad: null, impideDetalle: 'Detalle de papel' }); c.editar();
      c.formulario!.lesionEnfermedad = false; c.formulario!.impideActividad = false;
      expect(guardarCuerpo()).toEqual({ ...CUERPO, lesionEnfermedad: false, descripcion: 'Texto de papel', impideActividad: false, impideDetalle: 'Detalle de papel' });
    });
    for (const nuevo of [false, null]) {
      it(`de Sí a ${nuevo} envía null`, () => {
        abrir(); c.editar(); c.formulario!.lesionEnfermedad = nuevo; c.formulario!.impideActividad = nuevo;
        expect(guardarCuerpo()).toEqual({ ...CUERPO, lesionEnfermedad: nuevo, descripcion: null, impideActividad: nuevo, impideDetalle: null });
      });
    }
    it('con Sí envía el texto editado del formulario', () => {
      abrir(); c.editar(); c.formulario!.descripcion = ' Otra descripción '; c.formulario!.impideDetalle = '   ';
      expect(guardarCuerpo()).toEqual({ ...CUERPO, lesionEnfermedad: true, descripcion: 'Otra descripción', impideActividad: true, impideDetalle: null });
    });
  });

  describe('otra persona cambió lo mismo (pieza 5)', () => {
    const MOTIVO = 'Otra persona ha cambiado los datos de salud de este alumno mientras lo tenías abierto.';
    const EXITO = 'Datos de salud guardados.';
    const VALORES = ['ficticia', 'ficticio', 'Lo mío', 'Lo suyo', 'De otra persona'];
    let consola: jasmine.Spy[];

    beforeEach(() => {
      // La ventana, ya cargada: el `import()` del navegador tarda más que `asentar()`.
      (TestBed.inject(ConflictoEdicionService) as unknown as { cargarComponente: () => Promise<unknown> }).cargarComponente = () =>
        Promise.resolve(DialogoConflictoComponent);
      consola = (['log', 'info', 'debug', 'warn', 'error'] as const).map(m => spyOn(console, m));
    });
    afterEach(() => {
      fixture.destroy();
      expect(ventana()).toBeNull();
      // Ni la consola (Angular puede avisar de otras cosas en desarrollo) ni los avisos llevan nunca un dato de salud.
      for (const dicho of [...consola, avisos.error, avisos.exito].flatMap(e => e.calls.allArgs())) {
        for (const valor of VALORES) expect(JSON.stringify(dicho)).not.toContain(valor);
      }
    });

    const asentar = async () => { await new Promise(r => setTimeout(r)); if (!fixture.componentRef.hostView.destroyed) fixture.detectChanges(); };
    const ventana = () => document.querySelector<HTMLElement>('pn-dialogo-conflicto');
    const peticion = (metodo: 'GET' | 'PUT'): TestRequest => {
      const r = http.expectOne(URL);
      expect(r.request.method).toBe(metodo);
      expect(r.request.context.get(ERROR_HANDLED_LOCALLY)).withContext('sin SweetAlert2 del interceptor').toBeTrue();
      return r;
    };
    const rechazar = (r: TestRequest, mensaje = MOTIVO) =>
      r.flush({ mensaje, codigo: 'EDICION_SIMULTANEA', campos: ['alergias'] }, { status: 409, statusText: 'Conflict' });
    const datos = () => Array.from(ventana()!.querySelectorAll('fieldset')).map(f => [
      f.querySelector('legend')!.textContent, ...Array.from(f.querySelectorAll('.conflicto__valor')).map(v => v.textContent),
    ]);
    const pulsar = (selector: string) => ventana()!.querySelector<HTMLButtonElement>(selector)!.click();
    /** Una elección por dato, en su orden, y «Guardar». */
    const elegir = async (...elecciones: ('mio' | 'ahora')[]) => {
      const grupos = ventana()!.querySelectorAll('fieldset');
      expect(grupos.length).toBe(elecciones.length);
      elecciones.forEach((e, i) => grupos[i].querySelectorAll('input')[e === 'mio' ? 0 : 1].click());
      await asentar();
      pulsar('.conflicto__guardar');
      await asentar();
    };
    /** Escribe en el formulario y guarda, hasta que la API lo rechaza. */
    const rechazado = (cambios: object, leido: SaludAlumno = DTO) => {
      if (!c.saludAbierta) abrir(leido);
      if (!c.editando) c.editar();
      Object.assign(c.formulario!, cambios); c.guardar(); rechazar(peticion('PUT'));
    };
    const releido = async (cambios: Partial<SaludAlumno>) => { peticion('GET').flush({ ...DTO, ...cambios }); await asentar(); };
    /** Los dos cambiaron las alergias, y la otra persona también la lesión. */
    const SUYO: Partial<SaludAlumno> = { alergias: 'Lo suyo', descripcion: 'De otra persona' };
    const conVentana = async () => { rechazado({ alergias: 'Lo mío' }); await releido(SUYO); expect(ventana()).not.toBeNull(); };
    const borrado = () => {
      expect(ventana()).toBeNull(); expect(c.resolviendoConflicto).toBeFalse(); expect(c.guardando).toBeFalse();
      expect(c.salud).toBeNull(); expect(c.formulario).toBeNull(); expect(c.error).toBeNull(); expect(c.cambios).toBe(0);
    };

    it('pregunta solo por lo que chocó, sin avisar aún; con lo mío, viajan los ocho campos en los dos lados', async () => {
      await conVentana();
      expect(datos()).toEqual([['Alergias', 'Lo mío', 'Lo suyo']]);
      expect(ventana()!.querySelector('.conflicto__volver')!.textContent).toBe('Volver a la ficha');
      expect(avisos.error).not.toHaveBeenCalled(); expect(c.guardando).toBeFalse();
      await elegir('mio');
      const r = peticion('PUT');
      expect(c.guardando).toBeTrue();
      expect(r.request.body).toEqual({ ...LEIDO, descripcion: 'De otra persona', alergias: 'Lo mío',
        antes: { ...LEIDO, descripcion: 'De otra persona', alergias: 'Lo suyo' } });
      const guardada = { ...DTO, alergias: 'Lo mío', descripcion: 'De otra persona', origen: 'APP' };
      r.flush(guardada); await asentar();
      expect(ventana()).toBeNull(); expect(c.salud).toEqual(guardada); expect(c.editando).toBeFalse(); expect(c.guardando).toBeFalse();
      expect(avisos.exito).toHaveBeenCalledOnceWith(EXITO); expect(avisos.error).not.toHaveBeenCalled();
    });

    it('con lo de ahora no se envía ni se avisa: la pantalla pasa a la última relectura', async () => {
      await conVentana();
      await elegir('ahora');
      expect(ventana()).toBeNull(); expect(c.salud).toEqual({ ...DTO, ...SUYO } as SaludAlumno);
      expect(c.editando).toBeFalse(); expect(c.formulario).toBeNull(); expect(c.guardando).toBeFalse();
      expect(avisos.exito).not.toHaveBeenCalled(); expect(avisos.error).not.toHaveBeenCalled();
      expect(el().querySelector('dl')!.textContent).toContain('Lo suyo');
    });

    it('volver a la ficha conserva lo escrito y lo leído al principio: guardar otra vez envía el mismo `antes`', async () => {
      await conVentana();
      pulsar('.conflicto__volver'); await asentar();
      expect(ventana()).toBeNull(); expect(c.resolviendoConflicto).toBeFalse(); expect(c.guardando).toBeFalse();
      expect(c.salud).toEqual(DTO); expect(c.editando).toBeTrue(); expect(c.formulario!.alergias).toBe('Lo mío');
      expect(avisos.error).not.toHaveBeenCalled(); expect(avisos.exito).not.toHaveBeenCalled();
      c.guardar();
      const r = peticion('PUT');
      expect(r.request.body).toEqual({ ...LEIDO, alergias: 'Lo mío', antes: LEIDO });
      rechazar(r); await releido(SUYO);
      expect(datos()).toEqual([['Alergias', 'Lo mío', 'Lo suyo']]);
    });

    it('si la otra persona cambió otro dato, se reenvía sin ventana y el suyo va igual en los dos lados', async () => {
      rechazado({ alergias: 'Lo mío' });
      await releido({ impideActividad: false, impideDetalle: null, tieneDiscapacidad: true, discapacidadTipos: ['OTRA', 'FISICA'], discapacidadOtra: ' De otra persona ' });
      expect(ventana()).toBeNull();
      const suyo = { ...LEIDO, impideActividad: false, impideDetalle: null, discapacidadTipos: ['FISICA', 'OTRA'], discapacidadOtra: 'De otra persona' };
      const r = peticion('PUT');
      expect(r.request.body).toEqual({ ...suyo, alergias: 'Lo mío', antes: suyo });
      r.flush({ ...DTO, alergias: 'Lo mío' }); await asentar();
      expect(avisos.exito).toHaveBeenCalledOnceWith(EXITO); expect(avisos.error).not.toHaveBeenCalled();
    });

    it('si escribió lo mismo, cuenta como guardado sin reenviar y la pantalla pasa a la relectura', async () => {
      rechazado({ discapacidadTipos: ['VISUAL', 'FISICA'] });
      await releido({ discapacidadTipos: ['VISUAL', 'FISICA'], alergias: 'Lo suyo' });
      expect(ventana()).toBeNull(); expect(c.salud!.alergias).toBe('Lo suyo'); expect(c.salud!.registrado).toBeTrue();
      expect(c.editando).toBeFalse(); expect(avisos.exito).toHaveBeenCalledOnceWith(EXITO);
    });

    it('una respuesta y su texto son un solo dato: nunca la respuesta de una persona con el texto de otra', async () => {
      rechazado({ descripcion: 'Lo mío', impideDetalle: 'Lo mío' });
      await releido({ lesionEnfermedad: false, descripcion: null, impideActividad: null, impideDetalle: 'De otra persona' });
      expect(datos()).toEqual([
        ['Lesión o enfermedad', 'Sí\nLo mío', 'No'],
        ['¿Le impide alguna actividad?', 'Sí\nLo mío', 'Sin indicar\nTexto guardado: De otra persona'],
      ]);
      await elegir('mio', 'ahora');
      const suyo = { ...LEIDO, lesionEnfermedad: false, descripcion: null, impideActividad: null, impideDetalle: 'De otra persona' };
      const r = peticion('PUT');
      expect(r.request.body).toEqual({ ...suyo, lesionEnfermedad: true, descripcion: 'Lo mío', antes: suyo });
      r.flush(DTO); await asentar();
    });

    it('la discapacidad, sus tipos y su detalle también van juntos', async () => {
      rechazado({ discapacidadTipos: ['OTRA'], discapacidadOtra: 'Lo mío' });
      await releido({ discapacidadTipos: ['VISUAL', 'FISICA'], discapacidadOtra: null });
      expect(datos()).toEqual([['¿Tiene discapacidad?', 'Sí: Otra\nLo mío', 'Sí: Física, Visual']]);
      await elegir('mio');
      const r = peticion('PUT');
      expect(r.request.body).toEqual({ ...LEIDO, discapacidadTipos: ['OTRA'], discapacidadOtra: 'Lo mío',
        antes: { ...LEIDO, discapacidadTipos: ['FISICA', 'VISUAL'] } });
      r.flush(DTO); await asentar();
    });

    it('un «No» con texto antiguo guardado se distingue de un «No» sin texto', async () => {
      rechazado({ lesionEnfermedad: false });
      await releido({ lesionEnfermedad: false, descripcion: 'De otra persona' });
      expect(datos()).toEqual([['Lesión o enfermedad', 'No', 'No\nTexto guardado: De otra persona']]);
      pulsar('.conflicto__volver');
    });

    it('un texto sin «Sí» que llega en la relectura no se borra al reenviar', async () => {
      rechazado({ alergias: 'Lo mío' });
      await releido({ lesionEnfermedad: false, descripcion: ' De otra persona ', impideActividad: null, impideDetalle: 'De otra persona' });
      const suyo = { ...LEIDO, lesionEnfermedad: false, descripcion: ' De otra persona ', impideActividad: null, impideDetalle: 'De otra persona' };
      const r = peticion('PUT');
      expect(r.request.body).toEqual({ ...suyo, alergias: 'Lo mío', antes: suyo });
      r.flush(DTO); await asentar();
    });

    it('una lectura por relectura y otra por «Reintentar»; sin los datos de este alumno no se enseña nada', async () => {
      rechazado({ alergias: 'Lo mío' });
      peticion('GET').flush({}, { status: 500, statusText: 'Error' }); await asentar();
      expect(ventana()!.querySelector('.conflicto__fallo')).not.toBeNull(); http.expectNone(URL);
      pulsar('.conflicto__fallo button'); pulsar('.conflicto__fallo button');
      peticion('GET').flush({ ...DTO, alumnoId: 9, alergias: 'Lo suyo' }); await asentar();
      expect(ventana()!.querySelector('.conflicto__fallo')).not.toBeNull(); expect(ventana()!.textContent).not.toContain('Lo suyo');
      pulsar('.conflicto__fallo button');
      await releido(SUYO);
      expect(datos()).toEqual([['Alergias', 'Lo mío', 'Lo suyo']]);
    });

    it('si el alumno ya no está al releer (404), avisa sin ventana y conserva lo escrito', async () => {
      rechazado({ alergias: 'Lo mío' });
      peticion('GET').flush(null, { status: 404, statusText: 'Not Found' }); await asentar();
      expect(ventana()).toBeNull(); expect(c.formulario!.alergias).toBe('Lo mío'); expect(c.guardando).toBeFalse();
      expect(avisos.error).toHaveBeenCalledOnceWith('No se han podido guardar los datos de salud.');
    });

    it('si el reenvío falla, dice por qué y conserva lo escrito y lo leído', async () => {
      await conVentana(); await elegir('mio');
      peticion('PUT').flush({ mensaje: 'No se pudo guardar.' }, { status: 500, statusText: 'Error' }); await asentar();
      expect(ventana()).toBeNull(); expect(avisos.error).toHaveBeenCalledOnceWith('No se pudo guardar.');
      expect(c.guardando).toBeFalse(); expect(c.resolviendoConflicto).toBeFalse(); expect(c.salud).toEqual(DTO); expect(c.formulario!.alergias).toBe('Lo mío');
      c.guardar();
      const r = peticion('PUT'); expect(r.request.body.antes).toEqual(LEIDO); r.flush(DTO);
    });

    it('si vuelve a cambiar mientras se elige, relee una vez y `antes` es lo último leído', async () => {
      await conVentana(); await elegir('mio');
      rechazar(peticion('PUT')); await releido({ alergias: 'Lo suyo, otra vez' });
      expect(datos()).toEqual([['Alergias', 'Lo mío', 'Lo suyo, otra vez']]);
      await elegir('mio');
      const r = peticion('PUT');
      expect(r.request.body).toEqual({ ...LEIDO, alergias: 'Lo mío', antes: { ...LEIDO, alergias: 'Lo suyo, otra vez' } });
      r.flush(DTO); await asentar();
    });

    it('doble pulsación: un solo envío en cada paso, y nada mientras la ventana espera', async () => {
      abrir(); c.editar(); c.formulario!.alergias = 'Lo mío'; c.guardar(); c.guardar();
      rechazar(peticion('PUT')); c.guardar();
      await releido(SUYO);
      c.guardar(); http.expectNone(URL);
      ventana()!.querySelectorAll('input')[0].click(); await asentar();
      pulsar('.conflicto__guardar'); pulsar('.conflicto__guardar'); c.guardar();
      peticion('PUT').flush(DTO); await asentar();
      expect(avisos.exito).toHaveBeenCalledTimes(1);
    });

    it('otro 409 no relee: avisa y lo escrito sigue', async () => {
      abrir(); c.editar(); c.formulario!.alergias = 'Lo mío'; c.guardar();
      peticion('PUT').flush({ mensaje: 'El alumno está dado de baja.' }, { status: 409, statusText: 'Conflict' }); await asentar();
      http.expectNone(URL); expect(ventana()).toBeNull(); expect(avisos.error).toHaveBeenCalledOnceWith('El alumno está dado de baja.');
      expect(c.formulario!.alergias).toBe('Lo mío');
    });

    it('con otra ventana de la ficha en marcha solo avisa, sin releer', async () => {
      (c.ficha as { resolviendoConflicto: boolean }).resolviendoConflicto = true;
      rechazado({ alergias: 'Lo mío' }); await asentar();
      http.expectNone(URL); expect(ventana()).toBeNull(); expect(avisos.error).toHaveBeenCalledOnceWith(MOTIVO);
      expect(c.guardando).toBeFalse(); expect(c.formulario!.alergias).toBe('Lo mío');
    });

    const SALIDAS: [string, () => void][] = [
      ['cambiar de alumno', () => { fixture.componentRef.setInput('alumnoId', 9); fixture.detectChanges(); }],
      ['ocultar los datos', () => c.descartarSalud()],
      ['anonimizar', () => { fixture.componentRef.setInput('anonimizado', true); fixture.detectChanges(); }],
      ['salir', () => fixture.destroy()],
    ];
    for (const [caso, salir] of SALIDAS) {
      it(`${caso} con la ventana abierta la cierra, borra los datos y dice el motivo`, async () => {
        await conVentana();
        salir(); borrado(); await asentar(); borrado();
        expect(avisos.error).toHaveBeenCalledOnceWith(MOTIVO); expect(avisos.exito).not.toHaveBeenCalled();
      });

      it(`${caso} mientras se relee cancela la lectura y no abre la ventana`, async () => {
        rechazado({ alergias: 'Lo mío' });
        const lectura = peticion('GET');
        salir(); await asentar();
        expect(lectura.cancelled).toBeTrue(); borrado(); expect(avisos.error).toHaveBeenCalledOnceWith(MOTIVO);
      });

      it(`${caso} con el reenvío en camino no lo corta ni pinta su respuesta: solo dice cómo acabó`, async () => {
        for (const bien of [true, false]) {
          avisos.error.calls.reset(); avisos.exito.calls.reset();
          if (!bien && caso !== 'ocultar los datos') return;
          await conVentana(); await elegir('mio');
          const r = peticion('PUT');
          salir(); await asentar();
          expect(r.cancelled).toBeFalse(); borrado(); expect(avisos.error).not.toHaveBeenCalled();
          if (bien) r.flush({ ...DTO, alergias: 'Lo mío' }); else rechazar(r);
          await asentar(); borrado(); http.expectNone(URL);
          if (bien) { expect(avisos.exito).toHaveBeenCalledOnceWith(EXITO); expect(avisos.error).not.toHaveBeenCalled(); }
          else { expect(avisos.error).toHaveBeenCalledOnceWith(MOTIVO); expect(avisos.exito).not.toHaveBeenCalled(); }
        }
      });
    }

    it('al pasar a otro alumno, sus datos son los suyos aunque llegue tarde el reenvío del anterior', async () => {
      await conVentana(); await elegir('mio');
      const r = peticion('PUT');
      fixture.componentRef.setInput('alumnoId', 9); fixture.detectChanges();
      const nueve = { ...DTO, alumnoId: 9, alergias: 'Solo nueve' };
      c.conmutarSalud(); http.expectOne(environment.apiUrl + '/alumnos/9/salud').flush(nueve); c.editar();
      r.flush({ ...DTO, alergias: 'Lo mío' }); await asentar();
      expect(c.salud).toEqual(nueve); expect(c.editando).toBeTrue(); expect(c.formulario!.alergias).toBe('Solo nueve');
    });
  });
});
