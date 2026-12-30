import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Location } from '@angular/common';
import { Component, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FichaPagosComponent } from './pagos/ficha-pagos.component';
import { ProductoAlumnoDTO } from '../../interfaces/producto-alumno-dto';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import Swal from 'sweetalert2';
import { MASCOTA_CARGADORES } from '../mascota/mascota.component';
import { pintarCapas } from '../capas/tokens-prueba';

import { environment } from '../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../core/http-context';
import { DIALOGOS_FICHA, DIALOGOS_SWEETALERT } from './dialogos-ficha.port';
import { FichaAlumnoBase } from './ficha-alumno-base';
import { proveerCatalogoTesting } from '../../features/catalogo/testing/catalogo-service.testing';
import { CATALOGO_TAEMOI } from '../../features/catalogo/testing/catalogo.fixtures';
import { ReciboPagoService } from '../cobro/recibo-pago.service';
import { PermisosSesion, PermisosSesionService } from '../../servicios/authentication/permisos-sesion.service';
import { of } from 'rxjs';
import { AuthenticationService } from '../../servicios/authentication/authentication.service';
import { LoadingService } from '../../servicios/generales/loading.service';
import { fechaHoyMadrid } from '../clases-gratis/clases-gratis-vista';
import { itSinReloj, leerFicherosEnLaZona } from '../../testing/reloj-prueba';
import { calcularEdad } from '../../utilities/calcular-edad';
import { PendienteAlumno } from '../alumnos/pendientes-alumno.service';
import { AcentoEscuelaActual } from '../acento-escuela.directive';
import { MOISKIMDO_PRUEBA } from '../tema-prueba';
import { ConfirmacionService } from '../dialogo/confirmacion.service';
import { AvisosService } from '../avisos/avisos.service';
import { ConflictoEdicionService } from '../conflicto/conflicto-edicion.service';
import { DialogoConflictoComponent } from '../conflicto/dialogo-conflicto.component';
import { DialogosFichaPanel } from './dialogos/dialogos-ficha-panel';
import { FichaAlumnoComponent } from './ficha-alumno.component';
import { DATOS_FICHA } from './ficha-conflicto';
import { MarcaEscuelaPanelService } from '../marca-escuela-panel.service';

/**
 * Referencia de «lo de hoy» para las pruebas de paridad: la lógica de la ficha (`FichaAlumnoBase`) con el puerto de
 * diálogos por defecto (SweetAlert2), sin la plantilla del panel. La plantilla de hoy se retiró en 8b-Z (decisión 333);
 * aquí solo quedan los dos selectores de archivo que usan las pruebas de foto y documentos, con sus mismos enlaces.
 */
@Component({
  selector: 'app-ficha-base-prueba',
  standalone: true,
  template: `
    <input #inputFile type="file" id="inputFile" (change)="onFileSelected($event)" accept="image/*" />
    <input type="file" id="docFile" (change)="onDocumentoSelected($event)" />
  `,
})
class FichaBasePrueba extends FichaAlumnoBase {}

const API = environment.apiUrl;
const NBSP = '\u00a0';
const ANIO = new Date().getFullYear();

// ------------------------------------------------------------------ datos ficticios

const DEPORTES = () => [
  {
    id: 70, deporte: 'TAEKWONDO', grado: 'BLANCO', fechaGrado: '2023-03-22', activo: true, principal: true,
    aptoParaExamen: false, tieneLicencia: true, numeroLicencia: 1234, fechaLicencia: `${ANIO}-02-01`,
    tipoTarifa: 'INFANTIL', cuantiaTarifa: 28, fechaAlta: '2022-10-08', fechaAltaInicial: '2022-10-08',
    antiguedad: '4 años', competidor: false, categoria: 'Infantil', fechaBaja: null,
  },
  {
    id: 71, deporte: 'KICKBOXING', grado: 'NARANJA', fechaGrado: '2023-05-27', activo: true, principal: false,
    aptoParaExamen: true, tieneLicencia: false, fechaLicencia: null, tipoTarifa: 'KICKBOXING', cuantiaTarifa: 30,
    fechaAlta: new Date(2022, 9, 8).getTime(), fechaAltaInicial: new Date(2022, 9, 8).getTime(), antiguedad: '4 años', competidor: false, fechaBaja: null,
  },
  {
    id: 72, deporte: 'PILATES', grado: null, fechaGrado: null, activo: false, principal: false, aptoParaExamen: false,
    tieneLicencia: false, tipoTarifa: 'PILATES', cuantiaTarifa: 30, fechaAlta: '2021-01-01', fechaAltaInicial: '2021-01-01',
    antiguedad: '5 años', competidor: false, fechaBaja: '2024-06-30',
  },
];

const ALUMNO = () => ({
  // Como la API: fechas del alumno en milisegundos y sin alta propia (el carnet toma la más antigua de sus disciplinas).
  id: 7, nombre: 'Rubén', apellidos: 'Prueba Ficticia', numeroExpediente: 501, fechaNacimiento: new Date(2018, 2, 5).getTime(),
  fechaAlta: null, fechaAltaInicial: null, fechaBaja: null, activo: true, email: 'ruben@ejemplo.test',
  telefono: 600000000, telefono2: 611111111, nif: '12345678Z', direccion: 'Calle Inventada 1', autorizacionWeb: true,
  tieneDiscapacidad: false, observaciones: 'Nota inventada', responsableLegalNombre: null, responsableLegalNif: null,
  fotoAlumno: null, tipoTarifa: 'INFANTIL', cuantiaTarifa: 28, rolFamiliar: null, grupoFamiliar: null,
  deportes: DEPORTES(),
});

// El servidor los da del más antiguo al más reciente; la ficha de hoy los invierte (lo más reciente primero).
const PRODUCTOS = () => [
  { id: 801, concepto: 'MENSUALIDAD SEPTIEMBRE 2026 - TAEKWONDO', precio: 30, cantidad: 1, pagado: false, fechaAsignacion: '2026-09-01T12:00:00' },
  { id: 802, concepto: 'MENSUALIDAD OCTUBRE 2026 - TAEKWONDO', precio: 30, cantidad: 1, pagado: false, fechaAsignacion: '2026-10-01T12:00:00' },
  { id: 803, concepto: 'MENSUALIDAD AGOSTO 2026 - TAEKWONDO', precio: 30, cantidad: 1, pagado: true, fechaPago: '2026-08-03T12:00:00', fechaAsignacion: '2026-08-01T12:00:00' },
  { id: 804, concepto: 'MENSUALIDAD JULIO 2026 - TAEKWONDO', precio: 30, cantidad: 1, pagado: true, fechaPago: '2026-07-02T12:00:00', fechaAsignacion: '2026-07-01T12:00:00' },
  { id: 805, concepto: 'DERECHO A EXAMEN BLANCO-AMARILLO', precio: 25, cantidad: 1, pagado: true, fechaPago: '2026-06-12T12:00:00', fechaAsignacion: '2026-06-10T12:00:00' },
  { id: 806, concepto: 'MENSUALIDAD JUNIO 2026 - TAEKWONDO', precio: 30, cantidad: 1, pagado: true, fechaPago: '2026-06-02T12:00:00', fechaAsignacion: '2026-06-01T12:00:00' },
].reverse();

const DOCUMENTOS = () =>
  Array.from({ length: 6 }, (_, i) => ({ id: 900 + i, nombre: `documento-ficticio-${i + 1}.pdf`, tipo: 'application/pdf' }));

const GRUPOS = () => [
  { id: 1, nombre: 'Taekwondo Lunes y Miércoles', deporte: 'TAEKWONDO' },
  { id: 2, nombre: 'Taekwondo Martes y Jueves', deporte: 'TAEKWONDO', sedeNombre: 'Casariche' },
  { id: 9, nombre: 'Kickboxing Lunes y Miércoles', deporte: 'KICKBOXING' },
];
const TURNOS = () => [
  { id: 1, diaSemana: 'Lunes', horaInicio: '17:00', horaFin: '18:00', grupoId: 1 },
  { id: 10, diaSemana: 'Miércoles', horaInicio: '17:00', horaFin: '18:00', grupoId: 1 },
  { id: 6, diaSemana: 'Martes', horaInicio: '17:00', horaFin: '18:00', grupoId: 2 },
  { id: 4, diaSemana: 'Lunes', horaInicio: '20:15', horaFin: '21:15', grupoId: 9 },
];

const TRES_CARGOS: PendienteAlumno = {
  alumnoId: 7,
  importe: 85,
  cargos: 3,
  detalle: [
    { productoAlumnoId: 801, concepto: 'MENSUALIDAD SEPTIEMBRE 2026 - TAEKWONDO', importe: 30, vencidoDesde: '2026-09-06' },
    { productoAlumnoId: 802, concepto: 'MENSUALIDAD OCTUBRE 2026 - TAEKWONDO', importe: 30, vencidoDesde: '2026-10-06' },
    { productoAlumnoId: 807, concepto: 'MENSUALIDAD OCTUBRE 2026 - KICKBOXING', importe: 25, vencidoDesde: '2026-10-06' },
  ],
};
const UN_CARGO: PendienteAlumno = { ...TRES_CARGOS, importe: 30, cargos: 1, detalle: [TRES_CARGOS.detalle[0]] };

interface Datos {
  alumno: any;
  deportes: any[];
  pendientes: PendienteAlumno[];
  ids: number[];
}

function datosPorDefecto(): Datos {
  return { alumno: ALUMNO(), deportes: DEPORTES(), pendientes: [TRES_CARGOS], ids: [3, 7, 9] };
}

/** Respuesta a cada GET de la carga de la ficha; las escrituras responden `{}`. */
function respuesta(req: TestRequest, datos: Datos): unknown {
  const url = req.request.url.replace(API, '');
  if (req.request.method !== 'GET') {
    return {};
  }
  if (url === '/alumnos/ids') return datos.ids;
  if (/^\/alumnos\/\d+$/.test(url)) return { ...datos.alumno, id: Number(url.split('/')[2]) };
  if (/^\/alumnos\/\d+\/documentos$/.test(url)) return DOCUMENTOS();
  if (/^\/productos-alumno\/alumno\/\d+$/.test(url)) return PRODUCTOS();
  if (/^\/convocatorias\/alumnos\/\d+$/.test(url)) return [];
  if (url === '/grupos/resumen') return GRUPOS();
  if (url === '/turnos/dto') return TURNOS();
  if (/^\/alumnos\/\d+\/deportes$/.test(url)) return datos.deportes;
  if (/^\/alumnos\/\d+\/grupos$/.test(url)) return [GRUPOS()[0], GRUPOS()[2]];
  if (/^\/alumnos\/\d+\/turnos$/.test(url)) return [TURNOS()[0], TURNOS()[3]];
  if (url === '/tesoreria/pendientes-por-alumno') return datos.pendientes;
  if (url === '/convocatorias') return [{ id: 60, fechaConvocatoria: '2099-12-10', deporte: req.request.params.get('deporte') }];
  if (/\/descargar|\/documentos\/\d+/.test(url)) return new Blob(['x']);
  return [];
}

// ------------------------------------------------------------------ registro de lo que se hace (para comparar con hoy)

interface Escritura {
  metodo: string;
  url: string;
  cuerpo: unknown;
}

function serializar(cuerpo: unknown): unknown {
  if (cuerpo instanceof FormData) {
    const salida: Record<string, unknown> = {};
    cuerpo.forEach((valor, clave) => {
      if (valor instanceof File) {
        salida[clave] = { nombre: valor.name, tipo: valor.type, bytes: valor.size };
      } else {
        try {
          salida[clave] = JSON.parse(String(valor));
        } catch {
          salida[clave] = valor;
        }
      }
    });
    return salida;
  }
  if (cuerpo && typeof cuerpo === 'object' && !Array.isArray(cuerpo)) {
    // La hora de «ahora» (p. ej. fechaPago al marcar pagado) cambia entre las dos fichas: se compara que sea una fecha.
    return Object.fromEntries(Object.entries(cuerpo).map(([k, v]) => [k, v instanceof Date ? '<fecha de ahora>' : v]));
  }
  return cuerpo ?? null;
}

/** Opciones de un Swal sin funciones (callbacks) ni espacios de maquetación, para comparar textos y botones. */
function opcionesSwal(opciones: any): unknown {
  return JSON.parse(
    JSON.stringify(opciones ?? null, (_clave, valor) => {
      if (typeof valor === 'function') return undefined;
      if (valor instanceof Map) return Array.from(valor.entries());
      if (typeof valor === 'string') return valor.replace(/\s+/g, ' ').trim();
      return valor;
    })
  );
}

@Component({ standalone: true, template: '<p class="otra">otra</p>' })
class OtraPantalla {}

interface Montaje<C> {
  harness: RouterTestingHarness;
  comp: C;
  http: HttpTestingController;
  el: () => HTMLElement;
  escrituras: Escritura[];
  swal: unknown[];
  /** Resultados que devolverá cada `Swal.fire` en orden; después, cancelado. */
  resultados: any[];
  datos: Datos;
  /** Peticiones que no se responden solas (para probar respuestas que llegan tarde). */
  retener: ((req: TestRequest) => boolean) | null;
  /** Las retenidas, para responderlas a mano. */
  retenidas: TestRequest[];
  asentar: () => Promise<void>;
}

let fire: jasmine.Spy;
/** Pieza 279: la sesión es de gestión (propietario o administración). */
let gestionFicha = false;
let panelSedeFicha = false;
const PERMISOS_UNA_SEDE: PermisosSesion = { roles: ['ROLE_ADMIN'], esAdminPlataforma: false, sedes: [{ id: 1, nombre: 'Central', activa: true }], variasSedes: false, tieneGrupos: true, capacidades: [] };
const PERMISOS_VARIAS_SEDES: PermisosSesion = { ...PERMISOS_UNA_SEDE, variasSedes: true, sedes: [
  { id: 1, nombre: 'Mollina', activa: true }, { id: 2, nombre: 'Estepa', activa: true }, { id: 3, nombre: 'Cerrada', activa: false }] };
/** E9-1: lo que devuelve `GET /api/auth/permisos` en el montaje. */
let permisosFicha: PermisosSesion = PERMISOS_UNA_SEDE;
let actual: Montaje<any> | null = null;

function configurar(): void {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: MarcaEscuelaPanelService, useValue: { marca: () => of({}) } },
      { provide: MASCOTA_CARGADORES, useValue: {
        esperar: () => Promise.resolve('<svg viewBox="0 0 320 320"></svg>'),
        compacta: () => Promise.resolve('<svg viewBox="0 0 320 320"></svg>'),
      } },
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([
        { path: 'alumnosEditar/:id', loadComponent: () => Promise.resolve(componenteRuta) },
        { path: '**', component: OtraPantalla },
      ]),
      proveerCatalogoTesting(CATALOGO_TAEMOI),
      { provide: PermisosSesionService, useValue: { tiene: (c: string) => panelSedeFicha && c === 'PANEL_SEDE', obtener: () => of(permisosFicha) } },
      { provide: LoadingService, useValue: jasmine.createSpyObj('LoadingService', ['show', 'hide']) },
      // 8b-D1: «Cobrar» del carnet mira si la sesión puede «Deshacer» (el propietario); la ficha no usa nada más.
      { provide: AuthenticationService, useValue: { tieneRolAdmin: () => false, tieneAccesoAdmin: () => gestionFicha } },
    ],
  });
}

let componenteRuta: Type<unknown> = FichaAlumnoComponent;

async function montar<C>(
  tipo: Type<C>,
  url = '/alumnosEditar/7',
  datos: Datos = datosPorDefecto(),
  previa: string | null = null
): Promise<Montaje<C>> {
  componenteRuta = tipo;
  configurar();
  const harness = await RouterTestingHarness.create();
  const http = TestBed.inject(HttpTestingController);
  const m: Montaje<C> = {
    harness,
    comp: null as unknown as C,
    http,
    el: () => harness.routeNativeElement as HTMLElement,
    escrituras: [],
    swal: [],
    resultados: [],
    datos,
    retener: null,
    retenidas: [],
    asentar: async () => {
      for (let vuelta = 0; vuelta < 12; vuelta++) {
        await new Promise((r) => setTimeout(r));
        for (const req of http.match(() => true)) {
          if (req.cancelled) continue;
          if (m.retener?.(req)) {
            m.retenidas.push(req);
            continue;
          }
          if (req.request.method !== 'GET') {
            m.escrituras.push({ metodo: req.request.method, url: req.request.urlWithParams.replace(API, ''), cuerpo: serializar(req.request.body) });
          }
          req.flush(respuesta(req, m.datos) as any);
        }
        harness.detectChanges();
      }
    },
  };
  actual = m;
  if (previa) {
    await harness.navigateByUrl(previa);
  }
  const navegacion = harness.navigateByUrl(url);
  await m.asentar();
  m.comp = (await navegacion) as C;
  await m.asentar();
  m.escrituras.length = 0;
  m.swal.length = 0;
  return m;
}

function texto(raiz: ParentNode, selector: string): string {
  // Sin tocar el espacio duro de los importes (es-ES: «85,00 €»).
  return (raiz.querySelector(selector)?.textContent ?? '').replace(/[ \t\r\n]+/g, ' ').trim();
}

function boton(raiz: ParentNode, etiqueta: string): HTMLButtonElement {
  const botones = Array.from(raiz.querySelectorAll<HTMLButtonElement>('button, [role="menuitem"]'));
  const encontrado = botones.find(
    (b) => (b.getAttribute('aria-label') ?? '').trim() === etiqueta || b.textContent!.replace(/\s+/g, ' ').trim() === etiqueta
  );
  if (!encontrado) {
    throw new Error(`No hay botón «${etiqueta}»: ${botones.map((b) => b.textContent!.trim()).join(' | ')}`);
  }
  return encontrado;
}

function bloque(m: Montaje<any>, deporte: string): HTMLElement {
  const b = m.el().querySelector<HTMLElement>(`[data-deporte="${deporte}"]`);
  if (!b) throw new Error(`Sin bloque de ${deporte}`);
  return b;
}

async function pestana(m: Montaje<any>, nombre: string): Promise<void> {
  const tabs = Array.from(m.el().querySelectorAll<HTMLElement>('[role="tab"]'));
  const tab = tabs.find((t) => t.querySelector('.ficha__pestana-texto')?.textContent?.trim() === nombre);
  if (!tab) throw new Error(`No hay pestaña «${nombre}»`);
  tab.click();
  await m.asentar();
}

/**
 * Hace lo mismo en la ficha de hoy (llamando al método que enlaza su plantilla) y en la nueva (pulsando en su
 * plantilla) con las mismas respuestas del usuario, y devuelve lo enviado y los diálogos de cada una.
 */
async function comparar(
  hoy: (m: Montaje<FichaBasePrueba>) => void | Promise<void>,
  nueva: (m: Montaje<FichaAlumnoComponent>) => void | Promise<void>,
  resultados: any[] = [],
  datos: () => Datos = datosPorDefecto
): Promise<{ hoy: { escrituras: Escritura[]; swal: unknown[] }; nueva: { escrituras: Escritura[]; swal: unknown[] } }> {
  const a = await montar(FichaBasePrueba, '/alumnosEditar/7', datos());
  a.resultados = [...resultados];
  await hoy(a);
  await a.asentar();
  const deHoy = { escrituras: [...a.escrituras], swal: [...a.swal] };
  a.harness.fixture.destroy();
  const b = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datos());
  b.resultados = [...resultados];
  await nueva(b);
  await b.asentar();
  return { hoy: deHoy, nueva: { escrituras: [...b.escrituras], swal: [...b.swal] } };
}

/** Apunta las opciones del diálogo y contesta con el siguiente resultado (después, cancelado). */
const contestar = ((opciones: any) => {
  actual?.swal.push(opcionesSwal(opciones));
  const r = actual?.resultados.shift() ?? { isConfirmed: false, isDenied: false, isDismissed: true };
  return Promise.resolve(r);
}) as any;

describe('FichaAlumnoComponent (8b-3b, ficha F1 «Carnet»)', () => {
  beforeEach(() => {
    gestionFicha = false;
    permisosFicha = PERMISOS_UNA_SEDE;
    fire = spyOn(Swal, 'fire').and.callFake(contestar);
    // 8b-D2b: la ficha nueva abre sus diálogos con el puerto del panel (no con SweetAlert2). Aquí se comparan las
    // opciones que recibe el puerto con las del SweetAlert2 de hoy y se contestan igual; cómo se pintan, en
    // dialogos-ficha-panel.spec.ts y en «diálogos en el panel nuevo», más abajo.
    spyOn(DialogosFichaPanel.prototype, 'fire').and.callFake(contestar);
    // Los toasts de hoy (Toast.fire, que hereda el espía de Swal.fire) quedan apuntados como `{icon, title}`; los de la
    // ficha nueva pasan por el puerto: se apuntan igual para compararlos (se pintan como avisos, ver más abajo).
    spyOn(DialogosFichaPanel.prototype, 'toastExito').and.callFake((m: string) => void contestar({ icon: 'success', title: m }));
    spyOn(DialogosFichaPanel.prototype, 'toastError').and.callFake((m: string) => void contestar({ icon: 'error', title: m }));
  });

  afterEach(() => {
    actual?.harness.fixture.destroy();
    actual = null;
    document.querySelectorAll('.swal2-container').forEach((n) => n.remove());
    TestBed.inject(AvisosService).cerrarTodos();
    document.querySelectorAll('pn-dialogo, pn-avisos').forEach((n) => n.remove());
  });

  itSinReloj('shows esperar when the pupil has no disciplines', async () => {
    const datos = datosPorDefecto();
    datos.deportes = [];
    datos.alumno.deportes = [];
    const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datos);
    const mascot = m.el().querySelector('.deportes__vacio pn-mascota')!;
    expect(mascot.getAttribute('pose')).toBe('esperar');
    expect(mascot.getAttribute('aria-hidden')).toBe('true');
    expect(mascot.nextElementSibling?.textContent).toBe('Este alumno no tiene disciplinas todavía.');
  });

  // ---------------------------------------------------------------- carnet

  describe('carnet', () => {
    itSinReloj('nombre en dos líneas como título, expediente, edad, alta y estado con los ayudantes es-ES', async () => {
      const m = await montar(FichaAlumnoComponent);
      const h1 = m.el().querySelector('h1.ficha__nombre')!;
      expect(texto(h1, '.ficha__nombre-nombre')).toBe('Rubén');
      expect(texto(h1, '.ficha__apellidos')).toBe('Prueba Ficticia');
      expect(texto(m.el(), '[data-dato="expediente"] dd')).toBe('501');
      const edad = calcularEdad(new Date(2018, 2, 5).getTime() as any);
      expect(texto(m.el(), '[data-dato="edad"] dd')).toBe(`${edad} ${edad === 1 ? 'año' : 'años'}`);
      // Sin alta propia: la más antigua de sus disciplinas, también las de baja (Pilates, 01/01/2021).
      expect(texto(m.el(), '[data-dato="alta"] dd')).toBe('01/01/2021');
      expect(texto(m.el(), '[data-dato="estado"] dd')).toBe('Activo');
      // El subtítulo genérico de hoy se quita.
      expect(m.el().textContent).not.toContain('Visualiza y gestiona');
    });

    itSinReloj('una línea por disciplina activa (la principal primero) con su cinturón, «principal», grado y tiempo', async () => {
      const m = await montar(FichaAlumnoComponent);
      const lineas = Array.from(m.el().querySelectorAll('.ficha__disciplina'));
      expect(lineas.length).toBe(2);
      expect(lineas[0].textContent).toContain('Taekwondo');
      expect(lineas[0].querySelector('.ficha__principal')?.textContent?.trim()).toBe('principal');
      expect(texto(lineas[0], '.ficha__grado-linea')).toMatch(/^Blanco, \d+ años?( y \d+ meses?)?$/);
      expect(lineas[1].textContent).toContain('Kickboxing');
      expect(lineas[1].querySelector('.ficha__principal')).toBeNull();
      expect(texto(lineas[1], '.ficha__grado-linea')).toMatch(/^Naranja, /);
    });

    itSinReloj('franja: un tramo por disciplina con grado y cada cinturón con el borde cinto-borde, que llega a 3:1', async () => {
      const m = await montar(FichaAlumnoComponent);
      // Tokens de DESIGN.md, como los declara panel-nuevo.scss (que el test no carga).
      const tokens = document.createElement('style');
      tokens.textContent = '.pn { --pn-cinto-borde: #7a8290; --pn-superficie: #ffffff; }';
      document.head.appendChild(tokens);
      document.body.appendChild(m.el());
      try {
        const tramos = Array.from(m.el().querySelectorAll<HTMLElement>('.ficha__franja-tramo'));
        expect(tramos.length).toBe(2);
        expect(getComputedStyle(tramos[0].querySelector('i')!).backgroundColor).toBe('rgb(255, 255, 255)');
        const carnet = m.el().querySelector<HTMLElement>('.ficha__carnet')!;
        const fondo = getComputedStyle(carnet).backgroundColor;
        // El cinturón común lleva su borde de 1 px (#868D97) dentro del SVG y llega a 3:1 frente al carnet.
        const cintos = Array.from(m.el().querySelectorAll<HTMLElement>('pn-cinturon.ficha__cinto'));
        expect(cintos.length).toBe(2);
        for (const cinto of cintos) {
          expect(cinto.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
          expect(contrasteRgb('rgb(134, 141, 151)', fondo)).withContext('borde del cinturón frente al carnet').toBeGreaterThanOrEqual(3);
        }
        for (const muestra of tramos) {
          const s = getComputedStyle(muestra);
          expect(s.borderTopStyle).withContext('borde visible').toBe('solid');
          expect(parseFloat(s.borderTopWidth)).toBeGreaterThanOrEqual(1);
          expect(s.borderTopColor).toBe('rgb(122, 130, 144)');
          expect(contrasteRgb(s.borderTopColor, fondo)).withContext('borde frente al carnet').toBeGreaterThanOrEqual(3);
        }
      } finally {
        tokens.remove();
        m.el().remove();
      }
    });

    itSinReloj('pendiente: importe vencido, cargos y el más antiguo; «Cobrar» con varios abre el panel de cada cargo', async () => {
      const m = await montar(FichaAlumnoComponent);
      expect(texto(m.el(), '.ficha__importe')).toBe(`85,00${NBSP}€`);
      expect(texto(m.el(), '.ficha__resumen-cargos')).toBe('3 cargos, el más antiguo vencido desde 06/09/2026');
      const cobrar = m.el().querySelector<HTMLButtonElement>('.ficha__cobrar')!;
      expect(cobrar.getAttribute('aria-haspopup')).toBe('dialog');
      document.body.appendChild(m.el());
      cobrar.focus();
      cobrar.click();
      await m.asentar();
      expect(fire).not.toHaveBeenCalled();
      const panel = m.el().querySelector<HTMLElement>('.ficha__cargos')!;
      expect(panel.getAttribute('role')).toBe('dialog');
      expect(panel.getAttribute('aria-modal')).toBe('true');
      expect(cobrar.getAttribute('aria-expanded')).toBe('true');
      const cargos = panel.querySelectorAll('.ficha__cargo');
      expect(cargos.length).toBe(3);
      expect(cargos[0].textContent).toContain('Vencido desde el 06/09/2026');
      expect(cargos[0].textContent).toContain(`30,00${NBSP}€`);
      expect(document.activeElement).toBe(cargos[0].querySelector('button'));
      panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await m.asentar();
      expect(m.el().querySelector('.ficha__cargos')).toBeNull();
      expect(document.activeElement).toBe(cobrar);
      m.el().remove();
    });

    // ---- 8b-D1: el «Cobrar» del carnet con el diálogo nuevo (el de la tabla de Pagos, heredado, sigue como hoy).
    function dialogoNuevo(): HTMLDialogElement | null {
      pintarCapas();
      return document.querySelector<HTMLDialogElement>('dialog.pn-dialogo');
    }

    function pulsarEnDialogo(textoBoton: string): void {
      const d = dialogoNuevo()!;
      Array.from(d.querySelectorAll<HTMLButtonElement>('button'))
        .find((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim() === textoBoton)!
        .click();
      pintarCapas();
    }

    itSinReloj('«Cobrar» de un cargo del panel: el diálogo nuevo y el PUT de la tesorería; refresca el pendiente y los pagos (8b-D1)', async () => {
      const m = await montar(FichaAlumnoComponent);
      m.el().querySelector<HTMLButtonElement>('.ficha__cobrar')!.click();
      await m.asentar();
      m.el().querySelectorAll<HTMLButtonElement>('.ficha__cargo button')[1].click();
      const d = dialogoNuevo()!;
      expect(fire).not.toHaveBeenCalled();
      expect(d.querySelector('h2')!.textContent!.trim()).toBe('Cobrar cargo');
      expect(d.textContent!.replace(/\s+/g, ' ')).toContain('Se registra el pago de Rubén Prueba Ficticia y el cargo deja de figurar como pendiente.');
      expect(d.textContent).toContain('MENSUALIDAD OCTUBRE 2026 - TAEKWONDO');
      pulsarEnDialogo('Bizum');
      m.datos.pendientes = [{ ...TRES_CARGOS, importe: 55, cargos: 2, detalle: [TRES_CARGOS.detalle[0], TRES_CARGOS.detalle[2]] }];
      pulsarEnDialogo('Marcar como pagado');
      await m.asentar();
      expect(m.escrituras).toEqual([{ metodo: 'PUT', url: '/productos-alumno/802', cuerpo: { pagado: true, metodoPago: 'BIZUM' } }]);
      expect(dialogoNuevo()).toBeNull();
      expect(texto(m.el(), '.ficha__importe')).toBe(`55,00${NBSP}€`);
      expect(m.el().querySelectorAll('.ficha__cargos .ficha__cargo').length).toBe(2);
      expect(document.querySelector('.pn-aviso')!.textContent).toContain('Cobro registrado: 30,00');
    });

    itSinReloj('«Cobrar» con un cargo: el diálogo nuevo sin panel; cancelado (Esc) no envía nada y sin método no envía metodoPago', async () => {
      const datos = { ...datosPorDefecto(), pendientes: [UN_CARGO] };
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datos);
      const cobrar = m.el().querySelector<HTMLButtonElement>('.ficha__cobrar')!;
      expect(cobrar.getAttribute('aria-haspopup')).toBe('dialog');
      expect(texto(m.el(), '.ficha__resumen-cargos')).toBe('1 cargo, vencido desde 06/09/2026');
      cobrar.click();
      dialogoNuevo()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await m.asentar();
      expect(dialogoNuevo()).toBeNull();
      expect(m.el().querySelector('.ficha__cargos')).toBeNull();
      expect(m.escrituras).toEqual([]);
      m.datos.pendientes = [];
      cobrar.click();
      pulsarEnDialogo('Marcar como pagado');
      await m.asentar();
      expect(m.escrituras).toEqual([{ metodo: 'PUT', url: '/productos-alumno/801', cuerpo: { pagado: true } }]);
      expect(texto(m.el(), '.ficha__al-dia')).toBe('Al día');
    });

    itSinReloj('pendiente cargando: esqueleto con su forma a partir de los 300 ms (8b-D1)', async () => {
      const m = await montar(FichaAlumnoComponent);
      // Al pasar a otro alumno, su pendiente aún no ha llegado.
      m.retener = (req) => req.request.url.endsWith('/tesoreria/pendientes-por-alumno');
      m.el().querySelector<HTMLButtonElement>('.ficha__siguiente')!.click();
      await m.asentar();
      expect(m.comp.alumnoId).toBe(9);
      await new Promise((r) => setTimeout(r, 320));
      m.harness.detectChanges();
      const esqueleto = m.el().querySelector('.ficha__pendiente pn-esqueleto')!;
      expect(esqueleto.querySelector('[role="status"]')!.textContent!.trim()).toBe('Cargando el pendiente');
      expect(esqueleto.querySelector('.ficha__hueso')).not.toBeNull();
      m.retener = null;
      m.retenidas.filter((r) => !r.cancelled).forEach((r) => r.flush([{ ...TRES_CARGOS, alumnoId: 9 }]));
      await m.asentar();
      expect(m.el().querySelector('.ficha__pendiente pn-esqueleto')).toBeNull();
      expect(texto(m.el(), '.ficha__importe')).toBe(`85,00${NBSP}€`);
    });

    itSinReloj('la lectura del pendiente del carnet (su fallo lo dice el carnet con «Reintentar») va con ERROR_HANDLED_LOCALLY (8b-D2a)', async () => {
      const m = await montar(FichaAlumnoComponent);
      m.retener = (req) => req.request.url.endsWith('/tesoreria/pendientes-por-alumno');
      m.el().querySelector<HTMLButtonElement>('.ficha__siguiente')!.click();
      await m.asentar();
      const [pendiente] = m.retenidas.filter((r) => !r.cancelled);
      expect(pendiente.request.context.get(ERROR_HANDLED_LOCALLY)).toBeTrue();
      m.retener = null;
      pendiente.flush('x', { status: 500, statusText: 'Error' });
      await m.asentar();
      expect(texto(m.el(), '.ficha__resumen-cargos')).toBe('No se pudo leer el pendiente.');
    });

    itSinReloj('sin nada vencido: «Al día» y sin «Cobrar»; la pestaña Pagos sin insignia', async () => {
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7', { ...datosPorDefecto(), pendientes: [] });
      expect(texto(m.el(), '.ficha__al-dia')).toBe('Al día');
      expect(m.el().querySelector('.ficha__cobrar')).toBeNull();
      expect(m.el().querySelector('[role="tab"] .ficha__insignia')).toBeNull();
    });

    itSinReloj('licencia federativa de la principal con su pastilla, junto al carnet', async () => {
      const m = await montar(FichaAlumnoComponent);
      expect(texto(m.el(), '.ficha__licencia .ficha__pastilla')).toBe('Con licencia');
      const sin = datosPorDefecto();
      sin.deportes[0].tieneLicencia = false;
      sin.alumno.deportes = sin.deportes;
      const m2 = await montar(FichaAlumnoComponent, '/alumnosEditar/7', sin);
      expect(texto(m2.el(), '.ficha__licencia .ficha__pastilla')).toBe('Sin licencia');
    });

    itSinReloj('foto: se amplía al pulsar en la caja de luz del panel (8b-D2b); «Cambiar foto» abre el selector y «Quitar» va desactivado sin foto', async () => {
      const m = await montar(FichaAlumnoComponent);
      const img = m.el().querySelector<HTMLImageElement>('.ficha__foto img')!;
      expect(img.getAttribute('width')).toBe('240');
      expect(img.getAttribute('height')).toBe('300');
      const foto = m.el().querySelector<HTMLButtonElement>('.ficha__foto')!;
      foto.focus();
      foto.click();
      m.harness.detectChanges();
      const caja = document.querySelector<HTMLDialogElement>('dialog.pn-foto');
      expect(caja?.open).withContext('caja de luz del panel nuevo').toBeTrue();
      expect(caja!.querySelector('img')!.getAttribute('src')).toBe('/assets/media/default.webp');
      expect(document.querySelector('dialog#imageModal')).withContext('sin el diálogo de hoy').toBeNull();
      caja!.querySelector<HTMLButtonElement>('.pn-foto__cerrar')!.click();
      m.harness.detectChanges();
      expect(document.querySelector('dialog.pn-foto')).toBeNull();
      expect(document.activeElement).withContext('foco de vuelta a la foto').toBe(foto);
      const selector = m.el().querySelector<HTMLInputElement>('input[type="file"][accept="image/*"]')!;
      const clic = spyOn(selector, 'click');
      boton(m.el(), 'Cambiar foto').click();
      expect(clic).toHaveBeenCalled();
      expect(boton(m.el(), 'Quitar').disabled).toBeTrue();
    });
  });

  // ---------------------------------------------------------------- barra

  describe('responsable de sede (decisiones 370, 369, 96 y 65)', () => {
    afterEach(() => (panelSedeFicha = false));

    function fichaDeSuSede(): Datos {
      const datos = datosPorDefecto();
      datos.alumno.sedePrincipalId = 1;
      return datos;
    }

    itSinReloj('sin «Cambiar» de sede, sin vista de familia y sin eliminar', async () => {
      panelSedeFicha = true;
      permisosFicha = PERMISOS_VARIAS_SEDES;
      const datos = fichaDeSuSede();
      datos.alumno.sedePrincipalNombre = 'Central';
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datos);
      const carnet = m.el().querySelector('[data-dato="sede"]');
      expect(carnet?.querySelector('button')).toBeNull();
      expect(m.el().querySelector('a[href^="/userpage"]')).toBeNull();
      expect(m.comp.textoBajaAlta).not.toContain('eliminar');
    });

    itSinReloj('el email se lee y no se escribe, con la línea de gestión', async () => {
      panelSedeFicha = true;
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos', fichaDeSuSede());
      m.comp.editingBasicInfo = true;
      m.harness.detectChanges();
      expect(m.el().querySelector('input#email')).toBeNull();
      expect(m.el().querySelector('input#telefono')).not.toBeNull();
      expect(m.el().querySelector('.datos__nota')?.textContent).toContain('El email lo cambia gestión.');
    });

    itSinReloj('gestión sigue editando el email', async () => {
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos', fichaDeSuSede());
      m.comp.editingBasicInfo = true;
      m.harness.detectChanges();
      expect(m.el().querySelector('input#email')).not.toBeNull();
      expect(m.el().querySelector('.datos__nota')).toBeNull();
    });

    itSinReloj('ficha de sede ajena vista por un grupo: no pide pagos (403) ni deja editar', async () => {
      panelSedeFicha = true;
      const datos = datosPorDefecto();
      datos.alumno.sedePrincipalId = 99;
      const pedidas: string[] = [];
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datos);
      m.retener = (req) => {
        pedidas.push(req.request.url);
        return false;
      };
      expect(m.comp.fichaDeOtraSede).toBeTrue();
      expect(m.comp.pestanas.map((p) => p.clave)).not.toContain('pagos');
      expect(m.el().querySelector('.ficha__accion--editar')).toBeNull();
      expect(m.el().querySelector('#ficha-mas')).toBeNull();
      m.comp.obtenerProductosAlumno(7);
      await m.asentar();
      expect(pedidas.filter((u) => u.includes('/productos-alumno/alumno/'))).toEqual([]);
    });

    const ESCRITURAS = ['Agregar deporte', 'Dar de baja', 'Actualizar grado', 'Agregar a convocatoria', 'Cambiar foto', 'Quitar'];

    itSinReloj('ficha de otra sede: solo lectura de verdad, con la línea que lo explica', async () => {
      panelSedeFicha = true;
      const datos = datosPorDefecto();
      datos.alumno.sedePrincipalId = 99;
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datos);
      const aviso = m.el().querySelector('.ficha__modo');
      expect(aviso?.textContent?.trim()).toBe('Este alumno es de otra sede: solo puedes consultar su ficha.');
      ESCRITURAS.forEach((etiqueta) => expect(() => boton(m.el(), etiqueta)).withContext(etiqueta).toThrow());
      expect(m.el().querySelector('.deportes__quitar')).toBeNull();
      expect(m.el().querySelector('.deportes__anadir-grupo')).toBeNull();
      expect(m.el().querySelector('.deportes__anadir-turno')).toBeNull();
      const controles = Array.from(m.el().querySelectorAll<HTMLInputElement>('.deportes__control, .deportes__interruptor-control'));
      expect(controles.length).toBeGreaterThan(0);
      expect(controles.filter((c) => !c.disabled).map((c) => c.id)).toEqual([]);
      await pestana(m, 'Documentos y notas');
      expect(() => boton(m.el(), 'Subir documento')).toThrow();
      expect(() => boton(m.el(), 'Guardar observaciones')).toThrow();
      expect(m.el().querySelector('.documentos__icono-boton--peligro')).toBeNull();
      expect(m.el().querySelector<HTMLTextAreaElement>('#observaciones')!.readOnly).toBeTrue();
      expect(m.el().querySelector('.ficha__modo')).not.toBeNull();
    });

    itSinReloj('ficha de su sede (R) o de gestión: sin la línea y con todas las escrituras', async () => {
      panelSedeFicha = true;
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7', fichaDeSuSede());
      expect(m.el().querySelector('.ficha__modo')).toBeNull();
      ['Agregar deporte', 'Dar de baja', 'Actualizar grado', 'Cambiar foto'].forEach((e) => expect(boton(m.el(), e)).withContext(e).toBeTruthy());
      expect(m.el().querySelector<HTMLInputElement>('.deportes__control')!.disabled).toBeFalse();
      m.harness.fixture.destroy();
      panelSedeFicha = false;
      gestionFicha = true;
      const g = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datosPorDefecto());
      expect(g.el().querySelector('.ficha__modo')).toBeNull();
      ['Agregar deporte', 'Dar de baja', 'Actualizar grado', 'Cambiar foto'].forEach((e) => expect(boton(g.el(), e)).withContext(e).toBeTruthy());
    });

    itSinReloj('sin email, R lo dice y no deja guardar; con email, o gestión, sí', async () => {
      panelSedeFicha = true;
      const datos = fichaDeSuSede();
      datos.alumno.email = '';
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos', datos);
      boton(m.el(), 'Editar').click();
      await m.asentar();
      const aviso = 'Esta ficha no tiene email y solo gestión puede añadirlo: sin él no se puede guardar.';
      expect(texto(m.el(), '.datos__nota')).toBe(aviso);
      const campo = m.el().querySelector<HTMLInputElement>('#telefono')!;
      campo.value = '622222222';
      campo.dispatchEvent(new Event('input'));
      await m.asentar();
      expect(boton(m.el().querySelector('.ficha__guardar')!, 'Guardar cambios').disabled).toBeTrue();
      m.harness.fixture.destroy();

      const conEmail = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos', fichaDeSuSede());
      boton(conEmail.el(), 'Editar').click();
      await conEmail.asentar();
      expect(texto(conEmail.el(), '.datos__nota')).toBe('El email lo cambia gestión.');
      const otro = conEmail.el().querySelector<HTMLInputElement>('#telefono')!;
      otro.value = '622222222';
      otro.dispatchEvent(new Event('input'));
      await conEmail.asentar();
      expect(boton(conEmail.el().querySelector('.ficha__guardar')!, 'Guardar cambios').disabled).toBeFalse();
      conEmail.harness.fixture.destroy();

      panelSedeFicha = false;
      gestionFicha = true;
      const sinEmail = datosPorDefecto();
      sinEmail.alumno.email = '';
      const g = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos', sinEmail);
      boton(g.el(), 'Editar').click();
      await g.asentar();
      expect(g.el().querySelector('#email')).not.toBeNull();
      expect(g.comp.sinEmailParaGuardar).toBeFalse();
    });

    itSinReloj('ficha de su sede: los pagos se piden y se ven', async () => {
      panelSedeFicha = true;
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7', fichaDeSuSede());
      expect(m.comp.fichaDeOtraSede).toBeFalse();
      expect(m.comp.pestanas.map((p) => p.clave)).toContain('pagos');
    });
  });

  describe('sede (E9-1)', () => {
    itSinReloj('con una sola sede el carnet no enseña la sede ni «Cambiar»', async () => {
      gestionFicha = true;
      const datos = datosPorDefecto();
      datos.alumno.sedePrincipalId = 1;
      datos.alumno.sedePrincipalNombre = 'Central';
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datos);
      expect(m.el().querySelector('[data-dato="sede"]')).toBeNull();
      expect(m.el().querySelector('pn-cambiar-sede')).toBeNull();
    });

    itSinReloj('con varias sedes enseña la sede tras Estado y «Cambiar» solo a la gestión', async () => {
      permisosFicha = PERMISOS_VARIAS_SEDES;
      gestionFicha = true;
      const datos = datosPorDefecto();
      datos.alumno.sedePrincipalId = 1;
      datos.alumno.sedePrincipalNombre = 'Mollina';
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datos);
      const dato = m.el().querySelector('[data-dato="sede"]')!;
      expect(dato.previousElementSibling?.getAttribute('data-dato')).toBe('estado');
      expect(texto(dato, 'dt')).toBe('Sede');
      expect(texto(dato, '.ficha__sede span')).toBe('Mollina');
      expect(boton(dato, 'Cambiar')).toBeTruthy();
      boton(dato, 'Cambiar').click();
      await m.asentar();
      expect(m.el().querySelector('pn-cambiar-sede')).not.toBeNull();
      m.harness.fixture.destroy();

      gestionFicha = false;
      const m2 = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datos);
      expect(texto(m2.el(), '[data-dato="sede"] dd')).toBe('Mollina');
      expect(m2.el().querySelector('[data-dato="sede"] button')).toBeNull();
    });

    itSinReloj('«Añadir grupo…» con varias sedes pone la sede tras el nombre; con una, solo el nombre', async () => {
      permisosFicha = PERMISOS_VARIAS_SEDES;
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datosPorDefecto());
      const opciones = () => Array.from(bloque(m, 'TAEKWONDO').querySelectorAll<HTMLOptionElement>('select.deportes__anadir-grupo option')).map((o) => o.textContent!.trim());
      expect(opciones()).toContain('Taekwondo Martes y Jueves · Casariche');
      m.harness.fixture.destroy();

      permisosFicha = PERMISOS_UNA_SEDE;
      const m2 = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datosPorDefecto());
      const planas = Array.from(bloque(m2, 'TAEKWONDO').querySelectorAll<HTMLOptionElement>('select.deportes__anadir-grupo option')).map((o) => o.textContent!.trim());
      expect(planas).toContain('Taekwondo Martes y Jueves');
      expect(planas.some((t) => t.includes('·'))).toBeFalse();
    });

    itSinReloj('un alumno sin sede dice «Sin sede»', async () => {
      permisosFicha = PERMISOS_VARIAS_SEDES;
      const datos = datosPorDefecto();
      datos.alumno.sedePrincipalId = null;
      datos.alumno.sedePrincipalNombre = null;
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datos);
      expect(texto(m.el(), '[data-dato="sede"] dd')).toBe('Sin sede');
    });

    itSinReloj('al cambiarla cierra el panel, vuelve a leer la ficha y avisa', async () => {
      permisosFicha = PERMISOS_VARIAS_SEDES;
      gestionFicha = true;
      const m = await montar(FichaAlumnoComponent);
      const releer = spyOn(m.comp, 'cargarAlumno').and.callThrough();
      m.comp.cambiarSedeAbierto = true;
      m.comp.sedeCambiada('Estepa');
      await m.asentar();
      expect(m.comp.cambiarSedeAbierto).toBeFalse();
      expect(releer).toHaveBeenCalledWith(m.comp.alumnoId!);
      expect(m.swal.some((o: any) => JSON.stringify(o).includes('Sede cambiada a Estepa.'))).toBeTrue();
    });
  });

  describe('tarifa Padres e hijos (catálogo común, pendiente b)', () => {
    itSinReloj('manda el rol antes que la tarifa y para al primer error, sin avisar de éxito', async () => {
      const m = await montar(FichaAlumnoComponent);
      m.escrituras.length = 0;
      m.swal.length = 0;
      m.retener = (req) => req.request.url.endsWith('/rol-familiar');
      m.comp.onRolFamiliarModelChange('TAEKWONDO', 'PADRE');
      m.comp.onTipoTarifaModelChange('TAEKWONDO', 'PADRES_HIJOS');
      m.comp.applyTarifaChanges('TAEKWONDO');
      await m.asentar();
      expect(m.retenidas.length).toBe(1);
      m.retenidas[0].flush('El rol no vale.', { status: 400, statusText: 'Bad Request' });
      m.retener = null;
      await m.asentar();
      expect(m.escrituras.filter((e) => e.url.includes('/tipo-tarifa')).length).toBe(0);
      expect(m.swal.some((o: any) => JSON.stringify(o).includes('Tarifa actualizada'))).toBeFalse();
      expect(m.swal.some((o: any) => JSON.stringify(o).includes('El rol no vale.'))).toBeTrue();
    });

    itSinReloj('si el API responde {mensaje}, el aviso muestra el mensaje y no el objeto', async () => {
      const m = await montar(FichaAlumnoComponent);
      m.escrituras.length = 0;
      m.swal.length = 0;
      m.retener = (req) => req.request.url.endsWith('/rol-familiar');
      m.comp.onRolFamiliarModelChange('TAEKWONDO', 'PADRE');
      m.comp.onTipoTarifaModelChange('TAEKWONDO', 'PADRES_HIJOS');
      m.comp.applyTarifaChanges('TAEKWONDO');
      await m.asentar();
      m.retenidas[0].flush({ mensaje: 'Ese rol no existe.' }, { status: 400, statusText: 'Bad Request' });
      m.retener = null;
      await m.asentar();
      const aviso = m.swal.find((o: any) => o?.title === 'Error') as { text?: unknown } | undefined;
      expect(aviso?.text).toBe('Ese rol no existe.');
    });

    itSinReloj('con el rol guardado sigue con la tarifa', async () => {
      const m = await montar(FichaAlumnoComponent);
      m.escrituras.length = 0;
      m.comp.onRolFamiliarModelChange('TAEKWONDO', 'PADRE');
      m.comp.onTipoTarifaModelChange('TAEKWONDO', 'PADRES_HIJOS');
      m.comp.applyTarifaChanges('TAEKWONDO');
      await m.asentar();
      const urls = m.escrituras.map((e) => e.url);
      expect(urls.indexOf('/alumnos/7/deportes/TAEKWONDO/rol-familiar')).toBe(0);
      expect(urls.indexOf('/alumnos/7/deportes/TAEKWONDO/tipo-tarifa')).toBeGreaterThan(0);
    });
  });

  describe('barra', () => {
    itSinReloj('«Alumnos» lleva al listado; «1 de N» con anterior y siguiente; «Incluir inactivos» pide los ids con inactivos', async () => {
      const m = await montar(FichaAlumnoComponent);
      expect(m.el().querySelector('a.ficha__volver')!.getAttribute('href')).toBe('/alumnosListar');
      expect(texto(m.el(), '.ficha__posicion')).toBe('2 de 3');
      m.el().querySelector<HTMLButtonElement>('.ficha__siguiente')!.click();
      await m.asentar();
      expect(TestBed.inject(Router).url).toBe('/alumnosEditar/9');
      m.el().querySelector<HTMLButtonElement>('.ficha__anterior')!.click();
      await m.asentar();
      expect(TestBed.inject(Router).url).toBe('/alumnosEditar/7');
      const casilla = m.el().querySelector<HTMLInputElement>('#ficha-inactivos')!;
      expect(casilla.checked).toBeFalse();
      const ids: string[] = [];
      const original = m.http.match.bind(m.http);
      spyOn(m.http, 'match').and.callFake(((f: any) => {
        const lista = original(f);
        lista.filter((r) => r.request.url.endsWith('/alumnos/ids')).forEach((r) => ids.push(r.request.urlWithParams));
        return lista;
      }) as any);
      casilla.click();
      await m.asentar();
      expect(ids.some((u) => u.includes('incluirInactivos=true'))).toBeTrue();
    });

    itSinReloj('números grandes con miles: «1.044 de 1.200»', async () => {
      const datos = { ...datosPorDefecto(), ids: Array.from({ length: 1200 }, (_, i) => (i === 1043 ? 7 : 10000 + i)) };
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datos);
      expect(texto(m.el(), '.ficha__posicion')).toBe('1.044 de 1.200');
    });
  });

  // ---------------------------------------------------------------- pestañas

  describe('pestañas', () => {
    itSinReloj('tablist con Deportes, Pagos (con insignia de los cargos pendientes), Datos y contacto, Documentos y notas', async () => {
      const m = await montar(FichaAlumnoComponent);
      const lista = m.el().querySelector('[role="tablist"]')!;
      const tabs = Array.from(lista.querySelectorAll<HTMLElement>('[role="tab"]'));
      expect(tabs.map((t) => t.querySelector('.ficha__pestana-texto')!.textContent!.trim())).toEqual([
        'Deportes',
        'Pagos',
        'Datos y contacto',
        'Documentos y notas',
      ]);
      expect(texto(tabs[1], '.ficha__insignia')).toBe('3');
      expect(tabs[1].getAttribute('aria-label')).toBe('Pagos, 3 cargos vencidos');
      expect(tabs[0].getAttribute('aria-selected')).toBe('true');
      expect(tabs[0].tabIndex).toBe(0);
      expect(tabs[1].tabIndex).toBe(-1);
      const panel = m.el().querySelector<HTMLElement>('[role="tabpanel"]')!;
      expect(panel.id).toBe(tabs[0].getAttribute('aria-controls')!);
      expect(panel.getAttribute('aria-labelledby')).toBe(tabs[0].id);
    });

    itSinReloj('8b-C: con la marca, la pestaña activa y los secundarios llevan el acento; el principal, la tinta de la escuela', async () => {
      const m = await montar(FichaAlumnoComponent);
      TestBed.inject(AcentoEscuelaActual).poner(MOISKIMDO_PRUEBA);
      await m.asentar();
      const activa = getComputedStyle(m.el().querySelector('[role="tab"][aria-selected="true"]')!);
      expect(activa.color).withContext('pestaña activa: texto').toBe('rgb(1, 112, 127)');
      expect(activa.boxShadow).withContext('pestaña activa: subrayado').toContain('rgb(1, 112, 127)');
      const foto = getComputedStyle(boton(m.el(), 'Cambiar foto'));
      expect(foto.borderTopColor).withContext('«Cambiar foto»: borde').toBe('rgb(69, 149, 163)');
      expect(foto.color).withContext('«Cambiar foto»: texto').toBe('rgb(1, 112, 127)');
      const agregar = getComputedStyle(boton(m.el(), 'Agregar deporte'));
      expect(agregar.borderTopColor).withContext('«Agregar deporte»: borde').toBe('rgb(69, 149, 163)');
      expect(agregar.color).withContext('«Agregar deporte»: texto').toBe('rgb(1, 112, 127)');
      expect(m.el().querySelector<HTMLElement>('.pn')!.style.getPropertyValue('--pn-marca-primario-tinta'))
        .withContext('la ficha lleva el tema completo')
        .toBe('#1B2B2E');
    });

    itSinReloj('8b-C: las listas flotantes de Deportes (en el body) llevan el tema y el acento de la escuela', async () => {
      const m = await montar(FichaAlumnoComponent);
      TestBed.inject(AcentoEscuelaActual).poner(MOISKIMDO_PRUEBA);
      await m.asentar();
      const listas = Array.from(m.el().querySelectorAll<HTMLInputElement>('.deportes__control.admin-select-input, .admin-select-input')).map(
        (entrada) => document.getElementById(entrada.getAttribute('aria-controls')!)!
      ).filter((lista) => lista.classList.contains('ficha-desplegable'));
      expect(listas.length).toBeGreaterThan(0);
      for (const lista of listas) {
        expect(lista.style.getPropertyValue('--pn-acento')).toBe('#01707F');
        expect(lista.style.getPropertyValue('--pn-acento-suave')).toBe('#D5F5FC');
        expect(lista.style.getPropertyValue('--pn-marca-primario-tinta')).toBe('#1B2B2E');
      }
      const opcion = listas[0].querySelector<HTMLElement>('.admin-select-option')!;
      opcion.classList.add('is-selected');
      const elegida = getComputedStyle(opcion);
      expect(elegida.color).withContext('opción elegida: texto').toBe('rgb(1, 112, 127)');
      expect(elegida.backgroundColor).withContext('opción elegida: fondo').toBe('rgb(213, 245, 252)');

      TestBed.inject(AcentoEscuelaActual).poner(null);
      await m.asentar();
      expect(listas[0].style.getPropertyValue('--pn-acento')).withContext('sin marca: las quita').toBe('');
    });

    itSinReloj('flechas, Inicio y Fin mueven la pestaña y el foco; la pestaña queda en la dirección', async () => {
      const m = await montar(FichaAlumnoComponent);
      document.body.appendChild(m.el());
      const router = TestBed.inject(Router);
      const tabs = () => Array.from(m.el().querySelectorAll<HTMLElement>('[role="tab"]'));
      tabs()[0].focus();
      tabs()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await m.asentar();
      expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
      expect(document.activeElement).toBe(tabs()[1]);
      expect(router.url).toBe('/alumnosEditar/7?pestana=pagos');
      tabs()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
      await m.asentar();
      expect(document.activeElement).toBe(tabs()[3]);
      expect(router.url).toBe('/alumnosEditar/7?pestana=documentos');
      tabs()[3].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await m.asentar();
      expect(document.activeElement).toBe(tabs()[0]);
      expect(router.url).toBe('/alumnosEditar/7');
      tabs()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      await m.asentar();
      expect(document.activeElement).toBe(tabs()[3]);
      tabs()[3].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
      await m.asentar();
      expect(document.activeElement).toBe(tabs()[0]);
      m.el().remove();
    });

    itSinReloj('se vuelve a la pestaña de la dirección y se conserva al pasar al alumno siguiente', async () => {
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=pagos');
      expect(m.el().querySelector('[role="tab"][aria-selected="true"]')!.id).toBe('ficha-pestana-pagos');
      expect(m.el().querySelector('[role="tabpanel"] app-ficha-pagos')).not.toBeNull();
      m.el().querySelector<HTMLButtonElement>('.ficha__siguiente')!.click();
      await m.asentar();
      expect(TestBed.inject(Router).url).toBe('/alumnosEditar/9?pestana=pagos');
      expect(m.el().querySelector('[role="tab"][aria-selected="true"]')!.id).toBe('ficha-pestana-pagos');
    });

    itSinReloj('una pestaña desconocida en la dirección abre Deportes', async () => {
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=otra');
      expect(m.el().querySelector('[role="tab"][aria-selected="true"]')!.id).toBe('ficha-pestana-deportes');
    });

    describe('cambio solo de `?pestana=` con Salud a medias (no pasa por `canDeactivate`)', () => {
      const CANCELA = { confirmado: false, valor: null };
      const CONFIRMA = { confirmado: true, valor: null };

      function editarSalud(m: Montaje<FichaAlumnoComponent>) {
        const salud = m.comp.bloqueSalud!;
        salud.saludAbierta = true;
        salud.salud = { alumnoId: 7, registrado: true, tieneDiscapacidad: false, discapacidadTipos: [], discapacidadOtra: null,
          lesionEnfermedad: null, descripcion: null, impideActividad: null, impideDetalle: null, alergias: null };
        salud.editar(); salud.formulario!.alergias = 'Dato ficticio';
        return salud;
      }

      async function navegar(m: Montaje<FichaAlumnoComponent>, url: string): Promise<void> {
        await TestBed.inject(Router).navigateByUrl(url);
        await m.asentar();
      }

      itSinReloj('cancelar sigue en la pestaña, conserva lo escrito y restaura la dirección con un solo diálogo', async () => {
        const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos');
        const salud = editarSalud(m);
        const confirmar = spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.resolveTo(CANCELA);
        await navegar(m, '/alumnosEditar/7?pestana=pagos');
        expect(m.comp.pestana).toBe('datos');
        expect(m.comp.bloqueSalud).toBe(salud);
        expect(salud.formulario!.alergias).toBe('Dato ficticio');
        expect(TestBed.inject(Router).url).toBe('/alumnosEditar/7?pestana=datos');
        expect(confirmar).toHaveBeenCalledTimes(1);
        expect(confirmar.calls.mostRecent().args[0].nombre).toBe('salir-sin-guardar');
      });

      itSinReloj('confirmar cambia de pestaña, descarta y deja la dirección pedida', async () => {
        const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos');
        const salud = editarSalud(m);
        const confirmar = spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.resolveTo(CONFIRMA);
        await navegar(m, '/alumnosEditar/7?pestana=pagos');
        expect(m.comp.pestana).toBe('pagos');
        expect(salud.formulario).toBeNull();
        expect(TestBed.inject(Router).url).toBe('/alumnosEditar/7?pestana=pagos');
        expect(m.el().querySelector('[role="tab"][aria-selected="true"]')!.id).toBe('ficha-pestana-pagos');
        expect(confirmar).toHaveBeenCalledTimes(1);
      });

      itSinReloj('una pestaña desconocida también pregunta y, al cancelar, se restaura la dirección', async () => {
        const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos');
        const salud = editarSalud(m);
        const confirmar = spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.resolveTo(CANCELA);
        await navegar(m, '/alumnosEditar/7?pestana=otra');
        expect(m.comp.pestana).toBe('datos');
        expect(salud.cambios).toBe(1);
        expect(TestBed.inject(Router).url).toBe('/alumnosEditar/7?pestana=datos');
        expect(confirmar).toHaveBeenCalledTimes(1);
      });

      itSinReloj('Atrás del navegador: cancelar conserva la edición y restaura la dirección', async () => {
        const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=pagos');
        await navegar(m, '/alumnosEditar/7?pestana=datos');
        const salud = editarSalud(m);
        const confirmar = spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.resolveTo(CANCELA);
        TestBed.inject(Router).setUpLocationChangeListener();
        TestBed.inject(Location).back();
        await m.asentar();
        expect(m.comp.pestana).toBe('datos');
        expect(salud.formulario!.alergias).toBe('Dato ficticio');
        expect(TestBed.inject(Router).url).toBe('/alumnosEditar/7?pestana=datos');
        expect(TestBed.inject(Location).path()).toBe('/alumnosEditar/7?pestana=datos');
        expect(confirmar).toHaveBeenCalledTimes(1);
      });

      itSinReloj('con el diálogo abierto no se abre otro y al confirmar vale la última pestaña pedida', async () => {
        const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos');
        const salud = editarSalud(m);
        let responder!: (r: typeof CONFIRMA) => void;
        const confirmar = spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.returnValue(new Promise((r) => (responder = r)));
        await navegar(m, '/alumnosEditar/7?pestana=pagos');
        await navegar(m, '/alumnosEditar/7?pestana=documentos');
        expect(confirmar).toHaveBeenCalledTimes(1);
        expect(m.comp.pestana).toBe('datos');
        responder(CONFIRMA);
        await m.asentar();
        expect(m.comp.pestana).toBe('documentos');
        expect(TestBed.inject(Router).url).toBe('/alumnosEditar/7?pestana=documentos');
        expect(salud.formulario).toBeNull();
      });

      itSinReloj('mientras guarda no pregunta, no cambia de pestaña y restaura la dirección', async () => {
        const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos');
        const salud = editarSalud(m);
        salud.guardando = true;
        const confirmar = spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.resolveTo(CONFIRMA);
        await navegar(m, '/alumnosEditar/7?pestana=pagos');
        expect(m.comp.pestana).toBe('datos');
        expect(m.comp.bloqueSalud).toBe(salud);
        expect(salud.guardando).toBeTrue();
        expect(salud.formulario!.alergias).toBe('Dato ficticio');
        expect(TestBed.inject(Router).url).toBe('/alumnosEditar/7?pestana=datos');
        expect(confirmar).not.toHaveBeenCalled();
      });

      itSinReloj('sin `?pestana=` no hay otra pestaña pedida: no pregunta y conserva la edición', async () => {
        const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos');
        const salud = editarSalud(m);
        const confirmar = spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.resolveTo(CONFIRMA);
        await navegar(m, '/alumnosEditar/7');
        expect(m.comp.pestana).toBe('datos');
        expect(salud.formulario!.alergias).toBe('Dato ficticio');
        expect(TestBed.inject(Router).url).toBe('/alumnosEditar/7?pestana=datos');
        expect(confirmar).not.toHaveBeenCalled();
      });

      itSinReloj('sin cambios de Salud la dirección cambia de pestaña sin preguntar', async () => {
        const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos');
        const confirmar = spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.resolveTo(CANCELA);
        await navegar(m, '/alumnosEditar/7?pestana=pagos');
        expect(m.comp.pestana).toBe('pagos');
        expect(confirmar).not.toHaveBeenCalled();
      });
    });
  });

  // ---------------------------------------------------------------- acciones: lo mismo que hoy

  describe('cada acción, igual que hoy (mismo endpoint, cuerpo y diálogos)', () => {
    async function igual(
      hoy: (m: Montaje<FichaBasePrueba>) => void | Promise<void>,
      nueva: (m: Montaje<FichaAlumnoComponent>) => void | Promise<void>,
      resultados: any[],
      esperado: Partial<Escritura>[],
      datos?: () => Datos
    ): Promise<void> {
      const r = await comparar(hoy, nueva, resultados, datos);
      expect(r.nueva.escrituras).withContext('escrituras').toEqual(r.hoy.escrituras);
      expect(r.nueva.swal).withContext('diálogos').toEqual(r.hoy.swal);
      expect(r.hoy.escrituras.length).withContext('el caso escribe algo').toBe(esperado.length);
      esperado.forEach((e, i) => expect(r.nueva.escrituras[i]).toEqual(jasmine.objectContaining(e)));
    }

    itSinReloj('agregar deporte (panel lateral del panel nuevo, 8b-D2b)', async () => {
      await igual(
        async (m) => {
          m.comp.abrirModalAgregarDeporte();
          await m.asentar();
          m.comp.agregarDeporte();
        },
        async (m) => {
          boton(m.el(), 'Agregar deporte').click();
          await m.asentar();
          expect(document.querySelector('#agregarDeporteModal')).withContext('sin el diálogo de hoy').toBeNull();
          const panel = document.querySelector<HTMLDialogElement>('dialog.pn-panel');
          expect(panel?.open).withContext('el panel lateral, abierto').toBeTrue();
          boton(panel!, 'Agregar Deporte').click();
        },
        [],
        [{ metodo: 'POST', url: '/alumnos/7/deportes' }]
      );
    });

    itSinReloj('marcar principal', async () => {
      await igual(
        (m) => m.comp.marcarDeportePrincipal('KICKBOXING'),
        (m) => boton(bloque(m, 'KICKBOXING'), 'Marcar principal').click(),
        [],
        [{ metodo: 'PUT', url: '/alumnos/7/deportes/KICKBOXING/principal' }]
      );
    });

    itSinReloj('desactivar deporte', async () => {
      await igual(
        (m) => m.comp.desactivarDeporte('KICKBOXING'),
        (m) => boton(bloque(m, 'KICKBOXING'), 'Desactivar').click(),
        [{ isConfirmed: true }],
        [{ metodo: 'PUT', url: '/alumnos/7/deportes/KICKBOXING/desactivar' }]
      );
    });

    itSinReloj('activar deporte', async () => {
      await igual(
        (m) => m.comp.activarDeporte('PILATES'),
        (m) => boton(bloque(m, 'PILATES'), 'Activar').click(),
        [{ isConfirmed: true }],
        [{ metodo: 'PUT', url: '/alumnos/7/deportes/PILATES/activar' }]
      );
    });

    itSinReloj('eliminar deporte (elegir «Eliminar completamente»)', async () => {
      await igual(
        (m) => m.comp.removerDeporte('KICKBOXING'),
        (m) => boton(bloque(m, 'KICKBOXING'), 'Eliminar deporte').click(),
        [{ isDenied: true }],
        [{ metodo: 'DELETE', url: '/alumnos/7/deportes/KICKBOXING' }]
      );
    });

    itSinReloj('dar de baja desde la cabecera de Deportes y desde «⋯»', async () => {
      await igual(
        (m) => m.comp.eliminarODarDeBajaAlumno(),
        (m) => boton(m.el().querySelector('.deportes__cabecera')!, 'Dar de baja').click(),
        [{ isConfirmed: true }],
        [{ metodo: 'PUT', url: '/alumnos/7/baja' }]
      );
      await igual(
        (m) => m.comp.eliminarODarDeBajaAlumno(),
        async (m) => {
          m.el().querySelector<HTMLButtonElement>('.ficha__mas')!.click();
          await m.asentar();
          boton(m.el().querySelector('.ficha__menu')!, 'Dar de baja o eliminar…').click();
        },
        [{ isConfirmed: true }],
        [{ metodo: 'PUT', url: '/alumnos/7/baja' }]
      );
    });

    itSinReloj('eliminar alumno desde «⋯» con las dos confirmaciones de hoy', async () => {
      await igual(
        (m) => m.comp.eliminarODarDeBajaAlumno(),
        async (m) => {
          m.el().querySelector<HTMLButtonElement>('.ficha__mas')!.click();
          await m.asentar();
          boton(m.el().querySelector('.ficha__menu')!, 'Dar de baja o eliminar…').click();
        },
        [{ isDenied: true }, { isConfirmed: true }],
        [{ metodo: 'DELETE', url: '/alumnos/7' }]
      );
    });

    itSinReloj('dar de alta a un alumno de baja', async () => {
      const deBaja = (): Datos => {
        const d = datosPorDefecto();
        d.deportes = d.deportes.map((x) => ({ ...x, activo: false }));
        d.alumno = { ...d.alumno, activo: false, deportes: d.deportes };
        return d;
      };
      await igual(
        (m) => m.comp.eliminarODarDeBajaAlumno(),
        (m) => boton(m.el().querySelector('.deportes__cabecera')!, 'Dar de alta').click(),
        [{ isConfirmed: true }, { isConfirmed: true, value: 'PILATES' }],
        [{ metodo: 'PUT', url: '/alumnos/7/deportes/PILATES/activar' }],
        deBaja
      );
    });

    itSinReloj('actualizar grado (diálogo del panel nuevo, 8b-D2b)', async () => {
      await igual(
        async (m) => {
          m.comp.abrirModalActualizarGrado('TAEKWONDO');
          await m.asentar();
          m.comp.nuevoGradoActualizar = 'AMARILLO';
          m.comp.fechaGradoActualizar = fechaHoyMadrid(); // otro grado: la fecha propuesta es la de hoy
          m.comp.actualizarGradoDeporte();
        },
        async (m) => {
          boton(bloque(m, 'TAEKWONDO'), 'Actualizar grado').click();
          await m.asentar();
          expect(document.querySelector('#actualizarGradoModal')).withContext('sin el diálogo de hoy').toBeNull();
          const d = document.querySelector<HTMLDialogElement>('dialog.pn-dialogo')!;
          expect(d.querySelector('h2')!.textContent!.trim()).toBe('Actualizar Grado - Taekwondo');
          elegirEnDialogo(d, 'AMARILLO');
          boton(d, 'Actualizar Grado').click();
        },
        [],
        [
          { metodo: 'PUT', url: '/alumnos/7/deportes/TAEKWONDO/grado' },
          { metodo: 'PUT', url: '/alumnos/7/deportes/TAEKWONDO/fecha-grado' },
        ]
      );
    });

    itSinReloj('apto para examen', async () => {
      await igual(
        (m) => m.comp.actualizarAptoParaExamen('TAEKWONDO', { target: { checked: true } }),
        (m) => bloque(m, 'TAEKWONDO').querySelector<HTMLInputElement>('input[id^="aptoExamen-"]')!.click(),
        [],
        [{ metodo: 'PUT', url: '/alumnos/7/deportes/TAEKWONDO/apto-examen' }]
      );
    });

    itSinReloj('agregar a convocatoria, pasar por recompensa y añadir derecho de examen', async () => {
      await igual(
        (m) => m.comp.abrirModalConvocatoriasPorDeporte('KICKBOXING'),
        (m) => boton(bloque(m, 'KICKBOXING'), 'Agregar a convocatoria').click(),
        [{ isConfirmed: true, value: '60' }],
        [{ metodo: 'POST' }]
      );
      await igual(
        (m) => m.comp.pasarGradoConDerechoExamen('KICKBOXING'),
        (m) => boton(bloque(m, 'KICKBOXING'), 'Añadir derecho de examen').click(),
        [{ isConfirmed: true }],
        [{ metodo: 'POST' }]
      );
      const aptoTkd = (): Datos => {
        const d = datosPorDefecto();
        d.deportes[0].aptoParaExamen = true;
        return d;
      };
      await igual(
        (m) => m.comp.pasarGradoPorRecompensa('TAEKWONDO'),
        (m) => boton(bloque(m, 'TAEKWONDO'), 'Pasar por recompensa').click(),
        [{ isConfirmed: true }],
        [{ metodo: 'POST' }],
        aptoTkd
      );
    });

    itSinReloj('fecha de grado, tarifa, licencia y alta con «Aplicar cambios»', async () => {
      const cambiar = (raiz: ParentNode, selector: string, valor: string, evento = 'change') => {
        const campo = raiz.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
        campo.value = valor;
        campo.dispatchEvent(new Event(evento, { bubbles: true }));
      };
      await igual(
        (m) => {
          m.comp.onFechaGradoChange('TAEKWONDO', { target: { value: '2024-01-15' } } as any);
          m.comp.applyGradoChanges('TAEKWONDO');
        },
        async (m) => {
          cambiar(bloque(m, 'TAEKWONDO'), 'input[id^="fechaGrado-"]', '2024-01-15');
          await m.asentar();
          boton(bloque(m, 'TAEKWONDO').querySelector('[data-caja="grado"]')!, 'Aplicar cambios').click();
        },
        [],
        [{ metodo: 'PUT', url: '/alumnos/7/deportes/TAEKWONDO/fecha-grado' }]
      );
      await igual(
        (m) => {
          m.comp.onTipoTarifaModelChange('TAEKWONDO', 'ADULTO');
          m.comp.onCuantiaTarifaModelChange('TAEKWONDO', 31);
          m.comp.applyTarifaChanges('TAEKWONDO');
        },
        async (m) => {
          cambiar(bloque(m, 'TAEKWONDO'), 'select[id^="tipoTarifa-"]', 'ADULTO');
          await m.asentar();
          cambiar(bloque(m, 'TAEKWONDO'), 'input[id^="cuantiaTarifa-"]', '31', 'input');
          await m.asentar();
          boton(bloque(m, 'TAEKWONDO').querySelector('[data-caja="tarifa"]')!, 'Aplicar cambios').click();
        },
        [],
        [
          { metodo: 'PUT', url: '/alumnos/7/deportes/TAEKWONDO/tipo-tarifa' },
          { metodo: 'PUT' },
        ]
      );
      await igual(
        (m) => {
          m.comp.onNumeroLicenciaChange('TAEKWONDO', { target: { value: '4321' } } as any);
          m.comp.applyLicenciaChanges('TAEKWONDO');
        },
        async (m) => {
          cambiar(bloque(m, 'TAEKWONDO'), 'input[id^="numeroLicencia-"]', '4321', 'input');
          await m.asentar();
          boton(bloque(m, 'TAEKWONDO').querySelector('[data-caja="licencia"]')!, 'Aplicar cambios').click();
        },
        [],
        [{ metodo: 'PUT' }]
      );
      await igual(
        (m) => {
          m.comp.onFechaAltaChange('KICKBOXING', { target: { value: '2022-11-01' } } as any);
          m.comp.applyEstadisticasChanges('KICKBOXING');
        },
        async (m) => {
          cambiar(bloque(m, 'KICKBOXING'), 'input[id^="fechaAlta-"]', '2022-11-01');
          await m.asentar();
          boton(bloque(m, 'KICKBOXING').querySelector('[data-caja="alta"]')!, 'Aplicar cambios').click();
        },
        [],
        [{ metodo: 'PUT' }]
      );
    });

    itSinReloj('competidor (con licencia) y cancelar cambios sin enviar nada', async () => {
      await igual(
        (m) => {
          m.comp.onCompetidorChange('TAEKWONDO', { target: { checked: true } } as any);
          m.comp.applyCompetidorChanges('TAEKWONDO');
        },
        async (m) => {
          bloque(m, 'TAEKWONDO').querySelector<HTMLInputElement>('input[id^="competidor-"]')!.click();
          await m.asentar();
          boton(bloque(m, 'TAEKWONDO').querySelector('[data-caja="competidor"]')!, 'Aplicar cambios').click();
        },
        [],
        [{ metodo: 'PUT' }]
      );
      const m = await montar(FichaAlumnoComponent);
      const campo = bloque(m, 'TAEKWONDO').querySelector<HTMLInputElement>('input[id^="fechaGrado-"]')!;
      campo.value = '2024-01-15';
      campo.dispatchEvent(new Event('change'));
      await m.asentar();
      boton(bloque(m, 'TAEKWONDO').querySelector('[data-caja="grado"]')!, 'Cancelar').click();
      await m.asentar();
      expect(m.escrituras).toEqual([]);
      expect(m.comp.hasPendingGradoChanges('TAEKWONDO')).toBeFalse();
    });

    itSinReloj('grupos y turnos: quitar y añadir', async () => {
      await igual(
        (m) => m.comp.eliminarGrupoAlumno(1),
        (m) => boton(bloque(m, 'TAEKWONDO'), 'Quitar el grupo Taekwondo Lunes y Miércoles').click(),
        [],
        [{ metodo: 'DELETE', url: '/alumnos/7/grupos/1' }]
      );
      await igual(
        (m) => m.comp.agregarGrupoAlumno(2),
        async (m) => {
          const s = bloque(m, 'TAEKWONDO').querySelector<HTMLSelectElement>('select.deportes__anadir-grupo')!;
          s.value = '2';
          s.dispatchEvent(new Event('change'));
        },
        [],
        [{ metodo: 'POST', url: '/alumnos/7/grupos/2' }]
      );
      await igual(
        (m) => m.comp.eliminarTurnoAlumno(1),
        (m) => boton(bloque(m, 'TAEKWONDO'), 'Quitar el turno Lunes 17:00 - 18:00').click(),
        [],
        [{ metodo: 'DELETE', url: '/alumnos/7/turnos/1' }]
      );
      await igual(
        (m) => m.comp.agregarTurnoAlumno(10),
        async (m) => {
          const s = bloque(m, 'TAEKWONDO').querySelector<HTMLSelectElement>('select.deportes__anadir-turno')!;
          s.value = '10';
          s.dispatchEvent(new Event('change'));
        },
        [],
        [{ metodo: 'POST', url: '/alumnos/7/turnos/10' }]
      );
    });

    itSinReloj('foto: quitar y cambiar', async () => {
      const conFoto = (): Datos => {
        const d = datosPorDefecto();
        d.alumno = { ...d.alumno, fotoAlumno: { id: 5, nombre: 'f.webp', url: `${API}/alumnos/7/imagen` } };
        return d;
      };
      await igual(
        (m) => m.comp.eliminarFoto(7),
        (m) => boton(m.el(), 'Quitar').click(),
        [],
        [{ metodo: 'DELETE', url: '/alumnos/7/imagen' }],
        conFoto
      );
      const bytesPng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
      leerFicherosEnLaZona({ 'foto-ficticia.png': bytesPng });
      const png = () => new File([bytesPng], 'foto-ficticia.png', { type: 'image/png' });
      const elegir = async (input: HTMLInputElement, m: Montaje<any>) => {
        const dt = new DataTransfer();
        dt.items.add(png());
        input.files = dt.files;
        input.dispatchEvent(new Event('change'));
        await new Promise((r) => setTimeout(r, 30));
        await m.asentar();
      };
      await igual(
        (m) => elegir(m.el().querySelector<HTMLInputElement>('#inputFile')!, m),
        (m) => elegir(m.el().querySelector<HTMLInputElement>('input[type="file"][accept="image/*"]')!, m),
        [],
        [{ metodo: 'PUT', url: '/alumnos/7' }]
      );
    });

    itSinReloj('documentos: subir, eliminar, descargar, ver y ver más', async () => {
      const bytesPdf = new TextEncoder().encode('%PDF-1.4 ficticio');
      leerFicherosEnLaZona({ 'documento-ficticio.pdf': bytesPdf });
      const pdf = () => new File([bytesPdf], 'documento-ficticio.pdf', { type: 'application/pdf' });
      const subir = async (input: HTMLInputElement, m: Montaje<any>) => {
        const dt = new DataTransfer();
        dt.items.add(pdf());
        input.files = dt.files;
        input.dispatchEvent(new Event('change'));
        await new Promise((r) => setTimeout(r, 30));
        await m.asentar();
      };
      await igual(
        (m) => subir(m.el().querySelector<HTMLInputElement>('#docFile')!, m),
        async (m) => {
          await pestana(m, 'Documentos y notas');
          await subir(m.el().querySelector<HTMLInputElement>('input[type="file"]:not([accept="image/*"])')!, m);
        },
        [],
        [{ metodo: 'POST', url: '/alumnos/7/documentos' }]
      );
      await igual(
        (m) => m.comp.eliminarDocumento(900),
        async (m) => {
          await pestana(m, 'Documentos y notas');
          boton(m.el(), 'Eliminar documento-ficticio-1.pdf').click();
        },
        [{ isConfirmed: true }],
        [{ metodo: 'DELETE', url: '/alumnos/7/documentos/900' }]
      );
      const m = await montar(FichaAlumnoComponent);
      await pestana(m, 'Documentos y notas');
      const descargar = spyOn(m.comp, 'descargarDocumento');
      const abrir = spyOn(m.comp, 'abrirDocumento');
      boton(m.el(), 'Descargar documento-ficticio-1.pdf').click();
      boton(m.el(), 'Ver documento-ficticio-1.pdf').click();
      expect(descargar).toHaveBeenCalledWith(jasmine.objectContaining({ id: 900 }));
      expect(abrir).toHaveBeenCalledWith(jasmine.objectContaining({ id: 900 }));
      expect(m.el().querySelectorAll('.documentos__documento').length).toBe(5);
      boton(m.el(), 'Ver 1 más').click();
      await m.asentar();
      expect(m.el().querySelectorAll('.documentos__documento').length).toBe(6);
    });

    itSinReloj('WhatsApp desde el carnet y desde Documentos: el selector de teléfono y su panel lateral (8b-D2b)', async () => {
      await igual(
        (m) => m.comp.abrirWhatsApp(),
        (m) => m.el().querySelector<HTMLButtonElement>('.ficha__accion--whatsapp')!.click(),
        [{ isConfirmed: true }],
        []
      );
      const m = await montar(FichaAlumnoComponent);
      m.resultados = [{ isConfirmed: true }];
      await pestana(m, 'Documentos y notas');
      boton(m.el().querySelector('app-ficha-documentos')!, 'WhatsApp').click();
      await m.asentar();
      expect(document.querySelector('dialog.pn-panel h2')?.textContent?.trim()).withContext('panel de WhatsApp').toBe('Enviar WhatsApp');
    });

    itSinReloj('información adicional: guardar observaciones', async () => {
      await igual(
        (m) => {
          m.comp.observacionesDraft = 'Otra nota inventada';
          m.comp.guardarObservaciones();
        },
        async (m) => {
          await pestana(m, 'Documentos y notas');
          const area = m.el().querySelector<HTMLTextAreaElement>('#observaciones')!;
          area.value = 'Otra nota inventada';
          area.dispatchEvent(new Event('input'));
          await m.asentar();
          boton(m.el(), 'Guardar observaciones').click();
        },
        [],
        [{ metodo: 'PUT', url: '/alumnos/7/observaciones', cuerpo: { observaciones: 'Otra nota inventada', antes: { observaciones: 'Nota inventada' } } }]
      );
    });

    itSinReloj('baja general: al volver a la pestaña el campo enseña lo escrito sin guardar, también vaciado', async () => {
      const datos = datosPorDefecto();
      datos.alumno.fechaBaja = '2026-05-10';
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datos);
      m.comp.toggleEditBasicInfo();
      await pestana(m, 'Documentos y notas');
      const campo = () => m.el().querySelector<HTMLInputElement>('#fechaBaja')!;
      expect(campo().value).toBe('2026-05-10');
      for (const escrito of ['2026-06-20', '']) {
        campo().value = escrito;
        campo().dispatchEvent(new Event('change'));
        await pestana(m, 'Deportes');
        await pestana(m, 'Documentos y notas');
        expect(campo().value).toBe(escrito);
      }
    });

    itSinReloj('Salud no existe en anonimizada e Información personal no muestra discapacidad', async () => {
      const datos = datosPorDefecto(); datos.alumno.alumnoEliminado = true;
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos', datos);
      expect(m.el().querySelector('pn-ficha-salud section')).toBeNull();
      expect(m.el().querySelector('#salud-titulo')).toBeNull();
      m.http.expectNone(r => r.url.endsWith('/salud'));
      m.comp.toggleEditBasicInfo(); await m.asentar();
      expect(m.el().querySelector('#tieneDiscapacidad')).toBeNull();
      expect(texto(m.el(), '#alumno-informacion-personal')).not.toContain('Discapacidad');
    });

    itSinReloj('Salud anterior/siguiente: cancelar conserva alumno y confirmar descarta', async () => {
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos');
      const salud = m.comp.bloqueSalud!;
      salud.saludAbierta = true;
      salud.salud = { alumnoId: 7, registrado: true, tieneDiscapacidad: false, discapacidadTipos: [], discapacidadOtra: null,
        lesionEnfermedad: null, descripcion: null, impideActividad: null, impideDetalle: null, alergias: null };
      salud.editar(); salud.formulario!.alergias = 'Dato ficticio';
      const confirmar = spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.resolveTo({ confirmado: false, valor: null });
      m.comp.irAlSiguiente(); await m.asentar();
      expect(m.comp.alumnoId).toBe(7); expect(salud.formulario!.alergias).toBe('Dato ficticio');
      confirmar.and.resolveTo({ confirmado: true, valor: null });
      m.comp.irAlAnterior(); await m.asentar();
      expect(m.comp.alumnoId).toBe(3); expect(salud.formulario).toBeNull();
    });

    itSinReloj('Salud confirma al salir o cambiar de pestaña; cancelar conserva edición', async () => {
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos');
      const salud = m.comp.bloqueSalud!;
      salud.saludAbierta = true;
      salud.salud = { alumnoId: 7, registrado: true, tieneDiscapacidad: false, discapacidadTipos: [], discapacidadOtra: null,
        lesionEnfermedad: null, descripcion: null, impideActividad: null, impideDetalle: null, alergias: null };
      salud.editar(); salud.formulario!.alergias = 'Dato ficticio';
      const confirmar = spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.resolveTo({ confirmado: false, valor: null });
      expect(await m.comp.puedeSalir()).toBeFalse(); expect(salud.formulario!.alergias).toBe('Dato ficticio');
      m.comp.cambiarPestana('deportes'); await m.asentar();
      expect(m.comp.pestana).toBe('datos'); expect(salud.cambios).toBe(1);
      confirmar.and.resolveTo({ confirmado: true, valor: null });
      m.comp.cambiarPestana('deportes'); await m.asentar();
      expect(m.comp.pestana).toBe('deportes'); expect(salud.formulario).toBeNull();
    });

    describe('ventana de conflicto de Salud (pieza 5)', () => {
      const MOTIVO = 'Otra persona ha cambiado los datos de salud de este alumno.';
      const salud = (cambios: object = {}) => ({
        alumnoId: 7, registrado: true, tieneDiscapacidad: false, discapacidadTipos: [], discapacidadOtra: null, lesionEnfermedad: null,
        descripcion: null, impideActividad: null, impideDetalle: null, alergias: null, ...cambios,
      });
      const ventanas = () => Array.from(document.querySelectorAll<HTMLElement>('pn-dialogo-conflicto'));
      const confirmacion = () => document.querySelector<HTMLDialogElement>('dialog.pn-dialogo');
      const errores = () => TestBed.inject(AvisosService).lista().filter((a) => a.tipo === 'error').map((a) => a.texto);
      const responder = async (m: Montaje<FichaAlumnoComponent>, metodo: string, final: string, contestar: (r: TestRequest) => void) => {
        const i = m.retenidas.findIndex((r) => r.request.method === metodo && r.request.url.endsWith(final));
        expect(i).withContext(`${metodo} ${final}`).toBeGreaterThanOrEqual(0);
        contestar(m.retenidas.splice(i, 1)[0]);
        await m.asentar();
      };
      const rechazar = (mensaje: string) => (r: TestRequest) =>
        r.flush({ mensaje, codigo: 'EDICION_SIMULTANEA', campos: [] }, { status: 409, statusText: 'Conflict' });

      async function editandoSalud(): Promise<Montaje<FichaAlumnoComponent>> {
        const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos');
        (TestBed.inject(ConflictoEdicionService) as unknown as { cargarComponente: () => Promise<unknown> }).cargarComponente = () =>
          Promise.resolve(DialogoConflictoComponent);
        m.retener = (r) => r.request.url.endsWith('/salud') || r.request.method === 'PUT';
        m.comp.bloqueSalud!.conmutarSalud();
        await m.asentar();
        await responder(m, 'GET', '/salud', (r) => r.flush(salud()));
        m.comp.bloqueSalud!.editar();
        m.comp.bloqueSalud!.formulario!.alergias = 'Lo mío';
        await m.asentar();
        return m;
      }
      async function conVentana(): Promise<Montaje<FichaAlumnoComponent>> {
        const m = await editandoSalud();
        boton(m.el().querySelector('.ficha__guardar')!, 'Guardar').click();
        await m.asentar();
        await responder(m, 'PUT', '/salud', rechazar(MOTIVO));
        await responder(m, 'GET', '/salud', (r) => r.flush(salud({ alergias: 'Lo suyo' })));
        expect(ventanas().length).toBe(1);
        return m;
      }

      itSinReloj('salir pregunta encima: «Seguir editando» deja la ventana usable y se puede guardar', async () => {
        const m = await conVentana();
        const salir = m.comp.puedeSalir();
        await m.asentar();
        expect(confirmacion()!.open).toBeTrue();
        expect(confirmacion()!.contains(document.activeElement)).withContext('el foco, en la de arriba').toBeTrue();
        boton(confirmacion()!, 'Seguir editando').click();
        await m.asentar();
        expect(await salir).toBeFalse();
        expect(confirmacion()).toBeNull();
        const ventana = ventanas()[0];
        expect(ventana.querySelector('dialog')!.open).toBeTrue();
        expect(ventana.contains(document.activeElement)).withContext('el foco vuelve a la ventana').toBeTrue();
        ventana.querySelector<HTMLInputElement>('input')!.click();
        await m.asentar();
        ventana.querySelector<HTMLButtonElement>('.conflicto__guardar')!.click();
        await m.asentar();
        await responder(m, 'PUT', '/salud', (r) => {
          const { antes, ...valores } = r.request.body;
          expect([valores.alergias, antes.alergias]).toEqual(['Lo mío', 'Lo suyo']);
          r.flush(salud({ alergias: 'Lo mío' }));
        });
        expect(ventanas()).toEqual([]);
        expect(m.comp.bloqueSalud!.salud!.alergias).toBe('Lo mío');
        expect(await m.comp.puedeSalir()).toBeTrue();
      });

      itSinReloj('«Salir sin guardar» cierra las dos, borra los datos y el motivo sigue a la vista en el otro alumno', async () => {
        const m = await conVentana();
        const bloque = m.comp.bloqueSalud!;
        m.comp.irAlSiguiente();
        await m.asentar();
        expect(m.comp.alumnoId).toBe(7);
        boton(confirmacion()!, 'Salir sin guardar').click();
        await m.asentar();
        expect(confirmacion()).toBeNull();
        expect(ventanas()).toEqual([]);
        expect(m.comp.alumnoId).toBe(9);
        expect([bloque.salud, bloque.formulario]).toEqual([null, null]);
        expect(m.comp.bloqueSalud?.salud ?? null).toBeNull();
        expect(m.retenidas).withContext('ni lecturas ni envíos de más').toEqual([]);
        expect(errores()).toEqual([MOTIVO]);
      });

      itSinReloj('una sola ventana: con la de Salud abierta, un 409 de los datos de la ficha solo avisa', async () => {
        const m = await editandoSalud();
        m.comp.toggleEditBasicInfo();
        m.comp.onBasicInfoChange('telefono2', { target: { type: 'tel', value: '622222222' } } as any);
        // Se pulsó antes que el de Salud y tarda más.
        m.comp.applyBasicInfoChanges();
        await m.asentar();
        m.comp.bloqueSalud!.guardar();
        await m.asentar();
        await responder(m, 'PUT', '/salud', rechazar(MOTIVO));
        await responder(m, 'GET', '/salud', (r) => r.flush(salud({ alergias: 'Lo suyo' })));
        expect(m.comp.resolviendoConflicto).toBeTrue();
        await responder(m, 'PUT', '/alumnos/7', rechazar('Otra persona ha cambiado el teléfono.'));
        expect(ventanas().length).toBe(1);
        expect(ventanas()[0].textContent).toContain('Alergias');
        expect(m.swal).toContain({ icon: 'error', title: 'Otra persona ha cambiado el teléfono.' });
        expect(m.comp.pendingBasicInfoChanges).toEqual(jasmine.objectContaining({ telefono2: '622222222' }));
        expect(m.comp.guardandoDatos).toBeFalse();
        // Tampoco se empieza otro guardado de la ficha mientras tanto.
        m.comp.applyBasicInfoChanges();
        await m.asentar();
        expect(m.retenidas).toEqual([]);
        ventanas()[0].querySelector<HTMLButtonElement>('.conflicto__volver')!.click();
        await m.asentar();
        expect(m.comp.resolviendoConflicto).toBeFalse();
      });

      itSinReloj('una sola ventana: con la de los datos de la ficha en marcha, un 409 de Salud solo avisa', async () => {
        const m = await editandoSalud();
        m.comp.toggleEditBasicInfo();
        m.comp.onBasicInfoChange('telefono2', { target: { type: 'tel', value: '622222222' } } as any);
        m.comp.applyBasicInfoChanges();
        m.comp.bloqueSalud!.guardar();
        await m.asentar();
        m.retener = (r) => r.request.url.endsWith('/salud') || r.request.method === 'PUT' || r.request.url.endsWith('/alumnos/7');
        await responder(m, 'PUT', '/alumnos/7', rechazar('Otra persona ha cambiado el teléfono.'));
        await responder(m, 'PUT', '/salud', rechazar(MOTIVO));
        expect(errores()).toEqual([MOTIVO]);
        expect(m.comp.bloqueSalud!.formulario!.alergias).toBe('Lo mío');
        await responder(m, 'GET', '/alumnos/7', (r) => r.flush({ ...m.datos.alumno, telefono2: '633333333' }));
        expect(ventanas().length).toBe(1);
        expect(ventanas()[0].textContent).toContain('Teléfono secundario');
        expect(m.retenidas).withContext('la salud no se relee').toEqual([]);
        ventanas()[0].querySelector<HTMLButtonElement>('.conflicto__volver')!.click();
        await m.asentar();
      });

      describe('al cerrar la ventana, el foco vuelve al botón de guardar', () => {
        const casos = [
          {
            nombre: 'salud', put: '/salud', get: '/salud', suyo: (): object => salud({ alergias: 'Lo suyo' }), preparar: editandoSalud,
            guardar: (m: Montaje<FichaAlumnoComponent>) => boton(m.el().querySelector('.ficha__guardar')!, 'Guardar'),
          },
          {
            nombre: 'datos', put: '/alumnos/7', get: '/alumnos/7',
            suyo: (m: Montaje<FichaAlumnoComponent>): object => ({ ...m.datos.alumno, telefono2: '633333333' }),
            preparar: async () => {
              const m = await montarSinReleer('datos');
              m.comp.toggleEditBasicInfo();
              m.comp.onBasicInfoChange('telefono2', { target: { type: 'tel', value: '622222222' } } as any);
              return m;
            },
            guardar: (m: Montaje<FichaAlumnoComponent>) => boton(m.el().querySelector('.ficha__guardar')!, 'Guardar cambios'),
          },
          {
            nombre: 'observaciones', put: '/alumnos/7/observaciones', get: '/alumnos/7',
            suyo: (m: Montaje<FichaAlumnoComponent>): object => ({ ...m.datos.alumno, observaciones: 'Lo suyo' }),
            preparar: async () => {
              const m = await montarSinReleer('documentos');
              m.comp.observacionesDraft = 'Lo mío';
              return m;
            },
            guardar: (m: Montaje<FichaAlumnoComponent>) => m.el().querySelector<HTMLButtonElement>('.documentos__guardar button')!,
          },
        ];
        async function montarSinReleer(cual: string): Promise<Montaje<FichaAlumnoComponent>> {
          const m = await montar(FichaAlumnoComponent, `/alumnosEditar/7?pestana=${cual}`);
          (TestBed.inject(ConflictoEdicionService) as unknown as { cargarComponente: () => Promise<unknown> }).cargarComponente = () =>
            Promise.resolve(DialogoConflictoComponent);
          m.retener = (r) => r.request.method === 'PUT' || r.request.url.endsWith('/alumnos/7');
          return m;
        }
        const cierres: Record<string, () => void> = {
          volver: () => ventanas()[0].querySelector<HTMLButtonElement>('.conflicto__volver')!.click(),
          Escape: () =>
            ventanas()[0].querySelector('dialog')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
        };

        for (const caso of casos) {
          itSinReloj(caso.nombre, async () => {
            const m = await caso.preparar();
            await m.asentar();
            for (const [nombre, cerrar] of Object.entries(cierres)) {
              const guardar = caso.guardar(m);
              expect([guardar.disabled, guardar.getAttribute('aria-disabled')]).toEqual([false, null]);
              guardar.focus();
              guardar.click();
              await m.asentar();
              // `disabled` también se mira: Chrome quita el foco de un botón desactivado al pintar, no en el momento.
              expect([guardar.disabled, guardar.getAttribute('aria-disabled')]).withContext('guardando').toEqual([false, 'true']);
              expect(document.activeElement).withContext('guardando').toBe(guardar);
              guardar.click();
              await m.asentar();
              expect(m.retenidas.length).withContext('dos pulsaciones, un envío').toBe(1);
              await responder(m, 'PUT', caso.put, rechazar(MOTIVO));
              await responder(m, 'GET', caso.get, (r) => r.flush(caso.suyo(m)));
              expect(ventanas().length).toBe(1);
              expect(ventanas()[0].contains(document.activeElement)).toBeTrue();
              cerrar();
              await m.asentar();
              expect(ventanas()).toEqual([]);
              expect(document.activeElement).withContext(nombre).toBe(guardar);
              expect([guardar.disabled, guardar.getAttribute('aria-disabled')]).toEqual([false, null]);
            }
          });
        }
      });
    });

    itSinReloj('datos y contacto: «Editar datos» abre la edición; guardar envía lo mismo que hoy y cancelar no envía nada', async () => {
      await igual(
        (m) => {
          m.comp.toggleEditBasicInfo();
          m.comp.onBasicInfoChange('nombre', { target: { type: 'text', value: 'Rubén Ficticio' } } as any);
          m.comp.onBasicInfoChange('telefono2', { target: { type: 'tel', value: '622222222' } } as any);
          m.comp.applyBasicInfoChanges();
        },
        async (m) => {
          m.el().querySelector<HTMLButtonElement>('.ficha__accion--editar')!.click();
          await m.asentar();
          expect(m.el().querySelector('[role="tab"][aria-selected="true"]')!.id).toBe('ficha-pestana-datos');
          for (const [id, valor] of [['nombre', 'Rubén Ficticio'], ['telefono2', '622222222']]) {
            const campo = m.el().querySelector<HTMLInputElement>(`#${id}`)!;
            campo.value = valor;
            campo.dispatchEvent(new Event('input'));
          }
          await m.asentar();
          boton(m.el().querySelector('.ficha__guardar')!, 'Guardar cambios').click();
        },
        [],
        [{ metodo: 'PUT', url: '/alumnos/7' }]
      );
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos');
      expect(texto(m.el(), '[data-scroll-anchor="alumno-informacion-personal"]')).toContain('05/03/2018');
      boton(m.el(), 'Editar').click();
      await m.asentar();
      // La fecha llega en milisegundos y el campo la muestra como hoy («yyyy-MM-dd»).
      expect(m.el().querySelector<HTMLInputElement>('#fechaNacimiento')!.value).toBe('2018-03-05');
      const campo = m.el().querySelector<HTMLInputElement>('#email')!;
      campo.value = 'no-es-un-correo';
      campo.dispatchEvent(new Event('input'));
      await m.asentar();
      expect(texto(m.el(), '.ficha__guardar')).toContain('Corrige los errores antes de guardar');
      expect(boton(m.el().querySelector('.ficha__guardar')!, 'Guardar cambios').disabled).toBeTrue();
      boton(m.el().querySelector('.ficha__guardar')!, 'Cancelar').click();
      await m.asentar();
      expect(m.escrituras).toEqual([]);
      expect(m.comp.editingBasicInfo).toBeFalse();
      expect(m.el().querySelector('#email')).toBeNull();
    });

    itSinReloj('todo lo que las plantillas dejan editar está en `DATOS_FICHA`: si faltara, un 409 lo perdería sin avisar', async () => {
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos');
      m.comp.toggleEditBasicInfo();
      const porPestana: Record<string, string[]> = {};
      for (const [nombre, selector] of [['Datos y contacto', 'app-ficha-datos'], ['Documentos y notas', 'app-ficha-documentos']]) {
        await pestana(m, nombre);
        const antes = new Set(Object.keys(m.comp.pendingBasicInfoChanges));
        const campos = m.el().querySelectorAll<HTMLInputElement>(`${selector} input:not([type="file"]), ${selector} select, ${selector} textarea`);
        for (const campo of Array.from(campos)) {
          campo.dispatchEvent(new Event('input'));
          campo.dispatchEvent(new Event('change'));
        }
        porPestana[nombre] = Object.keys(m.comp.pendingBasicInfoChanges).filter((c) => !antes.has(c));
      }
      expect(porPestana['Datos y contacto'].length).withContext('se han tocado los campos de Datos').toBe(10);
      expect(porPestana['Documentos y notas'].sort()).toEqual(['autorizacionWeb', 'fechaBaja']);
      expect(Object.keys(m.comp.pendingBasicInfoChanges).sort()).toEqual(DATOS_FICHA.flatMap((d) => [...d.campos]).sort());
    });

    itSinReloj('datos: «Guardar cambios» se desactiva mientras se guarda y vuelve si falla', async () => {
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=datos');
      const guardar = (): HTMLButtonElement => boton(m.el().querySelector('.ficha__guardar')!, 'Guardar cambios');
      m.retener = (r) => r.request.method === 'PUT';
      m.comp.toggleEditBasicInfo();
      m.comp.onBasicInfoChange('telefono2', { target: { type: 'tel', value: '622222222' } } as any);
      await m.asentar();
      expect(guardar().disabled).toBeFalse();
      guardar().click();
      guardar().click();
      await m.asentar();
      expect(m.retenidas.length).toBe(1);
      // `aria-disabled` y no `disabled`: así no pierde el foco.
      expect([guardar().disabled, guardar().getAttribute('aria-disabled'), guardar().getAttribute('aria-busy')]).toEqual([false, 'true', 'true']);
      m.retenidas[0].flush({}, { status: 500, statusText: 'Error' });
      await m.asentar();
      expect([guardar().disabled, guardar().getAttribute('aria-disabled'), guardar().getAttribute('aria-busy')]).toEqual([false, null, null]);
      const resolviendo = spyOnProperty(m.comp, 'resolviendoConflicto').and.returnValue(true);
      m.harness.detectChanges();
      expect(guardar().getAttribute('aria-disabled')).withContext('con otra ventana de la ficha').toBe('true');
      resolviendo.and.returnValue(false);
      m.harness.detectChanges();
      expect(guardar().getAttribute('aria-disabled')).toBeNull();
    });

    itSinReloj('pagos: «Cobrar» de la tabla con el diálogo y el PUT de la ficha de hoy, paginación, gestionar productos y reservar plaza', async () => {
      await igual(
        (m) => m.comp.pagarProducto(m.comp.productosPaginados.find((p) => p.id === 801)!),
        async (m) => {
          await pestana(m, 'Pagos');
          boton(m.el(), 'Cobrar MENSUALIDAD SEPTIEMBRE 2026 - TAEKWONDO').click();
        },
        [{ isConfirmed: true }],
        [{ metodo: 'PUT', url: '/productos-alumno/801' }]
      );
      await igual(
        (m) => m.comp.reservarPlaza(7),
        async (m) => {
          await pestana(m, 'Pagos');
          boton(m.el(), 'Reservar plaza').click();
        },
        [{ isConfirmed: true, value: 'TAEKWONDO' }, { isConfirmed: false }],
        []
      );
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=pagos');
      const filas = () => m.el().querySelectorAll('.pagos__fila');
      expect(filas().length).toBe(4);
      expect(texto(m.el(), '.pagos__resumen')).toBe(`6 cargos, 60,00${NBSP}€ pendiente`);
      expect(filas()[0].textContent).toContain(`30,00${NBSP}€`);
      expect(filas()[0].textContent).toContain('Pendiente');
      expect(filas()[2].textContent).toContain('Pagado 03/08/2026');
      boton(m.el(), 'Página siguiente de pagos').click();
      await m.asentar();
      expect(filas().length).toBe(2);
      expect(texto(m.el(), '.pagos__posicion')).toBe('2 de 2');
      boton(m.el(), 'Gestionar productos').click();
      await m.asentar();
      expect(TestBed.inject(Router).url).toBe('/alumnos/7/productos');
    });

    itSinReloj('pagos: «Descargar recibo» solo para gestión y solo en cargos pagados; pide el recibo de ese cargo (pieza 279)', async () => {
      gestionFicha = true;
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=pagos');
      const descargar = spyOn(TestBed.inject(ReciboPagoService), 'descargar').and.resolveTo();
      const filas = Array.from(m.el().querySelectorAll('.pagos__fila'));
      const conRecibo = filas.filter((f) => f.querySelector('.pagos__recibo'));
      expect(conRecibo.length).toBeGreaterThan(0);
      for (const f of filas) {
        expect(!!f.querySelector('.pagos__recibo')).toBe(f.textContent!.includes('Pagado'));
        expect(!!f.querySelector('.pagos__recibo') && !!f.querySelector('.pagos__cobrar:not(.pagos__recibo)')).toBeFalse();
      }
      boton(m.el(), 'Descargar recibo de MENSUALIDAD AGOSTO 2026 - TAEKWONDO').click();
      expect(descargar).toHaveBeenCalledOnceWith(803);
    });

    itSinReloj('pagos: un cargo devuelto no ofrece recibo', async () => {
      gestionFicha = true;
      await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=pagos');
      const pagos = TestBed.createComponent(FichaPagosComponent).componentInstance;
      expect(pagos.puedeDescargarRecibo({ id: 1, pagado: true } as ProductoAlumnoDTO)).toBeTrue();
      expect(pagos.puedeDescargarRecibo({ id: 1, pagado: true, devuelto: true } as ProductoAlumnoDTO)).toBeFalse();
    });

    itSinReloj('pagos: sin gestión no hay «Descargar recibo» (pieza 279)', async () => {
      gestionFicha = false;
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=pagos');
      expect(m.el().querySelectorAll('.pagos__fila').length).toBeGreaterThan(0);
      expect(m.el().querySelector('.pagos__recibo')).toBeNull();
    });

    itSinReloj('«Vista de familia» lleva a la vista de la familia con el alumno', async () => {
      const m = await montar(FichaAlumnoComponent);
      expect(m.el().querySelector('a.ficha__accion--familia')!.getAttribute('href')).toBe('/userpage?alumnoId=7');
    });
  });

  // ---------------------------------------------------------------- revisión de la ronda 2

  describe('el pendiente es siempre del alumno que se ve', () => {
    const esPendiente = (r: TestRequest) => r.request.url.endsWith('/tesoreria/pendientes-por-alumno');

    itSinReloj('al pasar de 7 a 9 sin respuesta del pendiente de 9: sin importe, «Cobrar», panel ni insignia; la del 7 que llega tarde se ignora', async () => {
      const m = await montar(FichaAlumnoComponent);
      m.el().querySelector<HTMLButtonElement>('.ficha__cobrar')!.click();
      await m.asentar();
      expect(m.el().querySelector('.ficha__cargos')).withContext('panel abierto en el 7').not.toBeNull();
      m.retener = esPendiente;
      m.el().querySelector<HTMLButtonElement>('.ficha__siguiente')!.click();
      await m.asentar();
      expect(TestBed.inject(Router).url).toBe('/alumnosEditar/9');
      expect(m.comp.alumnoId).toBe(9);
      expect(m.el().querySelector('.ficha__importe')).toBeNull();
      expect(m.el().querySelector('.ficha__cobrar')).toBeNull();
      expect(m.el().querySelector('.ficha__cargos')).toBeNull();
      expect(m.el().querySelector('[role="tab"] .ficha__insignia')).toBeNull();
      const pendientes = m.retenidas.filter((r) => !r.cancelled);
      expect(pendientes.map((r) => r.request.params.get('alumnoIds'))).toEqual(['9']);
      // Llega una respuesta que no es del alumno que se ve (la del 7): no se pinta ni se puede cobrar.
      pendientes[0].flush([TRES_CARGOS]);
      m.harness.detectChanges();
      expect(m.el().querySelector('.ficha__cobrar')).toBeNull();
      expect(m.el().querySelector('.ficha__importe')).toBeNull();
      expect(texto(m.el(), '.ficha__al-dia')).toBe('Al día');
    });

    itSinReloj('la respuesta del alumno anterior que llega cuando ya se ve otro no lo pinta', async () => {
      const datos = datosPorDefecto();
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datos);
      m.retener = esPendiente;
      m.comp.releerPendiente();
      const [del7] = m.http.match((r) => r.url.endsWith('/tesoreria/pendientes-por-alumno')).filter((r) => !r.cancelled);
      expect(del7.request.params.get('alumnoIds')).toBe('7');
      m.el().querySelector<HTMLButtonElement>('.ficha__siguiente')!.click();
      await m.asentar();
      expect(m.comp.alumnoId).toBe(9);
      if (!del7.cancelled) {
        del7.flush([TRES_CARGOS]);
        m.harness.detectChanges();
      }
      expect(m.el().querySelector('.ficha__cobrar')).toBeNull();
      expect(m.el().querySelector('.ficha__importe')).toBeNull();
    });
  });

  describe('lo abierto para un alumno no pasa a otro', () => {
    itSinReloj('«Revertir» confirmado con otro alumno en pantalla no se envía y avisa', async () => {
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7?pestana=pagos');
      spyOn(TestBed.inject(AuthenticationService), 'tieneRolAdmin').and.returnValue(true);
      const pagos: FichaPagosComponent = m.harness.fixture.debugElement.query(By.directive(FichaPagosComponent)).componentInstance;
      const revertido = pagos.revertir(m.comp.productosAlumno.find((p) => p.id === 803)!);
      pintarCapas();
      m.el().querySelector<HTMLButtonElement>('.ficha__siguiente')!.click();
      await m.asentar();
      expect(m.comp.alumno.id).toBe(9);
      boton(document.querySelector('dialog.pn-dialogo')!, 'Sí, revertir').click();
      await revertido;
      await m.asentar();
      expect(m.escrituras).toEqual([]);
      expect(m.swal).toEqual([{ title: 'Error', text: 'No se pudo revertir el cobro', icon: 'error' }]);
    });

    itSinReloj('con Atrás del navegador se cierran la foto ampliada y el panel de la sede', async () => {
      permisosFicha = PERMISOS_VARIAS_SEDES;
      gestionFicha = true;
      const m = await montar(FichaAlumnoComponent);
      m.el().querySelector<HTMLButtonElement>('.ficha__siguiente')!.click();
      await m.asentar();
      boton(m.el(), 'Cambiar').click();
      m.el().querySelector<HTMLButtonElement>('.ficha__foto')!.click();
      await m.asentar();
      expect(document.querySelector('dialog.pn-foto')).not.toBeNull();
      expect(m.el().querySelector('pn-cambiar-sede')).not.toBeNull();
      TestBed.inject(Router).setUpLocationChangeListener();
      TestBed.inject(Location).back();
      await m.asentar();
      expect(m.comp.alumno.id).toBe(7);
      expect(document.querySelector('dialog.pn-foto')).toBeNull();
      expect(m.el().querySelector('pn-cambiar-sede')).toBeNull();
    });
  });

  describe('buscador en los desplegables de Deportes (el de hoy)', () => {
    itSinReloj('tarifa, rol familiar, categoría, añadir turno y añadir grupo llevan el buscador de hoy, con su lista en .pn', async () => {
      const datos = datosPorDefecto();
      datos.deportes[0] = { ...datos.deportes[0], tipoTarifa: 'PADRES_HIJOS', competidor: true };
      datos.alumno.deportes = datos.deportes;
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datos);
      const tkd = bloque(m, 'TAEKWONDO');
      for (const selector of [
        'select[id^="tipoTarifa-"]',
        'select[id^="rolFamiliar-"]',
        'select[id^="categoria-"]',
        'select.deportes__anadir-turno',
        'select.deportes__anadir-grupo',
      ]) {
        const select = tkd.querySelector<HTMLSelectElement>(selector);
        expect(select).withContext(selector).not.toBeNull();
        expect(select!.closest('.admin-select-combobox')).withContext(`${selector} con buscador`).not.toBeNull();
      }
      const listaId = tkd.querySelector('select[id^="tipoTarifa-"]')!.closest('.admin-select-combobox')!
        .querySelector('input.admin-select-input')!.getAttribute('aria-controls')!;
      const lista = document.getElementById(listaId)!;
      expect(lista.classList).withContext('la lista flotante usa los tokens del panel').toContain('pn');
    });

    itSinReloj('filtra las tarifas al escribir', async () => {
      const m = await montar(FichaAlumnoComponent);
      const combo = bloque(m, 'TAEKWONDO').querySelector('select[id^="tipoTarifa-"]')!.closest('.admin-select-combobox')!;
      const entrada = combo.querySelector<HTMLInputElement>('input.admin-select-input')!;
      const lista = document.getElementById(entrada.getAttribute('aria-controls')!)!;
      const visibles = () =>
        Array.from(lista.querySelectorAll<HTMLElement>('.admin-select-option'))
          .filter((o) => o.style.display !== 'none')
          .map((o) => o.textContent!.trim());
      entrada.value = 'grupo';
      entrada.dispatchEvent(new Event('input'));
      await new Promise((r) => setTimeout(r, 300));
      expect(visibles()).toEqual(['Adulto Grupo', 'Infantil Grupo']);
    });
  });

  describe('«← Alumnos» vuelve al listado como estaba', () => {
    itSinReloj('si se vino del listado, con su búsqueda, filtros, página y vista', async () => {
      const m = await montar(
        FichaAlumnoComponent,
        '/alumnosEditar/7',
        datosPorDefecto(),
        '/alumnosListar?nombre=garc%C3%ADa&deporte=PILATES&inactivos=true&pagina=2&vista=tarjetas'
      );
      expect(m.el().querySelector('a.ficha__volver')!.getAttribute('href')).toBe(
        '/alumnosListar?nombre=garc%C3%ADa&deporte=PILATES&inactivos=true&pagina=2&vista=tarjetas'
      );
      // Pasar a otro alumno no cambia a dónde se vuelve.
      m.el().querySelector<HTMLButtonElement>('.ficha__siguiente')!.click();
      await m.asentar();
      expect(m.el().querySelector('a.ficha__volver')!.getAttribute('href')).toContain('pagina=2');
    });

    itSinReloj('si se vino de otra pantalla, al listado sin filtros', async () => {
      const m = await montar(FichaAlumnoComponent, '/alumnosEditar/7', datosPorDefecto(), '/adminpage?pagina=3');
      expect(m.el().querySelector('a.ficha__volver')!.getAttribute('href')).toBe('/alumnosListar');
    });
  });

  itSinReloj('cada aria-controls de las pestañas apunta a un panel que existe', async () => {
    const m = await montar(FichaAlumnoComponent);
    const tabs = Array.from(m.el().querySelectorAll<HTMLElement>('[role="tab"]'));
    for (const tab of tabs) {
      const controla = tab.getAttribute('aria-controls');
      if (controla) {
        expect(m.el().querySelector(`#${controla}`)).withContext(`${tab.id} → ${controla}`).not.toBeNull();
      }
    }
    expect(tabs.find((t) => t.getAttribute('aria-selected') === 'true')!.getAttribute('aria-controls')).toBe('ficha-panel-deportes');
  });

  // ---------------------------------------------------------------- cinturón (sin grados)

  itSinReloj('disciplina sin grados: sin caja Grado ni Licencia, como hoy; los diálogos (8b-D2b) van dentro de .pn', async () => {
    const m = await montar(FichaAlumnoComponent);
    const pilates = bloque(m, 'PILATES');
    expect(pilates.querySelector('[data-caja="grado"]')).toBeNull();
    expect(pilates.querySelector('[data-caja="licencia"]')).toBeNull();
    expect(pilates.querySelector('[data-caja="tarifa"]')).not.toBeNull();
    expect(pilates.querySelector('[data-caja="alta"]')).not.toBeNull();
    expect(texto(pilates, '.deportes__marca')).toBe('Inactivo');
    expect(m.el().querySelector('app-dialogos-alumno')).withContext('sin los diálogos de hoy').toBeNull();
    expect(m.el().querySelector('pn-dialogos-alumno')!.closest('.pn')).withContext('los del panel, con sus tokens').not.toBeNull();
  });
});

/** Elige un valor en el campo de un diálogo del panel: el desplegable (más de 6 opciones) o su pastilla. */
function elegirEnDialogo(d: HTMLElement, valor: string): void {
  const select = d.querySelector<HTMLSelectElement>('select');
  if (select) {
    select.value = valor;
    select.dispatchEvent(new Event('change'));
  } else {
    const radio = d.querySelector<HTMLButtonElement>(`[role="radio"][data-valor="${valor}"]`);
    if (!radio) throw new Error(`Sin opción ${valor}`);
    radio.click();
  }
  pintarCapas();
}

describe('FichaAlumnoComponent: diálogos en el panel nuevo (8b-D2b)', () => {
  const dlg = () => document.querySelector<HTMLDialogElement>('dialog.pn-dialogo');
  const avisos = () => TestBed.inject(AvisosService).lista().map((a) => [a.tipo, a.texto]);

  async function pulsar(m: Montaje<any>, texto: string): Promise<void> {
    const d = dlg();
    if (!d) throw new Error(`Sin diálogo para pulsar «${texto}»`);
    boton(d, texto).click();
    await m.asentar();
  }

  beforeEach(() => {
    // Solo la ficha de hoy contesta con SweetAlert2 (simulado); la nueva pinta sus diálogos de verdad.
    fire = spyOn(Swal, 'fire').and.callFake(contestar);
  });

  afterEach(() => {
    actual?.harness.fixture.destroy();
    actual = null;
    document.querySelectorAll('.swal2-container').forEach((n) => n.remove());
    TestBed.inject(AvisosService).cerrarTodos();
    document.querySelectorAll('pn-dialogo, pn-avisos').forEach((n) => n.remove());
  });

  itSinReloj('la ficha nueva da a sus diálogos el puerto del panel; la de hoy, el de SweetAlert2', async () => {
    const hoy = await montar(FichaBasePrueba);
    expect(hoy.harness.routeDebugElement!.injector.get(DIALOGOS_FICHA)).toBe(DIALOGOS_SWEETALERT);
    hoy.harness.fixture.destroy();
    const nueva = await montar(FichaAlumnoComponent);
    expect(nueva.harness.routeDebugElement!.injector.get(DIALOGOS_FICHA)).toEqual(jasmine.any(DialogosFichaPanel));
  });

  itSinReloj('eliminar documento: diálogo destructivo con el foco en «Cancelar», el mismo DELETE que hoy y un aviso', async () => {
    const r = await comparar(
      (m) => m.comp.eliminarDocumento(900),
      async (m) => {
        await pestana(m, 'Documentos y notas');
        boton(m.el(), 'Eliminar documento-ficticio-1.pdf').click();
        await m.asentar();
        expect(dlg()!.classList).toContain('pn-dialogo--peligro');
        expect(document.activeElement).toBe(boton(dlg()!, 'Cancelar'));
        await pulsar(m, 'Sí, eliminar');
      },
      [{ isConfirmed: true }]
    );
    expect(r.nueva.escrituras).toEqual(r.hoy.escrituras);
    expect(r.hoy.escrituras).toEqual([jasmine.objectContaining({ metodo: 'DELETE', url: '/alumnos/7/documentos/900' })]);
    expect(r.nueva.swal).withContext('sin SweetAlert2').toEqual([]);
    expect(avisos()).toEqual([['exito', 'Documento eliminado correctamente.']]);
  });

  itSinReloj('«Dar de baja o eliminar…» de «⋯»: una sola capa con «Dar de baja» y «Eliminar completamente»; dar de baja como hoy', async () => {
    const r = await comparar(
      (m) => m.comp.eliminarODarDeBajaAlumno(),
      async (m) => {
        m.el().querySelector<HTMLButtonElement>('.ficha__mas')!.click();
        await m.asentar();
        boton(m.el().querySelector('.ficha__menu')!, 'Dar de baja o eliminar…').click();
        await m.asentar();
        const pie = Array.from(dlg()!.querySelectorAll('.pn-dialogo__pie button')).map((b) => b.textContent!.trim());
        expect(pie).toEqual(jasmine.arrayWithExactContents(['Cancelar', 'Eliminar completamente', 'Dar de baja']));
        await pulsar(m, 'Dar de baja');
      },
      [{ isConfirmed: true }]
    );
    expect(r.nueva.escrituras).toEqual(r.hoy.escrituras);
    expect(r.hoy.escrituras).toEqual([jasmine.objectContaining({ metodo: 'PUT', url: '/alumnos/7/baja' })]);
    expect(r.nueva.swal).toEqual([]);
  });

  itSinReloj('eliminar alumno: «Eliminar completamente» y la segunda confirmación destructiva; el mismo DELETE', async () => {
    const r = await comparar(
      (m) => m.comp.eliminarODarDeBajaAlumno(),
      async (m) => {
        m.el().querySelector<HTMLButtonElement>('.ficha__mas')!.click();
        await m.asentar();
        boton(m.el().querySelector('.ficha__menu')!, 'Dar de baja o eliminar…').click();
        await m.asentar();
        await pulsar(m, 'Eliminar completamente');
        expect(dlg()!.querySelector('h2')!.textContent!.trim()).toBe('¿Estás completamente seguro?');
        expect(dlg()!.classList).toContain('pn-dialogo--peligro');
        await pulsar(m, 'Sí, eliminar permanentemente');
      },
      [{ isDenied: true }, { isConfirmed: true }]
    );
    expect(r.nueva.escrituras).toEqual(r.hoy.escrituras);
    expect(r.hoy.escrituras).toEqual([jasmine.objectContaining({ metodo: 'DELETE', url: '/alumnos/7' })]);
  });

  itSinReloj('reservar plaza: pastillas del deporte, las dos confirmaciones y el mismo POST que hoy', async () => {
    const r = await comparar(
      (m) => m.comp.reservarPlaza(7),
      async (m) => {
        await pestana(m, 'Pagos');
        boton(m.el(), 'Reservar plaza').click();
        await m.asentar();
        const radios = Array.from(dlg()!.querySelectorAll('[role="radio"]')).map((x) => x.textContent!.trim());
        expect(radios).toEqual(['Todos los deportes', 'Taekwondo', 'Kickboxing']);
        elegirEnDialogo(dlg()!, 'TAEKWONDO');
        await pulsar(m, 'Continuar');
        expect(dlg()!.querySelector('h2')!.textContent!.trim()).toBe('¿Quiere añadir una reserva de plaza?');
        await pulsar(m, 'Sí');
        expect(dlg()!.querySelector('h2')!.textContent!.trim()).toBe('¿Ha sido abonada la reserva?');
        await pulsar(m, 'Sí, pagada');
      },
      [{ isConfirmed: true, value: 'TAEKWONDO' }, { isConfirmed: true }, { isConfirmed: true }]
    );
    expect(r.hoy.escrituras.length).toBe(1);
    expect(r.nueva.escrituras).toEqual(r.hoy.escrituras);
    expect(r.nueva.swal).toEqual([]);
  });

  itSinReloj('un error (las convocatorias no cargan): aviso de error y nada de SweetAlert2', async () => {
    const m = await montar(FichaAlumnoComponent);
    m.retener = (req) => req.request.method === 'GET' && req.request.url.endsWith('/convocatorias');
    boton(bloque(m, 'KICKBOXING'), 'Agregar a convocatoria').click();
    await m.asentar();
    m.retenidas[0].flush({ message: 'fallo' }, { status: 500, statusText: 'Error' });
    await m.asentar();
    expect(avisos()).toEqual([['error', 'No se pudieron cargar las convocatorias']]);
    expect(fire).not.toHaveBeenCalled();
  });

  itSinReloj('sin convocatorias: la fecha de la nueva en un campo con su etiqueta; «Crear y añadir» crea la convocatoria', async () => {
    const m = await montar(FichaAlumnoComponent);
    m.retener = (req) => req.request.method === 'GET' && req.request.url.endsWith('/convocatorias');
    boton(bloque(m, 'KICKBOXING'), 'Agregar a convocatoria').click();
    await m.asentar();
    m.retener = null;
    m.retenidas[0].flush([]);
    await m.asentar();
    const campo = dlg()!.querySelector<HTMLInputElement>('input[type="date"]')!;
    expect(document.querySelector(`label[for="${campo.id}"]`)!.textContent!.trim()).toBe('Fecha de la convocatoria');
    campo.value = '2099-12-10';
    campo.dispatchEvent(new Event('input'));
    await pulsar(m, 'Crear y añadir');
    expect(m.escrituras[0]).toEqual(jasmine.objectContaining({ metodo: 'POST' }));
    expect(fire).not.toHaveBeenCalled();
  });

  itSinReloj('marcar principal: el toast de hoy es un aviso de éxito', async () => {
    const m = await montar(FichaAlumnoComponent);
    boton(bloque(m, 'KICKBOXING'), 'Marcar principal').click();
    await m.asentar();
    expect(avisos()).toEqual([['exito', 'Deporte principal actualizado a Kickboxing']]);
  });
});

function canales(rgb: string): number[] {
  return (rgb.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
}

function contrasteRgb(a: string, b: string): number {
  const lum = (c: number[]) => {
    const [r, g, bl] = c.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const la = lum(canales(a));
  const lb = lum(canales(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
