import { AlumnoDeporteDTO } from '../../../../interfaces/alumno-deporte-dto';
import { Celebracion, EntornoCola, GradoCelebrado, colaCelebraciones, leerCelebraciones, textoCumpleanos } from './celebraciones';
import { textosMomento } from './momento-textos';

const grado = (codigo: string, nombre = codigo): GradoCelebrado => ({ codigo, nombre, color1: '#008000', color2: null });
const CATALOGO: Record<string, GradoCelebrado> = {
  NARANJA: grado('NARANJA'),
  VERDE: grado('VERDE'),
  NEGRO_1_DAN: grado('NEGRO_1_DAN', 'NEGRO 1º DAN'),
};
const deporte = (d: string, extra: object = {}) => ({ deporte: d, grado: 'VERDE', aplicaRallas: true, ...extra }) as unknown as AlumnoDeporteDTO;
const ascenso = (id: number, extra: object = {}) => ({ id, deporte: 'TAEKWONDO', gradoAnterior: 'NARANJA', gradoNuevo: 'VERDE', ...extra });

function cola(dato: unknown, extra: Partial<EntornoCola> = {}): Celebracion[] {
  return colaCelebraciones(leerCelebraciones(dato), {
    alumnoId: 7,
    deportes: [deporte('TAEKWONDO'), deporte('PILATES', { grado: null })],
    sinGrados: (d) => d === 'PILATES',
    grado: (_d, c) => CATALOGO[c] ?? null,
    vista: () => false,
    ...extra,
  });
}
const claves = (c: Celebracion[]) => c.map((x) => `${x.tipo}:${x.clave}`);

describe('Cola de celebraciones', () => {
  it('lee la respuesta sin fiarse de su forma', () => {
    for (const raro of [null, undefined, '<html>', 3, {}, { cumpleanos: 'x', ascensos: {} }, { cumpleanos: {}, ascensos: [null, {}, { id: 'a' }] }]) {
      expect(leerCelebraciones(raro)).toEqual({ cumpleanos: null, ascensos: [] });
    }
  });

  it('primero los cinturones, en el orden de la API, y después el cumpleaños', () => {
    expect(claves(cola({ cumpleanos: { anio: 2026, vista: false }, ascensos: [ascenso(12), ascenso(9)] }))).toEqual([
      'CINTURON:12',
      'CINTURON:9',
      'CUMPLEANOS:2026',
    ]);
  });

  it('lo ya visto (en la API o en la sesión) no vuelve', () => {
    expect(cola({ cumpleanos: { anio: 2026, vista: true }, ascensos: [] })).toEqual([]);
    const datos = { cumpleanos: { anio: 2026, vista: false }, ascensos: [ascenso(12), ascenso(13)] };
    expect(claves(cola(datos, { vista: (t, c) => t === 'CUMPLEANOS' || c === 12 }))).toEqual(['CINTURON:13']);
  });

  it('sin grado anterior (o fuera del catálogo) no hay cinturón viejo; sin grado nuevo o sin deporte a la vista, no se celebra', () => {
    const sin = cola({ ascensos: [ascenso(1, { gradoAnterior: null }), ascenso(2, { gradoAnterior: 'RARO' })] });
    expect(sin.map((c) => c.tipo === 'CINTURON' && c.viejo)).toEqual([null, null]);
    expect(
      cola({ ascensos: [ascenso(3, { gradoNuevo: 'RARO' }), ascenso(4, { deporte: 'KICKBOXING' }), ascenso(5, { deporte: 'PILATES' })] })
    ).toEqual([]);
  });

  it('el cinturón viejo solo lleva rayitas si el deporte las usa', () => {
    const [con] = cola({ ascensos: [ascenso(1)] });
    const [sin] = cola({ ascensos: [ascenso(1)] }, { deportes: [deporte('TAEKWONDO', { aplicaRallas: false })] });
    expect(con.tipo === 'CINTURON' && con.conRayitas).toBeTrue();
    expect(sin.tipo === 'CINTURON' && sin.conRayitas).toBeFalse();
  });
});

describe('Textos de las celebraciones', () => {
  const [verde] = cola({ ascensos: [ascenso(1)] });
  const [dan] = cola({ ascensos: [ascenso(1, { gradoAnterior: null, gradoNuevo: 'NEGRO_1_DAN' })] });

  it('cumpleaños, a la propia persona y a su familia', () => {
    expect(textoCumpleanos('Lucía', true)).toBe('¡Feliz cumpleaños, Lucía!');
    expect(textoCumpleanos('Lucía', false)).toBe('¡Hoy es el cumpleaños de Lucía!');
    expect(textoCumpleanos('', false)).toBe('¡Feliz cumpleaños!');
  });

  it('cinturón, a la propia persona y a su familia', () => {
    expect(textosMomento(verde, { nombre: 'Lucía', propia: true })).toEqual({
      titulo: '¡Cinturón verde!',
      sub: 'Lucía, has pasado de naranja a verde',
      boton: 'Seguir',
    });
    expect(textosMomento(verde, { nombre: 'Lucía', propia: false })).toEqual({
      titulo: '¡Lucía ya es cinturón verde!',
      sub: 'Ha pasado de naranja a verde',
      boton: 'Seguir',
    });
  });

  it('sin cinturón anterior no dice de dónde viene', () => {
    expect(textosMomento(dan, { nombre: 'Lucía', propia: false })).toEqual({
      titulo: '¡Lucía ya es cinturón negro 1º DAN!',
      sub: '',
      boton: 'Seguir',
    });
    expect(textosMomento(dan, { nombre: 'Lucía', propia: true }).sub).toBe('');
  });
});
