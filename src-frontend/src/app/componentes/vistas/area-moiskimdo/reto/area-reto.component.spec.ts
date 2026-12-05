import { ApplicationRef, WritableSignal, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, Subject, config, of, throwError } from 'rxjs';

import { CatalogoService } from '../../../../features/catalogo/catalogo.service';
import { RetoDiarioEstado } from '../../../../interfaces/reto-diario-estado';
import { RetoDiarioRankingGeneral } from '../../../../interfaces/reto-diario-ranking-general';
import { RetoDiarioRankingSemanal } from '../../../../interfaces/reto-diario-ranking-semanal';
import { ScrollLockService } from '../../../../servicios/generales/scroll-lock.service';
import {
  AreaService,
  EstadoCarga,
  PantallaArea,
  PersonaArea,
  esPersonaPropia,
  generoDe,
  tituloPantalla,
} from '../comun/area.service';
import { retoDiarioSegunFecha } from '../logica/reto-diario';
import { AreaRetoComponent } from './area-reto.component';
import { RETO_DE_HOY } from './reto-de-hoy';

type Valor = unknown | 'cargando' | 'error';

/** AreaService de mentira: las mismas señales y cargas por clave, con el estado puesto a mano en cada spec. */
class AreaFalsa {
  readonly cargaPersonasS = signal<EstadoCarga<PersonaArea[]>>({ estado: 'cargando' });
  readonly pedida = signal<number | null>(null);
  readonly soloLectura = signal(false);
  /** El día del reto (`AreaService.hoy`): el jueves 14/01/2027 del boceto. */
  readonly hoy = signal('2027-01-14');
  readonly cargaPersonas = computed(() => this.cargaPersonasS());
  readonly personas = computed<readonly PersonaArea[]>(() => {
    const c = this.cargaPersonasS();
    return c.estado === 'listo' ? c.datos : [];
  });
  readonly elegida = computed(() => this.personas().find((p) => p.id === this.pedida()) ?? this.personas()[0] ?? null);
  readonly esCuentaPropia = computed(() => esPersonaPropia(this.elegida()));
  readonly generoElegida = computed(() => generoDe(this.elegida()));
  readonly tituloConNombre = computed(() => !!this.elegida() && !this.esCuentaPropia());
  readonly consulta = computed(() => ({}));
  readonly reintentarPersonas = jasmine.createSpy('reintentarPersonas');
  readonly recursos = new Map<string, { estado: WritableSignal<EstadoCarga<unknown>>; reintentar: jasmine.Spy }>();
  completarReto = jasmine.createSpy('completarReto');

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
  estadoReto(id: number) {
    return this.recurso(`reto:${id}`);
  }
  clasificacion(id: number, tipo: string, deporte: string) {
    return this.recurso(`clasificacion:${id}:${tipo}:${deporte}`);
  }
}

// ───────── Datos del boceto fase3-bloque3 (jueves 14/01/2027) ─────────
const HUGO: PersonaArea = { id: 1, nombre: 'Hugo', genero: 'MASCULINO', relacion: 'TUTOR' };
const LUCIA: PersonaArea = { id: 2, nombre: 'Lucía', genero: 'FEMENINO', relacion: 'TUTOR' };
const DANIEL: PersonaArea = { id: 3, nombre: 'Daniel', genero: 'MASCULINO', relacion: 'TUTOR' };
const JAVIER: PersonaArea = { id: 4, nombre: 'Javier', genero: 'MASCULINO', relacion: 'PROPIO' };

const TKD = [{ deporte: 'TAEKWONDO', activo: true, principal: true }];

function semana(
  top: Array<[string, number, number, boolean?]>,
  mi: [string, number, number, number | null] | null,
  total = 38
): RetoDiarioRankingSemanal {
  return {
    deporte: 'TAEKWONDO',
    anioIso: 2027,
    semanaIso: 2,
    totalParticipantes: total,
    top: top.map(([alias, posicion, diasCompletados, yo]) => ({ alias, posicion, diasCompletados, esUsuarioActual: !!yo })),
    miPosicion: mi ? { alias: mi[0], posicion: mi[1], diasCompletados: mi[2], diasParaSuperarSiguiente: mi[3] } : null,
  };
}

function general(
  top: Array<[string, number, number, boolean?]>,
  mi: [string, number, number, number | null] | null,
  total = 38
): RetoDiarioRankingGeneral {
  return {
    deporte: 'TAEKWONDO',
    totalParticipantes: total,
    top: top.map(([alias, posicion, mejorRacha, yo]) => ({
      alias,
      posicion,
      mejorRacha,
      diasCompletadosTotales: mejorRacha,
      esUsuarioActual: !!yo,
    })),
    miPosicion: mi
      ? { alias: mi[0], posicion: mi[1], mejorRacha: mi[2], diasCompletadosTotales: mi[2], diasParaSuperarSiguiente: mi[3] }
      : null,
  };
}

const SEMANA_HUGO = semana(
  [
    ['Alba Ortega', 1, 4],
    ['Marcos Díaz', 1, 4],
    ['Hugo García', 2, 3, true],
    ['Sara Molina', 2, 3],
    ['Iván Torres', 3, 2],
  ],
  ['Hugo García', 2, 3, 2]
);
const GENERAL_HUGO = general(
  [
    ['Alba Ortega', 1, 41],
    ['Marcos Díaz', 2, 27],
    ['Sara Molina', 3, 19],
    ['Iván Torres', 4, 15],
    ['Nerea Gil', 5, 12],
  ],
  ['Hugo García', 14, 9, 2]
);
const PENDIENTE: RetoDiarioEstado = { racha: 5, completadoHoy: false, fechaCompletado: null };
const HECHO: RetoDiarioEstado = { racha: 6, completadoHoy: true, fechaCompletado: '2027-01-14' };

describe('AreaRetoComponent (Reto y clasificación, boceto fase3-bloque3)', () => {
  let fixture: ComponentFixture<AreaRetoComponent>;
  let area: AreaFalsa;
  let reto: string | null;
  let elegirReto: jasmine.Spy;

  const raiz = () => fixture.nativeElement as HTMLElement;
  const limpio = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();
  const texto = (sel: string) => limpio(raiz().querySelector(sel)?.textContent);
  const textos = (sel: string) => Array.from(raiz().querySelectorAll(sel)).map((n) => limpio(n.textContent));
  const boton = (nombre: string) =>
    Array.from(raiz().querySelectorAll<HTMLButtonElement>('button')).find((b) => limpio(b.textContent) === nombre) ?? null;
  const radio = (nombre: string) =>
    Array.from(raiz().querySelectorAll<HTMLLabelElement>('label.chip')).find((l) => limpio(l.textContent) === nombre)
      ?.querySelector('input') ?? null;
  const maki = () => raiz().querySelector<HTMLImageElement>('img.maki-reto')?.getAttribute('src') ?? '';

  function pintar(): void {
    fixture.detectChanges();
    TestBed.flushEffects();
    fixture.detectChanges();
  }

  /** Familia con Hugo (Taekwondo), reto pendiente y las dos clasificaciones listas: el estado `pendiente`. */
  function hugoPendiente(): void {
    area.personasListas([HUGO]);
    area.poner('deportes:1', TKD);
    area.poner('reto:1', PENDIENTE);
    area.poner('clasificacion:1:semanal:TAEKWONDO', SEMANA_HUGO);
    area.poner('clasificacion:1:general:TAEKWONDO', GENERAL_HUGO);
  }

  beforeEach(() => {
    area = new AreaFalsa();
    reto = 'Burpees: 2 series de 8';
    elegirReto = jasmine.createSpy('reto de hoy').and.callFake(() => reto);
    TestBed.configureTestingModule({
      imports: [AreaRetoComponent],
      providers: [
        provideRouter([]),
        { provide: AreaService, useValue: area },
        { provide: RETO_DE_HOY, useValue: elegirReto },
        {
          provide: CatalogoService,
          useValue: {
            etiquetaDisciplina: (c: string) => ({ TAEKWONDO: 'Taekwondo', KICKBOXING: 'Kickboxing Light' })[c] ?? c,
          },
        },
        { provide: ScrollLockService, useValue: { lock: () => () => undefined } },
      ],
    });
    fixture = TestBed.createComponent(AreaRetoComponent);
  });

  afterEach(() => {
    // La hoja de ayuda se pinta dentro del componente; por si un spec la deja abierta.
    fixture.destroy();
  });

  it('pendiente: cabeza, hoja del reto y clasificación semanal con puestos de la API', () => {
    hugoPendiente();
    pintar();

    expect(texto('a.volver')).toBe('Volver a Inicio');
    expect(texto('h1')).toBe('El reto de Hugo');
    expect(raiz().querySelector('h1')!.classList).toContain('largo');
    expect(texto('#h2-reto')).toBe('Reto de hoy');
    expect(maki()).toContain('maki-animar-3d.webp');
    expect(texto('.reto-nombre')).toBe('Burpees');
    expect(texto('.reto-volumen')).toBe('2 series de 8');
    expect(boton('¿Cómo se hace?')!.getAttribute('aria-haspopup')).toBe('dialog');
    expect(boton('Hecho')).not.toBeNull();
    expect(boton('Hecho')!.hasAttribute('aria-disabled')).toBeFalse();
    expect(texto('.racha')).toBe('Llevas 5 días seguidos');

    expect(texto('#h2-clasif')).toBe('Clasificación');
    expect(texto('.deporte-linea')).toBe('Taekwondo');
    expect(raiz().querySelector('.deporte-linea .deporte-icono')).not.toBeNull();
    expect(radio('Esta semana')!.checked).toBeTrue();
    expect(radio('Mejor racha')!.checked).toBeFalse();
    expect(textos('legend')).toContain('Qué contar');
    expect(textos('legend')).not.toContain('Deporte');
    expect(texto('.que-cuenta')).toBe('Días con el reto hecho, de lunes a domingo.');

    const filas = raiz().querySelectorAll('.lista-clasif > li');
    expect(filas.length).toBe(5);
    expect(raiz().querySelector('.lista-clasif')!.getAttribute('aria-label')).toBe('Clasificación de Taekwondo, esta semana');
    // Empates con el puesto real: Alba y Marcos, los dos 1.º con oro; Hugo y Sara, 2.º con plata.
    expect(textos('.lista-clasif .puesto .vh')).toEqual(['1.º, oro.', '1.º, oro.', '2.º, plata.', '2.º, plata.', '3.º, bronce.']);
    expect(raiz().querySelectorAll('.lista-clasif svg.medalla.oro').length).toBe(2);
    expect(textos('.lista-clasif .alias')).toEqual(['Alba Ortega', 'Marcos Díaz', 'Hugo García', 'Sara Molina', 'Iván Torres']);
    const mia = raiz().querySelector('.lista-clasif .fila.mia')!;
    expect(limpio(mia.querySelector('.alias')!.textContent)).toBe('Hugo García');
    expect(limpio(mia.querySelector('.etiqueta-tu')!.textContent)).toBe('Hugo');
    expect(limpio(mia.querySelector('.cifra')!.textContent)).toBe('3 días');
    expect(raiz().querySelectorAll('.etiqueta-tu').length).toBe(1);
    expect(raiz().querySelector('.mi-puesto')).toBeNull();
    expect(texto('.animo')).toBe('Te faltan 2 días para pasar al siguiente.');
    expect(texto('.contador')).toBe('Viendo los 5 primeros de 38');
  });

  it('pide a la vez las dos clasificaciones del deporte (como hoy)', () => {
    hugoPendiente();
    pintar();
    expect(area.recursos.has('clasificacion:1:semanal:TAEKWONDO')).toBeTrue();
    expect(area.recursos.has('clasificacion:1:general:TAEKWONDO')).toBeTrue();
  });

  it('hecho: «Hecho hoy», Maki celebra y la racha sube', () => {
    hugoPendiente();
    area.poner('reto:1', HECHO);
    pintar();
    expect(boton('Hecho')).toBeNull();
    expect(texto('.reto-hecho')).toBe('Hecho hoy');
    expect(maki()).toContain('maki-celebrar-3d.webp');
    expect(texto('.racha')).toBe('Llevas 6 días seguidos');
  });

  it('«Hecho» guarda, pasa a «Hecho hoy» con el foco, Maki salta una vez y las clasificaciones se ven al día', async () => {
    hugoPendiente();
    const respuesta = new Subject<RetoDiarioEstado>();
    area.completarReto.and.returnValue(respuesta.asObservable());
    fixture.autoDetectChanges(true);
    pintar();
    document.body.appendChild(raiz());

    boton('Hecho')!.click();
    expect(area.completarReto).toHaveBeenCalledOnceWith(1);
    // Como el servicio real: el estado queda al día y las clasificaciones se vuelven a pedir.
    area.poner('reto:1', HECHO);
    area.poner('clasificacion:1:semanal:TAEKWONDO', 'cargando');
    respuesta.next(HECHO);
    respuesta.complete();
    pintar();
    await fixture.whenStable();

    expect(boton('Hecho')).toBeNull();
    const hecho = raiz().querySelector<HTMLElement>('.reto-hecho')!;
    expect(document.activeElement).toBe(hecho);
    expect(hecho.getAttribute('tabindex')).toBe('-1');
    expect(raiz().querySelector('img.maki-reto')!.classList).toContain('celebra');
    expect(maki()).toContain('maki-celebrar-3d.webp');
    // Mientras se recarga, la lista anterior sigue (sin esqueleto).
    expect(raiz().querySelectorAll('.lista-clasif > li').length).toBe(5);

    area.poner(
      'clasificacion:1:semanal:TAEKWONDO',
      semana(
        [
          ['Alba Ortega', 1, 4],
          ['Marcos Díaz', 1, 4],
          ['Hugo García', 1, 4, true],
          ['Sara Molina', 2, 3],
          ['Iván Torres', 3, 2],
        ],
        ['Hugo García', 1, 4, null]
      )
    );
    pintar();
    expect(limpio(raiz().querySelector('.fila.mia .cifra')!.textContent)).toBe('4 días');
    expect(texto('.animo')).toBe('¡Vas el primero!');
    raiz().remove();
  });

  it('fallo al marcar: aviso junto al botón, enlazado con aria-describedby; el botón sigue y al repetir se quita', () => {
    hugoPendiente();
    area.completarReto.and.returnValue(throwError(() => new Error('sin red')));
    pintar();
    boton('Hecho')!.click();
    pintar();

    const aviso = raiz().querySelector<HTMLElement>('.aviso-fila')!;
    expect(aviso.getAttribute('role')).toBe('alert');
    expect(limpio(aviso.textContent)).toBe('No se ha guardado. Comprueba tu conexión y vuelve a pulsar «Hecho».');
    const b = boton('Hecho')!;
    expect(b.getAttribute('aria-describedby')).toBe(aviso.id);
    expect(b.disabled).toBeFalse();

    area.completarReto.and.returnValue(of(HECHO) as Observable<RetoDiarioEstado>);
    b.click();
    pintar();
    expect(raiz().querySelector('.aviso-fila')).toBeNull();
  });

  it('ayuda: «¿Cómo se hace?» abre la hoja con el reto y Escape devuelve el foco al botón', async () => {
    hugoPendiente();
    pintar();
    document.body.appendChild(raiz());
    const abrir = boton('¿Cómo se hace?')!;
    abrir.focus();
    abrir.click();
    pintar();
    await fixture.whenStable();

    const dialogo = raiz().querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialogo).not.toBeNull();
    expect(limpio(dialogo.querySelector('h2')!.textContent)).toBe('Burpees');
    expect(document.activeElement).toBe(dialogo.querySelector('h2'));
    expect(limpio(dialogo.querySelector('.ayuda-volumen')!.textContent)).toBe('2 series de 8');

    dialogo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    pintar();
    expect(raiz().querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(abrir);
    raiz().remove();
  });

  it('primero: «¡Vas el primero!» y, en femenino, «¡Vas la primera!»', () => {
    hugoPendiente();
    area.poner('reto:1', { racha: 11, completadoHoy: true, fechaCompletado: '2027-01-14' });
    area.poner(
      'clasificacion:1:semanal:TAEKWONDO',
      semana(
        [
          ['Hugo García', 1, 4, true],
          ['Alba Ortega', 2, 3],
          ['Marcos Díaz', 2, 3],
          ['Sara Molina', 3, 2],
          ['Iván Torres', 3, 2],
        ],
        ['Hugo García', 1, 4, null]
      )
    );
    pintar();
    expect(texto('.animo')).toBe('¡Vas el primero!');
    expect(texto('.fila.mia .puesto .vh')).toBe('1.º, oro.');

    area.personasListas([{ ...HUGO, genero: 'FEMENINO' }]);
    pintar();
    expect(texto('.animo')).toBe('¡Vas la primera!');
  });

  it('fuera: en «Mejor racha», «Puesto de Hugo: 14.º» con su fila y «… días de racha …»', () => {
    hugoPendiente();
    area.poner('reto:1', { racha: 1, completadoHoy: false, fechaCompletado: null });
    pintar();
    const mejor = radio('Mejor racha')!;
    mejor.click();
    pintar();

    expect(mejor.checked).toBeTrue();
    expect(texto('.que-cuenta')).toBe('La racha más larga de cada uno.');
    expect(raiz().querySelector('.lista-clasif')!.getAttribute('aria-label')).toBe('Clasificación de Taekwondo, mejor racha');
    expect(raiz().querySelector('.lista-clasif .fila.mia')).toBeNull();
    expect(textos('.lista-clasif .puesto')[3]).toBe('4.º.');
    expect(texto('.mi-puesto-titulo')).toBe('Puesto de Hugo: 14.º');
    const fila = raiz().querySelector('.mi-puesto .fila.mia')!;
    expect(limpio(fila.querySelector('.puesto')!.textContent)).toBe('14.º.');
    expect(limpio(fila.querySelector('.cifra')!.textContent)).toBe('9 días');
    expect(limpio(fila.querySelector('.etiqueta-tu')!.textContent)).toBe('Hugo');
    expect(texto('.animo')).toBe('Te faltan 2 días de racha para pasar al siguiente.');
    expect(texto('.racha')).toBe('Llevas 1 día seguido');
  });

  it('muchos: 126 participantes, empates (tres oros) y alias repetidos con inicial', () => {
    hugoPendiente();
    area.poner(
      'clasificacion:1:semanal:TAEKWONDO',
      semana(
        [
          ['Alba Ortega', 1, 4],
          ['Pablo Ruiz M.', 1, 4],
          ['Maximiliano Villavicencio', 1, 4],
          ['Pablo Ruiz S.', 2, 3],
          ['Hugo García', 2, 3, true],
        ],
        ['Hugo García', 2, 3, 2],
        126
      )
    );
    pintar();
    expect(raiz().querySelectorAll('.lista-clasif svg.medalla.oro').length).toBe(3);
    expect(raiz().querySelectorAll('.lista-clasif svg.medalla.plata').length).toBe(2);
    expect(textos('.lista-clasif .alias')).toContain('Pablo Ruiz S.');
    expect(texto('.contador')).toBe('Viendo los 5 primeros de 126');
  });

  it('adulto: cuenta propia, «Tu reto», etiqueta «Tú» y «Tu puesto: 14.º»', () => {
    area.personasListas([JAVIER]);
    area.poner('deportes:4', TKD);
    area.poner('reto:4', { racha: 12, completadoHoy: false, fechaCompletado: null });
    area.poner(
      'clasificacion:4:semanal:TAEKWONDO',
      semana(
        [
          ['Alba Ortega', 1, 4],
          ['Javier Morales', 2, 3, true],
          ['Hugo García', 2, 3],
          ['Sara Molina', 2, 3],
          ['Iván Torres', 3, 2],
        ],
        ['Javier Morales', 2, 3, 2]
      )
    );
    area.poner('clasificacion:4:general:TAEKWONDO', general([['Alba Ortega', 1, 41]], ['Javier Morales', 14, 9, 2]));
    pintar();
    expect(texto('h1')).toBe('Tu reto');
    // El boceto lleva siempre la variante larga en el título del reto, también sin nombre.
    expect(raiz().querySelector('h1')!.classList).toContain('largo');
    expect(texto('.fila.mia .etiqueta-tu')).toBe('Tú');
    radio('Mejor racha')!.click();
    pintar();
    expect(texto('.mi-puesto-titulo')).toBe('Tu puesto: 14.º');
  });

  it('varios: selector de persona; con dos deportes, chips de deporte (el principal primero) que cambian la clasificación', () => {
    area.personasListas([LUCIA, HUGO, DANIEL]);
    area.poner('deportes:2', [
      { deporte: 'TAEKWONDO', activo: true, principal: false },
      { deporte: 'KICKBOXING', activo: true, principal: true },
      { deporte: 'PILATES', activo: false, principal: false },
    ]);
    area.poner('reto:2', { racha: 2, completadoHoy: false, fechaCompletado: null });
    area.poner('clasificacion:2:semanal:KICKBOXING', semana([['Lucía García', 1, 2, true]], ['Lucía García', 1, 2, null], 17));
    area.poner('clasificacion:2:general:KICKBOXING', general([['Rubén Castro', 1, 22]], null, 17));
    area.poner('clasificacion:2:semanal:TAEKWONDO', SEMANA_HUGO);
    area.poner('clasificacion:2:general:TAEKWONDO', GENERAL_HUGO);
    pintar();

    expect(texto('h1')).toBe('El reto de Lucía');
    expect(textos('app-area-selector-persona label.chip')).toEqual(['Lucía', 'Hugo', 'Daniel']);
    expect(textos('legend')).toContain('Deporte');
    expect(textos('.filtros fieldset:nth-of-type(2) label.chip')).toEqual(['Kickboxing Light', 'Taekwondo']);
    expect(texto('.deporte-linea')).toBe('Kickboxing Light');
    expect(texto('.fila.mia .etiqueta-tu')).toBe('Lucía');
    expect(texto('.animo')).toBe('¡Vas la primera!');

    radio('Taekwondo')!.click();
    pintar();
    expect(texto('.deporte-linea')).toBe('Taekwondo');
    expect(raiz().querySelector('.lista-clasif')!.getAttribute('aria-label')).toBe('Clasificación de Taekwondo, esta semana');

    area.poner('deportes:1', TKD);
    area.poner('reto:1', PENDIENTE);
    area.poner('clasificacion:1:semanal:TAEKWONDO', SEMANA_HUGO);
    area.poner('clasificacion:1:general:TAEKWONDO', GENERAL_HUGO);
    radio('Hugo')!.click();
    pintar();
    expect(texto('h1')).toBe('El reto de Hugo');
    expect(textos('legend')).not.toContain('Deporte');
    expect(radio('Esta semana')!.checked).toBeTrue();
  });

  it('sin reto: Maki descansa, «Hoy no hay reto.» y «Mañana tendrás uno nuevo.», sin «Hecho»', () => {
    reto = null;
    hugoPendiente();
    pintar();
    expect(maki()).toContain('maki-descansar-3d.webp');
    expect(texto('.reto-nombre')).toBe('Hoy no hay reto.');
    expect(texto('.sin-reto-sub')).toBe('Mañana tendrás uno nuevo.');
    expect(boton('Hecho')).toBeNull();
    expect(boton('¿Cómo se hace?')).toBeNull();
  });

  it('el reto se elige siempre con el id del alumno, sus deportes y el día de hoy del área', () => {
    hugoPendiente();
    pintar();
    expect(elegirReto).toHaveBeenCalled();
    for (const [id, deportes, dia] of elegirReto.calls.allArgs()) {
      expect(id).toBe(1);
      expect(deportes).toEqual(TKD);
      expect(dia).toBe('2027-01-14');
    }
  });

  it('cambio de día con la pantalla abierta: el reto de hoy, «Hecho» otra vez y sin el salto ni el fallo de ayer', () => {
    elegirReto.and.callFake((_id: number, _d: unknown, dia: string) => (dia === '2027-01-14' ? 'Burpees: 2 series de 8' : 'Plancha: 3 series de 30 s'));
    hugoPendiente();
    area.poner('reto:1', HECHO);
    pintar();
    expect(texto('.reto-nombre')).toBe('Burpees');
    expect(texto('.reto-hecho')).toBe('Hecho hoy');

    // Medianoche: AreaService cambia el día y vuelve a pedir el estado del reto.
    area.hoy.set('2027-01-15');
    area.poner('reto:1', 'cargando');
    pintar();
    expect(raiz().querySelector('app-area-cargando')).not.toBeNull();
    area.poner('reto:1', { racha: 6, completadoHoy: false, fechaCompletado: '2027-01-14' });
    pintar();
    expect(texto('.reto-nombre')).toBe('Plancha');
    expect(texto('.reto-volumen')).toBe('3 series de 30 s');
    expect(raiz().querySelector('.reto-hecho')).toBeNull();
    expect(boton('Hecho')).not.toBeNull();
    expect(raiz().querySelector('img.maki-reto')!.classList).not.toContain('celebra');
  });

  it('doble clic en «Hecho»: una sola petición', () => {
    hugoPendiente();
    area.completarReto.and.returnValue(new Subject<RetoDiarioEstado>().asObservable());
    pintar();
    const b = boton('Hecho')!;
    b.click();
    b.click();
    expect(area.completarReto).toHaveBeenCalledTimes(1);
  });

  describe('con un guardado en vuelo', () => {
    let respuestas: Map<number, Subject<RetoDiarioEstado>>;

    beforeEach(() => {
      respuestas = new Map();
      area.completarReto.and.callFake((id: number) => {
        const r = new Subject<RetoDiarioEstado>();
        respuestas.set(id, r);
        return r.asObservable();
      });
      area.personasListas([HUGO, LUCIA]);
      for (const id of [1, 2]) {
        area.poner(`deportes:${id}`, TKD);
        area.poner(`reto:${id}`, PENDIENTE);
        area.poner(`clasificacion:${id}:semanal:TAEKWONDO`, SEMANA_HUGO);
        area.poner(`clasificacion:${id}:general:TAEKWONDO`, GENERAL_HUGO);
      }
    });

    it('cambiar de persona: «Hecho» de la otra guarda; el de la primera sigue sin repetirse', () => {
      pintar();
      boton('Hecho')!.click();
      expect(area.completarReto).toHaveBeenCalledOnceWith(1);
      radio('Lucía')!.click();
      pintar();
      boton('Hecho')!.click();
      expect(area.completarReto).toHaveBeenCalledWith(2);
      expect(area.completarReto).toHaveBeenCalledTimes(2);
      radio('Hugo')!.click();
      pintar();
      boton('Hecho')!.click();
      expect(area.completarReto).toHaveBeenCalledTimes(2);
      // Cuando llega, Hugo ya puede volver a intentarlo si hiciera falta.
      respuestas.get(1)!.error(new Error('sin red'));
      pintar();
      expect(raiz().querySelector('.aviso-fila')).not.toBeNull();
      boton('Hecho')!.click();
      expect(area.completarReto).toHaveBeenCalledTimes(3);
    });

    it('la respuesta de otra persona no salta ni lleva el foco en la que se ve', async () => {
      fixture.autoDetectChanges(true);
      pintar();
      document.body.appendChild(raiz());
      boton('Hecho')!.click();
      radio('Lucía')!.click();
      pintar();
      area.poner('reto:1', HECHO);
      respuestas.get(1)!.next(HECHO);
      respuestas.get(1)!.complete();
      pintar();
      await fixture.whenStable();
      expect(texto('h1')).toBe('El reto de Lucía');
      expect(raiz().querySelector('img.maki-reto')!.classList).not.toContain('celebra');
      expect(document.activeElement).not.toBe(raiz().querySelector('.reto-hecho'));
      raiz().remove();
    });

    it('salir de la pantalla con el guardado en vuelo: el guardado sigue y no hay error al llegar (NG0911)', () => {
      const errores: unknown[] = [];
      const previo = config.onUnhandledError;
      config.onUnhandledError = (e) => errores.push(e);
      try {
        pintar();
        boton('Hecho')!.click();
        fixture.destroy();
        const respuesta = respuestas.get(1)!;
        expect(respuesta.observed).withContext('el guardado no se cancela').toBeTrue();
        respuesta.next(HECHO);
        respuesta.complete();
        TestBed.inject(ApplicationRef).tick();
      } finally {
        config.onUnhandledError = previo;
      }
      expect(errores).toEqual([]);
    });
  });

  it('el fallo y el salto de Maki se olvidan al cambiar de persona (no reaparecen al volver)', () => {
    area.personasListas([HUGO, LUCIA]);
    for (const id of [1, 2]) {
      area.poner(`deportes:${id}`, TKD);
      area.poner(`reto:${id}`, PENDIENTE);
      area.poner(`clasificacion:${id}:semanal:TAEKWONDO`, SEMANA_HUGO);
      area.poner(`clasificacion:${id}:general:TAEKWONDO`, GENERAL_HUGO);
    }
    area.completarReto.and.returnValue(throwError(() => new Error('sin red')));
    pintar();
    boton('Hecho')!.click();
    pintar();
    expect(raiz().querySelector('.aviso-fila')).not.toBeNull();
    radio('Lucía')!.click();
    pintar();
    radio('Hugo')!.click();
    pintar();
    expect(raiz().querySelector('.aviso-fila')).toBeNull();

    area.completarReto.and.returnValue(of(HECHO) as Observable<RetoDiarioEstado>);
    boton('Hecho')!.click();
    area.poner('reto:1', HECHO);
    pintar();
    expect(raiz().querySelector('img.maki-reto')!.classList).toContain('celebra');
    radio('Lucía')!.click();
    pintar();
    radio('Hugo')!.click();
    pintar();
    expect(raiz().querySelector('img.maki-reto')!.classList).not.toContain('celebra');
  });

  it('error general (personas, deportes o estado): aviso con Maki y «Volver a intentar» repite solo lo que falló', () => {
    area.personasListas([HUGO]);
    area.poner('deportes:1', 'error');
    area.poner('reto:1', PENDIENTE);
    pintar();
    const aviso = raiz().querySelector('app-area-aviso-maki')!;
    expect(limpio(aviso.querySelector('.aviso-titulo')!.textContent)).toBe('No hemos podido cargar el reto y la clasificación.');
    expect(raiz().querySelector('#h2-reto')).toBeNull();
    boton('Volver a intentar')!.click();
    expect(area.recursos.get('deportes:1')!.reintentar).toHaveBeenCalled();
    expect(area.recursos.get('reto:1')!.reintentar).not.toHaveBeenCalled();
    expect(area.reintentarPersonas).not.toHaveBeenCalled();

    area.cargaPersonasS.set({ estado: 'error' });
    pintar();
    boton('Volver a intentar')!.click();
    expect(area.reintentarPersonas).toHaveBeenCalled();
  });

  it('cuenta sin persona vinculada: el aviso del bloque 1, sin hojas ni «Hecho»', () => {
    area.personasListas([]);
    pintar();
    expect(texto('app-area-aviso-maki .aviso-titulo')).toBe('Tu cuenta todavía no está vinculada a ningún alumno.');
    expect(raiz().querySelector('#h2-reto')).toBeNull();
    expect(boton('Hecho')).toBeNull();
    expect(texto('h1')).toBe('Tu reto');
  });

  it('clasificación vacía: Maki espera con los textos del boceto; en «Mejor racha» sin la frase de «esta semana»', () => {
    hugoPendiente();
    area.poner('reto:1', { racha: 0, completadoHoy: false, fechaCompletado: null });
    area.poner('clasificacion:1:semanal:TAEKWONDO', semana([], null));
    area.poner('clasificacion:1:general:TAEKWONDO', general([['Alba Ortega', 1, 0]], null));
    pintar();

    expect(raiz().querySelector('.racha')).toBeNull();
    const aviso = raiz().querySelector('#hoja-clasif app-area-aviso-maki')!;
    expect(aviso.querySelector('img')!.getAttribute('src')).toContain('maki-esperar-3d.webp');
    expect(limpio(aviso.querySelector('.aviso-titulo')!.textContent)).toBe('Aún nadie ha hecho el reto esta semana.');
    expect(limpio(aviso.querySelector('.aviso-sub')!.textContent)).toBe('Cuando alguien lo haga, saldrá aquí.');
    expect(raiz().querySelector('.que-cuenta')).toBeNull();
    expect(raiz().querySelector('.contador')).toBeNull();
    expect(raiz().querySelector('.animo')).toBeNull();
    // Los filtros siguen.
    expect(radio('Esta semana')).not.toBeNull();

    radio('Mejor racha')!.click();
    pintar();
    const avisoGeneral = raiz().querySelector('#hoja-clasif app-area-aviso-maki')!;
    expect(limpio(avisoGeneral.textContent)).toBe('Cuando alguien lo haga, saldrá aquí.');
    expect(limpio(avisoGeneral.textContent)).not.toContain('esta semana');
  });

  it('cargando: esqueletos de las dos hojas con aria-busy y el aviso oculto', () => {
    pintar();
    const cargando = raiz().querySelector('app-area-cargando')!;
    expect(cargando.getAttribute('aria-busy')).toBe('true');
    expect(limpio(cargando.querySelector('[role="status"]')!.textContent)).toBe('Cargando el reto y la clasificación…');
    expect(cargando.querySelectorAll('app-escaparate-hoja').length).toBe(2);
    expect(cargando.querySelectorAll('.esq-fila').length).toBe(5);
    expect(raiz().querySelector('#h2-reto')).toBeNull();
  });

  it('cargando también mientras llegan los deportes o el estado del reto', () => {
    area.personasListas([HUGO]);
    area.poner('deportes:1', TKD);
    pintar();
    expect(raiz().querySelector('app-area-cargando')).not.toBeNull();
    area.poner('reto:1', PENDIENTE);
    pintar();
    expect(raiz().querySelector('app-area-cargando')).toBeNull();
  });

  it('error de la clasificación: dentro de su hoja, Maki duda y «Volver a intentar» la vuelve a pedir', () => {
    hugoPendiente();
    area.poner('clasificacion:1:semanal:TAEKWONDO', 'error');
    pintar();
    const hoja = raiz().querySelector('#hoja-clasif')!;
    expect(limpio(hoja.querySelector('h2')!.textContent)).toBe('Clasificación');
    expect(hoja.querySelector('img')!.getAttribute('src')).toContain('maki-dudar-3d.webp');
    expect(limpio(hoja.querySelector('.aviso-titulo')!.textContent)).toBe('No hemos podido cargar la clasificación.');
    expect(limpio(hoja.querySelector('.aviso-sub')!.textContent)).toBe('Comprueba tu conexión.');
    expect(hoja.querySelector('.filtros')).toBeNull();
    // El reto se sigue viendo.
    expect(texto('.reto-nombre')).toBe('Burpees');
    boton('Volver a intentar')!.click();
    expect(area.recursos.get('clasificacion:1:semanal:TAEKWONDO')!.reintentar).toHaveBeenCalled();
  });

  it('vista previa: «Hecho» deshabilitado con aria-disabled, sin acción ni texto nuevo', () => {
    hugoPendiente();
    area.soloLectura.set(true);
    pintar();
    const b = boton('Hecho')!;
    expect(b.getAttribute('aria-disabled')).toBe('true');
    b.click();
    pintar();
    expect(area.completarReto).not.toHaveBeenCalled();
    expect(raiz().querySelector('.aviso-fila')).toBeNull();
    expect(boton('Hecho')).not.toBeNull();
  });

  it('vista previa con el reto ya hecho: «Hecho hoy» como siempre', () => {
    hugoPendiente();
    area.poner('reto:1', HECHO);
    area.soloLectura.set(true);
    pintar();
    expect(texto('.reto-hecho')).toBe('Hecho hoy');
  });
});

describe('RETO_DE_HOY (el reto de la app para un día de Madrid)', () => {
  it('con día: el reto de ese día, sea la hora que sea; sin día, el de ahora', () => {
    const elegir = TestBed.inject(RETO_DE_HOY);
    for (const dia of ['2027-01-14', '2027-03-28', '2027-10-31', '2027-12-31']) {
      // Primera y última hora del día en Madrid dan el mismo reto que el elegido con la fecha.
      const primera = retoDiarioSegunFecha(new Date(`${dia}T00:00:00+01:00`), 7, TKD, true);
      expect(elegir(7, TKD, dia)).withContext(dia).toBe(primera);
    }
    expect(elegir(7, TKD)).toBe(retoDiarioSegunFecha(new Date(), 7, TKD, true));
  });
});
