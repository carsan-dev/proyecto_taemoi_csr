import {
  construirSolicitud,
  edadValida,
  leerContacto,
  nombreValido,
  validarSolicitud,
} from './solicitud-clase-prueba';

describe('solicitud de clase de prueba', () => {
  describe('leerContacto', () => {
    it('acepta móviles y fijos españoles de 9 cifras y los deja sin separadores', () => {
      expect(leerContacto('625752354')).toEqual({ tipo: 'telefono', valor: '625752354' });
      expect(leerContacto('625 75 23 54')).toEqual({ tipo: 'telefono', valor: '625752354' });
      expect(leerContacto('625-752-354')).toEqual({ tipo: 'telefono', valor: '625752354' });
      expect(leerContacto('954.12.34.56')).toEqual({ tipo: 'telefono', valor: '954123456' });
      expect(leerContacto('(954) 123 456')).toEqual({ tipo: 'telefono', valor: '954123456' });
      expect(leerContacto('712345678')).toEqual({ tipo: 'telefono', valor: '712345678' });
    });

    it('acepta el prefijo +34 o 0034 y lo quita', () => {
      expect(leerContacto('+34 625 752 354')).toEqual({ tipo: 'telefono', valor: '625752354' });
      expect(leerContacto('0034625752354')).toEqual({ tipo: 'telefono', valor: '625752354' });
    });

    it('recorta los espacios de los extremos', () => {
      expect(leerContacto('   625752354  ')).toEqual({ tipo: 'telefono', valor: '625752354' });
      expect(leerContacto('  ana@correo.es ')).toEqual({ tipo: 'correo', valor: 'ana@correo.es' });
    });

    it('rechaza teléfonos que no son españoles razonables', () => {
      for (const malo of ['62575235', '6257523545', '525752354', '123456789', '+44 7911 123456', '6257x2354', '+34']) {
        expect(leerContacto(malo)).withContext(malo).toBeNull();
      }
    });

    it('acepta correos válidos', () => {
      expect(leerContacto('ana.perez+club@correo.es')).toEqual({ tipo: 'correo', valor: 'ana.perez+club@correo.es' });
      expect(leerContacto('a@b.co')).toEqual({ tipo: 'correo', valor: 'a@b.co' });
    });

    it('rechaza correos mal formados', () => {
      for (const malo of ['ana@', '@correo.es', 'ana@correo', 'ana@@correo.es', 'ana perez@correo.es', 'ana@correo..es', 'ana@.es']) {
        expect(leerContacto(malo)).withContext(malo).toBeNull();
      }
    });

    it('rechaza un correo de más de 160 caracteres', () => {
      const justo = 'a'.repeat(150) + '@correo.es';
      expect(justo.length).toBe(160);
      expect(leerContacto(justo)?.tipo).toBe('correo');
      expect(leerContacto('a' + justo)).toBeNull();
    });

    it('vacío o solo espacios no es un contacto', () => {
      expect(leerContacto('')).toBeNull();
      expect(leerContacto('    ')).toBeNull();
      expect(leerContacto(null)).toBeNull();
    });
  });

  describe('nombreValido', () => {
    it('exige texto que no sea solo espacios', () => {
      expect(nombreValido('Ana')).toBeTrue();
      expect(nombreValido('  Ana  ')).toBeTrue();
      expect(nombreValido('')).toBeFalse();
      expect(nombreValido('   ')).toBeFalse();
    });

    it('no admite más de 50 caracteres', () => {
      expect(nombreValido('a'.repeat(50))).toBeTrue();
      expect(nombreValido('a'.repeat(51))).toBeFalse();
    });
  });

  describe('edadValida', () => {
    it('acepta enteros de 3 a 17', () => {
      expect(edadValida(3)).toBeTrue();
      expect(edadValida(10)).toBeTrue();
      expect(edadValida(17)).toBeTrue();
    });

    it('rechaza fuera de rango y decimales', () => {
      expect(edadValida(2)).toBeFalse();
      expect(edadValida(18)).toBeFalse();
      expect(edadValida(7.5)).toBeFalse();
      expect(edadValida(-4)).toBeFalse();
      expect(edadValida(Number.NaN)).toBeFalse();
    });

    it('vacía es válida (la edad no es obligatoria)', () => {
      expect(edadValida(null)).toBeTrue();
    });
  });

  describe('validarSolicitud', () => {
    const buena = { nombre: 'Ana', contacto: '625752354', edad: null, quien: 'yo' as const };

    it('sin errores con datos correctos', () => {
      expect(validarSolicitud(buena)).toEqual({ nombre: false, contacto: false, edad: false });
    });

    it('marca nombre y contacto vacíos', () => {
      expect(validarSolicitud({ ...buena, nombre: ' ', contacto: '' })).toEqual({
        nombre: true,
        contacto: true,
        edad: false,
      });
    });

    it('solo valida la edad si es para su hijo o hija', () => {
      expect(validarSolicitud({ ...buena, edad: 40 }).edad).toBeFalse();
      expect(validarSolicitud({ ...buena, quien: 'peque', edad: 40 }).edad).toBeTrue();
      expect(validarSolicitud({ ...buena, quien: 'peque', edad: 8 }).edad).toBeFalse();
    });
  });

  describe('construirSolicitud', () => {
    it('para quien reserva: nombre recortado, contacto normalizado, sin edad', () => {
      expect(
        construirSolicitud({ nombre: '  Ana Pérez ', contacto: ' +34 625 75 23 54', edad: 33, quien: 'yo', clase: 'kick' }),
      ).toEqual({
        nombre: 'Ana Pérez',
        contacto: '625752354',
        tipoContacto: 'telefono',
        quien: 'yo',
        edad: null,
        clase: 'kick',
      });
    });

    it('para su hijo o hija: lleva la edad y nada más del menor', () => {
      const solicitud = construirSolicitud({
        nombre: 'Luis',
        contacto: 'luis@correo.es',
        edad: 7,
        quien: 'peque',
        clase: 'tkd-inf',
      });
      expect(solicitud).toEqual({
        nombre: 'Luis',
        contacto: 'luis@correo.es',
        tipoContacto: 'correo',
        quien: 'peque',
        edad: 7,
        clase: 'tkd-inf',
      });
      expect(Object.keys(solicitud).sort()).toEqual(['clase', 'contacto', 'edad', 'nombre', 'quien', 'tipoContacto']);
    });

    it('«Aún no lo sé» viaja como «nose»; sin edad escrita, edad nula', () => {
      const solicitud = construirSolicitud({ nombre: 'Luis', contacto: '625752354', edad: null, quien: 'peque', clase: 'nose' });
      expect(solicitud.clase).toBe('nose');
      expect(solicitud.edad).toBeNull();
    });

    it('con datos no válidos no construye nada', () => {
      expect(() =>
        construirSolicitud({ nombre: '', contacto: '625752354', edad: null, quien: 'yo', clase: 'nose' }),
      ).toThrowError();
      expect(() =>
        construirSolicitud({ nombre: 'Ana', contacto: '123', edad: null, quien: 'yo', clase: 'nose' }),
      ).toThrowError();
      expect(() =>
        construirSolicitud({ nombre: 'Ana', contacto: '625752354', edad: 30, quien: 'peque', clase: 'nose' }),
      ).toThrowError();
    });
  });
});
