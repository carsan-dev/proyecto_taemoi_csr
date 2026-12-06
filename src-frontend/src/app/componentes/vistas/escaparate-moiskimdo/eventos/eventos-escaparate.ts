// Lógica sin Angular de las páginas de eventos de la web de Moiskimdo (fase 2, boceto «fase2-bloque3»).

/** Evento tal como lo da la API pública (`GET /eventos` y `GET /eventos/{id}`). */
export interface EventoApi {
  id: number;
  titulo: string;
  descripcion: string;
  fechaEvento?: string | number[] | null;
  fotoEvento?: { id?: number | null; nombre?: string | null; url?: string | null } | null;
  documentos?: DocumentoApi[] | null;
  /** Solo en la lista; el detalle pide las fotos aparte (`GET /eventos/{id}/fotos`). */
  numeroFotos?: number | null;
}

export interface DocumentoApi {
  id: number;
  nombre: string;
  tipo: string;
}

export type EstadoFecha = 'proximo' | 'hoy' | 'realizado';

/** Lo que pintan el destacado, las tarjetas de la cartelera y la cabeza del detalle. */
export interface EventoVista {
  readonly id: number;
  readonly titulo: string;
  readonly descripcion: string;
  /** URL del cartel o `null` si el evento no tiene imagen. */
  readonly cartel: string | null;
  readonly fecha: FechaVista | null;
  /** «1 foto» / «12 fotos»; `null` sin fotos. */
  readonly fotos: string | null;
}

export interface FechaVista {
  readonly estado: EstadoFecha;
  /** «Próximo», «Hoy» o «Realizado» (como la vista vieja). */
  readonly etiqueta: string;
  /** «08 nov 2026». */
  readonly corta: string;
  /** «Domingo, 8 de noviembre de 2026». */
  readonly larga: string;
  /** «2026-11-08», para `<time datetime>` y el JSON-LD. */
  readonly iso: string;
}

/** La cartelera enseña al principio 11 eventos (el destacado incluido) y «Cargar más eventos» añade 9, como hoy. */
export const PRIMER_LOTE = 11;
export const LOTE = 9;

/** Ancho que se pide para los carteles del listado y del detalle (hoy la API no reduce los WebP; no se depende de ello). */
export const ANCHO_CARTEL_LISTADO = 720;
export const ANCHO_CARTEL_DETALLE = 1280;

const CORTA = new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
const LARGA = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** «2026-11-08» o `[2026, 11, 8]` a fecha local a medianoche; cualquier otra cosa (o una fecha imposible), `null`. */
export function parsearFechaEvento(valor: unknown): Date | null {
  let partes: number[];
  if (typeof valor === 'string' && valor.trim()) {
    const m = valor.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) {
      return null;
    }
    partes = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else if (Array.isArray(valor) && valor.length >= 3) {
    partes = [Number(valor[0]), Number(valor[1]), Number(valor[2])];
  } else {
    return null;
  }
  const [a, m, d] = partes;
  if (partes.some((n) => Number.isNaN(n))) {
    return null;
  }
  const fecha = new Date(a, m - 1, d);
  if (fecha.getFullYear() !== a || fecha.getMonth() !== m - 1 || fecha.getDate() !== d) {
    return null;
  }
  fecha.setHours(0, 0, 0, 0);
  return fecha;
}

/** Próximo / Hoy / Realizado respecto al día de `hoy` (se ignora la hora). */
export function estadoFecha(fecha: Date, hoy: Date): EstadoFecha {
  const dia = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime();
  if (fecha.getTime() === dia) {
    return 'hoy';
  }
  return fecha.getTime() > dia ? 'proximo' : 'realizado';
}

const ETIQUETAS: Record<EstadoFecha, string> = { proximo: 'Próximo', hoy: 'Hoy', realizado: 'Realizado' };

export function fechaVista(valor: unknown, hoy: Date): FechaVista | null {
  const fecha = parsearFechaEvento(valor);
  if (!fecha) {
    return null;
  }
  const estado = estadoFecha(fecha, hoy);
  const larga = LARGA.format(fecha);
  return {
    estado,
    etiqueta: ETIQUETAS[estado],
    corta: CORTA.format(fecha).replace('.', ''),
    larga: larga.charAt(0).toUpperCase() + larga.slice(1),
    iso: `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`,
  };
}

/** Pone (o sustituye) un parámetro en la URL. */
export function conParametro(url: string, clave: string, valor: string): string {
  const seguro = encodeURIComponent(valor);
  const patron = new RegExp(`([?&])${clave}=[^&]*`);
  if (patron.test(url)) {
    return url.replace(patron, `$1${clave}=${seguro}`);
  }
  return `${url}${url.includes('?') ? '&' : '?'}${clave}=${seguro}`;
}

/** URL del cartel con el ancho pedido y la versión (id de la foto) para no servir uno viejo de caché, como hoy. */
export function urlCartel(evento: Pick<EventoApi, 'fotoEvento'>, ancho?: number): string | null {
  const url = evento.fotoEvento?.url;
  if (!url) {
    return null;
  }
  const version = String(evento.fotoEvento?.id ?? evento.fotoEvento?.nombre ?? '0');
  return conParametro(ancho ? conParametro(url, 'w', String(Math.floor(ancho))) : url, 'v', version);
}

/** «1 foto» / «24 fotos»; sin fotos (o un valor raro), `null`. */
export function textoFotos(numero: unknown): string | null {
  const n = Number(numero);
  if (!Number.isFinite(n) || n <= 0) {
    return null;
  }
  return n === 1 ? '1 foto' : `${n} fotos`;
}

export function eventoVista(evento: EventoApi, hoy: Date, ancho = ANCHO_CARTEL_LISTADO): EventoVista {
  return {
    id: evento.id,
    titulo: (evento.titulo ?? '').trim(),
    descripcion: (evento.descripcion ?? '').trim(),
    cartel: urlCartel(evento, ancho),
    fecha: fechaVista(evento.fechaEvento, hoy),
    fotos: textoFotos(evento.numeroFotos),
  };
}

/** Cuántos eventos se ven tras `cargas` pulsaciones de «Cargar más eventos». */
export function visibles(total: number, cargas: number): number {
  return Math.min(Math.max(0, total), PRIMER_LOTE + Math.max(0, cargas) * LOTE);
}

// ───────── Documentos adjuntos (misma lógica que la vista vieja) ─────────

const mimeDe = (tipo: string | null | undefined) => (tipo ?? '').split(';')[0].trim().toLowerCase();

const PREVISUALIZABLES = new Set(['application/pdf', 'text/plain', 'text/csv', 'application/json', 'text/xml', 'application/xml']);

/** Imágenes, PDF y texto se abren en una pestaña; el resto solo se descarga. */
export function esPrevisualizable(tipo: string | null | undefined): boolean {
  const mime = mimeDe(tipo);
  return !!mime && (mime.startsWith('image/') || PREVISUALIZABLES.has(mime));
}

/** La etiqueta del icono de papel: PDF, DOC, XLS o la extensión de la imagen. */
export function tipoCorto(tipo: string | null | undefined, nombre: string | null | undefined): string {
  const mime = mimeDe(tipo);
  if (mime.includes('pdf')) {
    return 'PDF';
  }
  if (mime.includes('image')) {
    const ext = (nombre ?? '').includes('.') ? (nombre ?? '').split('.').pop() : '';
    return (ext || 'IMG').toUpperCase().slice(0, 4);
  }
  if (mime.includes('excel') || mime.includes('spreadsheet')) {
    return 'XLS';
  }
  return 'DOC';
}

const EXTENSIONES: Record<string, string> = {
  'application/pdf': 'pdf',
  'text/csv': 'csv',
  'text/plain': 'txt',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
};

/** Nombre del fichero descargado: el suyo, o «documento» y la extensión del tipo si le falta. */
export function nombreDescarga(nombre: string | null | undefined, tipo: string | null | undefined): string {
  const base = (nombre ?? '').trim() || 'documento';
  if (base.includes('.')) {
    return base;
  }
  const ext = EXTENSIONES[mimeDe(tipo)];
  return ext ? `${base}.${ext}` : base;
}

// ───────── Mosaico de fotos (misma regla que la galería vieja) ─────────

/** Casillas del mosaico: la grande de 2×2 y 8 pequeñas (tres filas de cuatro columnas sin huecos). */
export const MAX_MINIATURAS = 9;
export const ANCHO_MINIATURA = 640;

export interface Casilla {
  readonly indice: number;
  /** Columnas y filas que ocupa en el mosaico de 4 columnas (escritorio). */
  readonly columnas: 1 | 2 | 4;
  readonly filas: 1 | 2 | 3;
  /** En móvil (2 columnas) ocupa la fila entera: la primera y la última si quedaría sola. */
  readonly ancha: boolean;
  /** Fotos que no caben contando la de la casilla («+N»); solo en la novena cuando hay más de nueve. */
  readonly resto: number;
}

/**
 * Reparto del mosaico de 4 columnas: la primera ocupa 2×2 y las demás rellenan el resto sin huecos (a la derecha
 * 2×2 casillas y debajo una fila completa). En móvil, 2 columnas: la primera a lo ancho y las demás de dos en dos.
 */
export function casillasMosaico(total: number): Casilla[] {
  const n = Math.min(Math.max(0, total), MAX_MINIATURAS);
  const casillas: Casilla[] = [];
  for (let i = 0; i < n; i++) {
    let columnas: 1 | 2 | 4 = 1;
    let filas: 1 | 2 | 3 = 1;
    if (n === 1) {
      columnas = 4;
      filas = 3;
    } else if (i === 0) {
      columnas = 2;
      filas = 2;
    } else {
      const otras = n - 1;
      const j = i - 1;
      if (otras === 1) {
        columnas = 2;
        filas = 2;
      } else if (otras === 2 || (otras === 3 && j === 0)) {
        columnas = 2;
      } else if (otras > 4 && j >= 4) {
        const enFila = otras - 4;
        if (enFila === 1) {
          columnas = 4;
        } else if (enFila === 2 || (enFila === 3 && j === otras - 1)) {
          columnas = 2;
        }
      }
    }
    const ancha = i === 0 || (i === n - 1 && (n - 1) % 2 === 1);
    const resto = i === MAX_MINIATURAS - 1 && total > MAX_MINIATURAS ? total - (MAX_MINIATURAS - 1) : 0;
    casillas.push({ indice: i, columnas, filas, ancha, resto });
  }
  return casillas;
}
