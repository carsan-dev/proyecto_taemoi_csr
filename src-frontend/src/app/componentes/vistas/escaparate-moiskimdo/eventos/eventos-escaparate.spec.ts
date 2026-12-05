import {
  casillasMosaico,
  esPrevisualizable,
  estadoFecha,
  eventoVista,
  fechaVista,
  nombreDescarga,
  parsearFechaEvento,
  textoFotos,
  tipoCorto,
  urlCartel,
  visibles,
} from './eventos-escaparate';

describe('eventos-escaparate (lógica de las páginas de eventos)', () => {
  const HOY = new Date(2026, 11, 5, 18, 30);

  describe('fechas', () => {
    it('lee «aaaa-mm-dd» y [a, m, d]; descarta lo imposible', () => {
      expect(parsearFechaEvento('2026-11-08')?.getTime()).toBe(new Date(2026, 10, 8).getTime());
      expect(parsearFechaEvento([2026, 11, 8])?.getTime()).toBe(new Date(2026, 10, 8).getTime());
      expect(parsearFechaEvento('2026-02-30')).toBeNull();
      expect(parsearFechaEvento('8/11/2026')).toBeNull();
      expect(parsearFechaEvento(null)).toBeNull();
      expect(parsearFechaEvento('')).toBeNull();
    });

    it('Próximo / Hoy / Realizado respecto al día (sin la hora)', () => {
      expect(estadoFecha(new Date(2026, 11, 5), HOY)).toBe('hoy');
      expect(estadoFecha(new Date(2026, 11, 6), HOY)).toBe('proximo');
      expect(estadoFecha(new Date(2026, 11, 4), HOY)).toBe('realizado');
    });

    it('fecha corta sin punto, larga con mayúscula e ISO', () => {
      const f = fechaVista('2026-11-08', HOY)!;
      expect(f.etiqueta).toBe('Realizado');
      expect(f.corta).toBe('08 nov 2026');
      expect(f.larga).toBe('Domingo, 8 de noviembre de 2026');
      expect(f.iso).toBe('2026-11-08');
      expect(fechaVista(null, HOY)).toBeNull();
    });
  });

  describe('cartel y fotos', () => {
    it('URL del cartel con ancho y versión; sin imagen, null', () => {
      const foto = { fotoEvento: { id: 7, url: 'http://api/eventos/3/imagen' } };
      expect(urlCartel(foto, 720)).toBe('http://api/eventos/3/imagen?w=720&v=7');
      expect(urlCartel(foto)).toBe('http://api/eventos/3/imagen?v=7');
      expect(urlCartel({ fotoEvento: { id: 7, url: 'http://api/x?w=100' } }, 1280)).toBe('http://api/x?w=1280&v=7');
      expect(urlCartel({ fotoEvento: null })).toBeNull();
    });

    it('«1 foto» / «N fotos»; sin fotos, null', () => {
      expect(textoFotos(1)).toBe('1 foto');
      expect(textoFotos(24)).toBe('24 fotos');
      expect(textoFotos(0)).toBeNull();
      expect(textoFotos(undefined)).toBeNull();
    });

    it('la vista del evento recorta espacios del título y del texto', () => {
      const v = eventoVista({ id: 1, titulo: ' Copa ', descripcion: ' Texto \n', numeroFotos: 2 }, HOY);
      expect(v.titulo).toBe('Copa');
      expect(v.descripcion).toBe('Texto');
      expect(v.fotos).toBe('2 fotos');
      expect(v.cartel).toBeNull();
      expect(v.fecha).toBeNull();
    });
  });

  it('cartelera: 11 al principio y 9 más por cada «Cargar más», sin pasar del total', () => {
    expect(visibles(38, 0)).toBe(11);
    expect(visibles(38, 1)).toBe(20);
    expect(visibles(38, 3)).toBe(38);
    expect(visibles(38, 4)).toBe(38);
    expect(visibles(5, 0)).toBe(5);
    expect(visibles(0, 0)).toBe(0);
  });

  describe('documentos', () => {
    it('previsualizables: imágenes, PDF y texto', () => {
      expect(esPrevisualizable('application/pdf')).toBeTrue();
      expect(esPrevisualizable('image/png')).toBeTrue();
      expect(esPrevisualizable('text/plain; charset=utf-8')).toBeTrue();
      expect(esPrevisualizable('application/msword')).toBeFalse();
      expect(esPrevisualizable('')).toBeFalse();
    });

    it('etiqueta del tipo', () => {
      expect(tipoCorto('application/pdf', 'a.pdf')).toBe('PDF');
      expect(tipoCorto('image/jpeg', 'foto.jpeg')).toBe('JPEG');
      expect(tipoCorto('image/png', 'sinextension')).toBe('IMG');
      expect(tipoCorto('application/vnd.ms-excel', 'a.xls')).toBe('XLS');
      expect(tipoCorto('application/msword', 'a.doc')).toBe('DOC');
    });

    it('nombre de descarga: el suyo o con la extensión del tipo', () => {
      expect(nombreDescarga('circular.pdf', 'application/pdf')).toBe('circular.pdf');
      expect(nombreDescarga('circular', 'application/pdf')).toBe('circular.pdf');
      expect(nombreDescarga('', 'text/csv')).toBe('documento.csv');
      expect(nombreDescarga('raro', 'application/x-raro')).toBe('raro');
    });
  });

  describe('mosaico', () => {
    it('hasta 9 casillas y «+N» en la novena', () => {
      const c = casillasMosaico(12);
      expect(c.length).toBe(9);
      expect(c[8].resto).toBe(4);
      expect(c.slice(0, 8).every((x) => x.resto === 0)).toBeTrue();
      expect(casillasMosaico(9)[8].resto).toBe(0);
    });

    it('la primera ocupa 2×2 y con 9 no quedan huecos en 4 columnas', () => {
      const c = casillasMosaico(9);
      expect([c[0].columnas, c[0].filas]).toEqual([2, 2]);
      const area = c.reduce((s, x) => s + x.columnas * x.filas, 0);
      expect(area).toBe(12);
    });

    it('rellena 4 columnas sin huecos con cualquier número de fotos', () => {
      for (let n = 2; n <= 9; n++) {
        const area = casillasMosaico(n).reduce((s, x) => s + x.columnas * x.filas, 0);
        expect(area % 4).withContext(`${n} fotos`).toBe(0);
      }
    });

    it('en móvil, la primera y la última que quedaría sola van a lo ancho', () => {
      expect(casillasMosaico(4).map((x) => x.ancha)).toEqual([true, false, false, true]);
      expect(casillasMosaico(3).map((x) => x.ancha)).toEqual([true, false, false]);
      expect(casillasMosaico(1).map((x) => [x.ancha, x.columnas, x.filas])).toEqual([[true, 4, 3]]);
    });
  });
});
