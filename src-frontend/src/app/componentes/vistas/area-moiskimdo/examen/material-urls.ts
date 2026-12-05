import { MaterialExamenDocumentoDTO, MaterialExamenDTO, MaterialExamenVideoDTO } from '../../../../interfaces/material-examen';

/**
 * Las URL del material de examen llegan del API sin armar (o con rutas internas): la vista vieja las rehace con
 * `EndpointsService.normalizarUrlsMaterialExamen` al pedir el material. El área pide el material con su propio servicio
 * (`AreaService.material`, sin normalizar), así que se rehacen aquí con las mismas reglas y los mismos constructores
 * públicos de `EndpointsService` (que cumple esta interfaz). Devuelve una copia: el dato cacheado no se toca.
 */
export interface ConstructorUrlsMaterial {
  obtenerUrlTemarioMaterialExamenAlumno(alumnoId: number, deporte: string, download?: boolean): string;
  obtenerUrlVideoMaterialExamenAlumno(alumnoId: number, deporte: string, videoFile: string): string;
  obtenerUrlDocumentoMaterialExamenAlumno(alumnoId: number, deporte: string, documentoFile: string, download?: boolean): string;
}

/** ¿Es el documento del temario? Regla de `esDocumentoTemarioMaterialExamen`: orden 0 y el fichero del temario. */
function esTemario(documento: MaterialExamenDocumentoDTO | null | undefined, temarioFileName: string | null | undefined): boolean {
  return !!documento && !!temarioFileName && documento.order === 0 && documento.fileName === temarioFileName;
}

export function normalizarUrlsMaterial(
  material: MaterialExamenDTO | null | undefined,
  alumnoId: number,
  deporte: string,
  urls: ConstructorUrlsMaterial
): MaterialExamenDTO | null {
  if (!material) return null;
  const video = (v: MaterialExamenVideoDTO): MaterialExamenVideoDTO => ({
    ...v,
    streamUrl: v?.id ? urls.obtenerUrlVideoMaterialExamenAlumno(alumnoId, deporte, v.id) : '',
  });
  const temarioFileName = material.temario?.fileName;
  return {
    ...material,
    temario: material.temario
      ? {
          ...material.temario,
          downloadUrl: material.temario.fileName
            ? urls.obtenerUrlTemarioMaterialExamenAlumno(alumnoId, deporte, true)
            : material.temario.downloadUrl,
        }
      : null,
    videos: Array.isArray(material.videos) ? material.videos.map(video) : [],
    videosAnteriores: Array.isArray(material.videosAnteriores) ? material.videosAnteriores.map(video) : [],
    gruposVideosAnteriores: Array.isArray(material.gruposVideosAnteriores)
      ? material.gruposVideosAnteriores.map((g) => ({ ...g, videos: Array.isArray(g?.videos) ? g.videos.map(video) : [] }))
      : [],
    documentos: Array.isArray(material.documentos)
      ? material.documentos.map((d) => ({
          ...d,
          openUrl: esTemario(d, temarioFileName)
            ? urls.obtenerUrlTemarioMaterialExamenAlumno(alumnoId, deporte)
            : d?.fileName
              ? urls.obtenerUrlDocumentoMaterialExamenAlumno(alumnoId, deporte, d.fileName)
              : '',
          downloadUrl: esTemario(d, temarioFileName)
            ? urls.obtenerUrlTemarioMaterialExamenAlumno(alumnoId, deporte, true)
            : d?.fileName
              ? urls.obtenerUrlDocumentoMaterialExamenAlumno(alumnoId, deporte, d.fileName, true)
              : '',
        }))
      : [],
  };
}
