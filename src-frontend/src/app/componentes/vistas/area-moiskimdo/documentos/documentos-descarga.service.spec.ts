import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { Documento } from '../../../../interfaces/documento';
import { DocumentosDescargaService, VENTANA_DOCUMENTOS } from './documentos-descarga.service';

describe('DocumentosDescargaService (ver y descargar un documento del área)', () => {
  const api = environment.apiUrl;
  const pdf: Documento = { id: 7, nombre: 'Autorización de imagen', tipo: 'application/pdf', url: '', ruta: '' };

  let http: HttpTestingController;
  let servicio: DocumentosDescargaService;
  let ventana: {
    open: jasmine.Spy;
    location: { assign: jasmine.Spy };
    navigator: { userAgent: string; platform: string; maxTouchPoints: number };
    URL: { createObjectURL: jasmine.Spy; revokeObjectURL: jasmine.Spy };
    document: { createElement: jasmine.Spy };
    setTimeout: jasmine.Spy;
  };
  let enlace: { href: string; download: string; click: jasmine.Spy };

  function montar(userAgent = 'Mozilla/5.0 (Linux; Android 14)', platform = 'Linux armv8l', maxTouchPoints = 5): void {
    enlace = { href: '', download: '', click: jasmine.createSpy('click') };
    ventana = {
      open: jasmine.createSpy('open'),
      location: { assign: jasmine.createSpy('assign') },
      navigator: { userAgent, platform, maxTouchPoints },
      URL: {
        createObjectURL: jasmine.createSpy('createObjectURL').and.returnValue('blob:local/1'),
        revokeObjectURL: jasmine.createSpy('revokeObjectURL'),
      },
      document: { createElement: jasmine.createSpy('createElement').and.returnValue(enlace) },
      setTimeout: jasmine.createSpy('setTimeout'),
    };
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: VENTANA_DOCUMENTOS, useValue: ventana }],
    });
    http = TestBed.inject(HttpTestingController);
    servicio = TestBed.inject(DocumentosDescargaService);
  }

  afterEach(() => http.verify());

  it('«Ver»: pide el fichero sin forzar la descarga, con sesión y sin el diálogo de error global, y lo abre en otra pestaña', () => {
    montar();
    let hecho = false;
    servicio.ver(3, pdf).subscribe(() => (hecho = true));
    const peticion = http.expectOne(`${api}/alumnos/3/documentos/7/descargar`);
    expect(peticion.request.withCredentials).toBeTrue();
    expect(peticion.request.responseType).toBe('blob');
    expect(peticion.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    peticion.flush(new Blob(['%PDF'], { type: 'application/pdf' }));
    expect(ventana.open).toHaveBeenCalledOnceWith('blob:local/1', '_blank', 'noopener');
    expect(ventana.setTimeout).toHaveBeenCalled();
    expect(hecho).toBeTrue();
  });

  it('«Descargar»: pide con ?download=true y guarda con el nombre del documento y la extensión de su tipo', () => {
    montar();
    servicio.descargar(3, pdf).subscribe();
    const peticion = http.expectOne(`${api}/alumnos/3/documentos/7/descargar?download=true`);
    expect(peticion.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    peticion.flush(new Blob(['%PDF']));
    expect(ventana.document.createElement).toHaveBeenCalledWith('a');
    expect(enlace.href).toBe('blob:local/1');
    expect(enlace.download).toBe('Autorización de imagen.pdf');
    expect(enlace.click).toHaveBeenCalled();
    expect(ventana.URL.revokeObjectURL).toHaveBeenCalledWith('blob:local/1');
  });

  it('si la petición falla, el error llega a quien llama (la fila lo pinta) y no se abre nada', () => {
    montar();
    let fallo = false;
    servicio.ver(3, pdf).subscribe({ error: () => (fallo = true) });
    http.expectOne(`${api}/alumnos/3/documentos/7/descargar`).flush(null, { status: 500, statusText: 'Error' });
    expect(fallo).toBeTrue();
    expect(ventana.open).not.toHaveBeenCalled();
  });

  it('en iPhone abre la URL directa en otra pestaña y descarga navegando a ella, sin blob (como la vista vieja)', () => {
    montar('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'iPhone', 5);
    servicio.ver(3, pdf).subscribe();
    expect(ventana.open).toHaveBeenCalledOnceWith(`${api}/alumnos/3/documentos/7/descargar`, '_blank', 'noopener');
    servicio.descargar(3, pdf).subscribe();
    expect(ventana.location.assign).toHaveBeenCalledOnceWith(`${api}/alumnos/3/documentos/7/descargar?download=true`);
    http.expectNone(() => true);
  });

  it('el iPad que se presenta como Mac (táctil) también va por la URL directa', () => {
    montar('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5);
    servicio.ver(3, pdf).subscribe();
    expect(ventana.open).toHaveBeenCalledOnceWith(`${api}/alumnos/3/documentos/7/descargar`, '_blank', 'noopener');
    http.expectNone(() => true);
  });
});
