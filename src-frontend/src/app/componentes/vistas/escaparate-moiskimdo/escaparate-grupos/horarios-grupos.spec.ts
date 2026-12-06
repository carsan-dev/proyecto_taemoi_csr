import { TurnoPublico, conHorarioFijo, filaDelTurno, formatearHorario, horariosPorFila } from './horarios-grupos';

function t(dia: string, ini: string, fin: string, tipo: string, min: number | null = null, max: number | null = null): TurnoPublico {
  return { diaSemana: dia, horaInicio: ini, horaFin: fin, tipoGrupo: tipo, rangoEdadMin: min, rangoEdadMax: max };
}

describe('horarios-grupos', () => {
  describe('filaDelTurno', () => {
    it('descarta competición sin mirar mayúsculas ni acentos', () => {
      expect(filaDelTurno(t('Lunes', '17:00', '18:00', 'Taekwondo Competición', null, 10))).toBeNull();
      expect(filaDelTurno(t('Lunes', '17:00', '18:00', 'KICKBOXING COMPETICION'))).toBeNull();
    });
    it('reconoce kickboxing, pilates y defensa personal por subcadena', () => {
      expect(filaDelTurno(t('Lunes', '17:00', '18:00', 'Kickboxing Lunes'))).toBe('kick');
      expect(filaDelTurno(t('Martes', '17:00', '18:00', 'PILATES martes'))).toBe('pilates');
      expect(filaDelTurno(t('Martes', '17:00', '18:00', 'Defensa Personal Femenina Martes'))).toBe('dpf');
    });
    it('taekwondo: infantil con máximo <= 12, desde 13 con mínimo >= 13', () => {
      expect(filaDelTurno(t('Lunes', '17:00', '18:00', 'Taekwondo Primer Turno Lunes', 4, 12))).toBe('tkd-inf');
      expect(filaDelTurno(t('Lunes', '17:00', '18:00', 'TAEKWONDO', null, 9))).toBe('tkd-inf');
      expect(filaDelTurno(t('Lunes', '17:00', '18:00', 'Taekwondo', 13, 40))).toBe('tkd');
      expect(filaDelTurno(t('Lunes', '17:00', '18:00', 'Taekwondo', 13, null))).toBe('tkd');
    });
    it('taekwondo con rango vacío o mezclado no se asigna', () => {
      expect(filaDelTurno(t('Lunes', '17:00', '18:00', 'Taekwondo'))).toBeNull();
      expect(filaDelTurno(t('Lunes', '17:00', '18:00', 'Taekwondo', 8, 30))).toBeNull();
      expect(filaDelTurno(t('Lunes', '17:00', '18:00', 'Taekwondo', null, 13))).toBeNull();
    });
    it('reconoce acondicionamiento físico sin mirar mayúsculas ni acentos', () => {
      expect(filaDelTurno(t('Viernes', '19:00', '20:30', 'Acondicionamiento Físico'))).toBe('acondicionamiento');
      expect(filaDelTurno(t('Sábado', '10:00', '11:30', 'ACONDICIONAMIENTO FISICO SABADO'))).toBe('acondicionamiento');
    });
    it('un tipo desconocido no se asigna', () => {
      expect(filaDelTurno(t('Lunes', '17:00', '18:00', 'Yoga'))).toBeNull();
    });
  });

  describe('formatearHorario', () => {
    it('agrupa días con la misma franja y ordena por hora y día', () => {
      const r = formatearHorario([
        t('Jueves', '18:00', '19:00', 'x'),
        t('Miércoles', '17:00', '18:00', 'x'),
        t('Martes', '18:00', '19:00', 'x'),
        t('Lunes', '17:00:00', '18:00:00', 'x'),
      ]);
      expect(r?.texto).toBe('L y X 17:00–18:00 · M y J 18:00–19:00');
      expect(r?.etiqueta).toBe('Lunes y miércoles de 17:00 a 18:00; martes y jueves de 18:00 a 19:00');
    });
    it('usa comas y «y» con tres días y no repite turnos iguales', () => {
      const r = formatearHorario([
        t('Lunes', '17:00', '18:00', 'x'),
        t('Lunes', '17:00', '18:00', 'x'),
        t('Miércoles', '17:00', '18:00', 'x'),
        t('Viernes', '17:00', '18:00', 'x'),
      ]);
      expect(r?.texto).toBe('L, X y V 17:00–18:00');
    });
    it('ordena por el primer día de la franja y luego por hora', () => {
      const r = formatearHorario([t('Martes', '17:00', '18:00', 'x'), t('Lunes', '17:00', '19:00', 'x')]);
      expect(r?.texto).toBe('L 17:00–19:00 · M 17:00–18:00');
    });
    it('el viernes de tarde va antes que el sábado de mañana (acondicionamiento)', () => {
      const r = formatearHorario([t('Sábado', '10:00', '11:30', 'x'), t('Viernes', '19:00', '20:30', 'x')]);
      expect(r?.texto).toBe('V 19:00–20:30 · S 10:00–11:30');
      expect(r?.etiqueta).toBe('Viernes de 19:00 a 20:30; sábado de 10:00 a 11:30');
    });
    it('sin turnos válidos da null', () => {
      expect(formatearHorario([])).toBeNull();
      expect(formatearHorario([t('Funday', '17:00', '18:00', 'x'), t('Lunes', '', '', 'x')])).toBeNull();
    });
  });

  it('horariosPorFila reparte y deja null las filas vacías', () => {
    const r = horariosPorFila([
      t('Lunes', '17:00', '18:00', 'Taekwondo Primer Turno Lunes', 4, 12),
      t('Martes', '19:00', '20:00', 'Pilates Martes'),
      t('Lunes', '20:00', '21:00', 'Taekwondo Competición', 13, 30),
    ]);
    expect(r['tkd-inf']?.texto).toBe('L 17:00–18:00');
    expect(r.pilates?.texto).toBe('M 19:00–20:00');
    expect(r.tkd).toBeNull();
    expect(r.kick).toBeNull();
    expect(r.dpf).toBeNull();
  });

  describe('horario fijo de Acondicionamiento físico', () => {
    it('sin turnos suyos en el API, horariosPorFila publica viernes y sábado', () => {
      const r = horariosPorFila([t('Martes', '19:00', '20:00', 'Pilates Martes')]);
      expect(r.acondicionamiento?.texto).toBe('V 19:00–20:30 · S 10:00–11:30');
      expect(r.acondicionamiento?.etiqueta).toBe('Viernes de 19:00 a 20:30; sábado de 10:00 a 11:30');
    });
    it('si el API ya trae un turno suyo, manda el API y no se añade el fijo', () => {
      const api = [t('Lunes', '18:00', '19:00', 'Acondicionamiento físico')];
      expect(conHorarioFijo(api)).toEqual(api);
      expect(horariosPorFila(api).acondicionamiento?.texto).toBe('L 18:00–19:00');
    });
    it('sin ningún turno en el API, tampoco se añade (sigue «no hay clases publicadas»)', () => {
      expect(conHorarioFijo([])).toEqual([]);
    });
    it('los turnos fijos van marcados y en un solo grupo', () => {
      const fijos = conHorarioFijo([t('Martes', '19:00', '20:00', 'Pilates Martes')]).slice(1);
      expect(fijos.length).toBe(2);
      expect(fijos.every((f) => f.fijo === true && f.grupoId === fijos[0].grupoId)).toBeTrue();
    });
  });
});
