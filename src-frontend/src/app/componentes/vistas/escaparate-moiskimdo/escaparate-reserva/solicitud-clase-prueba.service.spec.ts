import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { VERSION_TEXTO_RESPONSABILIDAD } from './responsabilidad-clase-prueba';
import { SolicitudClasePrueba } from './solicitud-clase-prueba';
import { RespuestaClasePrueba, SolicitudClasePruebaService } from './solicitud-clase-prueba.service';

describe('SolicitudClasePruebaService', () => {
  let servicio: SolicitudClasePruebaService;
  let http: HttpTestingController;
  const url = `${environment.apiUrl}/mail/clase-prueba`;

  const yo: SolicitudClasePrueba = {
    nombre: 'Ana Pérez',
    contacto: '625752354',
    tipoContacto: 'telefono',
    quien: 'yo',
    participante: null,
    edad: null,
    clase: 'kick',
  };
  const peque: SolicitudClasePrueba = {
    nombre: 'Luis',
    contacto: 'luis@correo.es',
    tipoContacto: 'correo',
    quien: 'peque',
    participante: 'Marta',
    edad: 8,
    clase: 'tkd-inf',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    servicio = TestBed.inject(SolicitudClasePruebaService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('la versión del texto de responsabilidad es la 1', () => {
    expect(VERSION_TEXTO_RESPONSABILIDAD).toBe(1);
  });

  it('POST a /mail/clase-prueba con el cuerpo exacto para su hijo o hija: participante, edad y la aceptación', () => {
    servicio.enviar(peque).subscribe();
    const req = http.expectOne(url);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      nombre: 'Luis',
      contacto: 'luis@correo.es',
      quien: 'peque',
      participante: 'Marta',
      edad: 8,
      clase: 'tkd-inf',
      aceptaResponsabilidad: true,
      versionTexto: 1,
      web: '',
    });
    expect(req.request.withCredentials).toBeFalse();
    expect(req.request.urlWithParams).toBe(url);
    expect(req.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    req.flush('');
  });

  it('su hijo o hija sin edad escrita: no envía la clave edad', () => {
    servicio.enviar({ ...peque, edad: null }).subscribe();
    const req = http.expectOne(url);
    expect(Object.keys(req.request.body).sort()).toEqual([
      'aceptaResponsabilidad',
      'clase',
      'contacto',
      'nombre',
      'participante',
      'quien',
      'versionTexto',
      'web',
    ]);
    req.flush('');
  });

  it('«yo» nunca lleva edad ni participante, aunque la solicitud los traiga', () => {
    servicio.enviar({ ...yo, edad: 33, participante: 'Marta' }).subscribe();
    const req = http.expectOne(url);
    expect(req.request.body).toEqual({
      nombre: 'Ana Pérez',
      contacto: '625752354',
      quien: 'yo',
      clase: 'kick',
      aceptaResponsabilidad: true,
      versionTexto: 1,
      web: '',
    });
    expect('edad' in req.request.body).toBeFalse();
    expect('participante' in req.request.body).toBeFalse();
    req.flush('');
  });

  it('el campo trampa viaja tal cual', () => {
    servicio.enviar(yo, 'http://spam.example').subscribe();
    const req = http.expectOne(url);
    expect(req.request.body.web).toBe('http://spam.example');
    req.flush('');
  });

  it('200 con número y hora: emite una vez la respuesta leída y completa', () => {
    const recibidas: RespuestaClasePrueba[] = [];
    let completo = false;
    servicio.enviar(yo).subscribe({ next: (r) => recibidas.push(r), complete: () => (completo = true) });
    http.expectOne(url).flush({ numero: 7, aceptadaEn: '2026-12-07T10:30:00+01:00' });
    expect(recibidas.length).toBe(1);
    expect(recibidas[0].numero).toBe(7);
    expect(recibidas[0].aceptadaEn?.toISOString()).toBe('2026-12-07T09:30:00.000Z');
    expect(completo).toBeTrue();
  });

  it('200 sin número (campo trampa) o sin cuerpo: emite igual, con número y hora nulos', () => {
    for (const cuerpo of [{}, null, '']) {
      const recibidas: RespuestaClasePrueba[] = [];
      servicio.enviar(yo).subscribe({ next: (r) => recibidas.push(r) });
      http.expectOne(url).flush(cuerpo);
      expect(recibidas).withContext(JSON.stringify(cuerpo)).toEqual([{ numero: null, aceptadaEn: null }]);
    }
  });

  it('un número o una hora que no sirven se leen como nulos', () => {
    const casos: Array<[unknown, RespuestaClasePrueba]> = [
      [{ numero: '7', aceptadaEn: '2026-12-07T10:30:00+01:00' }, { numero: null, aceptadaEn: new Date('2026-12-07T09:30:00Z') }],
      [{ numero: 0, aceptadaEn: 'ayer' }, { numero: null, aceptadaEn: null }],
      [{ numero: 2.5 }, { numero: null, aceptadaEn: null }],
    ];
    for (const [cuerpo, esperada] of casos) {
      const recibidas: RespuestaClasePrueba[] = [];
      servicio.enviar(yo).subscribe({ next: (r) => recibidas.push(r) });
      http.expectOne(url).flush(cuerpo as object);
      expect(recibidas).withContext(JSON.stringify(cuerpo)).toEqual([esperada]);
    }
  });

  it('400, 409 y error de red fallan', () => {
    const casos: Array<(r: ReturnType<HttpTestingController['expectOne']>) => void> = [
      (r) => r.flush({ mensaje: 'Datos no válidos' }, { status: 400, statusText: 'Bad Request' }),
      (r) => r.flush('', { status: 409, statusText: 'Conflict' }),
      (r) => r.error(new ProgressEvent('error')),
    ];
    for (const caso of casos) {
      let fallo = false;
      servicio.enviar(yo).subscribe({ error: () => (fallo = true) });
      caso(http.expectOne(url));
      expect(fallo).toBeTrue();
    }
  });
});
