import {
  MaterialExamenDocumentoDTO,
  MaterialExamenDTO,
  MaterialExamenVideoDTO,
} from '../../../../interfaces/material-examen';
import { tipoLegible } from './documentos';

/**
 * Hoja «Material para preparar» de la pestaña Examen (boceto fase3-bloque4, `filasDe` y `pintarMaterial`): una lista de
 * filas en orden Temario, Vídeos, Material de apoyo y los grupos de repaso del API («Taeguks/Pumses de …»), cada una
 * con su grupo. Un grupo sin filas no sale. El tope de 8 filas cuenta todas las de todos los grupos (`TOPE_FILAS`).
 *
 * El reparto entre temario y material de apoyo es el de `materiales-examen-user.component.ts`
 * (`obtenerDocumentosCompatibles`, `esDocumentoPrincipal`): el documento de orden 0 o llamado «temario.*» es el temario;
 * si el API no manda documentos, el temario sale de `temario.downloadUrl`.
 */

export type TipoFilaMaterial = 'temario' | 'video' | 'apoyo';
export type AccionMaterial = 'ver' | 'descargar';

export const GRUPO_TEMARIO = 'Temario';
export const GRUPO_VIDEOS = 'Vídeos';
export const GRUPO_APOYO = 'Material de apoyo';

export interface FilaMaterial {
  grupo: string;
  tipo: TipoFilaMaterial;
  titulo: string;
  /** `p.doc-tipo`: «PDF», «Vídeo», «PDF · Solo se puede ver aquí». */
  tipoTexto: string;
  /** Temario: «Ver» (si se puede previsualizar) y «Descargar»; vídeos y apoyo: solo «Ver» (decisión del propietario 05/12); sin forma de verse, ninguna. */
  acciones: readonly AccionMaterial[];
  /** URL para verlo en el visor (documento o vídeo). */
  urlVer: string | null;
  /** Solo el temario. */
  urlDescargar: string | null;
  documento?: MaterialExamenDocumentoDTO;
  video?: MaterialExamenVideoDTO;
}

export interface GrupoMaterial {
  titulo: string;
  /** Filas del grupo con su posición en la lista completa (para el fallo por fila y el foco tras «Ver más»). */
  filas: Array<{ fila: FilaMaterial; indice: number }>;
}

const ACCIONES_TEMARIO: readonly AccionMaterial[] = ['ver', 'descargar'];
const ACCIONES_VER: readonly AccionMaterial[] = ['ver'];
const ACCIONES_DESCARGAR: readonly AccionMaterial[] = ['descargar'];
const SIN_ACCIONES: readonly AccionMaterial[] = [];

function esPdf(d: MaterialExamenDocumentoDTO): boolean {
  return (d.mimeType ?? '').toLowerCase().includes('pdf') || (d.fileName ?? '').toLowerCase().endsWith('.pdf');
}

/** ¿Se puede ver en el visor? Igual que `puedeMostrarDocumentoEnVisorIntegrado` de la vista vieja. */
function sePuedeVer(d: MaterialExamenDocumentoDTO): boolean {
  return !!d.previewable && !!d.openUrl && esPdf(d);
}

/** ¿Es el temario? (`esDocumentoPrincipal` de la vista vieja). */
export function esDocumentoPrincipal(documento: MaterialExamenDocumentoDTO | null | undefined): boolean {
  if (!documento) return false;
  const nombre = (documento.fileName || '').toLowerCase();
  return documento.order === 0 || nombre === 'temario.pdf' || nombre.startsWith('temario.');
}

/**
 * «Temario para cinturón amarillo-naranja» con el nombre del grado siguiente del catálogo, con la inicial en minúscula
 * como el boceto («negro 2.º DAN»; la vista vieja lo capitalizaba: «Amarillo-Naranja»). Sin grado siguiente, «Temario».
 */
export function tituloTemario(nombreSiguienteGrado: string | null | undefined): string {
  const nombre = (nombreSiguienteGrado ?? '').replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim();
  return nombre ? `Temario para cinturón ${nombre.charAt(0).toLowerCase()}${nombre.slice(1)}` : 'Temario';
}

/** Título de un documento sin `title`: el nombre del fichero sin extensión ni número de orden (`generarTituloDesdeArchivo`). */
function tituloDesdeArchivo(fileName: string): string {
  return fileName
    .replace(/\.[^.]+$/, '')
    .replace(/^\d{1,3}[_\-.\s]+/, '')
    .replace(/[_-]+/g, ' ')
    .trim();
}

function conDescarga(url: string): string {
  if (/[?&]download=/.test(url)) return url.replace(/([?&]download=)[^&]*/i, '$1true');
  return url.includes('?') ? `${url}&download=true` : `${url}?download=true`;
}

/** Todas las filas, en orden. `nombreSiguienteGrado`: nombre en el catálogo de `material.siguienteGrado`. */
export function filasMaterial(
  material: MaterialExamenDTO | null | undefined,
  nombreSiguienteGrado: string | null | undefined
): FilaMaterial[] {
  if (!material) return [];
  const filas: FilaMaterial[] = [];
  const documentos = (material.documentos ?? []).filter((d) => !!d?.openUrl || !!d?.downloadUrl);
  const titulo = tituloTemario(nombreSiguienteGrado);

  // Temario.
  if (documentos.length > 0) {
    for (const d of documentos.filter(esDocumentoPrincipal)) {
      const ver = sePuedeVer(d);
      filas.push({
        grupo: GRUPO_TEMARIO,
        tipo: 'temario',
        titulo,
        tipoTexto: tipoLegible(d.mimeType, d.fileName),
        acciones: ver ? ACCIONES_TEMARIO : ACCIONES_DESCARGAR,
        urlVer: ver ? d.openUrl : null,
        urlDescargar: d.downloadUrl || d.openUrl || null,
        documento: d,
      });
    }
  } else if (material.temario?.downloadUrl) {
    filas.push({
      grupo: GRUPO_TEMARIO,
      tipo: 'temario',
      titulo,
      tipoTexto: 'PDF',
      acciones: ACCIONES_TEMARIO,
      urlVer: material.temario.downloadUrl,
      urlDescargar: conDescarga(material.temario.downloadUrl),
    });
  }

  // Vídeos del grado.
  for (const v of material.videos ?? []) {
    filas.push(filaVideo(GRUPO_VIDEOS, v));
  }

  // Material de apoyo: los demás documentos; solo se ven en el visor.
  for (const d of documentos.filter((doc) => !esDocumentoPrincipal(doc))) {
    const ver = sePuedeVer(d);
    filas.push({
      grupo: GRUPO_APOYO,
      tipo: 'apoyo',
      titulo: d.title?.trim() || tituloDesdeArchivo(d.fileName || '') || 'Documento',
      tipoTexto: `${tipoLegible(d.mimeType, d.fileName)} · Solo se puede ver aquí`,
      acciones: ver ? ACCIONES_VER : SIN_ACCIONES,
      urlVer: ver ? d.openUrl : null,
      urlDescargar: null,
      documento: d,
    });
  }

  // Repaso de grados anteriores, un grupo por cada uno del API.
  for (const g of material.gruposVideosAnteriores ?? []) {
    for (const v of g?.videos ?? []) {
      filas.push(filaVideo(g.titulo, v));
    }
  }
  return filas;
}

function filaVideo(grupo: string, v: MaterialExamenVideoDTO): FilaMaterial {
  return {
    grupo,
    tipo: 'video',
    titulo: v.title,
    tipoTexto: 'Vídeo',
    acciones: ACCIONES_VER,
    urlVer: v.streamUrl || null,
    urlDescargar: null,
    video: v,
  };
}

/** Las primeras `visibles` filas agrupadas por su grupo (cabecera `h3` por grupo seguido). */
export function gruposMaterial(filas: readonly FilaMaterial[], visibles: number): GrupoMaterial[] {
  const grupos: GrupoMaterial[] = [];
  filas.slice(0, visibles).forEach((fila, indice) => {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.titulo === fila.grupo) ultimo.filas.push({ fila, indice });
    else grupos.push({ titulo: fila.grupo, filas: [{ fila, indice }] });
  });
  return grupos;
}
