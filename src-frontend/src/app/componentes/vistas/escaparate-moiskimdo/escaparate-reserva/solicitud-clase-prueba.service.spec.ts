import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { SolicitudClasePrueba } from './solicitud-clase-prueba';
import { SolicitudClasePruebaService } from './solicitud-clase-prueba.service';

describe('SolicitudClasePruebaService', () => {
  let servicio: SolicitudClasePruebaService;
  let http: HttpTestingController;
  const url = `${environment.apiUrl}/mail/clase-prueba`;

  const yo: SolicitudClasePrueba = {
    nombre: 'Ana Pérez',
    contacto: '625752354',
    tipoContacto: 'telefono',
    quien: 'yo',
    edad: null,
    clase: 'kick',
  };
  const peque: SolicitudClasePrueba = {
    nombre: 'Luis',
    contacto: 'luis@correo.es',
    tipoContacto: 'correo',
    quien: 'peque',
    edad: 8,
    clase: 'tkd-inf',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    servicio = TestBed.inject(SolicitudClasePruebaService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('POST a /mail/clase-prueba con el cuerpo exacto para su hijo o hija, con edad', () => {
    servicio.enviar(peque).subscribe();
    const req = http.expectOne(url);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      nombre: 'Luis',
      contacto: 'luis@correo.es',
      quien: 'peque',
      edad: 8,
      clase: 'tkd-inf',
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
    expect(Object.keys(req.request.body).sort()).toEqual(['clase', 'contacto', 'nombre', 'quien', 'web']);
    req.flush('');
  });

  it('«yo» nunca lleva edad, aunque la solicitud la traiga', () => {
    servicio.enviar({ ...yo, edad: 33 }).subscribe();
    const req = http.expectOne(url);
    expect(req.request.body).toEqual({ nombre: 'Ana Pérez', contacto: '625752354', quien: 'yo', clase: 'kick', web: '' });
    expect('edad' in req.request.body).toBeFalse();
    req.flush('');
  });

  it('el campo trampa viaja tal cual', () => {
    servicio.enviar(yo, 'http://spam.example').subscribe();
    const req = http.expectOne(url);
    expect(req.request.body.web).toBe('http://spam.example');
    req.flush('');
  });

  it('200 sin cuerpo: emite una vez y completa', () => {
    let emisiones = 0;
    let completo = false;
    servicio.enviar(yo).subscribe({ next: () => emisiones++, complete: () => (completo = true) });
    http.expectOne(url).flush('');
    expect(emisiones).toBe(1);
    expect(completo).toBeTrue();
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
