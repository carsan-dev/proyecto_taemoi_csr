import { esFemenino, esPlural, segunCuenta, segunGenero, segunNumero } from './numero';

describe('Área de Moiskimdo · regla de número y género', () => {
  it('plural solo desde 2 enteros (media y 1 y media en singular)', () => {
    expect(esPlural(0)).toBeFalse();
    expect(esPlural(1)).toBeFalse();
    expect(esPlural(2)).toBeTrue();
    expect(segunNumero(1, 'mes', 'meses')).toBe('mes');
    expect(segunNumero(2, 'mes', 'meses')).toBe('meses');
  });

  it('una cuenta entera usa plural con 0 («0 días») y singular con 1', () => {
    expect(segunCuenta(0, 'día', 'días')).toBe('días');
    expect(segunCuenta(1, 'día', 'días')).toBe('día');
    expect(segunCuenta(4, 'día', 'días')).toBe('días');
  });

  it('femenino solo con FEMENINO; sin dato, neutro (o masculino si no se da)', () => {
    expect(esFemenino('FEMENINO')).toBeTrue();
    expect(esFemenino('femenino')).toBeTrue();
    expect(esFemenino('MASCULINO')).toBeFalse();
    expect(esFemenino(null)).toBeFalse();
    expect(esFemenino(undefined)).toBeFalse();
    expect(segunGenero('FEMENINO', 'Apto', 'Apta')).toBe('Apta');
    expect(segunGenero('MASCULINO', 'Apto', 'Apta', 'Puede examinarse')).toBe('Apto');
    expect(segunGenero('FEMENINO', 'Apto', 'Apta', 'Puede examinarse')).toBe('Apta');
    expect(segunGenero(null, 'Apto', 'Apta', 'Puede examinarse')).toBe('Puede examinarse');
    expect(segunGenero(undefined, 'Apto', 'Apta', 'Puede examinarse')).toBe('Puede examinarse');
    expect(segunGenero('OTRO', 'Apto', 'Apta', 'Puede examinarse')).toBe('Puede examinarse');
    // Sin forma neutra, masculino
    expect(segunGenero(null, 'Apto', 'Apta')).toBe('Apto');
  });
});
