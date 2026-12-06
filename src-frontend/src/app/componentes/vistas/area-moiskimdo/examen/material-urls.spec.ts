import { MaterialExamenDTO } from '../../../../interfaces/material-examen';
import { ConstructorUrlsMaterial, normalizarUrlsMaterial } from './material-urls';

describe('normalizarUrlsMaterial (URL del material como la vista vieja)', () => {
  const urls: ConstructorUrlsMaterial = {
    obtenerUrlTemarioMaterialExamenAlumno: (a, d, download = false) =>
      `/api/alumnos/${a}/deportes/${d}/material-examen/temario${download ? '?download=true' : ''}`,
    obtenerUrlVideoMaterialExamenAlumno: (a, d, f) => `/api/alumnos/${a}/deportes/${d}/material-examen/videos/${f}`,
    obtenerUrlDocumentoMaterialExamenAlumno: (a, d, f, download = false) =>
      `/api/alumnos/${a}/deportes/${d}/material-examen/documentacion/${f}${download ? '?download=true' : ''}`,
  };

  const material = (): MaterialExamenDTO => ({
    deporte: 'TAEKWONDO',
    gradoActual: 'AMARILLO',
    siguienteGrado: 'AMARILLO_NARANJA',
    bloqueId: 'b1',
    temario: { fileName: 'temario.pdf', downloadUrl: 'interna' },
    documentos: [
      { id: 't', fileName: 'temario.pdf', title: 'T', order: 0, mimeType: 'application/pdf', previewable: true, openUrl: 'x', downloadUrl: 'x' },
      { id: 'v', fileName: 'vocabulario.pdf', title: 'Vocabulario', order: 1, mimeType: 'application/pdf', previewable: true, openUrl: 'x', downloadUrl: 'x' },
    ],
    videos: [{ id: 'v1.mp4', title: 'Taeguk Ee Jang', order: 1, streamUrl: 'interna' }],
    videosAnteriores: [],
    gruposVideosAnteriores: [{ grado: 'BLANCO_AMARILLO', titulo: 'Taeguks/Pumses de Blanco-amarillo', bloqueId: 'b0', videos: [{ id: 'a.mp4', title: 'Taeguk Il Jang', order: 1, streamUrl: '' }] }],
  });

  it('sin material, null', () => {
    expect(normalizarUrlsMaterial(null, 7, 'TAEKWONDO', urls)).toBeNull();
  });

  it('rehace temario, vídeos (también los de repaso) y documentos; el temario con su ruta propia', () => {
    const m = normalizarUrlsMaterial(material(), 7, 'TAEKWONDO', urls)!;
    expect(m.temario?.downloadUrl).toBe('/api/alumnos/7/deportes/TAEKWONDO/material-examen/temario?download=true');
    expect(m.videos[0].streamUrl).toBe('/api/alumnos/7/deportes/TAEKWONDO/material-examen/videos/v1.mp4');
    expect(m.gruposVideosAnteriores[0].videos[0].streamUrl).toBe('/api/alumnos/7/deportes/TAEKWONDO/material-examen/videos/a.mp4');
    expect(m.documentos[0].openUrl).toBe('/api/alumnos/7/deportes/TAEKWONDO/material-examen/temario');
    expect(m.documentos[0].downloadUrl).toBe('/api/alumnos/7/deportes/TAEKWONDO/material-examen/temario?download=true');
    expect(m.documentos[1].openUrl).toBe('/api/alumnos/7/deportes/TAEKWONDO/material-examen/documentacion/vocabulario.pdf');
    expect(m.documentos[1].downloadUrl).toBe('/api/alumnos/7/deportes/TAEKWONDO/material-examen/documentacion/vocabulario.pdf?download=true');
  });

  it('no toca el dato original (vive en la caché del área)', () => {
    const original = material();
    normalizarUrlsMaterial(original, 7, 'TAEKWONDO', urls);
    expect(original.videos[0].streamUrl).toBe('interna');
    expect(original.documentos[1].openUrl).toBe('x');
  });

  it('listas que no llegan quedan vacías', () => {
    const m = normalizarUrlsMaterial({ ...material(), videos: null as never, documentos: undefined as never }, 7, 'TAEKWONDO', urls)!;
    expect(m.videos).toEqual([]);
    expect(m.documentos).toEqual([]);
  });
});
