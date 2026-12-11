import { Turno } from '../../../../interfaces/turno';
import { deporteDeTurno, otrasClasesPorDeporte, proximaClase, textoCuandoClase } from './proxima-clase';

const TKD_INF = 'Taekwondo infantil (5 a 10 años)';
const turno = (id: number, diaSemana: string, horaInicio: string, horaFin: string, tipoGrupo: string, grupoNombre: string): Turno => ({
  id,
  diaSemana,
  horaInicio,
  horaFin,
  tipoGrupo,
  grupoId: id * 10,
  grupoNombre,
});

/** Las clases de Lucía en el boceto 2: taekwondo lunes y miércoles, kickboxing el martes. */
const LUCIA: Turno[] = [
  turno(1, 'Lunes', '17:00:00', '18:00:00', 'Taekwondo', TKD_INF),
  turno(2, 'Martes', '20:00', '21:00', 'Kickboxing', 'Kickboxing Light'),
  turno(3, 'Miércoles', '17:00', '18:00', 'Taekwondo', TKD_INF),
];

/** Hora local del navegador, como la vista vieja. Lunes 11/01/2027. */
const lunes = (h: number, m = 0) => new Date(2027, 0, 11, h, m);

describe('Área de Moiskimdo · próxima clase', () => {
  it('la siguiente desde ahora: hoy a las 17:00', () => {
    const ahora = lunes(10);
    const p = proximaClase(LUCIA, ahora)!;
    expect(p.turno.id).toBe(1);
    expect(p.enCurso).toBeFalse();
    expect(p.deporte).toBe('TAEKWONDO');
    expect(textoCuandoClase(p, ahora)).toBe('Hoy, a las 17:00');
  });

  it('«Mañana, martes, a las 20:00» y la de otro deporte con el día', () => {
    const ahora = lunes(19);
    const p = proximaClase(LUCIA, ahora)!;
    expect(textoCuandoClase(p, ahora)).toBe('Mañana, martes, a las 20:00');
    const otras = otrasClasesPorDeporte(LUCIA, ahora);
    expect(otras.map((o) => o.turno.id)).toEqual([3]);
    expect(textoCuandoClase(otras[0], ahora)).toBe('Miércoles, a las 17:00');
    expect(textoCuandoClase(otras[0], ahora, true)).toBe('miércoles, a las 17:00');
  });

  it('otras clases: solo la próxima de cada OTRO deporte', () => {
    const ahora = lunes(10);
    const otras = otrasClasesPorDeporte(LUCIA, ahora);
    expect(otras.map((o) => [o.turno.id, o.deporte])).toEqual([[2, 'KICKBOXING']]);
    expect(textoCuandoClase(otras[0], ahora, true)).toBe('mañana, martes, a las 20:00');
  });

  it('una clase en curso va primero (como la vista vieja)', () => {
    const ahora = lunes(17, 30);
    const p = proximaClase(LUCIA, ahora)!;
    expect(p.turno.id).toBe(1);
    expect(p.enCurso).toBeTrue();
    expect(textoCuandoClase(p, ahora)).toBe('Hoy, a las 17:00');
  });

  it('pasada la última de la semana, vuelve a la primera de la semana siguiente', () => {
    const ahora = new Date(2027, 0, 13, 19, 0); // miércoles tras la clase
    const p = proximaClase(LUCIA, ahora)!;
    expect(p.turno.id).toBe(1);
    expect(p.inicio.getDate()).toBe(18);
    expect(textoCuandoClase(p, ahora)).toBe('Lunes, a las 17:00');
  });

  it('sin turnos (o con turnos rotos) no hay próxima clase', () => {
    expect(proximaClase([], lunes(10))).toBeNull();
    expect(proximaClase(null, lunes(10))).toBeNull();
    expect(proximaClase([turno(9, 'Funday', '10:00', '11:00', 'Taekwondo', 'x')], lunes(10))).toBeNull();
  });

  it('deporte del turno por su tipo; competición es taekwondo', () => {
    expect(deporteDeTurno('Taekwondo')).toBe('TAEKWONDO');
    expect(deporteDeTurno('Taekwondo Competición')).toBe('TAEKWONDO');
    expect(deporteDeTurno('Competición')).toBe('TAEKWONDO');
    expect(deporteDeTurno('Kickboxing')).toBe('KICKBOXING');
    expect(deporteDeTurno('Kickboxing Competición')).toBe('KICKBOXING');
    expect(deporteDeTurno('Pilates')).toBe('PILATES');
    expect(deporteDeTurno('Defensa Personal Femenina')).toBe('DEFENSA_PERSONAL_FEMENINA');
    expect(deporteDeTurno('Yoga')).toBeNull();
  });
});
