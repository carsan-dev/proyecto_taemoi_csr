import { ConvocatoriaDTO } from '../../../../interfaces/convocatoria-dto';
import { nombreGradoEnFrase } from './nombre-grado';
import { segunNumero } from './numero';
import { diasNaturalesHasta, NOMBRES_DIA } from './proxima-clase';

/**
 * Hoja «Examen» de Inicio (boceto fase3-bloque1, `pintarExamen`) y fechas de examen del área. Las próximas
 * convocatorias salen como en la vista vieja (`obtenerProximasConvocatoriasPorDeporte`): desde hoy, por fecha y una
 * por deporte. La convocatoria solo guarda la fecha (hueco H6): la hora es opcional y hoy no llega.
 */

export const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
] as const;

export interface ConvocatoriaProxima {
  convocatoria: ConvocatoriaDTO;
  /** Día de la convocatoria a las 00:00 (hora local). */
  fecha: Date;
}

/** «2027-01-23» como día local (sin el desfase de `new Date('2027-01-23')`, que es medianoche UTC). */
export function fechaConvocatoria(valor: string | null | undefined): Date | null {
  if (!valor) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor);
  const fecha = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(valor);
  if (Number.isNaN(fecha.getTime())) return null;
  fecha.setHours(0, 0, 0, 0);
  return fecha;
}

/** Convocatorias desde hoy, por fecha, la primera de cada deporte. La primera es la de la hoja; el resto, «+N más». */
export function proximasConvocatorias(
  convocatorias: readonly ConvocatoriaDTO[] | null | undefined,
  ahora: Date
): ConvocatoriaProxima[] {
  const hoy = new Date(ahora);
  hoy.setHours(0, 0, 0, 0);
  const futuras = (convocatorias ?? [])
    .map((convocatoria) => ({ convocatoria, fecha: fechaConvocatoria(convocatoria?.fechaConvocatoria) }))
    .filter((c): c is ConvocatoriaProxima => c.fecha !== null && c.fecha.getTime() >= hoy.getTime())
    .sort((a, b) => a.fecha.getTime() - b.fecha.getTime());

  const porDeporte = new Map<string, ConvocatoriaProxima>();
  for (const c of futuras) {
    const clave = (c.convocatoria?.deporte || 'sin-deporte').toLowerCase().trim();
    if (!porDeporte.has(clave)) porDeporte.set(clave, c);
  }
  return [...porDeporte.values()];
}

/** «Sábado 23 de enero» o, si llega la hora, «Sábado 23 de enero, a las 10:00». */
export function textoFechaConvocatoria(fecha: Date, hora?: string | null): string {
  const dia = `${NOMBRES_DIA[fecha.getDay()]} ${fecha.getDate()} de ${MESES[fecha.getMonth()]}`;
  return hora ? `${dia}, a las ${hora}` : dia;
}

/** «23 de enero» (bloque 4: «Examen el 23 de enero»). */
export function textoDiaMes(fecha: Date): string {
  return `${fecha.getDate()} de ${MESES[fecha.getMonth()]}`;
}

/** «Dentro de 12 días», «Dentro de 1 día»; el mismo día, «Hoy». */
export function textoDentroDe(fecha: Date, ahora: Date): string {
  const dias = diasNaturalesHasta(fecha, ahora);
  if (dias <= 0) return 'Hoy';
  return `Dentro de ${dias} ${segunNumero(dias, 'día', 'días')}`;
}

/** Resumen del plegable con las demás convocatorias: «+1 más». */
export function textoMas(demas: number): string {
  return `+${demas} más`;
}

/** Lo que va en negrita tras «Te examinas de:»: «cinturón naranja» (nombre del grado siguiente del catálogo). */
export function textoTeExaminasDe(nombreSiguienteGrado: string | null | undefined): string | null {
  const nombre = nombreGradoEnFrase(nombreSiguienteGrado);
  return nombre ? `cinturón ${nombre}` : null;
}
