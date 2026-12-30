import { HttpContext, HttpParams, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';

import { EndpointsService } from './endpoints.service';
import { ERROR_HANDLED_LOCALLY } from '../../core/http-context';

describe('EndpointsService: contexto opcional de turnos (3m-3)', () => {
  let servicio: EndpointsService;
  let http: HttpTestingController;
  const cuerpo = { diaSemana: 'Lunes', horaInicio: '17:00', horaFin: '18:00' };
  const casos = [
    { ruta: '/grupos/resumen', metodo: 'GET', body: null, llamar: (s: EndpointsService, c?: HttpContext) => s.obtenerResumenGrupos(c) },
    { ruta: '/turnos/7', metodo: 'GET', body: null, llamar: (s: EndpointsService, c?: HttpContext) => s.obtenerTurnoPorId(7, c) },
    { ruta: '/turnos/crear', metodo: 'POST', body: cuerpo, llamar: (s: EndpointsService, c?: HttpContext) => s.crearTurnoSinGrupo(cuerpo, c) },
    { ruta: '/turnos/crear-asignando-grupo', metodo: 'POST', body: cuerpo, llamar: (s: EndpointsService, c?: HttpContext) => s.crearTurnoConGrupo(cuerpo, c) },
    { ruta: '/turnos/7', metodo: 'PUT', body: cuerpo, llamar: (s: EndpointsService, c?: HttpContext) => s.actualizarTurno(7, cuerpo, c) },
    { ruta: '/grupos/1/turnos/7', metodo: 'POST', body: null, llamar: (s: EndpointsService, c?: HttpContext) => s.agregarTurnoAGrupo(1, 7, c) },
    { ruta: '/grupos/1/turnos/7', metodo: 'DELETE', body: null, llamar: (s: EndpointsService, c?: HttpContext) => s.eliminarTurnoDeGrupo(1, 7, c) },
  ];
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    servicio = TestBed.inject(EndpointsService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  for (const caso of casos) {
    for (const local of [false, true]) {
      it(`${caso.metodo} ${caso.ruta}: conserva URL, cuerpo y credenciales; contexto local ${local}`, () => {
        const contexto = local ? new HttpContext().set(ERROR_HANDLED_LOCALLY, true) : undefined;
        caso.llamar(servicio, contexto).subscribe();
        const req = http.expectOne((r) => r.url.endsWith(caso.ruta));
        expect(req.request.method).toBe(caso.metodo);
        expect(req.request.body).toEqual(caso.body);
        expect(req.request.withCredentials).toBeTrue();
        expect(req.request.context.get(ERROR_HANDLED_LOCALLY)).toBe(local);
        if (caso.ruta === '/grupos/resumen') expect(req.request.headers.get('X-Skip-Loading')).toBe('true');
        req.flush(caso.ruta === '/grupos/resumen' ? [] : {});
      });
    }
  }
});

describe('EndpointsService', () => {
  function createService(getSpy: jasmine.Spy = jasmine.createSpy('get')): EndpointsService {
    const httpClientSpy = jasmine.createSpyObj('HttpClient', ['get']);
    httpClientSpy.get = getSpy;
    return new EndpointsService(httpClientSpy as any);
  }

  it('reconstruye URLs de material de examen desde rutas controladas del backend', (done) => {
    const getSpy = jasmine.createSpy('get').and.returnValue(
      of({
        deporte: 'TAEKWONDO',
        gradoActual: 'AMARILLO',
        bloqueId: 'b02_amarillo_a_naranja',
        temario: {
          fileName: 'temario.pdf',
          downloadUrl: 'https://malicioso.example/temario.pdf',
        },
        videos: [
          {
            id: '01_patada.mp4',
            title: 'Patada',
            order: 1,
            streamUrl: 'https://malicioso.example/video.mp4',
          },
        ],
        videosAnteriores: [
          {
            id: 'anterior__b01_inicio_a_amarillo__01_taeguk.mp4',
            title: 'Taeguk anterior',
            order: 1,
            streamUrl: 'https://malicioso.example/video-anterior.mp4',
          },
        ],
        documentos: [
          {
            id: '02_reglamento.pdf',
            fileName: '02_reglamento.pdf',
            title: 'Reglamento',
            order: 2,
            mimeType: 'application/pdf',
            previewable: true,
            openUrl: 'https://malicioso.example/reglamento.pdf',
            downloadUrl: 'https://malicioso.example/reglamento.pdf?download=true',
          },
        ],
      })
    );
    const service = createService(getSpy);

    service.obtenerMaterialExamenAlumno(10, 'TAEKWONDO').subscribe((material) => {
      expect(getSpy).toHaveBeenCalled();
      expect(material.temario?.downloadUrl).toContain('/api/alumnos/10/deportes/TAEKWONDO/material-examen/temario?download=true');
      expect(material.videos[0].streamUrl).toContain('/api/alumnos/10/deportes/TAEKWONDO/material-examen/videos/01_patada.mp4');
      expect(material.videosAnteriores[0].streamUrl).toContain('/api/alumnos/10/deportes/TAEKWONDO/material-examen/videos/anterior__b01_inicio_a_amarillo__01_taeguk.mp4');
      expect(material.documentos[0].openUrl).toContain('/api/alumnos/10/deportes/TAEKWONDO/material-examen/documentacion/02_reglamento.pdf');
      expect(material.documentos[0].downloadUrl).toContain('download=true');
      done();
    });
  });

  it('mantiene el temario sobre la ruta dedicada y no lo mueve a documentacion', (done) => {
    const service = createService(
      jasmine.createSpy('get').and.returnValue(
        of({
          deporte: 'TAEKWONDO',
          gradoActual: 'AMARILLO',
          bloqueId: 'b02_amarillo_a_naranja',
          temario: {
            fileName: 'temario.pdf',
            downloadUrl: '/api/alumnos/1/deportes/TAEKWONDO/material-examen/temario?download=true',
          },
          videos: [],
          documentos: [
            {
              id: 'temario.pdf',
              fileName: 'temario.pdf',
              title: 'Temario',
              order: 0,
              mimeType: 'application/pdf',
              previewable: true,
              openUrl: '/api/alumnos/1/deportes/TAEKWONDO/material-examen/temario',
              downloadUrl: '/api/alumnos/1/deportes/TAEKWONDO/material-examen/temario?download=true',
            },
          ],
        })
      )
    );

    service.obtenerMaterialExamenAlumno(1, 'TAEKWONDO').subscribe((material) => {
      expect(material.documentos[0].openUrl).toContain('/api/alumnos/1/deportes/TAEKWONDO/material-examen/temario');
      expect(material.documentos[0].openUrl).not.toContain('/documentacion/temario.pdf');
      expect(material.documentos[0].downloadUrl).toContain('/api/alumnos/1/deportes/TAEKWONDO/material-examen/temario?download=true');
      done();
    });
  });

  it('pide solo los ids de los alumnos con el mismo filtro de inactivos que el listado', (done) => {
    const getSpy = jasmine.createSpy('get').and.returnValue(of([3, 7, 9]));
    const service = createService(getSpy);

    service.obtenerIdsAlumnos(true).subscribe((ids) => {
      expect(ids).toEqual([3, 7, 9]);
      const [url, opciones] = getSpy.calls.mostRecent().args;
      expect(url).toMatch(/\/alumnos\/ids$/);
      expect(opciones.params.get('incluirInactivos')).toBe('true');
      expect(opciones.withCredentials).toBeTrue();
      done();
    });
  });

  it('la hoja de asistencia añade marcada=true solo si se pide marcada', () => {
    const getSpy = jasmine.createSpy('get').and.returnValue(of(new Blob()));
    const service = createService(getSpy);

    service.descargarAsistencia(2026, 9, 'lunes', undefined, 2, true).subscribe();
    expect(getSpy.calls.mostRecent().args[1].params.get('marcada')).toBe('true');
    expect(getSpy.calls.mostRecent().args[1].params.get('sedeId')).toBe('2');

    service.descargarAsistencia(2026, 9, 'lunes', undefined, 2, false).subscribe();
    expect(getSpy.calls.mostRecent().args[1].params.has('marcada')).toBeFalse();
    service.descargarAsistencia(2026, 9, 'lunes').subscribe();
    expect(getSpy.calls.mostRecent().args[1].params.has('marcada')).toBeFalse();
  });

  it('cambia «Mi caja» de un producto con PATCH y cuerpo vendibleProfesor', (done) => {
    const patchSpy = jasmine.createSpy('patch').and.returnValue(of({ id: 7, vendibleProfesor: true }));
    const service = new EndpointsService({ patch: patchSpy } as any);

    service.cambiarVendibleProfesor(7, true).subscribe((producto) => {
      const [url, cuerpo, opciones] = patchSpy.calls.mostRecent().args;
      expect(url).toMatch(/\/productos\/7\/vendible-profesor$/);
      expect(cuerpo).toEqual({ vendibleProfesor: true });
      expect(opciones.withCredentials).toBeTrue();
      expect(producto.vendibleProfesor).toBeTrue();
      done();
    });
  });

  it('cambia «Mi caja» en bloque con PATCH y ids', (done) => {
    const patchSpy = jasmine.createSpy('patch').and.returnValue(of({ actualizados: 2 }));
    const service = new EndpointsService({ patch: patchSpy } as any);

    service.cambiarVendibleProfesorEnBloque([1, 2], false).subscribe((respuesta) => {
      const [url, cuerpo, opciones] = patchSpy.calls.mostRecent().args;
      expect(url).toMatch(/\/productos\/vendible-profesor$/);
      expect(cuerpo).toEqual({ ids: [1, 2], vendibleProfesor: false });
      expect(opciones.withCredentials).toBeTrue();
      expect(respuesta.actualizados).toBe(2);
      done();
    });
  });

  describe('obtenerTodosLosProductosPaginado', () => {
    function paramsDe(llamar: (service: EndpointsService) => void): { url: string; params: HttpParams } {
      const getSpy = jasmine.createSpy('get').and.returnValue(of({ content: [] }));
      llamar(createService(getSpy));
      const [url, opciones] = getSpy.calls.mostRecent().args;
      return { url, params: opciones.params as HttpParams };
    }

    it('sin filtros nuevos envía solo los parámetros de siempre', () => {
      const { url, params } = paramsDe((s) =>
        s.obtenerTodosLosProductosPaginado('', 1, 10, 'concepto', 'asc').subscribe()
      );
      expect(url).toMatch(/\/productos$/);
      expect(params.keys().sort()).toEqual(['order', 'orderBy', 'page', 'size']);
    });

    it('vacío, undefined y null no envían tipo ni vendibleProfesor', () => {
      const { params } = paramsDe((s) =>
        s.obtenerTodosLosProductosPaginado('', 1, 10, 'concepto', 'asc', '', null).subscribe()
      );
      expect(params.has('tipo')).toBeFalse();
      expect(params.has('vendibleProfesor')).toBeFalse();
      const otro = paramsDe((s) =>
        s.obtenerTodosLosProductosPaginado('', 1, 10, 'concepto', 'asc', undefined, undefined).subscribe()
      );
      expect(otro.params.keys().sort()).toEqual(['order', 'orderBy', 'page', 'size']);
    });

    it('envía solo los filtros activos', () => {
      const tipo = paramsDe((s) =>
        s.obtenerTodosLosProductosPaginado('', 2, 10, 'concepto', 'asc', 'OTRO', null).subscribe()
      ).params;
      expect(tipo.get('tipo')).toBe('OTRO');
      expect(tipo.has('vendibleProfesor')).toBeFalse();
      expect(tipo.has('concepto')).toBeFalse();
      expect(tipo.get('page')).toBe('2');

      const caja = paramsDe((s) =>
        s.obtenerTodosLosProductosPaginado('dobok', 1, 10, 'concepto', 'asc', undefined, false).subscribe()
      ).params;
      expect(caja.get('vendibleProfesor')).toBe('false');
      expect(caja.get('concepto')).toBe('dobok');
      expect(caja.has('tipo')).toBeFalse();
    });

    it('envía vendibleProfesor=true y los tres filtros combinados', () => {
      const { params } = paramsDe((s) =>
        s.obtenerTodosLosProductosPaginado('dobok', 1, 10, 'concepto', 'asc', 'EXAMEN', true).subscribe()
      );
      expect(params.get('vendibleProfesor')).toBe('true');
      expect(params.get('tipo')).toBe('EXAMEN');
      expect(params.get('concepto')).toBe('dobok');
    });
  });

  describe('eliminarEventoConRespuesta (8b-3f)', () => {
    let servicio: EndpointsService;
    let http: HttpTestingController;

    beforeEach(() => {
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
      servicio = TestBed.inject(EndpointsService);
      http = TestBed.inject(HttpTestingController);
    });

    it('el mismo DELETE /eventos/{id} con credenciales, limpia la caché pública y saca el evento de eventos$', () => {
      let visto: any[] = [];
      servicio.eventos$.subscribe((e) => (visto = e));
      servicio.obtenerEventos();
      http.expectOne((r) => r.method === 'GET' && r.url.endsWith('/eventos')).flush([{ id: 1 }, { id: 2 }]);
      expect(visto.map((e) => e.id)).toEqual([1, 2]);
      // Con la caché llena no pide nada.
      servicio.obtenerEventos();
      http.expectNone((r) => r.url.endsWith('/eventos'));

      let terminado = false;
      servicio.eliminarEventoConRespuesta(1).subscribe(() => (terminado = true));
      const r = http.expectOne((x) => x.method === 'DELETE' && x.url.endsWith('/eventos/1'));
      expect(r.request.withCredentials).toBeTrue();
      r.flush(null);
      expect(terminado).toBeTrue();
      expect(visto.map((e) => e.id)).toEqual([2]);

      // La caché se limpió: la siguiente lectura vuelve a pedir GET /eventos.
      servicio.obtenerEventos();
      const otra = http.expectOne((x) => x.method === 'GET' && x.url.endsWith('/eventos'));
      otra.flush([{ id: 2 }]);
      http.verify();
    });

    it('si falla no toca la caché ni la lista y el error llega al llamador', () => {
      let visto: any[] = [];
      servicio.eventos$.subscribe((e) => (visto = e));
      servicio.obtenerEventos();
      http.expectOne((r) => r.url.endsWith('/eventos')).flush([{ id: 1 }]);
      let fallo = false;
      servicio.eliminarEventoConRespuesta(1).subscribe({ error: () => (fallo = true) });
      http.expectOne((x) => x.method === 'DELETE').flush({}, { status: 500, statusText: 'Error' });
      expect(fallo).toBeTrue();
      expect(visto.map((e) => e.id)).toEqual([1]);
      servicio.obtenerEventos();
      http.expectNone((r) => r.url.endsWith('/eventos'));
    });
  });
});

describe('EndpointsService: turnos para las columnas (decisión 380)', () => {
  let servicio: EndpointsService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    servicio = TestBed.inject(EndpointsService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('silencioso: ignora la caché, va con credenciales y el error lo trata quien llama', () => {
    servicio.obtenerTurnosDTO().subscribe();
    http.expectOne((r) => r.url.endsWith('/turnos/dto')).flush([{ id: 1, diaSemana: 'Lunes' }]);
    servicio.obtenerTurnosDTO(true, true).subscribe();
    const req = http.expectOne((r) => r.url.endsWith('/turnos/dto'));
    expect(req.request.withCredentials).toBeTrue();
    expect(req.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    req.flush([]);
  });

  it('la llamada de /horarios sigue igual: usa la caché y no marca el error como local', () => {
    servicio.obtenerTurnosDTO().subscribe();
    const req = http.expectOne((r) => r.url.endsWith('/turnos/dto'));
    expect(req.request.context.get(ERROR_HANDLED_LOCALLY)).toBeFalse();
    req.flush([]);
    servicio.obtenerTurnosDTO().subscribe();
    http.expectNone((r) => r.url.endsWith('/turnos/dto'));
  });
});

describe('EndpointsService: editar producto (ediciones simultáneas)', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] }));
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('PUT /productos/{id}: mismo cuerpo y credenciales, y el error lo trata la pantalla', () => {
    const cuerpo = { concepto: 'Peto', precio: 30, vendibleProfesor: false } as unknown as FormData;
    TestBed.inject(EndpointsService).actualizarProducto(7, cuerpo).subscribe();
    const req = TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('/productos/7'));
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toBe(cuerpo);
    expect(req.request.withCredentials).toBeTrue();
    expect(req.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    req.flush({});
  });

  it('PUT /alumnos/{id} y PUT /alumnos/{id}/observaciones: cuerpo y credenciales, y el error lo trata la ficha', () => {
    const datos = new FormData();
    const casos: [string, unknown, (s: EndpointsService) => Observable<unknown>][] = [
      ['/alumnos/7', datos, (s) => s.actualizarAlumno(7, datos)],
      [
        '/alumnos/7/observaciones',
        { observaciones: 'Nota ficticia', antes: { observaciones: 'La de antes' } },
        (s) => s.actualizarObservacionesAlumno(7, 'Nota ficticia', 'La de antes'),
      ],
    ];
    for (const [ruta, cuerpo, guardar] of casos) {
      guardar(TestBed.inject(EndpointsService)).subscribe();
      const req = TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith(ruta));
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).withContext(ruta).toEqual(cuerpo);
      expect(req.request.withCredentials).toBeTrue();
      expect(req.request.context.get(ERROR_HANDLED_LOCALLY)).withContext(ruta).toBeTrue();
      req.flush({});
    }
  });
});
