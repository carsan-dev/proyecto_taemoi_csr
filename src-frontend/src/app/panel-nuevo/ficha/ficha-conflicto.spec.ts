import { DATOS_OBSERVACIONES, observacionesDe } from './ficha-conflicto';

describe('conflicto en la ficha: observaciones (pieza 5)', () => {
  const [dato] = DATOS_OBSERVACIONES;

  it('de una lectura, las observaciones tal cual; sin ellas, vacías', () => {
    expect(observacionesDe({ observaciones: ' Nota\r\nficticia ' })).toEqual({ observaciones: ' Nota\r\nficticia ' });
    expect(observacionesDe({ observaciones: null })).toEqual({ observaciones: '' });
    expect(observacionesDe({})).toEqual({ observaciones: '' });
  });

  it('un solo dato, comparado como la API', () => {
    expect(DATOS_OBSERVACIONES.length).toBe(1);
    expect(dato.campos).toEqual(['observaciones']);
    expect(dato.iguales!({ observaciones: 'a\r\nb ' }, { observaciones: 'a\nb' })).toBeTrue();
    expect(dato.iguales!({ observaciones: 'a' }, { observaciones: '' })).toBeFalse();
  });

  it('se enseñan como texto largo, y vacías se dice', () => {
    expect(dato.etiqueta).toBe('Observaciones');
    expect(dato.mostrar({ observaciones: ' Nota ficticia ' })).toEqual({ texto: 'Nota ficticia', largo: true });
    expect(dato.mostrar({ observaciones: ' \n ' })).toEqual({ texto: 'Sin observaciones', largo: true });
  });
});
