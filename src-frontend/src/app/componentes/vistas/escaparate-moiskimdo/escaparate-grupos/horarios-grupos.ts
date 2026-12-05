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
}

export type FilaGrupo = 'tkd-inf' | 'tkd' | 'kick' | 'pilates' | 'dpf';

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

/** Agrupa los días que comparten franja y ordena por hora y día. `null` si no hay ningún turno válido. */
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
    .sort((a, b) => a.inicio.localeCompare(b.inicio) || a.fin.localeCompare(b.fin) || a.dias[0] - b.dias[0]);
  const texto = ordenadas.map((f) => `${unir(f.dias.map((d) => DIAS[d].corto))} ${f.inicio}–${f.fin}`).join(' · ');
  const etiqueta = ordenadas
    .map((f) => `${unir(f.dias.map((d) => DIAS[d].largo))} de ${f.inicio} a ${f.fin}`)
    .join('; ');
  return { texto, etiqueta: etiqueta.charAt(0).toUpperCase() + etiqueta.slice(1) };
}

/** Reparte los turnos por fila y formatea cada una; las filas sin turnos quedan en `null`. */
export function horariosPorFila(turnos: TurnoPublico[]): Record<FilaGrupo, HorarioFila | null> {
  const reparto: Record<FilaGrupo, TurnoPublico[]> = { 'tkd-inf': [], tkd: [], kick: [], pilates: [], dpf: [] };
  for (const turno of turnos) {
    const fila = filaDelTurno(turno);
    if (fila) reparto[fila].push(turno);
  }
  return {
    'tkd-inf': formatearHorario(reparto['tkd-inf']),
    tkd: formatearHorario(reparto.tkd),
    kick: formatearHorario(reparto.kick),
    pilates: formatearHorario(reparto.pilates),
    dpf: formatearHorario(reparto.dpf),
  };
}
