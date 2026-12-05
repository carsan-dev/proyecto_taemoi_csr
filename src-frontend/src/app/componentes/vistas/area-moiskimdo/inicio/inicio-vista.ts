import { AlumnoDeporteDTO } from '../../../../interfaces/alumno-deporte-dto';
import { EventoApi, parsearFechaEvento } from '../../escaparate-moiskimdo/eventos/eventos-escaparate';
import { horaCorta } from '../../escaparate-moiskimdo/horarios/turnos-horario';
import { MESES } from '../logica/convocatorias';
import { segunGenero, segunNumero } from '../logica/numero';
import { NOMBRES_DIA } from '../logica/proxima-clase';

/**
 * Lógica sin Angular de la pantalla Inicio del área (boceto fase3-bloque1, `pintarCinturon` y `pintarEventos`): fechas
 * de la API, antigüedad en la escuela y en un deporte, deportes que salen en «Tu cinturón» y los dos próximos eventos.
 * Sin dato, `null`: la pantalla no pinta ese texto (nunca se inventa).
 */

/**
 * Fecha de la API como día local: «2026-06-14» (con o sin hora detrás), `[2026, 6, 14]`, un `Date` o milisegundos
 * (los `java.util.Date` de `GET /api/alumnos/{id}/deportes`: `fechaGrado`, `fechaAlta`…). `null` sin dato o con una
 * fecha imposible.
 */
export function fechaDeApi(valor: unknown): Date | null {
  if (typeof valor === 'number') {
    return Number.isFinite(valor) ? fechaDeApi(new Date(valor)) : null;
  }
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return null;
    return new Date(valor.getFullYear(), valor.getMonth(), valor.getDate());
  }
  if (typeof valor === 'string') {
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(valor.trim());
    return m ? parsearFechaEvento(m[1]) : null;
  }
  return parsearFechaEvento(valor);
}

/** «14/06/2026» (`p.secundario` «Cinturón desde el …» y «desde el …» de Pilates). */
export function fechaCorta(fecha: Date | null | undefined): string | null {
  if (!fecha) return null;
  const dd = String(fecha.getDate()).padStart(2, '0');
  const mm = String(fecha.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${fecha.getFullYear()}`;
}

/** La fecha más antigua de la lista (las que no se entienden no cuentan). Antigüedad en la escuela = el alta más antigua. */
export function masAntigua(valores: readonly unknown[]): Date | null {
  let antigua: Date | null = null;
  for (const valor of valores) {
    const fecha = fechaDeApi(valor);
    if (fecha && (!antigua || fecha.getTime() < antigua.getTime())) antigua = fecha;
  }
  return antigua;
}

/** Años y meses cumplidos desde `desde` hasta el día de `ahora`; `null` si `desde` es futura. */
function tiempoDesde(desde: Date, ahora: Date): { anios: number; meses: number } | null {
  let meses = (ahora.getFullYear() - desde.getFullYear()) * 12 + (ahora.getMonth() - desde.getMonth());
  if (ahora.getDate() < desde.getDate()) meses -= 1;
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  if (desde.getTime() > hoy.getTime() || meses < 0) return null;
  return { anios: Math.floor(meses / 12), meses: meses % 12 };
}

const anios = (n: number) => `${n} ${segunNumero(n, 'año', 'años')}`;
const meses = (n: number) => `${n} ${segunNumero(n, 'mes', 'meses')}`;

/** «2 años en <lugar>», «3 meses en <lugar>» o «Recién llegado/llegada a <lugar>»; `null` sin fecha o con una futura. */
function textoEn(lugar: string, desde: Date | null, ahora: Date, genero: string | null | undefined): string | null {
  const t = desde ? tiempoDesde(desde, ahora) : null;
  if (!t) return null;
  if (t.anios >= 1) return `${anios(t.anios)} en ${lugar}`;
  if (t.meses >= 1) return `${meses(t.meses)} en ${lugar}`;
  return segunGenero(genero, `Recién llegado a ${lugar}`, `Recién llegada a ${lugar}`, `Primer mes en ${lugar}`);
}

/**
 * «2 años en la escuela», «1 año en la escuela». Con menos de un año, «3 meses en la escuela»; con menos de un mes,
 * «Recién llegado/llegada a la escuela» (el boceto lo escribe para Daniel, alta de hace 4 días). Va en el deporte
 * principal, contando desde el alta más antigua.
 */
export function textoEnLaEscuela(desde: Date | null, ahora: Date, genero: string | null | undefined): string | null {
  return textoEn('la escuela', desde, ahora, genero);
}

/**
 * Antigüedad en un deporte que no es el principal, desde el alta en ESE deporte y con su nombre (boceto: «1 año en
 * Kickboxing Light»): «2 años en Taekwondo», «6 meses en Pilates Balance», «Recién llegada a Pilates Balance».
 * `null` sin fecha, con una fecha futura o sin nombre.
 */
export function textoEnDeporte(
  desde: Date | null,
  ahora: Date,
  genero: string | null | undefined,
  nombreDeporte: string
): string | null {
  return nombreDeporte ? textoEn(nombreDeporte, desde, ahora, genero) : null;
}

/** Antigüedad en un deporte sin grados (`p.antiguedad` de Pilates): «1 año y 3 meses», «2 años», «6 meses». */
export function textoAntiguedadDeporte(desde: Date | null, ahora: Date, genero: string | null | undefined): string | null {
  const t = desde ? tiempoDesde(desde, ahora) : null;
  if (!t) return null;
  if (t.anios >= 1) return t.meses >= 1 ? `${anios(t.anios)} y ${meses(t.meses)}` : anios(t.anios);
  if (t.meses >= 1) return meses(t.meses);
  return segunGenero(genero, 'Recién llegado', 'Recién llegada', 'Primer mes');
}

/** Deportes de «Tu cinturón» (y sus chips): los activos, el principal primero, sin cambiar el orden del resto. */
export function deportesDeInicio<T extends Pick<AlumnoDeporteDTO, 'deporte' | 'activo' | 'principal'>>(
  deportes: readonly T[] | null | undefined
): T[] {
  return (deportes ?? [])
    .map((d, indice) => ({ d, indice }))
    .filter(({ d }) => !!d?.deporte && d.activo !== false)
    .sort((a, b) => (!!a.d.principal === !!b.d.principal ? a.indice - b.indice : a.d.principal ? -1 : 1))
    .map(({ d }) => d);
}

/** Evento de la API con la hora opcional (`Evento.hora`, HH:mm; los de Moiskimdo no la tienen hoy). */
export interface EventoConHora extends EventoApi {
  hora?: string | null;
}

/** Una fila de «Próximos eventos». */
export interface EventoInicio {
  readonly id: number;
  /** «30» en el bloque de la fecha. */
  readonly dia: number;
  /** «ene» en el bloque. */
  readonly mes: string;
  /** «enero», para el texto oculto «30 de enero. ». */
  readonly mesLargo: string;
  readonly titulo: string;
  /** «Sábado» o, si viene la hora, «Sábado, a las 11:00». */
  readonly cuando: string;
}

/** Máximo de eventos en Inicio (boceto: `alumno.eventos.slice(0, 2)`). */
export const EVENTOS_INICIO = 2;

/** Los dos próximos eventos desde hoy (hoy incluido), por fecha. Sin título o sin fecha no salen. */
export function eventosDeInicio(eventos: readonly EventoConHora[] | null | undefined, ahora: Date): EventoInicio[] {
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).getTime();
  return (eventos ?? [])
    .map((evento) => ({ evento, fecha: parsearFechaEvento(evento?.fechaEvento), titulo: (evento?.titulo ?? '').trim() }))
    .filter((e): e is { evento: EventoConHora; fecha: Date; titulo: string } => !!e.fecha && !!e.titulo && e.fecha.getTime() >= hoy)
    .sort((a, b) => a.fecha.getTime() - b.fecha.getTime())
    .slice(0, EVENTOS_INICIO)
    .map(({ evento, fecha, titulo }) => {
      const mesLargo = MESES[fecha.getMonth()];
      const hora = horaCorta(evento.hora);
      const dia = NOMBRES_DIA[fecha.getDay()];
      return {
        id: evento.id,
        dia: fecha.getDate(),
        mes: mesLargo.slice(0, 3),
        mesLargo,
        titulo,
        cuando: hora ? `${dia}, a las ${hora}` : dia,
      };
    });
}
