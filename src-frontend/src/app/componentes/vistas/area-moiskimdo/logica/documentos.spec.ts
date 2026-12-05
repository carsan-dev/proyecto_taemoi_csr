import {
  esPrevisualizable,
  filasVisibles,
  iconoDocumento,
  llevaContador,
  nombreDescarga,
  textoViendo,
  tipoLegible,
} from './documentos';

const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

describe('Área de Moiskimdo · documentos', () => {
  it('tipo legible desde el MIME (ejemplos del boceto 2)', () => {
    expect(tipoLegible('application/pdf')).toBe('PDF');
    expect(tipoLegible('application/pdf; charset=binary')).toBe('PDF');
    expect(tipoLegible('image/jpeg')).toBe('Imagen');
    expect(tipoLegible(WORD)).toBe('Word');
    expect(tipoLegible('application/msword')).toBe('Word');
    expect(tipoLegible('text/plain')).toBe('Documento');
  });

  it('sin MIME, por la extensión del nombre', () => {
    expect(tipoLegible(null, 'ficha.PDF')).toBe('PDF');
    expect(tipoLegible('', 'foto.png')).toBe('Imagen');
    expect(tipoLegible(undefined, 'normas.docx')).toBe('Word');
    expect(tipoLegible(undefined, 'sin-extension')).toBe('Documento');
  });

  it('icono por tipo', () => {
    expect(iconoDocumento('PDF')).toBe('pdf');
    expect(iconoDocumento('Imagen')).toBe('imagen');
    expect(iconoDocumento('Word')).toBe('texto');
    expect(iconoDocumento('Documento')).toBe('texto');
  });

  it('«Ver» solo en PDF, imagen y texto (como la vista vieja)', () => {
    expect(esPrevisualizable('application/pdf')).toBeTrue();
    expect(esPrevisualizable('image/jpeg')).toBeTrue();
    expect(esPrevisualizable('text/plain')).toBeTrue();
    expect(esPrevisualizable(WORD)).toBeFalse();
    expect(esPrevisualizable(null)).toBeFalse();
  });

  it('nombre de descarga con la extensión del MIME si no la trae', () => {
    expect(nombreDescarga('Ficha de inscripción 2026-2027', 'application/pdf')).toBe('Ficha de inscripción 2026-2027.pdf');
    expect(nombreDescarga('Diploma', 'image/jpeg')).toBe('Diploma.jpg');
    expect(nombreDescarga('Normas de la escuela', WORD)).toBe('Normas de la escuela.docx');
    expect(nombreDescarga('autorizacion.pdf', 'application/pdf')).toBe('autorizacion.pdf');
    expect(nombreDescarga('  ', null)).toBe('documento');
  });

  it('tope de 8 y «Viendo 8 de 13» (estado «muchos»)', () => {
    expect(filasVisibles(13, false)).toBe(8);
    expect(filasVisibles(13, true)).toBe(13);
    expect(filasVisibles(4, false)).toBe(4);
    expect(llevaContador(13)).toBeTrue();
    expect(llevaContador(8)).toBeFalse();
    expect(textoViendo(8, 13)).toBe('Viendo 8 de 13');
    expect(textoViendo(13, 13)).toBe('Viendo 13 de 13');
  });
});
