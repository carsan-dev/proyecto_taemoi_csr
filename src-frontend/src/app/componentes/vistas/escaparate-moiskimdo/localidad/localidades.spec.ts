import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SEO_ROUTES } from '../../../../core/constants/seo.constants';
import { SeoService } from '../../../../servicios/generales/seo.service';
import { TurnoApi, prepararTurnos } from '../horarios/turnos-horario';
import { calcular, diasTexto, lineaHoras, tramos } from './horario-localidad';
import { LOCALIDADES, ORDEN_LOCALIDADES, TextoPagina, esClaveLocalidad } from './localidades';
import { PREGUNTAS_LOCALIDAD, TRAYECTOS_EN_COCHE, textoLlano } from './preguntas-localidades';

const t = (dia: string, inicio: string, fin: string, tipoGrupo: string): TurnoApi => ({
  diaSemana: dia,
  horaInicio: inicio,
  horaFin: fin,
  tipoGrupo,
  rangoEdadMin: null,
  rangoEdadMax: null,
});

/** Los turnos de la copia de pruebas (04/12/2026), con la competición. */
const CRUDOS: TurnoApi[] = [
  t('Lunes', '17:00', '18:00', 'Taekwondo Primer Turno Lunes'),
  t('Lunes', '19:00', '20:00', 'Taekwondo Tercer Turno Lunes'),
  t('Lunes', '20:15', '21:15', 'Kickboxing Lunes'),
  t('Martes', '10:00', '11:15', 'Pilates Martes'),
  t('Martes', '17:00', '18:00', 'Taekwondo Primer Turno Martes'),
  t('Martes', '20:00', '21:00', 'Defensa Personal Femenina Martes'),
  t('Miércoles', '19:00', '20:30', 'Taekwondo Tercer Turno Miércoles'),
  t('Miércoles', '20:00', '21:00', 'Kickboxing Miércoles'),
  t('Jueves', '10:00', '11:15', 'Pilates Jueves'),
  t('Jueves', '17:00', '18:00', 'Taekwondo Primer Turno Jueves'),
  t('Jueves', '20:00', '21:30', 'Taekwondo Competición'),
  t('Viernes', '18:30', '19:30', 'Defensa Personal Femenina Viernes'),
];
const TURNOS = prepararTurnos(CRUDOS, 0);
/** Las horas van con espacios duros alrededor de la raya: aquí se comparan como espacios normales. */
const sinDuros = (texto: string) => texto.replace(/\u2060/g, '').replace(/\u00a0/g, ' ');

/** Todo el texto fijo de una página (lo calculado no cuenta). */
function textosFijos(clave: 'aljarafe' | 'sevilla'): string[] {
  const l = LOCALIDADES[clave];
  const llano = (x: TextoPagina) => x.map((p) => (typeof p === 'string' ? p : 'texto' in p ? p.texto : '')).join('');
  return [
    l.h1,
    l.entrada,
    l.dondeTitulo,
    ...l.donde,
    ...l.llegar.flatMap((f) => [f.como, f.texto]),
    l.clasesTitulo,
    llano(l.clasesSub),
    l.zona.titulo,
    l.zona.sub ?? '',
    ...(l.zona.razones ?? []).map(llano),
    ...(l.zona.pasos ?? []).map(llano),
    l.zona.nota.titulo,
    llano(l.zona.nota.texto),
    l.preguntasTitulo,
    ...l.preguntas.flatMap((p) => [p.pregunta, textoLlano(p.respuesta)]),
  ];
}

describe('Datos de las páginas de localidad', () => {
  it('las dos localidades, con su ruta', () => {
    expect(ORDEN_LOCALIDADES).toEqual(['aljarafe', 'sevilla']);
    expect(ORDEN_LOCALIDADES.map((c) => LOCALIDADES[c].ruta)).toEqual(['/aljarafe', '/sevilla']);
    expect(esClaveLocalidad('sevilla')).toBeTrue();
    expect(esClaveLocalidad('huelva')).toBeFalse();
    expect(esClaveLocalidad(undefined)).toBeFalse();
  });

  it('la entrada de cada localidad nombra todas las clases, Acondicionamiento físico incluido', () => {
    for (const clave of ORDEN_LOCALIDADES) {
      expect(LOCALIDADES[clave].entrada).toContain('Acondicionamiento físico');
    }
  });

  it('Aljarafe: títulos y textos clave del boceto', () => {
    const l = LOCALIDADES.aljarafe;
    expect(l.h1).toBe('Clases de taekwondo y kickboxing en el Aljarafe');
    expect(l.dondeTitulo).toBe('Dónde estamos: en Umbrete');
    expect(l.clasesTitulo).toBe('Qué clases hay en Umbrete');
    expect(l.zona.titulo).toBe('Pensado para familias de la comarca');
    expect(l.zona.nota.titulo).toBe('Por la mañana, Pilates Balance');
    expect(l.preguntasTitulo).toBe('Preguntas sobre las clases en el Aljarafe');
    expect(l.donde[1]).toBe(
      'Nos tienes cerca si vives en Benacazón, Espartinas, Villanueva del Ariscal, Bollullos de la Mitación, ' +
        'Sanlúcar la Mayor, Huévar del Aljarafe, Gines, Bormujos o Pilas.'
    );
    expect(l.llegar.map((f) => f.como)).toEqual(['En coche', 'Aparcar']);
    expect(l.llegar[0].texto).toBe(
      'Desde Benacazón o Espartinas, unos 10 minutos; desde Mairena del Aljarafe o Pilas, unos 20–25 minutos.'
    );
    expect(l.zona.razones![1]).toEqual(['Grupos por edad: Taekwondo infantil de 4 a 12 años y Taekwondo desde 13 años.']);
  });

  it('Sevilla: títulos, cuatro pasos y el mensaje «cerca de Sevilla, en Umbrete, en el centro del Aljarafe»', () => {
    const l = LOCALIDADES.sevilla;
    expect(l.h1).toBe('Clases de taekwondo y kickboxing cerca de Sevilla');
    expect(l.entrada).toContain('cerca de Sevilla, en Umbrete, en el centro del Aljarafe');
    expect(l.dondeTitulo).toBe('Cómo llegar a Umbrete desde Sevilla');
    expect(l.clasesTitulo).toBe('Qué puedes entrenar y cuándo');
    expect(l.zona.titulo).toBe('Tu primera clase, si vienes desde Sevilla');
    expect(l.zona.pasos!.length).toBe(4);
    expect(l.zona.nota.titulo).toBe('Clases para adultos al final de la tarde');
    expect(l.preguntasTitulo).toBe('Preguntas si vienes desde Sevilla');
    expect(l.llegar.map((f) => f.como)).toEqual(['En coche', 'En autobús', 'Aparcar']);
    expect(l.llegar[0].texto).toBe('Por la autovía A-49, dirección Huelva, salida de Umbrete.');
    expect(l.llegar[1].texto).toBe(
      'Línea M-168 del Consorcio de Transportes de Sevilla desde la estación de Plaza de Armas, en unos 45 minutos.'
    );
  });

  for (const clave of ['aljarafe', 'sevilla'] as const) {
    it(`${clave}: sin marcas del boceto, sin «no está en Sevilla» y sin horas fijas`, () => {
      for (const texto of textosFijos(clave)) {
        expect(texto).withContext(texto).not.toMatch(/CONFIRMAR|PENDIENTE/i);
        expect(texto).withContext(texto).not.toMatch(/no (está|estamos) en Sevilla/i);
        // Días y horas salen del API: ninguna hora escrita a mano.
        expect(texto).withContext(texto).not.toMatch(/\d{1,2}:\d{2}/);
      }
    });

    it(`${clave}: siete preguntas, con su signo de interrogación`, () => {
      const preguntas = LOCALIDADES[clave].preguntas;
      expect(preguntas).toBe(PREGUNTAS_LOCALIDAD[clave]);
      expect(preguntas.length).toBe(7);
      for (const p of preguntas) {
        expect(p.pregunta).toMatch(/^¿.+\?$/);
        expect(textoLlano(p.respuesta)).toBeTruthy();
      }
    });
  }

  it('los precios de la respuesta de Sevilla salen de Tarifas', () => {
    const r = textoLlano(PREGUNTAS_LOCALIDAD.sevilla[3].respuesta).replace(/\u00a0/g, ' ');
    expect(r).toBe(
      'Taekwondo infantil (4 a 12 años), desde 30 € al mes; Taekwondo (desde 13 años), desde 32 €; Kickboxing Light, ' +
        '32 €; Pilates Balance, desde 30 €; Defensa personal femenina, 25 €, y Acondicionamiento físico, desde 20 €. Son ' +
        'dos clases por semana (en Acondicionamiento físico, una o dos) y no hay permanencia.'
    );
  });

  it('las respuestas sobre la hora cuentan Acondicionamiento físico el sábado por la mañana', () => {
    const aljarafe = textoLlano(PREGUNTAS_LOCALIDAD.aljarafe[5].respuesta);
    expect(aljarafe).toBe(
      'Taekwondo, Kickboxing Light y Defensa personal femenina son por la tarde; Pilates Balance, por la mañana, y ' +
        'Acondicionamiento físico, por la tarde y el sábado por la mañana. Las horas de cada grupo están en Horarios.'
    );
    const sevilla = textoLlano(PREGUNTAS_LOCALIDAD.sevilla[5].respuesta);
    expect(sevilla).toBe(
      'Sí. Las clases son por la tarde, hasta última hora. Por la mañana solo hay Pilates Balance, entre semana, y ' +
        'Acondicionamiento físico, el sábado. Tienes las horas exactas en Horarios.'
    );
    expect(sevilla).not.toMatch(/única de mañana/);
    expect(textoLlano(PREGUNTAS_LOCALIDAD.sevilla[4].respuesta)).toMatch(/^Sí. Las cinco disciplinas /);
  });

  it('Aljarafe: «¿A cuánto estáis de mi pueblo?», con los trayectos en coche ordenados por distancia', () => {
    const p = PREGUNTAS_LOCALIDAD.aljarafe[2];
    expect(p.pregunta).toBe('¿A cuánto estáis de mi pueblo?');
    expect(sinDuros(textoLlano(p.respuesta))).toBe(
      'En coche desde la escuela, según Google Maps: Benacazón, 4,3 km (unos 8 minutos); Espartinas, 4,3 km (unos 10 ' +
        'minutos); Villanueva del Ariscal, 5,8 km (unos 11 minutos); Bollullos de la Mitación, 7,6 km (unos 12 ' +
        'minutos); Sanlúcar la Mayor, 8 km (unos 14 minutos); Olivares, 11,5 km (unos 16 minutos); Huévar del ' +
        'Aljarafe, 12,3 km (unos 12 minutos); Gines, 13 km (unos 18 minutos); Bormujos, 13,9 km (unos 14 minutos); ' +
        'Castilleja de la Cuesta, 13,9 km (unos 14 minutos); Mairena del Aljarafe, 15,7 km (unos 21 minutos); ' +
        'Carrión de los Céspedes, 18,4 km (unos 16 minutos), y Pilas, 19,1 km (unos 24 minutos).'
    );
    const km = TRAYECTOS_EN_COCHE.filter((t) => t.paginas.includes('aljarafe')).map((t) => parseFloat(t.km.replace(',', '.')));
    expect(km).toEqual([...km].sort((a, b) => a - b));
  });

  it('Sevilla: «¿A cuánto estáis de Sevilla?», con los pueblos del camino y Sevilla centro, de la misma tabla', () => {
    const p = PREGUNTAS_LOCALIDAD.sevilla[2];
    expect(p.pregunta).toBe('¿A cuánto estáis de Sevilla?');
    expect(sinDuros(textoLlano(p.respuesta))).toBe(
      'En coche desde la escuela, según Google Maps: Gines, 13 km (unos 18 minutos); Bormujos, 13,9 km (unos 14 ' +
        'minutos); Castilleja de la Cuesta, 13,9 km (unos 14 minutos); Mairena del Aljarafe, 15,7 km (unos 21 ' +
        'minutos), y Sevilla centro (Plaza de Armas), 19,6 km (unos 20–25 minutos).'
    );
  });

  it('los kilómetros no se separan de su número al final de línea', () => {
    for (const clave of ['aljarafe', 'sevilla'] as const) {
      const r = textoLlano(PREGUNTAS_LOCALIDAD[clave][2].respuesta);
      expect(r).not.toMatch(/\d km/);
      expect(r).toMatch(/\d\u00a0km/);
    }
  });

  it('las respuestas sin horas remiten a Horarios con un enlace', () => {
    const conEnlace = (r: readonly unknown[]) => r.some((x) => typeof x === 'object' && (x as { ruta: string }).ruta === '/horarios');
    expect(conEnlace(PREGUNTAS_LOCALIDAD.aljarafe[5].respuesta)).toBeTrue();
    expect(conEnlace(PREGUNTAS_LOCALIDAD.sevilla[5].respuesta)).toBeTrue();
  });
});

describe('Horario de las páginas de localidad (del API)', () => {
  it('lineaHoras: tres días o más, de la primera a la última hora; si no, cada día (sin competición)', () => {
    expect(sinDuros(lineaHoras(TURNOS, ['tkd-inf', 'tkd']))).toBe('Lunes a jueves · varios turnos, 17:00 – 20:30');
    expect(sinDuros(lineaHoras(TURNOS, ['kick']))).toBe('Lunes 20:15 – 21:15 · Miércoles 20:00 – 21:00');
    expect(sinDuros(lineaHoras(TURNOS, ['pilates']))).toBe('Martes 10:00 – 11:15 · Jueves 10:00 – 11:15');
    expect(sinDuros(lineaHoras(TURNOS, ['dpf']))).toBe('Martes 20:00 – 21:00 · Viernes 18:30 – 19:30');
    expect(sinDuros(lineaHoras([], ['dpf']))).toBe('');
  });

  it('lineaHoras: días sueltos no se juntan con «a»', () => {
    const sueltos = prepararTurnos(
      [t('Lunes', '17:00', '18:00', 'Taekwondo A'), t('Miércoles', '17:00', '18:00', 'Taekwondo B'), t('Viernes', '18:00', '19:00', 'Taekwondo C')],
      0
    );
    expect(sinDuros(lineaHoras(sueltos, ['tkd']))).toBe('Lunes, miércoles y viernes · varios turnos, 17:00 – 19:00');
    expect(diasTexto(['Lunes', 'Miércoles', 'Viernes'])).toBe('los lunes, miércoles y viernes');
    expect(diasTexto(['Lunes', 'Martes', 'Miércoles'])).toBe('de lunes a miércoles');
  });

  it('tramos y frases calculadas', () => {
    expect(tramos(TURNOS, ['kick'])).toBe('lunes de 20:15 a 21:15 y miércoles de 20:00 a 21:00');
    expect(calcular('taekwondo-dias', TURNOS)).toBe('Taekwondo de lunes a jueves, con turnos desde las 17:00.');
    expect(calcular('dias-clases', TURNOS)).toBe(' Las clases son de lunes a viernes.');
    expect(calcular('pilates-unica-manana', TURNOS)).toBe('martes de 10:00 a 11:15 y jueves de 10:00 a 11:15');
    expect(calcular('tramos-defensa', TURNOS)).toBe('martes de 20:00 a 21:00 y viernes de 18:30 a 19:30');
  });

  it('sin turnos, o si Pilates deja de ser la única de mañana, no hay frase', () => {
    expect(calcular('taekwondo-dias', [])).toBeNull();
    expect(calcular('dias-clases', [])).toBeNull();
    expect(calcular('tramos-kickboxing', [])).toBeNull();
    const conOtraDeManana = prepararTurnos([...CRUDOS, t('Sábado', '10:00', '11:00', 'Kickboxing Sábado')], 0);
    expect(calcular('pilates-unica-manana', conOtraDeManana)).toBeNull();
  });
});

describe('SEO de las páginas de localidad', () => {
  let seo: SeoService;
  type Esquema = Record<string, unknown>;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    seo = TestBed.inject(SeoService);
  });

  it('title y description del boceto, dentro de los límites (60 y 155)', () => {
    expect(SEO_ROUTES.aljarafe.title).toBe("Taekwondo y kickboxing en el Aljarafe | Moi's Kim Do");
    expect(SEO_ROUTES.aljarafe.description).toBe(
      'Escuela en Umbrete (Aljarafe): taekwondo desde 4 años, kickboxing, pilates, defensa personal femenina y acondicionamiento físico. Primera clase gratis.'
    );
    expect(SEO_ROUTES.sevilla.title).toBe("Taekwondo y kickboxing cerca de Sevilla | Moi's Kim Do");
    expect(SEO_ROUTES.sevilla.description).toBe(
      'Taekwondo, kickboxing, pilates, defensa personal y acondicionamiento físico en Umbrete (Aljarafe), cerca de Sevilla. Sin permanencia. Primera clase gratis.'
    );
    for (const s of [SEO_ROUTES.aljarafe, SEO_ROUTES.sevilla]) {
      expect(s.title.length).toBeLessThanOrEqual(60);
      expect(s.description.length).toBeLessThanOrEqual(155);
    }
    // Canonical sin cambios.
    expect(SEO_ROUTES.aljarafe.canonical).toBe('https://moiskimdo.es/aljarafe');
    expect(SEO_ROUTES.sevilla.canonical).toBe('https://moiskimdo.es/sevilla');
  });

  for (const clave of ['aljarafe', 'sevilla'] as const) {
    it(`${clave}: WebPage sobre el único negocio (#club) y FAQPage = preguntas visibles, palabra por palabra`, () => {
      const esquemas = seo['getRouteSchemas'](`/${clave}`) as Esquema[];
      expect(esquemas.some((e) => /LocalBusiness|SportsActivityLocation/.test(String(e['@type'])))).toBeFalse();
      const pagina = esquemas.find((e) => e['@type'] === 'WebPage')!;
      expect(pagina['about']).toEqual({ '@id': 'https://moiskimdo.es/#club' });
      expect(pagina['url']).toBe(`https://moiskimdo.es/${clave}`);
      const faq = esquemas.find((e) => e['@type'] === 'FAQPage') as {
        mainEntity: Array<{ name: string; acceptedAnswer: { text: string } }>;
      };
      expect(faq.mainEntity.map((q) => ({ pregunta: q.name, respuesta: q.acceptedAnswer.text }))).toEqual(
        LOCALIDADES[clave].preguntas.map((p) => ({ pregunta: p.pregunta, respuesta: textoLlano(p.respuesta) }))
      );
    });

    it(`${clave}: migas Inicio › página`, () => {
      expect(seo['routeBreadcrumbs'][`/${clave}`]).toEqual([
        { name: 'Inicio', url: '/' },
        { name: clave === 'aljarafe' ? 'Aljarafe' : 'Sevilla', url: `/${clave}` },
      ]);
    });
  }

  it('las descripciones que enumeran las clases incluyen Acondicionamiento físico, dentro de 155', () => {
    for (const s of [SEO_ROUTES.home, SEO_ROUTES.aljarafe, SEO_ROUTES.sevilla, SEO_ROUTES.contacto, SEO_ROUTES.tarifas]) {
      expect(s.description).withContext(s.description).toMatch(/acondicionamiento f[ií]sico/);
      expect(s.description.length).withContext(s.description).toBeLessThanOrEqual(155);
    }
  });

  it('la FAQ de la home sobre las clases incluye acondicionamiento físico', () => {
    const esquemas = seo['getRouteSchemas']('/inicio') as Esquema[];
    const faq = esquemas.find((e) => e['@type'] === 'FAQPage') as {
      mainEntity: Array<{ name: string; acceptedAnswer: { text: string } }>;
    };
    const clases = faq.mainEntity.find((q) => q.name.startsWith('¿Qué clases'))!;
    expect(clases.acceptedAnswer.text).toBe(
      'Ofrecemos clases de taekwondo, kickboxing light, pilates balance, defensa personal femenina y acondicionamiento ' +
        'físico para niños, jóvenes y adultos de todos los niveles.'
    );
  });

  it('areaServed: Umbrete, Sevilla, Aljarafe, provincia, Andalucía con tilde y los pueblos confirmados', () => {
    const area = (seo['getAreaServed']() as Array<{ '@type': string; name: string }>).map((a) => `${a['@type']}:${a.name}`);
    expect(area).toEqual([
      'City:Umbrete',
      'City:Sevilla',
      'AdministrativeArea:Aljarafe',
      'AdministrativeArea:Provincia de Sevilla',
      'AdministrativeArea:Andalucía',
      'City:Bollullos de la Mitación',
      'City:Benacazón',
      'City:Espartinas',
      'City:Villanueva del Ariscal',
      'City:Sanlúcar la Mayor',
      'City:Olivares',
      'City:Huévar del Aljarafe',
      'City:Gines',
      'City:Bormujos',
      'City:Castilleja de la Cuesta',
      'City:Mairena del Aljarafe',
      'City:Carrión de los Céspedes',
      'City:Pilas',
    ]);
  });
});
