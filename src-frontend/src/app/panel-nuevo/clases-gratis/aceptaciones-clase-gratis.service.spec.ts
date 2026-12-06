import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../core/http-context';
import { AceptacionClaseGratis, AceptacionesClaseGratisService, RUTA_ACEPTACIONES } from './aceptaciones-clase-gratis.service';

describe('AceptacionesClaseGratisService (contrato de GET /api/clase-prueba/aceptaciones)', () => {
  let servicio: AceptacionesClaseGratisService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    servicio = TestBed.inject(AceptacionesClaseGratisService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('la ruta es /api/clase-prueba/aceptaciones', () => {
    expect(RUTA_ACEPTACIONES).toBe(`${environment.apiUrl}/clase-prueba/aceptaciones`);
  });

  it('sin filtros pide page y size (1-based), con credenciales y el error tratado en la pantalla', () => {
    servicio.aceptaciones({ texto: '', desde: null, hasta: null }, 1, 25).subscribe();
    const r = http.expectOne(() => true);
    expect(r.request.method).toBe('GET');
    expect(r.request.urlWithParams).toBe(`${RUTA_ACEPTACIONES}?page=1&size=25`);
    expect(r.request.withCredentials).toBeTrue();
    expect(r.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    r.flush({ content: [], totalElements: 0, totalPages: 0, size: 25, number: 0 });
  });

  it('manda texto recortado, desde y hasta (yyyy-MM-dd) en ese orden', () => {
    servicio.aceptaciones({ texto: '  N.º 0007 ', desde: '2027-01-01', hasta: '2027-03-15' }, 2, 25).subscribe();
    const r = http.expectOne(() => true);
    expect(r.request.urlWithParams).toBe(
      `${RUTA_ACEPTACIONES}?page=2&size=25&texto=N.%C2%BA%200007&desde=2027-01-01&hasta=2027-03-15`
    );
    r.flush({ content: [], totalElements: 0, totalPages: 0, size: 25, number: 1 });
  });

  it('un texto de solo espacios no se manda', () => {
    servicio.aceptaciones({ texto: '   ', desde: null, hasta: '2027-03-15' }, 1, 25).subscribe();
    const r = http.expectOne(() => true);
    expect(r.request.urlWithParams).toBe(`${RUTA_ACEPTACIONES}?page=1&size=25&hasta=2027-03-15`);
    r.flush({ content: [], totalElements: 0, totalPages: 0, size: 25, number: 0 });
  });

  it('devuelve la página de Spring tal cual llega', () => {
    const a: AceptacionClaseGratis = {
      numero: 37,
      aceptadaEn: '2027-03-15T10:30:00+01:00',
      nombre: 'Ana Pérez Ruiz',
      contacto: '688000898',
      quien: 'peque',
      participante: 'Lucía Pérez',
      edad: 8,
      clase: 'tkd-inf',
      versionTexto: 1,
    };
    let recibida: unknown;
    servicio.aceptaciones({ texto: '', desde: null, hasta: null }, 1, 25).subscribe((p) => (recibida = p));
    const pagina = { content: [a], totalElements: 1, totalPages: 1, size: 25, number: 0 };
    http.expectOne(() => true).flush(pagina);
    expect(recibida).toEqual(pagina);
  });
});
