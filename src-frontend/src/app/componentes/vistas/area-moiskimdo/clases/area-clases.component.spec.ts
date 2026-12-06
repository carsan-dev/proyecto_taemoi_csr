import { WritableSignal, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';

import { ConvocatoriaDTO } from '../../../../interfaces/convocatoria-dto';
import { EventoApi } from '../../escaparate-moiskimdo/eventos/eventos-escaparate';
import { EventosPublicosService } from '../../escaparate-moiskimdo/eventos/eventos-publicos.service';
import { AreaService, EstadoCarga, PersonaArea, TurnoArea, tituloPantalla } from '../comun/area.service';
import { AreaClasesComponent } from './area-clases.component';

/** Estados del boceto fase3-bloque2, pestaña Clases (`<select id="estado-boceto">`), con sus datos de ejemplo. */

const TKD_INF = 'Taekwondo infantil (5 a 10 años)';
const LUNES_10 = new Date(2027, 0, 11, 10, 0);
const MARTES_15 = new Date(2027, 0, 12, 15, 0);

let idTurno = 0;
const turno = (dia: string, ini: string, fin: string, tipo: string, grupo: string): TurnoArea => ({
  id: ++idTurno,
  diaSemana: dia,
  horaInicio: `${ini}:00`,
  horaFin: `${fin}:00`,
  tipoGrupo: tipo,
  grupoNombre: grupo,
});

const HUGO: PersonaArea = { id: 1, nombre: 'Hugo', relacion: 'TUTOR' };
const LUCIA: PersonaArea = { id: 2, nombre: 'Lucía', relacion: 'TUTOR', genero: 'FEMENINO' };
const DANIEL: PersonaArea = { id: 3, nombre: 'Daniel', relacion: 'TUTOR' };
const JAVIER: PersonaArea = { id: 4, nombre: 'Javier', relacion: 'PROPIO' };

const TURNOS: Record<number, TurnoArea[]> = {
  1: [turno('Jueves', '17:00', '18:00', 'Taekwondo', TKD_INF), turno('Martes', '17:00', '18:00', 'Taekwondo', TKD_INF)],
  2: [
    turno('Martes', '17:00', '18:00', 'Taekwondo', TKD_INF),
    turno('Miércoles', '20:00', '21:00', 'Kickboxing', 'Kickboxing Light'),
    turno('Jueves', '17:00', '18:00', 'Taekwondo', TKD_INF),
  ],
  3: [],
  4: [
    turno('Martes', '19:00', '20:30', 'Taekwondo', 'Taekwondo adultos'),
    turno('Jueves', '19:00', '20:30', 'Taekwondo', 'Taekwondo adultos'),
  ],
};

const CONVOCATORIAS: Record<number, ConvocatoriaDTO[]> = {
  1: [],
  2: [
    { id: 20, fechaConvocatoria: '2027-01-23', deporte: 'TAEKWONDO' },
    { id: 21, fechaConvocatoria: '2027-02-06', deporte: 'KICKBOXING' },
  ],
  3: [],
  4: [],
};

const EXHIBICION: EventoApi = {
  id: 30,
  titulo: 'Exhibición de Taekwondo en el pabellón de Umbrete',
  descripcion: '',
  fechaEvento: '2027-01-30',
};
const CARNAVAL: EventoApi = { id: 31, titulo: 'Fiesta de carnaval en la escuela', descripcion: '', fechaEvento: '2027-02-13' };

interface RecursoFalso<T> {
  estado: WritableSignal<EstadoCarga<T>>;
  reintentar: jasmine.Spy;
}

function recursoListo<T>(datos: T): RecursoFalso<T> {
  return { estado: signal<EstadoCarga<T>>({ estado: 'listo', datos }), reintentar: jasmine.createSpy('reintentar') };
}

/** El `AreaService` del marco, con las personas y las cargas por alumno en memoria. */
class AreaFalsa {
  readonly cargaPersonas = signal<EstadoCarga<PersonaArea[]>>({ estado: 'listo', datos: [] });
  readonly personas = computed(() => {
    const c = this.cargaPersonas();
    return c.estado === 'listo' ? c.datos : [];
  });
  readonly elegidaId = signal<number | null>(null);
  readonly elegida = computed(() => this.personas().find((p) => p.id === this.elegidaId()) ?? this.personas()[0] ?? null);
  readonly esCuentaPropia = computed(() => this.elegida()?.relacion === 'PROPIO');
  readonly tituloConNombre = computed(() => !!this.elegida() && !this.esCuentaPropia());
  readonly consulta = computed(() => ({}));
  readonly reintentarPersonas = jasmine.createSpy('reintentarPersonas');
  readonly turnosRecursos = new Map<number, RecursoFalso<TurnoArea[]>>();
  readonly convocatoriasRecursos = new Map<number, RecursoFalso<ConvocatoriaDTO[]>>();

  titulo(pantalla: 'clases'): string {
    return tituloPantalla(pantalla, this.elegida());
  }
  elegir(id: number): void {
    this.elegidaId.set(id);
  }
  turnos(id: number): RecursoFalso<TurnoArea[]> {
    if (!this.turnosRecursos.has(id)) this.turnosRecursos.set(id, recursoListo(TURNOS[id] ?? []));
    return this.turnosRecursos.get(id)!;
  }
  convocatorias(id: number): RecursoFalso<ConvocatoriaDTO[]> {
    if (!this.convocatoriasRecursos.has(id)) this.convocatoriasRecursos.set(id, recursoListo(CONVOCATORIAS[id] ?? []));
    return this.convocatoriasRecursos.get(id)!;
  }
}

describe('AreaClasesComponent', () => {
  let area: AreaFalsa;
  let eventos: () => Observable<EventoApi[]>;
  let fixture: ComponentFixture<AreaClasesComponent>;
  let raiz: HTMLElement;

  function montar(personas: PersonaArea[], ahora = LUNES_10): void {
    jasmine.clock().mockDate(ahora);
    area.cargaPersonas.set({ estado: 'listo', datos: personas });
    fixture = TestBed.createComponent(AreaClasesComponent);
    raiz = fixture.nativeElement;
    fixture.detectChanges();
  }

  const texto = (sel: string): string => (raiz.querySelector(sel)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const textos = (sel: string): string[] =>
    Array.from(raiz.querySelectorAll(sel)).map((n) => (n.textContent ?? '').replace(/\s+/g, ' ').trim());

  beforeEach(() => {
    jasmine.clock().install();
    idTurno = 0;
    area = new AreaFalsa();
    eventos = () => of([EXHIBICION, CARNAVAL]);
    TestBed.configureTestingModule({
      imports: [AreaClasesComponent],
      providers: [
        provideRouter([]),
        { provide: AreaService, useValue: area },
        { provide: EventosPublicosService, useValue: { lista: () => eventos() } },
      ],
    });
  });

  afterEach(() => jasmine.clock().uninstall());

  describe('estado «nino» (familia, un hijo)', () => {
    beforeEach(() => montar([HUGO]));

    it('título «Las clases de Hugo» en el h1 de la cabeza, sin selector', () => {
      const h1 = raiz.querySelector('h1#h1-clases');
      expect(h1?.textContent?.trim()).toBe('Las clases de Hugo');
      expect(h1?.getAttribute('tabindex')).toBe('-1');
      expect(raiz.querySelector('app-area-selector-persona fieldset, app-area-selector-persona select')).toBeNull();
    });

    it('«Esta semana»: un día por día con clase, de lunes a domingo, con hora, «Próxima» y deporte · grupo', () => {
      expect(texto('#h2-semana')).toBe('Esta semana');
      expect(textos('.semana > li > h3.dia-nombre')).toEqual(['Martes', 'Jueves']);
      expect(textos('.clase-fila .hora > span:first-child')).toEqual(['17:00 – 18:00', '17:00 – 18:00']);
      expect(textos('.chip-proxima')).toEqual(['Próxima']);
      expect(raiz.querySelector('.semana > li:first-child .chip-proxima')).not.toBeNull();
      expect(textos('.clase-fila .que')).toEqual([`Taekwondo · ${TKD_INF}`, `Taekwondo · ${TKD_INF}`]);
      expect(raiz.querySelector('.clase-fila .que strong')?.textContent?.trim()).toBe('Taekwondo');
      expect(raiz.querySelector('.clase-fila app-area-deporte-icono .deporte-icono.d-tkd')).not.toBeNull();
    });

    it('«Próximas fechas» con el evento: fecha en bloque oculta al lector y texto «30 de enero.»', () => {
      expect(texto('#h2-fechas')).toBe('Próximas fechas');
      expect(textos('.fechas .que-es')).toEqual([EXHIBICION.titulo, CARNAVAL.titulo]);
      const bloque = raiz.querySelector('.fechas li .fecha-ev');
      expect(bloque?.getAttribute('aria-hidden')).toBe('true');
      expect(texto('.fechas li .fecha-ev .dia')).toBe('30');
      expect(texto('.fechas li .fecha-ev .mes')).toBe('ene');
      expect(texto('.fechas li .vh')).toBe('30 de enero.');
    });

    it('las hojas son secciones con su h2 y no hay esqueletos ni avisos', () => {
      expect(raiz.querySelector('section[aria-labelledby="h2-semana"]')).not.toBeNull();
      expect(raiz.querySelector('section[aria-labelledby="h2-fechas"]')).not.toBeNull();
      expect(raiz.querySelector('[aria-busy="true"]')).toBeNull();
      expect(raiz.querySelector('app-area-aviso-maki')).toBeNull();
    });
  });

  it('estado «adulto»: «Tus clases» con su grupo de adultos', () => {
    montar([JAVIER]);
    expect(texto('h1#h1-clases')).toBe('Tus clases');
    expect(textos('.clase-fila .hora > span:first-child')).toEqual(['19:00 – 20:30', '19:00 – 20:30']);
    expect(textos('.clase-fila .que')[0]).toBe('Taekwondo · Taekwondo adultos');
  });

  describe('estado «varios» (tres hijos; Daniel sin clases)', () => {
    beforeEach(() => montar([LUCIA, HUGO, DANIEL]));

    it('selector de persona con chips y leyenda oculta «Elige a quién ver»', () => {
      expect(texto('app-area-selector-persona legend')).toBe('Elige a quién ver');
      expect(textos('app-area-selector-persona .chip')).toEqual(['Lucía', 'Hugo', 'Daniel']);
      expect(texto('h1#h1-clases')).toBe('Las clases de Lucía');
      // El boceto no usa la variante larga del h1 en Clases, ni con nombre.
      expect(raiz.querySelector('h1#h1-clases')?.classList).not.toContain('largo');
    });

    it('al elegir a Daniel, sale el vacío con Maki «descansar» y sin «Próximas fechas»', () => {
      const daniel = raiz.querySelectorAll<HTMLInputElement>('app-area-selector-persona input[type=radio]')[2];
      daniel.click();
      fixture.detectChanges();

      expect(texto('h1#h1-clases')).toBe('Las clases de Daniel');
      expect(texto('app-area-aviso-maki h2')).toBe('Aún no tienes clases asignadas.');
      expect(texto('app-area-aviso-maki .aviso-sub')).toBe('Pregunta en recepción.');
      expect(raiz.querySelector('app-area-aviso-maki img')?.getAttribute('src')).toContain('maki-descansar');
      expect(raiz.querySelector('app-area-aviso-maki button')).toBeNull();
      expect(raiz.querySelector('#h2-semana')).toBeNull();
      expect(raiz.querySelector('#h2-fechas')).toBeNull();
    });

    it('al cambiar de persona, las dos hojas vuelven a entrar («aparece»); al llegar, no', () => {
      const animadas: Element[] = [];
      spyOn(Element.prototype, 'animate').and.callFake(function (this: Element) {
        animadas.push(this);
        return {} as Animation;
      });
      fixture.detectChanges();
      expect(animadas.length).toBe(0);

      const hugo = raiz.querySelectorAll<HTMLInputElement>('app-area-selector-persona input[type=radio]')[1];
      hugo.click();
      fixture.detectChanges();

      expect(texto('h1#h1-clases')).toBe('Las clases de Hugo');
      expect(animadas.length).toBe(2);
      expect(animadas.every((n) => n.tagName === 'APP-ESCAPARATE-HOJA')).toBeTrue();
    });
  });

  it('estado «varios-deportes»: filas mezcladas por día con su icono, y exámenes y eventos por fecha', () => {
    montar([LUCIA]);
    expect(textos('.semana > li > h3.dia-nombre')).toEqual(['Martes', 'Miércoles', 'Jueves']);
    expect(textos('.clase-fila .que')).toEqual([
      `Taekwondo · ${TKD_INF}`,
      'Kickboxing Light · Kickboxing Light',
      `Taekwondo · ${TKD_INF}`,
    ]);
    expect(raiz.querySelector('.semana > li:nth-child(2) .deporte-icono.d-kick')).not.toBeNull();
    expect(textos('.fechas .que-es')).toEqual([
      'Examen de Taekwondo',
      EXHIBICION.titulo,
      'Examen de Kickboxing Light',
      CARNAVAL.titulo,
    ]);
    expect(textos('.fechas .fecha-ev .mes')).toEqual(['ene', 'ene', 'feb', 'feb']);
  });

  it('estado «hoy»: la clase de esta tarde lleva «Hoy» y ninguna otra lleva chip', () => {
    montar([HUGO], MARTES_15);
    expect(textos('.chip-proxima')).toEqual(['Hoy']);
    expect(raiz.querySelector('.semana > li:first-child .chip-proxima')?.textContent?.trim()).toBe('Hoy');
  });

  it('estado «sin-clases»: vacío con Maki «descansar», sin hojas de semana ni de fechas', () => {
    montar([DANIEL]);
    expect(texto('h1#h1-clases')).toBe('Las clases de Daniel');
    expect(texto('app-area-aviso-maki h2')).toBe('Aún no tienes clases asignadas.');
    expect(raiz.querySelector('app-area-aviso-maki img')?.getAttribute('src')).toContain('maki-descansar');
    expect(raiz.querySelector('#h2-semana')).toBeNull();
    expect(raiz.querySelector('#h2-fechas')).toBeNull();
  });

  it('sin exámenes ni eventos, la hoja «Próximas fechas» no sale', () => {
    eventos = () => of([]);
    montar([HUGO]);
    expect(raiz.querySelector('#h2-semana')).not.toBeNull();
    expect(raiz.querySelector('#h2-fechas')).toBeNull();
  });

  it('si fallan los eventos, la hoja sale con los exámenes; si no hay, no sale (sin avisos emergentes)', () => {
    eventos = () => throwError(() => new Error('red'));
    montar([LUCIA]);
    expect(textos('.fechas .que-es')).toEqual(['Examen de Taekwondo', 'Examen de Kickboxing Light']);
    expect(raiz.querySelector('app-area-aviso-maki')).toBeNull();
  });

  describe('estado «cargando»', () => {
    it('esqueletos con aria-busy y «Cargando tus clases…» oculto; ni hojas ni avisos', () => {
      area.turnos(1).estado.set({ estado: 'cargando' });
      montar([HUGO]);

      const cargando = raiz.querySelector('app-area-cargando');
      expect(cargando?.getAttribute('aria-busy')).toBe('true');
      expect(texto('app-area-cargando [role=status]')).toBe('Cargando tus clases…');
      expect(raiz.querySelectorAll('app-area-cargando .esq.dia').length).toBe(2);
      expect(raiz.querySelectorAll('app-area-cargando .esq.hora-e').length).toBe(2);
      expect(raiz.querySelector('#h2-semana')).toBeNull();
      expect(raiz.querySelector('app-area-aviso-maki')).toBeNull();
      expect(texto('h1#h1-clases')).toBe('Las clases de Hugo');
    });

    it('mientras llegan las personas, también esqueletos', () => {
      jasmine.clock().mockDate(LUNES_10);
      area.cargaPersonas.set({ estado: 'cargando' });
      fixture = TestBed.createComponent(AreaClasesComponent);
      raiz = fixture.nativeElement;
      fixture.detectChanges();
      expect(raiz.querySelector('app-area-cargando[aria-busy="true"]')).not.toBeNull();
    });
  });

  describe('estado «error»', () => {
    beforeEach(() => {
      area.turnos(1).estado.set({ estado: 'error' });
      montar([HUGO]);
    });

    it('aviso con Maki «dudar» y los textos del boceto, sin hojas', () => {
      expect(texto('app-area-aviso-maki h2')).toBe('No hemos podido cargar tus clases.');
      expect(texto('app-area-aviso-maki .aviso-sub')).toBe('Comprueba tu conexión.');
      expect(raiz.querySelector('app-area-aviso-maki img')?.getAttribute('src')).toContain('maki-dudar');
      expect(texto('app-area-aviso-maki button')).toBe('Volver a intentar');
      expect(raiz.querySelector('#h2-semana')).toBeNull();
    });

    it('«Volver a intentar» pide otra vez los turnos y deja el foco en el h1 (el botón desaparece)', () => {
      raiz.querySelector<HTMLButtonElement>('app-area-aviso-maki button')!.click();
      area.turnos(1).estado.set({ estado: 'cargando' });
      fixture.detectChanges();

      expect(area.turnos(1).reintentar).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(raiz.querySelector('h1#h1-clases'));
    });

    it('si fallan las personas, «Volver a intentar» las pide otra vez', () => {
      fixture.destroy();
      jasmine.clock().mockDate(LUNES_10);
      area.cargaPersonas.set({ estado: 'error' });
      fixture = TestBed.createComponent(AreaClasesComponent);
      raiz = fixture.nativeElement;
      fixture.detectChanges();

      raiz.querySelector<HTMLButtonElement>('app-area-aviso-maki button')!.click();
      expect(area.reintentarPersonas).toHaveBeenCalledTimes(1);
    });
  });

  describe('«Próximas fechas» larga: las 5 más cercanas y «Ver más fechas»', () => {
    /** `n` eventos de la escuela, uno por día desde el 20/01/2027, desordenados en la respuesta. */
    const eventosSeguidos = (n: number): EventoApi[] =>
      Array.from({ length: n }, (_, i) => ({
        id: 100 + i,
        titulo: `Evento ${i + 1}`,
        descripcion: '',
        fechaEvento: `2027-01-${String(20 + i).padStart(2, '0')}`,
      })).reverse();

    it('con 5 fechas, todas y sin contador ni «Ver más»', () => {
      eventos = () => of(eventosSeguidos(5));
      montar([HUGO]);
      expect(textos('.fechas .que-es')).toEqual(['Evento 1', 'Evento 2', 'Evento 3', 'Evento 4', 'Evento 5']);
      expect(raiz.querySelector('.docs-mas')).toBeNull();
    });

    it('con 7, se ven las 5 más cercanas; «Ver más fechas» enseña las 7 en orden y lleva el foco a la primera nueva', () => {
      eventos = () => of(eventosSeguidos(7));
      montar([HUGO]);
      expect(textos('.fechas .que-es')).toEqual(['Evento 1', 'Evento 2', 'Evento 3', 'Evento 4', 'Evento 5']);
      const contador = raiz.querySelector('.docs-mas .contador');
      expect(contador?.getAttribute('role')).toBe('status');
      expect(texto('.docs-mas .contador')).toBe('Viendo 5 de 7');
      const boton = raiz.querySelector<HTMLButtonElement>('.docs-mas button')!;
      expect(boton.textContent?.trim()).toBe('Ver más fechas');

      boton.click();
      fixture.detectChanges();

      expect(textos('.fechas .que-es')).toEqual(['Evento 1', 'Evento 2', 'Evento 3', 'Evento 4', 'Evento 5', 'Evento 6', 'Evento 7']);
      expect(texto('.docs-mas .contador')).toBe('Viendo 7 de 7');
      expect(raiz.querySelector('.docs-mas button')).toBeNull();
      expect(document.activeElement).toBe(raiz.querySelectorAll('.fechas > li')[5]);
    });

    it('al cambiar de persona vuelve a enseñar solo las 5 primeras', () => {
      eventos = () => of(eventosSeguidos(7));
      montar([HUGO, LUCIA]);
      raiz.querySelector<HTMLButtonElement>('.docs-mas button')!.click();
      fixture.detectChanges();
      expect(textos('.fechas .que-es').length).toBe(7);

      area.elegir(LUCIA.id);
      fixture.detectChanges();
      expect(textos('.fechas .que-es').length).toBe(5);
      expect(texto('.docs-mas .contador')).toBe(`Viendo 5 de ${7 + CONVOCATORIAS[2].length}`);
    });
  });
});
