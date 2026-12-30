import type { GuardarSalud } from '../../salud/salud-alumno.service';
import { DATOS_SALUD } from './salud-conflicto';

/** Datos inventados. */
const BASE: GuardarSalud = {
  tieneDiscapacidad: true, discapacidadTipos: ['FISICA', 'OTRA'], discapacidadOtra: 'Detalle ficticio',
  lesionEnfermedad: true, descripcion: 'Lesión ficticia', impideActividad: true, impideDetalle: 'Impedimento ficticio', alergias: 'Alergia ficticia',
};
type Cambio = Partial<GuardarSalud>;
const dato = (clave: string) => DATOS_SALUD.find((d) => d.clave === clave)!;
const iguales = (clave: string, a: Cambio, b: Cambio): boolean => dato(clave).iguales!({ ...BASE, ...a }, { ...BASE, ...b });
const mostrar = (clave: string, cambio: Cambio = {}) => dato(clave).mostrar({ ...BASE, ...cambio });

describe('DATOS_SALUD (pieza 5)', () => {
  it('cuatro datos, en el orden de la pantalla, con los ocho campos del guardado repartidos en bloques', () => {
    expect(DATOS_SALUD.map((d) => [d.etiqueta, ...d.campos])).toEqual([
      ['¿Tiene discapacidad?', 'tieneDiscapacidad', 'discapacidadTipos', 'discapacidadOtra'],
      ['Lesión o enfermedad', 'lesionEnfermedad', 'descripcion'],
      ['¿Le impide alguna actividad?', 'impideActividad', 'impideDetalle'],
      ['Alergias', 'alergias'],
    ]);
    expect(DATOS_SALUD.flatMap((d) => [...d.campos]).sort()).toEqual(Object.keys(BASE).sort() as (keyof GuardarSalud)[]);
  });

  const IGUALDADES: [string, string, Cambio, Cambio, boolean][] = [
    ['los tipos son un conjunto', 'discapacidad', { discapacidadTipos: ['OTRA', 'FISICA'] }, {}, true],
    ['un tipo más', 'discapacidad', { discapacidadTipos: ['FISICA', 'OTRA', 'VISUAL'] }, {}, false],
    ['un tipo menos', 'discapacidad', { discapacidadTipos: ['OTRA'] }, {}, false],
    ['otro tipo, los mismos en número', 'discapacidad', { discapacidadTipos: ['VISUAL', 'OTRA'] }, {}, false],
    ['los tipos solo cuentan con «Sí»', 'discapacidad', { tieneDiscapacidad: false }, { tieneDiscapacidad: false, discapacidadTipos: [], discapacidadOtra: null }, true],
    ['el detalle, sin sus espacios', 'discapacidad', { discapacidadOtra: ' Detalle ficticio ' }, {}, true],
    ['otro detalle', 'discapacidad', { discapacidadOtra: 'Otro' }, {}, false],
    ['el detalle solo cuenta con tipos', 'discapacidad', { discapacidadTipos: [], discapacidadOtra: 'Resto' }, { discapacidadTipos: [], discapacidadOtra: null }, true],
    ['sin indicar no es «No»', 'discapacidad', { tieneDiscapacidad: null }, { tieneDiscapacidad: false }, false],
    ['alergias: vacío y nulo', 'alergias', { alergias: ' ' }, { alergias: null }, true],
    ['alergias: tipo de salto de línea', 'alergias', { alergias: 'a\r\nb' }, { alergias: 'a\nb' }, true],
    ['alergias: distintas', 'alergias', { alergias: 'Otra' }, {}, false],
    ...(['lesion', 'impide'] as const).flatMap((clave): [string, string, Cambio, Cambio, boolean][] => {
      const con = (valor: boolean | null, texto: string | null): Cambio =>
        clave === 'lesion' ? { lesionEnfermedad: valor, descripcion: texto } : { impideActividad: valor, impideDetalle: texto };
      return [
        ['mismo texto con otros saltos y espacios', clave, con(true, ' a\r\nb '), con(true, 'a\nb'), true],
        ['vacío y nulo', clave, con(true, ' '), con(true, null), true],
        ['otra respuesta con el mismo texto', clave, con(false, 'a'), con(true, 'a'), false],
        ['sin indicar no es «No»', clave, con(null, null), con(false, null), false],
        ['«No» con texto no es «No» sin texto', clave, con(false, 'a'), con(false, null), false],
      ];
    }),
  ];
  for (const [caso, clave, a, b, igual] of IGUALDADES) {
    it(`${clave}: ${caso} → ${igual ? 'igual' : 'distinto'}`, () => {
      expect(iguales(clave, a, b)).toBe(igual);
      expect(iguales(clave, b, a)).toBe(igual);
    });
  }

  it('discapacidad: la respuesta, los tipos en su orden y el detalle en otra línea', () => {
    expect(mostrar('discapacidad', { discapacidadTipos: ['OTRA', 'FISICA'] })).toEqual({ texto: 'Sí: Física, Otra\nDetalle ficticio', largo: true });
    expect(mostrar('discapacidad', { discapacidadOtra: null })).toEqual({ texto: 'Sí: Física, Otra' });
    expect(mostrar('discapacidad', { discapacidadTipos: [] })).toEqual({ texto: 'Sí' });
    expect(mostrar('discapacidad', { tieneDiscapacidad: false })).toEqual({ texto: 'No' });
    expect(mostrar('discapacidad', { tieneDiscapacidad: null })).toEqual({ texto: 'Sin indicar' });
  });

  for (const [clave, campo, detalle] of [['lesion', 'lesionEnfermedad', 'descripcion'], ['impide', 'impideActividad', 'impideDetalle']] as const) {
    it(`${clave}: el texto en otra línea, y sin un «Sí» dice que es texto guardado`, () => {
      const con = (valor: boolean | null, texto: string | null) => mostrar(clave, { [campo]: valor, [detalle]: texto });
      expect(con(true, ' Texto ')).toEqual({ texto: 'Sí\nTexto', largo: true });
      expect(con(true, null)).toEqual({ texto: 'Sí' });
      expect(con(false, null)).toEqual({ texto: 'No' });
      expect(con(false, 'Texto')).toEqual({ texto: 'No\nTexto guardado: Texto', largo: true });
      expect(con(null, 'Texto')).toEqual({ texto: 'Sin indicar\nTexto guardado: Texto', largo: true });
      expect(con(null, ' ')).toEqual({ texto: 'Sin indicar' });
    });
  }

  it('alergias: el texto, o que no hay ninguna', () => {
    expect(mostrar('alergias', { alergias: ' Polen\nficticio ' })).toEqual({ texto: 'Polen\nficticio', largo: true });
    expect(mostrar('alergias', { alergias: null })).toEqual({ texto: 'Ninguna indicada' });
  });
});
