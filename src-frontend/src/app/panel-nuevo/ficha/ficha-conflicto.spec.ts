import { compararEdicion } from '../conflicto/comparar-edicion';
import { CuerpoFicha, DATOS_FICHA, DATOS_OBSERVACIONES, observacionesDe } from './ficha-conflicto';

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

describe('conflicto en la ficha: datos (pieza 5)', () => {
  const VACIA: CuerpoFicha = {
    nombre: null, apellidos: null, direccion: null, fechaNacimiento: null, nif: null, email: null, telefono: null, telefono2: null,
    responsableLegalNombre: null, responsableLegalNif: null, autorizacionWeb: null, fechaBaja: null, observaciones: '',
    tipoTarifa: null, cuantiaTarifa: null, rolFamiliar: null, grupoFamiliar: null, fechaAlta: null, fechaAltaInicial: null,
  };
  const dato = (clave: string) => DATOS_FICHA.find((d) => d.clave === clave)!;
  /** La comparación que hace la ventana, con la de serie si el dato no trae la suya. */
  const iguales = (clave: string, a: Partial<CuerpoFicha>, b: Partial<CuerpoFicha>): boolean => {
    const leido = { ...VACIA, ...a };
    return compararEdicion(leido, { ...VACIA, ...b }, leido, [dato(clave)]).mios.length === 0;
  };
  const texto = (clave: string, f: Partial<CuerpoFicha>): string => dato(clave).mostrar({ ...VACIA, ...f }).texto;

  it('once datos, en el orden de la pantalla y con sus etiquetas', () => {
    expect(DATOS_FICHA.map((d) => [d.clave, d.etiqueta, ...d.campos])).toEqual([
      ['nombre', 'Nombre', 'nombre'],
      ['apellidos', 'Apellidos', 'apellidos'],
      ['direccion', 'Dirección', 'direccion'],
      ['fechaNacimiento', 'Fecha de nacimiento', 'fechaNacimiento'],
      ['nif', 'DNI', 'nif'],
      ['email', 'Email', 'email'],
      ['telefono', 'Teléfono principal', 'telefono'],
      ['telefono2', 'Teléfono secundario', 'telefono2'],
      ['responsableLegal', 'Responsable legal', 'responsableLegalNombre', 'responsableLegalNif'],
      ['fechaBaja', 'Baja general', 'fechaBaja'],
      ['autorizacionWeb', 'Autorización web', 'autorizacionWeb'],
    ]);
  });

  for (const [clave, a, b, esperado] of [
    ['nombre', ' Ana ', 'Ana', true],
    ['nombre', '', null, true],
    ['nombre', 'Ana', 'ana', false],
    ['apellidos', 'Prueba  Ficticia', 'Prueba Ficticia', false],
    ['direccion', 'Calle 1\r\nBajo', 'Calle 1\nBajo ', true],
    ['direccion', 'Calle 1', 'Calle 2', false],
    ['nif', ' 12345678z', '12345678Z', true],
    ['nif', '00000000z', null, true],
    ['nif', '00000000Z', '', true],
    ['nif', '12345678-Z', '12345678Z', false],
    ['email', ' ANA@Ejemplo.test ', 'ana@ejemplo.test', true],
    ['email', ' ', null, true],
    ['email', 'ana@ejemplo.test', 'eva@ejemplo.test', false],
    ['telefono', '+34600000000', '600000000', true],
    ['telefono', '0034600000000', '600000000', true],
    ['telefono', '+34 (600) 00-00.00/', '600000000', true],
    ['telefono', '+33600000000', '600000000', false],
    ['telefono', '+3460000000', '60000000', false],
    ['telefono', '003460000000', '60000000', false],
    ['telefono', '600000000', '600000001', false],
    ['telefono2', '0034600000000', '+34600000000', true],
    ['telefono2', ' - ', null, true],
    ['fechaNacimiento', '2018-03-05', '2018-03-05', true],
    ['fechaNacimiento', '2018-03-05', '2018-03-06', false],
    ['fechaBaja', '', null, true],
    ['fechaBaja', '2026-11-30', null, false],
    ['autorizacionWeb', false, null, false],
    ['autorizacionWeb', true, false, false],
  ] as const) {
    it(`${clave}: ${JSON.stringify(a)} y ${JSON.stringify(b)} ${esperado ? 'son iguales' : 'no son iguales'}`, () => {
      expect(iguales(clave, { [clave]: a }, { [clave]: b })).toBe(esperado);
      expect(iguales(clave, { [clave]: b }, { [clave]: a })).toBe(esperado);
    });
  }

  it('responsable legal: los dos campos cuentan, el nombre con los espacios en uno y el DNI normalizado', () => {
    const ana = { responsableLegalNombre: 'Ana Ficticia', responsableLegalNif: '12345678Z' };
    expect(iguales('responsableLegal', ana, { responsableLegalNombre: ' Ana \t Ficticia ', responsableLegalNif: '12345678z' })).toBeTrue();
    expect(iguales('responsableLegal', ana, { ...ana, responsableLegalNombre: 'Eva Ficticia' })).toBeFalse();
    expect(iguales('responsableLegal', ana, { ...ana, responsableLegalNif: null })).toBeFalse();
    expect(iguales('responsableLegal', { responsableLegalNif: '00000000Z' }, { responsableLegalNombre: ' ' })).toBeTrue();
  });

  it('se enseñan como en la ficha', () => {
    expect(texto('nombre', { nombre: ' Ana ' })).toBe('Ana');
    expect(texto('fechaNacimiento', { fechaNacimiento: '2018-03-05' })).toBe('05/03/2018');
    expect(texto('nif', { nif: '12345678Z' })).toBe('12345678Z');
    expect(texto('email', { email: 'Ana@ejemplo.test' })).toBe('Ana@ejemplo.test');
    expect(texto('telefono', { telefono: '+34 600 000 000' })).toBe('600000000');
    expect(texto('telefono2', { telefono2: '+33600000000' })).toBe('+33600000000');
    expect(texto('fechaBaja', { fechaBaja: '2026-11-30' })).toBe('30/11/2026');
    expect(texto('autorizacionWeb', { autorizacionWeb: true })).toBe('Sí');
    expect(texto('autorizacionWeb', { autorizacionWeb: false })).toBe('No');
  });

  it('responsable legal: siempre en un solo texto, y dice lo que falta', () => {
    const responsable = (responsableLegalNombre: string | null, responsableLegalNif: string | null): string =>
      texto('responsableLegal', { responsableLegalNombre, responsableLegalNif });
    expect(responsable('Ana Ficticia', '12345678Z')).toBe('Ana Ficticia · 12345678Z');
    expect(responsable(null, '12345678Z')).toBe('Sin nombre · 12345678Z');
    expect(responsable('Ana Ficticia', '00000000Z')).toBe('Ana Ficticia · Sin DNI/NIE');
    expect(responsable(' ', '00000000Z')).toBe('No establecido');
  });

  it('vacíos, cada uno con su texto', () => {
    expect(DATOS_FICHA.map((d) => d.mostrar(VACIA).texto)).toEqual([
      ...Array(9).fill('No establecido'), 'No establecida', 'Sin indicar',
    ]);
    expect(texto('nif', { nif: '00000000Z' })).toBe('No establecido');
  });
});
