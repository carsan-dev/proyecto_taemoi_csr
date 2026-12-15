import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { AuthenticationService } from '../../../../servicios/authentication/authentication.service';
import { AreaService, esPersonaPropia, generoDe, msHastaCambioDeDia, tituloPantalla } from './area.service';

describe('AreaService (estado común del área de familias)', () => {
  const api = environment.apiUrl;
  let http: HttpTestingController;
  let consulta: BehaviorSubject<ParamMap>;
  let navigate: jasmine.Spy;
  let roles: string[];
  let resolverRoles: jasmine.Spy;
  /** La sesión de `AuthenticationService`: abierta y con el correo de la cuenta (su identidad). */
  let logueado: BehaviorSubject<boolean>;
  let correo: BehaviorSubject<string | null>;

  /**
   * `cuenta`: respuesta de `GET /api/auth/user` (por defecto, sin nombre); `'pendiente'` la deja sin responder para que
   * el test la mire.
   */
  function crear(
    parametros: Record<string, string> = {},
    cuenta: object | 'pendiente' = { id: 1, email: 'm@x.es' },
    correoInicial: string | null = 'm@x.es'
  ): AreaService {
    consulta = new BehaviorSubject(convertToParamMap(parametros));
    navigate = jasmine.createSpy('navigate').and.resolveTo(true);
    roles ??= ['ROLE_USER'];
    resolverRoles = jasmine.createSpy('resolverRolesDisponibles').and.callFake(() => of(roles));
    logueado = new BehaviorSubject(true);
    correo = new BehaviorSubject<string | null>(correoInicial);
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
            usuarioLogueadoCambio: logueado,
            emailCambio: correo,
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

  it('sin relación ni género: como un hijo y sin género (textos neutros); sin persona, «Tu…»', () => {
    const area = crear();
    expect(area.titulo('clases')).toBe('Tus clases');
    expect(area.tituloConNombre()).toBeFalse();
    http.expectOne(`${api}/auth/user/alumnos`).flush([{ id: 3, nombre: 'Alex' }]);
    expect(area.titulo('clases')).toBe('Las clases de Alex');
    expect(area.esCuentaPropia()).toBeFalse();
    expect(area.generoElegida()).toBeNull();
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

    it('si cambia ?alumnoId sin salir del área, la vista previa sigue al nuevo alumno; sin él, vuelve a las personas propias', () => {
      const area = abrirVistaPrevia();
      consulta.next(convertToParamMap({ alumnoId: '98' }));
      expect(area.cargaPersonas().estado).toBe('cargando');
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      http.expectOne(`${api}/alumnos/98`).flush({ id: 98, nombre: 'Lucía', apellidos: 'Sanz', genero: 'FEMENINO' });
      expect(area.vistaPrevia()).toEqual({ alumnoId: 98, nombreCompleto: 'Lucía Sanz' });
      expect(area.elegida()?.id).toBe(98);
      // El mismo alumno (otro parámetro de la URL): nada que volver a pedir.
      consulta.next(convertToParamMap({ alumnoId: '98', x: '1' }));
      http.expectNone(`${api}/auth/user/alumnos`);
      consulta.next(convertToParamMap({}));
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      http.expectNone(`${api}/alumnos/98`);
      expect(area.vistaPrevia()).toBeNull();
      expect(area.elegida()?.id).toBe(3);
    });

    it('fuera de la vista previa, cambiar ?alumnoId (elegir a otra persona o uno ajeno) no vuelve a pedir las personas', () => {
      roles = ['ROLE_USER'];
      const area = crear({ alumnoId: '3' });
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      consulta.next(convertToParamMap({ alumnoId: '7' }));
      consulta.next(convertToParamMap({ alumnoId: '99' }));
      http.expectNone(`${api}/auth/user/alumnos`);
      http.expectNone(`${api}/alumnos/99`);
      expect(area.elegida()?.id).toBe(3);
    });

    it('si ?alumnoId cambia mientras se cargan las personas, se vuelven a pedir con el nuevo', () => {
      roles = ['ROLE_ADMIN'];
      const area = crear({ alumnoId: '99' });
      consulta.next(convertToParamMap({ alumnoId: '98' }));
      const viejas = http.match(`${api}/auth/user/alumnos`);
      expect(viejas.length).toBe(2);
      expect(viejas[0].cancelled).toBeTrue();
      viejas[1].flush(personas);
      http.expectOne(`${api}/alumnos/98`).flush({ id: 98, nombre: 'Lucía' });
      http.expectNone(`${api}/alumnos/99`);
      expect(area.vistaPrevia()?.alumnoId).toBe(98);
    });
  });

  describe('cambio de cuenta con el área abierta (la sesión de esta pestaña pasa a otra cuenta o se cierra)', () => {
    it('otra cuenta: vacía la caché (nada de la anterior a la vista) y vuelve a pedir las personas y el nombre', () => {
      const area = crear();
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      const docs = area.documentos(3);
      http.expectOne(`${api}/alumnos/3/documentos`).flush([{ id: 1, nombre: 'Ficha' }]);
      expect(docs.estado().estado).toBe('listo');

      correo.next('otra@x.es');
      // Lo que tuviera una pantalla de la cuenta anterior ya no muestra sus datos.
      expect(docs.estado().estado).toBe('cargando');
      expect(area.cargaPersonas().estado).toBe('cargando');
      expect(area.personas()).toEqual([]);
      http.expectOne(`${api}/auth/user`).flush({ nombreCorto: 'Rosa' });
      http.expectOne(`${api}/auth/user/alumnos`).flush([{ id: 12, nombre: 'Pablo' }]);
      expect(area.nombreCuenta()).toBe('Rosa');
      expect(area.elegida()?.id).toBe(12);
      // Y la caché empieza de cero: pedir de nuevo vuelve a la API.
      area.documentos(3);
      http.expectOne(`${api}/alumnos/3/documentos`).flush([]);
    });

    it('cerrar sesión: vacía la caché y las personas se vuelven a pedir (sin sesión darán error, nunca las de antes)', () => {
      const area = crear();
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      area.estadoReto(3);
      http.expectOne(`${api}/alumnos/3/reto-diario`).flush({ racha: 1, completadoHoy: false, fechaCompletado: null });
      logueado.next(false);
      correo.next(null);
      http.expectOne(`${api}/auth/user`).flush('x', { status: 401, statusText: 'Unauthorized' });
      http.expectOne(`${api}/auth/user/alumnos`).flush('x', { status: 401, statusText: 'Unauthorized' });
      expect(area.cargaPersonas().estado).toBe('error');
      expect(area.personas()).toEqual([]);
    });

    it('otra cuenta con el nombre de la anterior aún en camino: esa petición se cancela y el botón no lo enseña', () => {
      const area = crear({}, 'pendiente');
      const anterior = http.expectOne(`${api}/auth/user`);
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      correo.next('otra@x.es');
      expect(anterior.cancelled).toBeTrue();
      http.expectOne(`${api}/auth/user/alumnos`).flush([{ id: 12, nombre: 'Pablo' }]);
      http.expectOne(`${api}/auth/user`).flush({ nombreCorto: 'Rosa' });
      expect(area.nombreCuenta()).toBe('Rosa');
    });

    it('la misma cuenta (o el correo que aún no ha llegado) no vacía nada', () => {
      const area = crear({}, { id: 1 }, '');
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      area.documentos(3);
      http.expectOne(`${api}/alumnos/3/documentos`).flush([]);
      correo.next('m@x.es');
      logueado.next(true);
      correo.next('m@x.es');
      http.expectNone(`${api}/auth/user/alumnos`);
      http.expectNone(`${api}/auth/user`);
      expect(area.documentos(3).estado().estado).toBe('listo');
    });
  });

  describe('el día del reto (Europe/Madrid) con el área abierta', () => {
    const PENDIENTE = { racha: 4, completadoHoy: false, fechaCompletado: null };

    beforeEach(() => jasmine.clock().install());
    afterEach(() => jasmine.clock().uninstall());

    /** Área con Lucía (3) elegida, su reto y su clasificación cargados, y el reto de Hugo (7) también en caché. */
    function areaConReto(ahora: string): AreaService {
      jasmine.clock().mockDate(new Date(ahora));
      const area = crear();
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      area.estadoReto(3);
      http.expectOne(`${api}/alumnos/3/reto-diario`).flush(PENDIENTE);
      area.clasificacion(3, 'semanal', 'TAEKWONDO');
      http.expectOne((r) => r.url.endsWith('/alumnos/3/reto-diario/ranking-semanal')).flush({ top: [] });
      area.estadoReto(7);
      http.expectOne(`${api}/alumnos/7/reto-diario`).flush(PENDIENTE);
      return area;
    }

    it('hoy: la fecha de Madrid; a medianoche cambia y se vuelven a pedir el reto y las clasificaciones de la persona elegida', () => {
      // 23:59:30 en Madrid (invierno, UTC+1).
      const area = areaConReto('2027-01-14T22:59:30Z');
      expect(area.hoy()).toBe('2027-01-14');
      const reto = area.estadoReto(3);
      jasmine.clock().tick(29_999);
      expect(area.hoy()).toBe('2027-01-14');
      http.expectNone(`${api}/alumnos/3/reto-diario`);
      jasmine.clock().tick(1);
      expect(area.hoy()).toBe('2027-01-15');
      expect(reto.estado().estado).toBe('cargando');
      http.expectOne(`${api}/alumnos/3/reto-diario`).flush({ ...PENDIENTE, racha: 0 });
      http.expectOne((r) => r.url.endsWith('/alumnos/3/reto-diario/ranking-semanal')).flush({ top: [] });
      expect(reto.estado()).toEqual({ estado: 'listo', datos: { ...PENDIENTE, racha: 0 } });
      // El de otra persona no se pide ahora, pero tampoco se sirve el de ayer: al volver a ella, se pide.
      http.expectNone(`${api}/alumnos/7/reto-diario`);
      area.estadoReto(7);
      http.expectOne(`${api}/alumnos/7/reto-diario`).flush(PENDIENTE);
      area.estadoReto(7);
      http.expectNone(`${api}/alumnos/7/reto-diario`);
    });

    it('cambio de hora de verano (día de 23 h): la medianoche siguiente llega a su hora', () => {
      // 28/03/2027 00:30 en Madrid (UTC+1); a las 02:00 se pasa a UTC+2: la próxima medianoche está a 22 h 30 min.
      const area = areaConReto('2027-03-27T23:30:00Z');
      expect(area.hoy()).toBe('2027-03-28');
      jasmine.clock().tick(22.5 * 3_600_000 - 1);
      expect(area.hoy()).toBe('2027-03-28');
      jasmine.clock().tick(1);
      expect(area.hoy()).toBe('2027-03-29');
      http.expectOne(`${api}/alumnos/3/reto-diario`).flush(PENDIENTE);
      http.expectOne((r) => r.url.endsWith('/alumnos/3/reto-diario/ranking-semanal')).flush({ top: [] });
    });

    it('cambio de hora de invierno (día de 25 h): no cambia una hora antes', () => {
      // 31/10/2027 00:30 en Madrid (UTC+2); a las 03:00 se vuelve a UTC+1: la próxima medianoche está a 24 h 30 min.
      const area = areaConReto('2027-10-30T22:30:00Z');
      expect(area.hoy()).toBe('2027-10-31');
      jasmine.clock().tick(23.5 * 3_600_000);
      expect(area.hoy()).toBe('2027-10-31');
      http.expectNone(`${api}/alumnos/3/reto-diario`);
      jasmine.clock().tick(3_600_000);
      expect(area.hoy()).toBe('2027-11-01');
      http.expectOne(`${api}/alumnos/3/reto-diario`).flush(PENDIENTE);
      http.expectOne((r) => r.url.endsWith('/alumnos/3/reto-diario/ranking-semanal')).flush({ top: [] });
    });

    it('al volver la pestaña a ser visible tras un día dormida (temporizador sin disparar), se pone al día', () => {
      const area = areaConReto('2027-01-14T10:00:00Z');
      // El reloj avanza sin que el temporizador corra (portátil suspendido).
      jasmine.clock().mockDate(new Date('2027-01-16T08:00:00Z'));
      document.dispatchEvent(new Event('visibilitychange'));
      expect(area.hoy()).toBe('2027-01-16');
      http.expectOne(`${api}/alumnos/3/reto-diario`).flush(PENDIENTE);
      http.expectOne((r) => r.url.endsWith('/alumnos/3/reto-diario/ranking-semanal')).flush({ top: [] });
      // El mismo día: volver a la pestaña no pide nada.
      document.dispatchEvent(new Event('visibilitychange'));
      http.expectNone(`${api}/alumnos/3/reto-diario`);
    });

    // Portátil suspendido con la pestaña visible: al despertar no hay `visibilitychange`, pero sí `focus` o `pageshow`.
    for (const evento of ['focus', 'pageshow']) {
      it(`al volver a la ventana (${evento}) tras un día dormida con la pestaña visible, se pone al día`, () => {
        const area = areaConReto('2027-01-14T10:00:00Z');
        jasmine.clock().mockDate(new Date('2027-01-16T08:00:00Z'));
        window.dispatchEvent(new Event(evento));
        expect(area.hoy()).toBe('2027-01-16');
        http.expectOne(`${api}/alumnos/3/reto-diario`).flush(PENDIENTE);
        http.expectOne((r) => r.url.endsWith('/alumnos/3/reto-diario/ranking-semanal')).flush({ top: [] });
        // El mismo día: volver a la ventana no pide nada.
        window.dispatchEvent(new Event(evento));
        http.expectNone(`${api}/alumnos/3/reto-diario`);
      });
    }

    it('al destruirse (salir del área) quita el temporizador y los oyentes: ni cambia el día ni pide nada', () => {
      const area = areaConReto('2027-01-14T22:59:30Z');
      const quitar = spyOn(document, 'removeEventListener').and.callThrough();
      const quitarDeLaVentana = spyOn(window, 'removeEventListener').and.callThrough();
      const controlador = http;
      TestBed.resetTestingModule();
      expect(quitar).toHaveBeenCalledWith('visibilitychange', jasmine.any(Function));
      expect(quitarDeLaVentana).toHaveBeenCalledWith('focus', jasmine.any(Function));
      expect(quitarDeLaVentana).toHaveBeenCalledWith('pageshow', jasmine.any(Function));
      jasmine.clock().tick(48 * 3_600_000);
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('pageshow'));
      expect(area.hoy()).toBe('2027-01-14');
      controlador.expectNone(`${api}/alumnos/3/reto-diario`);
      http = controlador;
    });
  });

  describe('celebraciones', () => {
    const url = (id: number) => `${api}/auth/user/alumnos/${id}/celebraciones`;

    it('se piden una vez por persona, con el error tratado aquí', () => {
      const area = crear();
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      const recurso = area.celebraciones(3);
      const peticion = http.expectOne(url(3));
      expect(peticion.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
      peticion.flush({ cumpleanos: { anio: 2026, vista: false }, ascensos: [{ id: 12, deporte: 'TAEKWONDO', gradoAnterior: null, gradoNuevo: 'VERDE' }] });
      expect(recurso.estado()).toEqual({
        estado: 'listo',
        datos: { cumpleanos: { anio: 2026, vista: false }, ascensos: [{ id: 12, deporte: 'TAEKWONDO', gradoAnterior: null, gradoNuevo: 'VERDE', vista: false }] },
      });
      area.celebraciones(3);
      http.expectNone(url(3));
    });

    for (const status of [0, 404, 500]) {
      it(`un fallo ${status} se queda en su recurso`, () => {
        const area = crear();
        http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
        const recurso = area.celebraciones(3);
        const peticion = http.expectOne(url(3));
        if (status) peticion.flush(null, { status, statusText: 'x' });
        else peticion.error(new ProgressEvent('error'));
        expect(recurso.estado().estado).toBe('error');
        expect(area.cargaPersonas().estado).toBe('listo');
      });
    }

    it('marcar: un POST en cuanto aparece; si falla no se repite y en la sesión queda vista', () => {
      const area = crear();
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      expect(area.celebracionVista(3, 'CINTURON', 12)).toBeFalse();
      area.marcarCelebracion(3, 'CINTURON', 12);
      const peticion = http.expectOne(`${url(3)}/vistas`);
      expect(peticion.request.method).toBe('POST');
      expect(peticion.request.body).toEqual({ tipo: 'CINTURON', clave: 12 });
      expect(peticion.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
      peticion.flush(null, { status: 500, statusText: 'x' });
      expect(area.celebracionVista(3, 'CINTURON', 12)).toBeTrue();
      expect(area.celebracionVista(7, 'CINTURON', 12)).toBeFalse();
      expect(area.celebracionVista(3, 'CUMPLEANOS', 12)).toBeFalse();
      http.expectNone(`${url(3)}/vistas`);
    });

    it('descartar: fuera en esta sesión, sin avisar a la API', () => {
      const area = crear();
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      area.descartarCelebracion(3, 'CINTURON', 12);
      expect(area.celebracionVista(3, 'CINTURON', 12)).toBeTrue();
      http.expectNone(`${url(3)}/vistas`);
    });

    it('al cerrar sesión se olvida lo visto', () => {
      const area = crear();
      http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
      area.marcarCelebracion(3, 'CUMPLEANOS', 2026);
      http.expectOne(`${url(3)}/vistas`).flush(null, { status: 204, statusText: 'No Content' });
      logueado.next(false);
      expect(area.celebracionVista(3, 'CUMPLEANOS', 2026)).toBeFalse();
      http.match(() => true);
    });

    it('a medianoche: las de la persona elegida se piden ya; las de otra, cuando se vuelva a verla', () => {
      jasmine.clock().install();
      try {
        jasmine.clock().mockDate(new Date('2027-01-14T22:59:00Z'));
        const area = crear();
        http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
        const datos = { cumpleanos: null, ascensos: [] };
        area.celebraciones(3);
        http.expectOne(url(3)).flush(datos);
        area.celebraciones(7);
        http.expectOne(url(7)).flush(datos);
        jasmine.clock().tick(61_000);
        expect(area.hoy()).toBe('2027-01-15');
        http.expectOne(url(3)).flush({ cumpleanos: { anio: 2027, vista: false }, ascensos: [] });
        http.expectNone(url(7));
        area.celebraciones(7);
        http.expectOne(url(7)).flush(datos);
      } finally {
        jasmine.clock().uninstall();
      }
    });
  });
});

describe('msHastaCambioDeDia (medianoche de Europe/Madrid)', () => {
  const H = 3_600_000;
  it('un día normal: lo que falta hasta las 00:00 de Madrid, esté donde esté el navegador', () => {
    expect(msHastaCambioDeDia(Date.parse('2027-01-14T22:59:30Z'))).toBe(30_000);
    expect(msHastaCambioDeDia(Date.parse('2027-07-14T21:00:00Z'))).toBe(H); // 23:00 en verano (UTC+2)
  });
  it('justo a medianoche: el día entero siguiente', () => {
    expect(msHastaCambioDeDia(Date.parse('2027-01-14T23:00:00Z'))).toBe(24 * H);
  });
  it('los días del cambio de hora: 23 h y 25 h', () => {
    expect(msHastaCambioDeDia(Date.parse('2027-03-27T23:00:00Z'))).toBe(23 * H);
    expect(msHastaCambioDeDia(Date.parse('2027-10-30T22:00:00Z'))).toBe(25 * H);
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
    expect(generoDe({ id: 1, nombre: 'L', genero: 'MASCULINO' })).toBe('MASCULINO');
    expect(generoDe({ id: 1, nombre: 'L', genero: null })).toBeNull();
    expect(generoDe({ id: 1, nombre: 'L' })).toBeNull();
    expect(generoDe(undefined)).toBeNull();
  });
});
