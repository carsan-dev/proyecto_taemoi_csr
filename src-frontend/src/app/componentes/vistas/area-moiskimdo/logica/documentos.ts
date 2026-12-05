/**
 * Documentos del alumno en el área (boceto fase3-bloque2, `tipoDoc`, `nombreFichero`, `pintarDocumentos`): tipo legible
 * en lugar del MIME en crudo, si se puede ver en otra pestaña (`esDocumentoPrevisualizable` de la vista vieja) y el
 * nombre con el que se descarga (`obtenerNombreDescarga`). También el tope de 8 filas y su contador, que comparte la
 * hoja de material de examen.
 */

export type TipoLegible = 'PDF' | 'Imagen' | 'Word' | 'Documento';
/** Icono de la fila (`span.doc-icono`): `docPdf`, `docImagen` o `docTexto` del boceto. */
export type IconoDocumento = 'pdf' | 'imagen' | 'texto';

/** Filas que se ven antes de «Ver más …» (documentos y material de examen). */
export const TOPE_FILAS = 8;

function mimeLimpio(mimeType: string | null | undefined): string {
  return (mimeType ?? '').split(';')[0].trim().toLowerCase();
}

function extension(nombre: string | null | undefined): string {
  const m = /\.([a-z0-9]+)$/i.exec((nombre ?? '').trim());
  return m ? m[1].toLowerCase() : '';
}

/** «PDF», «Imagen», «Word» o «Documento». Sin MIME, por la extensión del nombre. */
export function tipoLegible(mimeType: string | null | undefined, nombre?: string | null): TipoLegible {
  const mime = mimeLimpio(mimeType);
  if (mime) {
    if (mime === 'application/pdf') return 'PDF';
    if (mime.startsWith('image/')) return 'Imagen';
    if (mime.includes('word')) return 'Word';
    return 'Documento';
  }
  const ext = extension(nombre);
  if (ext === 'pdf') return 'PDF';
  if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) return 'Imagen';
  if (ext === 'doc' || ext === 'docx') return 'Word';
  return 'Documento';
}

export function iconoDocumento(tipo: TipoLegible): IconoDocumento {
  return tipo === 'PDF' ? 'pdf' : tipo === 'Imagen' ? 'imagen' : 'texto';
}

/** ¿Se puede ver en otra pestaña? PDF, imágenes y texto (`esDocumentoPrevisualizable` de la vista vieja). */
export function esPrevisualizable(mimeType: string | null | undefined): boolean {
  const mime = mimeLimpio(mimeType);
  if (!mime) {
    return false;
  }
  if (mime.startsWith('image/')) {
    return true;
  }
  switch (mime) {
    case 'application/pdf':
    case 'text/plain':
    case 'text/csv':
    case 'application/json':
    case 'text/xml':
    case 'application/xml':
      return true;
    default:
      return false;
  }
}

function extensionDesdeMime(mimeType: string | null | undefined): string | null {
  switch (mimeLimpio(mimeType)) {
    case 'application/pdf':
      return 'pdf';
    case 'text/csv':
      return 'csv';
    case 'text/plain':
      return 'txt';
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    case 'application/msword':
      return 'doc';
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return 'docx';
    case 'application/vnd.ms-excel':
      return 'xls';
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
      return 'xlsx';
    default:
      return null;
  }
}

/** Nombre del fichero descargado: el del documento y, si no trae extensión, la de su MIME. */
export function nombreDescarga(nombre: string | null | undefined, mimeType: string | null | undefined): string {
  const base = (nombre ?? '').trim() || 'documento';
  if (base.includes('.')) {
    return base;
  }
  const ext = extensionDesdeMime(mimeType);
  return ext ? `${base}.${ext}` : base;
}

/** Cuántas filas se ven: el tope hasta que se pulsa «Ver más …»; después, todas. */
export function filasVisibles(total: number, todas: boolean): number {
  return todas ? total : Math.min(total, TOPE_FILAS);
}

/** ¿Lleva la lista contador y botón? Solo si pasa del tope (y el contador sigue tras «Ver más»: «Viendo 13 de 13»). */
export function llevaContador(total: number): boolean {
  return total > TOPE_FILAS;
}

/** «Viendo 8 de 13». */
export function textoViendo(visibles: number, total: number): string {
  return `Viendo ${visibles} de ${total}`;
}
