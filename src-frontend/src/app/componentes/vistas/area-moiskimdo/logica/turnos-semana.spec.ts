import { Turno } from '../../../../interfaces/turno';
import { semanaDeClases } from './turnos-semana';

const TKD_INF = 'Taekwondo infantil (5 a 10 años)';
const turno = (id: number, diaSemana: string, horaInicio: string, horaFin: string, tipoGrupo: string, grupoNombre?: string | null): Turno => ({
  id,
  diaSemana,
  horaInicio,
  horaFin,
  tipoGrupo,
  grupoNombre,
});

const HUGO: Turno[] = [
  turno(3, 'Miércoles', '17:00:00', '18:00:00', 'Taekwondo', TKD_INF),
  turno(1, 'Lunes', '17:00:00', '18:00:00', 'Taekwondo', TKD_INF),
];

/** «Ahora» del boceto 2: lunes 11/01/2027 a las 10:00 y martes 12/01 a las 15:00. */
const LUNES_10 = new Date(2027, 0, 11, 10, 0);
const MARTES_15 = new Date(2027, 0, 12, 15, 0);

describe('Área de Moiskimdo · clases de la semana', () => {
  it('un día por día con clase, de lunes a domingo, con hora, deporte y grupo', () => {
    const semana = semanaDeClases(HUGO, LUNES_10);
    expect(semana.map((d) => d.nombre)).toEqual(['Lunes', 'Miércoles']);
    expect(semana[0].clases[0]).toEqual(
      jasmine.objectContaining({ inicio: '17:00', fin: '18:00', deporte: 'TAEKWONDO', grupo: TKD_INF })
    );
  });

  it('estado «nino» (lunes 10:00): la de hoy a las 17:00 lleva «Hoy»', () => {
    const semana = semanaDeClases(HUGO, LUNES_10);
    expect(semana[0].clases[0].marca).toBe('Hoy');
    expect(semana[1].clases[0].marca).toBeNull();
  });

  it('estado «hoy» (martes 15:00): la del miércoles lleva «Próxima»', () => {
    const semana = semanaDeClases(HUGO, MARTES_15);
    expect(semana[0].clases[0].marca).toBeNull();
    expect(semana[1].clases[0].marca).toBe('Próxima');
  });

  it('mezcla deportes en el mismo día, ordenados por hora, y el domingo va al final', () => {
    const semana = semanaDeClases(
      [
        turno(5, 'Domingo', '10:00', '11:00', 'Pilates', 'Pilates Balance (mañanas)'),
        turno(2, 'Lunes', '20:00', '21:00', 'Kickboxing', 'Kickboxing Light'),
        turno(1, 'Lunes', '17:00', '18:00', 'Taekwondo', TKD_INF),
      ],
      LUNES_10
    );
    expect(semana.map((d) => d.nombre)).toEqual(['Lunes', 'Domingo']);
    expect(semana[0].clases.map((c) => c.deporte)).toEqual(['TAEKWONDO', 'KICKBOXING']);
  });

  it('sin nombre de grupo, grupo null; sin turnos, semana vacía', () => {
    const semana = semanaDeClases([turno(1, 'Lunes', '17:00', '18:00', 'Taekwondo', null)], LUNES_10);
    expect(semana[0].clases[0].grupo).toBeNull();
    expect(semanaDeClases([], LUNES_10)).toEqual([]);
    expect(semanaDeClases(null, LUNES_10)).toEqual([]);
  });
});
