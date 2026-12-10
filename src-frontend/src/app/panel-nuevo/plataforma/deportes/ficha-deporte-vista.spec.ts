import { FichaDeporte, GradoMolde } from '../../../servicios/plataforma/deportes-plataforma.service';
import {
  EdicionFicha,
  admiteAdultos,
  admiteMenores,
  aplicarAplicaA,
  anadirGrado,
  codigoDesdeNombre,
  contarCambios,
  edicionDesdeFicha,
  edicionVacia,
  estadoFila,
  mover,
  peticionDesde,
  quitarGrado,
  deshacerQuitar,
  textoEntradilla,
  validarEdicion,
} from './ficha-deporte-vista';

function grado(id: number, nombre: string, extra: Partial<GradoMolde> = {}): GradoMolde {
  return {
    id,
    codigo: codigoDesdeNombre(nombre),
    nombre,
    orden: id,
    color1: '#FFFFFF',
    color2: null,
    aplicaA: 'TODOS',
    requiereExamen: true,
    mesesMinimosMenor: 2,
    mesesMinimosAdulto: 3,
    ...extra,
  };
}

function ficha(extra: Partial<FichaDeporte> = {}): FichaDeporte {
  return {
    id: 1,
    codigo: 'TAEKWONDO',
    nombre: 'Taekwondo',
    tieneGrados: true,
    edadAdulto: 14,
    permiteCompeticion: true,
    requiereLicencia: true,
    activo: true,
    actualizadoEn: null,
    grados: [grado(1, 'BLANCO'), grado(2, 'AMARILLO'), grado(3, 'AZUL-ROJO', { color1: '#0000FF', color2: '#FF0000' })],
    escuelas: [
      { id: 1, nombre: 'Moiskimdo' },
      { id: 2, nombre: 'Taekwondo Sierra Sur' },
    ],
    ...extra,
  };
}

function copia(e: EdicionFicha): EdicionFicha {
  return JSON.parse(JSON.stringify(e));
}

describe('ficha-deporte-vista (catálogo común, estados 3-5)', () => {
  it('sin tocar nada no hay cambios', () => {
    const original = edicionDesdeFicha(ficha());
    expect(contarCambios(original, copia(original))).toBe(0);
  });

  it('estado 4: color cambiado, un grado quitado y uno nuevo son 3 cambios', () => {
    const original = edicionDesdeFicha(ficha());
    let actual = copia(original);
    actual.grados[2].color2 = '#C8102E';
    actual = quitarGrado(actual, actual.grados[1].clave);
    actual = anadirGrado(actual);
    actual.grados[actual.grados.length - 1].nombre = 'NEGRO 6º DAN';
    expect(contarCambios(original, actual)).toBe(3);
    expect(estadoFila(original, actual.grados[2])).toEqual({ nuevo: false, cambiado: true, colorCambiado: true });
    expect(estadoFila(original, actual.grados[3]).nuevo).toBeTrue();
  });

  it('quitar un grado nuevo lo borra sin dejarlo tachado; deshacer devuelve el quitado', () => {
    const original = edicionDesdeFicha(ficha());
    let actual = anadirGrado(copia(original));
    const nuevo = actual.grados[actual.grados.length - 1].clave;
    actual = quitarGrado(actual, nuevo);
    expect(actual.grados.length).toBe(3);
    actual = quitarGrado(actual, actual.grados[0].clave);
    expect(actual.grados[0].quitado).toBeTrue();
    expect(contarCambios(original, actual)).toBe(1);
    actual = deshacerQuitar(actual, actual.grados[0].clave);
    expect(contarCambios(original, actual)).toBe(0);
  });

  it('subir un grado una posición es 1 cambio y bajarlo de nuevo lo deshace', () => {
    const original = edicionDesdeFicha(ficha());
    let actual = mover(copia(original), original.grados[1].clave, -1);
    expect(actual.grados.map((g) => g.nombre)).toEqual(['AMARILLO', 'BLANCO', 'AZUL-ROJO']);
    expect(contarCambios(original, actual)).toBe(1);
    actual = mover(actual, original.grados[1].clave, 1);
    expect(contarCambios(original, actual)).toBe(0);
  });

  it('mover salta los grados tachados', () => {
    const original = edicionDesdeFicha(ficha());
    let actual = quitarGrado(copia(original), original.grados[1].clave);
    actual = mover(actual, original.grados[2].clave, -1);
    expect(actual.grados.filter((g) => !g.quitado).map((g) => g.nombre)).toEqual(['AZUL-ROJO', 'BLANCO']);
  });

  it('d591: un grado de menores no admite meses de adultos y uno de «Nadie», ninguno', () => {
    expect(admiteMenores('MENORES')).toBeTrue();
    expect(admiteAdultos('MENORES')).toBeFalse();
    expect(admiteMenores('NINGUNO')).toBeFalse();
    expect(admiteAdultos('NINGUNO')).toBeFalse();
    expect(admiteMenores('TODOS') && admiteAdultos('TODOS')).toBeTrue();
  });

  it('d591: cambiar «A quién aplica» vacía los meses que dejan de aplicar', () => {
    const original = edicionDesdeFicha(ficha());
    const actual = copia(original);
    aplicarAplicaA(actual.grados[0], 'ADULTOS');
    expect(actual.grados[0].menor).toBe('');
    expect(actual.grados[0].adulto).toBe('3');
    aplicarAplicaA(actual.grados[0], 'NINGUNO');
    expect(actual.grados[0].adulto).toBe('');
  });

  it('la petición lleva los grados no quitados en orden, sin id los nuevos y los meses como número o nulo', () => {
    const original = edicionDesdeFicha(ficha());
    let actual = quitarGrado(copia(original), original.grados[1].clave);
    actual = anadirGrado(actual);
    const ultimo = actual.grados[actual.grados.length - 1];
    ultimo.nombre = '  NEGRO 6º DAN ';
    ultimo.adulto = ' 24 ';
    actual.edadAdulto = '15';
    const peticion = peticionDesde(actual);
    expect(peticion.edadAdulto).toBe(15);
    expect(peticion.grados.map((g) => g.id)).toEqual([1, 3, null]);
    expect(peticion.grados[2]).toEqual(
      jasmine.objectContaining({ nombre: 'NEGRO 6º DAN', mesesMinimosMenor: null, mesesMinimosAdulto: 24, requiereExamen: null })
    );
  });

  it('un deporte sin grados manda la lista vacía', () => {
    const actual = edicionDesdeFicha(ficha());
    actual.tieneGrados = false;
    expect(peticionDesde(actual).grados).toEqual([]);
  });

  describe('validación', () => {
    it('la ficha cargada vale', () => {
      expect(validarEdicion(edicionDesdeFicha(ficha()))).toBeNull();
    });

    it('nueva y vacía: pide el nombre primero', () => {
      expect(validarEdicion(edicionVacia())?.campo).toBe('nombre');
    });

    it('nombre, edad, competición, licencia, grados y meses', () => {
      const e = edicionDesdeFicha(ficha());
      e.edadAdulto = '0';
      expect(validarEdicion(e)?.mensaje).toBe('La edad adulta debe estar entre 1 y 99 años.');
      e.edadAdulto = '14';
      e.grados[1].nombre = 'blanco';
      expect(validarEdicion(e)?.mensaje).toBe('Hay dos grados con el mismo nombre.');
      e.grados[1].nombre = 'AMARILLO';
      e.grados[1].menor = '121';
      expect(validarEdicion(e)?.mensaje).toBe('Los meses deben estar entre 0 y 120, o vacíos.');
      e.grados[1].menor = '2';
      e.grados[1].color1 = 'rojo';
      expect(validarEdicion(e)?.mensaje).toBe('Cada grado necesita su color (abajo) en formato #RRGGBB.');
    });

    it('con grados necesita al menos uno', () => {
      const e = edicionDesdeFicha(ficha({ grados: [] }));
      expect(validarEdicion(e)?.mensaje).toBe('Un deporte con grados necesita al menos un grado.');
    });
  });

  it('el código del grado se deriva como en la API (para las rayas doradas de PUM y DAN)', () => {
    expect(codigoDesdeNombre('NEGRO 6º DAN')).toBe('NEGRO_6_DAN');
    expect(codigoDesdeNombre('Gimnasia acrobática')).toBe('GIMNASIA_ACROBATICA');
  });

  it('entradilla con 2, 1 y ninguna escuela', () => {
    expect(textoEntradilla(ficha())).toBe(
      'Lo imparten 2 escuelas: Moiskimdo y Taekwondo Sierra Sur. Un cambio aquí no les llega hasta que sincronices cada una.'
    );
    expect(textoEntradilla(ficha({ escuelas: [{ id: 1, nombre: 'Moiskimdo' }] }))).toBe(
      'Lo imparte 1 escuela: Moiskimdo. Un cambio aquí no le llega hasta que la sincronices.'
    );
    expect(textoEntradilla(ficha({ escuelas: [] }))).toBe('Ninguna escuela lo imparte todavía.');
  });
});
