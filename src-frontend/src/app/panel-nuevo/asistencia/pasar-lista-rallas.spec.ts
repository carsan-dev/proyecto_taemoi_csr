import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { environment } from '../../../environments/environment';
import { AlumnoDeLista, ClaseAsistencia, ListaDeClase } from '../../interfaces/asistencia';
import { GradoProfesor } from '../../interfaces/profesor';
import { PermisosSesionService } from '../../servicios/authentication/permisos-sesion.service';
import { EndpointsService } from '../../servicios/endpoints/endpoints.service';
import { AvisosService } from '../avisos/avisos.service';
import { ConfirmacionService } from '../dialogo/confirmacion.service';
import { PasarListaComponent } from './pasar-lista.component';

const clase = (cambios: Partial<ClaseAsistencia> = {}): ClaseAsistencia => ({
  turnoId: 9, fecha: '2026-10-28', horaInicio: '18:00', horaFin: '19:00', pasada: false, presentes: null, total: null, alumnos: 3, festivo: null, festivoConLista: null, ...cambios,
});

const AMARILLO: GradoProfesor = { codigo: 'AMARILLO', nombre: 'Amarillo', color1: '#FFFF00', color2: null };

function alumno(
  id: number, nombre: string,
  r: { medias?: number | null; aplica?: boolean; puede?: boolean; grado?: GradoProfesor | null; genero?: string | null; apto?: boolean; tiempo?: boolean } = {},
): AlumnoDeLista {
  const aplica = r.aplica ?? true;
  return {
    id, nombre, apellidos: 'Prueba', presente: false, genero: r.genero ?? null, puedeCambiarRallas: r.puede ?? aplica,
    deportes: [{
      deporte: 'TAEKWONDO', deporteNombre: 'Taekwondo', grado: r.grado === undefined ? AMARILLO : r.grado, fechaGrado: null, apto: r.apto ?? false,
      delGrupo: true, mediasRallas: aplica ? (r.medias ?? 0) : null, aplicaRallas: aplica,
      ...(r.tiempo === undefined ? {} : { cumpleTiempo: r.tiempo }),
    }],
  };
}

describe('PasarListaComponent · rayas hacia el examen (decisiones 510-513)', () => {
  let fixture: ComponentFixture<PasarListaComponent>;
  let http: HttpTestingController;
  let avisos: jasmine.SpyObj<AvisosService>;
  let confirmar: jasmine.Spy;
  const api = environment.apiUrl;
  const base = (prefijo: 'profesor' | 'gestion') => (prefijo === 'profesor' ? `${api}/profesor/grupos/7` : `${api}/grupos/7`);
  const el = () => fixture.nativeElement as HTMLElement;
  const texto = (n: Element | null | undefined) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const items = () => Array.from(el().querySelectorAll<HTMLElement>('.pasar-lista__item'));
  const cinto = (i: number) => items()[i].querySelector<HTMLElement>('.pasar-lista__cinto')!;
  const hoja = () => document.querySelector<HTMLDialogElement>('dialog[data-dialogo="rallas"]');
  const cuenta = () => texto(hoja()?.querySelector('[data-cuenta]'));
  const requisitos = () =>
    Array.from(hoja()!.querySelectorAll<HTMLElement>('pn-requisitos-grado [data-req]')).map((r) => `${texto(r)}:${r.querySelector('svg')!.getAttribute('class')!.split('--')[1]}`);

  function crear(prefijo: 'profesor' | 'gestion' = 'profesor'): void {
    avisos = jasmine.createSpyObj<AvisosService>('AvisosService', ['exito', 'error']);
    confirmar = jasmine.createSpy('confirmar');
    TestBed.configureTestingModule({
      imports: [PasarListaComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: AvisosService, useValue: avisos },
        { provide: ConfirmacionService, useValue: { confirmar } },
        { provide: PermisosSesionService, useValue: { obtener: () => of({ variasSedes: false }) } },
        { provide: EndpointsService, useValue: { obtenerGrupoPorId: () => of({ nombre: 'Taekwondo infantil' }) } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              data: { prefijoAsistencia: prefijo },
              paramMap: convertToParamMap({ grupoId: '7' }),
              queryParamMap: convertToParamMap({}),
            },
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PasarListaComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    if (prefijo === 'profesor') {
      http.expectOne(`${api}/profesor/grupos`).flush([{ id: 7, nombre: 'Taekwondo infantil', sede: null, rol: 'TITULAR', alumnosActivos: 3, disciplina: null, turnos: [] }]);
    }
  }

  function arrancar(lista: Partial<ListaDeClase> & { alumnos: AlumnoDeLista[] }, prefijo: 'profesor' | 'gestion' = 'profesor'): void {
    const c = lista.clase ?? clase();
    http.expectOne(`${base(prefijo)}/clases`).flush({ hoy: [c], recientes: [], proxima: null });
    http.expectOne(`${base(prefijo)}/clases/${c.turnoId}/${c.fecha}`).flush({ sede: null, puedeCambiarRallas: true, ...lista, clase: c });
    fixture.detectChanges();
  }

  function abrir(i: number): void {
    (cinto(i) as HTMLButtonElement).click();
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

  it('cabecera: «Toca el cinturón para dar o quitar rayas.»; la punta es un botón aparte de la fila con su etiqueta', () => {
    crear();
    arrancar({ alumnos: [alumno(1, 'Adrián', { medias: 5 }), alumno(2, 'Beto')] });
    expect(texto(el().querySelector('[data-ayuda-rallas]'))).toBe('Toca el cinturón para dar o quitar rayas.');
    const b = cinto(0);
    expect(b.tagName).toBe('BUTTON');
    expect(b.closest('.pasar-lista__fila')).toBeNull();
    expect(b.getAttribute('aria-label')).toBe('Rayas de Adrián Prueba: 2 y media de 5 rayas');
    expect(b.getAttribute('aria-haspopup')).toBe('dialog');
    expect(b.querySelectorAll('pn-cinturon [data-ralla]').length).toBe(3);
    expect(texto(items()[0].querySelector('.pasar-lista__grado'))).toContain(', 2 y media de 5 rayas');
  });

  it('la hoja lleva el pago del alumno y lo conserva al dar rayas; sin el dato, no sale', () => {
    crear();
    arrancar({ alumnos: [{ ...alumno(1, 'Adrián', { medias: 5 }), pagosVencidos: ['MENSUALIDAD'] }, alumno(2, 'Beto')] });
    const pago = () => texto(hoja()!.querySelector('pn-pago-alumno'));
    abrir(0);
    expect(pago()).toBe('Mensualidad sin pagar');
    pulsar(1);
    http.expectOne((r) => r.method === 'POST').flush({ alumnoId: 1, deporte: 'TAEKWONDO', mediasRallas: 6, aptoParaExamen: false });
    fixture.detectChanges();
    expect(cuenta()).toBe('3 de 5 rayas');
    expect(pago()).toBe('Mensualidad sin pagar');
    fixture.componentInstance.cerrarRallas();
    fixture.detectChanges();
    abrir(1);
    expect(hoja()!.querySelector('pn-pago-alumno')).toBeNull();
  });

  it('la punta es un botón sin el aspecto nativo: sin relieve ni fondo gris, objetivo de 44 px y marco fino', () => {
    crear();
    arrancar({ alumnos: [alumno(1, 'Adrián', { medias: 5 })] });
    const b = cinto(0);
    const css = getComputedStyle(b);
    expect(css.borderTopWidth).toBe('0px');
    expect(css.backgroundColor).toBe('rgba(0, 0, 0, 0)');
    expect(b.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
    expect(b.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    expect(getComputedStyle(b.querySelector('.pasar-lista__cinto-marco')!).borderTopWidth).toBe('1px');
  });

  it('ayudante: ve las rayas sin botón y la frase del boceto', () => {
    crear();
    arrancar({ puedeCambiarRallas: false, alumnos: [alumno(1, 'Adrián', { medias: 4, puede: false })] });
    expect(texto(el().querySelector('[data-ayuda-rallas]'))).toBe('Ves las rayas; solo las cambian el titular y la escuela.');
    expect(cinto(0).tagName).toBe('SPAN');
    expect(cinto(0).getAttribute('aria-hidden')).toBe('true');
    expect(cinto(0).querySelectorAll('[data-ralla]').length).toBe(2);
    expect(el().querySelector('button.pasar-lista__cinto')).toBeNull();
  });

  it('sin grado: punta vacía y sin hoja; PUM/DAN o disciplina sin rayas: cinturón sin rayas y sin hoja', () => {
    crear();
    arrancar({
      alumnos: [
        alumno(1, 'Nora', { grado: null, aplica: false }),
        alumno(2, 'Javier', { grado: { codigo: 'ROJO_NEGRO_1_PUM', nombre: 'Rojo-negro 1.º PUM', color1: '#FF0000', color2: '#000000' }, aplica: false }),
        alumno(3, 'Adrián', { medias: 2 }),
      ],
    });
    expect(cinto(0).tagName).toBe('SPAN');
    expect(cinto(0).querySelector('rect[stroke-dasharray]')).not.toBeNull();
    expect(cinto(1).tagName).toBe('SPAN');
    expect(cinto(1).querySelectorAll('[data-ralla]').length).toBe(0);
    expect(cinto(1).querySelector('[data-franja]')).not.toBeNull();
    expect(cinto(2).tagName).toBe('BUTTON');
  });

  it('sin nadie con rayas no hay frase de rayas en la cabecera', () => {
    crear();
    arrancar({ alumnos: [alumno(1, 'Nora', { aplica: false })] });
    expect(el().querySelector('[data-ayuda-rallas]')).toBeNull();
  });

  it('«Listo/Lista para examen» con 10 medias, presente o ausente', () => {
    crear();
    arrancar({ alumnos: [alumno(1, 'Lucía', { medias: 10, genero: 'FEMENINO' }), alumno(2, 'Marcos', { medias: 10 }), alumno(3, 'Adrián', { medias: 9 })] });
    items()[0].querySelector<HTMLButtonElement>('.pasar-lista__fila')!.click();
    fixture.detectChanges();
    expect(texto(items()[0].querySelector('[data-listo]'))).toBe('Lista para examen');
    expect(texto(items()[1].querySelector('[data-listo]'))).toBe('Listo para examen');
    expect(items()[2].querySelector('[data-listo]')).toBeNull();
  });

  it('con 10 medias y apto, un solo distintivo «Apto/Apta» y nunca «Listo/Lista»', () => {
    crear();
    arrancar({ alumnos: [
      alumno(1, 'Lucía', { medias: 10, genero: 'FEMENINO', apto: true }), alumno(2, 'Marcos', { medias: 10, apto: true }),
      alumno(3, 'Nora', { medias: 10 }),
    ] });
    expect(items()[0].querySelectorAll('[data-listo]').length).toBe(1);
    expect(texto(items()[0].querySelector('[data-listo]'))).toBe('Apta');
    expect(texto(items()[1].querySelector('[data-listo]'))).toBe('Apto');
    expect(items()[0].textContent).not.toContain('para examen');
    expect(texto(items()[2].querySelector('[data-listo]'))).toBe('Listo para examen');
  });

  it('un paso se guarda al tocar (POST con el paso), optimista: la hoja cambia antes de la respuesta', () => {
    crear();
    arrancar({ alumnos: [alumno(1, 'Adrián', { medias: 4 })] });
    abrir(0);
    expect(hoja()!.open).toBeTrue();
    expect(cuenta()).toBe('2 de 5 rayas');
    pulsar(1);
    expect(cuenta()).toBe('2 y media de 5 rayas');
    const post = http.expectOne(`${base('profesor')}/alumnos/1/rallas`);
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({ paso: 1 });
    // Mientras la llamada está en curso, otro toque no hace nada.
    pulsar(2);
    http.expectNone(`${base('profesor')}/alumnos/1/rallas`);
    post.flush({ alumnoId: 1, deporte: 'TAEKWONDO', mediasRallas: 5, aptoParaExamen: false });
    fixture.detectChanges();
    expect(cuenta()).toBe('2 y media de 5 rayas');
    expect(cinto(0).querySelectorAll('[data-ralla]').length).toBe(3);
    pulsar(2);
    http.expectOne(`${base('profesor')}/alumnos/1/rallas`).flush({ alumnoId: 1, deporte: 'TAEKWONDO', mediasRallas: 7, aptoParaExamen: false });
    fixture.detectChanges();
    expect(cuenta()).toBe('3 y media de 5 rayas');
  });

  it('si el paso falla (409 o red), se deshace y se avisa', () => {
    crear('gestion');
    arrancar({ alumnos: [alumno(1, 'Adrián', { medias: 9 })] }, 'gestion');
    abrir(0);
    pulsar(1);
    expect(cuenta()).toBe('5 de 5 rayas');
    http.expectOne(`${base('gestion')}/alumnos/1/rallas`).flush({ mensaje: 'No caben más rayas: el máximo son 5.' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(cuenta()).toBe('4 y media de 5 rayas');
    expect(avisos.error).toHaveBeenCalledWith('No caben más rayas: el máximo son 5.');
    pulsar(-1);
    http.expectOne(`${base('gestion')}/alumnos/1/rallas`).error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(cuenta()).toBe('4 y media de 5 rayas');
    expect(avisos.error).toHaveBeenCalledWith('No hay conexión con el servidor. Comprueba la cobertura y vuelve a intentarlo.');
    pulsar(-1);
    http.expectOne(`${base('gestion')}/alumnos/1/rallas`).flush(null, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(cuenta()).toBe('4 y media de 5 rayas');
    expect(avisos.error).toHaveBeenCalledWith('No se ha podido guardar la raya. Inténtalo de nuevo.');
  });

  it('un paso deshabilitado no llama al API', () => {
    crear();
    arrancar({ alumnos: [alumno(1, 'Hugo', { medias: 0 })] });
    abrir(0);
    pulsar(-1);
    pulsar(-2);
    http.expectNone(`${base('profesor')}/alumnos/1/rallas`);
    expect(cuenta()).toBe('Sin rayas');
  });

  it('con 10 medias, «Marcar apta para examen» cierra la hoja, confirma y deja apta con las rayas en 10', async () => {
    crear();
    arrancar({ alumnos: [alumno(1, 'Lucía', { medias: 10, genero: 'FEMENINO', tiempo: true })] });
    confirmar.and.callFake(() => {
      expect(hoja()).toBeNull();
      return Promise.resolve({ confirmado: true, valor: null, respuesta: { alumnoId: 1, deporte: 'TAEKWONDO', mediasRallas: 10, aptoParaExamen: true } });
    });
    abrir(0);
    hoja()!.querySelector<HTMLButtonElement>('[data-apto]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    const opciones = confirmar.calls.mostRecent().args[0];
    expect(opciones.titulo).toBe('¿Marcar a Lucía apta para examen?');
    expect(opciones.mensaje).toEqual([
      { fuerte: 'Lucía Prueba' }, ' quedará apta para examen en Taekwondo. Las rayas se quedan hasta que cambie de grado.',
    ]);
    expect(opciones.accion).toBe('Marcar apta');
    expect(avisos.exito).toHaveBeenCalledWith('Lucía queda apta para examen en Taekwondo.');
    // Las rallas se quedan: el cinturón sigue con las 5 y el distintivo de la fila, uno solo.
    expect(items()[0].querySelectorAll('[data-listo]').length).toBe(1);
    expect(cinto(0).querySelectorAll('[data-ralla]').length).toBe(5);
    // Al volver a abrir la hoja: «Apta» con su marca y sin el botón.
    abrir(0);
    expect(requisitos()).toEqual(['Tiempo:si', 'Apta:si']);
    expect(hoja()!.querySelector('[data-apto]')).toBeNull();
    fixture.componentInstance.cerrarRallas();
    fixture.detectChanges();
    // `ejecutar` llama a la ruta de «apto» (sin cuerpo).
    opciones.ejecutar().subscribe();
    const post = http.expectOne(`${base('profesor')}/alumnos/1/rallas/apto`);
    expect(post.request.body).toBeNull();
    post.flush({ alumnoId: 1, deporte: 'TAEKWONDO', mediasRallas: 10, aptoParaExamen: true });
  });

  it('con 10 medias y ya apta: la hoja muestra «Apta» en la cabecera, sin «Marcar apta», y deja quitar', () => {
    crear();
    arrancar({ alumnos: [alumno(1, 'Lucía', { medias: 10, genero: 'FEMENINO', apto: true, tiempo: true })] });
    abrir(0);
    expect(cuenta()).toBe('5 de 5 rayas');
    expect(requisitos()).toEqual(['Tiempo:si', 'Apta:si']);
    expect(hoja()!.querySelector('[data-apto]')).toBeNull();
    expect(texto(hoja()!.querySelector('.rallas-hoja__nota'))).toBe('Las rayas se quedan hasta que cambie de grado.');
    expect(hoja()!.querySelector('[data-paso="-1"]')!.getAttribute('aria-disabled')).toBeNull();
    expect(hoja()!.querySelector('[data-paso="-2"]')!.getAttribute('aria-disabled')).toBeNull();
    expect(hoja()!.querySelector('[data-paso="1"]')!.getAttribute('aria-disabled')).toBe('true');
  });

  it('quitar desde 10 siendo apta: pregunta antes, confirma con el pase y, al guardar, deja 4 y media y sin apto', async () => {
    crear();
    arrancar({ alumnos: [alumno(1, 'Lucía', { medias: 10, genero: 'FEMENINO', apto: true, tiempo: true })] });
    const pase = { id: 55, concepto: 'Pase con derecho a examen - TAEKWONDO', importe: 30 };
    confirmar.and.resolveTo({
      confirmado: true, valor: null,
      respuesta: { alumnoId: 1, deporte: 'TAEKWONDO', mediasRallas: 9, aptoParaExamen: false, pasesBorrados: [pase], convocatoriasSalidas: [] },
    });
    abrir(0);
    pulsar(-1);
    // Sin optimismo: sigue en 5 hasta que el servidor conteste.
    expect(cuenta()).toBe('5 de 5 rayas');
    http.expectOne(`${base('profesor')}/alumnos/1/rallas/al-quitar`).flush({
      alumnoId: 1, deporte: 'TAEKWONDO', mediasRallas: 10, aptoParaExamen: true, pases: [pase], convocatorias: [],
    });
    await fixture.whenStable();
    fixture.detectChanges();
    const opciones = confirmar.calls.mostRecent().args[0];
    expect(opciones.titulo).toBe('¿Quitar media raya a Lucía?');
    expect(opciones.accion).toBe('Quitar y borrar el pase');
    expect(cuenta()).toBe('4 y media de 5 rayas');
    expect(requisitos()).toEqual(['Tiempo:si', 'Apta:no']);
    expect(avisos.exito).toHaveBeenCalledWith('Lucía ya no está apta para examen. Se ha borrado su pase pendiente.');
    http.expectOne(`${base('profesor')}/clases/9/2026-10-28`).flush({ clase: clase(), alumnos: [] });
  });

  describe('los pagos vencidos tras quitar desde 10', () => {
    const pase = { id: 55, concepto: 'Pase con derecho a examen - TAEKWONDO', importe: 30 };
    const pago = () => texto(hoja()?.querySelector('pn-pago-alumno'));
    const lucia = (medias: number, apto: boolean, pagosVencidos: AlumnoDeLista['pagosVencidos']): AlumnoDeLista =>
      ({ ...alumno(1, 'Lucía', { medias, apto, genero: 'FEMENINO' }), pagosVencidos });
    const urlLista = (prefijo: 'profesor' | 'gestion', fecha = '2026-10-28') => `${base(prefijo)}/clases/9/${fecha}`;

    /** Quita media raya a la primera de la lista, con las 5, y deja la respuesta del servidor puesta. */
    async function quitar(prefijo: 'profesor' | 'gestion' = 'profesor', borrados: object = { pasesBorrados: [pase] }): Promise<void> {
      confirmar.and.resolveTo({
        confirmado: true, valor: null, respuesta: { alumnoId: 1, deporte: 'TAEKWONDO', mediasRallas: 9, aptoParaExamen: false, ...borrados },
      });
      if (!hoja()) abrir(0);
      pulsar(-1);
      http.expectOne(`${base(prefijo)}/alumnos/1/rallas/al-quitar`).flush({
        alumnoId: 1, deporte: 'TAEKWONDO', mediasRallas: 10, aptoParaExamen: true, pases: [pase], convocatorias: [],
      });
      await fixture.whenStable();
      fixture.detectChanges();
    }

    for (const prefijo of ['profesor', 'gestion'] as const) {
      it(`${prefijo}: se relee la lista y solo se toman los pagos; las marcas y motivos sin guardar siguen`, async () => {
        crear(prefijo);
        arrancar({ alumnos: [lucia(10, true, ['EXAMEN']), { ...alumno(2, 'Beto', { medias: 3 }), pagosVencidos: [] }, alumno(3, 'Caro')] }, prefijo);
        const componente = fixture.componentInstance;
        componente.alternar(componente.alumnos[0]);
        componente.elegirMotivo(componente.alumnos[1], 'MEDICA');
        fixture.detectChanges();
        await quitar(prefijo);
        expect(pago()).withContext('no se deduce: puede deber otro examen').toBe('Examen sin pagar');
        const antes = componente.alumnos;
        http.expectOne(urlLista(prefijo)).flush({
          clase: clase({ presentes: 0, total: 2 }), sede: null, puedeCambiarRallas: false,
          alumnos: [{ ...lucia(10, true, []), puedeCambiarRallas: false }, { ...alumno(2, 'Otro', { medias: 8 }), presente: true, pagosVencidos: ['MENSUALIDAD'] }],
        });
        fixture.detectChanges();
        expect(pago()).toBe('Pago al día');
        expect(cuenta()).toBe('4 y media de 5 rayas');
        expect(componente.alumnos).toEqual([{ ...antes[0], pagosVencidos: [] }, { ...antes[1], pagosVencidos: ['MENSUALIDAD'] }, antes[2]]);
        expect([...componente.marcados]).toEqual([1]);
        expect([...componente.motivos]).toEqual([[2, 'MEDICA']]);
        expect(componente.hayCambios).toBeTrue();
        expect(componente.clase!.presentes).toBeNull();
        expect(componente.puedeCambiarRallas).toBeTrue();
      });
    }

    it('sin borrados no se relee', async () => {
      crear();
      arrancar({ alumnos: [lucia(10, true, ['EXAMEN'])] });
      await quitar('profesor', { pasesBorrados: [], convocatoriasSalidas: [] });
      http.expectNone(urlLista('profesor'));
      expect(cuenta()).toBe('4 y media de 5 rayas');
    });

    it('si la relectura falla, queda el valor anterior, la lista sigue y no hay error', async () => {
      crear();
      arrancar({ alumnos: [lucia(10, true, ['EXAMEN'])] });
      fixture.componentInstance.alternar(fixture.componentInstance.alumnos[0]);
      await quitar();
      http.expectOne(urlLista('profesor')).flush({ mensaje: 'Fallo' }, { status: 500, statusText: 'Error' });
      fixture.detectChanges();
      expect(pago()).toBe('Examen sin pagar');
      expect(fixture.componentInstance.error).toBeNull();
      expect(fixture.componentInstance.hayCambios).toBeTrue();
      expect(avisos.error).not.toHaveBeenCalled();
    });

    it('dos relecturas cruzadas: la primera se cancela y cuenta la última', async () => {
      crear();
      arrancar({ alumnos: [lucia(10, true, ['EXAMEN'])] });
      await quitar();
      const primera = http.expectOne(urlLista('profesor'));
      fixture.componentInstance.alumnos = [lucia(10, true, ['EXAMEN'])];
      fixture.detectChanges();
      await quitar();
      expect(primera.cancelled).toBeTrue();
      http.expectOne((r) => r.url === urlLista('profesor')).flush({ clase: clase(), alumnos: [lucia(9, false, [])] });
      fixture.detectChanges();
      expect(pago()).toBe('Pago al día');
    });

    it('al cambiar de clase o salir, la relectura pendiente se cancela', async () => {
      crear();
      arrancar({ alumnos: [lucia(10, true, ['EXAMEN'])] });
      await quitar();
      const pendiente = http.expectOne(urlLista('profesor'));
      await fixture.componentInstance.elegirClase(clase({ fecha: '2026-10-21' }));
      expect(pendiente.cancelled).toBeTrue();
      http.expectOne(urlLista('profesor', '2026-10-21')).flush({ clase: clase({ fecha: '2026-10-21' }), alumnos: [lucia(10, true, null)] });
      fixture.detectChanges();
      expect(fixture.componentInstance.alumnos[0].pagosVencidos).toBeNull();
      await quitar();
      const otra = http.expectOne(urlLista('profesor', '2026-10-21'));
      fixture.destroy();
      expect(otra.cancelled).toBeTrue();
    });

    it('si se sale antes de confirmar, no se relee', async () => {
      crear();
      arrancar({ alumnos: [lucia(10, true, ['EXAMEN'])] });
      let resolver!: (r: unknown) => void;
      abrir(0);
      confirmar.and.returnValue(new Promise((r) => (resolver = r)));
      pulsar(-1);
      http.expectOne(`${base('profesor')}/alumnos/1/rallas/al-quitar`).flush({
        alumnoId: 1, deporte: 'TAEKWONDO', mediasRallas: 10, aptoParaExamen: true, pases: [pase], convocatorias: [],
      });
      fixture.destroy();
      resolver({ confirmado: true, valor: null, respuesta: { alumnoId: 1, deporte: 'TAEKWONDO', mediasRallas: 9, aptoParaExamen: false, pasesBorrados: [pase] } });
      await fixture.whenStable();
      http.expectNone(urlLista('profesor'));
    });
  });

  it('si «Marcar apto» falla, se avisa y no cambia nada', async () => {
    crear();
    arrancar({ alumnos: [alumno(1, 'Marcos', { medias: 10 })] });
    confirmar.and.resolveTo({ confirmado: true, valor: null, error: new HttpErrorResponse({ status: 409, error: { mensaje: 'Solo se marca apto desde aquí con las 5 rayas.' } }) });
    abrir(0);
    hoja()!.querySelector<HTMLButtonElement>('[data-apto]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(avisos.error).toHaveBeenCalledWith('Solo se marca apto desde aquí con las 5 rayas.');
    expect(texto(items()[0].querySelector('[data-listo]'))).toBe('Listo para examen');
  });

  for (const prefijo of ['profesor', 'gestion'] as const) {
    it(`${prefijo}: la hoja lleva el «Tiempo» de la lista y guardar una raya no lo borra`, () => {
      crear(prefijo);
      arrancar({ alumnos: [alumno(1, 'Lucía', { medias: 8, genero: 'FEMENINO', tiempo: true }), alumno(2, 'Beto', { tiempo: false }), alumno(3, 'Caro')] }, prefijo);
      abrir(0);
      expect(requisitos()).toEqual(['Tiempo:si', 'Apta:no']);
      pulsar(2);
      expect(requisitos()).toEqual(['Tiempo:si', 'Apta:no']);
      http.expectOne(`${base(prefijo)}/alumnos/1/rallas`).flush({ alumnoId: 1, deporte: 'TAEKWONDO', mediasRallas: 10, aptoParaExamen: true });
      fixture.detectChanges();
      expect(requisitos()).toEqual(['Tiempo:si', 'Apta:si']);
      fixture.componentInstance.cerrarRallas();
      fixture.detectChanges();
      abrir(1);
      expect(requisitos()).toEqual(['Tiempo:no', 'Apto:no']);
      fixture.componentInstance.cerrarRallas();
      fixture.detectChanges();
      abrir(2);
      expect(requisitos()).withContext('un API anterior no manda el tiempo: no se inventa').toEqual(['Apto:no']);
    });
  }

  it('festivo: sin lista ni cinturones, con la frase del boceto', () => {
    crear();
    const festiva = clase({ festivo: { id: 3, nombre: null, tipo: 'DIA', deUnDiaYUnaSede: true, fechaDesde: '2026-10-28', fechaHasta: '2026-10-28', sedes: 1 } });
    arrancar({ clase: festiva, alumnos: [alumno(1, 'Adrián', { medias: 3 })] });
    expect(el().querySelector('.pasar-lista__lista')).toBeNull();
    expect(el().querySelector('pn-cinturon')).toBeNull();
    expect(texto(el().querySelector('[data-festivo-rallas]'))).toBe('Sin lista no hay cinturones: las rayas se dan en otra clase.');
  });

  it('a 320 px, una fila ausente con motivo y cinturón no se sale ni se solapa', () => {
    crear();
    arrancar({ alumnos: [alumno(1, 'María de los Ángeles Fernández-Villaverde', { medias: 9 })] });
    const host = el();
    host.style.display = 'block';
    host.style.width = '320px';
    fixture.detectChanges();
    const li = items()[0];
    const caja = li.getBoundingClientRect();
    const partes = ['.pasar-lista__fila', '.pasar-lista__motivo', '.pasar-lista__cinto'].map((s) => li.querySelector(s)!.getBoundingClientRect());
    for (const p of partes) {
      expect(p.right).toBeLessThanOrEqual(caja.right + 0.5);
    }
    const solapan = (a: DOMRect, b: DOMRect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    expect(solapan(partes[0], partes[1]) || solapan(partes[0], partes[2]) || solapan(partes[1], partes[2])).toBeFalse();
  });
});
