import { Turno } from '../../../../interfaces/turno';
import { horaCorta } from '../../escaparate-moiskimdo/horarios/turnos-horario';
import { CodigoDeporteArea, deporteDeTurno, diasNaturalesHasta, NOMBRES_DIA, numeroDia, proximaClase } from './proxima-clase';

/**
 * «Esta semana» de la pestaña Clases (boceto fase3-bloque2, `pintarClases`): un día por cada día con clase, de lunes a
 * domingo; dentro del día, las clases por hora de inicio con los deportes mezclados. La siguiente clase desde `ahora`
 * lleva «Hoy» si es hoy o «Próxima» si no; es la misma que «Tu próxima clase» de Inicio (`proximaClase`), así las dos
 * pantallas no se contradicen.
 */

export type MarcaClase = 'Hoy' | 'Próxima';

export interface FilaClaseSemana {
  turno: Turno;
  /** «17:00». */
  inicio: string;
  /** «18:00». */
  fin: string;
  deporte: CodigoDeporteArea | null;
  /** Nombre del grupo (`grupoNombre`); `null` si no llega. */
  grupo: string | null;
  marca: MarcaClase | null;
}

export interface DiaClasesSemana {
  /** `Date.getDay()` del día (0 = domingo). */
  numero: number;
  /** «Lunes». */
  nombre: string;
  clases: FilaClaseSemana[];
}

/** Posición en la semana que empieza en lunes (lunes 0 … domingo 6). */
const posicionSemana = (numero: number): number => (numero + 6) % 7;

function minutos(hora: string | null): number {
  if (!hora) return Number.MAX_SAFE_INTEGER;
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
}

export function semanaDeClases(turnos: readonly Turno[] | null | undefined, ahora: Date): DiaClasesSemana[] {
  const proxima = proximaClase(turnos, ahora);
  const marcaProxima: MarcaClase | null = proxima ? (diasNaturalesHasta(proxima.inicio, ahora) === 0 ? 'Hoy' : 'Próxima') : null;

  const porDia = new Map<number, FilaClaseSemana[]>();
  for (const turno of turnos ?? []) {
    const numero = numeroDia(turno.diaSemana);
    const inicio = horaCorta(turno.horaInicio);
    const fin = horaCorta(turno.horaFin);
    if (numero === null || !inicio || !fin) continue;
    const lista = porDia.get(numero) ?? [];
    lista.push({
      turno,
      inicio,
      fin,
      deporte: deporteDeTurno(turno.tipoGrupo),
      grupo: turno.grupoNombre?.trim() || null,
      marca: proxima && proxima.turno === turno ? marcaProxima : null,
    });
    porDia.set(numero, lista);
  }

  return [...porDia.entries()]
    .sort(([a], [b]) => posicionSemana(a) - posicionSemana(b))
    .map(([numero, clases]) => ({
      numero,
      nombre: NOMBRES_DIA[numero],
      clases: clases.sort((a, b) => minutos(a.inicio) - minutos(b.inicio) || minutos(a.fin) - minutos(b.fin)),
    }));
}
