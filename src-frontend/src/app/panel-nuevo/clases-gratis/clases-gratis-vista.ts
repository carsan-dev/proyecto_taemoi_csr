import { NOMBRES_CLASE } from '../../componentes/vistas/escaparate-moiskimdo/escaparate-reserva/vale-clase-gratis';
import { AceptacionClaseGratis, FiltrosAceptaciones } from './aceptaciones-clase-gratis.service';

/** Como el registro de acciones y Alumnos: 25 por página, numeradas. */
export const TAMANO_PAGINA = 25;
/** Espera tras la última tecla del buscador antes de pedir la lista. */
export const ESPERA_BUSQUEDA_MS = 300;
/** Las aceptaciones se borran solas a los cinco años. */
export const ANIOS_CONSERVACION = 5;
/** La hora de la escuela: la de la web que recoge las aceptaciones (Moiskimdo). */
export const ZONA_ESCUELA = 'Europe/Madrid';

export const TEXTO_SIN_CLASE = 'Aún no lo sé';
export const TEXTO_SIN_EDAD = 'edad sin indicar';

export function filtrosVacios(): FiltrosAceptaciones {
  return { texto: '', desde: null, hasta: null };
}

export function hayFiltros(f: FiltrosAceptaciones): boolean {
  return !!f.texto.trim() || !!f.desde || !!f.hasta;
}

/** «Desde» después de «Hasta». */
export function fechasCruzadas(f: Pick<FiltrosAceptaciones, 'desde' | 'hasta'>): boolean {
  return !!f.desde && !!f.hasta && f.desde > f.hasta;
}

/** Lo que se pide: con las fechas cruzadas no se filtra por fecha (se avisa bajo los campos, como el boceto). */
export function filtrosParaConsulta(f: FiltrosAceptaciones): FiltrosAceptaciones {
  const texto = f.texto.trim();
  return fechasCruzadas(f) ? { texto, desde: null, hasta: null } : { texto, desde: f.desde, hasta: f.hasta };
}

/** «0007». */
export function numeroVale(numero: number): string {
  return String(numero).padStart(4, '0');
}

/** El nombre visible de la clase (el de los chips de la web); sin clase o `nose`, «Aún no lo sé». Una clave desconocida, tal cual. */
export function nombreClase(clase: string | null | undefined): string | null {
  if (!clase || clase === 'nose') {
    return null;
  }
  return (NOMBRES_CLASE as Readonly<Record<string, string>>)[clase] ?? clase;
}

export function textoEdad(edad: number | null | undefined): string {
  return edad == null ? TEXTO_SIN_EDAD : `${edad} ${edad === 1 ? 'año' : 'años'}`;
}

/** Un teléfono de 9 cifras, en tres grupos («688 000 898»); el correo, tal cual. */
export function contactoVisible(contacto: string | null | undefined): string {
  const valor = (contacto ?? '').trim();
  return /^\d{9}$/.test(valor) ? `${valor.slice(0, 3)} ${valor.slice(3, 6)} ${valor.slice(6)}` : valor;
}

// ---------------------------------------------------------------------------------------------------- fechas (Madrid)

export interface Momento {
  anio: number;
  mes: number;
  dia: number;
  /** «10:30». */
  hora: string;
}

const FORMATO_MADRID = new Intl.DateTimeFormat('es-ES', {
  timeZone: ZONA_ESCUELA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const dos = (n: number): string => String(n).padStart(2, '0');

/** El día y la hora en Madrid de un instante ISO (con desfase) o una fecha; `null` si no se puede leer. */
export function enMadrid(valor: string | Date | null | undefined): Momento | null {
  if (!valor) {
    return null;
  }
  const f = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(f.getTime())) {
    return null;
  }
  const partes = Object.fromEntries(FORMATO_MADRID.formatToParts(f).map((p) => [p.type, p.value]));
  return {
    anio: Number(partes['year']),
    mes: Number(partes['month']),
    dia: Number(partes['day']),
    hora: `${partes['hour']}:${partes['minute']}`,
  };
}

function claveDia(m: Pick<Momento, 'anio' | 'mes' | 'dia'>): string {
  return `${m.anio}-${dos(m.mes)}-${dos(m.dia)}`;
}

/** «AAAA-MM-DD» del día de Madrid (el valor de un `<input type="date">`), no el del UTC. */
export function fechaHoyMadrid(ahora: Date = new Date()): string {
  const m = enMadrid(ahora);
  return m ? claveDia(m) : '';
}

/** «15/03/2027». */
export function fechaDia(m: Pick<Momento, 'anio' | 'mes' | 'dia'>): string {
  return `${dos(m.dia)}/${dos(m.mes)}/${m.anio}`;
}

/** La lista: «Hoy», «Ayer» o «15/03/2027» (días de Madrid). */
export function diaCorto(aceptadaEn: string, ahora: Date = new Date()): string {
  const m = enMadrid(aceptadaEn);
  const hoy = enMadrid(ahora);
  if (!m || !hoy) {
    return '-';
  }
  const clave = claveDia(m);
  if (clave === claveDia(hoy)) {
    return 'Hoy';
  }
  const ayer = new Date(Date.UTC(hoy.anio, hoy.mes - 1, hoy.dia - 1));
  if (clave === claveDia({ anio: ayer.getUTCFullYear(), mes: ayer.getUTCMonth() + 1, dia: ayer.getUTCDate() })) {
    return 'Ayer';
  }
  return fechaDia(m);
}

/** «10:30» en Madrid. */
export function horaMadrid(aceptadaEn: string): string {
  return enMadrid(aceptadaEn)?.hora ?? '-';
}

/** «15/03/2027» en Madrid. */
export function fechaMadrid(aceptadaEn: string): string {
  const m = enMadrid(aceptadaEn);
  return m ? fechaDia(m) : '-';
}

/**
 * «Se borra sola el …»: el día de Madrid de la aceptación más cinco años. Un 29 de febrero pasa al 28 (como
 * `LocalDate.plusYears` del servidor).
 */
export function fechaBorrado(aceptadaEn: string): string {
  const m = enMadrid(aceptadaEn);
  if (!m) {
    return '-';
  }
  const anio = m.anio + ANIOS_CONSERVACION;
  const ultimoDelMes = new Date(Date.UTC(anio, m.mes, 0)).getUTCDate();
  return fechaDia({ anio, mes: m.mes, dia: Math.min(m.dia, ultimoDelMes) });
}

/** La fila: «Para sí» o «Para Lucía Pérez, 8 años». */
export function paraQuien(a: Pick<AceptacionClaseGratis, 'quien' | 'participante' | 'edad'>): string {
  return a.quien === 'peque' ? `Para ${a.participante ?? ''}, ${textoEdad(a.edad)}` : 'Para sí';
}

/** El aviso bajo «Desde» y «Hasta» si se cruzan. */
export const MENSAJE_FECHAS_CRUZADAS = '«Desde» va antes que «Hasta». Cambia una de las dos fechas.';

/** El subtítulo, antes del contador. */
export const SUBTITULO = 'Responsabilidad aceptada al pedir la clase gratis en la web. Se borra sola a los cinco años.';
