import { Turno } from '../../../../interfaces/turno';
import { horaCorta } from '../../escaparate-moiskimdo/horarios/turnos-horario';

/**
 * «Tu próxima clase» del área (boceto fase3-bloque1, `pintarClase`). El cálculo es el de la vista vieja
 * (`vista-principal-user.component.ts`, `construirProximaClase`, `actualizarProximaClase`,
 * `construirProximasClasesPorDeporte`): hora local del navegador, una clase en curso va primero y si no la siguiente
 * por hora de inicio. `ahora` entra siempre por parámetro.
 */

/** Código del deporte del turno, el mismo de `AlumnoDeporteDTO.deporte`. */
export type CodigoDeporteArea = 'TAEKWONDO' | 'KICKBOXING' | 'PILATES' | 'DEFENSA_PERSONAL_FEMENINA';

export interface ClaseProgramada {
  turno: Turno;
  inicio: Date;
  fin: Date;
  enCurso: boolean;
  /** `null` si el tipo del turno no es de ningún deporte conocido. */
  deporte: CodigoDeporteArea | null;
}

/** Nombres de los días por `Date.getDay()` (0 = domingo). */
export const NOMBRES_DIA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'] as const;

function normalizarTexto(valor: string | null | undefined): string {
  return (valor || '')
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Deporte de un turno por su tipo (`getClaveDeporteGrupo` de la vista vieja). Competición es taekwondo: en el área sale
 * como Taekwondo, con el nombre de su grupo.
 */
export function deporteDeTurno(tipoGrupo: string | null | undefined): CodigoDeporteArea | null {
  const deporte = (tipoGrupo || '').toString().toLowerCase().trim();
  if (deporte.includes('competici') || deporte.includes('taekwondo')) return 'TAEKWONDO';
  if (deporte.includes('kickboxing')) return 'KICKBOXING';
  if (deporte.includes('pilates')) return 'PILATES';
  if (deporte.includes('defensa')) return 'DEFENSA_PERSONAL_FEMENINA';
  return null;
}

/** `Date.getDay()` del día del turno («Miércoles» → 3); `null` si no se entiende. */
export function numeroDia(diaSemana: string | null | undefined): number | null {
  const dia = normalizarTexto(diaSemana);
  if (dia === 'domingo') return 0;
  if (dia === 'lunes') return 1;
  if (dia === 'martes') return 2;
  if (dia === 'miercoles') return 3;
  if (dia === 'jueves') return 4;
  if (dia === 'viernes') return 5;
  if (dia === 'sabado') return 6;
  return null;
}

function partesHora(hora: string | null | undefined): { hora: number; minuto: number } | null {
  if (!hora || !hora.includes(':')) {
    return null;
  }
  const [horaRaw, minutoRaw] = hora.split(':');
  const horaNumero = Number(horaRaw);
  const minutoNumero = Number(minutoRaw);
  if (!Number.isInteger(horaNumero) || !Number.isInteger(minutoNumero)) {
    return null;
  }
  if (horaNumero < 0 || horaNumero > 23 || minutoNumero < 0 || minutoNumero > 59) {
    return null;
  }
  return { hora: horaNumero, minuto: minutoNumero };
}

/** Siguiente vez que toca el turno desde `ahora` (o la que está en curso); `null` si el turno no tiene día u horas. */
export function programarTurno(turno: Turno, ahora: Date): ClaseProgramada | null {
  const diaNumero = numeroDia(turno.diaSemana);
  const horaInicio = partesHora(turno.horaInicio);
  const horaFin = partesHora(turno.horaFin);
  if (diaNumero === null || !horaInicio || !horaFin) {
    return null;
  }

  const hoyMismoDia = ahora.getDay() === diaNumero;
  const inicioHoy = new Date(ahora);
  inicioHoy.setHours(horaInicio.hora, horaInicio.minuto, 0, 0);
  const finHoy = new Date(ahora);
  finHoy.setHours(horaFin.hora, horaFin.minuto, 0, 0);
  if (finHoy <= inicioHoy) {
    finHoy.setDate(finHoy.getDate() + 1);
  }

  let inicio = inicioHoy;
  let fin = finHoy;
  let enCurso = false;

  if (hoyMismoDia && ahora >= inicioHoy && ahora < finHoy) {
    enCurso = true;
  } else {
    const diasHastaTurno = (diaNumero - ahora.getDay() + 7) % 7;
    inicio = new Date(ahora);
    inicio.setDate(ahora.getDate() + diasHastaTurno);
    inicio.setHours(horaInicio.hora, horaInicio.minuto, 0, 0);
    if (inicio <= ahora) {
      inicio.setDate(inicio.getDate() + 7);
    }
    fin = new Date(inicio);
    fin.setHours(horaFin.hora, horaFin.minuto, 0, 0);
    if (fin <= inicio) {
      fin.setDate(fin.getDate() + 1);
    }
  }

  return { turno, inicio, fin, enCurso, deporte: deporteDeTurno(turno.tipoGrupo) };
}

/** Todas las clases del alumno ordenadas: la que está en curso primero; después, por hora de inicio. */
export function clasesOrdenadas(turnos: readonly Turno[] | null | undefined, ahora: Date): ClaseProgramada[] {
  return (turnos ?? [])
    .map((turno) => programarTurno(turno, ahora))
    .filter((c): c is ClaseProgramada => c !== null)
    .sort((a, b) => {
      if (a.enCurso !== b.enCurso) {
        return a.enCurso ? -1 : 1;
      }
      return a.inicio.getTime() - b.inicio.getTime();
    });
}

/** La próxima clase (`null` sin turnos): `p.cuando` y `p.clase-de` de la hoja. */
export function proximaClase(turnos: readonly Turno[] | null | undefined, ahora: Date): ClaseProgramada | null {
  return clasesOrdenadas(turnos, ahora)[0] ?? null;
}

/**
 * `ul.otras-clases`: la próxima clase de cada OTRO deporte, por hora de inicio (`construirProximasClasesPorDeporte`).
 * Diferencia con la vista vieja: allí salía también la segunda clase del deporte de la próxima; el boceto pide solo
 * «la próxima de cada otro deporte».
 */
export function otrasClasesPorDeporte(
  turnos: readonly Turno[] | null | undefined,
  ahora: Date
): ClaseProgramada[] {
  const candidatos = clasesOrdenadas(turnos, ahora);
  const principal = candidatos[0] ?? null;
  const clavePrincipal = principal ? (principal.deporte ?? 'otro') : null;
  const porDeporte = new Map<string, ClaseProgramada[]>();
  for (const c of candidatos) {
    const clave = c.deporte ?? 'otro';
    const lista = porDeporte.get(clave) ?? [];
    lista.push(c);
    porDeporte.set(clave, lista);
  }
  const filas: ClaseProgramada[] = [];
  porDeporte.forEach((clases, clave) => {
    if (clave !== clavePrincipal) filas.push(clases[0]);
  });
  return filas.sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
}

function inicioDelDia(fecha: Date): number {
  const d = new Date(fecha);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Días naturales (hora local) entre el día de `ahora` y el de `fecha`. */
export function diasNaturalesHasta(fecha: Date, ahora: Date): number {
  return Math.round((inicioDelDia(fecha) - inicioDelDia(ahora)) / 86_400_000);
}

/**
 * «Hoy, a las 17:00», «Mañana, martes, a las 17:00», «Miércoles, a las 20:00». Con `minuscula`, la primera letra en
 * minúscula (lista de otras clases: «Kickboxing Light: miércoles, a las 20:00»).
 */
export function textoCuandoClase(clase: ClaseProgramada, ahora: Date, minuscula = false): string {
  const hora = horaCorta(clase.turno.horaInicio) ?? clase.turno.horaInicio;
  const dia = NOMBRES_DIA[clase.inicio.getDay()];
  const dias = diasNaturalesHasta(clase.inicio, ahora);
  const texto =
    dias === 0
      ? `Hoy, a las ${hora}`
      : dias === 1
        ? `Mañana, ${dia.toLowerCase()}, a las ${hora}`
        : `${dia}, a las ${hora}`;
  return minuscula ? texto.charAt(0).toLowerCase() + texto.slice(1) : texto;
}
