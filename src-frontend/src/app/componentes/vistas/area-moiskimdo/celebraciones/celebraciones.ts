import { AlumnoDeporteDTO } from '../../../../interfaces/alumno-deporte-dto';

/**
 * Celebraciones del área (boceto `boceto-celebraciones`): qué hay que celebrar y en qué orden. Lógica sin Angular y lo
 * único que viaja con Inicio; la puesta en escena (`director.ts`) se carga aparte, solo si hay algo que celebrar.
 */

export type TipoCelebracion = 'CUMPLEANOS' | 'CINTURON';

/** Un ascenso sin celebrar todavía: códigos del catálogo. */
export interface AscensoApi {
  readonly id: number;
  readonly deporte: string;
  readonly gradoAnterior: string | null;
  readonly gradoNuevo: string;
}

/** `GET /api/auth/user/alumnos/{id}/celebraciones`. */
export interface CelebracionesAlumno {
  /** Solo el día del cumpleaños; `vista` si la cuenta ya vio el momento a pantalla completa este año. */
  readonly cumpleanos: { readonly anio: number; readonly vista: boolean } | null;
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
      .map((a) => ({ id: a.id, deporte: a.deporte, gradoAnterior: a.gradoAnterior ?? null, gradoNuevo: a.gradoNuevo })),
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
  if (!datos) return [];
  const { alumnoId, vista } = entorno;
  const cola: Celebracion[] = [];
  for (const a of datos.ascensos) {
    const inscripcion = entorno.deportes.find((d) => d.deporte === a.deporte);
    const nuevo = entorno.grado(a.deporte, a.gradoNuevo);
    if (!inscripcion?.grado || entorno.sinGrados(a.deporte) || !nuevo || vista('CINTURON', a.id)) continue;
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
  if (c && !c.vista && !vista('CUMPLEANOS', c.anio)) cola.push({ tipo: 'CUMPLEANOS', alumnoId, clave: c.anio });
  return cola;
}

/** «¡Feliz cumpleaños, Lucía!» a la propia persona; a su familia, «¡Hoy es el cumpleaños de Lucía!». */
export function textoCumpleanos(nombre: string, propia: boolean): string {
  if (!nombre) return '¡Feliz cumpleaños!';
  return propia ? `¡Feliz cumpleaños, ${nombre}!` : `¡Hoy es el cumpleaños de ${nombre}!`;
}
