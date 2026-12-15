import { WritableSignal, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { CatalogoGrado } from '../../../../features/catalogo/catalogo.models';
import { CatalogoService } from '../../../../features/catalogo/catalogo.service';
import { RetoDiarioEstado } from '../../../../interfaces/reto-diario-estado';
import { PageScrollService } from '../../../../servicios/generales/page-scroll.service';
import { ScrollLockService } from '../../../../servicios/generales/scroll-lock.service';
import { EventosPublicosService } from '../../escaparate-moiskimdo/eventos/eventos-publicos.service';
import {
  AreaService,
  EstadoCarga,
  PantallaArea,
  PersonaArea,
  esPersonaPropia,
  generoDe,
  tituloPantalla,
} from '../comun/area.service';
import { CARGAR_DIRECTOR } from '../celebraciones/cargar-director';
import { Celebracion } from '../celebraciones/celebraciones';
import type { GuionCelebracion } from '../celebraciones/director';
import { RETO_DE_HOY } from '../reto/reto-de-hoy';
import { AreaInicioComponent } from './area-inicio.component';

type Valor = unknown | 'cargando' | 'error';

/** AreaService de mentira: las mismas señales y cargas por clave, con el estado puesto a mano en cada spec. */
class AreaFalsa {
  readonly cargaPersonasS = signal<EstadoCarga<PersonaArea[]>>({ estado: 'cargando' });
  readonly pedida = signal<number | null>(null);
  readonly soloLectura = signal(false);
  readonly nombreCuenta = signal<string | null>(null);
  /** Día del área («2027-01-11»), como `AreaService.hoy`. */
  readonly hoy = signal('2027-01-11');
  /** Estados del reto de las personas no elegidas al cambiar el día: se vuelven a pedir al leerlos (como el servicio). */
  readonly caducadas = new Set<string>();
  readonly cargaPersonas = computed(() => this.cargaPersonasS());
  readonly personas = computed<readonly PersonaArea[]>(() => {
    const c = this.cargaPersonasS();
    return c.estado === 'listo' ? c.datos : [];
  });
  readonly elegida = computed(() => this.personas().find((p) => p.id === this.pedida()) ?? this.personas()[0] ?? null);
  readonly esCuentaPropia = computed(() => esPersonaPropia(this.elegida()));
  readonly generoElegida = computed(() => generoDe(this.elegida()));
  readonly tituloConNombre = computed(() => !!this.elegida() && !this.esCuentaPropia());
  readonly consulta = computed(() => {
    const e = this.elegida();
    return e && this.personas().length > 1 ? { alumnoId: e.id } : {};
  });
  readonly reintentarPersonas = jasmine.createSpy('reintentarPersonas');
  readonly recursos = new Map<string, { estado: WritableSignal<EstadoCarga<unknown>>; reintentar: jasmine.Spy }>();
  completarReto = jasmine.createSpy('completarReto');
  /** Celebraciones ya vistas en la sesión, como `CelebracionesVistasService`. */
  readonly vistasS = signal<readonly string[]>([]);
  readonly celebraciones = jasmine.createSpy('celebraciones').and.callFake((id: number) => this.recurso(`celebraciones:${id}`));
  readonly marcarCelebracion = jasmine.createSpy('marcarCelebracion').and.callFake((id: number, tipo: string, clave: number) =>
    this.vistasS.update((v) => [...v, `${id}:${tipo}:${clave}`])
  );
  readonly descartarCelebracion = jasmine.createSpy('descartarCelebracion').and.callFake((id: number, tipo: string, clave: number) =>
    this.vistasS.update((v) => [...v, `${id}:${tipo}:${clave}`])
  );
  celebracionVista(id: number, tipo: string, clave: number): boolean {
    return this.vistasS().includes(`${id}:${tipo}:${clave}`);
  }

  titulo(pantalla: PantallaArea): string {
    return tituloPantalla(pantalla, this.elegida());
  }
  elegir(id: number): void {
    this.pedida.set(id);
  }
  personasListas(personas: PersonaArea[]): void {
    this.cargaPersonasS.set({ estado: 'listo', datos: personas });
  }
  recurso(clave: string) {
    let r = this.recursos.get(clave);
    if (!r) {
      r = { estado: signal<EstadoCarga<unknown>>({ estado: 'cargando' }), reintentar: jasmine.createSpy(`reintentar ${clave}`) };
      this.recursos.set(clave, r);
    }
    return r;
  }
  poner(clave: string, valor: Valor): void {
    const estado = this.recurso(clave).estado;
    if (valor === 'cargando' || valor === 'error') {
      estado.set({ estado: valor });
    } else {
      estado.set({ estado: 'listo', datos: valor });
    }
  }
  deportes(id: number) {
    return this.recurso(`deportes:${id}`);
  }
  turnos(id: number) {
    return this.recurso(`turnos:${id}`);
  }
  convocatorias(id: number) {
    return this.recurso(`convocatorias:${id}`);
  }
  estadoReto(id: number) {
    const clave = `reto:${id}`;
    if (this.caducadas.delete(clave)) this.poner(clave, 'cargando');
    return this.recurso(clave);
  }
  material(id: number, deporte: string) {
    return this.recurso(`material:${id}:${deporte}`);
  }
  /** Medianoche de Madrid, como `AreaService.alCambiarDeDia`: el reto de la elegida se pide ya; el de las demás caduca. */
  cambiarDia(dia: string): void {
    this.hoy.set(dia);
    const elegida = `reto:${this.elegida()?.id}`;
    for (const clave of this.recursos.keys()) {
      if (!clave.startsWith('reto:')) continue;
      if (clave === elegida) this.poner(clave, 'cargando');
      else this.caducadas.add(clave);
    }
  }
}

// ───────── Catálogo (colores de V30__catalogo_visual.sql; los intermedios solo para menores, PUM/DAN por edad) ─────────
function g(
  codigo: string,
  nombre: string,
  orden: number,
  color1: string,
  color2: string | null = null,
  aplicaA: CatalogoGrado['aplicaA'] = 'TODOS'
): CatalogoGrado {
  return { codigo, nombre, orden, aplicaA, color1, color2, requiereExamen: true };
}
// Nombres en MAYÚSCULAS, como los da hoy el catálogo de Moiskimdo («AMARILLO», «NEGRO 1º DAN»).
const GRADOS: Record<string, CatalogoGrado[]> = {
  TAEKWONDO: [
    g('BLANCO', 'BLANCO', 1, '#FFFFFF'),
    g('BLANCO_AMARILLO', 'BLANCO-AMARILLO', 2, '#FFFFFF', '#FFFF00', 'MENORES'),
    g('AMARILLO', 'AMARILLO', 3, '#FFFF00'),
    g('AMARILLO_NARANJA', 'AMARILLO-NARANJA', 4, '#FFFF00', '#FFA500', 'MENORES'),
    g('NARANJA', 'NARANJA', 5, '#FFA500'),
    g('NARANJA_VERDE', 'NARANJA-VERDE', 6, '#FFA500', '#008000', 'MENORES'),
    g('VERDE', 'VERDE', 7, '#008000'),
    g('ROJO', 'ROJO', 15, '#FF0000'),
    g('ROJO_NEGRO_1_PUM', 'ROJO-NEGRO 1.º PUM', 16, '#FF0000', '#000000', 'MENORES'),
    g('NEGRO_1_DAN', 'NEGRO 1.º DAN', 20, '#000000', null, 'ADULTOS'),
  ],
  KICKBOXING: [
    g('BLANCO', 'BLANCO', 1, '#FFFFFF'),
    g('BLANCO_AMARILLO', 'BLANCO-AMARILLO', 2, '#FFFFFF', '#FFFF00', 'MENORES'),
    g('AMARILLO', 'AMARILLO', 3, '#FFFF00'),
  ],
};
const catalogoFalso = {
  grados: (d: string) => GRADOS[d] ?? [],
  grado: (d: string, c: string) => (GRADOS[d] ?? []).find((x) => x.codigo === c),
  sinGrados: (d: string) => d === 'PILATES' || d === 'DEFENSA_PERSONAL_FEMENINA',
  etiquetaDisciplina: (c: string) => ({ TAEKWONDO: 'Taekwondo', KICKBOXING: 'Kickboxing', PILATES: 'Pilates' })[c] ?? c,
};

// ───────── Datos del boceto fase3-bloque1 (lunes 11/01/2027) ─────────
const HUGO: PersonaArea = { id: 1, nombre: 'Hugo', genero: 'MASCULINO', relacion: 'TUTOR' };
const LUCIA: PersonaArea = { id: 2, nombre: 'Lucía', genero: 'FEMENINO', relacion: 'TUTOR' };
const DANIEL: PersonaArea = { id: 3, nombre: 'Daniel', genero: 'MASCULINO', relacion: 'TUTOR' };
const JAVIER: PersonaArea = { id: 4, nombre: 'Javier', genero: 'MASCULINO', relacion: 'PROPIO' };
const CARMEN: PersonaArea = { id: 5, nombre: 'Carmen', genero: 'FEMENINO', relacion: 'PROPIO' };

// Fechas como las da la API (`java.util.Date` en milisegundos), medianoche de Madrid.
const EPOCH_2025_01_01 = new Date(2025, 0, 1).getTime();
const EPOCH_2026_06_14 = new Date(2026, 5, 14).getTime();

function inscripcion(deporte: string, grado: string | null, extra: Record<string, unknown> = {}) {
  return { id: 1, deporte, grado, activo: true, principal: true, aptoParaExamen: false, fechaAlta: EPOCH_2025_01_01, fechaAltaInicial: EPOCH_2025_01_01, fechaGrado: EPOCH_2026_06_14, ...extra };
}
const tkdHugo = (extra: Record<string, unknown> = {}) =>
  inscripcion('TAEKWONDO', 'AMARILLO', { aplicaRallas: true, mediasRallas: 7, mesesParaCumplirTiempo: 2, cumpleTiempo: false, ...extra });

const TURNO_TKD = { id: 11, diaSemana: 'Martes', horaInicio: '17:00', horaFin: '18:00', tipoGrupo: 'Taekwondo', grupoNombre: 'Taekwondo infantil (5 a 10 años)' };
const TURNO_KB = { id: 12, diaSemana: 'Miércoles', horaInicio: '20:00', horaFin: '21:00', tipoGrupo: 'Kickboxing', grupoNombre: 'Kickboxing Light' };

const PENDIENTE = (racha = 5): RetoDiarioEstado => ({ racha, completadoHoy: false, fechaCompletado: null });
const HECHO = (racha = 6): RetoDiarioEstado => ({ racha, completadoHoy: true, fechaCompletado: '2027-01-11' });

const EVENTOS = [
  { id: 1, titulo: 'Exhibición de Taekwondo en el pabellón de Umbrete', descripcion: '', fechaEvento: '2027-01-30', hora: '11:00' },
  { id: 2, titulo: 'Fiesta de carnaval en la escuela', descripcion: '', fechaEvento: '2027-02-13' },
  { id: 3, titulo: 'Torneo de primavera', descripcion: '', fechaEvento: '2027-03-20' },
];

/** Puesta en escena de mentira: apunta lo que le piden y termina cuando dice el spec. */
class DirectorFalso {
  readonly salidas: { c: Celebracion; guion: GuionCelebracion; acaba: () => void }[] = [];
  readonly celebra = jasmine.createSpy('celebra').and.callFake(
    (c: Celebracion, guion: GuionCelebracion) => new Promise<void>((acaba) => this.salidas.push({ c, guion, acaba }))
  );
  readonly cancela = jasmine.createSpy('cancela');
  readonly destruye = jasmine.createSpy('destruye');
  readonly tocaMaki = jasmine.createSpy('tocaMaki');
}

describe('AreaInicioComponent (Inicio, boceto fase3-bloque1)', () => {
  let fixture: ComponentFixture<AreaInicioComponent>;
  let area: AreaFalsa;
  let reto: string | null;
  /** Reto de cada día del área (`dia`); el de hoy, `reto`. */
  let retos: Record<string, string>;
  const retoDelDia = (dia?: string) => (dia && retos[dia]) || reto;
  let eventos: { lista: jasmine.Spy };
  let director: DirectorFalso;
  let cargarDirector: jasmine.Spy;

  const raiz = () => fixture.nativeElement as HTMLElement;
  const limpio = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();
  const texto = (sel: string) => limpio(raiz().querySelector(sel)?.textContent);
  const textos = (sel: string) => Array.from(raiz().querySelectorAll(sel)).map((n) => limpio(n.textContent));
  const hay = (sel: string) => raiz().querySelector(sel) !== null;
  const boton = (nombre: string) =>
    Array.from(raiz().querySelectorAll<HTMLButtonElement>('button')).find((b) => limpio(b.textContent) === nombre) ?? null;
  const enlace = (nombre: string) =>
    Array.from(raiz().querySelectorAll<HTMLAnchorElement>('a')).find((a) => limpio(a.textContent) === nombre) ?? null;
  const radio = (nombre: string) =>
    Array.from(raiz().querySelectorAll<HTMLLabelElement>('label.chip')).find((l) => limpio(l.textContent) === nombre)
      ?.querySelector('input') ?? null;

  function pintar(): void {
    fixture.detectChanges();
    TestBed.flushEffects();
    fixture.detectChanges();
  }

  /** Material de examen de un deporte: la API da el siguiente grado según la edad del alumno. */
  function material(id: number, deporte: string, valor: Valor): void {
    area.poner(
      `material:${id}:${deporte}`,
      valor === 'cargando' || valor === 'error' ? valor : { deporte, gradoActual: null, siguienteGrado: valor, documentos: [], videos: [] }
    );
  }

  /** Lo de un alumno: deportes, turnos, convocatorias y estado del reto. */
  function alumno(id: number, d: unknown[], turnos: unknown[], convocatorias: unknown[], estado: RetoDiarioEstado): void {
    area.poner(`deportes:${id}`, d);
    area.poner(`turnos:${id}`, turnos);
    area.poner(`convocatorias:${id}`, convocatorias);
    area.poner(`reto:${id}`, estado);
  }

  /** Estado `nino`: familia con Hugo (Taekwondo, amarillo, 7 medias, le faltan 2 meses), reto pendiente con racha 5. */
  function nino(): void {
    area.personasListas([HUGO]);
    alumno(1, [tkdHugo()], [TURNO_TKD], [], PENDIENTE());
  }

  beforeEach(() => {
    area = new AreaFalsa();
    reto = 'Sentadillas: 3 series de 10';
    retos = {};
    director = new DirectorFalso();
    cargarDirector = jasmine.createSpy('cargar el director').and.callFake(() => Promise.resolve(function () { return director; }));
    eventos = { lista: jasmine.createSpy('lista').and.returnValue(of(EVENTOS)) };
    TestBed.configureTestingModule({
      imports: [AreaInicioComponent],
      providers: [
        provideRouter([]),
        { provide: AreaService, useValue: area },
        { provide: RETO_DE_HOY, useValue: jasmine.createSpy('reto de hoy').and.callFake((_id: number, _d: unknown, dia?: string) => retoDelDia(dia)) },
        { provide: CatalogoService, useValue: catalogoFalso },
        { provide: EventosPublicosService, useValue: eventos },
        { provide: ScrollLockService, useValue: { lock: () => () => undefined } },
        { provide: CARGAR_DIRECTOR, useValue: () => cargarDirector() },
      ],
    });
    // «Ahora» de la pantalla: lunes 11/01/2027, como el boceto. Se lee al pintar y al cambiar el día del área.
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2027, 0, 11, 9, 30));
    crear();
  });

  function crear(): void {
    fixture = TestBed.createComponent(AreaInicioComponent);
  }

  afterEach(() => {
    fixture.destroy();
    jasmine.clock().uninstall();
  });

  it('nino: cabeza de familia, Tu cinturón con rayitas, próxima clase, reto y eventos', () => {
    nino();
    pintar();

    expect(texto('.a-mano')).toBe('¡Hola!');
    expect(texto('h1')).toBe('El área de Hugo');
    expect(raiz().querySelector('h1')!.classList).toContain('largo');
    expect(raiz().querySelector<HTMLImageElement>('img.maki')!.getAttribute('src')).toContain('maki-saludar-3d.webp');
    expect(hay('fieldset.selector-hijo, .selector-lista')).toBeFalse();

    // Tu cinturón
    expect(texto('#h2-cinturon')).toBe('Tu cinturón');
    expect(hay('.chips-deporte')).toBeFalse();
    expect(texto('#hoja-cinturon .deporte-linea')).toBe('Taekwondo');
    expect(hay('#hoja-cinturon .deporte-linea .deporte-icono')).toBeTrue();
    expect(hay('#hoja-cinturon app-area-cinturon svg.cinturon')).toBeTrue();
    expect(texto('.grado')).toBe('Amarillo');
    const piezas = Array.from(raiz().querySelectorAll('.rallita')).map((r) =>
      r.classList.contains('llena') ? 'llena' : r.classList.contains('media') ? 'media' : 'vacia'
    );
    expect(piezas).toEqual(['llena', 'llena', 'llena', 'media', 'vacia']);
    expect(raiz().querySelector('.rallitas')!.getAttribute('aria-hidden')).toBe('true');
    expect(texto('.cuenta-rallitas')).toBe('Llevas 3 rayitas y media de 5');
    expect(texto('.animo')).toBe('Te falta 1 y media para estar listo para el examen.');
    expect(textos('.indicador')).toEqual(['Tiempo en el grado: te faltan 2 meses']);
    expect(texto('.secundario')).toBe('Cinturón desde el 14/06/2026 · 2 años en la escuela');

    // Sin convocatoria, sin hoja Examen
    expect(hay('#hoja-examen')).toBeFalse();

    // Tu próxima clase
    expect(texto('#h2-clase')).toBe('Tu próxima clase');
    expect(texto('#hoja-clase .cuando')).toBe('Mañana, martes, a las 17:00');
    expect(texto('.clase-de')).toBe('Taekwondo · Taekwondo infantil (5 a 10 años)');
    expect(hay('.otras-clases')).toBeFalse();
    expect(enlace('Ver todo el horario')!.getAttribute('href')).toBe('/userpage/clases');

    // Reto de hoy
    expect(texto('#h2-reto')).toBe('Reto de hoy');
    expect(raiz().querySelector<HTMLImageElement>('img.maki-reto')!.getAttribute('src')).toContain('maki-animar-3d.webp');
    expect(texto('.reto-texto')).toBe('Sentadillas: 3 series de 10');
    expect(boton('¿Cómo se hace?')!.getAttribute('aria-haspopup')).toBe('dialog');
    expect(boton('Hecho')!.hasAttribute('aria-disabled')).toBeFalse();
    expect(texto('.racha')).toBe('Llevas 5 días seguidos');
    expect(enlace('Ver clasificación')!.getAttribute('href')).toBe('/userpage/reto');

    // Próximos eventos: dos como mucho
    expect(texto('#h2-eventos')).toBe('Próximos eventos');
    expect(textos('.titulo-ev')).toEqual(['Exhibición de Taekwondo en el pabellón de Umbrete', 'Fiesta de carnaval en la escuela']);
    expect(textos('.cuando-ev')).toEqual(['Sábado, a las 11:00', 'Sábado']);
    expect(textos('.fecha-ev')).toEqual(['30ene', '13feb']);
    expect(textos('.eventos .vh')).toEqual(['30 de enero.', '13 de febrero.']);
    expect(enlace('Ver todos los eventos')!.getAttribute('href')).toBe('/eventos');

    // Las hojas son regiones con su h2
    expect(raiz().querySelector('#hoja-cinturon')!.getAttribute('aria-labelledby')).toBe('h2-cinturon');
  });

  it('varios: selector de persona, chips de deporte, Examen con «+1 más» y enlaces con la persona', () => {
    area.personasListas([LUCIA, HUGO, DANIEL]);
    alumno(
      2,
      [
        inscripcion('TAEKWONDO', 'AMARILLO_NARANJA', { aplicaRallas: true, mediasRallas: 4, mesesParaCumplirTiempo: 0, fechaGrado: '2026-09-20', fechaAltaInicial: '2024-01-05' }),
        inscripcion('KICKBOXING', 'BLANCO_AMARILLO', { principal: false, aplicaRallas: false, mediasRallas: null, mesesParaCumplirTiempo: 3, fechaGrado: '2026-10-01', fechaAltaInicial: '2026-01-01' }),
      ],
      [TURNO_TKD, TURNO_KB],
      [
        { id: 21, fechaConvocatoria: '2027-02-06', deporte: 'KICKBOXING' },
        { id: 20, fechaConvocatoria: '2027-01-23', deporte: 'TAEKWONDO' },
      ],
      PENDIENTE(2)
    );
    material(2, 'TAEKWONDO', 'NARANJA');
    material(2, 'KICKBOXING', 'AMARILLO');
    reto = 'Patadas al aire: 20 con cada pierna';
    pintar();

    expect(texto('h1')).toBe('El área de Lucía');
    expect(radio('Lucía')!.checked).toBeTrue();
    expect(radio('Hugo')).not.toBeNull();

    expect(radio('Taekwondo')!.checked).toBeTrue();
    expect(textos('#hoja-cinturon legend')).toEqual(['Deporte']);
    expect(texto('.grado')).toBe('Amarillo-naranja');
    expect(texto('.cuenta-rallitas')).toBe('Llevas 2 rayitas de 5');
    expect(texto('.animo')).toBe('Te faltan 3 para estar lista para el examen.');
    expect(textos('.indicador')).toEqual(['Tiempo en el grado: cumplido']);
    expect(raiz().querySelector('.indicador')!.classList).toContain('bien');
    expect(texto('.secundario')).toBe('Cinturón desde el 20/09/2026 · 3 años en la escuela');

    // Kickboxing: sin rallitas (no aplican)
    const kb = radio('Kickboxing Light')!;
    kb.checked = true;
    kb.dispatchEvent(new Event('change'));
    pintar();
    expect(texto('#h2-cinturon')).toBe('Tu cinturón');
    expect(texto('#hoja-cinturon .deporte-linea')).toBe('Kickboxing Light');
    expect(texto('.grado')).toBe('Blanco-amarillo');
    expect(hay('.bloque-rallitas')).toBeFalse();
    expect(hay('.cuenta-rallitas, .animo')).toBeFalse();
    expect(textos('.indicador')).toEqual(['Tiempo en el grado: te faltan 3 meses']);
    // Antigüedad desde su alta en Kickboxing (01/01/2026), no la de la escuela (boceto: «1 año en Kickboxing Light»)
    expect(texto('.secundario')).toBe('Cinturón desde el 01/10/2026 · 1 año en Kickboxing Light');

    // Examen: la primera por fecha, sin hora; la otra en «+1 más»
    expect(texto('#h2-examen')).toBe('Examen');
    expect(texto('#hoja-examen .cuando')).toBe('Sábado 23 de enero');
    expect(texto('.cuando-sub')).toBe('Dentro de 12 días · Taekwondo');
    expect(texto('.examen-de')).toBe('Te examinas de: cinturón naranja');
    expect(texto('.examen-estado')).toBe('Apuntada');
    expect(texto('.mas summary')).toBe('+1 más');
    expect(textos('.mas li')).toEqual(['Kickboxing LightSábado 6 de febrero · cinturón amarillo']);
    expect(enlace('Ver material de examen')!.getAttribute('href')).toBe('/userpage/examen?alumnoId=2');

    // Próxima clase y la de otro deporte
    expect(textos('.otras-clases li')).toEqual(['Kickboxing Light: miércoles, a las 20:00']);
    expect(hay('.otras-clases svg.icono')).toBeTrue();
    expect(enlace('Ver todo el horario')!.getAttribute('href')).toBe('/userpage/clases?alumnoId=2');
    expect(enlace('Ver clasificación')!.getAttribute('href')).toBe('/userpage/reto?alumnoId=2');
  });

  it('varios: al elegir a Daniel (sin clases), su cinturón vuelve al primer deporte y «Todavía no tienes clases…»', () => {
    area.personasListas([LUCIA, HUGO, DANIEL]);
    alumno(2, [inscripcion('TAEKWONDO', 'AMARILLO')], [TURNO_TKD], [], PENDIENTE());
    alumno(3, [inscripcion('TAEKWONDO', 'BLANCO', { aplicaRallas: true, mediasRallas: 0, mesesParaCumplirTiempo: 2, fechaGrado: '2027-01-07', fechaAltaInicial: '2027-01-07' })], [], [], PENDIENTE(0));
    pintar();

    radio('Daniel')!.click();
    pintar();

    expect(texto('h1')).toBe('El área de Daniel');
    expect(texto('.grado')).toBe('Blanco');
    expect(texto('.sin-dato')).toBe('Todavía no tienes clases asignadas. Pregunta en recepción.');
    expect(hay('#hoja-clase .cuando')).toBeFalse();
    expect(hay('.racha')).toBeFalse();
    expect(texto('.secundario')).toBe('Cinturón desde el 07/01/2027 · Recién llegado a la escuela');
  });

  it('listo: rayitas completas, Apta y examen en femenino', () => {
    area.personasListas([LUCIA]);
    alumno(
      2,
      [inscripcion('TAEKWONDO', 'NARANJA_VERDE', { aplicaRallas: true, mediasRallas: 10, mesesParaCumplirTiempo: 0, aptoParaExamen: true, fechaGrado: '2026-05-15', fechaAltaInicial: '2023-09-01' })],
      [TURNO_TKD],
      [{ id: 20, fechaConvocatoria: '2027-01-23', deporte: 'TAEKWONDO' }],
      PENDIENTE(9)
    );
    material(2, 'TAEKWONDO', 'VERDE');
    pintar();

    expect(textos('.rallita.llena').length).toBe(5);
    expect(texto('.cuenta-rallitas')).toBe('Llevas 5 rayitas de 5');
    expect(texto('.animo')).toBe('¡Las tienes todas! Ya estás lista.');
    expect(textos('.indicador')).toEqual(['Tiempo en el grado: cumplido', 'Examen: Apta']);
    expect(texto('.indicador .pastilla')).toBe('Apta');
    expect(texto('.cuando-sub')).toBe('Dentro de 12 días');
    expect(texto('.examen-de')).toBe('Te examinas de: cinturón verde');
    expect(texto('.examen-estado')).toBe('Apuntada');
    expect(hay('.mas')).toBeFalse();
    expect(texto('.racha')).toBe('Llevas 9 días seguidos');
  });

  it('sin género: «Inscripción hecha» y «Puede examinarse»', () => {
    const SIN_GENERO: PersonaArea = { id: 6, nombre: 'Alex', relacion: 'TUTOR' };
    area.personasListas([SIN_GENERO]);
    alumno(6, [tkdHugo({ aptoParaExamen: true })], [TURNO_TKD], [{ id: 30, fechaConvocatoria: '2027-01-12', deporte: 'TAEKWONDO' }], PENDIENTE());
    pintar();

    expect(texto('.examen-estado')).toBe('Inscripción hecha');
    expect(texto('.indicador .pastilla')).toBe('Puede examinarse');
  });

  it('en masculino: Apuntado, Apto y «Dentro de 1 día»', () => {
    area.personasListas([HUGO]);
    alumno(1, [tkdHugo({ aptoParaExamen: true })], [TURNO_TKD], [{ id: 30, fechaConvocatoria: '2027-01-12', deporte: 'TAEKWONDO' }], PENDIENTE());
    pintar();

    expect(texto('.examen-estado')).toBe('Apuntado');
    expect(texto('.indicador .pastilla')).toBe('Apto');
    expect(texto('.cuando-sub')).toBe('Dentro de 1 día');
    expect(texto('#hoja-examen .cuando')).toBe('Martes 12 de enero');
  });

  it('sin-rallitas: cinco vacías, sin «Llevas…» y la frase de las primeras', () => {
    area.personasListas([HUGO]);
    alumno(1, [tkdHugo({ grado: 'NARANJA', mediasRallas: 0, mesesParaCumplirTiempo: 4, fechaGrado: '2027-01-09' })], [TURNO_TKD], [], PENDIENTE());
    pintar();

    expect(raiz().querySelectorAll('.rallita').length).toBe(5);
    expect(raiz().querySelectorAll('.rallita.llena, .rallita.media').length).toBe(0);
    expect(hay('.cuenta-rallitas')).toBeFalse();
    expect(texto('.animo')).toBe('Aún no tienes rayitas. Las primeras llegan pronto.');
    expect(textos('.indicador')).toEqual(['Tiempo en el grado: te faltan 4 meses']);
  });

  it('dan: cuenta propia, «¡Hola, Javier!» y «Tu área»; PUM/DAN sin fila ni textos de rayitas', () => {
    area.nombreCuenta.set('Javier');
    area.personasListas([JAVIER]);
    alumno(
      4,
      [inscripcion('TAEKWONDO', 'NEGRO_1_DAN', { aplicaRallas: true, mediasRallas: 6, mesesParaCumplirTiempo: 8, fechaGrado: '2025-09-12', fechaAltaInicial: '2012-09-01' })],
      [{ ...TURNO_TKD, horaInicio: '19:00', horaFin: '20:00', grupoNombre: 'Taekwondo adultos' }],
      [],
      PENDIENTE(12)
    );
    pintar();

    expect(texto('.a-mano')).toBe('¡Hola, Javier!');
    expect(texto('h1')).toBe('Tu área');
    expect(raiz().querySelector('h1')!.classList).not.toContain('largo');
    expect(texto('.grado')).toBe('Negro 1.º DAN');
    expect(hay('.bloque-rallitas, .cuenta-rallitas, .animo')).toBeFalse();
    expect(textos('.indicador')).toEqual(['Tiempo en el grado: te faltan 8 meses']);
    expect(texto('.secundario')).toBe('Cinturón desde el 12/09/2025 · 14 años en la escuela');
    expect(texto('.clase-de')).toBe('Taekwondo · Taekwondo adultos');
  });

  it('pilates: variante «Tu deporte» con la antigüedad y CON reto (decisión del propietario)', () => {
    area.nombreCuenta.set('Carmen');
    area.personasListas([CARMEN]);
    alumno(
      5,
      [inscripcion('PILATES', null, { fechaGrado: null, fechaAltaInicial: '2025-10-02', fechaAlta: '2025-10-02' })],
      [{ id: 13, diaSemana: 'Martes', horaInicio: '10:00', horaFin: '11:00', tipoGrupo: 'Pilates', grupoNombre: 'Pilates Balance (mañanas)' }],
      [],
      PENDIENTE(0)
    );
    reto = 'Respiración diafragmática: 5 minutos';
    pintar();

    expect(texto('.a-mano')).toBe('¡Hola, Carmen!');
    expect(texto('#h2-cinturon')).toBe('Pilates Balance');
    expect(texto('#hoja-cinturon .deporte-linea')).toBe('Tu deporte');
    expect(texto('.antiguedad')).toBe('1 año y 3 meses');
    expect(texto('.grado-sub')).toBe('en Pilates Balance, desde el 02/10/2025');
    expect(hay('app-area-cinturon, .grado, .indicadores, .secundario')).toBeFalse();
    expect(texto('#hoja-clase .cuando')).toBe('Mañana, martes, a las 10:00');
    expect(texto('.reto-texto')).toBe('Respiración diafragmática: 5 minutos');
    expect(boton('Hecho')).not.toBeNull();
  });

  it('sin reto, la hoja del reto no sale', () => {
    nino();
    reto = null;
    pintar();
    expect(hay('#hoja-reto')).toBeFalse();
    expect(hay('#hoja-clase')).toBeTrue();
  });

  it('casi: los singulares (1 rayita, 1 mes, 1 día)', () => {
    area.personasListas([HUGO]);
    alumno(1, [tkdHugo({ mediasRallas: 8, mesesParaCumplirTiempo: 1 })], [TURNO_TKD], [], PENDIENTE(1));
    pintar();

    expect(texto('.cuenta-rallitas')).toBe('Llevas 4 rayitas de 5');
    expect(texto('.animo')).toBe('Te falta 1 para estar listo para el examen.');
    expect(textos('.indicador')).toEqual(['Tiempo en el grado: te falta 1 mes']);
    expect(texto('.racha')).toBe('Llevas 1 día seguido');
  });

  it('media rayita y «1 rayita y media» en singular', () => {
    area.personasListas([HUGO]);
    alumno(1, [tkdHugo({ mediasRallas: 1 })], [TURNO_TKD], [], PENDIENTE());
    pintar();
    expect(texto('.cuenta-rallitas')).toBe('Llevas media rayita de 5');
    expect(texto('.animo')).toBe('Te faltan 4 y media para estar listo para el examen.');

    area.poner('deportes:1', [tkdHugo({ mediasRallas: 3 })]);
    pintar();
    expect(texto('.cuenta-rallitas')).toBe('Llevas 1 rayita y media de 5');
  });

  it('sin datos nuevos de la API (rayitas, meses, fecha de grado): no se pinta nada inventado', () => {
    area.personasListas([HUGO]);
    alumno(1, [inscripcion('TAEKWONDO', 'AMARILLO', { fechaGrado: null, fechaAltaInicial: null, fechaAlta: null })], [TURNO_TKD], [], PENDIENTE());
    pintar();
    expect(texto('.grado')).toBe('Amarillo');
    expect(hay('.bloque-rallitas, .indicadores, .secundario')).toBeFalse();
  });

  it('otro deporte sin fecha de alta: no pinta su antigüedad (ni la de la escuela)', () => {
    area.personasListas([HUGO]);
    alumno(
      1,
      [
        inscripcion('TAEKWONDO', 'AMARILLO', { fechaAltaInicial: '2025-01-01' }),
        inscripcion('KICKBOXING', 'BLANCO_AMARILLO', { principal: false, fechaGrado: '2026-10-01', fechaAltaInicial: null, fechaAlta: null }),
      ],
      [TURNO_TKD, TURNO_KB],
      [],
      PENDIENTE()
    );
    pintar();
    expect(texto('.secundario')).toBe('Cinturón desde el 14/06/2026 · 2 años en la escuela');

    const kb = radio('Kickboxing Light')!;
    kb.checked = true;
    kb.dispatchEvent(new Event('change'));
    pintar();
    expect(texto('.secundario')).toBe('Cinturón desde el 01/10/2026');
  });

  it('reto-hecho: «Hecho hoy» sin botón y la racha', () => {
    area.personasListas([HUGO]);
    alumno(1, [tkdHugo()], [TURNO_TKD], [], HECHO(6));
    pintar();

    expect(texto('.reto-hecho')).toBe('Hecho hoy');
    expect(boton('Hecho')).toBeNull();
    expect(texto('.racha')).toBe('Llevas 6 días seguidos');
  });

  it('al pulsar «Hecho» guarda, «Hecho hoy» recibe el foco y Maki salta una vez', async () => {
    nino();
    area.completarReto.and.callFake((id: number) => {
      area.poner(`reto:${id}`, HECHO(6));
      return of(HECHO(6));
    });
    pintar();
    document.body.appendChild(raiz());

    boton('Hecho')!.click();
    pintar();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(area.completarReto).toHaveBeenCalledOnceWith(1);
    expect(texto('.reto-hecho')).toBe('Hecho hoy');
    expect(document.activeElement).toBe(raiz().querySelector('.reto-hecho'));
    expect(raiz().querySelector('img.maki-reto')!.classList).toContain('celebra');
    expect(texto('.racha')).toBe('Llevas 6 días seguidos');
  });

  it('si no se guarda, el aviso va junto al botón (sin emergentes) y el botón sigue', () => {
    nino();
    area.completarReto.and.returnValue(throwError(() => new Error('sin red')));
    pintar();

    boton('Hecho')!.click();
    pintar();

    const aviso = raiz().querySelector('.aviso-fila')!;
    expect(limpio(aviso.textContent)).toBe('No se ha guardado. Comprueba tu conexión y vuelve a pulsar «Hecho».');
    expect(aviso.getAttribute('role')).toBe('alert');
    expect(boton('Hecho')!.getAttribute('aria-describedby')).toBe(aviso.id);
    expect(raiz().querySelector('img.maki-reto')!.classList).not.toContain('celebra');
  });

  it('vista previa del panel: «Hecho» con aria-disabled y sin escribir nada', () => {
    nino();
    area.soloLectura.set(true);
    pintar();

    const hecho = boton('Hecho')!;
    expect(hecho.getAttribute('aria-disabled')).toBe('true');
    hecho.click();
    pintar();
    expect(area.completarReto).not.toHaveBeenCalled();
    expect(hay('.aviso-fila')).toBeFalse();
  });

  it('reto-ayuda: «¿Cómo se hace?» abre la explicación del reto', () => {
    nino();
    reto = 'Burpees: 2 series de 8';
    pintar();
    document.body.appendChild(raiz());

    boton('¿Cómo se hace?')!.click();
    pintar();

    const dialogo = raiz().querySelector('[role="dialog"]');
    expect(dialogo).not.toBeNull();
    expect(dialogo!.getAttribute('aria-modal')).toBe('true');
    expect(limpio(dialogo!.querySelector('h2')!.textContent)).toBe('Burpees');
  });

  it('cargando: esqueletos con la forma de las hojas, aria-busy y texto oculto', () => {
    area.personasListas([HUGO]);
    area.poner('deportes:1', [tkdHugo()]);
    pintar();

    const cargando = raiz().querySelector('app-area-cargando')!;
    expect(cargando.getAttribute('aria-busy')).toBe('true');
    expect(limpio(cargando.querySelector('[role="status"]')!.textContent)).toBe('Cargando tus datos…');
    expect(cargando.querySelectorAll('app-escaparate-hoja').length).toBe(3);
    expect(hay('#hoja-cinturon')).toBeFalse();
  });

  it('error: aviso con icono y «Volver a intentarlo», que pide otra vez lo que falló', () => {
    area.personasListas([HUGO]);
    alumno(1, [tkdHugo()], [], [], PENDIENTE());
    area.poner('turnos:1', 'error');
    pintar();

    expect(texto('.aviso-titulo')).toBe('No hemos podido cargar tus datos.');
    expect(texto('.aviso-sub')).toBe('Comprueba tu conexión y vuelve a intentarlo.');
    expect(hay('.icono-grande')).toBeTrue();
    expect(hay('#hoja-cinturon')).toBeFalse();
    expect(raiz().querySelector('.aviso-titulo')!.getAttribute('role')).toBe('alert');
    boton('Volver a intentarlo')!.click();
    expect(area.recurso('turnos:1').reintentar).toHaveBeenCalled();
    expect(area.recurso('deportes:1').reintentar).not.toHaveBeenCalled();
  });

  it('error al cargar las personas: reintenta las personas', () => {
    area.cargaPersonasS.set({ estado: 'error' });
    pintar();
    boton('Volver a intentarlo')!.click();
    expect(area.reintentarPersonas).toHaveBeenCalled();
  });

  it('vacio: cuenta sin alumno, con el teléfono pulsable', () => {
    area.personasListas([]);
    pintar();

    expect(texto('.a-mano')).toBe('¡Hola!');
    expect(texto('h1')).toBe('Tu área');
    expect(texto('.aviso-titulo')).toBe('Tu cuenta todavía no está vinculada a ningún alumno.');
    expect(texto('.aviso-tel')).toBe('Escríbenos o llama al 625 752 354 y lo arreglamos.');
    expect(raiz().querySelector('.aviso-tel a.tel')!.getAttribute('href')).toBe('tel:+34625752354');
    expect(boton('Volver a intentarlo')).toBeNull();
  });

  it('si los eventos fallan, la hoja de eventos no sale y el resto sí', () => {
    eventos.lista.and.returnValue(throwError(() => new Error('500')));
    fixture.destroy();
    crear();
    nino();
    pintar();
    expect(hay('#hoja-eventos')).toBeFalse();
    expect(hay('#hoja-reto')).toBeTrue();
  });

  describe('«Te examinas de» con el siguiente grado de la API (que conoce la edad)', () => {
    const conv = (id: number, deporte = 'TAEKWONDO') => [{ id, fechaConvocatoria: '2027-01-23', deporte }];

    it('menor y adulto con el mismo grado y siguientes distintos; también PUM/DAN', () => {
      area.personasListas([HUGO, LUCIA]);
      // Hugo (menor) en amarillo: el siguiente es el intermedio amarillo-naranja.
      alumno(1, [tkdHugo()], [TURNO_TKD], conv(20), PENDIENTE());
      material(1, 'TAEKWONDO', 'AMARILLO_NARANJA');
      // Lucía (adulta) en rojo: el siguiente es 1.º DAN (un menor iría a 1.º PUM).
      alumno(2, [inscripcion('TAEKWONDO', 'ROJO')], [TURNO_TKD], conv(21), PENDIENTE());
      material(2, 'TAEKWONDO', 'NEGRO_1_DAN');
      pintar();
      expect(texto('.examen-de')).toBe('Te examinas de: cinturón amarillo-naranja');

      radio('Lucía')!.click();
      pintar();
      expect(texto('.examen-de')).toBe('Te examinas de: cinturón negro 1.º DAN');
    });

    it('un menor en rojo se examina de 1.º PUM', () => {
      area.personasListas([HUGO]);
      alumno(1, [tkdHugo({ grado: 'ROJO' })], [TURNO_TKD], conv(20), PENDIENTE());
      material(1, 'TAEKWONDO', 'ROJO_NEGRO_1_PUM');
      pintar();
      expect(texto('.examen-de')).toBe('Te examinas de: cinturón rojo-negro 1.º PUM');
    });

    it('si el material falla, no trae siguiente o aún carga, la línea no sale (sin error de pantalla)', () => {
      area.personasListas([HUGO]);
      alumno(1, [tkdHugo({ grado: 'VERDE' })], [TURNO_TKD], conv(20), PENDIENTE());
      material(1, 'TAEKWONDO', 'cargando');
      pintar();
      expect(hay('#hoja-examen')).toBeTrue();
      expect(hay('.examen-de')).toBeFalse();

      material(1, 'TAEKWONDO', 'error');
      pintar();
      expect(hay('#hoja-examen')).toBeTrue();
      expect(hay('.examen-de')).toBeFalse();
      expect(hay('.aviso-titulo')).toBeFalse();

      material(1, 'TAEKWONDO', null);
      pintar();
      expect(hay('.examen-de')).toBeFalse();
    });

    it('la respuesta tardía del material de la persona anterior no se pinta en la nueva', () => {
      area.personasListas([LUCIA, HUGO]);
      alumno(2, [inscripcion('TAEKWONDO', 'AMARILLO')], [TURNO_TKD], conv(21), PENDIENTE());
      material(2, 'TAEKWONDO', 'cargando');
      alumno(1, [tkdHugo()], [TURNO_TKD], conv(20), PENDIENTE());
      material(1, 'TAEKWONDO', 'AMARILLO_NARANJA');
      pintar();
      expect(hay('.examen-de')).toBeFalse();

      radio('Hugo')!.click();
      pintar();
      material(2, 'TAEKWONDO', 'NARANJA');
      pintar();
      expect(texto('h1')).toBe('El área de Hugo');
      expect(texto('.examen-de')).toBe('Te examinas de: cinturón amarillo-naranja');
    });
  });

  it('cambio de persona con una carga a medias: la respuesta tardía de la anterior no se pinta en la nueva', () => {
    area.personasListas([LUCIA, HUGO]);
    alumno(2, [inscripcion('TAEKWONDO', 'NARANJA')], [TURNO_TKD], [], PENDIENTE());
    area.poner('deportes:2', 'cargando');
    alumno(1, [tkdHugo()], [TURNO_TKD], [], HECHO(6));
    pintar();
    expect(hay('app-area-cargando')).toBeTrue();

    radio('Hugo')!.click();
    pintar();
    area.poner('deportes:2', [inscripcion('TAEKWONDO', 'NARANJA')]);
    area.poner('reto:2', PENDIENTE(1));
    pintar();

    expect(texto('h1')).toBe('El área de Hugo');
    expect(texto('.grado')).toBe('Amarillo');
    expect(texto('.reto-hecho')).toBe('Hecho hoy');
    expect(texto('.racha')).toBe('Llevas 6 días seguidos');
  });

  describe('cambio de día (medianoche de Madrid, `AreaService.hoy`)', () => {
    it('el reto, «Hecho hoy», la próxima clase y el examen pasan al día nuevo', () => {
      area.personasListas([HUGO]);
      alumno(1, [tkdHugo()], [TURNO_TKD], [{ id: 20, fechaConvocatoria: '2027-01-23', deporte: 'TAEKWONDO' }], HECHO(6));
      retos['2027-01-12'] = 'Burpees: 2 series de 8';
      pintar();
      expect(texto('.reto-texto')).toBe('Sentadillas: 3 series de 10');
      expect(texto('.reto-hecho')).toBe('Hecho hoy');
      expect(texto('#hoja-clase .cuando')).toBe('Mañana, martes, a las 17:00');
      expect(texto('.cuando-sub')).toBe('Dentro de 12 días');

      jasmine.clock().mockDate(new Date(2027, 0, 12, 0, 0, 5));
      area.cambiarDia('2027-01-12');
      pintar();
      expect(hay('.reto-hecho')).toBeFalse();

      area.poner('reto:1', PENDIENTE(6));
      pintar();
      expect(texto('.reto-texto')).toBe('Burpees: 2 series de 8');
      expect(hay('.reto-hecho')).toBeFalse();
      expect(boton('Hecho')).not.toBeNull();
      expect(texto('#hoja-clase .cuando')).toBe('Hoy, a las 17:00');
      expect(texto('.cuando-sub')).toBe('Dentro de 11 días');
    });

    it('al elegir a otra persona tras medianoche, no se pinta su «Hecho hoy» de ayer', () => {
      area.personasListas([HUGO, LUCIA]);
      alumno(1, [tkdHugo()], [TURNO_TKD], [], HECHO(6));
      alumno(2, [inscripcion('TAEKWONDO', 'NARANJA')], [TURNO_TKD], [], HECHO(3));
      pintar();

      jasmine.clock().mockDate(new Date(2027, 0, 12, 0, 0, 5));
      area.cambiarDia('2027-01-12');
      area.poner('reto:1', PENDIENTE(6));
      pintar();
      radio('Lucía')!.click();
      pintar();
      expect(hay('.reto-hecho')).toBeFalse();

      area.poner('reto:2', PENDIENTE(3));
      pintar();
      expect(boton('Hecho')).not.toBeNull();
    });
  });

  describe('«Hecho» por persona', () => {
    it('Maki salta una vez: la señal se quita al acabar la animación y no vuelve al regresar a la persona', () => {
      area.personasListas([HUGO, LUCIA]);
      alumno(1, [tkdHugo()], [TURNO_TKD], [], PENDIENTE());
      alumno(2, [inscripcion('TAEKWONDO', 'NARANJA')], [TURNO_TKD], [], PENDIENTE());
      area.completarReto.and.callFake((id: number) => {
        area.poner(`reto:${id}`, HECHO(6));
        return of(HECHO(6));
      });
      pintar();
      const maki = () => raiz().querySelector('img.maki-reto')!;

      boton('Hecho')!.click();
      pintar();
      expect(maki().classList).toContain('celebra');
      maki().dispatchEvent(new Event('animationend'));
      pintar();
      expect(maki().classList).not.toContain('celebra');

      // Sin acabar la animación (movimiento reducido): al ir a otra persona y volver, tampoco salta otra vez.
      area.poner('reto:1', PENDIENTE());
      pintar();
      boton('Hecho')!.click();
      pintar();
      expect(maki().classList).toContain('celebra');
      radio('Lucía')!.click();
      pintar();
      radio('Hugo')!.click();
      pintar();
      expect(maki().classList).not.toContain('celebra');
    });

    it('mientras guarda una persona, el «Hecho» de otra no se ignora y el foco no salta a otra persona', async () => {
      area.personasListas([HUGO, LUCIA]);
      alumno(1, [tkdHugo()], [TURNO_TKD], [], PENDIENTE());
      alumno(2, [inscripcion('TAEKWONDO', 'NARANJA')], [TURNO_TKD], [], PENDIENTE());
      const guardados = new Map<number, Subject<RetoDiarioEstado>>();
      area.completarReto.and.callFake((id: number) => {
        const s = new Subject<RetoDiarioEstado>();
        guardados.set(id, s);
        return s;
      });
      pintar();
      document.body.appendChild(raiz());

      boton('Hecho')!.click(); // Hugo, en vuelo
      pintar();
      radio('Lucía')!.click();
      pintar();
      boton('Hecho')!.click(); // Lucía
      pintar();
      expect(area.completarReto.calls.allArgs()).toEqual([[1], [2]]);

      area.poner('reto:2', HECHO(4));
      guardados.get(2)!.next(HECHO(4));
      pintar();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(document.activeElement).toBe(raiz().querySelector('.reto-hecho'));

      // Llega tarde el de Hugo: ni foco ni salto en la pantalla de Lucía.
      const otro = enlace('Ver clasificación')!;
      otro.focus();
      raiz().querySelector('img.maki-reto')!.dispatchEvent(new Event('animationend'));
      area.poner('reto:1', HECHO(6));
      guardados.get(1)!.next(HECHO(6));
      pintar();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(texto('h1')).toBe('El área de Lucía');
      expect(document.activeElement).toBe(otro);
      expect(raiz().querySelector('img.maki-reto')!.classList).not.toContain('celebra');
    });
  });

  describe('celebraciones', () => {
    /** Sin `vista`, como la API anterior. */
    const ASCENSO = (id = 12, deporte = 'TAEKWONDO', gradoAnterior: string | null = 'BLANCO', gradoNuevo = 'AMARILLO', vista?: boolean) => ({
      id,
      deporte,
      gradoAnterior,
      gradoNuevo,
      ...(vista === undefined ? {} : { vista }),
    });
    const CUMPLE = (vista = false) => ({ anio: 2027, vista });
    const respira = async () => {
      for (let vuelta = 0; vuelta < 3; vuelta++) {
        for (let i = 0; i < 8; i++) await Promise.resolve();
        pintar();
      }
    };
    const tipos = () => director.salidas.map((s) => `${s.c.tipo}:${s.c.clave}`);

    function familia(): void {
      area.personasListas([LUCIA, HUGO]);
      alumno(2, [tkdHugo(), inscripcion('KICKBOXING', 'AMARILLO', { principal: false })], [TURNO_TKD], [], PENDIENTE());
      alumno(1, [tkdHugo()], [TURNO_TKD], [], PENDIENTE());
    }

    for (const [caso, valor] of [['falla', 'error'], ['tarda', 'cargando'], ['viene vacía', { cumpleanos: null, ascensos: [] }]] as const) {
      it(`si la petición ${caso}, Inicio sale normal y no se carga nada`, async () => {
        nino();
        area.poner('celebraciones:1', valor);
        pintar();
        await respira();
        expect(hay('.rejilla-inicio')).toBeTrue();
        expect(hay('app-area-aviso-maki')).toBeFalse();
        expect(texto('.a-mano')).toBe('¡Hola!');
        expect(hay('.maki-boton')).toBeFalse();
        expect(hay('app-area-banderines')).toBeFalse();
        expect(cargarDirector).not.toHaveBeenCalled();
      });
    }

    it('no sale nada hasta que Inicio está listo', async () => {
      nino();
      area.poner('turnos:1', 'cargando');
      area.poner('celebraciones:1', { cumpleanos: CUMPLE(), ascensos: [] });
      pintar();
      await respira();
      expect(cargarDirector).not.toHaveBeenCalled();
      expect(hay('.maki-boton')).toBeFalse();
      area.poner('turnos:1', [TURNO_TKD]);
      pintar();
      await respira();
      expect(tipos()).toEqual(['CUMPLEANOS:2027']);
    });

    it('cumpleaños de un hijo: momento, saludo y Maki de fiesta; se marca al aparecer y no se repite', async () => {
      nino();
      area.poner('celebraciones:1', { cumpleanos: CUMPLE(), ascensos: [] });
      pintar();
      await respira();
      const { guion, acaba } = director.salidas[0];
      expect(guion.persona).toEqual({ nombre: 'Hugo', propia: false });
      expect(guion.vigente()).toBeTrue();
      expect(area.marcarCelebracion).not.toHaveBeenCalled();
      guion.alAparecer();
      expect(area.marcarCelebracion).toHaveBeenCalledOnceWith(1, 'CUMPLEANOS', 2027);
      acaba();
      await respira();
      expect(director.celebra).toHaveBeenCalledTimes(1);

      expect(texto('.a-mano')).toBe('¡Hoy es el cumpleaños de Hugo!');
      expect(raiz().querySelector('.cabeza')!.classList).toContain('fiesta');
      expect(hay('app-area-banderines')).toBeTrue();
      expect(raiz().querySelector('.maki-boton')!.getAttribute('aria-label')).toBe('Maki: repetir el confeti');
      expect(hay('.maki.asoma')).toBeFalse();
      raiz().querySelector<HTMLButtonElement>('.maki-boton')!.click();
      await respira();
      expect(director.tocaMaki).toHaveBeenCalledOnceWith(raiz());
    });

    it('cumpleaños ya visto: directamente el estado del día y Maki asoma; a la propia persona, «¡Feliz cumpleaños!»', async () => {
      area.personasListas([CARMEN]);
      area.nombreCuenta.set('Carmen');
      alumno(5, [tkdHugo()], [TURNO_TKD], [], PENDIENTE());
      area.poner('celebraciones:5', { cumpleanos: CUMPLE(true), ascensos: [] });
      pintar();
      await respira();
      expect(director.celebra).not.toHaveBeenCalled();
      expect(area.marcarCelebracion).not.toHaveBeenCalled();
      expect(texto('.a-mano')).toBe('¡Feliz cumpleaños, Carmen!');
      expect(hay('.maki.asoma')).toBeTrue();
      expect(hay('app-area-banderines')).toBeTrue();
    });

    it('cinturones uno tras otro y, al final, el cumpleaños; antes de volar se elige el deporte del ascenso', async () => {
      familia();
      area.poner('celebraciones:2', { cumpleanos: CUMPLE(), ascensos: [ASCENSO(12, 'KICKBOXING'), ASCENSO(15, 'TAEKWONDO', null)] });
      pintar();
      await respira();
      expect(tipos()).toEqual(['CINTURON:12']);
      expect(radio('Taekwondo')!.checked).toBeTrue();
      director.salidas[0].guion.alAparecer();
      director.salidas[0].guion.alCubrir();
      pintar();
      expect(radio('Kickboxing Light')!.checked).toBeTrue();
      await respira();
      expect(tipos()).toEqual(['CINTURON:12']);
      director.salidas[0].acaba();
      await respira();
      expect(tipos()).toEqual(['CINTURON:12', 'CINTURON:15']);
      expect((director.salidas[1].c as { viejo: unknown }).viejo).toBeNull();
      director.salidas[1].guion.alAparecer();
      director.salidas[1].guion.alCubrir();
      pintar();
      expect(radio('Taekwondo')!.checked).toBeTrue();
      director.salidas[1].acaba();
      await respira();
      expect(tipos()).toEqual(['CINTURON:12', 'CINTURON:15', 'CUMPLEANOS:2027']);
    });

    it('grado fuera del catálogo o deporte que no se ve: ni se celebra ni se marca', async () => {
      nino();
      area.poner('celebraciones:1', { cumpleanos: null, ascensos: [ASCENSO(1, 'TAEKWONDO', 'BLANCO', 'MORADO'), ASCENSO(2, 'KICKBOXING')] });
      pintar();
      await respira();
      expect(cargarDirector).not.toHaveBeenCalled();
      expect(area.marcarCelebracion).not.toHaveBeenCalled();
    });

    it('solo los de la persona elegida; al cambiar se cancela y se miran los de la nueva', async () => {
      familia();
      area.poner('celebraciones:2', { cumpleanos: null, ascensos: [ASCENSO()] });
      area.poner('celebraciones:1', { cumpleanos: CUMPLE(), ascensos: [] });
      pintar();
      await respira();
      expect(tipos()).toEqual(['CINTURON:12']);
      const { guion, acaba } = director.salidas[0];
      area.elegir(1);
      pintar();
      expect(guion.vigente()).toBeFalse();
      expect(director.cancela).toHaveBeenCalled();
      acaba();
      await respira();
      expect(tipos()).toEqual(['CINTURON:12', 'CUMPLEANOS:2027']);
      expect(director.salidas[1].c.alumnoId).toBe(1);
      expect(director.salidas[1].guion.persona.nombre).toBe('Hugo');
    });

    it('si cambia la persona mientras llega el fichero, no sale la de antes', async () => {
      familia();
      let llega!: (d: unknown) => void;
      cargarDirector.and.returnValue(new Promise((r) => (llega = r)));
      area.poner('celebraciones:2', { cumpleanos: CUMPLE(), ascensos: [] });
      area.poner('celebraciones:1', { cumpleanos: null, ascensos: [] });
      pintar();
      area.elegir(1);
      pintar();
      llega(function () { return director; });
      await respira();
      expect(director.celebra).not.toHaveBeenCalled();
    });

    it('si el fichero no llega, Inicio sigue igual, no se marca y no se insiste', async () => {
      cargarDirector.and.callFake(() => Promise.reject(new Error('sin red')));
      nino();
      area.poner('celebraciones:1', { cumpleanos: CUMPLE(), ascensos: [] });
      pintar();
      await respira();
      await respira();
      expect(cargarDirector).toHaveBeenCalledTimes(1);
      expect(area.marcarCelebracion).not.toHaveBeenCalled();
      expect(texto('.a-mano')).toBe('¡Hoy es el cumpleaños de Hugo!');
      expect(hay('.rejilla-inicio')).toBeTrue();
      const ver = raiz().querySelector<HTMLButtonElement>('button.ver-otra');
      expect(ver).not.toBeNull();
      expect(ver!.style.visibility).not.toBe('hidden');
    });

    it('si la puesta en escena se rompe, se cancela para no dejar la página bloqueada', async () => {
      director.celebra.and.callFake(() => Promise.reject(new Error('rota')));
      nino();
      area.poner('celebraciones:1', { cumpleanos: null, ascensos: [ASCENSO()] });
      pintar();
      director.celebra.and.callFake((_c: Celebracion, guion: GuionCelebracion) => {
        guion.alAparecer();
        return Promise.reject(new Error('rota'));
      });
      await respira();
      expect(director.cancela).toHaveBeenCalled();
      expect(hay('.rejilla-inicio')).toBeTrue();
    });

    it('si falla antes de aparecer, no se insiste ni se marca en la API, y sale la siguiente', async () => {
      director.celebra.and.callFake((c: Celebracion) =>
        c.tipo === 'CINTURON' ? Promise.reject(new Error('rota')) : new Promise<void>(() => undefined)
      );
      nino();
      area.poner('celebraciones:1', { cumpleanos: CUMPLE(), ascensos: [ASCENSO()] });
      pintar();
      await respira();
      await respira();
      expect(director.celebra.calls.allArgs().map(([c]) => c.tipo)).toEqual(['CINTURON', 'CUMPLEANOS']);
      expect(area.descartarCelebracion).toHaveBeenCalledOnceWith(1, 'CINTURON', 12);
      expect(area.marcarCelebracion).not.toHaveBeenCalled();
    });

    describe('al cambiar de un hermano sin fiesta al del cumpleaños', () => {
      let main: HTMLElement;
      let scroll: PageScrollService;

      beforeEach(async () => {
        // Como en la aplicación: dentro de `main` y con la cabecera encima.
        main = document.createElement('main');
        main.style.cssText = 'position:absolute;top:76px;left:0;width:390px';
        raiz().before(main);
        main.append(raiz());
        raiz().removeAttribute('id');
        familia();
        area.poner('celebraciones:2', { cumpleanos: null, ascensos: [] });
        area.poner('celebraciones:1', { cumpleanos: CUMPLE(true), ascensos: [] });
        pintar();
        await respira();
        scroll = TestBed.inject(PageScrollService);
      });
      afterEach(() => main.remove());

      it('la página arriba del todo se queda arriba: la cabecera no tapa los banderines', async () => {
        const antes = scroll.captureSnapshot();
        area.elegir(1);
        pintar();
        await respira();
        expect(hay('app-area-banderines')).toBeTrue();
        const mueve = spyOn(scroll, 'scrollToPosition');
        scroll.restoreSnapshot(antes);
        expect(mueve.calls.mostRecent().args[0][1]).toBe(scroll.scrollTop);
      });

      it('con la página ya bajada, el punto de apoyo es el de siempre', () => {
        main.style.top = '-40px';
        expect(scroll.captureSnapshot().anchor?.key).toBe('h1-inicio');
      });
    });

    it('al salir de la pantalla se desmonta todo', async () => {
      nino();
      area.poner('celebraciones:1', { cumpleanos: CUMPLE(), ascensos: [] });
      pintar();
      await respira();
      fixture.destroy();
      expect(director.destruye).toHaveBeenCalled();
    });

    it('cambia el día: se leen otra vez y la fiesta se acaba', async () => {
      nino();
      area.poner('celebraciones:1', { cumpleanos: CUMPLE(true), ascensos: [] });
      pintar();
      expect(hay('.maki-boton')).toBeTrue();
      area.celebraciones.calls.reset();
      area.cambiarDia('2027-01-12');
      area.poner('celebraciones:1', { cumpleanos: null, ascensos: [] });
      area.poner('reto:1', PENDIENTE());
      pintar();
      await respira();
      expect(area.celebraciones).toHaveBeenCalledWith(1);
      expect(hay('.maki-boton')).toBeFalse();
      expect(hay('app-area-banderines')).toBeFalse();
      expect(texto('.a-mano')).toBe('¡Hola!');
    });

    describe('«Ver otra vez»', () => {
      const ver = () => raiz().querySelector<HTMLButtonElement>('button.ver-otra');
      /** A la vista: está y no tiene el sitio solo reservado. */
      const aLaVista = () => !!ver() && ver()!.style.visibility !== 'hidden';

      it('nada que repetir (o fuera del catálogo): sin botón', async () => {
        nino();
        area.poner('celebraciones:1', { cumpleanos: null, ascensos: [ASCENSO(1, 'TAEKWONDO', 'BLANCO', 'MORADO', true)] });
        pintar();
        await respira();
        expect(ver()).toBeNull();
      });

      it('todo ya visto: el botón ya está, sin reproducir nada; con las dos, «la celebración»', async () => {
        nino();
        area.poner('celebraciones:1', { cumpleanos: CUMPLE(true), ascensos: [ASCENSO(12, 'TAEKWONDO', 'BLANCO', 'AMARILLO', true)] });
        pintar();
        await respira();
        expect(director.celebra).not.toHaveBeenCalled();
        expect(aLaVista()).toBeTrue();
        expect(ver()!.type).toBe('button');
        expect(limpio(ver()!.textContent)).toBe('Ver otra vez la celebración');
        expect(ver()!.querySelectorAll('.ico-disco').length).toBe(2);
      });

      it('cumpleaños de un hijo: «su cumpleaños»; de la propia persona: «tu cumpleaños»', async () => {
        nino();
        area.poner('celebraciones:1', { cumpleanos: CUMPLE(true), ascensos: [] });
        pintar();
        await respira();
        expect(limpio(ver()!.textContent)).toBe('Ver otra vez su cumpleaños');
        fixture.destroy();
        crear();
        area.personasListas([CARMEN]);
        area.nombreCuenta.set('Carmen');
        alumno(5, [tkdHugo()], [TURNO_TKD], [], PENDIENTE());
        area.poner('celebraciones:5', { cumpleanos: CUMPLE(true), ascensos: [] });
        pintar();
        await respira();
        expect(limpio(ver()!.textContent)).toBe('Ver otra vez tu cumpleaños');
      });

      it('la reproducción al entrar se salta lo visto; el sitio se reserva y el botón aparece, con el foco, al acabar la última', async () => {
        nino();
        area.poner('celebraciones:1', {
          cumpleanos: CUMPLE(),
          ascensos: [ASCENSO(12, 'TAEKWONDO', 'BLANCO', 'AMARILLO', true), ASCENSO(13, 'TAEKWONDO', 'AMARILLO', 'NARANJA', false)],
        });
        pintar();
        await respira();
        expect(tipos()).toEqual(['CINTURON:13']);
        expect(ver()).not.toBeNull();
        expect(aLaVista()).toBeFalse();
        director.salidas[0].guion.alAparecer();
        director.salidas[0].acaba();
        await respira();
        expect(tipos()).toEqual(['CINTURON:13', 'CUMPLEANOS:2027']);
        director.salidas[1].guion.alAparecer();
        pintar();
        expect(aLaVista()).toBeFalse();
        director.salidas[1].acaba();
        await respira();
        expect(aLaVista()).toBeTrue();
        expect(document.activeElement).toBe(ver());
        expect(limpio(ver()!.textContent)).toBe('Ver otra vez la celebración');
      });

      it('API anterior, sin `vista`: el ascenso sale al entrar y después queda «Ver otra vez: cinturón amarillo»', async () => {
        nino();
        area.poner('celebraciones:1', { cumpleanos: null, ascensos: [ASCENSO()] });
        pintar();
        await respira();
        expect(tipos()).toEqual(['CINTURON:12']);
        director.salidas[0].guion.alAparecer();
        director.salidas[0].acaba();
        await respira();
        expect(aLaVista()).toBeTrue();
        expect(limpio(ver()!.textContent)).toBe('Ver otra vez: cinturón amarillo');
        expect(ver()!.querySelector<SVGRectElement>('.mini-cinto rect')!.getAttribute('fill')).toBe('#FFFF00');
      });

      it('pulsarlo repite toda la cola (cinturones y después cumpleaños) sin avisar a la API; al acabar sigue ahí', async () => {
        familia();
        area.poner('celebraciones:2', {
          cumpleanos: CUMPLE(true),
          ascensos: [ASCENSO(12, 'KICKBOXING', 'BLANCO', 'AMARILLO', true)],
        });
        pintar();
        await respira();
        expect(director.celebra).not.toHaveBeenCalled();
        ver()!.click();
        await respira();
        expect(tipos()).toEqual(['CINTURON:12']);
        expect(aLaVista()).toBeTrue();
        const primera = director.salidas[0].guion;
        expect(primera.vigente()).toBeTrue();
        primera.alAparecer();
        primera.alCubrir();
        pintar();
        expect(radio('Kickboxing Light')!.checked).toBeTrue();
        director.salidas[0].acaba();
        await respira();
        expect(tipos()).toEqual(['CINTURON:12', 'CUMPLEANOS:2027']);
        director.salidas[1].guion.alAparecer();
        director.salidas[1].acaba();
        await respira();
        expect(director.celebra).toHaveBeenCalledTimes(2);
        expect(area.marcarCelebracion).not.toHaveBeenCalled();
        expect(area.descartarCelebracion).not.toHaveBeenCalled();
        expect(aLaVista()).toBeTrue();
        pintar();
        await respira();
        expect(document.activeElement).toBe(ver());
      });

      it('al cambiar de alumno con los chips, el botón es el suyo o ninguno; y lo que se repetía se corta', async () => {
        familia();
        area.poner('celebraciones:2', { cumpleanos: CUMPLE(true), ascensos: [] });
        area.poner('celebraciones:1', { cumpleanos: null, ascensos: [] });
        pintar();
        await respira();
        expect(aLaVista()).toBeTrue();
        ver()!.click();
        await respira();
        const { guion } = director.salidas[0];
        area.elegir(1);
        pintar();
        await respira();
        expect(guion.vigente()).toBeFalse();
        expect(director.cancela).toHaveBeenCalled();
        expect(ver()).toBeNull();
        area.elegir(2);
        pintar();
        await respira();
        expect(aLaVista()).toBeTrue();
        expect(limpio(ver()!.textContent)).toBe('Ver otra vez su cumpleaños');
      });
    });

    it('en la vista previa del panel no se piden', async () => {
      area.soloLectura.set(true);
      nino();
      area.poner('celebraciones:1', { cumpleanos: CUMPLE(), ascensos: [ASCENSO()] });
      pintar();
      await respira();
      expect(area.celebraciones).not.toHaveBeenCalled();
      expect(cargarDirector).not.toHaveBeenCalled();
    });
  });
});
