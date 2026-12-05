import { MaterialExamenDocumentoDTO, MaterialExamenDTO, MaterialExamenVideoDTO } from '../../../../interfaces/material-examen';
import { filasVisibles, textoViendo } from './documentos';
import { filasMaterial, gruposMaterial, tituloTemario } from './material';

const video = (title: string, order = 1): MaterialExamenVideoDTO => ({ id: title, title, order, streamUrl: `/v/${title}` });
const doc = (title: string, order: number, fileName = `${order}_${title}.pdf`): MaterialExamenDocumentoDTO => ({
  id: title,
  fileName,
  title,
  order,
  mimeType: 'application/pdf',
  previewable: true,
  openUrl: `/d/${fileName}`,
  downloadUrl: `/d/${fileName}?download=true`,
});

function material(parcial: Partial<MaterialExamenDTO>): MaterialExamenDTO {
  return {
    deporte: 'TAEKWONDO',
    gradoActual: 'AMARILLO',
    siguienteGrado: 'AMARILLO_NARANJA',
    bloqueId: null,
    temario: null,
    documentos: [],
    videos: [],
    videosAnteriores: [],
    gruposVideosAnteriores: [],
    ...parcial,
  };
}

/** El material del estado «muchos» del boceto 4 (13 filas). */
const MUCHOS = material({
  documentos: [
    doc('Temario', 0, 'temario.pdf'),
    doc('Vocabulario coreano del examen', 1),
    doc('Cómo se saluda en el examen', 2),
    doc('Normas del examen de cinturón', 3),
    doc('Historia del taekwondo', 4),
  ],
  videos: ['Taeguk Ee Jang', 'Dollyo chagi (patada circular)', 'Combinación de defensa y ataque', 'Ap chagi con salto', 'Posiciones: ap kubi y dwit kubi'].map((t) => video(t)),
  gruposVideosAnteriores: [
    { grado: 'BLANCO', titulo: 'Taeguks/Pumses de Blanco', bloqueId: 'b1', videos: [video('Saludo y posición de firmes'), video('Kibon (técnica básica)')] },
    { grado: 'BLANCO_AMARILLO', titulo: 'Taeguks/Pumses de Blanco-amarillo', bloqueId: 'b2', videos: [video('Taeguk Il Jang')] },
    { grado: 'X', titulo: 'Grupo vacío', bloqueId: 'b3', videos: [] },
  ],
});

describe('Área de Moiskimdo · material de examen', () => {
  it('orden Temario, Vídeos, Material de apoyo y repaso; el grupo vacío no sale', () => {
    const filas = filasMaterial(MUCHOS, 'Amarillo-naranja');
    expect(filas.length).toBe(13);
    const grupos = gruposMaterial(filas, filas.length);
    expect(grupos.map((g) => g.titulo)).toEqual([
      'Temario',
      'Vídeos',
      'Material de apoyo',
      'Taeguks/Pumses de Blanco',
      'Taeguks/Pumses de Blanco-amarillo',
    ]);
  });

  it('textos y acciones por tipo', () => {
    const filas = filasMaterial(MUCHOS, 'Amarillo-naranja');
    expect(filas[0]).toEqual(
      jasmine.objectContaining({
        titulo: 'Temario para cinturón amarillo-naranja',
        tipoTexto: 'PDF',
        acciones: ['ver', 'descargar'],
        urlDescargar: '/d/temario.pdf?download=true',
      })
    );
    expect(filas[1]).toEqual(jasmine.objectContaining({ tipo: 'video', tipoTexto: 'Vídeo', acciones: ['ver'], urlDescargar: null }));
    expect(filas[6]).toEqual(
      jasmine.objectContaining({
        tipo: 'apoyo',
        titulo: 'Vocabulario coreano del examen',
        tipoTexto: 'PDF · Solo se puede ver aquí',
        acciones: ['ver'],
      })
    );
  });

  it('sin forma de verse: temario no previsualizable solo descarga; apoyo sin acciones', () => {
    const noVer = (d: MaterialExamenDocumentoDTO): MaterialExamenDocumentoDTO => ({ ...d, previewable: false });
    const filas = filasMaterial(
      material({ documentos: [noVer(doc('Temario', 0, 'temario.pdf')), noVer(doc('Apoyo', 1)), doc('Otro', 2)] }),
      'Amarillo'
    );
    expect(filas[0]).toEqual(jasmine.objectContaining({ acciones: ['descargar'], urlVer: null, urlDescargar: '/d/temario.pdf?download=true' }));
    expect(filas[1]).toEqual(jasmine.objectContaining({ tipo: 'apoyo', acciones: [], urlVer: null }));
    expect(filas[2]).toEqual(jasmine.objectContaining({ tipo: 'apoyo', acciones: ['ver'], urlVer: '/d/2_Otro.pdf' }));
  });

  it('tope de 8 contando todos los grupos: «Viendo 8 de 13»', () => {
    const filas = filasMaterial(MUCHOS, 'Amarillo-naranja');
    const visibles = filasVisibles(filas.length, false);
    const grupos = gruposMaterial(filas, visibles);
    expect(grupos.map((g) => [g.titulo, g.filas.length])).toEqual([
      ['Temario', 1],
      ['Vídeos', 5],
      ['Material de apoyo', 2],
    ]);
    expect(grupos[2].filas.map((f) => f.indice)).toEqual([6, 7]);
    expect(textoViendo(visibles, filas.length)).toBe('Viendo 8 de 13');
  });

  it('sin documentos, el temario sale de temario.downloadUrl', () => {
    const filas = filasMaterial(
      material({ temario: { fileName: 'temario.pdf', downloadUrl: '/t/temario' }, videos: [video('Jab y cross')] }),
      'Amarillo'
    );
    expect(filas.map((f) => [f.grupo, f.titulo])).toEqual([
      ['Temario', 'Temario para cinturón amarillo'],
      ['Vídeos', 'Jab y cross'],
    ]);
    expect(filas[0].urlVer).toBe('/t/temario');
    expect(filas[0].urlDescargar).toBe('/t/temario?download=true');
  });

  it('cinturón máximo (sin siguiente grado): «Temario»', () => {
    expect(tituloTemario(null)).toBe('Temario');
    expect(tituloTemario('Negro 2.º DAN')).toBe('Temario para cinturón negro 2.º DAN');
    expect(tituloTemario('AMARILLO-NARANJA')).toBe('Temario para cinturón amarillo-naranja');
    expect(tituloTemario('MARRÓN-NEGRO 3º PUM')).toBe('Temario para cinturón marrón-negro 3º PUM');
  });

  it('sin material, ninguna fila', () => {
    expect(filasMaterial(null, null)).toEqual([]);
    expect(filasMaterial(material({}), 'Amarillo')).toEqual([]);
  });
});
