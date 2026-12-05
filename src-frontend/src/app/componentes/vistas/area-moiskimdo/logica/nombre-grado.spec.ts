import { nombreGradoArea, nombreGradoEnFrase } from './nombre-grado';

describe('nombre-grado (nombres de grado del catálogo en el área)', () => {
  it('nombreGradoArea: MAYÚSCULAS del catálogo como el boceto («Amarillo», «Blanco-amarillo»)', () => {
    expect(nombreGradoArea('AMARILLO')).toBe('Amarillo');
    expect(nombreGradoArea('BLANCO-AMARILLO')).toBe('Blanco-amarillo');
    expect(nombreGradoArea('MARRÓN')).toBe('Marrón');
    expect(nombreGradoArea('AMARILLO / NARANJA')).toBe('Amarillo/naranja');
  });

  it('nombreGradoArea: DAN y PUM siguen en mayúsculas', () => {
    expect(nombreGradoArea('NEGRO 1º DAN')).toBe('Negro 1º DAN');
    expect(nombreGradoArea('MARRÓN-NEGRO 2º PUM')).toBe('Marrón-negro 2º PUM');
    expect(nombreGradoArea('Negro-1-Dan')).toBe('Negro-1-DAN');
    expect(nombreGradoArea('Rojo-Negro-3-Pum')).toBe('Rojo-negro-3-PUM');
  });

  it('nombreGradoArea: lo que ya viene como el boceto no cambia', () => {
    expect(nombreGradoArea('Blanco-amarillo')).toBe('Blanco-amarillo');
    expect(nombreGradoArea('Negro 1.º DAN')).toBe('Negro 1.º DAN');
    expect(nombreGradoArea('  Naranja   verde ')).toBe('Naranja verde');
  });

  it('nombreGradoArea: sin nombre, cadena vacía', () => {
    expect(nombreGradoArea(null)).toBe('');
    expect(nombreGradoArea(undefined)).toBe('');
    expect(nombreGradoArea('   ')).toBe('');
  });

  it('nombreGradoEnFrase: inicial en minúscula para «cinturón verde», sin romper DAN/PUM', () => {
    expect(nombreGradoEnFrase('VERDE')).toBe('verde');
    expect(nombreGradoEnFrase('Amarillo-naranja')).toBe('amarillo-naranja');
    expect(nombreGradoEnFrase('NEGRO 2º DAN')).toBe('negro 2º DAN');
    expect(nombreGradoEnFrase('ROJO-NEGRO 1º PUM')).toBe('rojo-negro 1º PUM');
    expect(nombreGradoEnFrase(null)).toBe('');
  });
});
