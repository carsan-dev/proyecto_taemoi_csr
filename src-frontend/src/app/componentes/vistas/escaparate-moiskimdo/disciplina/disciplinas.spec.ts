import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SeoService } from '../../../../servicios/generales/seo.service';
import { DEPORTES } from '../deportes/deportes';
import { PROFESORES } from '../escaparate-equipo/profesores';
import { TurnoApi, prepararTurnos } from '../horarios/turnos-horario';
import { TARIFAS, precioTexto, tarifaDe } from '../tarifas/tarifas';
import { ClaveDisciplina, DISCIPLINAS, ORDEN_DISCIPLINAS, esClaveDisciplina } from './disciplinas';
import { semanaDeDisciplina } from './semana-disciplina';

const t = (dia: string, inicio: string, fin: string, tipoGrupo: string, extra: Partial<TurnoApi> = {}): TurnoApi => ({
  diaSemana: dia,
  horaInicio: inicio,
  horaFin: fin,
  tipoGrupo,
  rangoEdadMin: null,
  rangoEdadMax: null,
  ...extra,
});

describe('Datos de las páginas de disciplina', () => {
  it('las cinco disciplinas, en el orden de la home (Acondicionamiento físico al final) y con su ruta', () => {
    expect(ORDEN_DISCIPLINAS).toEqual(['taekwondo', 'kickboxing', 'pilates', 'defensa', 'acondicionamiento']);
    expect(ORDEN_DISCIPLINAS.map((c) => DISCIPLINAS[c].ruta)).toEqual([
      '/taekwondo',
      '/kickboxing',
      '/pilates',
      '/defensa-personal-femenina',
      '/acondicionamiento-fisico',
    ]);
  });

  for (const clave of ['taekwondo', 'kickboxing', 'pilates', 'defensa', 'acondicionamiento'] as const) {
    it(`${clave}: todos los bloques del boceto tienen texto`, () => {
      const d = DISCIPLINAS[clave];
      expect(d.clave).toBe(clave);
      expect(d.h1).toBeTruthy();
      expect(d.entrada).toBeTruthy();
      expect(d.foto.src).toMatch(/^assets\/media\/.+\.webp$/);
      expect(d.foto.alt).toBeTruthy();
      expect(d.foto.pie).toBeTruthy();
      expect(d.foto.ancho).toBeGreaterThan(0);
      expect(d.foto.alto).toBeGreaterThan(0);
      expect(d.notaPara).toBeTruthy();
      expect(d.filas).toContain(d.principal);
      for (const f of d.filas) {
        expect(d.lineas[f]).withContext(f).toBeTruthy();
      }
      expect(d.como.length).toBe(3);
      for (const a of d.como) {
        expect(a.titulo).toBeTruthy();
        expect(a.parrafos.length).toBeGreaterThan(0);
        expect(a.claves.length).toBeGreaterThan(0);
      }
      for (const f of d.fotos) {
        expect(f.alt).toBeTruthy();
        expect(f.ancho * f.alto).toBeGreaterThan(0);
      }
      expect(d.preguntas.length).toBeGreaterThanOrEqual(5);
      for (const p of d.preguntas) {
        expect(p.pregunta).toMatch(/^¿.+\?$/);
        expect(p.respuesta).toBeTruthy();
      }
    });
  }

  it('Pilates lleva sus fotos reales y ninguna foto es de banco', () => {
    expect(DISCIPLINAS.pilates.foto.src).toContain('pilates_clase_fitball');
    expect(DISCIPLINAS.pilates.fotos.map((f) => f.src)).toEqual([
      'assets/media/pilates_instructora_corrige.webp',
      'assets/media/pilates_alumna_fitball.webp',
      'assets/media/pilates_alumna_primer_plano.webp',
    ]);
    const todas = ORDEN_DISCIPLINAS.flatMap((c) => [DISCIPLINAS[c].foto, ...DISCIPLINAS[c].fotos]).map((f) => f.src);
    expect(todas.some((s) => s.includes('pilates_temporal') || s.includes('pilates_banner_prov'))).toBeFalse();
  });

  it('solo Taekwondo lleva los descuentos y no elige clase en la reserva', () => {
    expect(ORDEN_DISCIPLINAS.filter((c) => DISCIPLINAS[c].notaCuanto)).toEqual(['taekwondo']);
    expect(ORDEN_DISCIPLINAS.map((c) => DISCIPLINAS[c].claseReserva)).toEqual([
      null,
      'kick',
      'pilates',
      'dpf',
      'acondicionamiento',
    ]);
  });

  it('solo Acondicionamiento físico: sin preinscripción online, «1 o 2» clases y «Cuánto» por casos', () => {
    expect(ORDEN_DISCIPLINAS.filter((c) => !DISCIPLINAS[c].preinscripcion)).toEqual(['acondicionamiento']);
    expect(ORDEN_DISCIPLINAS.map((c) => DISCIPLINAS[c].clasesPorSemana)).toEqual(['2', '2', '2', '2', '1 o 2']);
    expect(ORDEN_DISCIPLINAS.filter((c) => DISCIPLINAS[c].cuantoPorCasos)).toEqual(['acondicionamiento']);
  });

  it('«Quién da la clase» en todas: el maestro primero, con nombre, foto y danes de la ficha del equipo', () => {
    const nombres = (c: ClaveDisciplina) => DISCIPLINAS[c].profesores.map((p) => p.nombre);
    expect(nombres('taekwondo')).toEqual(['Moisés Sánchez Fajardo', 'Rafael Castaño Conejo']);
    expect(nombres('kickboxing')).toEqual(['Moisés Sánchez Fajardo', 'Rafael Castaño Conejo']);
    expect(nombres('pilates')).toEqual(['Minerva Teodoro Sanz']);
    expect(nombres('defensa')).toEqual(['Rafael Castaño Conejo']);
    expect(nombres('acondicionamiento')).toEqual(['Moisés Sánchez Román']);
    expect(DISCIPLINAS.taekwondo.profesores.map((p) => p.cargo)).toEqual([
      'Moisés Sánchez Fajardo, maestro y director de la escuela, cinturón negro 6.º DAN.',
      'Rafael Castaño Conejo, ayuda en las clases, cinturón negro 4.º DAN.',
    ]);
    expect(DISCIPLINAS.defensa.profesores[0].cargo).toBe(
      'Rafael Castaño Conejo, profesor de defensa personal femenina, cinturón negro 4.º DAN.',
    );
    expect(DISCIPLINAS.pilates.profesores[0].cargo).toBe('Minerva Teodoro Sanz, instructora de Pilates.');
    expect(DISCIPLINAS.acondicionamiento.profesores[0].cargo).toBe(
      'Moisés Sánchez Román, preparador físico y cinturón negro 3.º DAN.',
    );
    for (const c of ORDEN_DISCIPLINAS) {
      for (const p of DISCIPLINAS[c].profesores) {
        // Única excepción: el maestro lleva en kickboxing una foto propia, con guantes.
        if (c === 'kickboxing' && p.nombre === 'Moisés Sánchez Fajardo') {
          expect(p.foto.src).toBe('assets/media/profesor_moises_fajardo_kickboxing.webp');
          expect(p.foto.alt).toBe('Moisés Sánchez Fajardo, director de la escuela, en guardia con guantes de kickboxing');
          continue;
        }
        const ficha = PROFESORES.find((f) => f.nombre === p.nombre)!;
        expect(p.foto.src).withContext(p.nombre).toBe(ficha.foto!.src);
        expect(p.foto.alt).withContext(p.nombre).toBe(ficha.foto!.alt);
      }
    }
  });

  it('la pregunta del precio de Acondicionamiento físico dice las cifras de tarifas.ts', () => {
    const precio = DISCIPLINAS.acondicionamiento.preguntas.find((p) => p.pregunta.includes('Cuánto cuesta'));
    expect(precio?.respuesta).toBe(
      "Si ya entrenas taekwondo, kickboxing o defensa personal femenina en Moi's Kim Do, 20 € al mes por un día a la semana y 30 € por dos. Si vienes solo a esta clase, 25 € y 40 €. Sin permanencia.",
    );
  });

  it('esClaveDisciplina solo acepta las cinco', () => {
    expect(esClaveDisciplina('pilates')).toBeTrue();
    expect(esClaveDisciplina('acondicionamiento')).toBeTrue();
    expect(esClaveDisciplina('karate')).toBeFalse();
    expect(esClaveDisciplina(undefined)).toBeFalse();
  });
});

describe('Precios de la web (tarifas/tarifas.ts)', () => {
  it('una tarifa por deporte y el precio de la identidad coincide con ella', () => {
    expect(TARIFAS.map((x) => x.clave)).toEqual(DEPORTES.map((d) => d.clave));
    for (const d of DEPORTES) {
      expect(precioTexto(tarifaDe(d.clave))).withContext(d.clave).toBe(d.precio);
    }
  });
});

describe('semanaDeDisciplina («Cuándo»)', () => {
  const crudos: TurnoApi[] = [
    t('Lunes', '17:00', '18:00', 'Taekwondo Primer Turno Lunes'),
    t('Lunes', '20:15', '21:15', 'Kickboxing Lunes'),
    t('Lunes', '19:00', '20:00', 'Taekwondo Tercer Turno Lunes'),
    t('Miércoles', '20:00', '21:00', 'Kickboxing Miércoles'),
    t('Jueves', '20:00', '21:30', 'Taekwondo Competición'),
    t('Jueves', '17:00', '18:00', 'Taekwondo Primer Turno Jueves'),
  ];
  const resumen = (s: ReturnType<typeof semanaDeDisciplina>) =>
    s.map((g) => ({
      deporte: g.deporte?.clave ?? null,
      dias: g.dias.map((d) => `${d.dia} ${d.turnos.map((x) => `${x.inicio}-${x.fin}`).join(' ')}`),
    }));

  it('kickboxing: sus días y horas, en orden', () => {
    expect(resumen(semanaDeDisciplina(prepararTurnos(crudos, 0), ['kick']))).toEqual([
      { deporte: null, dias: ['Lunes 20:15-21:15', 'Miércoles 20:00-21:00'] },
    ]);
  });

  it('taekwondo sin rango de edad: todos juntos, sin separar y sin la competición', () => {
    expect(resumen(semanaDeDisciplina(prepararTurnos(crudos, 0), ['tkd-inf', 'tkd']))).toEqual([
      { deporte: null, dias: ['Lunes 17:00-18:00 19:00-20:00', 'Jueves 17:00-18:00'] },
    ]);
  });

  it('taekwondo con el rango de cada grupo: infantil y adulto por separado', () => {
    const conRango = [
      t('Lunes', '17:00', '18:00', 'Taekwondo Primer Turno Lunes', { rangoEdadMin: 4, rangoEdadMax: 12 }),
      t('Lunes', '19:00', '20:00', 'Taekwondo Tercer Turno Lunes', { rangoEdadMin: 13, rangoEdadMax: 99 }),
    ];
    expect(resumen(semanaDeDisciplina(prepararTurnos(conRango, 0), ['tkd-inf', 'tkd']))).toEqual([
      { deporte: 'tkd-inf', dias: ['Lunes 17:00-18:00'] },
      { deporte: 'tkd', dias: ['Lunes 19:00-20:00'] },
    ]);
  });

  it('taekwondo con un grupo dudoso (sin rango): no separa', () => {
    const mezcla = [
      t('Lunes', '17:00', '18:00', 'Taekwondo Primer Turno Lunes', { rangoEdadMin: 4, rangoEdadMax: 12 }),
      t('Lunes', '19:00', '20:00', 'Taekwondo Tercer Turno Lunes'),
    ];
    expect(resumen(semanaDeDisciplina(prepararTurnos(mezcla, 0), ['tkd-inf', 'tkd']))).toEqual([
      { deporte: null, dias: ['Lunes 17:00-18:00 19:00-20:00'] },
    ]);
  });

  it('sin turnos de ese deporte: vacío', () => {
    expect(semanaDeDisciplina(prepararTurnos(crudos, 0), ['pilates'])).toEqual([]);
  });
});

describe('Preguntas visibles = JSON-LD FAQPage de la ruta', () => {
  let seo: SeoService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    seo = TestBed.inject(SeoService);
  });

  for (const clave of ['taekwondo', 'kickboxing', 'pilates', 'defensa'] as const) {
    it(`${clave}: mismas preguntas y respuestas, palabra por palabra`, () => {
      const d = DISCIPLINAS[clave];
      const esquemas = seo['getRouteSchemas'](d.ruta) as Array<Record<string, unknown>>;
      const faq = esquemas.find((e) => e['@type'] === 'FAQPage') as {
        mainEntity: Array<{ name: string; acceptedAnswer: { text: string } }>;
      };
      expect(faq.mainEntity.map((q) => ({ pregunta: q.name, respuesta: q.acceptedAnswer.text }))).toEqual(
        d.preguntas.map((p) => ({ pregunta: p.pregunta, respuesta: p.respuesta }))
      );
    });
  }
});
