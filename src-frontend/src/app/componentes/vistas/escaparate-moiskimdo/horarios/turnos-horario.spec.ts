import {
  GrupoHorario,
  TurnoApi,
  agruparPorGrupo,
  deporteDelTurno,
  deporteParaQuien,
  deportesDeParametro,
  diasDeLaSemana,
  estadoPlaza,
  filasPorHora,
  prepararTurnos,
} from './turnos-horario';
import { conHorarioFijo } from '../escaparate-grupos/horarios-grupos';

const turno = (extra: Partial<TurnoApi>): TurnoApi => ({
  id: 1,
  diaSemana: 'Lunes',
  horaInicio: '17:00',
  horaFin: '18:00',
  tipoGrupo: 'Taekwondo Primer Turno Lunes',
  rangoEdadMin: null,
  rangoEdadMax: null,
  ocupacionEfectiva: 10,
  aforoEfectivo: 36,
  completo: false,
  ...extra,
});

describe('turnos-horario (página de horarios)', () => {
  describe('reparto del taekwondo SOLO por el rango de edad del grupo (decisión W-I)', () => {
    it('edad máxima del grupo ≤ 12: Taekwondo infantil', () => {
      expect(deporteDelTurno(turno({ rangoEdadMin: 4, rangoEdadMax: 12 }))).toBe('tkd-inf');
      expect(deporteDelTurno(turno({ rangoEdadMin: null, rangoEdadMax: 9 }))).toBe('tkd-inf');
    });

    it('edad mínima del grupo ≥ 13: Taekwondo', () => {
      expect(deporteDelTurno(turno({ rangoEdadMin: 13, rangoEdadMax: 99 }))).toBe('tkd');
      expect(deporteDelTurno(turno({ rangoEdadMin: 18, rangoEdadMax: null }))).toBe('tkd');
    });

    it('sin rango: Taekwondo (sin etiqueta infantil), aunque las edades de los alumnos sean de niños', () => {
      const sinRango = { ...turno({}), edadMinAlumnos: 5, edadMaxAlumnos: 9 } as TurnoApi;
      expect(deporteDelTurno(sinRango)).toBe('tkd');
      const [preparado] = prepararTurnos([sinRango], 36);
      expect(preparado.clave).toBe('tkd');
      expect(preparado.edadClara).withContext('no confirma «desde 13 años»').toBeFalse();
    });

    it('el Taekwondo sin rango sale con «Para mí» y con «Para mi hijo o hija»', () => {
      expect(deporteParaQuien('tkd', 'yo')).toBeTrue();
      expect(deporteParaQuien('tkd', 'peque')).toBeTrue();
      expect(deporteParaQuien('tkd-inf', 'yo')).toBeFalse();
      expect(deporteParaQuien('tkd-inf', 'peque')).toBeTrue();
      expect(deporteParaQuien('pilates', 'peque')).toBeFalse();
      expect(deporteParaQuien('kick', 'peque')).toBeTrue();
      expect(deporteParaQuien('dpf', 'todas')).toBeTrue();
    });

    it('rango mixto (empieza antes de los 13 y acaba después): Taekwondo, sin confirmar la edad', () => {
      const [t] = prepararTurnos([turno({ rangoEdadMin: 10, rangoEdadMax: 15 })], 36);
      expect(t.clave).toBe('tkd');
      expect(t.edadClara).toBeFalse();
      expect(prepararTurnos([turno({ rangoEdadMin: 13, rangoEdadMax: 60 })], 36)[0].edadClara).toBeTrue();
    });
  });

  it('el resto de deportes por el nombre del grupo; la competición no se publica', () => {
    expect(deporteDelTurno(turno({ tipoGrupo: 'Kickboxing Lunes' }))).toBe('kick');
    expect(deporteDelTurno(turno({ tipoGrupo: 'Pilates Martes' }))).toBe('pilates');
    expect(deporteDelTurno(turno({ tipoGrupo: 'Defensa Personal Femenina Viernes' }))).toBe('dpf');
    expect(deporteDelTurno(turno({ tipoGrupo: 'Taekwondo Competición' }))).toBeNull();
    expect(prepararTurnos([turno({ tipoGrupo: 'Taekwondo Competicion', rangoEdadMax: 10 })], 36)).toEqual([]);
  });

  describe('Acondicionamiento físico', () => {
    it('se reconoce por el nombre del grupo y no cae en Taekwondo (el caso por defecto)', () => {
      expect(deporteDelTurno(turno({ tipoGrupo: 'Acondicionamiento' }))).toBe('acondicionamiento');
      expect(deporteDelTurno(turno({ tipoGrupo: 'Acondicionamiento Físico Viernes' }))).toBe('acondicionamiento');
      expect(deporteDelTurno(turno({ tipoGrupo: 'ACONDICIONAMIENTO FISICO', rangoEdadMax: 10 }))).toBe('acondicionamiento');
    });

    it('cabe con «Para mí» y con «Para mi hijo o hija» (desde 12 años)', () => {
      expect(deporteParaQuien('acondicionamiento', 'yo')).toBeTrue();
      expect(deporteParaQuien('acondicionamiento', 'peque')).toBeTrue();
    });

    it('el parámetro ?deporte=acondicionamiento marca solo su fila', () => {
      expect(deportesDeParametro('acondicionamiento')).toEqual(['acondicionamiento']);
    });

    it('con su grupo en el API, sale con plazas como cualquier otro', () => {
      const [t] = prepararTurnos([turno({ tipoGrupo: 'Acondicionamiento físico', diaSemana: 'Viernes' })], 36);
      expect(t.clave).toBe('acondicionamiento');
      expect(t.sinPlazas).toBeFalse();
    });

    it('el horario fijo: un solo grupo, viernes y sábado, sin plazas, y abre la columna del sábado', () => {
      const lista = prepararTurnos(conHorarioFijo([turno({ tipoGrupo: 'Pilates Martes', diaSemana: 'Martes' })]), 36);
      const suyos = lista.filter((t) => t.clave === 'acondicionamiento');
      expect(suyos.map((t) => [t.dia, t.inicio, t.fin])).toEqual([
        ['Viernes', '19:00', '20:30'],
        ['Sábado', '10:00', '11:30'],
      ]);
      expect(suyos.every((t) => t.sinPlazas)).toBeTrue();
      const [grupo] = agruparPorGrupo(suyos);
      expect(grupo.sinPlazas).toBeTrue();
      expect(grupo.lineas.map((l) => [l.dias, l.y])).toEqual([
        ['Viernes', false],
        ['sábado', true],
      ]);
      expect(diasDeLaSemana(conHorarioFijo([turno({ tipoGrupo: 'Pilates Martes' })]))).toContain('Sábado');
    });
  });

  describe('días de la semana (la competición no cuenta)', () => {
    it('un turno de competición en sábado no crea la columna del sábado', () => {
      const lista = prepararTurnos(
        [turno({}), turno({ id: 2, diaSemana: 'Sábado', tipoGrupo: 'Taekwondo Competición' })],
        36
      );
      expect(lista.map((t) => t.dia)).toEqual(['Lunes']);
      expect(diasDeLaSemana([turno({})])).not.toContain('Sábado');
    });

    it('un turno normal en sábado sí la crea', () => {
      const lista = prepararTurnos([turno({}), turno({ id: 2, diaSemana: 'Sábado', tipoGrupo: 'Pilates Sábado' })], 36);
      expect(lista.map((t) => t.dia)).toEqual(['Lunes', 'Sábado']);
    });
  });

  describe('plazas (misma regla que la página de siempre)', () => {
    it('completo solo si el API lo dice', () => {
      expect(estadoPlaza(turno({ completo: true, ocupacionEfectiva: 3 }), 36)).toBe('lleno');
      expect(estadoPlaza(turno({ ocupacionEfectiva: 36 }), 36)).toBe('libre');
    });

    it('pocas desde el 80 % del aforo del turno; si no llega el aforo, el límite común', () => {
      expect(estadoPlaza(turno({ ocupacionEfectiva: 8, aforoEfectivo: 10 }), 36)).toBe('pocas');
      expect(estadoPlaza(turno({ ocupacionEfectiva: 7, aforoEfectivo: 10 }), 36)).toBe('libre');
      expect(estadoPlaza(turno({ ocupacionEfectiva: 29, aforoEfectivo: null }), 36)).toBe('pocas');
      expect(estadoPlaza(turno({ ocupacionEfectiva: 28, aforoEfectivo: null }), 36)).toBe('libre');
    });

    it('el turno preparado lleva ocupación y aforo', () => {
      const [t] = prepararTurnos([turno({ ocupacionEfectiva: 14, aforoEfectivo: null })], 30);
      expect([t.ocupacion, t.aforo]).toEqual([14, 30]);
    });

    it('con las plazas ocultas no hay «pocas» ni cifra, pero «lleno» sí', () => {
      const oculto = { mostrarPlazas: false, ocupacionEfectiva: null, aforoEfectivo: null };
      expect(estadoPlaza(turno({ ...oculto }), 36)).toBe('libre');
      expect(estadoPlaza(turno({ ...oculto, completo: true }), 36)).toBe('lleno');
      const [t] = prepararTurnos([turno({ ...oculto, completo: true })], 36);
      expect([t.mostrarPlazas, t.estado]).toEqual([false, 'lleno']);
    });

    it('sin el campo (API antigua) o con true, las plazas se enseñan', () => {
      expect(prepararTurnos([turno({})], 36)[0].mostrarPlazas).toBeTrue();
      expect(prepararTurnos([turno({ mostrarPlazas: true })], 36)[0].mostrarPlazas).toBeTrue();
      expect(agruparPorGrupo(prepararTurnos([turno({ grupoId: 1, mostrarPlazas: false })], 36))[0].mostrarPlazas).toBeFalse();
    });
  });

  it('ordena por día y hora y normaliza días y horas', () => {
    const lista = prepararTurnos(
      [
        turno({ id: 1, diaSemana: 'MIÉRCOLES', horaInicio: '9:00:00', horaFin: '10:00:00' }),
        turno({ id: 2, diaSemana: 'lunes', horaInicio: '18:00', horaFin: '19:00' }),
        turno({ id: 3, diaSemana: 'Lunes', horaInicio: '17:00', horaFin: '18:00' }),
        turno({ id: 4, diaSemana: null }),
      ],
      36
    );
    expect(lista.map((t) => [t.id, t.dia, t.inicio, t.fin])).toEqual([
      [3, 'Lunes', '17:00', '18:00'],
      [2, 'Lunes', '18:00', '19:00'],
      [1, 'Miércoles', '09:00', '10:00'],
    ]);
  });

  it('lunes a viernes siempre; el sábado solo si hay clases ese día', () => {
    expect(diasDeLaSemana([])).toEqual(['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes']);
    expect(diasDeLaSemana([turno({ diaSemana: 'Sabado' })]).slice(5)).toEqual(['Sábado']);
  });

  it('filas de escritorio: una por hora de inicio y dos si un día tiene dos clases a la misma hora', () => {
    const lista = prepararTurnos(
      [
        turno({ id: 1, diaSemana: 'Lunes', horaInicio: '17:00' }),
        turno({ id: 2, diaSemana: 'Lunes', horaInicio: '17:00', tipoGrupo: 'Kickboxing' }),
        turno({ id: 3, diaSemana: 'Martes', horaInicio: '17:00' }),
        turno({ id: 4, diaSemana: 'Martes', horaInicio: '18:00' }),
      ],
      36
    );
    const filas = filasPorHora(lista, diasDeLaSemana([]));
    const fila = (id: number) => filas.get(lista.find((t) => t.id === id)!);
    expect([fila(1), fila(2), fila(3), fila(4)]).toEqual([2, 3, 2, 4]);
  });
});

describe('agruparPorGrupo (vista «Por clase»: una fila por grupo)', () => {
  const lineas = (g: GrupoHorario) => g.lineas.map((l) => [l.y ? 'y' : '', l.dias, l.inicio, l.fin].join(' ').trim());

  it('un grupo normal: los dos días en una fila con su hora', () => {
    const grupos = agruparPorGrupo(
      prepararTurnos(
        [
          turno({ id: 10, diaSemana: 'Miércoles', grupoId: 1 }),
          turno({ id: 1, diaSemana: 'Lunes', grupoId: 1 }),
        ],
        36
      )
    );
    expect(grupos.length).toBe(1);
    expect(lineas(grupos[0])).toEqual(['Lunes y miércoles 17:00 18:00']);
    expect(grupos[0].clave).toBe('tkd');
    expect(grupos[0].estado).toBe('libre');
    expect(grupos[0].turnoEspera).toBeNull();
  });

  it('tres días: «Lunes, miércoles y viernes»', () => {
    const grupos = agruparPorGrupo(
      prepararTurnos(
        ['Viernes', 'Lunes', 'Miércoles'].map((d, i) => turno({ id: i + 1, diaSemana: d, grupoId: 3 })),
        36
      )
    );
    expect(lineas(grupos[0])).toEqual(['Lunes, miércoles y viernes 17:00 18:00']);
  });

  it('horas distintas según el día: una línea por horario, con «y» delante del segundo día', () => {
    const grupos = agruparPorGrupo(
      prepararTurnos(
        [
          turno({ id: 3, diaSemana: 'Lunes', horaInicio: '19:00', horaFin: '20:00', grupoId: 3 }),
          turno({ id: 12, diaSemana: 'Miércoles', horaInicio: '19:00', horaFin: '20:30', grupoId: 3 }),
          turno({ id: 4, diaSemana: 'Lunes', horaInicio: '20:15', horaFin: '21:15', tipoGrupo: 'Kickboxing Lunes', grupoId: 9 }),
          turno({ id: 13, diaSemana: 'Miércoles', horaInicio: '20:00', horaFin: '21:00', tipoGrupo: 'Kickboxing Miércoles', grupoId: 9 }),
        ],
        36
      )
    );
    expect(grupos.map(lineas)).toEqual([
      ['Lunes 19:00 20:00', 'y miércoles 19:00 20:30'],
      ['Lunes 20:15 21:15', 'y miércoles 20:00 21:00'],
    ]);
  });

  it('turnos sin grupoId: cada uno en su propia fila, nunca mezclados', () => {
    const grupos = agruparPorGrupo(
      prepararTurnos(
        [
          turno({ id: 1, diaSemana: 'Lunes', grupoId: null }),
          turno({ id: 2, diaSemana: 'Miércoles' }),
          turno({ id: null, diaSemana: 'Viernes', grupoId: null }),
          turno({ id: null, diaSemana: 'Viernes', horaInicio: '18:00', horaFin: '19:00', grupoId: null }),
        ],
        36
      )
    );
    expect(grupos.map(lineas)).toEqual([
      ['Lunes 17:00 18:00'],
      ['Miércoles 17:00 18:00'],
      ['Viernes 17:00 18:00'],
      ['Viernes 18:00 19:00'],
    ]);
  });

  it('ocupación dispar: manda el peor estado; la lista de espera apunta al turno completo', () => {
    const pocas = agruparPorGrupo(
      prepararTurnos(
        [
          turno({ id: 1, diaSemana: 'Lunes', grupoId: 5, ocupacionEfectiva: 10 }),
          turno({ id: 2, diaSemana: 'Miércoles', grupoId: 5, ocupacionEfectiva: 30 }),
        ],
        36
      )
    );
    expect(pocas[0].estado).toBe('pocas');
    expect([pocas[0].ocupacion, pocas[0].aforo]).withContext('la cifra, la del peor estado').toEqual([30, 36]);
    expect(pocas[0].turnoEspera).toBeNull();

    const lleno = agruparPorGrupo(
      prepararTurnos(
        [
          turno({ id: 1, diaSemana: 'Lunes', grupoId: 5, ocupacionEfectiva: 30 }),
          turno({ id: 2, diaSemana: 'Miércoles', grupoId: 5, completo: true, ocupacionEfectiva: 36 }),
        ],
        36
      )
    );
    expect(lleno[0].estado).toBe('lleno');
    expect([lleno[0].ocupacion, lleno[0].aforo]).toEqual([36, 36]);
    expect(lleno[0].turnoEspera?.id).toBe(2);
  });

  it('mismo estado y ocupaciones distintas: la cifra es la de la ocupación más alta', () => {
    const grupos = agruparPorGrupo(
      prepararTurnos(
        [
          turno({ id: 1, diaSemana: 'Lunes', grupoId: 5, ocupacionEfectiva: 28 }),
          turno({ id: 2, diaSemana: 'Miércoles', grupoId: 5, ocupacionEfectiva: 33 }),
          turno({ id: 3, diaSemana: 'Viernes', grupoId: 5, ocupacionEfectiva: 30 }),
        ],
        36
      )
    );
    expect(grupos[0].estado).toBe('pocas');
    expect(grupos[0].ocupacion).toBe(33);
  });

  it('dos grupos del mismo deporte con los mismos días y horas: llevan su nombre; sin empate, no', () => {
    const empate = agruparPorGrupo(
      prepararTurnos(
        [
          turno({ id: 1, diaSemana: 'Lunes', grupoId: 1, tipoGrupo: 'Taekwondo Grupo A' }),
          turno({ id: 2, diaSemana: 'Lunes', grupoId: 2, tipoGrupo: 'Taekwondo Grupo B' }),
        ],
        36
      )
    );
    expect(empate.map((g) => g.nombre)).toEqual(['Taekwondo Grupo A', 'Taekwondo Grupo B']);

    const sinEmpate = agruparPorGrupo(
      prepararTurnos(
        [
          turno({ id: 1, diaSemana: 'Lunes', grupoId: 1, tipoGrupo: 'Taekwondo Grupo A' }),
          turno({ id: 2, diaSemana: 'Lunes', grupoId: 2, horaInicio: '18:00', horaFin: '19:00', tipoGrupo: 'Taekwondo Grupo B' }),
        ],
        36
      )
    );
    expect(sinEmpate.map((g) => g.nombre)).toEqual([null, null]);
  });

  it('la competición queda fuera aunque comparta grupo', () => {
    const grupos = agruparPorGrupo(
      prepararTurnos(
        [
          turno({ id: 1, diaSemana: 'Martes', grupoId: 4 }),
          turno({ id: 18, diaSemana: 'Jueves', horaInicio: '20:00', horaFin: '21:30', tipoGrupo: 'Taekwondo Competición', grupoId: 7 }),
        ],
        36
      )
    );
    expect(grupos.map(lineas)).toEqual([['Martes 17:00 18:00']]);
  });

  it('orden: por el primer día de la semana del grupo y luego por la hora de inicio', () => {
    const grupos = agruparPorGrupo(
      prepararTurnos(
        [
          turno({ id: 1, diaSemana: 'Martes', horaInicio: '17:00', horaFin: '18:00', grupoId: 4 }),
          turno({ id: 2, diaSemana: 'Jueves', horaInicio: '17:00', horaFin: '18:00', grupoId: 4 }),
          turno({ id: 3, diaSemana: 'Lunes', horaInicio: '19:00', horaFin: '20:00', grupoId: 3 }),
          turno({ id: 4, diaSemana: 'Miércoles', horaInicio: '19:00', horaFin: '20:00', grupoId: 3 }),
          turno({ id: 5, diaSemana: 'Lunes', horaInicio: '17:00', horaFin: '18:00', grupoId: 1 }),
          turno({ id: 6, diaSemana: 'Miércoles', horaInicio: '17:00', horaFin: '18:00', grupoId: 1 }),
        ],
        36
      )
    );
    expect(grupos.map((g) => g.lineas[0].dias + ' ' + g.lineas[0].inicio)).toEqual([
      'Lunes y miércoles 17:00',
      'Lunes y miércoles 19:00',
      'Martes y jueves 17:00',
    ]);
  });
});

describe('deportesDeParametro (?deporte= de Horarios)', () => {
  it('marca el deporte de cada etiqueta; taekwondo, sus dos filas', () => {
    expect(deportesDeParametro('kickboxing')).toEqual(['kick']);
    expect(deportesDeParametro('pilates')).toEqual(['pilates']);
    expect(deportesDeParametro('defensa')).toEqual(['dpf']);
    expect(deportesDeParametro('taekwondo')).toEqual(['tkd-inf', 'tkd']);
  });

  it('un valor desconocido o vacío no marca nada', () => {
    expect(deportesDeParametro('karate')).toEqual([]);
    expect(deportesDeParametro('')).toEqual([]);
    expect(deportesDeParametro(null)).toEqual([]);
  });
});
