/** Turno público tal como lo devuelve `GET /api/turnos/dto` (solo lo que usa la home). */
export interface TurnoPublico {
  diaSemana?: string | null;
  horaInicio?: string | null;
  horaFin?: string | null;
  tipoGrupo?: string | null;
  rangoEdadMin?: number | null;
  rangoEdadMax?: number | null;
  /** Grupo del turno: los turnos de un mismo grupo (lunes y miércoles, por ejemplo) comparten `grupoId`. */
  grupoId?: number | null;
  /**
   * Solo del frontend: turno del horario fijo de una clase que aún no tiene grupo en la base
   * (`TURNOS_FIJOS_ACONDICIONAMIENTO`). Se publica sin plazas.
   */
  fijo?: boolean;
}

/** Clave de cada deporte de la web: las seis filas de la home, con Acondicionamiento físico la última. */
export type FilaGrupo = 'tkd-inf' | 'tkd' | 'kick' | 'pilates' | 'dpf' | 'acondicionamiento';

/** Grupo de los turnos fijos de Acondicionamiento físico: negativo, para no chocar con un `grupoId` real. */
export const GRUPO_FIJO_ACONDICIONAMIENTO = -1;

/**
 * Horario de Acondicionamiento físico (viernes 19:00–20:30 y sábado 10:00–11:30, boceto «fase2-acondicionamiento»).
 * La clase aún no tiene grupo en la base: mientras `GET /api/turnos/dto` no traiga ningún turno suyo, se publica este,
 * como un solo grupo y sin plazas. En cuanto el API traiga uno, manda el API y esto deja de usarse.
 */
export const TURNOS_FIJOS_ACONDICIONAMIENTO: readonly TurnoPublico[] = [
  {
    diaSemana: 'Viernes',
    horaInicio: '19:00',
    horaFin: '20:30',
    rangoEdadMin: 12,
    tipoGrupo: 'Acondicionamiento físico',
    grupoId: GRUPO_FIJO_ACONDICIONAMIENTO,
    fijo: true,
  },
  {
    diaSemana: 'Sábado',
    horaInicio: '10:00',
    horaFin: '11:30',
    rangoEdadMin: 12,
    tipoGrupo: 'Acondicionamiento físico',
    grupoId: GRUPO_FIJO_ACONDICIONAMIENTO,
    fijo: true,
  },
];

export interface HorarioFila {
  /** Línea compacta: «L y X 17:00–18:00 · M y J 18:00–19:00». */
  texto: string;
  /** Lo mismo con los días completos, para lectores de pantalla. */
  etiqueta: string;
}

const DIAS = [
  { clave: 'lunes', corto: 'L', largo: 'lunes' },
  { clave: 'martes', corto: 'M', largo: 'martes' },
  { clave: 'miercoles', corto: 'X', largo: 'miércoles' },
  { clave: 'jueves', corto: 'J', largo: 'jueves' },
  { clave: 'viernes', corto: 'V', largo: 'viernes' },
  { clave: 'sabado', corto: 'S', largo: 'sábado' },
  { clave: 'domingo', corto: 'D', largo: 'domingo' },
];

/** Minúsculas y sin acentos, para comparar textos libres. */
function normalizar(texto: string | null | undefined): string {
  return (texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

/** Fila de la home a la que pertenece el turno; `null` si es competición, no encaja o su rango de edad no es claro. */
export function filaDelTurno(turno: TurnoPublico): FilaGrupo | null {
  const tipo = normalizar(turno.tipoGrupo);
  if (tipo.includes('competici')) return null;
  if (tipo.includes('kickboxing')) return 'kick';
  if (tipo.includes('pilates')) return 'pilates';
  if (tipo.includes('defensa personal')) return 'dpf';
  if (tipo.includes('acondicion')) return 'acondicionamiento';
  if (!tipo.includes('taekwondo')) return null;
  const min = turno.rangoEdadMin ?? null;
  const max = turno.rangoEdadMax ?? null;
  if (max !== null && max <= 12) return 'tkd-inf';
  if (min !== null && min >= 13) return 'tkd';
  return null;
}

function indiceDia(dia: string | null | undefined): number {
  const clave = normalizar(dia);
  return DIAS.findIndex((d) => d.clave === clave);
}

function hora(valor: string | null | undefined): string | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(valor ?? '');
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
}

function unir(nombres: string[]): string {
  if (nombres.length <= 1) return nombres.join('');
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
}

/** Agrupa los días que comparten franja y ordena por el primer día de cada franja y luego por hora. `null` si no hay ningún turno válido. */
export function formatearHorario(turnos: TurnoPublico[]): HorarioFila | null {
  const franjas = new Map<string, { inicio: string; fin: string; dias: Set<number> }>();
  for (const turno of turnos) {
    const dia = indiceDia(turno.diaSemana);
    const inicio = hora(turno.horaInicio);
    const fin = hora(turno.horaFin);
    if (dia < 0 || !inicio || !fin) continue;
    const clave = `${inicio}-${fin}`;
    const franja = franjas.get(clave) ?? { inicio, fin, dias: new Set<number>() };
    franja.dias.add(dia);
    franjas.set(clave, franja);
  }
  if (franjas.size === 0) return null;
  const ordenadas = [...franjas.values()]
    .map((f) => ({ ...f, dias: [...f.dias].sort((a, b) => a - b) }))
    .sort((a, b) => a.dias[0] - b.dias[0] || a.inicio.localeCompare(b.inicio) || a.fin.localeCompare(b.fin));
  const texto = ordenadas.map((f) => `${unir(f.dias.map((d) => DIAS[d].corto))} ${f.inicio}–${f.fin}`).join(' · ');
  const etiqueta = ordenadas
    .map((f) => `${unir(f.dias.map((d) => DIAS[d].largo))} de ${f.inicio} a ${f.fin}`)
    .join('; ');
  return { texto, etiqueta: etiqueta.charAt(0).toUpperCase() + etiqueta.slice(1) };
}

/**
 * Los turnos del API y, si no trae ninguno de Acondicionamiento físico, su horario fijo
 * (`TURNOS_FIJOS_ACONDICIONAMIENTO`). Si el API no trae ningún turno publicable (todo competición o nada), tampoco:
 * «no hay clases publicadas» sigue siendo verdad. Los turnos fijos solo traen campos opcionales: valen como cualquier `T`.
 */
export function conHorarioFijo<T extends TurnoPublico>(turnos: readonly T[]): T[] {
  const publicables = turnos.filter((t) => {
    const tipo = normalizar(t.tipoGrupo);
    return tipo !== '' && !tipo.includes('competici');
  });
  const tieneAcondicionamiento = turnos.some((t) => filaDelTurno(t) === 'acondicionamiento');
  if (!publicables.length || tieneAcondicionamiento) return [...turnos];
  return [...turnos, ...(TURNOS_FIJOS_ACONDICIONAMIENTO as readonly T[])];
}

/** Reparte los turnos por fila y formatea cada una; las filas sin turnos quedan en `null`. */
export function horariosPorFila(turnos: TurnoPublico[]): Record<FilaGrupo, HorarioFila | null> {
  const reparto: Record<FilaGrupo, TurnoPublico[]> = {
    'tkd-inf': [],
    tkd: [],
    kick: [],
    pilates: [],
    dpf: [],
    acondicionamiento: [],
  };
  for (const turno of conHorarioFijo(turnos)) {
    const fila = filaDelTurno(turno);
    if (fila) reparto[fila].push(turno);
  }
  return {
    'tkd-inf': formatearHorario(reparto['tkd-inf']),
    tkd: formatearHorario(reparto.tkd),
    kick: formatearHorario(reparto.kick),
    pilates: formatearHorario(reparto.pilates),
    dpf: formatearHorario(reparto.dpf),
    acondicionamiento: formatearHorario(reparto.acondicionamiento),
  };
}
