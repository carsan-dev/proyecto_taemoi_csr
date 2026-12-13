import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, firstValueFrom, lastValueFrom } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../core/http-context';
import { AvisoCookiesService } from '../../../servicios/generales/aviso-cookies.service';
import { ponerMetaWebPlantilla } from '../../../testing/meta-web-plantilla';
import { AccesoMarcoComponent, ESPERA_MARCA_MS } from '../../generales/acceso/acceso-marco.component';
import { EscuelaPublica, MarcaEscuelaLoginService, inicialesEscuela } from './marca-escuela-login.service';

const URL_ESCUELA = `${environment.apiUrl}/publico/escuela`;
const TEMA = { primario: '#0B5CAD', sobrePrimario: '#FFFFFF' };

const SIERRA_SUR_SIN_LOGO: EscuelaPublica = { nombre: 'Taekwondo Sierra Sur', logo: 'NINGUNO', logoVersion: null, tema: TEMA };
const SIERRA_SUR_CON_LOGO: EscuelaPublica = { nombre: 'Taekwondo Sierra Sur', logo: 'SUBIDO', logoVersion: 42, tema: TEMA };
const MOISKIMDO: EscuelaPublica = {
  nombre: 'Moiskimdo',
  logo: 'LEGADO',
  logoVersion: null,
  tema: { primario: '#1B2B2E', sobrePrimario: '#FFFFFF' },
};

describe('Marca de la escuela en el marco de acceso', () => {
  let fixture: ComponentFixture<AccesoMarcoComponent>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AccesoMarcoComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AccesoMarcoComponent);
  });

  afterEach(() => http.verify());

  const raiz = (): HTMLElement => fixture.nativeElement;
  const pagina = (): HTMLElement => raiz().querySelector<HTMLElement>('.acceso')!;
  const enlace = (): HTMLAnchorElement | null => raiz().querySelector<HTMLAnchorElement>('.marca-escuela a');
  const escudo = (): HTMLImageElement | null => raiz().querySelector<HTMLImageElement>('img');
  const monograma = (): HTMLElement | null => raiz().querySelector<HTMLElement>('.monograma');
  const color = (nombre: string): string => pagina().style.getPropertyValue(nombre);

  function responder(escuela: unknown): void {
    fixture.detectChanges();
    const peticion = http.expectOne(URL_ESCUELA);
    expect(peticion.request.method).toBe('GET');
    expect(peticion.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    peticion.flush(escuela as EscuelaPublica);
    fixture.detectChanges();
  }

  /** Sin escuela: fondo oscuro, texto blanco y ni nombre, ni logo, ni monograma, ni enlace. */
  function esperarSinMarca(): void {
    expect(color('--marca')).toBe('#25282d');
    expect(color('--marca-texto')).toBe('#ffffff');
    expect(enlace()).toBeNull();
    expect(escudo()).toBeNull();
    expect(monograma()).toBeNull();
    expect(raiz().textContent).not.toMatch(/Taemoi|Moi|Sierra/i);
  }

  for (const escuela of [SIERRA_SUR_SIN_LOGO, MOISKIMDO]) {
    it(`mientras llega la escuela (${escuela.logo}): fondo neutro y el hueco reservado; al llegar nada salta`, () => {
      fixture.detectChanges();

      expect(pagina().getAttribute('data-marca')).toBe('pendiente');
      esperarSinMarca();
      const altoHueco = (): number => raiz().querySelector('.marca-escuela')!.getBoundingClientRect().height;
      const alto = altoHueco();
      expect(alto).toBeGreaterThanOrEqual(52);

      http.expectOne(URL_ESCUELA).flush(escuela);
      fixture.detectChanges();
      expect(altoHueco()).toBe(alto);
    });
  }

  it('LEGADO (Moiskimdo): el escudo de su web, su nombre y su azul, aunque el tema diga otra cosa', () => {
    responder(MOISKIMDO);

    expect(pagina().getAttribute('data-marca')).toBe('legado');
    expect(escudo()!.getAttribute('src')).toBe('assets/media/logo-moiskimdo-80.webp');
    expect(enlace()!.textContent!.trim()).toBe('Moiskimdo');
    expect(enlace()!.getAttribute('href')).toBe('/');
    expect(color('--marca')).toBe('#1f5fbf');
    expect(color('--marca-texto')).toBe('#ffffff');
  });

  it('SUBIDO: su logo con la versión en la URL, su nombre y sus colores', () => {
    responder(SIERRA_SUR_CON_LOGO);

    expect(pagina().getAttribute('data-marca')).toBe('subido');
    expect(escudo()!.getAttribute('src')).toBe(`${URL_ESCUELA}/logo?v=42`);
    expect(escudo()!.alt).withContext('el nombre va al lado').toBe('');
    expect(enlace()!.textContent!.trim()).toBe('Taekwondo Sierra Sur');
    expect(color('--marca')).toBe('#0B5CAD');
    expect(color('--marca-texto')).toBe('#FFFFFF');
  });

  it('SUBIDO que no carga: monograma y nombre, nunca el escudo de Moiskimdo', () => {
    responder(SIERRA_SUR_CON_LOGO);

    escudo()!.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    expect(escudo()).toBeNull();
    expect(monograma()!.textContent!.trim()).toBe('TSS');
    expect(enlace()!.textContent).toContain('Taekwondo Sierra Sur');
    expect(color('--marca')).toBe('#0B5CAD');
  });

  it('NINGUNO: monograma y nombre sobre el color de la escuela', () => {
    responder(SIERRA_SUR_SIN_LOGO);

    expect(pagina().getAttribute('data-marca')).toBe('ninguno');
    expect(escudo()).toBeNull();
    expect(monograma()!.textContent!.trim()).toBe('TSS');
    expect(monograma()!.getAttribute('aria-hidden')).toBe('true');
    expect(raiz().querySelector('.nombre-escuela')!.textContent!.trim()).toBe('Taekwondo Sierra Sur');
    expect(color('--marca')).toBe('#0B5CAD');
  });

  it('si la petición falla: marca neutra', () => {
    fixture.detectChanges();
    http.expectOne(URL_ESCUELA).flush('error', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(pagina().getAttribute('data-marca')).toBe('neutra');
    esperarSinMarca();
  });

  it('si la respuesta es rara: marca neutra', () => {
    responder({ nombre: 'Taemoi', logo: 'OTRO' });

    expect(pagina().getAttribute('data-marca')).toBe('neutra');
    esperarSinMarca();
  });

  it('si la petición tarda: marca neutra al vencer la espera; una respuesta tardía aún se aplica', fakeAsync(() => {
    // La espera empieza al crear el marco: uno nuevo, dentro del reloj simulado.
    fixture.destroy();
    http.match(URL_ESCUELA);
    fixture = TestBed.createComponent(AccesoMarcoComponent);
    fixture.detectChanges();
    const peticion = http.expectOne(URL_ESCUELA);

    tick(ESPERA_MARCA_MS - 1);
    fixture.detectChanges();
    expect(pagina().getAttribute('data-marca')).toBe('pendiente');

    tick(1);
    fixture.detectChanges();
    expect(pagina().getAttribute('data-marca')).toBe('neutra');
    esperarSinMarca();

    peticion.flush(SIERRA_SUR_SIN_LOGO);
    fixture.detectChanges();
    expect(pagina().getAttribute('data-marca')).toBe('ninguno');
    expect(color('--marca')).toBe('#0B5CAD');
  }));

  for (const tema of [null, { primario: 'red;background:url(x)', sobrePrimario: '#FFFFFF' }, { primario: '#0B5CAD', sobrePrimario: '#FFF' }]) {
    it(`tema ${JSON.stringify(tema)}: colores neutros con el nombre de la escuela`, () => {
      responder({ ...SIERRA_SUR_SIN_LOGO, tema });

      expect(color('--marca')).toBe('#25282d');
      expect(color('--marca-texto')).toBe('#ffffff');
      expect(enlace()!.textContent).toContain('Taekwondo Sierra Sur');
    });
  }

  it('con una marca clara, el foco y la tinta de la hoja se siguen viendo', () => {
    responder({ ...SIERRA_SUR_SIN_LOGO, tema: { primario: '#FFE000', sobrePrimario: '#1A2230' } });

    expect(color('--marca-foco')).toBe('#1A2230');
    expect(color('--marca-tinta')).toBe('#121212');
  });

  it('pie: los tres textos legales y «Configurar cookies», que reabre el aviso', () => {
    responder(SIERRA_SUR_SIN_LOGO);
    const reabrir = jasmine.createSpy('reabrir');
    TestBed.inject(AvisoCookiesService).reabrir$.subscribe(reabrir);

    const enlaces = Array.from(raiz().querySelectorAll<HTMLAnchorElement>('.pie-acceso a'));
    expect(enlaces.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Privacidad', '/politica-privacidad'],
      ['Cookies', '/politica-cookies'],
      ['Aviso legal', '/aviso-legal'],
    ]);
    raiz().querySelector<HTMLButtonElement>('.pie-acceso button')!.click();
    expect(reabrir).toHaveBeenCalledTimes(1);
  });
});

describe('Marco de acceso en la web por plantilla', () => {
  let quitarMeta: () => void;
  beforeEach(() => (quitarMeta = ponerMetaWebPlantilla()));
  afterEach(() => quitarMeta());

  it('sin «Configurar cookies»: ahí el aviso no se abre nunca', () => {
    TestBed.configureTestingModule({
      imports: [AccesoMarcoComponent],
      providers: [provideRouter([]), { provide: MarcaEscuelaLoginService, useValue: { escuela: () => NEVER } }],
    });
    const fixture = TestBed.createComponent(AccesoMarcoComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.pie-acceso button')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.pie-acceso a').length).toBe(3);
  });
});

describe('MarcaEscuelaLoginService', () => {
  let servicio: MarcaEscuelaLoginService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    servicio = TestBed.inject(MarcaEscuelaLoginService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('pide una vez y comparte la respuesta', async () => {
    const primera = lastValueFrom(servicio.escuela());
    http.expectOne(URL_ESCUELA).flush(MOISKIMDO);
    expect(await primera).toEqual(MOISKIMDO);

    expect(await firstValueFrom(servicio.escuela())).toEqual(MOISKIMDO);
    http.expectNone(URL_ESCUELA);
  });

  it('desuscribirse antes de la respuesta cancela la petición en vuelo', () => {
    const suscripcion = servicio.escuela().subscribe();
    const peticion = http.expectOne(URL_ESCUELA);

    suscripcion.unsubscribe();

    expect(peticion.cancelled).toBeTrue();
  });

  it('un error no se guarda: la siguiente llamada vuelve a pedir', async () => {
    const primera = firstValueFrom(servicio.escuela());
    http.expectOne(URL_ESCUELA).flush('error', { status: 503, statusText: 'Unavailable' });
    await expectAsync(primera).toBeRejected();

    const segunda = firstValueFrom(servicio.escuela());
    http.expectOne(URL_ESCUELA).flush(SIERRA_SUR_SIN_LOGO);
    expect(await segunda).toEqual(SIERRA_SUR_SIN_LOGO);
  });

  it('LEGADO solo si la API lo dice; sin nombre o con una respuesta rara, la marca neutra', () => {
    expect(servicio.marcaDe(MOISKIMDO)).toEqual({ tipo: 'legado', nombre: 'Moiskimdo' });
    expect(servicio.marcaDe(null).tipo).toBe('neutra');
    expect(servicio.marcaDe({ ...SIERRA_SUR_CON_LOGO, logoVersion: null }).tipo).toBe('neutra');
    expect(servicio.marcaDe({ ...SIERRA_SUR_SIN_LOGO, nombre: '  ' }).tipo).toBe('neutra');
    expect(servicio.marcaDe({ ...MOISKIMDO, nombre: '' }).tipo).toBe('neutra');
    expect(servicio.marcaDe({ ...MOISKIMDO, logo: 'OTRO' as any }).tipo).toBe('neutra');
    expect(servicio.marcaDe('<html></html>' as any).tipo).toBe('neutra');
  });

  it('iniciales: hasta tres, saltando las palabras en minúscula', () => {
    expect(inicialesEscuela('Taekwondo Sierra Sur')).toBe('TSS');
    expect(inicialesEscuela('Club de Taekwondo Estepa')).toBe('CTE');
    expect(inicialesEscuela('Escuela Ficticia Norte de Prueba')).toBe('EFN');
    expect(inicialesEscuela('moiskimdo')).toBe('M');
  });
});
