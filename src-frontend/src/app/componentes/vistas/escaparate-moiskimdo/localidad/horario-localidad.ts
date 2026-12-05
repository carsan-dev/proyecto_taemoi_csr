import { ClaveDeporte } from '../deportes/deportes';
import { TurnoHorario } from '../horarios/turnos-horario';

/** Orden de la semana para saber si unos días van seguidos. */
const SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** Una clase de mañana empieza antes de esta hora. */
const TARDE_DESDE = '14:00';

interface DiaTurnos {
  readonly dia: string;
  readonly turnos: readonly TurnoHorario[];
}

/** Turnos de esos deportes (ya preparados con `prepararTurnos`: sin competición y en orden), agrupados por día. */
function porDia(turnos: readonly TurnoHorario[], claves: readonly ClaveDeporte[]): DiaTurnos[] {
  const dias: { dia: string; turnos: TurnoHorario[] }[] = [];
  for (const t of turnos) {
    if (!claves.includes(t.clave)) continue;
    const ultimo = dias.at(-1);
    if (ultimo?.dia === t.dia) ultimo.turnos.push(t);
    else dias.push({ dia: t.dia, turnos: [t] });
  }
  return dias;
}

function seguidos(dias: readonly string[]): boolean {
  const i = dias.map((d) => SEMANA.indexOf(d));
  return i.every((n, k) => n >= 0 && (k === 0 || n === i[k - 1] + 1));
}

/** «a, b y c». */
function lista(partes: readonly string[]): string {
  return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}` : (partes[0] ?? '');
}

/** «de lunes a jueves» (seguidos, tres o más), «los lunes y miércoles» o «los martes»; vacío sin días. */
export function diasTexto(dias: readonly string[]): string {
  const minus = dias.map((d) => d.toLowerCase());
  if (!minus.length) return '';
  if (minus.length > 2 && seguidos(dias)) return `de ${minus[0]} a ${minus.at(-1)}`;
  return `los ${lista(minus)}`;
}

/** «17:00 – 18:00», sin cortarse al final de línea: espacios duros y, tras la raya, un unidor de palabras (U+2060). */
function rango(inicio: string, fin: string): string {
  return `${inicio}\u00a0–\u2060\u00a0${fin}`;
}

/**
 * Línea de horas de la banda de una clase, con el formato de Horarios («17:00 – 18:00»). Tres días o más:
 * «Lunes a jueves · varios turnos, 17:00 – 20:30» (del primer inicio al último fin); si no, cada día con sus horas:
 * «Martes 10:00 – 11:15 · Jueves 10:00 – 11:15». Vacía si la clase no tiene turnos.
 */
export function lineaHoras(turnos: readonly TurnoHorario[], claves: readonly ClaveDeporte[]): string {
  const dias = porDia(turnos, claves);
  if (!dias.length) return '';
  if (dias.length > 2) {
    const todos = dias.flatMap((d) => d.turnos);
    const ini = todos.map((t) => t.inicio).sort()[0];
    const fin = todos.map((t) => t.fin).sort().at(-1);
    const nombres = dias.map((d) => d.dia);
    const cuando = seguidos(nombres)
      ? `${nombres[0]} a ${nombres.at(-1)!.toLowerCase()}`
      : lista(nombres.map((d, i) => (i ? d.toLowerCase() : d)));
    return `${cuando} · varios turnos, ${rango(ini, fin!)}`;
  }
  return dias.map((d) => `${d.dia} ${d.turnos.map((t) => rango(t.inicio, t.fin)).join(', ')}`).join(' · ');
}

/** «martes de 10:00 a 11:15 y jueves de 10:00 a 11:15»; vacío si la clase no tiene turnos. */
export function tramos(turnos: readonly TurnoHorario[], claves: readonly ClaveDeporte[]): string {
  return lista(
    porDia(turnos, claves).flatMap((d) => d.turnos.map((t) => `${d.dia.toLowerCase()} de ${t.inicio} a ${t.fin}`))
  );
}

/**
 * Datos de horario que algunas frases de la página calculan con los turnos del API (nunca texto fijo que se
 * desalinee). Si no se pueden calcular (cargando, error o sin turnos), la frase no se pinta.
 */
export type Calculo =
  /** «Taekwondo de lunes a jueves, con turnos desde las 17:00.» */
  | 'taekwondo-dias'
  /** « Las clases son de lunes a viernes.» (con su espacio delante). */
  | 'dias-clases'
  /** Los tramos de Pilates Balance, solo si es la única clase de mañana. */
  | 'pilates-unica-manana'
  | 'tramos-kickboxing'
  | 'tramos-defensa';

export function calcular(calculo: Calculo, turnos: readonly TurnoHorario[]): string | null {
  const conTexto = (texto: string) => texto || null;
  switch (calculo) {
    case 'taekwondo-dias': {
      const dias = porDia(turnos, ['tkd-inf', 'tkd']);
      if (!dias.length) return null;
      const desde = dias.flatMap((d) => d.turnos.map((t) => t.inicio)).sort()[0];
      return `Taekwondo ${diasTexto(dias.map((d) => d.dia))}, con turnos desde las ${desde}.`;
    }
    case 'dias-clases': {
      const dias = [...new Set(turnos.map((t) => t.dia))];
      return dias.length ? ` Las clases son ${diasTexto(dias)}.` : null;
    }
    case 'pilates-unica-manana': {
      const pilates = turnos.filter((t) => t.clave === 'pilates');
      const otras = turnos.filter((t) => t.clave !== 'pilates');
      const soloPilates =
        pilates.length > 0 && pilates.every((t) => t.inicio < TARDE_DESDE) && otras.every((t) => t.inicio >= TARDE_DESDE);
      return soloPilates ? tramos(turnos, ['pilates']) : null;
    }
    case 'tramos-kickboxing':
      return conTexto(tramos(turnos, ['kick']));
    case 'tramos-defensa':
      return conTexto(tramos(turnos, ['dpf']));
  }
}
