import { HttpContext, HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { EventoFotosApiService, FotoEventoApi } from '../../../../panel-nuevo/eventos/evento-fotos-api.service';
import { EndpointsService } from '../../../../servicios/endpoints/endpoints.service';
import { ScrollLockService } from '../../../../servicios/generales/scroll-lock.service';
import { SeoService } from '../../../../servicios/generales/seo.service';
import { EscaparateEventoComponent } from './escaparate-evento.component';
import { EventoApi } from './eventos-escaparate';
import { EventosPublicosService } from './eventos-publicos.service';

const EVENTO: EventoApi = {
  id: 39,
  titulo: 'ENTRENAMIENTO ABIERTO COMBATE',
  descripcion: 'En La Palma del Condado.\nApertura 11:45 h.',
  fechaEvento: '2026-11-08',
  fotoEvento: { id: 5, url: 'http://api/eventos/39/imagen' },
  documentos: [
    { id: 2266, nombre: 'AUTORIZACION.pdf', tipo: 'application/pdf' },
    { id: 2267, nombre: 'Inscripcion.docx', tipo: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  ],
};

const fotos = (n: number): FotoEventoApi[] =>
  Array.from({ length: n }, (_, i) => ({ id: i + 1, url: `http://api/eventos/39/fotos/${i + 1}`, orden: i }));

describe('EscaparateEventoComponent (detalle de un evento)', () => {
  let fixture: ComponentFixture<EscaparateEventoComponent>;
  let respuesta: () => Observable<EventoApi>;
  let respuestaFotos: () => Observable<FotoEventoApi[]>;
  let seo: jasmine.SpyObj<SeoService>;
  let endpoints: jasmine.SpyObj<EndpointsService>;
  let params: BehaviorSubject<ParamMap>;

  const el = () => fixture.nativeElement as HTMLElement;
  const todos = (sel: string) => Array.from(el().querySelectorAll<HTMLElement>(sel));
  const limpio = (e: Element | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const texto = (sel: string) => limpio(el().querySelector(sel));

  function crear(id = '39'): void {
    params = new BehaviorSubject<ParamMap>(convertToParamMap({ eventoId: id }));
    seo = jasmine.createSpyObj<SeoService>('SeoService', ['updateDynamicSeo', 'setEventSchema', 'removeEventSchema']);
    endpoints = jasmine.createSpyObj<EndpointsService>('EndpointsService', [
      'descargarDocumentoEvento',
      'obtenerUrlDescargaDocumentoEvento',
    ]);
    endpoints.descargarDocumentoEvento.and.returnValue(of(new Blob(['x'])));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params } },
        { provide: EventosPublicosService, useValue: { evento: () => respuesta() } },
        { provide: EventoFotosApiService, useValue: { listar: () => respuestaFotos() } },
        { provide: EndpointsService, useValue: endpoints },
        { provide: SeoService, useValue: seo },
        { provide: ScrollLockService, useValue: { lock: () => () => undefined } },
      ],
    });
    fixture = TestBed.createComponent(EscaparateEventoComponent);
    fixture.detectChanges();
  }

  beforeEach(() => {
    respuesta = () => of(EVENTO);
    respuestaFotos = () => of([]);
  });

  it('cabeza: volver a eventos, título y chips de fecha y adjuntos', () => {
    crear();
    expect(el().querySelector('.migas a')!.getAttribute('href')).toBe('/eventos');
    expect(texto('h1')).toBe('ENTRENAMIENTO ABIERTO COMBATE');
    expect(todos('.datos-cabeza .chip').map(limpio)).toEqual(['Realizado · 08 nov 2026', '2 adjuntos']);
  });

  it('el cartel entero con «Ampliar», sin carga diferida y con medidas para no saltar', () => {
    crear();
    const ampliar = el().querySelector<HTMLButtonElement>('.boton-cartel')!;
    expect(ampliar.getAttribute('aria-label')).toBe('Ampliar el cartel: ENTRENAMIENTO ABIERTO COMBATE');
    const img = ampliar.querySelector('img')!;
    expect(img.getAttribute('loading')).toBeNull();
    expect(img.getAttribute('width')).toBeTruthy();
    expect(img.getAttribute('height')).toBeTruthy();
    expect(img.getAttribute('src')).toBe('http://api/eventos/39/imagen?w=1280&v=5');

    ampliar.click();
    fixture.detectChanges();
    const visor = el().querySelector('[role="dialog"]')!;
    expect(visor.getAttribute('aria-label')).toBe('Cartel del evento ENTRENAMIENTO ABIERTO COMBATE');
    expect(visor.querySelector('.visor-img')!.getAttribute('src')).toBe('http://api/eventos/39/imagen?w=1800&v=5');
  });

  it('«Detalles del evento»: fecha larga y texto', () => {
    crear();
    expect(texto('.hoja-h2')).toBe('Detalles del evento');
    expect(texto('.dato-fecha dd')).toBe('Domingo, 8 de noviembre de 2026');
    expect(el().querySelector('.descripcion')!.textContent).toBe('En La Palma del Condado.\nApertura 11:45 h.');
  });

  describe('documentos adjuntos', () => {
    beforeEach(() => {
      crear();
      spyOn(window, 'open').and.returnValue({} as Window);
    });

    const fila = (i: number) => todos('.adjuntos li')[i];
    const botonDe = (li: HTMLElement, t: string) =>
      Array.from(li.querySelectorAll('button')).find((b) => limpio(b).startsWith(t)) as HTMLButtonElement | undefined;

    it('PDF: Previsualizar y Descargar; Word: solo Descargar', () => {
      expect(todos('.adjuntos .tipo').map(limpio)).toEqual(['PDF', 'DOC']);
      expect(botonDe(fila(0), 'Previsualizar')).toBeDefined();
      expect(botonDe(fila(1), 'Previsualizar')).toBeUndefined();
      expect(limpio(botonDe(fila(1), 'Descargar'))).toBe('Descargar Inscripcion.docx');
    });

    it('Previsualizar pide el documento en línea (con la sesión, si la hay) y lo abre en otra pestaña', () => {
      botonDe(fila(0), 'Previsualizar')!.click();
      expect(endpoints.descargarDocumentoEvento).toHaveBeenCalledWith(39, 2266, false);
      expect(window.open).toHaveBeenCalledWith(jasmine.stringMatching(/^blob:/), '_blank', 'noopener');
    });

    it('Descargar fuerza la descarga con el nombre del documento', () => {
      const click = spyOn(HTMLAnchorElement.prototype, 'click');
      botonDe(fila(1), 'Descargar')!.click();
      expect(endpoints.descargarDocumentoEvento).toHaveBeenCalledWith(39, 2267, true);
      expect(click).toHaveBeenCalled();
    });
  });

  it('sin documentos ni fotos: ni chips ni secciones de más', () => {
    respuesta = () => of({ ...EVENTO, documentos: [] });
    crear();
    expect(todos('.datos-cabeza .chip').map(limpio)).toEqual(['Realizado · 08 nov 2026']);
    expect(el().querySelector('.adjuntos')).toBeNull();
    expect(el().querySelector('.fotos')).toBeNull();
  });

  describe('fotos del evento', () => {
    it('mosaico de 9 con «+N», «Ver las N fotos» y visor desde la casilla pulsada', () => {
      respuestaFotos = () => of(fotos(12));
      crear();
      expect(texto('#h2-fotos')).toBe('Fotos del evento');
      expect(texto('.fotos-cabeza .total')).toBe('12 fotos');
      expect(todos('.datos-cabeza .chip').map(limpio)).toContain('12 fotos');
      const casillas = todos('.mosaico .polaroid');
      expect(casillas.length).toBe(9);
      expect(limpio(casillas[8].querySelector('.resto'))).toBe('+4');
      expect(casillas[8].getAttribute('aria-label')).toBe(
        'Foto 9 de 12 del evento ENTRENAMIENTO ABIERTO COMBATE. Ver las 12 fotos',
      );
      expect(casillas[1].getAttribute('aria-label')).toBe('Ampliar: Foto 2 de 12 del evento ENTRENAMIENTO ABIERTO COMBATE');
      expect(casillas[0].querySelector('img')!.getAttribute('src')).toBe('http://api/eventos/39/fotos/1?w=640');
      expect(casillas[0].querySelector('img')!.getAttribute('loading')).toBe('lazy');
      expect(texto('.fotos .accion button')).toBe('Ver las 12 fotos');

      casillas[2].click();
      fixture.detectChanges();
      expect(el().querySelector('[role="dialog"]')!.getAttribute('aria-label')).toBe(
        'Fotos del evento ENTRENAMIENTO ABIERTO COMBATE',
      );
      expect(texto('.visor-barra .visor-contador')).toBe('3 de 12');
    });

    it('una sola foto: sin «Ver las N fotos»', () => {
      respuestaFotos = () => of(fotos(1));
      crear();
      expect(todos('.mosaico .polaroid').length).toBe(1);
      expect(el().querySelector('.fotos .accion')).toBeNull();
    });

    it('si la galería falla, la página sigue sin la sección', () => {
      respuestaFotos = () => throwError(() => new Error('404'));
      crear();
      expect(el().querySelector('.fotos')).toBeNull();
      expect(texto('h1')).toBe('ENTRENAMIENTO ABIERTO COMBATE');
    });
  });

  it('SEO como hoy: título, descripción, imagen og, migas y JSON-LD Event; se quita al salir', () => {
    crear();
    expect(seo.updateDynamicSeo).toHaveBeenCalledWith(
      jasmine.objectContaining({
        title: "ENTRENAMIENTO ABIERTO COMBATE | Eventos Moi's Kim Do - Taekwondo en Umbrete",
        description: EVENTO.descripcion,
        ogImage: 'http://api/eventos/39/imagen?v=5',
        canonical: 'https://moiskimdo.es/eventos/39',
        ogType: 'article',
      }),
    );
    expect(seo.setEventSchema).toHaveBeenCalledWith({
      name: EVENTO.titulo,
      description: EVENTO.descripcion,
      image: 'http://api/eventos/39/imagen?v=5',
      url: '/eventos/39',
      startDate: '2026-11-08',
    });
    fixture.destroy();
    expect(seo.removeEventSchema).toHaveBeenCalled();
  });

  it('cargando: huecos y aviso para el lector de pantalla, con un h1 oculto «Detalles del evento»', () => {
    respuesta = () => new Subject<EventoApi>();
    crear();
    expect(texto('[role="status"]')).toBe('Cargando evento...');
    const h1 = el().querySelectorAll('h1');
    expect(h1.length).toBe(1);
    expect(limpio(h1[0])).toBe('Detalles del evento');
    expect(h1[0].classList.contains('vh')).toBeTrue();
    expect(el().querySelector('section.pagina')!.getAttribute('aria-labelledby')).toBe(h1[0].id);
    expect(el().querySelector('.migas a')).not.toBeNull();
  });

  it('no encontrado o no publicado: aviso en la página con vuelta al listado', () => {
    respuesta = () => throwError(() => new HttpErrorResponse({ status: 404 }));
    crear();
    const aviso = el().querySelector('.aviso-hoja')!;
    expect(aviso.getAttribute('role')).toBe('alert');
    expect(el().querySelectorAll('h1').length).withContext('el mensaje principal es el h1').toBe(1);
    expect(limpio(aviso.querySelector('h1'))).toBe('No hemos podido obtener los detalles del evento.');
    expect(aviso.querySelector('h1')!.classList.contains('hoja-h2')).toBeTrue();
    expect(el().querySelector('section.pagina')!.getAttribute('aria-labelledby')).toBe(aviso.querySelector('h1')!.id);
    expect(limpio(aviso.querySelector('p'))).toBe('Puede que el evento ya no esté publicado.');
    expect(aviso.querySelector('a')!.getAttribute('href')).toBe('/eventos');
    expect(seo.setEventSchema).not.toHaveBeenCalled();
  });

  describe('error que no es un 404 (red, 500)', () => {
    it('muestra el aviso del listado con «Volver a intentarlo», no «ya no esté publicado»', () => {
      respuesta = () => throwError(() => new HttpErrorResponse({ status: 500 }));
      crear();
      const aviso = el().querySelector('.aviso-hoja')!;
      expect(aviso.getAttribute('role')).toBe('alert');
      expect(limpio(aviso.querySelector('h2'))).toBe('No hemos podido obtener los detalles del evento.');
      expect(limpio(aviso.querySelector('p'))).toBe('Comprueba tu conexión y vuelve a intentarlo.');
      expect(limpio(aviso.querySelector('button'))).toBe('Volver a intentarlo');
      expect(el().textContent).not.toContain('ya no esté publicado');
      const h1 = el().querySelectorAll('h1');
      expect(h1.length).toBe(1);
      expect(limpio(h1[0])).toBe('Detalles del evento');
      expect(h1[0].classList.contains('vh')).toBeTrue();
      expect(el().querySelector('section.pagina')!.getAttribute('aria-labelledby')).toBe(h1[0].id);
    });

    it('«Volver a intentarlo» relanza la petición y, si sale bien, pinta el evento', () => {
      let intento = 0;
      respuesta = () => (++intento === 1 ? throwError(() => new HttpErrorResponse({ status: 0 })) : of(EVENTO));
      crear();
      el().querySelector<HTMLButtonElement>('.aviso-hoja button')!.click();
      fixture.detectChanges();
      expect(intento).toBe(2);
      expect(el().querySelector('.aviso-hoja')).toBeNull();
      expect(texto('h1')).toBe('ENTRENAMIENTO ABIERTO COMBATE');
    });
  });

  it('el id cambia con el componente reutilizado: recarga y limpia fotos, visor y JSON-LD del anterior', () => {
    const pedidos: number[] = [];
    respuesta = () => of(EVENTO);
    respuestaFotos = () => of(fotos(3));
    crear();
    const api = TestBed.inject(EventosPublicosService);
    spyOn(api, 'evento').and.callFake((id: number) => {
      pedidos.push(id);
      return of({ ...EVENTO, id, titulo: 'OTRO EVENTO' });
    });
    el().querySelector<HTMLButtonElement>('.boton-cartel')!.click();
    fixture.detectChanges();
    expect(el().querySelector('[role="dialog"]')).not.toBeNull();
    seo.removeEventSchema.calls.reset();
    respuestaFotos = () => of([]);

    params.next(convertToParamMap({ eventoId: '40' }));
    fixture.detectChanges();

    expect(pedidos).toEqual([40]);
    expect(texto('h1')).toBe('OTRO EVENTO');
    expect(el().querySelector('[role="dialog"]')).toBeNull();
    expect(el().querySelector('.fotos')).toBeNull();
    expect(seo.removeEventSchema).toHaveBeenCalled();
    expect(seo.setEventSchema).toHaveBeenCalledWith(jasmine.objectContaining({ name: 'OTRO EVENTO', url: '/eventos/40' }));
  });

  it('un id que no es número: no encontrado sin pedir nada', () => {
    const evento = jasmine.createSpy('evento');
    respuesta = evento;
    crear('abc');
    expect(evento).not.toHaveBeenCalled();
    expect(el().querySelector('.aviso-hoja')).not.toBeNull();
  });
});

describe('EventosPublicosService', () => {
  let http: HttpTestingController;
  let servicio: EventosPublicosService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    servicio = TestBed.inject(EventosPublicosService);
  });

  afterEach(() => http.verify());

  it('lista: GET /eventos sin credenciales, error tratado en la página y en el orden de la API', () => {
    let recibido: EventoApi[] = [];
    servicio.lista().subscribe((e) => (recibido = e));
    const req = http.expectOne(`${environment.apiUrl}/eventos`);
    expect(req.request.withCredentials).toBeFalse();
    expect((req.request.context as HttpContext).get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    req.flush([{ id: 2 }, { id: 1 }]);
    expect(recibido.map((e) => e.id)).toEqual([2, 1]);
  });

  it('evento: GET /eventos/{id} con la sesión (como la vista vieja)', () => {
    servicio.evento(39).subscribe();
    const req = http.expectOne(`${environment.apiUrl}/eventos/39`);
    expect(req.request.withCredentials).toBeTrue();
    expect(req.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    req.flush({});
  });
});
