import { ConvocatoriaDTO } from '../../../../interfaces/convocatoria-dto';
import { EventoApi, parsearFechaEvento } from '../../escaparate-moiskimdo/eventos/eventos-escaparate';
import { MESES, proximasConvocatorias } from '../logica/convocatorias';

/**
 * Hoja «Próximas fechas» de la pestaña Clases (boceto fase3-bloque2, `pintarClases`): los exámenes del alumno y los
 * eventos de la escuela que quedan, por fecha, con el día y el mes corto en bloque y «qué es». Las convocatorias solo
 * tienen fecha (hueco H6; decisión del propietario: sin hora), así que aquí no sale ninguna hora.
 */

export interface FechaClases {
  /** Para el `track` del `@for`: no se repite entre exámenes y eventos. */
  readonly clave: string;
  readonly fecha: Date;
  /** «23» (sin cero delante, como el boceto). */
  readonly dia: number;
  /** «ene», en el bloque de la fecha. */
  readonly mes: string;
  /** «enero», en el texto oculto («23 de enero. »). */
  readonly mesLargo: string;
  /** «Examen de Taekwondo» o el título del evento. */
  readonly que: string;
}

/**
 * Nombre de cada deporte en la web de Moiskimdo (los de Horarios de la fase 2). El área solo se ve con sesión de
 * Moiskimdo, así que los códigos son los suyos; otro código sale legible («ATLETISMO_INFANTIL» → «Atletismo infantil»).
 */
const NOMBRES_DEPORTE: Readonly<Record<string, string>> = {
  TAEKWONDO: 'Taekwondo',
  KICKBOXING: 'Kickboxing Light',
  PILATES: 'Pilates Balance',
  DEFENSA_PERSONAL_FEMENINA: 'Defensa personal femenina',
};

export function nombreDeporteArea(codigo: string | null | undefined): string {
  const clave = (codigo ?? '').trim().toUpperCase();
  if (!clave) return '';
  const nombre = NOMBRES_DEPORTE[clave];
  if (nombre) return nombre;
  const legible = clave.replace(/_/g, ' ').toLowerCase();
  return legible.charAt(0).toUpperCase() + legible.slice(1);
}

function fechaClases(clave: string, fecha: Date, que: string): FechaClases {
  const mesLargo = MESES[fecha.getMonth()];
  return { clave, fecha, dia: fecha.getDate(), mes: mesLargo.slice(0, 3), mesLargo, que };
}

/**
 * Exámenes (una convocatoria por deporte, la más cercana desde hoy, como en Inicio) y eventos desde hoy, mezclados por
 * fecha. El mismo día, el examen va antes que el evento. Los eventos sin fecha o sin título no salen.
 */
export function proximasFechas(
  convocatorias: readonly ConvocatoriaDTO[] | null | undefined,
  eventos: readonly EventoApi[] | null | undefined,
  ahora: Date
): FechaClases[] {
  const hoy = new Date(ahora);
  hoy.setHours(0, 0, 0, 0);

  const examenes = proximasConvocatorias(convocatorias, ahora).map((c) =>
    fechaClases(`examen:${c.convocatoria.id}`, c.fecha, `Examen de ${nombreDeporteArea(c.convocatoria.deporte)}`)
  );

  const proximosEventos: FechaClases[] = [];
  for (const evento of eventos ?? []) {
    const titulo = (evento?.titulo ?? '').trim();
    const fecha = parsearFechaEvento(evento?.fechaEvento);
    if (!titulo || !fecha || fecha.getTime() < hoy.getTime()) continue;
    proximosEventos.push(fechaClases(`evento:${evento.id}`, fecha, titulo));
  }

  // `sort` es estable: con la misma fecha, los exámenes (que van delante en la lista) quedan antes.
  return [...examenes, ...proximosEventos].sort((a, b) => a.fecha.getTime() - b.fecha.getTime());
}
