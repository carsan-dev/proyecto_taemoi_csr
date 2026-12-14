import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';
import { DeporteDelAlumno, FichaAlumnoProfesor, GrupoCompartido } from '../../interfaces/profesor';
import { AuthenticationService } from '../../servicios/authentication/authentication.service';
import { AsistenciaService } from '../../servicios/endpoints/asistencia.service';
import { ProfesorService } from '../../servicios/endpoints/profesor.service';
import { AvisosService } from '../avisos/avisos.service';
import { ConfirmacionService } from '../dialogo/confirmacion.service';
import { FichaProfesorPanelComponent } from './ficha-profesor-panel.component';

function deporte(cambios: Partial<DeporteDelAlumno> = {}): DeporteDelAlumno {
  return {
    deporte: 'TAEKWONDO', deporteNombre: 'Taekwondo', grado: { codigo: 'AMARILLO', nombre: 'Amarillo' }, fechaGrado: '2026-03-12',
    apto: false, deMisGrupos: true, admitePases: true, siguienteGrado: { codigo: 'NARANJA', nombre: 'Naranja' }, pideRojoBordado: false,
    mediasRallas: 4, aplicaRallas: true, cumpleTiempo: true, ...cambios,
  };
}

function ficha(deportes: DeporteDelAlumno[], grupo: Partial<GrupoCompartido> = {}, genero: string | null = null): FichaAlumnoProfesor {
  return {
    id: 3, nombre: 'Ana', apellidos: 'Prueba Ficticia', edad: 9, genero,
    grupos: [{ id: 4, nombre: 'Infantil', sede: null, deporte: 'TAEKWONDO', puedeCambiarRallas: true, ...grupo }],
    contacto: [], deportes,
  };
}

describe('FichaProfesorPanelComponent · rayas desde la ficha (decisión 514)', () => {
  let fixture: ComponentFixture<FichaProfesorPanelComponent>;
  let http: HttpTestingController;
  let avisos: jasmine.SpyObj<AvisosService>;
  let confirmar: jasmine.Spy;
  let cambios: unknown[];
  const url = `${environment.apiUrl}/profesor/grupos/4/alumnos/3/rallas`;
  const el = () => fixture.nativeElement as HTMLElement;
  const texto = (n: Element | null | undefined) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const bloqueDe = (nombre: string) =>
    Array.from(el().querySelectorAll<HTMLElement>('.ficha__bloque')).find((b) => b.querySelector('h2')?.textContent?.trim() === nombre)!;
  const punta = (nombre = 'Taekwondo') => bloqueDe(nombre).querySelector<HTMLButtonElement>('button.ficha__punta');
  const hoja = () => document.querySelector<HTMLDialogElement>('dialog[data-dialogo="rallas"]');
  const cuenta = () => texto(hoja()?.querySelector('[data-cuenta]'));
  const requisitos = () =>
    Array.from(hoja()!.querySelectorAll<HTMLElement>('pn-requisitos-grado [data-req]')).map((r) => `${texto(r)}:${r.querySelector('svg')!.getAttribute('class')!.split('--')[1]}`);

  function crear(datos: FichaAlumnoProfesor, grupo = '4'): void {
    const profesor = jasmine.createSpyObj<ProfesorService>('ProfesorService', ['ficha', 'salud', 'actualizarApto', 'actualizarFechaGrado', 'pasarGrado']);
    profesor.ficha.and.returnValue(of(datos));
    const asistencia = jasmine.createSpyObj<AsistenciaService>('AsistenciaService', ['deAlumno']);
    asistencia.deAlumno.and.returnValue(of({ presentes: 0, clases: 0, dias: [] }));
    avisos = jasmine.createSpyObj<AvisosService>('AvisosService', ['exito', 'error']);
    confirmar = jasmine.createSpy('confirmar');
    TestBed.configureTestingModule({
      imports: [FichaProfesorPanelComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: ProfesorService, useValue: profesor },
        { provide: AsistenciaService, useValue: asistencia },
        { provide: AvisosService, useValue: avisos },
        { provide: ConfirmacionService, useValue: { confirmar } },
        { provide: AuthenticationService, useValue: { getRolesActuales: () => ['ROLE_PROFESOR'] } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ alumnoId: '3' }), queryParamMap: convertToParamMap({ grupo }) } },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(FichaProfesorPanelComponent);
    cambios = [];
    fixture.componentInstance.rallasCambiadas.subscribe((c) => cambios.push(c));
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  }

  function abrir(): void {
    punta()!.click();
    fixture.detectChanges();
  }

  function pulsar(paso: number): void {
    hoja()!.querySelector<HTMLButtonElement>(`[data-paso="${paso}"]`)!.click();
    fixture.detectChanges();
  }

  afterEach(() => {
    http.verify();
    fixture.destroy();
    fixture.nativeElement.remove();
  });

  it('titular: la punta de la disciplina del grupo es un botón con la etiqueta y el aspecto de Pasar lista', () => {
    crear(ficha([deporte({ mediasRallas: 5 })]));
    const b = punta()!;
    expect(b).not.toBeNull();
    expect(b.getAttribute('aria-haspopup')).toBe('dialog');
    expect(b.getAttribute('aria-expanded')).toBe('false');
    expect(b.getAttribute('aria-label')).toBe('Rayas de Ana Prueba Ficticia: 2 y media de 5 rayas');
    expect(b.querySelectorAll('pn-cinturon [data-ralla]').length).toBe(3);
    const css = getComputedStyle(b);
    expect(css.borderTopWidth).toBe('0px');
    expect(css.backgroundColor).toBe('rgba(0, 0, 0, 0)');
    expect(b.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
    expect(b.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    expect(getComputedStyle(b.querySelector('.ficha__punta-marco')!).borderTopWidth).toBe('1px');
    expect(texto(bloqueDe('Taekwondo').querySelector('[data-rallas]'))).toBe('2 y media de 5 rayas');
  });

  it('la hoja lleva el pago del alumno y lo conserva al dar rayas', () => {
    crear({ ...ficha([deporte()]), pagosVencidos: ['MENSUALIDAD', 'EXAMEN'] });
    const pago = () => texto(hoja()!.querySelector('pn-pago-alumno'));
    abrir();
    expect(pago()).toBe('Mensualidad y examen sin pagar');
    pulsar(1);
    http.expectOne(url).flush({ alumnoId: 3, deporte: 'TAEKWONDO', mediasRallas: 5, aptoParaExamen: false });
    fixture.detectChanges();
    expect(cuenta()).toBe('2 y media de 5 rayas');
    expect(pago()).toBe('Mensualidad y examen sin pagar');
  });

  it('solo lectura: ayudante, otra disciplina, sin grado, sin rayas o sin grupo de origen', () => {
    crear(ficha([deporte()], { puedeCambiarRallas: false }));
    expect(punta()).toBeNull();
    expect(bloqueDe('Taekwondo').querySelector('pn-cinturon.ficha__cinto')).not.toBeNull();
    fixture.destroy();
    fixture.nativeElement.remove();
    TestBed.resetTestingModule();

    crear(ficha([
      deporte({ deporte: 'KICKBOXING', deporteNombre: 'Kickboxing' }),
      deporte({ deporte: 'PILATES', deporteNombre: 'Pilates', deMisGrupos: false }),
    ]));
    expect(punta('Kickboxing')).toBeNull();
    expect(punta('Pilates')).toBeNull();
    fixture.destroy();
    fixture.nativeElement.remove();
    TestBed.resetTestingModule();

    crear(ficha([deporte({ mediasRallas: null, aplicaRallas: false })]));
    expect(punta()).toBeNull();
    fixture.destroy();
    fixture.nativeElement.remove();
    TestBed.resetTestingModule();

    crear(ficha([deporte()]), '');
    expect(punta()).toBeNull();
  });

  it('abre la misma hoja: título, disciplina y grado, cuenta y lo que falta; el foco vuelve a la punta al cerrar', () => {
    crear(ficha([deporte()]));
    const b = punta()!;
    b.focus();
    abrir();
    expect(hoja()).not.toBeNull();
    expect(punta()!.getAttribute('aria-expanded')).toBe('true');
    expect(texto(hoja()!.querySelector('h2'))).toBe('Ana Prueba Ficticia');
    expect(texto(hoja()!.querySelector('.rallas-hoja__sub'))).toMatch(/^Taekwondo · /);
    expect(cuenta()).toBe('2 de 5 rayas');
    hoja()!.querySelector<HTMLButtonElement>('.rallas-hoja__cerrar')!.click();
    fixture.detectChanges();
    expect(hoja()).toBeNull();
    expect(document.activeElement).toBe(punta());
  });

  it('en la página propia, la hoja cuelga del alcance .pn de la ficha (tokens y acento de la escuela)', () => {
    crear(ficha([deporte()]));
    abrir();
    const raiz = document.querySelector<HTMLElement>('pn-hoja-rallas')!;
    expect(raiz).not.toBeNull();
    const alcance = raiz.closest('.pn');
    expect(alcance).not.toBeNull();
    expect(alcance!.matches('section.ficha--pagina')).toBeTrue();
  });

  it('un paso se guarda al tocar, optimista; la lista del grupo recibe el valor nuevo', () => {
    crear(ficha([deporte()]));
    abrir();
    pulsar(1);
    expect(cuenta()).toBe('2 y media de 5 rayas');
    const req = http.expectOne(url);
    expect(req.request.body).toEqual({ paso: 1 });
    req.flush({ alumnoId: 3, deporte: 'TAEKWONDO', mediasRallas: 5, aptoParaExamen: false });
    fixture.detectChanges();
    expect(cuenta()).toBe('2 y media de 5 rayas');
    expect(texto(bloqueDe('Taekwondo').querySelector('[data-rallas]'))).toBe('2 y media de 5 rayas');
    expect(cambios[cambios.length - 1]).toEqual({ alumnoId: 3, deporte: 'TAEKWONDO', medias: 5, apto: false });
  });

  it('si el paso falla, se deshace (también en la lista) y se avisa', () => {
    crear(ficha([deporte()]));
    abrir();
    pulsar(2);
    expect(cuenta()).toBe('3 de 5 rayas');
    http.expectOne(url).flush({ mensaje: 'No caben más rayas: el máximo son 5.' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(cuenta()).toBe('2 de 5 rayas');
    expect(avisos.error).toHaveBeenCalledWith('No caben más rayas: el máximo son 5.');
    expect(cambios[cambios.length - 1]).toEqual({ alumnoId: 3, deporte: 'TAEKWONDO', medias: 4 });
  });

  it('pasos deshabilitados como en Pasar lista: con 0 medias, quitar no llama al API', () => {
    crear(ficha([deporte({ mediasRallas: 0 })]));
    abrir();
    pulsar(-1);
    pulsar(-2);
    http.expectNone(url);
    expect(cuenta()).toBe('Sin rayas');
    expect(texto(hoja()!.querySelector('.rallas-hoja__nota'))).toBe('Aún no tiene rayas.');
  });

  it('con 10 medias, «Marcar apta» cierra la hoja, confirma y deja apta con las rayas en 10', async () => {
    crear(ficha([deporte({ mediasRallas: 10 })], {}, 'FEMENINO'));
    confirmar.and.callFake(() => {
      expect(hoja()).toBeNull();
      return Promise.resolve({ confirmado: true, valor: null, respuesta: { alumnoId: 3, deporte: 'TAEKWONDO', mediasRallas: 10, aptoParaExamen: true } });
    });
    abrir();
    const apto = hoja()!.querySelector<HTMLButtonElement>('[data-apto]')!;
    expect(texto(apto)).toBe('Marcar apta para examen');
    apto.click();
    await fixture.whenStable();
    fixture.detectChanges();
    const opciones = confirmar.calls.mostRecent().args[0];
    expect(opciones.titulo).toBe('¿Marcar a Ana apta para examen?');
    expect(opciones.mensaje).toEqual([
      { fuerte: 'Ana Prueba Ficticia' }, ' quedará apta para examen en Taekwondo. Las rayas se quedan hasta que cambie de grado.',
    ]);
    expect(avisos.exito).toHaveBeenCalledWith('Ana queda apta para examen en Taekwondo.');
    expect(cambios[cambios.length - 1]).toEqual({ alumnoId: 3, deporte: 'TAEKWONDO', medias: 10, apto: true });
    expect(texto(bloqueDe('Taekwondo').querySelector('[data-rallas]'))).toBe('5 de 5 rayas');
    // Al volver a abrir la hoja: «Apta» con su marca y sin el botón.
    abrir();
    expect(requisitos()).toEqual(['Tiempo:si', 'Apta:si']);
    expect(hoja()!.querySelector('[data-apto]')).toBeNull();
    fixture.componentInstance.cerrarRallas();
    fixture.detectChanges();
    opciones.ejecutar().subscribe();
    const post = http.expectOne(`${url}/apto`);
    expect(post.request.body).toBeNull();
    post.flush({ alumnoId: 3, deporte: 'TAEKWONDO', mediasRallas: 10, aptoParaExamen: true });
  });

  it('quitar desde 10 siendo apta: consulta, confirma y deja 4 de 5 sin apto; avisa a la lista', async () => {
    crear(ficha([deporte({ mediasRallas: 10, apto: true })], {}, 'FEMENINO'));
    confirmar.and.resolveTo({
      confirmado: true, valor: null,
      respuesta: { alumnoId: 3, deporte: 'TAEKWONDO', mediasRallas: 8, aptoParaExamen: false, pasesBorrados: [], convocatoriasSalidas: [] },
    });
    abrir();
    hoja()!.querySelector<HTMLButtonElement>('[data-paso="-2"]')!.click();
    fixture.detectChanges();
    http.expectOne(`${url}/al-quitar`).flush({
      alumnoId: 3, deporte: 'TAEKWONDO', mediasRallas: 10, aptoParaExamen: true, pases: [], convocatorias: [],
    });
    await fixture.whenStable();
    fixture.detectChanges();
    const opciones = confirmar.calls.mostRecent().args[0];
    expect(opciones.titulo).toBe('¿Quitar una raya a Ana?');
    expect(opciones.mensaje).toEqual([
      { fuerte: 'Ana Prueba Ficticia' }, ' se quedará con 4 de 5 rayas y dejará de estar apta para examen en Taekwondo.',
    ]);
    expect(opciones.accion).toBe('Quitar una raya');
    expect(cuenta()).toBe('4 de 5 rayas');
    expect(cambios[cambios.length - 1]).toEqual({ alumnoId: 3, deporte: 'TAEKWONDO', medias: 8, apto: false });
    expect(avisos.exito).toHaveBeenCalledWith('Ana ya no está apta para examen.');
    expect(TestBed.inject(ProfesorService).ficha).withContext('sin borrados no se relee').toHaveBeenCalledTimes(1);
  });

  describe('quitar desde 10 borrando el pase', () => {
    const pase = { id: 55, concepto: 'Pase con derecho a examen - TAEKWONDO', importe: 30 };
    const pago = () => texto(hoja()!.querySelector('pn-pago-alumno'));
    let profesor: jasmine.SpyObj<ProfesorService>;
    let pagos: unknown[];
    let resolver: (r: unknown) => void;

    /** Deja abierta la confirmación de quitar una raya; `relectura` es lo que responderá la ficha. */
    function quitar(relectura: ReturnType<ProfesorService['ficha']>): void {
      crear({ ...ficha([deporte({ mediasRallas: 10, apto: true })]), pagosVencidos: ['EXAMEN'] });
      profesor = TestBed.inject(ProfesorService) as jasmine.SpyObj<ProfesorService>;
      pagos = [];
      fixture.componentInstance.pagosCambiados.subscribe((c) => pagos.push(c));
      profesor.ficha.calls.reset();
      profesor.ficha.and.returnValue(relectura);
      confirmar.and.returnValue(new Promise((r) => (resolver = r)));
      abrir();
      expect(pago()).toBe('Examen sin pagar');
      pulsar(-2);
      http.expectOne(`${url}/al-quitar`).flush({
        alumnoId: 3, deporte: 'TAEKWONDO', mediasRallas: 10, aptoParaExamen: true, pases: [pase], convocatorias: [],
      });
    }

    async function confirmarBorrado(): Promise<void> {
      resolver({
        confirmado: true, valor: null,
        respuesta: { alumnoId: 3, deporte: 'TAEKWONDO', mediasRallas: 8, aptoParaExamen: false, pasesBorrados: [pase], convocatoriasSalidas: [] },
      });
      await fixture.whenStable();
    }

    it('la hoja enseña el pago releído, sin pisar las rayas ni el apto, y la lista lo recibe', async () => {
      const relectura = new Subject<FichaAlumnoProfesor>();
      quitar(relectura);
      expect(profesor.ficha).not.toHaveBeenCalled();
      await confirmarBorrado();
      fixture.detectChanges();
      expect(profesor.ficha).toHaveBeenCalledOnceWith(3);
      expect(pago()).withContext('no se deduce: puede deber otro examen').toBe('Examen sin pagar');
      relectura.next({ ...ficha([deporte({ mediasRallas: 10, apto: true })]), pagosVencidos: [] });
      fixture.detectChanges();
      expect(pago()).toBe('Pago al día');
      expect(cuenta()).toBe('4 de 5 rayas');
      expect(requisitos()).toEqual(['Tiempo:si', 'Apto:no']);
      expect(pagos).toEqual([{ alumnoId: 3, pagosVencidos: [] }]);
    });

    it('si la relectura falla, la hoja se queda como estaba y no hay error', async () => {
      quitar(throwError(() => new HttpErrorResponse({ status: 500 })));
      await confirmarBorrado();
      fixture.detectChanges();
      expect(profesor.ficha).toHaveBeenCalledTimes(1);
      expect(pago()).toBe('Examen sin pagar');
      expect(cuenta()).toBe('4 de 5 rayas');
      expect(avisos.error).not.toHaveBeenCalled();
      expect(pagos).toEqual([]);
    });

    it('si la ficha se cierra antes de confirmar, no se relee', async () => {
      quitar(of(ficha([deporte()])));
      fixture.destroy();
      await confirmarBorrado();
      expect(profesor.ficha).not.toHaveBeenCalled();
    });
  });

  it('el «Tiempo» de la hoja es el de la ficha; al cambiar la fecha de grado, el que devuelve la API', () => {
    crear(ficha([deporte({ cumpleTiempo: false })]));
    abrir();
    expect(requisitos()).toEqual(['Tiempo:no', 'Apto:no']);
    fixture.componentInstance.cerrarRallas();
    fixture.detectChanges();
    const profesor = TestBed.inject(ProfesorService) as jasmine.SpyObj<ProfesorService>;
    profesor.actualizarFechaGrado.and.returnValue(of(deporte({ fechaGrado: '2025-01-10', cumpleTiempo: true, apto: true })));
    const actual = fixture.componentInstance.deportesPropios[0];
    fixture.componentInstance.edicionDe(actual).valor = '2025-01-10';
    fixture.componentInstance.guardarFecha(actual);
    fixture.detectChanges();
    abrir();
    expect(requisitos()).toEqual(['Tiempo:si', 'Apto:si']);
    pulsar(1);
    http.expectOne(url).flush({ alumnoId: 3, deporte: 'TAEKWONDO', mediasRallas: 5, aptoParaExamen: true });
    fixture.detectChanges();
    expect(requisitos()).withContext('guardar rayas no borra el tiempo').toEqual(['Tiempo:si', 'Apto:si']);
  });

  it('si «Marcar apto» falla, se avisa y no cambia nada', async () => {
    crear(ficha([deporte({ mediasRallas: 10 })]));
    confirmar.and.resolveTo({ confirmado: true, valor: null, error: new HttpErrorResponse({ status: 409, error: { mensaje: 'Solo se marca apto desde aquí con las 5 rayas.' } }) });
    abrir();
    hoja()!.querySelector<HTMLButtonElement>('[data-apto]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(avisos.error).toHaveBeenCalledWith('Solo se marca apto desde aquí con las 5 rayas.');
    expect(cambios).toEqual([]);
    expect(texto(bloqueDe('Taekwondo').querySelector('[data-rallas]'))).toBe('5 de 5 rayas');
  });
});
