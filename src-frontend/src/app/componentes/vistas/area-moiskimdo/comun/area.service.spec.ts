import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { AreaService } from './area.service';

describe('AreaService (estado común del área de familias)', () => {
  const api = environment.apiUrl;
  let http: HttpTestingController;
  let consulta: BehaviorSubject<ParamMap>;
  let navigate: jasmine.Spy;

  function crear(parametros: Record<string, string> = {}): AreaService {
    consulta = new BehaviorSubject(convertToParamMap(parametros));
    navigate = jasmine.createSpy('navigate').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        AreaService,
        { provide: ActivatedRoute, useValue: { queryParamMap: consulta } },
        { provide: Router, useValue: { navigate } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    return TestBed.inject(AreaService);
  }

  const personas = [
    { id: 3, nombre: 'Lucía' },
    { id: 7, nombre: 'Hugo' },
  ];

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

  it('el nombre de la cuenta empieza vacío (la API aún no lo da a la familia)', () => {
    const area = crear();
    http.expectOne(`${api}/auth/user/alumnos`).flush(personas);
    expect(area.nombreCuenta()).toBeNull();
  });
});
