import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { AuthenticationService } from '../../../../servicios/authentication/authentication.service';
import { AreaService, esPersonaPropia, generoDe, tituloPantalla } from './area.service';

describe('AreaService (estado común del área de familias)', () => {
  const api = environment.apiUrl;
  let http: HttpTestingController;
  let consulta: BehaviorSubject<ParamMap>;
  let navigate: jasmine.Spy;
  let roles: string[];
  let resolverRoles: jasmine.Spy;

  /**
   * `cuenta`: respuesta de `GET /api/auth/user` (por defecto, sin nombre); `'pendiente'` la deja sin responder para que
   * el test la mire.
   */
  function crear(parametros: Record<string, string> = {}, cuenta: object | 'pendiente' = { id: 1, email: 'm@x.es' }): AreaService {
    consulta = new BehaviorSubject(convertToParamMap(parametros));
    navigate = jasmine.createSpy('navigate').and.resolveTo(true);
    roles ??= ['ROLE_USER'];
    resolverRoles = jasmine.createSpy('resolverRolesDisponibles').and.callFake(() => of(roles));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        AreaService,
        { provide: ActivatedRoute, useValue: { queryParamMap: consulta } },
        { provide: Router, useValue: { navigate } },
        {
          provide: AuthenticationService,
          useValue: {
            resolverRolesDisponibles: resolverRoles,
            tieneAccesoAdmin: (r: string[]) => r.includes('ROLE_ADMIN') || r.includes('ROLE_MANAGER'),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const area = TestBed.inject(AreaService);
    if (cuenta !== 'pendiente') {
      http.expectOne(`${api}/auth/user`).flush(cuenta);
    }
    return area;
  }

  const personas = [
    { id: 3, nombre: 'Lucía' },
    { id: 7, nombre: 'Hugo' },
  ];

  beforeEach(() => (roles = undefined as unknown as string[]));
  afterEach(() => http.verify());

  it('pide las personas de la cuenta con el error tratado en la pantalla y elige la primera', () => {
    const area = crear();
    expect(area.cargaPersonas().estado).toBe('cargando');
    const peticion = http.expectOne(`${api}/auth/user/alumnos`);
    expect(peticion.request.withCredentials).toBeTrue();
    expect(peticion.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    peticion.flush(personas);
    expect(area.personas().map((p) => p.nombre)).toEqual(['Lucía', 'Hugo']);
    expect(area.elegida()?.id).toBe(3);
    expect(area.consulta()).toEqual({ alumnoId: 3 });
  });

  it('con ?alumnoId de la cuenta empieza por esa persona; con uno ajeno, por la primera', () => {
    const area = crear({ alumnoId: '7' });
    http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
    expect(area.elegida()?.id).toBe(7);
    consulta.next(convertToParamMap({ alumnoId: '99' }));
    expect(area.elegida()?.id).toBe(3);
  });

  it('con una sola persona no ensucia los enlaces con alumnoId', () => {
    const area = crear();
    http.expectOne(`${api}/auth/user/alumnos`).flush([personas[1]]);
    expect(area.elegida()?.nombre).toBe('Hugo');
    expect(area.consulta()).toEqual({});
  });

  it('elegir deja la persona en la URL sin nueva entrada en el historial; una ajena no se elige', () => {
    const area = crear();
    http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
    area.elegir(7);
    expect(area.elegida()?.id).toBe(7);
    expect(navigate).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { alumnoId: 7 }, replaceUrl: true }));
    navigate.calls.reset();
    area.elegir(99);
    expect(navigate).not.toHaveBeenCalled();
    expect(area.elegida()?.id).toBe(7);
  });

  it('error al pedir las personas: estado de error y «Volver a intentarlo» las vuelve a pedir', () => {
    const area = crear();
    http.expectOne(`${api}/auth/user/alumnos`).flush('x', { status: 500, statusText: 'Error' });
    expect(area.cargaPersonas().estado).toBe('error');
    expect(area.personas()).toEqual([]);
    area.reintentarPersonas();
    expect(area.cargaPersonas().estado).toBe('cargando');
    http.expectOne(`${api}/auth/user/alumnos`).flush([]);
    expect(area.cargaPersonas()).toEqual({ estado: 'listo', datos: [] });
  });

  it('cachea cada carga por alumno: la segunda vez no vuelve a pedir', () => {
    const area = crear();
    http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
    const primera = area.deportes(3);
    const peticion = http.expectOne(`${api}/alumnos/3/deportes`);
    expect(peticion.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    peticion.flush([{ id: 1, deporte: 'TAEKWONDO' }]);
    const segunda = area.deportes(3);
    http.expectNone(`${api}/alumnos/3/deportes`);
    expect(segunda.estado()).toEqual(primera.estado());
    expect(segunda.estado().estado).toBe('listo');
  });

  it('pide cada dato del área a su ruta de la API', () => {
    const area = crear();
    http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
    area.turnos(3);
    area.convocatorias(3);
    area.documentos(3);
    area.estadoReto(3);
    area.material(3, 'TAEKWONDO');
    area.clasificacion(3, 'semanal', 'TAEKWONDO');
    area.clasificacion(3, 'general', 'TAEKWONDO');
    for (const url of [
      `${api}/alumnos/3/turnos`,
      `${api}/convocatorias/alumnos/3`,
      `${api}/alumnos/3/documentos`,
      `${api}/alumnos/3/reto-diario`,
      `${api}/alumnos/3/deportes/TAEKWONDO/material-examen`,
    ]) {
      const p = http.expectOne(url);
      expect(p.request.context.get(ERROR_HANDLED_LOCALLY)).withContext(url).toBeTrue();
      p.flush(url.endsWith('reto-diario') || url.endsWith('material-examen') ? {} : []);
    }
    const semanal = http.expectOne((r) => r.url === `${api}/alumnos/3/reto-diario/ranking-semanal`);
    expect(semanal.request.params.get('deporte')).toBe('TAEKWONDO');
    expect(semanal.request.params.get('limit')).toBe('5');
    semanal.flush({ top: [] });
    http.expectOne((r) => r.url === `${api}/alumnos/3/reto-diario/ranking-general`).flush({ top: [] });
  });

  it('una carga que falla queda en error hasta reintentar, y entonces se vuelve a pedir', () => {
    const area = crear();
    http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
    const docs = area.documentos(3);
    http.expectOne(`${api}/alumnos/3/documentos`).flush('x', { status: 0, statusText: 'Sin red' });
    expect(docs.estado().estado).toBe('error');
    area.documentos(3);
    http.expectNone(`${api}/alumnos/3/documentos`);
    docs.reintentar();
    expect(docs.estado().estado).toBe('cargando');
    http.expectOne(`${api}/alumnos/3/documentos`).flush([{ id: 1, nombre: 'Ficha' }]);
    expect(docs.estado()).toEqual({ estado: 'listo', datos: [{ id: 1, nombre: 'Ficha' } as never] });
  });

  it('«Hecho»: guarda el estado del reto y vuelve a pedir las clasificaciones de ese alumno', () => {
    const area = crear();
    http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
    const reto = area.estadoReto(3);
    http.expectOne(`${api}/alumnos/3/reto-diario`).flush({ racha: 4, completadoHoy: false, fechaCompletado: null });
    area.clasificacion(3, 'semanal', 'TAEKWONDO');
    http.expectOne((r) => r.url.endsWith('/alumnos/3/reto-diario/ranking-semanal')).flush({ top: [] });

    let respuesta: unknown;
    area.completarReto(3).subscribe((r) => (respuesta = r));
    const put = http.expectOne(`${api}/alumnos/3/reto-diario/completar`);
    expect(put.request.method).toBe('PUT');
    expect(put.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    put.flush({ racha: 5, completadoHoy: true, fechaCompletado: '2027-01-11' });
    expect(respuesta).toEqual(jasmine.objectContaining({ racha: 5 }));
    expect(reto.estado()).toEqual({ estado: 'listo', datos: { racha: 5, completadoHoy: true, fechaCompletado: '2027-01-11' } });
    http.expectOne((r) => r.url.endsWith('/alumnos/3/reto-diario/ranking-semanal')).flush({ top: [] });
  });

  it('nombre de la cuenta: el de GET /api/auth/user si viene, con el error tratado en la pantalla', () => {
    const area = crear({}, 'pendiente');
    http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
    expect(area.nombreCuenta()).toBeNull();
    const cuenta = http.expectOne(`${api}/auth/user`);
    expect(cuenta.request.withCredentials).toBeTrue();
    expect(cuenta.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    cuenta.flush({ id: 1, email: 'm@x.es', nombreCorto: ' Marta ' });
    expect(area.nombreCuenta()).toBe('Marta');
  });

  it('sin nombre en la respuesta, vacío o con error: null (el botón dice «Cuenta»); nunca el correo', () => {
    for (const respuesta of [{ id: 1, email: 'marta@x.es' }, { nombreCorto: '  ' }, { nombreCorto: 5 }, { nombre: 'Marta' }]) {
      TestBed.resetTestingModule();
      const area = crear({}, respuesta);
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      expect(area.nombreCuenta()).withContext(JSON.stringify(respuesta)).toBeNull();
    }
    TestBed.resetTestingModule();
    const area = crear({}, 'pendiente');
    http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
    http.expectOne(`${api}/auth/user`).flush('x', { status: 500, statusText: 'Error' });
    expect(area.nombreCuenta()).toBeNull();
  });

  it('persona con género y relación: los campos de la API llegan al modelo', () => {
    const area = crear();
    http.expectOne(`${api}/auth/user/alumnos`).flush([{ id: 3, nombre: 'Lucía', apellidos: 'Pérez', genero: 'FEMENINO', relacion: 'TUTOR' }]);
    expect(area.elegida()).toEqual({ id: 3, nombre: 'Lucía', apellidos: 'Pérez', genero: 'FEMENINO', relacion: 'TUTOR' });
    expect(area.generoElegida()).toBe('FEMENINO');
    expect(area.esCuentaPropia()).toBeFalse();
  });

  it('títulos: de un hijo con su nombre; de la propia cuenta, «Tu…»; siguen a la persona elegida', () => {
    const area = crear();
    http.expectOne(`${api}/auth/user/alumnos`).flush([
      { id: 3, nombre: 'Hugo', relacion: 'TUTOR', genero: 'MASCULINO' },
      { id: 7, nombre: 'Marta', relacion: 'PROPIO', genero: 'FEMENINO' },
    ]);
    const deHugo = (['inicio', 'clases', 'documentos', 'reto', 'examen'] as const).map((p) => area.titulo(p));
    expect(deHugo).toEqual(['El área de Hugo', 'Las clases de Hugo', 'Documentos de Hugo', 'El reto de Hugo', 'El examen de Hugo']);
    expect(area.esCuentaPropia()).toBeFalse();
    expect(area.tituloConNombre()).toBeTrue();
    expect(area.generoElegida()).toBe('MASCULINO');
    area.elegir(7);
    const propios = (['inicio', 'clases', 'documentos', 'reto', 'examen'] as const).map((p) => area.titulo(p));
    expect(propios).toEqual(['Tu área', 'Tus clases', 'Tus documentos', 'Tu reto', 'Tu examen']);
    expect(area.esCuentaPropia()).toBeTrue();
    expect(area.tituloConNombre()).toBeFalse();
    expect(area.generoElegida()).toBe('FEMENINO');
  });

  it('sin relación ni género: como un hijo y en masculino; sin persona, «Tu…»', () => {
    const area = crear();
    expect(area.titulo('clases')).toBe('Tus clases');
    expect(area.tituloConNombre()).toBeFalse();
    http.expectOne(`${api}/auth/user/alumnos`).flush([{ id: 3, nombre: 'Alex' }]);
    expect(area.titulo('clases')).toBe('Las clases de Alex');
    expect(area.esCuentaPropia()).toBeFalse();
    expect(area.generoElegida()).toBe('MASCULINO');
  });

  describe('vista previa del panel («Ver como familia»: gestión con el alumnoId de un alumno ajeno)', () => {
    const ficha = { id: 99, nombre: 'Hugo', apellidos: 'Ruiz Gómez', genero: 'MASCULINO', email: 'no@x.es' };

    function abrirVistaPrevia(): AreaService {
      roles = ['ROLE_ADMIN'];
      const area = crear({ alumnoId: '99' });
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      const peticion = http.expectOne(`${api}/alumnos/99`);
      expect(peticion.request.method).toBe('GET');
      expect(peticion.request.withCredentials).toBeTrue();
      expect(peticion.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
      peticion.flush(ficha);
      return area;
    }

    it('la única persona es ese alumno, sin selector, tratado como hijo y con alumnoId en los enlaces', () => {
      const area = abrirVistaPrevia();
      expect(area.personas()).toEqual([{ id: 99, nombre: 'Hugo', apellidos: 'Ruiz Gómez', genero: 'MASCULINO', relacion: null }]);
      expect(area.elegida()?.id).toBe(99);
      expect(area.vistaPrevia()).toEqual({ alumnoId: 99, nombreCompleto: 'Hugo Ruiz Gómez' });
      expect(area.soloLectura()).toBeTrue();
      expect(area.titulo('inicio')).toBe('El área de Hugo');
      expect(area.tituloConNombre()).toBeTrue();
      expect(area.consulta()).toEqual({ alumnoId: 99 });
      area.elegir(3);
      expect(navigate).not.toHaveBeenCalled();
      expect(area.elegida()?.id).toBe(99);
    });

    it('MANAGER también entra en vista previa', () => {
      roles = ['ROLE_MANAGER'];
      const area = crear({ alumnoId: '99' });
      http.expectOne(`${api}/auth/user/alumnos`).flush([]);
      http.expectOne(`${api}/alumnos/99`).flush({ id: 99, nombre: 'Lucía', apellidos: null, genero: 'FEMENINO' });
      expect(area.vistaPrevia()).toEqual({ alumnoId: 99, nombreCompleto: 'Lucía' });
      expect(area.generoElegida()).toBe('FEMENINO');
    });

    it('sin escrituras: «Hecho» se niega sin llamar a la API', () => {
      const area = abrirVistaPrevia();
      let fallo: unknown;
      area.completarReto(99).subscribe({ error: (e) => (fallo = e) });
      http.expectNone(`${api}/alumnos/99/reto-diario/completar`);
      expect(fallo).toBeDefined();
    });

    it('si el alumno no existe o no es de la escuela: estado de error del área, sin caer a los propios', () => {
      roles = ['ROLE_ADMIN', 'ROLE_USER'];
      const area = crear({ alumnoId: '99' });
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      http.expectOne(`${api}/alumnos/99`).flush('x', { status: 404, statusText: 'Not Found' });
      expect(area.cargaPersonas().estado).toBe('error');
      expect(area.personas()).toEqual([]);
      expect(area.elegida()).toBeNull();
      expect(area.vistaPrevia()).toBeNull();
      area.reintentarPersonas();
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      http.expectOne(`${api}/alumnos/99`).flush(ficha);
      expect(area.vistaPrevia()?.nombreCompleto).toBe('Hugo Ruiz Gómez');
    });

    it('gestión + familia con el alumnoId de un hijo propio: el área normal, sin pedir roles ni ficha', () => {
      roles = ['ROLE_ADMIN', 'ROLE_USER'];
      const area = crear({ alumnoId: '7' });
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      http.expectNone(`${api}/alumnos/7`);
      expect(resolverRoles).not.toHaveBeenCalled();
      expect(area.vistaPrevia()).toBeNull();
      expect(area.soloLectura()).toBeFalse();
      expect(area.personas().length).toBe(2);
    });

    it('gestión sin alumnos propios que leer (la lista falla) y alumnoId: vista previa igualmente', () => {
      roles = ['ROLE_ADMIN'];
      const area = crear({ alumnoId: '99' });
      http.expectOne(`${api}/auth/user/alumnos`).flush('x', { status: 500, statusText: 'Error' });
      http.expectOne(`${api}/alumnos/99`).flush(ficha);
      expect(area.vistaPrevia()?.alumnoId).toBe(99);
    });

    it('una familia (sin gestión) con un alumnoId ajeno: sus personas, sin pedir la ficha ajena', () => {
      roles = ['ROLE_USER'];
      const area = crear({ alumnoId: '99' });
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      http.expectNone(`${api}/alumnos/99`);
      expect(area.vistaPrevia()).toBeNull();
      expect(area.soloLectura()).toBeFalse();
      expect(area.elegida()?.id).toBe(3);
    });

    it('fuera de la vista previa «Hecho» escribe para una persona de la cuenta', () => {
      const area = crear();
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      expect(area.soloLectura()).toBeFalse();
      area.completarReto(3).subscribe();
      http.expectOne(`${api}/alumnos/3/reto-diario/completar`).flush({ racha: 1, completadoHoy: true, fechaCompletado: null });
    });
  });
});

describe('títulos y género por persona (funciones puras)', () => {
  it('tituloPantalla, esPersonaPropia y generoDe', () => {
    expect(tituloPantalla('reto', { id: 1, nombre: 'Hugo', relacion: 'TUTOR' })).toBe('El reto de Hugo');
    expect(tituloPantalla('reto', { id: 1, nombre: 'Hugo', relacion: 'PROPIO' })).toBe('Tu reto');
    expect(tituloPantalla('examen', { id: 1, nombre: 'Hugo', relacion: null })).toBe('El examen de Hugo');
    expect(tituloPantalla('inicio', null)).toBe('Tu área');
    expect(esPersonaPropia({ id: 1, nombre: 'H', relacion: 'PROPIO' })).toBeTrue();
    expect(esPersonaPropia({ id: 1, nombre: 'H' })).toBeFalse();
    expect(esPersonaPropia(null)).toBeFalse();
    expect(generoDe({ id: 1, nombre: 'L', genero: 'FEMENINO' })).toBe('FEMENINO');
    expect(generoDe({ id: 1, nombre: 'L', genero: null })).toBe('MASCULINO');
    expect(generoDe(undefined)).toBe('MASCULINO');
  });
});
