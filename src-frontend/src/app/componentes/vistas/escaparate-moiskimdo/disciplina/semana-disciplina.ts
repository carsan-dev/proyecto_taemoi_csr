import { ClaveDeporte, Deporte, deporte } from '../deportes/deportes';
import { TurnoHorario } from '../horarios/turnos-horario';

export interface DiaConTurnos {
  readonly dia: string;
  readonly turnos: readonly TurnoHorario[];
}

/** Los días y horas de un deporte; `deporte` es `null` cuando los turnos van juntos, sin separar por fila. */
export interface SemanaDeporte {
  readonly deporte: Deporte | null;
  readonly dias: readonly DiaConTurnos[];
}

export function porDia(turnos: readonly TurnoHorario[]): DiaConTurnos[] {
  const dias: DiaConTurnos[] = [];
  for (const t of turnos) {
    const ultimo = dias.at(-1);
    if (ultimo?.dia === t.dia) {
      (ultimo.turnos as TurnoHorario[]).push(t);
    } else {
      dias.push({ dia: t.dia, turnos: [t] });
    }
  }
  return dias;
}

/**
 * «Cuándo» de una página de disciplina: los turnos de sus deportes (ya preparados con `prepararTurnos`, sin
 * competición y en orden de día y hora), agrupados por día.
 *
 * Con varias filas (Taekwondo infantil y Taekwondo), solo se separan si el rango de edad de cada grupo lo confirma:
 * hay turnos de todas las filas y ninguno es dudoso (`edadClara`). Si no, se listan todos juntos, sin separar. Nunca se
 * miran las edades de los alumnos.
 */
export function semanaDeDisciplina(turnos: readonly TurnoHorario[], claves: readonly ClaveDeporte[]): SemanaDeporte[] {
  const suyos = turnos.filter((t) => claves.includes(t.clave));
  if (!suyos.length) return [];
  const separar =
    claves.length > 1 && claves.every((c) => suyos.some((t) => t.clave === c)) && suyos.every((t) => t.edadClara);
  if (!separar) return [{ deporte: null, dias: porDia(suyos) }];
  return claves.map((c) => ({ deporte: deporte(c), dias: porDia(suyos.filter((t) => t.clave === c)) }));
}
