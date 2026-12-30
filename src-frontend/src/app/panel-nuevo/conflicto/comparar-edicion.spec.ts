import {
  DatoAusenteError,
  DatoEdicion,
  armarReenvio,
  compararEdicion,
  esConflictoDeEdicion,
  mismoPrecio,
} from './comparar-edicion';

interface Producto {
  nombre: string | null;
  precio: number | null;
  notas: string | null;
  responsable: string | null;
  nif: string | null;
}

const BASE: Producto = { nombre: 'Peto', precio: 30, notas: null, responsable: 'Ana', nif: '1A' };
const DATOS: DatoEdicion<Producto>[] = [
  { clave: 'nombre', campos: ['nombre'] },
  { clave: 'precio', campos: ['precio'], iguales: (a, b) => mismoPrecio(a.precio, b.precio) },
  { clave: 'notas', campos: ['notas'] },
  { clave: 'responsable', campos: ['responsable', 'nif'] },
];

const con = (cambios: Partial<Producto>): Producto => ({ ...BASE, ...cambios });
const comparar = (mio: Producto, ahora: Producto, leido = BASE) => compararEdicion(leido, mio, ahora, DATOS);

describe('Comparar una edición simultánea (pieza 5)', () => {
  it('hay conflicto solo si lo cambiaron las dos personas y no coinciden', () => {
    expect(comparar(con({ precio: 35 }), con({ precio: 38 }))).toEqual({ conflictos: ['precio'], mios: [] });
    expect(comparar(con({ precio: 35 }), con({ precio: 35 }))).withContext('coinciden').toEqual({ conflictos: [], mios: [] });
    expect(comparar(con({ precio: 35 }), BASE)).withContext('solo yo').toEqual({ conflictos: [], mios: ['precio'] });
    expect(comparar(BASE, con({ precio: 38 }))).withContext('solo la otra').toEqual({ conflictos: [], mios: [] });
  });

  it('varios conflictos salen en el orden de la pantalla, junto con lo que solo cambié yo', () => {
    const mio = con({ nombre: 'Peto rojo', precio: 35, notas: 'Mía' });
    const ahora = con({ nombre: 'Peto azul', precio: 38, nif: '2B' });
    expect(comparar(mio, ahora)).toEqual({ conflictos: ['nombre', 'precio'], mios: ['notas'] });
  });

  it('nulo, ausente y vacío son lo mismo; vacío y un valor, no', () => {
    expect(comparar(con({ notas: '' }), con({ notas: 'Suya' }))).toEqual({ conflictos: [], mios: [] });
    expect(comparar(con({ notas: undefined as never }), con({ notas: 'Suya' }))).toEqual({ conflictos: [], mios: [] });
    expect(comparar(con({ nombre: '' }), con({ nombre: 'Suyo' }))).withContext('yo lo borré').toEqual({ conflictos: ['nombre'], mios: [] });
    expect(comparar(con({ nombre: '' }), con({ nombre: null }))).withContext('lo borramos las dos').toEqual({ conflictos: [], mios: [] });
  });

  it('quitar el precio y ponerlo a cero son cosas distintas', () => {
    expect(comparar(con({ precio: null }), con({ precio: 0 })).conflictos).toEqual(['precio']);
    expect(comparar(con({ precio: 0 }), BASE).mios).toEqual(['precio']);
  });

  it('un bloque es un único dato: si cada persona cambió una parte, hay conflicto', () => {
    expect(comparar(con({ responsable: 'Eva' }), con({ nif: '2B' })).conflictos).toEqual(['responsable']);
    expect(comparar(con({ responsable: 'Eva', nif: '2B' }), con({ responsable: 'Eva', nif: '2B' })).conflictos).toEqual([]);
  });

  it('un dato que ya no está en la lectura lanza, y no se trata como vacío', () => {
    const { precio: _precio, ...sinPrecio } = BASE;
    expect(() => comparar(con({ nombre: 'Otro' }), sinPrecio as Producto)).toThrowError(DatoAusenteError);
  });

  it('una lista sin su propia igualdad lanza; con ella, se compara por contenido', () => {
    type Lista = { sedes: number[] };
    const lista = (...sedes: number[]): Lista => ({ sedes });
    expect(() => compararEdicion(lista(1), lista(1), lista(1), [{ clave: 'sedes', campos: ['sedes'] }])).toThrowError(TypeError);
    const datos: DatoEdicion<Lista>[] = [{ clave: 'sedes', campos: ['sedes'], iguales: (a, b) => a.sedes.join() === b.sedes.join() }];
    expect(compararEdicion(lista(1), lista(1), lista(1, 2), datos)).toEqual({ conflictos: [], mios: [] });
    expect(compararEdicion(lista(1), lista(3), lista(1, 2), datos)).toEqual({ conflictos: ['sedes'], mios: [] });
  });
});

describe('Armar el reenvío de una edición simultánea (pieza 5)', () => {
  const mio = con({ nombre: 'Peto rojo', precio: 35, responsable: 'Eva', nif: '2B' });
  const ahora = con({ precio: 38, notas: 'Suya', responsable: 'Luz', nif: '3C' });
  const comparacion = comparar(mio, ahora);

  it('un campo que no toqué lleva siempre el valor de ahora, elija lo que elija', () => {
    for (const eleccion of ['mio', 'ahora'] as const) {
      const { valores } = armarReenvio(mio, ahora, DATOS, comparacion, { precio: eleccion, responsable: eleccion });
      expect(valores.notas).withContext(eleccion).toBe('Suya');
    }
  });

  it('un campo que no está entre los datos editables también lleva el valor de ahora', () => {
    const conMarca = { ...mio, marca: 'vieja' };
    const { valores } = armarReenvio(conMarca, { ...ahora, marca: 'nueva' }, DATOS, comparacion, { precio: 'mio', responsable: 'mio' });
    expect(valores.marca).toBe('nueva');
  });

  it('lleva lo mío donde lo elegí, lo de ahora donde no, y mis otros cambios', () => {
    const { valores, cambia } = armarReenvio(mio, ahora, DATOS, comparacion, { precio: 'mio', responsable: 'ahora' });
    expect(valores).toEqual({ nombre: 'Peto rojo', precio: 35, notas: 'Suya', responsable: 'Luz', nif: '3C' });
    expect(cambia).toBeTrue();
  });

  it('el bloque va entero: nunca el nombre de una persona con el NIF de otra', () => {
    const { valores } = armarReenvio(mio, ahora, DATOS, comparacion, { precio: 'ahora', responsable: 'mio' });
    expect([valores.responsable, valores.nif]).toEqual(['Eva', '2B']);
  });

  it('sin elegir un conflicto lanza, aunque falte uno solo o la elección no valga', () => {
    expect(() => armarReenvio(mio, ahora, DATOS, comparacion, {})).toThrowError(/precio, responsable/);
    expect(() => armarReenvio(mio, ahora, DATOS, comparacion, { precio: 'mio' })).toThrowError(/responsable/);
    expect(() => armarReenvio(mio, ahora, DATOS, comparacion, { precio: 'otro' as never, responsable: 'mio' })).toThrowError(/precio/);
    // Una clave que coincide con algo de Object no cuenta como elegida.
    expect(() => armarReenvio(mio, ahora, DATOS, { conflictos: ['constructor'], mios: [] }, {})).toThrow();
  });

  it('dice que no hay nada que enviar si todo lo elegido es lo de ahora, y no toca las lecturas', () => {
    const soloPrecio = con({ precio: 35 });
    const suyo = con({ precio: 38 });
    const reenvio = armarReenvio(soloPrecio, suyo, DATOS, comparar(soloPrecio, suyo), { precio: 'ahora' });
    expect(reenvio).toEqual({ valores: suyo, cambia: false });
    armarReenvio(soloPrecio, suyo, DATOS, comparar(soloPrecio, suyo), { precio: 'mio' });
    expect(suyo.precio).toBe(38);
  });

  it('un precio vacío elegido como mío se envía vacío', () => {
    const sinPrecio = con({ precio: null });
    const suyo = con({ precio: 38 });
    const { valores } = armarReenvio(sinPrecio, suyo, DATOS, comparar(sinPrecio, suyo), { precio: 'mio' });
    expect(valores.precio).toBeNull();
  });
});

describe('mismoPrecio y esConflictoDeEdicion (pieza 5)', () => {
  it('compara por valor, no por cómo está escrito', () => {
    expect(mismoPrecio(30, '30.00')).toBeTrue();
    expect(mismoPrecio('30,5', 30.5)).toBeTrue();
    expect(mismoPrecio(35, 35.01)).toBeFalse();
    expect(mismoPrecio(35, 35.001)).withContext('no redondea').toBeFalse();
  });

  it('sin precio no es cero', () => {
    expect(mismoPrecio(null, undefined)).toBeTrue();
    expect(mismoPrecio(null, ' ')).toBeTrue();
    expect(mismoPrecio(null, 0)).toBeFalse();
    expect(mismoPrecio('', 0)).toBeFalse();
  });

  it('un texto que no es un número lanza', () => {
    expect(() => mismoPrecio('treinta', 30)).toThrowError(RangeError);
    expect(() => mismoPrecio(NaN, NaN)).toThrowError(RangeError);
  });

  it('solo es conflicto de edición el 409 con su código', () => {
    expect(esConflictoDeEdicion({ status: 409, error: { codigo: 'EDICION_SIMULTANEA' } })).toBeTrue();
    expect(esConflictoDeEdicion({ status: 409, error: { mensaje: 'Ese nombre ya existe.' } })).toBeFalse();
    expect(esConflictoDeEdicion({ status: 400, error: { codigo: 'EDICION_SIMULTANEA' } })).toBeFalse();
    expect(esConflictoDeEdicion({ status: 409, error: null })).toBeFalse();
    expect(esConflictoDeEdicion(null)).toBeFalse();
  });
});
