import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../core/http-context';
import { CatalogoService } from '../../../features/catalogo/catalogo.service';
import { PermisosSesionService } from '../../../servicios/authentication/permisos-sesion.service';
import { AvisosService } from '../../avisos/avisos.service';
import { pintarCapas, ponerTokensDePrueba } from '../../capas/tokens-prueba';
import { EstilosPanelService } from '../../estilos-panel.service';
import { ConfiguracionPanelComponent } from './configuracion.component';

const API = environment.apiUrl;
const LIMITE = `${API}/turnos/limite`;
const GUARDAR_LIMITE = `${API}/admin/configuracion/limite-turno`;
const DEPORTES_URL = `${API}/admin/configuracion/deportes`;

function grado(id: number, nombre: string, extra: object = {}): object {
  return {
    id, codigo: nombre.replace(/\W+/g, '_'), nombre, orden: id, color1: '#FFFFFF', color2: null, aplicaA: 'TODOS',
    mesesMinimosMenor: 2, mesesMinimosAdulto: 3, federacionMenor: 2, federacionAdulto: 3, ...extra,
  };
}

/** Estado 11: Taekwondo (con rayas, un mes distinto de la federación) y Kick boxing (sin rayas). */
const DEPORTES = [
  {
    codigo: 'TAEKWONDO', deporte: 'Taekwondo', nombreVisible: 'Taekwondo', tieneGrados: true, rallasActivas: true,
    grados: [
      grado(1, 'BLANCO'),
      grado(2, 'BLANCO-AMARILLO', { aplicaA: 'MENORES', mesesMinimosAdulto: null, federacionAdulto: null }),
      grado(3, 'AMARILLO', { mesesMinimosMenor: 4, federacionMenor: 3 }),
      grado(4, 'NEGRO 4º DAN', { aplicaA: 'ADULTOS', mesesMinimosMenor: null, federacionMenor: null, mesesMinimosAdulto: 60, federacionAdulto: 60 }),
    ],
  },
  { codigo: 'KICKBOXING', deporte: 'Kickboxing', nombreVisible: 'Kick boxing', tieneGrados: true, rallasActivas: false, grados: [grado(11, 'BLANCO')] },
  { codigo: 'PILATES', deporte: 'Pilates', nombreVisible: 'Pilates', tieneGrados: false, rallasActivas: false, grados: [] },
];

/** `matchMedia` de un navegador de `px` de ancho: las consultas de ancho de las capas y del componente. */
function consultaDeAncho(px: number): (q: string) => MediaQueryList {
  return (q: string) => {
    const max = /max-width:\s*([\d.]+)px/.exec(q);
    const min = /min-width:\s*([\d.]+)px/.exec(q);
    const matches = (!!max || !!min) && (!max || px <= Number(max[1])) && (!min || px >= Number(min[1]));
    return {
      matches, media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined,
      addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
    } as unknown as MediaQueryList;
  };
}

function simularAncho(px: number): void {
  spyOn(window, 'matchMedia').and.callFake(consultaDeAncho(px));
}
describe('ConfiguracionPanelComponent (8b-3k, Configuración del panel nuevo: P1 en móvil, P2 desde 768 px)', () => {
  let fixture: ComponentFixture<ConfiguracionPanelComponent>;
  let http: HttpTestingController;
  let quitarTokens: () => void;
  let recargarCatalogo: jasmine.Spy;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const texto = (n: Element | null | undefined): string => (n?.textContent ?? '').replace(/[\s  ]+/g, ' ').trim();
  const dialogo = (): HTMLDialogElement | null => document.querySelector<HTMLDialogElement>('dialog.pn-dialogo');
  const peticiones = (url: string, metodo = 'GET'): TestRequest[] => http.match((r) => r.method === metodo && r.url === url);
  const valores = (): string =>
    Array.from(el().querySelectorAll('.conf__valores > div')).map((d) => `${texto(d.querySelector('dt'))}: ${texto(d.querySelector('dd'))}`).join(' | ');

  function pintar(): void {
    pintarCapas();
    fixture.detectChanges();
  }

  async function esperar(): Promise<void> {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
    pintar();
  }

  function avisos(): { tipo: string; texto: string }[] {
    return Array.from(document.querySelectorAll<HTMLElement>('.pn-aviso')).map((a) => ({
      tipo: a.classList.contains('pn-aviso--error') ? 'error' : a.classList.contains('pn-aviso--info') ? 'info' : 'exito',
      texto: texto(a.querySelector('.pn-aviso__texto')),
    }));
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

  function crear(ancho: number): void {
    simularAncho(ancho);
    fixture = TestBed.createComponent(ConfiguracionPanelComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  }

  function cargar(ancho = 375, limite = 36, deportes: object = DEPORTES): void {
    crear(ancho);
    peticiones(LIMITE).forEach((r) => r.flush(limite));
    peticiones(DEPORTES_URL).forEach((r) => r.flush(deportes));
    fixture.detectChanges();
  }

  function elegirSeccion(clave: string): void {
    el().querySelector<HTMLButtonElement>(`#conf-tab-${clave}`)!.click();
    fixture.detectChanges();
  }

  function escribir(control: HTMLInputElement, valor: string): void {
    control.value = valor;
    control.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function marcar(c: HTMLInputElement): void {
    c.click();
    fixture.detectChanges();
  }

  async function confirmar(): Promise<void> {
    (dialogo()!.querySelector('.pn-dialogo__accion') as HTMLButtonElement).click();
    await esperar();
  }

  beforeEach(async () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 9, 23, 12, 0));
    quitarTokens = ponerTokensDePrueba();
    recargarCatalogo = jasmine.createSpy('recargar').and.returnValue(of({}));
    await TestBed.configureTestingModule({
      imports: [ConfiguracionPanelComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: PermisosSesionService, useValue: { tiene: () => false, obtener: () => of({}) } },
        { provide: EstilosPanelService, useValue: { cargar: () => Promise.resolve() } },
        { provide: CatalogoService, useValue: { recargar: recargarCatalogo } },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.inject(AvisosService).cerrarTodos();
    pintarCapas();
    document.querySelectorAll('pn-dialogo').forEach((e) => e.remove());
    quitarTokens();
    jasmine.clock().uninstall();
  });

  // ------------------------------------------------------------------ lecturas y distribuciones

  it('al entrar pide el límite y los deportes (sin la lectura de cuentas) con ERROR_HANDLED_LOCALLY', () => {
    crear(375);
    const [l] = peticiones(LIMITE);
    expect(l.request.urlWithParams).toBe(LIMITE);
    expect(l.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    l.flush(36);
    const [r] = peticiones(DEPORTES_URL);
    expect(r.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
    r.flush(DEPORTES);
    http.verify();
    expect(texto(el().querySelector('h1'))).toBe('Configuración');
  });

  it('a 375 (P1): los deportes y «Alumnos por turno» seguidos, sin índice; «Avisos legales y cookies» queda en el menú de la cuenta', () => {
    cargar(375);
    expect(el().querySelector('[role="tablist"]')).toBeNull();
    const secciones = Array.from(el().querySelectorAll('.conf__seccion:not(.conf-dep)')).map((s) => texto(s.querySelector('h2')));
    expect(secciones).toEqual(['Deportes', 'Alumnos por turno']);
  });

  it('desde 768 (P2): índice con Alumnos por turno, Deportes y Avisos legales y cookies, y sin rastro de roles', () => {
    cargar(768);
    const tabs = Array.from(el().querySelectorAll('[role="tab"]'));
    expect(tabs.map((t) => [texto(t), t.getAttribute('aria-selected')])).toEqual([
      ['Alumnos por turno', 'true'], ['Deportes', 'false'], ['Avisos legales y cookies', 'false'],
    ]);
    expect(el().querySelector('[role="tablist"]')!.getAttribute('aria-orientation')).toBe('vertical');
    const visibles = () => Array.from(el().querySelectorAll('.conf__seccion')).map((s) => texto(s.querySelector('h2')));
    expect(visibles()).toEqual(['Alumnos por turno']);
    elegirSeccion('legal');
    expect(visibles()).toEqual(['Avisos legales y cookies']);
    const enlaces = Array.from(el().querySelectorAll<HTMLAnchorElement>('.conf__legales a')).map((a) => a.getAttribute('href'));
    expect(enlaces).toEqual(['/politica-privacidad', '/politica-cookies', '/aviso-legal']);
    expect(el().textContent).not.toMatch(/Roles y permisos|Restablecer contraseña/);
    expect(el().querySelector('#conf-tab-roles')).toBeNull();
  });

  it('el índice se mueve con las flechas y no cambia la URL', () => {
    cargar(1280);
    document.body.appendChild(el());
    const router = TestBed.inject(Router);
    const url = router.url;
    const lista = el().querySelector<HTMLElement>('[role="tablist"]')!;
    el().querySelector<HTMLButtonElement>('#conf-tab-turno')!.focus();
    lista.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement?.id).toBe('conf-tab-deportes');
    expect(el().querySelector('#conf-tab-deportes')!.getAttribute('aria-selected')).toBe('true');
    lista.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement?.id).toBe('conf-tab-legal');
    lista.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement?.id).toBe('conf-tab-turno');
    expect(router.url).toBe(url);
  });

  it('las mismas acciones del límite a 375 y a 768', () => {
    const acciones = (): string[] => {
      const botones = Array.from(el().querySelectorAll<HTMLButtonElement>('.conf__seccion[data-seccion="turno"] button')).map((b) => texto(b));
      const campos = Array.from(el().querySelectorAll<HTMLInputElement>('.conf__seccion[data-seccion="turno"] input')).map((c) => c.id);
      return [...new Set([...botones, ...campos])].sort();
    };
    cargar(375);
    const enMovil = acciones();
    fixture.destroy();
    (window.matchMedia as jasmine.Spy).and.callFake(consultaDeAncho(768));
    fixture = TestBed.createComponent(ConfiguracionPanelComponent);
    fixture.detectChanges();
    peticiones(LIMITE).forEach((r) => r.flush(36));
    peticiones(DEPORTES_URL).forEach((r) => r.flush(DEPORTES));
    fixture.detectChanges();
    expect(el().querySelector('[role="tablist"]')).not.toBeNull();
    expect(acciones()).toEqual(enMovil);
    expect(enMovil).toContain('Guardar cambios');
    expect(enMovil).toContain('Restaurar');
  });

  // ------------------------------------------------------------------ alumnos por turno

  it('límite: valor actual, nuevo valor y «Modificado»; Guardar y Restaurar solo con cambios', () => {
    cargar(375);
    const campo = el().querySelector<HTMLInputElement>('#conf-limite')!;
    expect(campo.value).toBe('36');
    expect(campo.getAttribute('min')).toBe('1');
    expect(valores()).toBe('Valor actual: 36 alumnos | Nuevo valor: 36 alumnos');
    expect(boton(el(), 'Guardar cambios').disabled).toBeTrue();
    expect(boton(el(), 'Restaurar').disabled).toBeTrue();
    escribir(campo, '40');
    expect(valores()).toBe('Valor actual: 36 alumnos | Nuevo valor: 40 alumnos Modificado');
    expect(boton(el(), 'Guardar cambios').disabled).toBeFalse();
    boton(el(), 'Restaurar').click();
    fixture.detectChanges();
    expect(campo.value).toBe('36');
    expect(boton(el(), 'Guardar cambios').disabled).toBeTrue();
    expect(texto(el().querySelector('.conf__nota'))).toContain('página pública de horarios');
  });

  it('límite: la ayuda explica el aforo de sede y se une al campo, con y sin error', () => {
    cargar(375);
    const campo = el().querySelector<HTMLInputElement>('#conf-limite')!;
    expect(texto(el().querySelector('#conf-limite-ayuda'))).toBe('Es el límite común de la escuela. Si una sede tiene su propio aforo, sus turnos usan el de la sede.');
    expect(campo.getAttribute('aria-describedby')).toBe('conf-limite-ayuda');
    escribir(campo, '0');
    expect(campo.getAttribute('aria-describedby')).toBe('conf-limite-ayuda conf-limite-error');
    expect(el().querySelector('#conf-limite-error')).not.toBeNull();
  });

  it('límite menor que 1: el error bajo el campo y Guardar desactivado', () => {
    cargar(375);
    const campo = el().querySelector<HTMLInputElement>('#conf-limite')!;
    escribir(campo, '0');
    const error = el().querySelector('#conf-limite-error');
    expect(texto(error)).toBe('El límite debe ser al menos 1.');
    expect(campo.getAttribute('aria-invalid')).toBe('true');
    expect(campo.getAttribute('aria-describedby')).toContain('conf-limite-error');
    expect(boton(el(), 'Guardar cambios').disabled).toBeTrue();
    expect(dialogo()).toBeNull();
  });

  it('guardar el límite: confirmación y la misma llamada de hoy (PUT con el número en el cuerpo)', async () => {
    cargar(375);
    escribir(el().querySelector<HTMLInputElement>('#conf-limite')!, '40');
    boton(el(), 'Guardar cambios').click();
    await esperar();
    expect(texto(dialogo()!.querySelector('.pn-dialogo__mensaje'))).toBe('El límite de alumnos por turno pasa de 36 a 40.');
    await confirmar();
    const [put] = peticiones(GUARDAR_LIMITE, 'PUT');
    expect(put.request.body).toBe(40);
    expect(typeof put.request.body).toBe('number');
    expect(put.request.withCredentials).toBeTrue();
    put.flush(40);
    await esperar();
    expect(avisos()).toEqual([{ tipo: 'exito', texto: 'Límite por turno guardado: 40 alumnos.' }]);
    expect(valores()).toBe('Valor actual: 40 alumnos | Nuevo valor: 40 alumnos');
    http.verify();
  });

  it('cancelar la confirmación del límite no envía nada; un error lo avisa y deja el valor nuevo', async () => {
    cargar(375);
    escribir(el().querySelector<HTMLInputElement>('#conf-limite')!, '40');
    boton(el(), 'Guardar cambios').click();
    await esperar();
    (dialogo()!.querySelector('.pn-dialogo__cancelar') as HTMLButtonElement).click();
    await esperar();
    expect(peticiones(GUARDAR_LIMITE, 'PUT').length).toBe(0);
    boton(el(), 'Guardar cambios').click();
    await esperar();
    await confirmar();
    peticiones(GUARDAR_LIMITE, 'PUT')[0].flush({ mensaje: 'x' }, { status: 500, statusText: 'Error' });
    await esperar();
    expect(avisos()).toEqual([{ tipo: 'error', texto: 'No se pudo guardar la configuración.' }]);
    expect(valores()).toContain('Modificado');
  });

  it('si no se puede leer el límite: bloque de error con «Reintentar» que vuelve a pedirlo', () => {
    crear(375);
    peticiones(DEPORTES_URL)[0].flush(DEPORTES);
    peticiones(LIMITE)[0].flush(null, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    const seccion = el().querySelector('.conf__seccion[data-seccion="turno"]')!;
    expect(texto(seccion.querySelector('.pn-bloque-error'))).toContain('No se ha podido leer el límite por turno.');
    expect(seccion.querySelector('#conf-limite')).toBeNull();
    boton(seccion, 'Reintentar').click();
    fixture.detectChanges();
    peticiones(LIMITE)[0].flush(30);
    fixture.detectChanges();
    expect(el().querySelector<HTMLInputElement>('#conf-limite')!.value).toBe('30');
  });

  it('a 768 el índice solo apunta con aria-controls al panel que existe (el de la pestaña elegida)', () => {
    cargar(768);
    const tabs = Array.from(el().querySelectorAll<HTMLElement>('[role="tab"]'));
    for (const t of tabs) {
      const destino = t.getAttribute('aria-controls');
      if (t.getAttribute('aria-selected') === 'true') {
        expect(el().querySelector(`#${destino}`)).not.toBeNull();
      } else {
        expect(destino).toBeNull();
      }
    }
  });

  it('a 375 sin desplazamiento horizontal', () => {
    cargar(375);
    const host = el();
    document.body.appendChild(host);
    host.style.display = 'block';
    host.style.width = '375px';
    fixture.detectChanges();
    const pagina = host.querySelector<HTMLElement>('.conf__pagina')!;
    expect(pagina.scrollWidth).toBeLessThanOrEqual(pagina.clientWidth);
  });

  // ------------------------------------------------------------------ deportes (catálogo común, estado 11; rayas: 510-513)

  const seccionDeportes = (): HTMLElement => el().querySelector<HTMLElement>('.conf__seccion[data-seccion="deportes"]')!;
  const bloque = (codigo: string): HTMLElement => el().querySelector<HTMLElement>(`.conf-dep[data-deporte="${codigo}"]`)!;
  const cabecera = (codigo: string): HTMLButtonElement => bloque(codigo).querySelector<HTMLButtonElement>('.conf-dep__cab')!;
  const interruptor = (codigo: string): HTMLButtonElement => bloque(codigo).querySelector<HTMLButtonElement>(`[data-rallas="${codigo}"]`)!;
  const barra = (): HTMLElement | null => el().querySelector<HTMLElement>('.conf__cambios');
  const celda = (edad: string, id: number): HTMLInputElement | null => el().querySelector<HTMLInputElement>(`#conf-${edad}-${id}`);

  it('deportes: notas del boceto, ejemplo y un bloque plegable por deporte, el primero abierto; sin barra sin cambios', () => {
    cargar(375);
    expect(texto(el().querySelector('.conf__subtitulo'))).toBe('Los ajustes de la escuela: cuántos alumnos caben en un turno y sus deportes.');
    const notas = Array.from(seccionDeportes().querySelectorAll('.conf__seccion-nota')).map((n) => texto(n));
    expect(notas).toEqual([
      'Los deportes que imparte la escuela. Para añadir o quitar uno, habla con la plataforma.',
      'Rayas negras en el cinturón al pasar lista. Con 5 rayas, el alumno queda listo para examen. Se activan por deporte.',
      'Las dan y las quitan el propietario, la gestión, el responsable de la sede y el profesor titular del grupo. El ayudante solo las ve.',
    ]);
    expect(Array.from(seccionDeportes().querySelectorAll('.conf__ejemplo > span')).map((e) => texto(e))).toEqual(['Media', '2 y media', '5: listo para examen']);
    expect(cabecera('TAEKWONDO').getAttribute('aria-expanded')).toBe('true');
    expect(cabecera('KICKBOXING').getAttribute('aria-expanded')).toBe('false');
    const cab = (codigo: string) => [texto(cabecera(codigo).querySelector('.conf-dep__nombre')), texto(cabecera(codigo).querySelector('.conf-dep__resumen'))];
    expect(cab('TAEKWONDO')).toEqual(['Taekwondo', 'Rayas: sí · 1 mes distinto de la federación']);
    expect(cab('KICKBOXING')).toEqual(['Kick boxing', 'Rayas: no']);
    expect(texto(bloque('KICKBOXING').querySelector('.conf__ayuda'))).toBe('Así lo ven el equipo y las familias. Por defecto, el del catálogo: Kickboxing.');
    cabecera('KICKBOXING').click();
    fixture.detectChanges();
    expect(cabecera('KICKBOXING').getAttribute('aria-expanded')).toBe('true');
    expect(barra()).toBeNull();
  });

  it('deportes sin grados: solo el nombre visible', () => {
    cargar(375);
    expect(bloque('PILATES').querySelector('#conf-nombre-PILATES')).not.toBeNull();
    expect(bloque('PILATES').querySelector('[data-rallas]')).toBeNull();
    expect(bloque('PILATES').querySelector('.conf-meses')).toBeNull();
  });

  it('meses: «—» donde el grado no aplica (d591) y «Federación: N» donde el valor es otro', () => {
    cargar(375);
    expect(celda('menor', 1)).not.toBeNull();
    expect(celda('adulto', 2)).toBeNull();
    expect(celda('menor', 4)).toBeNull();
    const vacios = Array.from(bloque('TAEKWONDO').querySelectorAll('.conf-meses__vacio')).map((v) => v.getAttribute('aria-label'));
    expect(vacios).toEqual(['Adultos: sin paso siguiente', 'Menores: sin paso siguiente']);
    expect(texto(celda('menor', 3)!.parentElement!.querySelector('.conf-meses__fed'))).toBe('Federación: 3');
    expect(celda('menor', 1)!.parentElement!.querySelector('.conf-meses__fed')).toBeNull();
  });

  it('cambios por campo: nombre y una celda dan «Modificado» y 2 cambios; Descartar vuelve atrás', () => {
    cargar(375);
    escribir(celda('adulto', 1)!, '10');
    expect(texto(celda('adulto', 1)!.parentElement!.querySelector('.conf-meses__modificado'))).toBe('Modificado');
    expect(texto(celda('adulto', 1)!.parentElement!.querySelector('.conf-meses__fed'))).toBe('Federación: 3');
    escribir(el().querySelector<HTMLInputElement>('#conf-nombre-KICKBOXING')!, 'Kickboxing');
    expect(texto(barra()!.querySelector('strong'))).toBe('2 cambios sin guardar');
    expect(bloque('TAEKWONDO').querySelector('.conf-dep__modificado')).not.toBeNull();
    expect(bloque('PILATES').querySelector('.conf-dep__modificado')).toBeNull();
    boton(barra()!, 'Descartar').click();
    fixture.detectChanges();
    expect(barra()).toBeNull();
    expect(celda('adulto', 1)!.value).toBe('3');
  });

  it('rayas: apagar las activas avisa de que no se borran y cuenta un cambio', () => {
    cargar(375);
    interruptor('TAEKWONDO').click();
    fixture.detectChanges();
    expect(interruptor('TAEKWONDO').getAttribute('aria-checked')).toBe('false');
    expect(texto(interruptor('TAEKWONDO').querySelector('b'))).toBe('Rayas hacia el examen Modificado');
    expect(texto(bloque('TAEKWONDO').querySelector('.conf__aviso-rallas'))).toBe(
      'Las rayas que ya tienen los alumnos de Taekwondo no se borran: dejan de verse hasta que vuelvas a activarlas.'
    );
    expect(texto(barra()!.querySelector('strong'))).toBe('1 cambio sin guardar');
  });

  it('Restablecer los de la federación devuelve cada celda a su valor', () => {
    cargar(375);
    boton(bloque('TAEKWONDO'), 'Restablecer los de la federación').click();
    fixture.detectChanges();
    expect(celda('menor', 3)!.value).toBe('3');
    expect(texto(barra()!.querySelector('strong'))).toBe('1 cambio sin guardar');
    expect(boton(bloque('TAEKWONDO'), 'Restablecer los de la federación').disabled).toBeTrue();
  });

  it('Guardar envía solo los deportes y grados cambiados y deja lo que devuelve el API', async () => {
    cargar(375);
    escribir(celda('menor', 3)!, '');
    interruptor('TAEKWONDO').click();
    fixture.detectChanges();
    boton(barra()!, 'Guardar cambios').click();
    fixture.detectChanges();
    const [put] = peticiones(DEPORTES_URL, 'PUT');
    expect(put.request.body).toEqual([
      { codigo: 'TAEKWONDO', nombreVisible: 'Taekwondo', rallasActivas: false, grados: [{ id: 3, mesesMinimosMenor: null, mesesMinimosAdulto: 3 }] },
    ]);
    const devuelto = JSON.parse(JSON.stringify(DEPORTES));
    devuelto[0].rallasActivas = false;
    devuelto[0].grados[2].mesesMinimosMenor = null;
    put.flush(devuelto);
    await esperar();
    expect(barra()).toBeNull();
    expect(avisos()).toEqual([{ tipo: 'exito', texto: 'Deportes guardados.' }]);
    // Los nombres visibles llegan al catálogo de la sesión.
    expect(recargarCatalogo).toHaveBeenCalledTimes(1);
  });

  it('validación: meses fuera de 0 a 120 o nombre vacío no se envían', async () => {
    cargar(375);
    escribir(celda('menor', 1)!, '121');
    boton(barra()!, 'Guardar cambios').click();
    await esperar();
    expect(peticiones(DEPORTES_URL, 'PUT').length).toBe(0);
    expect(celda('menor', 1)!.getAttribute('aria-invalid')).toBe('true');
    expect(avisos()).toEqual([{ tipo: 'error', texto: 'Los meses van de 0 a 120.' }]);
    TestBed.inject(AvisosService).cerrarTodos();
    escribir(celda('menor', 1)!, '2');
    escribir(el().querySelector<HTMLInputElement>('#conf-nombre-KICKBOXING')!, ' ');
    boton(barra()!, 'Guardar cambios').click();
    await esperar();
    expect(peticiones(DEPORTES_URL, 'PUT').length).toBe(0);
    expect(cabecera('KICKBOXING').getAttribute('aria-expanded')).toBe('true');
    expect(avisos()).toEqual([{ tipo: 'error', texto: 'Indica el nombre visible de cada deporte.' }]);
  });

  it('si guardar falla, avisa con el mensaje del API y lo escrito se queda', async () => {
    cargar(375);
    escribir(celda('menor', 1)!, '5');
    boton(barra()!, 'Guardar cambios').click();
    peticiones(DEPORTES_URL, 'PUT')[0].flush({ mensaje: 'Hay un grado que no es de ese deporte.' }, { status: 400, statusText: 'Bad Request' });
    await esperar();
    expect(avisos()).toEqual([{ tipo: 'error', texto: 'Hay un grado que no es de ese deporte.' }]);
    expect(texto(barra()!.querySelector('strong'))).toBe('1 cambio sin guardar');
  });

  it('salir con cambios pide confirmación', async () => {
    cargar(375);
    expect(await fixture.componentInstance.puedeSalir()).toBeTrue();
    escribir(celda('menor', 1)!, '5');
    const salida = fixture.componentInstance.puedeSalir();
    await esperar();
    expect(texto(dialogo()!.querySelector('.pn-dialogo__mensaje'))).toBe('Tienes 1 cambio sin guardar. Si sales, se pierden.');
    (dialogo()!.querySelector('.pn-dialogo__cancelar') as HTMLButtonElement).click();
    await esperar();
    expect(await salida).toBeFalse();
  });

  it('deportes: sin permiso (403) la sección no existe, ni en el índice', () => {
    crear(768);
    peticiones(LIMITE).forEach((r) => r.flush(36));
    peticiones(DEPORTES_URL).forEach((r) => r.flush({ mensaje: 'x' }, { status: 403, statusText: 'Forbidden' }));
    fixture.detectChanges();
    expect(el().querySelector('#conf-tab-deportes')).toBeNull();
    expect(texto(el().querySelector('.conf__subtitulo'))).toBe('Los ajustes de la escuela: cuántos alumnos caben en un turno.');
  });

  it('deportes: si no se pueden leer, bloque de error con «Reintentar»', () => {
    crear(375);
    peticiones(LIMITE).forEach((r) => r.flush(36));
    peticiones(DEPORTES_URL)[0].flush(null, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(texto(seccionDeportes().querySelector('.pn-bloque-error'))).toContain('No se han podido leer los deportes.');
    boton(seccionDeportes(), 'Reintentar').click();
    fixture.detectChanges();
    peticiones(DEPORTES_URL)[0].flush(DEPORTES);
    fixture.detectChanges();
    expect(interruptor('TAEKWONDO')).not.toBeNull();
  });
});
