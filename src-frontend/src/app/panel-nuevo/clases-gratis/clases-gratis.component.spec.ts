import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { ERROR_HANDLED_LOCALLY } from '../../core/http-context';
import { PermisosSesionService } from '../../servicios/authentication/permisos-sesion.service';
import { pintarCapas, ponerTokensDePrueba } from '../capas/tokens-prueba';
import { EstilosPanelService } from '../estilos-panel.service';
import { AceptacionClaseGratis, RUTA_ACEPTACIONES } from './aceptaciones-clase-gratis.service';
import { ClasesGratisComponent } from './clases-gratis.component';
import { CLASE_IMPRIMIENDO } from './justificante-impresion.component';

function aceptacion(cambios: Partial<AceptacionClaseGratis> = {}): AceptacionClaseGratis {
  return {
    numero: 37,
    aceptadaEn: '2027-03-15T10:30:00+01:00',
    nombre: 'Ana Pérez Ruiz',
    contacto: '688000898',
    quien: 'peque',
    participante: 'Lucía Pérez',
    edad: 8,
    clase: 'tkd-inf',
    versionTexto: 1,
    ...cambios,
  };
}

const LISTA: AceptacionClaseGratis[] = [
  aceptacion({ numero: 38, aceptadaEn: '2027-03-15T12:52:00+01:00', nombre: 'Manuel Torres Gómez', contacto: 'manuel.torres@correo.example', quien: 'yo', participante: null, edad: null, clase: 'kick' }),
  aceptacion(),
  aceptacion({ numero: 36, aceptadaEn: '2027-03-14T10:03:00+01:00', nombre: 'Jorge Morales Sanz', participante: 'Pau Morales', edad: null }),
  aceptacion({ numero: 22, aceptadaEn: '2027-02-14T11:11:00+01:00', nombre: 'Álvaro Gallego Ríos', quien: 'yo', participante: null, edad: null, clase: null }),
];

describe('ClasesGratisComponent (Alumnos › Clases gratis, boceto aprobado)', () => {
  let fixture: ComponentFixture<ClasesGratisComponent>;
  let http: HttpTestingController;
  let quitarTokens: () => void;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const texto = (n: Element | null | undefined): string => (n?.textContent ?? '').replace(/[\s  ]+/g, ' ').trim();
  /** `http.match` saca las peticiones de la cola: se guardan aquí hasta responderlas. */
  let guardadas: TestRequest[] = [];
  function pendientes(): TestRequest[] {
    const nuevas = http.match((r) => r.method === 'GET' && r.url === RUTA_ACEPTACIONES);
    guardadas = [...guardadas.filter((r) => !r.cancelled), ...nuevas];
    return guardadas;
  }
  const panel = (): HTMLElement | null => el().querySelector<HTMLElement>('dialog.pn-panel');

  function responder(lista = LISTA, total = lista.length, paginas = 1, numeroPagina = 0): void {
    const ps = pendientes();
    expect(ps.length).withContext('una sola consulta pendiente').toBe(1);
    ps.forEach((r) => r.flush({ content: lista, totalElements: total, totalPages: paginas, size: 25, number: numeroPagina }));
    guardadas = [];
    fixture.detectChanges();
  }

  function consulta(): string {
    const ps = pendientes();
    expect(ps.length).withContext('una sola consulta pendiente').toBe(1);
    return ps[0].request.urlWithParams;
  }

  function crear(): void {
    guardadas = [];
    fixture = TestBed.createComponent(ClasesGratisComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  }

  function cargar(lista = LISTA, total = lista.length, paginas = 1): void {
    crear();
    responder(lista, total, paginas);
  }

  async function esperar(): Promise<void> {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
    pintarCapas();
    fixture.detectChanges();
  }

  function escribir(valor: string): void {
    const input = el().querySelector<HTMLInputElement>('#acg-buscar')!;
    input.value = valor;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function fecha(id: 'acg-desde' | 'acg-hasta', valor: string): void {
    const input = el().querySelector<HTMLInputElement>(`#${id}`)!;
    input.value = valor;
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function boton(raiz: ParentNode, t: string): HTMLButtonElement {
    const b = Array.from(raiz.querySelectorAll<HTMLButtonElement>('button')).find(
      (x) => (x.getAttribute('aria-label') ?? '').trim() === t || texto(x) === t
    );
    if (!b) {
      throw new Error(`Sin botón «${t}»`);
    }
    return b;
  }

  /** El disparador visible de la fila (la tabla desde 1024 px; las filas por debajo). */
  function fila(numero: number): HTMLButtonElement {
    const candidatos = [
      el().querySelector<HTMLButtonElement>(`tr[data-numero="${numero}"] .acg__abrir`),
      el().querySelector<HTMLButtonElement>(`.acg__fila[data-numero="${numero}"]`),
    ].filter((b): b is HTMLButtonElement => !!b);
    return candidatos.find((b) => b.getClientRects().length > 0) ?? candidatos[0];
  }

  async function abrir(numero = 37): Promise<HTMLElement> {
    const b = fila(numero);
    b.focus();
    b.click();
    fixture.detectChanges();
    await esperar();
    return panel()!;
  }

  beforeEach(async () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date('2027-03-15T13:00:00+01:00'));
    quitarTokens = ponerTokensDePrueba();
    await TestBed.configureTestingModule({
      imports: [ClasesGratisComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: PermisosSesionService, useValue: { tiene: () => false, obtener: () => of({}) } },
        { provide: EstilosPanelService, useValue: { cargar: () => Promise.resolve() } },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    fixture?.destroy();
    pintarCapas();
    document.body.classList.remove(CLASE_IMPRIMIENDO);
    quitarTokens();
    jasmine.clock().uninstall();
  });

  it('al entrar pide la primera página de 25, sin filtros, con el error tratado en la pantalla; mientras, el esqueleto', () => {
    crear();
    const [r] = pendientes();
    expect(r.request.urlWithParams).toBe(`${RUTA_ACEPTACIONES}?page=1&size=25`);
    expect(r.request.withCredentials).toBeTrue();
    expect(r.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    jasmine.clock().tick(300);
    fixture.detectChanges();
    expect(el().querySelector('pn-esqueleto')).not.toBeNull();
    expect(texto(el().querySelector('pn-esqueleto [role="status"]'))).toBe('Cargando…');
    expect(texto(el().querySelector('.acg__subtitulo'))).toBe(
      'Responsabilidad aceptada al pedir la clase gratis en la web. Se borra sola a los cinco años.'
    );
    responder();
    expect(el().querySelector('pn-esqueleto')).toBeNull();
    http.verify();
  });

  it('lista: título, contador, y en cada fila N.º, día y hora de Madrid, quién, participante, contacto, clase y versión', () => {
    cargar(LISTA, 38, 2);
    expect(texto(el().querySelector('h1'))).toBe('Clases gratis');
    expect(texto(el().querySelector('.acg__subtitulo'))).toBe(
      'Responsabilidad aceptada al pedir la clase gratis en la web. Se borra sola a los cinco años. 38 aceptaciones.'
    );
    const celdas = (n: number) => Array.from(el().querySelectorAll(`tr[data-numero="${n}"] td`)).map((td) => texto(td));
    expect(celdas(38)).toEqual(['0038', 'Hoy 12:52', 'Manuel Torres Gómez', 'Para sí', 'manuel.torres@correo.example', 'Kickboxing Light', '1']);
    expect(celdas(37)).toEqual(['0037', 'Hoy 10:30', 'Ana Pérez Ruiz', 'Lucía Pérez8 años', '688 000 898', 'Taekwondo infantil', '1']);
    expect(celdas(36)).toEqual(['0036', 'Ayer 10:03', 'Jorge Morales Sanz', 'Pau Moralesedad sin indicar', '688 000 898', 'Taekwondo infantil', '1']);
    expect(celdas(22)[1]).toBe('14/02/2027 11:11');
    expect(celdas(22)[5]).toBe('Aún no lo sé');
    expect(el().querySelector(`tr[data-numero="37"] .acg__abrir`)!.getAttribute('aria-label')).toBe('Ver la aceptación N.º 0037 de Ana Pérez Ruiz');
    const movil = el().querySelector('.acg__fila[data-numero="37"]')!;
    expect(texto(movil.querySelector('.acg__fila-l1'))).toBe('Ana Pérez RuizHoy · 10:30');
    expect(texto(movil.querySelector('.acg__fila-l2'))).toBe('Para Lucía Pérez, 8 años · Taekwondo infantil');
    expect(texto(movil.querySelector('.acg__fila-l3'))).toBe('N.º 0037 · 688 000 898 · versión 1');
    expect(texto(el().querySelector('.acg__fila[data-numero="38"] .acg__fila-l2'))).toBe('Para sí · Kickboxing Light');
  });

  it('vacío: «Aún no hay aceptaciones», sin «Quitar filtros»', () => {
    cargar([], 0, 0);
    const vacio = el().querySelector('pn-bloque-vacio')!;
    expect(texto(vacio.querySelector('.pn-bloque-vacio__titulo'))).toBe('Aún no hay aceptaciones');
    expect(texto(vacio.querySelector('.pn-bloque-vacio__texto'))).toContain('Cada una lleva el N.º que sale en su vale.');
    expect(vacio.querySelector('button')).toBeNull();
    expect(texto(el().querySelector('.acg__subtitulo'))).toContain('0 aceptaciones.');
  });

  it('error: bloque con «Reintentar», que vuelve a pedir la misma página', () => {
    crear();
    pendientes()[0].flush('fallo', { status: 500, statusText: 'Error' });
    guardadas = [];
    fixture.detectChanges();
    const error = el().querySelector('pn-bloque-error')!;
    expect(texto(error.querySelector('.pn-bloque-error__titulo'))).toBe('No se han podido cargar las aceptaciones.');
    expect(texto(error.querySelector('.pn-bloque-error__texto'))).toBe('Puede ser la conexión. Las aceptaciones siguen guardadas: vuelve a intentarlo.');
    boton(error, 'Reintentar').click();
    fixture.detectChanges();
    expect(consulta()).toBe(`${RUTA_ACEPTACIONES}?page=1&size=25`);
    responder();
    expect(el().querySelector('pn-bloque-error')).toBeNull();
  });

  it('búsqueda: pide al servidor 300 ms después de la última tecla; el contador pasa a «N de M»', () => {
    cargar(LISTA, 38, 2);
    escribir('Pér');
    jasmine.clock().tick(200);
    escribir('Pérez');
    jasmine.clock().tick(299);
    expect(pendientes().length).toBe(0);
    jasmine.clock().tick(1);
    expect(consulta()).toBe(`${RUTA_ACEPTACIONES}?page=1&size=25&texto=P%C3%A9rez`);
    responder([LISTA[1]], 1, 1);
    expect(texto(el().querySelector('.acg__subtitulo strong'))).toBe('1 de 38 aceptaciones');
    expect(el().querySelector('[aria-label="Borrar la búsqueda"]')).not.toBeNull();
    expect(boton(el().querySelector('form')!, 'Quitar filtros')).toBeTruthy();
  });

  it('Intro en el buscador pide sin esperar', () => {
    cargar();
    escribir('0007');
    el().querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(consulta()).toBe(`${RUTA_ACEPTACIONES}?page=1&size=25&texto=0007`);
    responder([]);
    jasmine.clock().tick(400);
    expect(pendientes().length).withContext('la espera ya no pide otra vez lo mismo').toBe(0);
  });

  it('sin resultados: «Ninguna aceptación coincide con «…»» y «Quitar filtros» lo deja todo como al entrar', () => {
    cargar(LISTA, 38, 2);
    escribir('Fernández');
    jasmine.clock().tick(300);
    responder([], 0, 0);
    const vacio = el().querySelector('pn-bloque-vacio')!;
    expect(texto(vacio.querySelector('.pn-bloque-vacio__titulo'))).toBe('Ninguna aceptación coincide con «Fernández»');
    expect(texto(vacio.querySelector('.pn-bloque-vacio__texto'))).toBe('Busca por nombre, participante, teléfono, correo o N.º del vale.');
    expect(texto(el().querySelector('.acg__subtitulo strong'))).toBe('0 de 38 aceptaciones');
    boton(vacio, 'Quitar filtros').click();
    fixture.detectChanges();
    expect(consulta()).toBe(`${RUTA_ACEPTACIONES}?page=1&size=25`);
    responder(LISTA, 38, 2);
    expect(el().querySelector<HTMLInputElement>('#acg-buscar')!.value).toBe('');
    expect(document.activeElement).toBe(el().querySelector('#acg-buscar'));
    expect(texto(el().querySelector('.acg__subtitulo strong'))).toBe('38 aceptaciones');
  });

  it('fechas: «Desde» y «Hasta» se mandan al cambiar; sin resultados en fechas lo dice', () => {
    cargar(LISTA, 38, 2);
    fecha('acg-desde', '2027-03-01');
    expect(consulta()).toBe(`${RUTA_ACEPTACIONES}?page=1&size=25&desde=2027-03-01`);
    responder(LISTA.slice(0, 3), 3, 1);
    fecha('acg-hasta', '2027-03-10');
    expect(consulta()).toBe(`${RUTA_ACEPTACIONES}?page=1&size=25&desde=2027-03-01&hasta=2027-03-10`);
    responder([], 0, 0);
    const vacio = el().querySelector('pn-bloque-vacio')!;
    expect(texto(vacio.querySelector('.pn-bloque-vacio__titulo'))).toBe('Ninguna aceptación en esas fechas');
    expect(texto(vacio.querySelector('.pn-bloque-vacio__texto'))).toBe(
      'Busca por nombre, participante, teléfono, correo o N.º del vale, o amplía las fechas.'
    );
  });

  it('fechas cruzadas: aviso bajo los campos, campos inválidos y se pide sin filtrar por fecha', () => {
    cargar(LISTA, 38, 2);
    const aviso = el().querySelector<HTMLElement>('#acg-fechas-error')!;
    expect(aviso.hidden).toBeTrue();
    fecha('acg-desde', '2027-03-10');
    responder(LISTA, 10, 1);
    fecha('acg-hasta', '2027-03-01');
    expect(aviso.hidden).toBeFalse();
    expect(texto(aviso)).toBe('«Desde» va antes que «Hasta». Cambia una de las dos fechas.');
    expect(el().querySelector('#acg-desde')!.getAttribute('aria-invalid')).toBe('true');
    expect(el().querySelector('#acg-hasta')!.getAttribute('aria-invalid')).toBe('true');
    expect(el().querySelector('#acg-desde')!.getAttribute('aria-describedby')).toBe('acg-fechas-error');
    expect(consulta()).toBe(`${RUTA_ACEPTACIONES}?page=1&size=25`);
    responder(LISTA, 38, 2);
    expect(texto(el().querySelector('.acg__subtitulo strong'))).toBe('38 aceptaciones');
    fecha('acg-hasta', '2027-03-15');
    expect(aviso.hidden).toBeTrue();
    expect(consulta()).toBe(`${RUTA_ACEPTACIONES}?page=1&size=25&desde=2027-03-10&hasta=2027-03-15`);
    responder();
  });

  it('paginación numerada de 25: rango, página actual, Anterior y Siguiente', () => {
    cargar(LISTA, 60, 3);
    const nav = el().querySelector('nav[aria-label="Páginas de aceptaciones"]')!;
    expect(texto(nav.querySelector('.acg__rango'))).toBe('1–4 de 60');
    expect(boton(nav, 'Página 1').getAttribute('aria-current')).toBe('page');
    expect(boton(nav, 'Anterior').disabled).toBeTrue();
    boton(nav, 'Página 2').click();
    fixture.detectChanges();
    expect(consulta()).toBe(`${RUTA_ACEPTACIONES}?page=2&size=25`);
    responder(LISTA, 60, 3, 1);
    const nav2 = el().querySelector('nav[aria-label="Páginas de aceptaciones"]')!;
    expect(texto(nav2.querySelector('.acg__rango'))).toBe('26–29 de 60');
    boton(nav2, 'Siguiente').click();
    fixture.detectChanges();
    expect(consulta()).toBe(`${RUTA_ACEPTACIONES}?page=3&size=25`);
    responder(LISTA, 60, 3, 2);
    expect(boton(el().querySelector('.acg__paginacion')!, 'Siguiente').disabled).toBeTrue();
  });

  it('una sola página: sin paginación', () => {
    cargar();
    expect(el().querySelector('.acg__paginacion')).toBeNull();
  });

  it('el detalle sale de la fila sin otra petición: datos, texto de la versión, casilla y «Se borra sola el …»', async () => {
    cargar();
    const p = await abrir(37);
    expect(pendientes().length).toBe(0);
    expect(texto(p.querySelector('.pn-panel__titulo'))).toBe('Aceptación N.º 0037');
    expect(texto(p.querySelector('.pn-panel__descripcion'))).toBe('Aceptada el 15/03/2027 a las 10:30');
    const datos = Array.from(p.querySelectorAll('.acd__datos > div')).map((d) => [texto(d.querySelector('dt')), texto(d.querySelector('dd'))]);
    expect(datos).toEqual([
      ['Quién reserva y acepta', 'Ana Pérez RuizPadre, madre o tutor'],
      ['Contacto', '688 000 898'],
      ['Para quién es la clase', 'Lucía PérezSu hijo o hija, 8 años'],
      ['Clase', 'Taekwondo infantil'],
      ['Fecha y hora', '15/03/2027, 10:30'],
      ['N.º del vale', '0037'],
    ]);
    expect(texto(p.querySelector('.acd__version'))).toBe('Versión 1 · diciembre de 2026');
    expect(texto(p.querySelector('.acd__documento'))).toContain("El Club Moi's Kim Do Taekwondo informa");
    expect(texto(p.querySelector('.acd__casilla'))).toBe(
      'Casilla que marcóComo padre, madre o tutor, acepto que, al no estar federado/a, asumo la responsabilidad por los accidentes o lesiones propios de la práctica en la clase de prueba de mi hijo o hija.'
    );
    expect(texto(p.querySelector('.acd__borrado'))).toBe('Se borra sola el 15/03/2032, cinco años después de aceptarla.');
    expect(el().querySelector('tr[data-numero="37"]')!.getAttribute('aria-current')).toBe('true');
  });

  it('el detalle de quien reserva para sí: «Para sí», sin clase «Aún no lo sé» y la casilla de «yo»', async () => {
    cargar();
    const p = await abrir(22);
    const dd = (dt: string) =>
      texto(Array.from(p.querySelectorAll('.acd__datos > div')).find((d) => texto(d.querySelector('dt')) === dt)!.querySelector('dd'));
    expect(dd('Quién reserva y acepta')).toBe('Álvaro Gallego Ríos');
    expect(dd('Para quién es la clase')).toBe('Para sí');
    expect(dd('Clase')).toBe('Aún no lo sé');
    expect(texto(p.querySelector('.acd__casilla'))).toContain('en mi clase de prueba.');
  });

  it('al cerrar el detalle, el foco vuelve a la fila que lo abrió', async () => {
    cargar();
    const disparador = fila(37);
    const p = await abrir(37);
    boton(p.querySelector('.acg__pie')!, 'Cerrar').click();
    fixture.detectChanges();
    await esperar();
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(disparador);
    expect(el().querySelector('tr[data-numero="37"]')!.getAttribute('aria-current')).toBeNull();
  });

  it('«Imprimir justificante» abre la impresión del navegador con solo la hoja del justificante', async () => {
    cargar();
    const imprimir = spyOn(window, 'print');
    const p = await abrir(37);
    const hoja = document.body.querySelector(':scope > pn-justificante-impresion')!;
    expect(hoja).withContext('la hoja va directamente bajo <body>').not.toBeNull();
    expect(texto(hoja.querySelector('h1'))).toBe('Aceptación N.º 0037');
    expect(texto(hoja.querySelector('.acd__borrado'))).toContain('15/03/2032');
    boton(p, 'Imprimir justificante').click();
    expect(imprimir).toHaveBeenCalledTimes(1);
    expect(document.body.classList).toContain(CLASE_IMPRIMIENDO);
    window.dispatchEvent(new Event('afterprint'));
    expect(document.body.classList).not.toContain(CLASE_IMPRIMIENDO);
    boton(p.querySelector('.acg__pie')!, 'Cerrar').click();
    fixture.detectChanges();
    await esperar();
    expect(document.body.querySelector(':scope > pn-justificante-impresion')).toBeNull();
  });
});
