import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';

import { EndpointsService } from '../../../../servicios/endpoints/endpoints.service';
import { TurnoApi } from '../horarios/turnos-horario';
import { DATO_LOCALIDAD, EscaparateLocalidadComponent } from './escaparate-localidad.component';
import { precioTexto, tarifaDe } from '../tarifas/tarifas';
import { LOCALIDADES } from './localidades';
import { textoLlano } from './preguntas-localidades';

const t = (dia: string, inicio: string, fin: string, tipoGrupo: string): TurnoApi => ({
  diaSemana: dia,
  horaInicio: inicio,
  horaFin: fin,
  tipoGrupo,
  rangoEdadMin: null,
  rangoEdadMax: null,
});

const TURNOS: TurnoApi[] = [
  t('Lunes', '17:00', '18:00', 'Taekwondo Primer Turno Lunes'),
  t('Lunes', '20:15', '21:15', 'Kickboxing Lunes'),
  t('Martes', '10:00', '11:15', 'Pilates Martes'),
  t('Martes', '17:00', '18:00', 'Taekwondo Primer Turno Martes'),
  t('Martes', '20:00', '21:00', 'Defensa Personal Femenina Martes'),
  t('Miércoles', '19:00', '20:30', 'Taekwondo Tercer Turno Miércoles'),
  t('Miércoles', '20:00', '21:00', 'Kickboxing Miércoles'),
  t('Jueves', '10:00', '11:15', 'Pilates Jueves'),
  // La competición no se publica: ni en las bandas ni en las frases (si contara, el taekwondo acabaría a las 21:30).
  t('Jueves', '20:00', '21:30', 'Taekwondo Competición'),
  t('Viernes', '18:30', '19:30', 'Defensa Personal Femenina Viernes'),
];

describe('EscaparateLocalidadComponent', () => {
  let fixture: ComponentFixture<EscaparateLocalidadComponent>;
  let turnos$: () => Observable<TurnoApi[]>;
  let obtenerTurnosDTO: jasmine.Spy;

  const el = () => fixture.nativeElement as HTMLElement;
  const todos = (sel: string) => Array.from(el().querySelectorAll<HTMLElement>(sel));
  const limpio = (e: Element | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const texto = (sel: string) => limpio(el().querySelector(sel));

  function crear(clave: string): void {
    obtenerTurnosDTO = jasmine.createSpy('obtenerTurnosDTO').and.callFake(() => turnos$());
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: EndpointsService, useValue: { obtenerTurnosDTO } },
        { provide: ActivatedRoute, useValue: { snapshot: { data: { [DATO_LOCALIDAD]: clave } } } },
      ],
    });
    fixture = TestBed.createComponent(EscaparateLocalidadComponent);
    fixture.detectChanges();
  }

  describe('con turnos', () => {
    beforeEach(() => (turnos$ = () => of(TURNOS)));

    it('pide los turnos frescos y en silencio', () => {
      crear('aljarafe');
      expect(obtenerTurnosDTO).toHaveBeenCalledWith(true, true);
    });

    it('Aljarafe: h1, entrada y los títulos de sus secciones, en orden', () => {
      crear('aljarafe');
      expect(todos('h1').length).toBe(1);
      expect(texto('h1')).toBe('Clases de taekwondo y kickboxing en el Aljarafe');
      expect(texto('.entrada')).toBe(LOCALIDADES.aljarafe.entrada);
      expect(todos('.hoja-h2').map(limpio)).toEqual([
        'Dónde estamos: en Umbrete',
        'Qué clases hay en Umbrete',
        'Pensado para familias de la comarca',
        'Preguntas sobre las clases en el Aljarafe',
      ]);
      expect(texto('.nota h3')).toBe('Por la mañana, Pilates Balance');
      expect(el().textContent).not.toMatch(/CONFIRMAR|PENDIENTE/i);
    });

    it('Sevilla: h1, cuatro pasos y la nota de adultos con las horas reales', () => {
      crear('sevilla');
      expect(texto('h1')).toBe('Clases de taekwondo y kickboxing cerca de Sevilla');
      expect(todos('.hoja-h2').map(limpio)).toEqual([
        'Cómo llegar a Umbrete desde Sevilla',
        'Qué puedes entrenar y cuándo',
        'Tu primera clase, si vienes desde Sevilla',
        'Preguntas si vienes desde Sevilla',
      ]);
      const pasos = todos('.pasos li').map(limpio);
      expect(pasos.length).toBe(4);
      expect(pasos[0]).toBe('Elige día y hora en Horarios. Las clases son de lunes a viernes.');
      expect(texto('.nota h3')).toBe('Clases para adultos al final de la tarde');
      expect(texto('.nota p')).toBe(
        'Si sales tarde de trabajar, te encajan los últimos grupos: Kickboxing Light, lunes de 20:15 a 21:15 y miércoles ' +
          'de 20:00 a 21:00; Defensa personal femenina, martes de 20:00 a 21:00 y viernes de 18:30 a 19:30.'
      );
      expect(el().textContent).not.toMatch(/CONFIRMAR|PENDIENTE|no está en Sevilla/i);
    });

    it('Aljarafe: razones con los días de taekwondo calculados y Pilates como única clase de mañana entre semana', () => {
      crear('aljarafe');
      expect(todos('.razones li').map(limpio)).toEqual([
        // Sin la competición del jueves.
        'Taekwondo de lunes a miércoles, con turnos desde las 17:00.',
        'Grupos por edad: Taekwondo infantil de 4 a 12 años y Taekwondo desde 13 años.',
        'Descuentos en taekwondo para familias, para hermanos o hermanas y por discapacidad.',
        'Sin permanencia: te das de baja cuando lo necesites.',
      ]);
      expect(texto('.nota p')).toBe(
        'Entre semana es la única clase de mañana: martes de 10:00 a 11:15 y jueves de 10:00 a 11:15. Si tienes las mañanas libres, conoce Pilates Balance.'
      );
      const conoce = todos('.nota a').find((a) => limpio(a) === 'conoce Pilates Balance')!;
      expect(conoce.getAttribute('href')).toBe('/pilates');
    });

    it('bandas: identidad, edad, precio de Tarifas y horas del API (sin competición)', () => {
      crear('aljarafe');
      const bandas = todos('.clase').map((c) => ({
        clase: Array.from(c.querySelector('.banda')!.classList).find((x) => x.startsWith('d-')),
        icono: !!c.querySelector('.banda svg.icono'),
        nombre: limpio(c.querySelector('.banda h3')),
        edad: limpio(c.querySelector('.banda .edad')),
        precio: limpio(c.querySelector('.banda .precio')),
        horas: limpio(c.querySelector('.horas-linea')).replace(/\u2060/g, '').replace(/\u00a0/g, ' '),
      }));
      expect(bandas).toEqual([
        {
          clase: 'd-tkd',
          icono: true,
          nombre: 'Taekwondo',
          edad: '4 a 12 años · desde 13 años',
          precio: 'desde 30 €/mes',
          horas: 'Lunes a miércoles · varios turnos, 17:00 – 20:30',
        },
        {
          clase: 'd-kick',
          icono: true,
          nombre: 'Kickboxing Light',
          edad: 'desde 12 años',
          precio: '32 €/mes',
          horas: 'Lunes 20:15 – 21:15 · Miércoles 20:00 – 21:00',
        },
        {
          clase: 'd-pilates',
          icono: true,
          nombre: 'Pilates Balance',
          edad: 'personas adultas',
          precio: 'desde 30 €/mes',
          horas: 'Martes 10:00 – 11:15 · Jueves 10:00 – 11:15',
        },
        {
          clase: 'd-dpf',
          icono: true,
          nombre: 'Defensa personal femenina',
          edad: 'adultas',
          precio: '25 €/mes',
          horas: 'Martes 20:00 – 21:00 · Viernes 18:30 – 19:30',
        },
        {
          // Sin turnos suyos en el API: su horario fijo, como en Horarios y en su página.
          clase: 'd-acond',
          icono: true,
          nombre: 'Acondicionamiento físico',
          edad: 'desde 12 años',
          precio: precioTexto(tarifaDe('acondicionamiento')),
          horas: 'Viernes 19:00 – 20:30 · Sábado 10:00 – 11:30',
        },
      ]);
    });

    it('«Saber más» de cada banda: a su disciplina, con nombre accesible descriptivo', () => {
      crear('sevilla');
      const ir = todos('.clase .ir');
      expect(ir.map((a) => a.getAttribute('href'))).toEqual([
        '/taekwondo',
        '/kickboxing',
        '/pilates',
        '/defensa-personal-femenina',
        '/acondicionamiento-fisico',
      ]);
      expect(ir.map((a) => a.getAttribute('aria-label'))).toEqual([
        'Saber más sobre Taekwondo',
        'Saber más sobre Kickboxing Light',
        'Saber más sobre Pilates Balance',
        'Saber más sobre Defensa personal femenina',
        'Saber más sobre Acondicionamiento físico',
      ]);
      expect(ir.every((a) => limpio(a) === 'Saber más')).toBeTrue();
    });

    it('dónde: dirección, Google Maps en otra pestaña, teléfonos, correo y la foto de la fachada', () => {
      crear('aljarafe');
      expect(texto('.direccion')).toBe("Moi's Kim Do Calle Parada de la Cigüeña 36 41806 Umbrete, Sevilla");
      const mapa = el().querySelector<HTMLAnchorElement>('a.mapa')!;
      expect(limpio(mapa)).toBe('Cómo llegar en Google Maps');
      expect(mapa.href).toBe('https://maps.google.com/?cid=10210107733786484991');
      expect(mapa.target).toBe('_blank');
      expect(mapa.rel).toContain('noopener');
      expect(todos('.vias a').map((a) => [limpio(a), a.getAttribute('href')])).toEqual([
        ['625 752 354', 'tel:+34625752354'],
        ['625 753 952', 'tel:+34625753952'],
        ['moiskimdotaekwondo@gmail.com', 'mailto:moiskimdotaekwondo@gmail.com'],
      ]);
      expect(el().querySelector('iframe')).toBeNull();
      const foto = el().querySelector<HTMLImageElement>('.foto img')!;
      expect(foto.getAttribute('src')).toBe('assets/media/fachada_escuela-720.webp');
      expect(foto.getAttribute('srcset')).toContain('assets/media/fachada_escuela-1280.webp 1280w');
      expect(foto.alt).toBe("Fachada de la escuela Moi's Kim Do en Umbrete");
      expect(todos('.llegar li').map((li) => limpio(li.querySelector('b')))).toEqual(['En coche', 'Aparcar']);
    });

    it('enlaces del texto: horarios y tarifas', () => {
      crear('aljarafe');
      const sub = todos('.clases-sub a').map((a) => [limpio(a), a.getAttribute('href')]);
      expect(sub).toEqual([
        ['horarios de todos los grupos', '/horarios'],
        ['precios y descuentos', '/tarifas'],
      ]);
    });

    for (const clave of ['aljarafe', 'sevilla'] as const) {
      it(`${clave}: las preguntas visibles son las del fichero (las del JSON-LD), con su enlace a Horarios`, () => {
        crear(clave);
        const visibles = todos('.preguntas details').map((d) => ({
          pregunta: limpio(d.querySelector('summary')),
          respuesta: d.querySelector('p')!.textContent!.trim(),
        }));
        expect(visibles).toEqual(
          LOCALIDADES[clave].preguntas.map((p) => ({ pregunta: p.pregunta, respuesta: textoLlano(p.respuesta) }))
        );
        const aHorarios = todos('.preguntas p a').map((a) => a.getAttribute('href'));
        expect(aHorarios).toEqual(['/horarios']);
      });
    }

    it('el naranja solo en «Pide tu clase gratis»: las hojas no llevan .boton', () => {
      crear('sevilla');
      expect(todos('app-escaparate-hoja .boton').length).toBe(0);
    });
  });

  describe('sin horario', () => {
    it('cargando: las bandas esperan y las frases del horario no salen', () => {
      const sujeto = new Subject<TurnoApi[]>();
      turnos$ = () => sujeto;
      crear('aljarafe');
      expect(todos('.clase .esqueleto-linea').length).toBe(5);
      expect(todos('.razones li').length).toBe(3);
      expect(el().querySelector('.nota')).toBeNull();
    });

    it('error: cada banda remite a Horarios y el paso 1 de Sevilla queda sin los días', () => {
      turnos$ = () => throwError(() => new Error('caído'));
      crear('sevilla');
      const enlaces = todos('.clase .horas-linea a');
      expect(enlaces.length).toBe(5);
      expect(enlaces.every((a) => a.getAttribute('href') === '/horarios' && limpio(a) === 'Consulta el horario')).toBeTrue();
      expect(limpio(todos('.pasos li')[0])).toBe('Elige día y hora en Horarios.');
      expect(el().querySelector('.nota')).toBeNull();
    });

    it('clave desconocida: Aljarafe', () => {
      turnos$ = () => of([]);
      crear('huelva');
      expect(texto('h1')).toBe('Clases de taekwondo y kickboxing en el Aljarafe');
    });
  });
});
