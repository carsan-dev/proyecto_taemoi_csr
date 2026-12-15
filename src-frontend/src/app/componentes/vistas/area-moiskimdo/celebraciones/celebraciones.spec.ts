import { AlumnoDeporteDTO } from '../../../../interfaces/alumno-deporte-dto';
import {
  Celebracion,
  EntornoCola,
  GradoCelebrado,
  botonVerOtraVez,
  colaCelebraciones,
  colaRepetible,
  leerCelebraciones,
  textoCumpleanos,
} from './celebraciones';
import { textosMomento } from './momento-textos';

const grado = (codigo: string, nombre = codigo): GradoCelebrado => ({ codigo, nombre, color1: '#008000', color2: null });
const CATALOGO: Record<string, GradoCelebrado> = {
  NARANJA: grado('NARANJA'),
  VERDE: grado('VERDE'),
  NEGRO_1_DAN: grado('NEGRO_1_DAN', 'NEGRO 1º DAN'),
};
const deporte = (d: string, extra: object = {}) => ({ deporte: d, grado: 'VERDE', aplicaRallas: true, ...extra }) as unknown as AlumnoDeporteDTO;
const ascenso = (id: number, extra: object = {}) => ({ id, deporte: 'TAEKWONDO', gradoAnterior: 'NARANJA', gradoNuevo: 'VERDE', ...extra });

const entorno = (extra: Partial<EntornoCola> = {}): EntornoCola => ({
  alumnoId: 7,
  deportes: [deporte('TAEKWONDO'), deporte('PILATES', { grado: null })],
  sinGrados: (d) => d === 'PILATES',
  grado: (_d, c) => CATALOGO[c] ?? null,
  vista: () => false,
  ...extra,
});
function cola(dato: unknown, extra: Partial<EntornoCola> = {}): Celebracion[] {
  return colaCelebraciones(leerCelebraciones(dato), entorno(extra));
}
function repetible(dato: unknown, extra: Partial<EntornoCola> = {}): Celebracion[] {
  return colaRepetible(leerCelebraciones(dato), entorno(extra));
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

  it('lee `vista` de cada ascenso; la API vieja, sin él, cuenta como no vista', () => {
    const { ascensos } = leerCelebraciones({ ascensos: [ascenso(1, { vista: true }), ascenso(2, { vista: false }), ascenso(3), ascenso(4, { vista: 'si' })] });
    expect(ascensos.map((a) => a.vista)).toEqual([true, false, false, false]);
  });

  it('la reproducción al entrar se salta los ascensos ya vistos según la API; sin `vista`, salen', () => {
    const datos = { cumpleanos: { anio: 2026, vista: true }, ascensos: [ascenso(1, { vista: true }), ascenso(2, { vista: false }), ascenso(3)] };
    expect(claves(cola(datos))).toEqual(['CINTURON:2', 'CINTURON:3']);
  });

  it('el cinturón viejo solo lleva rayitas si el deporte las usa', () => {
    const [con] = cola({ ascensos: [ascenso(1)] });
    const [sin] = cola({ ascensos: [ascenso(1)] }, { deportes: [deporte('TAEKWONDO', { aplicaRallas: false })] });
    expect(con.tipo === 'CINTURON' && con.conRayitas).toBeTrue();
    expect(sin.tipo === 'CINTURON' && sin.conRayitas).toBeFalse();
  });
});

describe('Cola de «Ver otra vez»', () => {
  it('todo lo devuelto, visto o no (en la API o en la sesión), en el mismo orden: cinturones y después el cumpleaños', () => {
    const datos = { cumpleanos: { anio: 2026, vista: true }, ascensos: [ascenso(12, { vista: true }), ascenso(9)] };
    expect(claves(repetible(datos, { vista: () => true }))).toEqual(['CINTURON:12', 'CINTURON:9', 'CUMPLEANOS:2026']);
  });

  it('con los mismos filtros: deporte que la hoja enseña y grado del catálogo', () => {
    const datos = { ascensos: [ascenso(3, { gradoNuevo: 'RARO', vista: true }), ascenso(4, { deporte: 'KICKBOXING' }), ascenso(5, { deporte: 'PILATES' })] };
    expect(repetible(datos)).toEqual([]);
    expect(repetible(null as unknown)).toEqual([]);
  });
});

describe('Botón «Ver otra vez»', () => {
  const cumple = { cumpleanos: { anio: 2026, vista: true }, ascensos: [] };
  const cinto = { cumpleanos: null, ascensos: [ascenso(1, { vista: true })] };
  const ambos = { cumpleanos: { anio: 2026, vista: false }, ascensos: [ascenso(1, { vista: true })] };

  it('nada que repetir, sin botón', () => {
    expect(botonVerOtraVez([], false)).toBeNull();
  });

  it('cumpleaños: «su cumpleaños» a la familia y «tu cumpleaños» a la propia persona', () => {
    expect(botonVerOtraVez(repetible(cumple), false)).toEqual({ texto: 'Ver otra vez su cumpleaños', cumpleanos: true, cinturon: null });
    expect(botonVerOtraVez(repetible(cumple), true)?.texto).toBe('Ver otra vez tu cumpleaños');
  });

  it('cinturón: con el grado nuevo y su color', () => {
    const b = botonVerOtraVez(repetible(cinto), false);
    expect(b).toEqual({ texto: 'Ver otra vez: cinturón verde', cumpleanos: false, cinturon: '#008000' });
    expect(botonVerOtraVez(repetible(cinto), true)?.texto).toBe('Ver otra vez: cinturón verde');
  });

  it('los dos: «la celebración» o «tu celebración», con los dos iconos', () => {
    expect(botonVerOtraVez(repetible(ambos), false)).toEqual({ texto: 'Ver otra vez la celebración', cumpleanos: true, cinturon: '#008000' });
    expect(botonVerOtraVez(repetible(ambos), true)?.texto).toBe('Ver otra vez tu celebración');
  });

  it('dos cinturones: «la celebración», con el color del último', () => {
    const dos = repetible({ ascensos: [ascenso(1), ascenso(2, { gradoAnterior: 'VERDE', gradoNuevo: 'NEGRO_1_DAN' })] }, {
      grado: (_d, c) => (c === 'NEGRO_1_DAN' ? { ...CATALOGO[c], color1: '#000000' } : (CATALOGO[c] ?? null)),
    });
    expect(botonVerOtraVez(dos, false)).toEqual({ texto: 'Ver otra vez la celebración', cumpleanos: false, cinturon: '#000000' });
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
