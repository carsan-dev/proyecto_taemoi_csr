import { claveDiaSemana, diasConFinDeSemana } from '../../../../utils/dias-semana.util';
import { ClaveDeporte, DEPORTES } from '../deportes/deportes';
import { TurnoPublico } from '../escaparate-grupos/horarios-grupos';

/**
 * Turno tal como llega de `GET /api/turnos/dto` (lo que usa la página de horarios). Las edades de los alumnos que trae
 * el API (`edadMinAlumnos`, `edadMaxAlumnos`) no se leen nunca: solo cuenta el rango del grupo (decisión W-I).
 */
export interface TurnoApi extends TurnoPublico {
  id?: number | null;
  grupoId?: number | null;
  ocupacionEfectiva?: number | null;
  aforoEfectivo?: number | null;
  completo?: boolean | null;
  /** Opción del grupo «Mostrar plazas en la web»; si falta (API antigua), se muestran. */
  mostrarPlazas?: boolean | null;
}

export type EstadoPlaza = 'libre' | 'pocas' | 'lleno';

/** «¿Quién viene?» de la página: todas las clases, para mí o para mi hijo o hija. */
export type FiltroQuien = 'todas' | 'yo' | 'peque';

export interface TurnoHorario {
  readonly id: number | null;
  /** Grupo del turno (`null` si el API no lo manda): la vista «Por clase» pinta una fila por grupo. */
  readonly grupoId: number | null;
  readonly clave: ClaveDeporte;
  /** Día tal como se pinta («Miércoles»). */
  readonly dia: string;
  readonly inicio: string;
  readonly fin: string;
  /** Nombre del grupo (`tipoGrupo`): solo se enseña si hay dos del mismo deporte a la misma hora. */
  readonly grupo: string;
  readonly ocupacion: number;
  readonly aforo: number;
  readonly estado: EstadoPlaza;
  /** El grupo enseña sus plazas en la web; si no, ni cifra ni «Pocas plazas» (sí «Completo»). */
  readonly mostrarPlazas: boolean;
  /**
   * ¿Encaja el grupo en la edad que anuncia su deporte? Solo puede fallar en «Taekwondo» («desde 13 años»): un grupo
   * sin rango, o con un rango que empieza antes de los 13, no lo confirma.
   */
  readonly edadClara: boolean;
  /** Turno del horario fijo (sin grupo en la base): sin ocupación ni aforo que enseñar. */
  readonly sinPlazas: boolean;
}

const LABORABLES = {
  dias: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'],
  cortos: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'],
};
const SABADO = { dia: 'Sábado', corto: 'Sáb' };
const DOMINGO = { dia: 'Domingo', corto: 'Dom' };

function normalizar(texto: string | null | undefined): string {
  return (texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** «9:00:00» o «09:00» a «09:00»; `null` si no es una hora. */
export function horaCorta(valor: string | null | undefined): string | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(valor ?? '');
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
}

/**
 * Deporte de la página al que pertenece el turno; `null` para competición (no se publica, como en la página de
 * horarios de siempre). El taekwondo se reparte SOLO con el rango de edad del grupo (regla de la home, decisión W-I):
 * infantil si la edad máxima es 12 o menos; si no (adultos, sin rango o rango mixto), «Taekwondo». Acondicionamiento
 * físico se mira antes que el caso por defecto: si no, caería en «Taekwondo».
 */
export function deporteDelTurno(turno: TurnoPublico): ClaveDeporte | null {
  const tipo = normalizar(turno.tipoGrupo);
  if (tipo.includes('competici')) return null;
  if (tipo.includes('kickboxing')) return 'kick';
  if (tipo.includes('pilates')) return 'pilates';
  if (tipo.includes('defensa personal')) return 'dpf';
  if (tipo.includes('acondicion')) return 'acondicionamiento';
  const max = turno.rangoEdadMax ?? null;
  return max !== null && max <= 12 ? 'tkd-inf' : 'tkd';
}

/** El aforo del turno (el de su sede o el límite común) y, si no llega, el límite común. */
export function aforoDe(turno: TurnoApi, limite: number): number {
  return turno.aforoEfectivo ?? limite;
}

/** ¿Enseña el turno sus plazas? Solo `false` explícito las oculta (API antigua: sin campo, se enseñan). */
export function muestraPlazas(turno: TurnoApi): boolean {
  return turno.mostrarPlazas !== false;
}

/**
 * Misma regla que la página de horarios de siempre: completo si el API lo dice; pocas desde el 80 % del aforo.
 * Con las plazas ocultas solo queda «lleno» (el aforo viene nulo y no se puede medir «pocas»).
 */
export function estadoPlaza(turno: TurnoApi, limite: number): EstadoPlaza {
  if (turno.completo === true) return 'lleno';
  if (!muestraPlazas(turno)) return 'libre';
  const ocupacion = turno.ocupacionEfectiva ?? 0;
  const aforo = aforoDe(turno, limite);
  return ocupacion >= Math.ceil(aforo * 0.8) && ocupacion < aforo ? 'pocas' : 'libre';
}

/** Los días a pintar: lunes a viernes y, solo si hay turnos ese día, sábado y domingo (decisión 380). */
export function diasDeLaSemana(turnos: readonly TurnoPublico[]): string[] {
  return diasConFinDeSemana(LABORABLES, SABADO, DOMINGO, turnos).dias;
}

/**
 * Turnos publicables, con su deporte y su estado, ordenados por día y hora. Los turnos fijos (`fijo`, ver
 * `conHorarioFijo`) salen marcados `sinPlazas`.
 */
export function prepararTurnos(turnos: readonly TurnoApi[], limite: number): TurnoHorario[] {
  const dias = diasDeLaSemana(turnos.filter((t) => deporteDelTurno(t) !== null));
  const claves = dias.map(claveDiaSemana);
  const lista: TurnoHorario[] = [];
  for (const turno of turnos) {
    const clave = deporteDelTurno(turno);
    const indice = claves.indexOf(claveDiaSemana(turno.diaSemana));
    const inicio = horaCorta(turno.horaInicio);
    const fin = horaCorta(turno.horaFin);
    if (!clave || indice < 0 || !inicio || !fin) continue;
    lista.push({
      id: turno.id ?? null,
      grupoId: turno.grupoId ?? null,
      clave,
      dia: dias[indice],
      inicio,
      fin,
      grupo: turno.tipoGrupo ?? '',
      ocupacion: turno.ocupacionEfectiva ?? 0,
      aforo: aforoDe(turno, limite),
      estado: estadoPlaza(turno, limite),
      mostrarPlazas: muestraPlazas(turno),
      edadClara: clave !== 'tkd' || (turno.rangoEdadMin ?? -1) >= 13,
      sinPlazas: turno.fijo === true,
    });
  }
  const orden = (t: TurnoHorario) => dias.indexOf(t.dia);
  return lista.sort((a, b) => orden(a) - orden(b) || a.inicio.localeCompare(b.inicio) || a.fin.localeCompare(b.fin));
}

/** ¿Hay otro turno del mismo deporte el mismo día a la misma hora? Entonces se distinguen por el nombre del grupo. */
export function repetido(lista: readonly TurnoHorario[], turno: TurnoHorario): boolean {
  return lista.filter((o) => o.clave === turno.clave && o.dia === turno.dia && o.inicio === turno.inicio).length > 1;
}

/** Una línea de la fila de un grupo: los días que comparten horario. */
export interface LineaHorario {
  /** «Lunes y miércoles»; en la segunda línea y siguientes, en minúscula («miércoles»), detrás de «y». */
  readonly dias: string;
  readonly inicio: string;
  readonly fin: string;
  /** ¿Va «y» delante? Solo en la segunda línea y siguientes (horas distintas según el día). */
  readonly y: boolean;
}

/** Un grupo de la vista «Por clase»: una fila, con una línea por horario distinto. */
export interface GrupoHorario {
  readonly clave: ClaveDeporte;
  readonly lineas: readonly LineaHorario[];
  /** El peor estado de sus turnos (si no coinciden en ocupación). */
  readonly estado: EstadoPlaza;
  /** Ocupación y aforo del turno con el peor estado. */
  readonly ocupacion: number;
  readonly aforo: number;
  /** Todos sus turnos enseñan las plazas (si no, solo se avisa de «Completo»). */
  readonly mostrarPlazas: boolean;
  /** Turno al que apunta «Apúntate a la lista de espera»: el primero completo; `null` si no hay ninguno. */
  readonly turnoEspera: TurnoHorario | null;
  /** Nombre del grupo; solo si otro grupo del mismo deporte tiene exactamente los mismos días y horas, para distinguirlos. */
  readonly nombre: string | null;
  /** Grupo del horario fijo (sin grupo en la base): sin cifra de plazas. */
  readonly sinPlazas: boolean;
}

const ORDEN_DIAS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
const GRAVEDAD: Record<EstadoPlaza, number> = { libre: 0, pocas: 1, lleno: 2 };

/** «Lunes», «Lunes y miércoles», «Lunes, miércoles y viernes» (el primero con mayúscula si `mayuscula`). */
function unirDias(dias: readonly string[], mayuscula: boolean): string {
  const nombres = dias.map((d, i) => (i === 0 && mayuscula ? d : d.toLowerCase()));
  if (nombres.length <= 1) return nombres.join('');
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
}

/**
 * Vista «Por clase»: una fila por grupo (`grupoId`), no por día y hora. Dentro del grupo, una línea por horario distinto
 * en el orden de la semana («Lunes 19:00 – 20:00» / «y miércoles 19:00 – 20:30»). Un turno sin `grupoId` va en su
 * propia fila. El estado es el peor de sus turnos. Filas ordenadas por el primer día del grupo y su hora de inicio.
 * Recibe turnos ya preparados (`prepararTurnos`: sin competición).
 */
export function agruparPorGrupo(lista: readonly TurnoHorario[]): GrupoHorario[] {
  const ordenDia = (t: TurnoHorario) => ORDEN_DIAS.indexOf(claveDiaSemana(t.dia));
  const porGrupo = new Map<string, TurnoHorario[]>();
  lista.forEach((t, i) => {
    const clave = t.grupoId != null ? `g${t.grupoId}` : `t${i}`;
    porGrupo.set(clave, [...(porGrupo.get(clave) ?? []), t]);
  });
  const grupos = [...porGrupo.values()].map((suyos) => {
    const turnos = [...suyos].sort((a, b) => ordenDia(a) - ordenDia(b) || a.inicio.localeCompare(b.inicio));
    const franjas: { inicio: string; fin: string; dias: string[] }[] = [];
    for (const t of turnos) {
      const franja = franjas.find((f) => f.inicio === t.inicio && f.fin === t.fin);
      if (franja) {
        franja.dias.push(t.dia);
      } else {
        franjas.push({ inicio: t.inicio, fin: t.fin, dias: [t.dia] });
      }
    }
    const peor = turnos.reduce((a, b) => {
      if (GRAVEDAD[b.estado] !== GRAVEDAD[a.estado]) return GRAVEDAD[b.estado] > GRAVEDAD[a.estado] ? b : a;
      return b.ocupacion > a.ocupacion ? b : a;
    });
    const grupo: GrupoHorario = {
      clave: turnos[0].clave,
      lineas: franjas.map((f, i) => ({ dias: unirDias(f.dias, i === 0), inicio: f.inicio, fin: f.fin, y: i > 0 })),
      estado: peor.estado,
      ocupacion: peor.ocupacion,
      aforo: peor.aforo,
      mostrarPlazas: turnos.every((t) => t.mostrarPlazas),
      turnoEspera: turnos.find((t) => t.estado === 'lleno') ?? null,
      nombre: null,
      sinPlazas: turnos.every((t) => t.sinPlazas),
    };
    const firma = `${grupo.clave}|${franjas.map((f) => `${f.dias.join(',')}@${f.inicio}-${f.fin}`).join(';')}`;
    return { grupo, primero: turnos[0], firma };
  });
  const repeticiones = new Map<string, number>();
  grupos.forEach((g) => repeticiones.set(g.firma, (repeticiones.get(g.firma) ?? 0) + 1));
  return grupos
    .map((g) => (repeticiones.get(g.firma)! > 1 ? { ...g, grupo: { ...g.grupo, nombre: g.primero.grupo || null } } : g))
    .sort((a, b) => ordenDia(a.primero) - ordenDia(b.primero) || a.primero.inicio.localeCompare(b.primero.inicio))
    .map((g) => g.grupo);
}

/** ¿Cabe el deporte en «¿Quién viene?»? */
export function deporteParaQuien(clave: ClaveDeporte, quien: FiltroQuien): boolean {
  if (quien === 'todas') return true;
  return DEPORTES.find((d) => d.clave === clave)!.para.includes(quien);
}

/**
 * Fila de la rejilla de escritorio de cada turno de la vista por día: una por hora de inicio (más, si un día tiene
 * dos clases a la misma hora), para que las cinco columnas queden alineadas. La fila 1 es la de los días.
 */
export function filasPorHora(lista: readonly TurnoHorario[], dias: readonly string[]): Map<TurnoHorario, number> {
  const horas = [...new Set(lista.map((t) => t.inicio))].sort();
  const primera = new Map<string, number>();
  let siguiente = 2;
  for (const h of horas) {
    primera.set(h, siguiente);
    siguiente += Math.max(...dias.map((d) => lista.filter((t) => t.dia === d && t.inicio === h).length));
  }
  const filas = new Map<TurnoHorario, number>();
  const usados = new Map<string, number>();
  for (const t of lista) {
    const k = `${t.dia}|${t.inicio}`;
    const n = usados.get(k) ?? 0;
    usados.set(k, n + 1);
    filas.set(t, primera.get(t.inicio)! + n);
  }
  return filas;
}

/**
 * Parámetro con el que una página de disciplina abre Horarios con su deporte ya filtrado (`/horarios?deporte=pilates`).
 * Valores: la etiqueta de horario de cada deporte (`taekwondo`, `kickboxing`, `pilates`, `defensa`,
 * `acondicionamiento`).
 */
export const PARAMETRO_DEPORTE = 'deporte';

/** Los deportes de la leyenda que marca el parámetro `deporte` (taekwondo marca sus dos filas); desconocido, ninguno. */
export function deportesDeParametro(valor: string | null | undefined): ClaveDeporte[] {
  return DEPORTES.filter((d) => d.etiquetaHorario === valor).map((d) => d.clave);
}
