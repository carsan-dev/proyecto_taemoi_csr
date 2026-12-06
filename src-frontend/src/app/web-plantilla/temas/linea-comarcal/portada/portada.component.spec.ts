import { Component } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { environment } from '../../../../../environments/environment';
import { derivarColores } from '../../../comun/colores';
import { EditorWebService } from '../../../comun/editor-web';
import { RELOJ_WEB } from '../../../comun/reloj';
import {
  PLAZAS,
  grupoDePrueba,
  sedeDePrueba,
  sitioConSedes,
  turnoDePrueba,
} from '../../../datos/datos-de-prueba';
import { BloqueWeb, EventoWeb, SitioWeb } from '../../../datos/modelos';
import { WEB_PLANTILLA_ROUTES } from '../../../web-plantilla.routes';
import { CLAVE_SEDE_RECORDADA } from './linea-sedes.component';
import { PortadaLineaComarcalComponent } from './portada.component';

@Component({ standalone: true, template: '<p class="login">login</p>' })
class LoginFalsoComponent {}

/** Lunes 2 de noviembre de 2026, 16:00 (hora local). */
const AHORA = new Date(2026, 10, 2, 16, 0);

const bloque = (clave: string, texto: string | null, orden = 0, imagenUrl: string | null = null): BloqueWeb => ({
  clave,
  texto,
  imagenUrl,
  orden,
});

function evento(id: number, titulo: string, fecha: string, cambios: Partial<EventoWeb> = {}): EventoWeb {
  return { id, titulo, fecha, conImagen: false, hora: null, lugar: null, sedeId: null, sedeNombre: null, ...cambios };
}

/**
 * Portada del tema «La línea comarcal» (W5, boceto `boceto-linea-comarcal.html`): datos reales de `GET /api/publico/web`,
 * variantes de una y seis sedes, plazas (§4.3), bloques por defecto y vacíos (§9 n.º 11), orden, sin publicar.
 */
describe('PortadaLineaComarcalComponent', () => {
  const url = `${environment.apiUrl}/publico/web`;
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  let tituloAnterior: string;

  beforeEach(async () => {
    tituloAnterior = document.title;
    localStorage.removeItem(CLAVE_SEDE_RECORDADA);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([...WEB_PLANTILLA_ROUTES, { path: 'login', component: LoginFalsoComponent }]),
        { provide: RELOJ_WEB, useValue: () => AHORA },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    http.verify();
    localStorage.removeItem(CLAVE_SEDE_RECORDADA);
    document.body.classList.remove('lc-menu-abierto');
    for (const elemento of Array.from(document.head.querySelectorAll('[data-web-plantilla]'))) {
      elemento.remove();
    }
    document.title = tituloAnterior;
  });

  async function abrir(sitio: SitioWeb | 'no-publicada' | 'error', ruta = '/'): Promise<HTMLElement> {
    await harness.navigateByUrl(ruta);
    const peticion = http.expectOne((r) => r.url === url);
    if (sitio === 'no-publicada') {
      peticion.flush(null, { status: 404, statusText: 'Not Found' });
    } else if (sitio === 'error') {
      peticion.flush(null, { status: 500, statusText: 'Error' });
    } else {
      peticion.flush(sitio);
    }
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
    return harness.routeNativeElement!;
  }

  const textos = (raiz: HTMLElement, selector: string) =>
    Array.from(raiz.querySelectorAll(selector)).map((e) => e.textContent!.replace(/\s+/g, ' ').trim());

  it('la ruta de la portada carga el tema (chunk perezoso) y mientras carga no pinta nada', async () => {
    await harness.navigateByUrl('/');
    expect(harness.routeDebugElement!.componentInstance).toBeInstanceOf(PortadaLineaComarcalComponent);
    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelector('.lc')).toBeNull();
    http.expectOne(url).flush(sitioConSedes(6));
  });

  describe('seis sedes', () => {
    it('portada: rótulo, titular y frase del boceto con los datos; botón «Busca tu pueblo» y «Ver tarifas»', async () => {
      const raiz = await abrir(sitioConSedes(6));
      expect(textos(raiz, '.portada-texto .rotulo')).toEqual(['Escuela de taekwondo · 6 sedes']);
      expect(textos(raiz, 'h1.titular')).toEqual(['Taekwondo en seis pueblos']);
      expect(textos(raiz, '.entrada')).toEqual([
        'Grupos por edad desde los 4 años, en el pabellón o el colegio de cada pueblo. Busca el tuyo y preinscríbete.',
      ]);
      expect(textos(raiz, '.acciones .boton')).toEqual(['Busca tu pueblo']);
      expect(textos(raiz, '.acciones .enlace-flecha')).toEqual(['Ver tarifas']);
    });

    it('W12c: el rótulo por partes y el tipo de cada cifra, para los candados del editor', async () => {
      const raiz = await abrir(sitioConSedes(6));
      expect(textos(raiz, '.portada-texto .rotulo-disciplina')).toEqual(['Escuela de taekwondo']);
      expect(textos(raiz, '.portada-texto .rotulo-sedes')).toEqual(['6 sedes']);
      const tipos = Array.from(raiz.querySelectorAll<HTMLElement>('.datos .dato')).map((d) => d.dataset['dato']);
      expect(tipos.length).toBeGreaterThan(0);
      expect(tipos.every((t) => ['sedes', 'edad', 'mensualidad', 'grupos'].includes(t ?? ''))).toBeTrue();
      expect(tipos[0]).toBe('sedes');
    });

    it('línea: seis paradas con su próxima clase; ninguna abierta en móvil; al pulsar se abre y se recuerda', async () => {
      const raiz = await abrir(sitioConSedes(6));
      const paradas = Array.from(raiz.querySelectorAll<HTMLButtonElement>('button.parada-boton'));
      expect(paradas.length).toBe(6);
      expect(textos(raiz, '.parada-nombre')).toEqual(['Herrera', 'Estepa', 'Casariche', 'Lora de Estepa', 'Roda de Andalucía', 'Mollina']);
      expect(textos(raiz, '.parada-cuando')[0]).toBe('HOY17:00');
      expect(raiz.querySelector('.red-pista')).not.toBeNull();
      const escritorio = window.matchMedia('(min-width: 900px)').matches;
      expect(raiz.querySelectorAll('.horario.abierto').length).toBe(escritorio ? 1 : 0);

      paradas[2].click();
      harness.detectChanges();
      expect(paradas[2].getAttribute('aria-expanded')).toBe('true');
      expect(raiz.querySelector('#horario-casariche')!.classList).toContain('abierto');
      expect(raiz.querySelectorAll('.horario.abierto').length).toBe(1);
      expect(localStorage.getItem(CLAVE_SEDE_RECORDADA)).toBe('casariche');

      paradas[2].click();
      harness.detectChanges();
      expect(raiz.querySelectorAll('.horario.abierto').length).toBe(0);
    });

    it('abre la sede recordada', async () => {
      localStorage.setItem(CLAVE_SEDE_RECORDADA, 'mollina');
      const raiz = await abrir(sitioConSedes(6));
      expect(raiz.querySelector('#parada-mollina')!.getAttribute('aria-expanded')).toBe('true');
      expect(raiz.querySelectorAll('.horario.abierto').length).toBe(1);
    });

    it('presentación y cifras; tarifa «Igual en todas las sedes»; contacto con las seis sedes', async () => {
      const raiz = await abrir(sitioConSedes(6));
      expect(textos(raiz, '#presentacion .rotulo')).toEqual(['02 · El club']);
      expect(textos(raiz, '#presentacion-titulo')).toEqual(['Clases cerca de casa']);
      expect(textos(raiz, '#presentacion .cuerpo p')[0]).toContain('Damos clase en seis pueblos de la comarca');
      expect(textos(raiz, '.dato')).toEqual(['6sedes', '4años, edad de inicio', '25 €al mes', '3grupos por sede']);
      expect(textos(raiz, '.tarifa-importe')).toEqual(['25 €']);
      expect(textos(raiz, '.tarifa-igual')).toEqual(['Igual en todas las sedes']);
      expect(textos(raiz, '.tarifa-incluye li')).toEqual(['Mensualidad por alumno', 'Licencia y exámenes aparte, se informan en la sede']);
      expect(textos(raiz, '.ruta-nombre').length).toBe(6);
      expect(raiz.querySelector<HTMLAnchorElement>('a.ruta-nombre')!.getAttribute('href')).toBe('/sedes/herrera');
      expect(textos(raiz, '.contacto-datos dd')).toEqual(['info@example.com', '600 000 000']);
      expect(raiz.querySelector<HTMLAnchorElement>('.contacto-datos a.cifras')!.getAttribute('href')).toBe('tel:+34600000000');
    });

    it('numeración y orden del boceto sin eventos ni profesores ni galería (no se pintan)', async () => {
      const raiz = await abrir(sitioConSedes(6));
      expect(raiz.querySelector('#eventos')).toBeNull();
      expect(raiz.querySelector('#profesores')).toBeNull();
      expect(raiz.querySelector('#galeria')).toBeNull();
      expect(Array.from(raiz.querySelectorAll('main > section')).map((s) => s.id)).toEqual([
        'portada',
        'presentacion',
        'disciplinas',
        'tarifas',
        'contacto',
      ]);
      expect(textos(raiz, '#linea-titulo')).toEqual(['01 · Horarios']);
      expect(textos(raiz, '#disciplinas .rotulo')).toEqual(['03 · Disciplinas']);
      expect(textos(raiz, '#tarifas-titulo')).toEqual(['04 · Tarifas']);
      expect(textos(raiz, '.contacto-principal .rotulo')).toEqual(['05 · Contacto']);
      // El menú no enlaza a una sección que no está.
      expect(textos(raiz, '.nav-lista a')).toEqual(['Horarios', 'Sedes', 'Tarifas', 'Contacto']);
    });

    const tarifaSede = { tarifaId: 1, sedeId: 2, importe: 30, importeAdulto: null, importeMenor: null, vigenteDesde: '2027-01-01' };

    it('una tarifa de sede futura deja «Igual en todas las sedes»', async () => {
      const raiz = await abrir(sitioConSedes(6, { tarifasSede: [tarifaSede] }));
      expect(textos(raiz, '.tarifa-igual')).toEqual(['Igual en todas las sedes']);
    });

    it('una tarifa distinta hoy en una sede quita «Igual en todas las sedes»', async () => {
      const raiz = await abrir(sitioConSedes(6, { tarifasSede: [{ ...tarifaSede, vigenteDesde: '2026-09-01' }] }));
      expect(raiz.querySelector('.tarifa-igual')).toBeNull();
      expect(textos(raiz, '.tarifa-importe')).toEqual(['25 €']);
    });
  });

  describe('una sede', () => {
    it('parada fija y su horario abierto, sin pista; textos de una sede', async () => {
      const raiz = await abrir(sitioConSedes(1));
      expect(raiz.querySelector('button.parada-boton')).toBeNull();
      expect(raiz.querySelector('.parada-fija#parada-estepa')).not.toBeNull();
      expect(raiz.querySelector('#horario-estepa')!.classList).toContain('abierto');
      expect(raiz.querySelector('.red--una')).not.toBeNull();
      expect(raiz.querySelector('.paradas--una')).not.toBeNull();
      expect(raiz.querySelector('.red-pista')).toBeNull();
      expect(textos(raiz, '.portada-texto .rotulo')).toEqual(['Escuela de taekwondo · 1 sede']);
      expect(textos(raiz, 'h1.titular')).toEqual(['Taekwondo en Estepa']);
      expect(textos(raiz, '.entrada')).toEqual(['Grupos por edad desde los 4 años, en Estepa. Mira el horario, elige grupo y preinscríbete.']);
      expect(textos(raiz, '.acciones .boton')).toEqual(['Ver horarios']);
      expect(textos(raiz, '.tarifa-igual')).toEqual(['Para todos los grupos']);
      expect(textos(raiz, '.dato')[0]).toBe('1sede');
      expect(textos(raiz, '#presentacion .cuerpo p')[0]).toContain('Damos clase en Estepa, en el pabellón');
    });

    it('panel de la sede: lugar, dirección, ver la sede, cómo llegar y salidas por hora', async () => {
      const raiz = await abrir(sitioConSedes(1));
      expect(textos(raiz, '.tablero-lugar')).toEqual(['Pabellón municipal C/ del Deporte, 2, Estepa']);
      const enlaces = Array.from(raiz.querySelectorAll<HTMLAnchorElement>('.tablero-enlaces a'));
      expect(enlaces[0].getAttribute('href')).toBe('/sedes/estepa');
      expect(enlaces[1].getAttribute('href')).toContain('https://www.google.com/maps/search/?api=1&query=');
      expect(enlaces[1].getAttribute('target')).toBe('_blank');
      expect(textos(raiz, '.salida .grupo-nombre')).toEqual(['Peques', 'Infantil', 'Jóvenes y adultos']);
      expect(textos(raiz, '.salida .grupo-edades')).toEqual(['4 a 6 años', '7 a 11 años', 'Desde 12 años']);
      expect(textos(raiz, '.salida .hora-ini')).toEqual(['17:00', '18:00', '19:30']);
      expect(textos(raiz, '.salida:first-child .dia--si')).toEqual(['L', 'X']);
      expect(textos(raiz, '.salida:first-child .dias-p .oculto')).toEqual(['lunes y miércoles']);
    });
  });

  it('plazas (§4.3): 3, 2, 1, 0 y lista de espera, con su forma y su acción', async () => {
    const sede = sedeDePrueba(1, 'Estepa', {
      grupos: [
        grupoDePrueba('Tres', [turnoDePrueba('Lunes', '16:00', '17:00', PLAZAS.quedan(3))]),
        grupoDePrueba('Dos', [turnoDePrueba('Lunes', '17:00', '18:00', PLAZAS.quedan(2))]),
        grupoDePrueba('Una', [turnoDePrueba('Lunes', '18:00', '19:00', PLAZAS.quedan(1))]),
        grupoDePrueba('Cero', [turnoDePrueba('Lunes', '19:00', '20:00', PLAZAS.lleno)]),
        grupoDePrueba('Espera', [turnoDePrueba('Lunes', '20:00', '21:00', PLAZAS.espera)]),
        grupoDePrueba('Mezcla', [turnoDePrueba('Martes', '21:00', '22:00', PLAZAS.quedan(5)), turnoDePrueba('Jueves', '21:00', '22:00', PLAZAS.quedan(0))]),
      ],
    });
    const raiz = await abrir(sitioConSedes(1, { sedes: [sede] }));
    expect(textos(raiz, '.plazas')).toEqual(['Quedan 3 plazas', 'Quedan 2 plazas', 'Queda 1 plaza', 'Lleno', 'Lista de espera', 'Lleno']);
    expect(Array.from(raiz.querySelectorAll('.plazas')).map((p) => p.className)).toEqual([
      'plazas plazas--quedan',
      'plazas plazas--quedan',
      'plazas plazas--quedan',
      'plazas plazas--lleno',
      'plazas plazas--espera',
      'plazas plazas--lleno',
    ]);
    const acciones = Array.from(raiz.querySelectorAll<HTMLAnchorElement>('.salida-accion a'));
    expect(acciones.map((a) => a.textContent!.trim())).toEqual([
      'Preinscribirme',
      'Preinscribirme',
      'Preinscribirme',
      'Apuntarme a la lista de espera',
      'Apuntarme a la lista de espera',
      'Apuntarme a la lista de espera',
    ]);
    expect(acciones.map((a) => a.classList.contains('boton--secundario'))).toEqual([false, false, false, true, true, true]);
    const grupoTres = sede.grupos[0].id;
    expect(acciones[0].getAttribute('href')).toBe(`/preinscripcion?sede=estepa&grupo=${grupoTres}`);
    expect(acciones[0].getAttribute('aria-label')).toBe('Preinscribirme: Tres, 4 a 6 años, Estepa');
  });

  it('grupo que oculta sus plazas: con plaza no pinta cuántas quedan; lleno y lista de espera, igual', async () => {
    const sede = sedeDePrueba(1, 'Estepa', {
      grupos: [
        grupoDePrueba('Oculta', [turnoDePrueba('Lunes', '16:00', '17:00', PLAZAS.sinCifra)]),
        grupoDePrueba('Cero', [turnoDePrueba('Lunes', '19:00', '20:00', PLAZAS.lleno)]),
        grupoDePrueba('Espera', [turnoDePrueba('Lunes', '20:00', '21:00', PLAZAS.espera)]),
      ],
    });
    const raiz = await abrir(sitioConSedes(1, { sedes: [sede] }));
    expect(textos(raiz, '.plazas')).toEqual(['Lleno', 'Lista de espera']);
    expect(raiz.querySelector('.plazas--quedan')).toBeNull();
    const acciones = Array.from(raiz.querySelectorAll<HTMLAnchorElement>('.salida-accion a'));
    expect(acciones.map((a) => a.textContent!.trim())).toEqual([
      'Preinscribirme',
      'Apuntarme a la lista de espera',
      'Apuntarme a la lista de espera',
    ]);
  });

  it('textos de horarios propios de la escuela (lleno, espera, botones)', async () => {
    const sede = sedeDePrueba(1, 'Estepa', {
      grupos: [grupoDePrueba('Cero', [turnoDePrueba('Lunes', '19:00', '20:00', PLAZAS.lleno)])],
    });
    const raiz = await abrir(
      sitioConSedes(1, {
        sedes: [sede],
        bloques: [bloque('horarios.lleno', 'Completo'), bloque('horarios.boton_espera', 'Lista de espera, por favor')],
      }),
    );
    expect(textos(raiz, '.plazas')).toEqual(['Completo']);
    expect(textos(raiz, '.salida-accion a')).toEqual(['Lista de espera, por favor']);
  });

  describe('bloques (§9 n.º 4 y 11)', () => {
    it('W12e: con `?editor=1` pero sin la vista previa de la gestión (visitante), no pinta ocultas ni vacías ni la capa', async () => {
      const cab = (clave: string, orden: number, oculto = false): BloqueWeb => ({ clave, texto: null, imagenUrl: null, orden, oculto });
      const raiz = await abrir(
        sitioConSedes(6, { vistaPrevia: false, bloques: [cab('presentacion', 0, true), cab('galeria', 1), cab('texto_foto.1', 2)] }),
        '/?vista-previa=abc&editor=1',
      );
      expect(TestBed.inject(EditorWebService).enEditor()).toBeFalse();
      expect(raiz.querySelector('#presentacion')).toBeNull();
      expect(raiz.querySelector('#galeria')).toBeNull();
      expect(raiz.querySelector('#texto-foto-1')).toBeNull();
      expect(document.querySelector('[data-bloque-id], [data-accion]')).toBeNull();
    });

    it('los que faltan llevan el texto del boceto; los propios mandan', async () => {
      const raiz = await abrir(
        sitioConSedes(6, {
          bloques: [
            bloque('portada.titular', 'Taekwondo en la Sierra Sur'),
            bloque('presentacion.titulo', 'Un club, seis pueblos'),
            bloque('menu.horarios', 'Clases'),
            bloque('cabecera.boton', 'Apúntate'),
          ],
        }),
      );
      expect(textos(raiz, 'h1.titular')).toEqual(['Taekwondo en la Sierra Sur']);
      expect(textos(raiz, '#presentacion-titulo')).toEqual(['Un club, seis pueblos']);
      expect(textos(raiz, '.nav-lista a')[0]).toBe('Clases');
      expect(textos(raiz, '.cabecera-cta')).toEqual(['Apúntate']);
      expect(textos(raiz, '#contacto-titulo')).toEqual(['¿Hablamos?']);
      expect(textos(raiz, '.pie-legal a')).toEqual(['Aviso legal', 'Privacidad', 'Cookies']);
    });

    it('un bloque vacío no se pinta', async () => {
      const raiz = await abrir(
        sitioConSedes(6, {
          bloques: [bloque('portada.frase', ''), bloque('contacto.titulo', '  '), bloque('tarifas.punto2', null), bloque('pie.cookies', '')],
        }),
      );
      expect(raiz.querySelector('.entrada')).toBeNull();
      expect(raiz.querySelector('#contacto-titulo')).toBeNull();
      expect(textos(raiz, '.tarifa-incluye li')).toEqual(['Mensualidad por alumno']);
      expect(textos(raiz, '.pie-legal a')).toEqual(['Aviso legal', 'Privacidad']);
    });

    it('la foto de portada usa `portada.alt` solo si su bloque no tiene texto (filas anteriores a W12a)', async () => {
      const conAlt = (texto: string) => [bloque('portada.foto', texto, 0, 'https://cdn/portada.jpg'), bloque('portada.alt', 'Descripción antigua')];
      const antigua = await abrir(sitioConSedes(6, { bloques: conAlt('') }));
      expect(antigua.querySelector('.portada-foto img')!.getAttribute('alt')).toBe('Descripción antigua');
    });

    it('las sedes del profesor salen como lista bajo el cargo; sin sedes, sin lista', async () => {
      const raiz = await abrir(
        sitioConSedes(3, {
          bloques: [
            bloque('profesor.1.nombre', 'Antonio Ruiz Carmona'),
            bloque('profesor.1.cargo', 'Cinturón negro 5.º dan'),
            bloque('profesor.1.sedes', '3,1,99'),
            bloque('profesor.2.nombre', 'Manuel Ortega Pozo'),
            bloque('profesor.3.nombre', 'Lucía Fernández'),
            bloque('profesor.3.sedes', '99'),
          ],
        }),
      );
      const tarjetas = Array.from(raiz.querySelectorAll('li.profe'));
      expect(tarjetas.length).toBe(3);
      const lista = tarjetas[0].querySelector('ul.mini-linea')!;
      expect(lista.getAttribute('aria-label')).toBe('Sedes donde da clase');
      expect(Array.from(lista.querySelectorAll('li')).map((li) => li.textContent!.trim())).toEqual(['Casariche', 'Herrera']);
      expect(Array.from(tarjetas[0].children).map((e) => e.className)).toContain('mini-linea');
      expect(tarjetas[0].querySelector('.profe-grado')!.nextElementSibling).toBe(lista);
      expect(tarjetas[1].querySelector('.mini-linea')).toBeNull();
      expect(tarjetas[2].querySelector('.mini-linea')).toBeNull();
    });

    it('la foto de portada con texto en su bloque ignora `portada.alt`', async () => {
      const raiz = await abrir(
        sitioConSedes(6, {
          bloques: [bloque('portada.foto', 'Descripción nueva', 0, 'https://cdn/portada.jpg'), bloque('portada.alt', 'Descripción antigua')],
        }),
      );
      expect(raiz.querySelector('.portada-foto img')!.getAttribute('alt')).toBe('Descripción nueva');
    });

    it('profesores, galería y foto de portada desde los bloques; sin foto, monograma', async () => {
      const raiz = await abrir(
        sitioConSedes(6, {
          bloques: [
            // La descripción de la foto es el texto de su bloque (W12b; `portada.alt` ya no existe).
            bloque('portada.foto', 'Niños en fila en el tatami', 0, 'https://cdn/portada.jpg'),
            bloque('portada.alt', 'No se lee'),
            bloque('profesor.1.nombre', 'Antonio Ruiz Carmona'),
            bloque('profesor.1.cargo', 'Cinturón negro 5.º dan'),
            bloque('profesor.1.foto', 'Retrato de un maestro con cinturón negro', 0, 'https://cdn/antonio.jpg'),
            bloque('profesor.2.nombre', 'Manuel Ortega Pozo'),
            bloque('galeria.1', 'Clase', 0, 'https://cdn/g1.jpg'),
            bloque('galeria.2', 'Patada', 0, 'https://cdn/g2.jpg'),
          ],
        }),
      );
      const foto = raiz.querySelector<HTMLImageElement>('.portada-foto img')!;
      expect(foto.getAttribute('src')).toBe('https://cdn/portada.jpg');
      expect(foto.getAttribute('alt')).toBe('Niños en fila en el tatami');
      expect(raiz.querySelector('.profe-foto img')!.getAttribute('alt')).toBe('Retrato de un maestro con cinturón negro');
      expect(Array.from(raiz.querySelectorAll('.galeria img')).map((i) => i.getAttribute('alt'))).toEqual(['Clase', 'Patada']);
      expect(textos(raiz, '.profe-nombre')).toEqual(['Antonio Ruiz Carmona', 'Manuel Ortega Pozo']);
      expect(textos(raiz, '.profe-grado')).toEqual(['Cinturón negro 5.º dan']);
      expect(textos(raiz, '.monograma')).toEqual(['MO']);
      // W12f-2b: la web no lleva nada del editor (ni el número de la tarjeta) y la etiqueta del monograma es la de antes.
      expect(raiz.querySelector('.monograma')!.getAttribute('aria-label')).toBe('Sin foto: iniciales de Manuel Ortega Pozo');
      expect(raiz.querySelectorAll('li.profe').length).toBe(2);
      expect(raiz.querySelector('[data-ed-profesor]')).toBeNull();
      expect(Array.from(raiz.querySelectorAll('li.profe')).map((li) => li.getAttributeNames().join(','))).toEqual(['class', 'class']);
      expect(textos(raiz, '.galeria-n')).toEqual(['01', '02']);
      expect(raiz.querySelector('.galeria li')!.className).toBe('g-grande');
      expect(textos(raiz, '#profesores .rotulo')).toEqual(['04 · Profesores']);
      expect(textos(raiz, '#galeria-titulo')).toEqual(['05 · Galería']);
    });

    it('orden: las movibles cambian entre sí por `orden`; las fijas siguen en su sitio', async () => {
      const raiz = await abrir(
        sitioConSedes(6, {
          bloques: [
            bloque('galeria.1', 'Clase', 1, 'https://cdn/g1.jpg'),
            bloque('profesor.1.nombre', 'Antonio Ruiz', 2),
            bloque('presentacion.texto', 'Texto propio.', 3),
          ],
        }),
      );
      expect(Array.from(raiz.querySelectorAll('main > section')).map((s) => s.id)).toEqual([
        'portada',
        'galeria',
        'disciplinas',
        'profesores',
        'presentacion',
        'tarifas',
        'contacto',
      ]);
      expect(textos(raiz, '#presentacion .cuerpo p')).toEqual(['Texto propio.']);
    });
  });

  describe('modelo del editor (W12b)', () => {
    const cabecera = (clave: string, orden: number, oculto = false): BloqueWeb => ({ clave, texto: null, imagenUrl: null, orden, oculto });
    const ids = (raiz: HTMLElement) => Array.from(raiz.querySelectorAll('main > section')).map((s) => s.id);
    const conProfesYGaleria = [
      bloque('profesor.1.nombre', 'Antonio Ruiz'),
      bloque('galeria.1', 'Clase', 0, 'https://cdn/g1.jpg'),
    ];

    it('una sección oculta no sale y no gasta número; las fijas no se ocultan', async () => {
      const raiz = await abrir(
        sitioConSedes(6, {
          bloques: [
            ...conProfesYGaleria,
            cabecera('presentacion', 0, true),
            cabecera('disciplinas', 1, true),
            cabecera('profesores', 2),
            cabecera('galeria', 3),
            cabecera('tarifas', 4),
          ],
        }),
      );
      expect(ids(raiz)).toEqual(['portada', 'disciplinas', 'profesores', 'galeria', 'tarifas', 'contacto']);
      expect(textos(raiz, '#disciplinas .rotulo')).toEqual(['02 · Disciplinas']);
      expect(textos(raiz, '#profesores .rotulo')).toEqual(['03 · Profesores']);
    });

    it('una sección vacía no sale: presentación sin texto ni foto, texto con foto sin nada', async () => {
      const raiz = await abrir(
        sitioConSedes(6, {
          bloques: [cabecera('presentacion', 0), bloque('presentacion.texto', ''), cabecera('texto_foto.1', 1), bloque('texto_foto.1.titulo', '')],
        }),
      );
      expect(ids(raiz)).toEqual(['portada', 'disciplinas', 'tarifas', 'contacto']);
    });

    it('orden por las cabeceras: las movibles saltan sobre las fijas, que conservan su orden relativo', async () => {
      const raiz = await abrir(
        sitioConSedes(6, {
          bloques: [
            ...conProfesYGaleria,
            cabecera('galeria', 0),
            cabecera('disciplinas', 1),
            cabecera('presentacion', 2),
            cabecera('eventos', 3),
            cabecera('tarifas', 4),
            cabecera('profesores', 5),
          ],
        }),
      );
      // Galería antes de Disciplinas y Profesores detrás de Tarifas; Eventos, sin eventos, no sale.
      expect(ids(raiz)).toEqual(['portada', 'galeria', 'disciplinas', 'presentacion', 'tarifas', 'profesores', 'contacto']);
      expect(textos(raiz, '#galeria-titulo')).toEqual(['02 · Galería']);
      expect(textos(raiz, '.contacto-principal .rotulo')).toEqual(['07 · Contacto']);
      // Fondo alterno del boceto: entre las que salen, sin tarifas, una sí y otra no desde la segunda.
      expect(Array.from(raiz.querySelectorAll('main > section.seccion--anden')).map((s) => s.id)).toEqual(['disciplinas', 'profesores']);
    });

    it('sin cabeceras, el fondo es el de siempre con todas las secciones', async () => {
      const raiz = await abrir(
        sitioConSedes(6, {
          bloques: conProfesYGaleria,
          proximosEventos: [evento(1, 'Examen', '2026-11-14')],
        }),
      );
      expect(ids(raiz)).toEqual(['portada', 'presentacion', 'disciplinas', 'profesores', 'galeria', 'eventos', 'tarifas', 'contacto']);
      expect(Array.from(raiz.querySelectorAll('main > section.seccion--anden')).map((s) => s.id)).toEqual(['disciplinas', 'galeria', 'contacto']);
    });

    it('sin cabeceras y con secciones ausentes, el fondo sigue siendo el fijo de antes', async () => {
      // Sin presentación, profesores ni galería: disciplinas y contacto con andén, eventos sin él.
      const raiz = await abrir(
        sitioConSedes(6, {
          bloques: [bloque('presentacion.texto', '')],
          proximosEventos: [evento(1, 'Examen', '2026-11-14')],
        }),
      );
      expect(ids(raiz)).toEqual(['portada', 'disciplinas', 'eventos', 'tarifas', 'contacto']);
      expect(Array.from(raiz.querySelectorAll('main > section.seccion--anden')).map((x) => x.id)).toEqual(['disciplinas', 'contacto']);
    });

    it('sin cabeceras, sin galería ni eventos: contacto con andén', async () => {
      const raiz = await abrir(sitioConSedes(6, { bloques: [bloque('presentacion.texto', '')] }));
      expect(ids(raiz)).toEqual(['portada', 'disciplinas', 'tarifas', 'contacto']);
      expect(Array.from(raiz.querySelectorAll('main > section.seccion--anden')).map((x) => x.id)).toEqual(['disciplinas', 'contacto']);
    });

    it('ocultar profesores, galería, sedes y un texto con foto: no salen y no gastan número', async () => {
      const sitio = sitioConSedes(3, {
        bloques: [
          ...conProfesYGaleria,
          cabecera('profesores', 0, true),
          cabecera('galeria', 1, true),
          cabecera('sedes', 2, true),
          cabecera('texto_foto.1', 3, true),
          bloque('texto_foto.1.titulo', 'Oculto'),
        ],
      });
      sitio.sedes[0] = { ...sitio.sedes[0], fotoUrl: 'https://cdn/herrera.jpg' };
      const raiz = await abrir(sitio);
      expect(ids(raiz)).toEqual(['portada', 'presentacion', 'disciplinas', 'tarifas', 'contacto']);
      expect(textos(raiz, '#disciplinas .rotulo')).toEqual(['03 · Disciplinas']);
    });

    it('texto con foto: el 10 (dos dígitos) se pinta con su ancla', async () => {
      const raiz = await abrir(
        sitioConSedes(6, { bloques: [cabecera('texto_foto.10', 0), bloque('texto_foto.10.titulo', 'Diez')] }),
      );
      expect(ids(raiz)).toContain('texto-foto-10');
      expect(textos(raiz, '#texto-foto-10 h2')).toEqual(['Diez']);
    });

    it('texto con foto: ninguno', async () => {
      const raiz = await abrir(sitioConSedes(6, { bloques: [cabecera('presentacion', 0)] }));
      expect(raiz.querySelector('.tf')).toBeNull();
    });

    it('texto con foto: uno, con rótulo, título, párrafos y foto con su descripción', async () => {
      const raiz = await abrir(
        sitioConSedes(6, {
          bloques: [
            cabecera('texto_foto.1', 0),
            bloque('texto_foto.1.rotulo', 'Primer día'),
            bloque('texto_foto.1.titulo', 'Qué traer el primer día'),
            bloque('texto_foto.1.texto', 'Ropa cómoda.\n\nUna botella de agua.'),
            bloque('texto_foto.1.foto', 'Cinturón blanco anudado sobre un dobok', 0, 'https://cdn/tf1.jpg'),
          ],
        }),
      );
      const seccion = raiz.querySelector<HTMLElement>('#texto-foto-1')!;
      expect(ids(raiz)).toEqual(['portada', 'presentacion', 'texto-foto-1', 'disciplinas', 'tarifas', 'contacto']);
      expect(textos(seccion, '.rotulo')).toEqual(['03 · Primer día']);
      expect(textos(seccion, 'h2')).toEqual(['Qué traer el primer día']);
      expect(seccion.getAttribute('aria-labelledby')).toBe('texto-foto-1-titulo');
      expect(textos(seccion, '.cuerpo p')).toEqual(['Ropa cómoda.', 'Una botella de agua.']);
      expect(seccion.querySelector('.tf-foto img')!.getAttribute('alt')).toBe('Cinturón blanco anudado sobre un dobok');
      expect(seccion.querySelector('.datos')).toBeNull();
    });

    it('texto con foto: tres, cada uno en su puesto; sin rótulo, solo el número; sin foto, sin figura', async () => {
      const raiz = await abrir(
        sitioConSedes(6, {
          bloques: [
            cabecera('presentacion', 0),
            cabecera('texto_foto.2', 1),
            bloque('texto_foto.2.titulo', 'Dos'),
            cabecera('disciplinas', 2),
            cabecera('texto_foto.1', 3),
            bloque('texto_foto.1.titulo', 'Uno'),
            cabecera('eventos', 4),
            cabecera('tarifas', 5),
            cabecera('texto_foto.3', 6),
            bloque('texto_foto.3.texto', 'Solo texto.'),
          ],
        }),
      );
      expect(ids(raiz)).toEqual(['portada', 'presentacion', 'texto-foto-2', 'disciplinas', 'texto-foto-1', 'tarifas', 'texto-foto-3', 'contacto']);
      expect(textos(raiz, '.tf .rotulo')).toEqual(['03', '05', '07']);
      expect(raiz.querySelectorAll('.tf-foto').length).toBe(0);
      expect(raiz.querySelector('#texto-foto-3')!.getAttribute('aria-labelledby')).toBeNull();
    });

    it('fotos de las sedes: la foto 1 de cada sede con su descripción o la del tema', async () => {
      const sitio = sitioConSedes(3);
      sitio.sedes[0] = { ...sitio.sedes[0], fotoUrl: 'https://cdn/herrera.jpg', fotoAlt: 'Pabellón deportivo de Herrera' };
      sitio.sedes[1] = { ...sitio.sedes[1], fotoUrl: 'https://cdn/estepa.jpg', fotoAlt: '  ' };
      sitio.sedes[2] = { ...sitio.sedes[2], slug: null };
      sitio.bloques = [cabecera('sedes', 0), cabecera('presentacion', 1), bloque('sedes.titulo', 'Un tatami en cada pueblo')];
      const raiz = await abrir(sitio);
      const seccion = raiz.querySelector<HTMLElement>('#fotos-sedes')!;
      expect(ids(raiz)[1]).toBe('fotos-sedes');
      expect(textos(seccion, '.rotulo')).toEqual(['02 · Las sedes']);
      expect(textos(seccion, '.fs-nombre')).toEqual(['Herrera', 'Estepa', 'Casariche']);
      expect(Array.from(seccion.querySelectorAll('.fs-foto img')).map((i) => i.getAttribute('alt'))).toEqual([
        'Pabellón deportivo de Herrera',
        'Foto de la sede de Estepa',
      ]);
      expect(Array.from(seccion.querySelectorAll<HTMLAnchorElement>('.fs-parada a')).map((a) => a.getAttribute('href'))).toEqual([
        '/sedes/herrera',
        '/sedes/estepa',
      ]);
    });

    it('fotos de las sedes: sin ninguna foto 1, no sale', async () => {
      const sinFotos = await abrir(sitioConSedes(3, { bloques: [cabecera('sedes', 0)] }));
      expect(sinFotos.querySelector('#fotos-sedes')).toBeNull();
    });

    it('fotos de las sedes: sin su cabecera (no añadida), no sale aunque las sedes tengan foto', async () => {
      const sitio = sitioConSedes(2);
      sitio.sedes[0] = { ...sitio.sedes[0], fotoUrl: 'https://cdn/herrera.jpg' };
      const raiz = await abrir(sitio);
      expect(raiz.querySelector('#fotos-sedes')).toBeNull();
    });

    it('rótulos y textos de las secciones desde sus claves; sin bloque, los del tema', async () => {
      const raiz = await abrir(
        sitioConSedes(6, {
          bloques: [
            bloque('presentacion.rotulo', 'Nosotros'),
            bloque('contacto.rotulo', ''),
            bloque('tarifas.al_mes', 'mensuales'),
            bloque('tarifas.igual', 'La misma en todas'),
            bloque('portada.enlace_tarifas', 'Cuánto cuesta'),
          ],
        }),
      );
      expect(textos(raiz, '#presentacion .rotulo')).toEqual(['02 · Nosotros']);
      expect(textos(raiz, '.contacto-principal .rotulo')).toEqual(['05']);
      expect(textos(raiz, '.tarifa-mes')).toEqual(['mensuales']);
      expect(textos(raiz, '.dato-etiqueta')).toContain('mensuales');
      expect(textos(raiz, '.tarifa-igual')).toEqual(['La misma en todas']);
      expect(textos(raiz, '.acciones .enlace-flecha')).toEqual(['Cuánto cuesta']);
      expect(textos(raiz, '#disciplinas .rotulo')).toEqual(['03 · Disciplinas']);
    });
  });

  it('eventos: los 3 próximos con fecha, día de la semana, lugar y hora si los hay', async () => {
    const raiz = await abrir(
      sitioConSedes(6, {
        proximosEventos: [
          evento(1, 'Examen de cinturones', '2026-11-14', { lugar: 'Pabellón cubierto municipal', sedeNombre: 'Estepa', hora: '10:00' }),
          evento(2, 'Torneo comarcal infantil', '2026-11-29'),
          evento(3, 'Exhibición de Navidad', '2026-12-12', { hora: '18:00' }),
          evento(4, 'Cuarto', '2026-12-20'),
        ],
      }),
    );
    expect(textos(raiz, '.evento-titulo')).toEqual(['Examen de cinturones', 'Torneo comarcal infantil', 'Exhibición de Navidad']);
    expect(textos(raiz, '.evento-dia')).toEqual(['14 nov', '29 nov', '12 dic']);
    expect(textos(raiz, '.evento-semana')).toEqual(['sábado', 'domingo', 'sábado']);
    expect(textos(raiz, '.evento-lugar')).toEqual(['Pabellón cubierto municipal, Estepa · 10:00', '18:00']);
    expect(raiz.querySelector('.evento a')!.getAttribute('href')).toBe('/eventos/1');
    expect(textos(raiz, '.nav-lista a')).toContain('Eventos');
  });

  it('marco: color de la escuela con contraste AA e iniciales sin logo', async () => {
    const raiz = await abrir(sitioConSedes(6, { escuela: { nombre: 'Taekwondo Sierra Sur', colorPrimario: '#F2C230', logoVersion: null } }));
    const lc = raiz.querySelector<HTMLElement>('.lc')!;
    const c = derivarColores('#F2C230');
    expect(lc.style.getPropertyValue('--boton-fondo')).toBe(c.botonFondo);
    expect(lc.style.getPropertyValue('--boton-tinta')).toBe(c.botonTinta);
    expect(lc.style.getPropertyValue('--escuela-trazo')).toBe(c.trazo);
    expect(textos(raiz, '.logo')).toEqual(['TSS']);
    expect(textos(raiz, '.marca-nombre span')).toEqual(['Taekwondo', 'Sierra Sur']);
    expect(textos(raiz, '.pie-fila p')[0]).toBe('© 2026 Taekwondo Sierra Sur');
  });

  it('marco: con logo, la imagen de la API', async () => {
    const raiz = await abrir(sitioConSedes(6));
    expect(raiz.querySelector('.logo img')!.getAttribute('src')).toBe(`${environment.apiUrl}/publico/escuela/logo?v=42`);
    expect(raiz.querySelector('.logo img')!.getAttribute('alt')).toBe('Logo de Taekwondo Sierra Sur');
  });

  it('menú en móvil: abre, cambia el texto, bloquea el fondo y Escape lo cierra con el foco en el botón', async () => {
    const raiz = await abrir(sitioConSedes(6));
    const boton = raiz.querySelector<HTMLButtonElement>('.menu-boton')!;
    boton.click();
    harness.detectChanges();
    expect(boton.getAttribute('aria-expanded')).toBe('true');
    expect(boton.textContent!.trim()).toBe('Cerrar');
    expect(raiz.querySelector('.nav')!.classList).toContain('abierta');
    expect(document.body.classList).toContain('lc-menu-abierto');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    harness.detectChanges();
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    expect(document.body.classList).not.toContain('lc-menu-abierto');
    expect(document.activeElement).toBe(boton);
  });

  it('SEO de la portada (canonical en la raíz y título de la escuela)', async () => {
    await abrir(sitioConSedes(6));
    expect(document.title).toBe('Taekwondo Sierra Sur');
    const canonical = document.head.querySelector('link[rel="canonical"][data-web-plantilla]')!.getAttribute('href');
    expect(canonical).toBe(`${location.origin}/`);
    const datos = Array.from(document.head.querySelectorAll('script[type="application/ld+json"][data-web-plantilla]'));
    expect(datos.length).toBe(6);
  });

  it('ancla en la URL (/#contacto): se lleva la sección a la vista al tener datos', async () => {
    const llevar = spyOn(Element.prototype, 'scrollIntoView');
    const raiz = await abrir(sitioConSedes(6), '/#contacto');
    await harness.fixture.whenStable();
    expect(llevar).toHaveBeenCalled();
    expect(llevar.calls.mostRecent().object as unknown).toBe(raiz.querySelector('#contacto'));
  });

  it('web sin publicar (404 de la API): «Web aún no publicada» en la misma URL, sin el tema', async () => {
    const raiz = await abrir('no-publicada');
    await harness.fixture.whenStable();
    http
      .expectOne(`${environment.apiUrl}/publico/escuela`)
      .flush({ nombre: 'Taekwondo Sierra Sur', logo: 'NINGUNO', logoVersion: null, tema: null });
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/');
    expect(raiz.querySelector('.lc')).toBeNull();
    expect(raiz.querySelector('app-web-sin-publicar h1')?.textContent).toBe('Esta web todavía no está publicada');
    expect(raiz.querySelector('app-web-sin-publicar a.sp-entrar')?.getAttribute('href')).toBe('/login');
  });

  it('error de la API: no pinta nada', async () => {
    const raiz = await abrir('error');
    expect(raiz.querySelector('.lc')).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/');
  });
});
