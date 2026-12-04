import {
  TurnoApi,
  deporteDelTurno,
  deporteParaQuien,
  deportesDeParametro,
  diasDeLaSemana,
  estadoPlaza,
  filasPorHora,
  prepararTurnos,
} from './turnos-horario';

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
