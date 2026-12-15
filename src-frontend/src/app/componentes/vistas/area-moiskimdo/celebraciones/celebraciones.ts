import { AlumnoDeporteDTO } from '../../../../interfaces/alumno-deporte-dto';
import { nombreGradoEnFrase } from '../logica/nombre-grado';

/**
 * Celebraciones del área (boceto `boceto-celebraciones`): qué hay que celebrar y en qué orden. Lógica sin Angular y lo
 * único que viaja con Inicio; la puesta en escena (`director.ts`) se carga aparte, solo si hay algo que celebrar.
 */

export type TipoCelebracion = 'CUMPLEANOS' | 'CINTURON';

/** Un ascenso de los últimos días: códigos del catálogo. */
export interface AscensoApi {
  readonly id: number;
  readonly deporte: string;
  readonly gradoAnterior: string | null;
  readonly gradoNuevo: string;
  /** Si la cuenta ya vio el momento. La API anterior no lo traía (solo daba los no vistos): ausente, no vista. */
  readonly vista?: boolean;
}

/** `GET /api/auth/user/alumnos/{id}/celebraciones`. */
export interface CelebracionesAlumno {
  /** Solo el día del cumpleaños; `vista` si la cuenta ya vio el momento a pantalla completa este año. */
  readonly cumpleanos: { readonly anio: number; readonly vista: boolean } | null;
  /** Los no vistos y los ya vistos de los últimos 7 días (para «Ver otra vez»). */
  readonly ascensos: readonly AscensoApi[];
}

/** Un grado listo para dibujar y nombrar. */
export interface GradoCelebrado {
  readonly codigo: string;
  readonly nombre: string;
  readonly color1: string | null;
  readonly color2: string | null;
}

export interface CelebracionCumpleanos {
  readonly tipo: 'CUMPLEANOS';
  readonly alumnoId: number;
  /** El año. */
  readonly clave: number;
}

export interface CelebracionCinturon {
  readonly tipo: 'CINTURON';
  readonly alumnoId: number;
  /** El id del ascenso. */
  readonly clave: number;
  readonly deporte: string;
  /** `null` sin cinturón anterior (o si su código no está en el catálogo): empieza con el nuevo entrando. */
  readonly viejo: GradoCelebrado | null;
  readonly nuevo: GradoCelebrado;
  /** ¿El deporte lleva rayitas? El cinturón viejo se va con las cinco. */
  readonly conRayitas: boolean;
}

export type Celebracion = CelebracionCumpleanos | CelebracionCinturon;

/** La respuesta de la API, sin fiarse de su forma: lo que no se entiende no se celebra. */
export function leerCelebraciones(dato: unknown): CelebracionesAlumno {
  const d = (dato ?? {}) as { cumpleanos?: { anio?: unknown; vista?: unknown } | null; ascensos?: unknown };
  const anio = d.cumpleanos?.anio;
  const ascensos = Array.isArray(d.ascensos) ? (d.ascensos as (Partial<AscensoApi> | null)[]) : [];
  return {
    cumpleanos: typeof anio === 'number' ? { anio, vista: d.cumpleanos?.vista === true } : null,
    ascensos: ascensos
      .filter((a): a is AscensoApi => typeof a?.id === 'number' && !!a.deporte && !!a.gradoNuevo)
      .map((a) => ({
        id: a.id,
        deporte: a.deporte,
        gradoAnterior: a.gradoAnterior ?? null,
        gradoNuevo: a.gradoNuevo,
        vista: a.vista === true,
      })),
  };
}

export interface EntornoCola {
  readonly alumnoId: number;
  /** Los deportes que enseña la hoja «Tu cinturón». */
  readonly deportes: readonly AlumnoDeporteDTO[];
  readonly sinGrados: (deporte: string) => boolean;
  readonly grado: (deporte: string, codigo: string) => GradoCelebrado | null;
  readonly vista: (tipo: TipoCelebracion, clave: number) => boolean;
}

/**
 * Lo que queda por celebrar: primero los cinturones, en el orden de la API, y después el cumpleaños. Un ascenso de un
 * deporte que la hoja no enseña, o a un grado que no está en el catálogo, no se celebra (ni se marca como visto).
 */
export function colaCelebraciones(datos: CelebracionesAlumno | null, entorno: EntornoCola): Celebracion[] {
  return cola(datos, entorno, false);
}

/**
 * Lo que «Ver otra vez» repite: todo lo que devuelve la API, visto o no, con los mismos filtros y el mismo orden que
 * `colaCelebraciones`.
 */
export function colaRepetible(datos: CelebracionesAlumno | null, entorno: EntornoCola): Celebracion[] {
  return cola(datos, entorno, true);
}

function cola(datos: CelebracionesAlumno | null, entorno: EntornoCola, todo: boolean): Celebracion[] {
  if (!datos) return [];
  const { alumnoId } = entorno;
  const vista = (tipo: TipoCelebracion, clave: number): boolean => !todo && entorno.vista(tipo, clave);
  const cola: Celebracion[] = [];
  for (const a of datos.ascensos) {
    const inscripcion = entorno.deportes.find((d) => d.deporte === a.deporte);
    const nuevo = entorno.grado(a.deporte, a.gradoNuevo);
    if (!inscripcion?.grado || entorno.sinGrados(a.deporte) || !nuevo || (!todo && a.vista) || vista('CINTURON', a.id)) continue;
    cola.push({
      tipo: 'CINTURON',
      alumnoId,
      clave: a.id,
      deporte: a.deporte,
      viejo: a.gradoAnterior ? entorno.grado(a.deporte, a.gradoAnterior) : null,
      nuevo,
      conRayitas: inscripcion.aplicaRallas === true,
    });
  }
  const c = datos.cumpleanos;
  if (c && (todo || !c.vista) && !vista('CUMPLEANOS', c.anio)) cola.push({ tipo: 'CUMPLEANOS', alumnoId, clave: c.anio });
  return cola;
}

/** «¡Feliz cumpleaños, Lucía!» a la propia persona; a su familia, «¡Hoy es el cumpleaños de Lucía!». */
export function textoCumpleanos(nombre: string, propia: boolean): string {
  if (!nombre) return '¡Feliz cumpleaños!';
  return propia ? `¡Feliz cumpleaños, ${nombre}!` : `¡Hoy es el cumpleaños de ${nombre}!`;
}

/** El botón «Ver otra vez» de un alumno (boceto `volver-a-ver.html`): su texto y qué iconos lleva. */
export interface BotonVerOtraVez {
  readonly texto: string;
  /** Lleva la tarta. */
  readonly cumpleanos: boolean;
  /** Color del mini cinturón (el del último grado nuevo); `null` sin cinturón. */
  readonly cinturon: string | null;
}

/**
 * Textos del boceto: «Ver otra vez su cumpleaños» / «Ver otra vez: cinturón verde» / «Ver otra vez la celebración»,
 * en segunda persona a la propia persona («tu cumpleaños», «tu celebración»). Con más de una cosa que repetir (también
 * dos cinturones), «la celebración». Sin nada, `null`: no hay botón.
 */
export function botonVerOtraVez(repetible: readonly Celebracion[], propia: boolean): BotonVerOtraVez | null {
  if (!repetible.length) return null;
  const cinturones = repetible.filter((c): c is CelebracionCinturon => c.tipo === 'CINTURON');
  const cumpleanos = repetible.some((c) => c.tipo === 'CUMPLEANOS');
  const ultimo = cinturones.at(-1);
  const cinturon = ultimo ? (ultimo.nuevo.color1 ?? '#ffffff') : null;
  const texto =
    repetible.length > 1
      ? `Ver otra vez ${propia ? 'tu' : 'la'} celebración`
      : cumpleanos
        ? `Ver otra vez ${propia ? 'tu' : 'su'} cumpleaños`
        : `Ver otra vez: cinturón ${nombreGradoEnFrase(ultimo!.nuevo.nombre)}`;
  return { texto, cumpleanos, cinturon };
}
