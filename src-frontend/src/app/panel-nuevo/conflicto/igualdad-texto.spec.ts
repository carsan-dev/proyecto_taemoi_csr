import { mismoTexto, textoComparable } from './igualdad-texto';

describe('igualdad de textos libres (pieza 5)', () => {
  it('vacío, nulo y solo espacios son lo mismo: no hay texto', () => {
    for (const vacio of [null, undefined, '', '   ', '\r\n', '\n\t ']) {
      expect(textoComparable(vacio)).withContext(JSON.stringify(vacio)).toBeNull();
      expect(mismoTexto(vacio, null)).toBeTrue();
    }
  });

  it('no cuentan los espacios de los extremos ni el tipo de salto de línea', () => {
    expect(textoComparable(' Alergia\r\nal polen \r\n')).toBe('Alergia\nal polen');
    expect(mismoTexto(' Alergia\r\nal polen \r\n', 'Alergia\nal polen')).toBeTrue();
  });

  it('lo demás sí cuenta: mayúsculas, tildes, espacios de dentro y líneas en blanco', () => {
    for (const [a, b] of [
      ['Nota', 'nota'],
      ['Alérgico', 'Alergico'],
      ['dos  espacios', 'dos espacios'],
      ['una\n\notra', 'una\notra'],
      ['Nota', ''],
    ]) {
      expect(mismoTexto(a, b)).withContext(`${JSON.stringify(a)} y ${JSON.stringify(b)}`).toBeFalse();
    }
  });
});
