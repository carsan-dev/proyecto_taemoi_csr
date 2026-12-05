import { RetoDiarioRankingGeneral } from '../../../../interfaces/reto-diario-ranking-general';
import { RetoDiarioRankingSemanal } from '../../../../interfaces/reto-diario-ranking-semanal';
import { etiquetaPropia, vistaClasificacion } from './clasificacion';

const FAMILIA_HUGO = { esFamilia: true, nombreAlumno: 'Hugo', genero: null };

function semana(
  top: Array<[number, string, number, boolean?]>,
  total: number,
  mi: RetoDiarioRankingSemanal['miPosicion'] = null
): RetoDiarioRankingSemanal {
  return {
    deporte: 'TAEKWONDO',
    anioIso: 2027,
    semanaIso: 2,
    totalParticipantes: total,
    top: top.map(([posicion, alias, diasCompletados, yo]) => ({ posicion, alias, diasCompletados, esUsuarioActual: !!yo })),
    miPosicion: mi,
  };
}

function general(
  top: Array<[number, string, number, boolean?]>,
  total: number,
  mi: RetoDiarioRankingGeneral['miPosicion'] = null
): RetoDiarioRankingGeneral {
  return {
    deporte: 'TAEKWONDO',
    totalParticipantes: total,
    top: top.map(([posicion, alias, mejorRacha, yo]) => ({ posicion, alias, mejorRacha, diasCompletadosTotales: 0, esUsuarioActual: !!yo })),
    miPosicion: mi,
  };
}

describe('Área de Moiskimdo · clasificación del reto', () => {
  it('usa la posición de la API (empates con el puesto real) y medallas del 1 al 3', () => {
    const datos = semana(
      [
        [1, 'Alba Ortega', 4],
        [1, 'Marcos Díaz', 4],
        [2, 'Hugo García', 3, true],
        [2, 'Sara Molina', 3],
        [3, 'Iván Torres', 2],
      ],
      38,
      { posicion: 2, alias: 'Hugo García', diasCompletados: 3, diasParaSuperarSiguiente: 2 }
    );
    const v = vistaClasificacion(datos, 'semana', FAMILIA_HUGO);
    expect(v.filas.map((f) => [f.ordinal, f.medalla, f.cifra, f.unidad])).toEqual([
      ['1.º', 'oro', 4, 'días'],
      ['1.º', 'oro', 4, 'días'],
      ['2.º', 'plata', 3, 'días'],
      ['2.º', 'plata', 3, 'días'],
      ['3.º', 'bronce', 2, 'días'],
    ]);
    expect(v.filas[0].textoMedalla).toBe('1.º, oro.');
    expect(v.filas[2].esPropia).toBeTrue();
    expect(v.propiaFuera).toBeNull();
    expect(v.animo).toBe('Te faltan 2 días para pasar al siguiente.');
    expect(v.contador).toBe('Viendo los 5 primeros de 38');
    expect(v.queCuenta).toBe('Días con el reto hecho, de lunes a domingo.');
  });

  it('estado «fuera»: 14.º en «Mejor racha», fila propia aparte con su título', () => {
    const datos = general(
      [
        [1, 'Alba Ortega', 41],
        [2, 'Marcos Díaz', 27],
        [3, 'Sara Molina', 19],
        [4, 'Iván Torres', 15],
        [5, 'Nerea Gil', 12],
      ],
      38,
      { posicion: 14, alias: 'Hugo García', mejorRacha: 9, diasCompletadosTotales: 30, diasParaSuperarSiguiente: 2 }
    );
    const v = vistaClasificacion(datos, 'general', FAMILIA_HUGO);
    expect(v.filas[3].medalla).toBeNull();
    expect(v.filas[3].ordinal).toBe('4.º');
    expect(v.propiaFuera).toEqual(jasmine.objectContaining({ ordinal: '14.º', cifra: 9, esPropia: true }));
    expect(v.tituloPropiaFuera).toBe('Puesto de Hugo: 14.º');
    expect(v.animo).toBe('Te faltan 2 días de racha para pasar al siguiente.');
    expect(v.queCuenta).toBe('La racha más larga de cada uno.');

    const propia = vistaClasificacion(datos, 'general', { esFamilia: false, nombreAlumno: 'Hugo' });
    expect(propia.tituloPropiaFuera).toBe('Tu puesto: 14.º');
  });

  it('estado «primero»: «¡Vas el primero!» / «¡Vas la primera!»', () => {
    const datos = semana([[1, 'Hugo García', 4, true], [2, 'Alba Ortega', 3]], 2, {
      posicion: 1,
      alias: 'Hugo García',
      diasCompletados: 4,
      diasParaSuperarSiguiente: null,
    });
    expect(vistaClasificacion(datos, 'semana', { ...FAMILIA_HUGO, genero: 'MASCULINO' }).animo).toBe('¡Vas el primero!');
    expect(vistaClasificacion(datos, 'semana', FAMILIA_HUGO).animo).toBe('¡Vas en cabeza!');
    expect(vistaClasificacion(datos, 'semana', { esFamilia: true, nombreAlumno: 'Lucía', genero: 'FEMENINO' }).animo).toBe(
      '¡Vas la primera!'
    );
    expect(vistaClasificacion(datos, 'semana', FAMILIA_HUGO).contador).toBeNull();
  });

  it('singular: «Te falta 1 día…» y «1 día»; con 0, «0 días»', () => {
    const datos = semana([[1, 'Lucía García', 2, true], [2, 'Rubén Castro', 1], [3, 'Óscar Vidal', 0]], 3, {
      posicion: 1,
      alias: 'Lucía García',
      diasCompletados: 2,
      diasParaSuperarSiguiente: null,
    });
    const v = vistaClasificacion(datos, 'semana', FAMILIA_HUGO);
    expect(v.filas.map((f) => `${f.cifra} ${f.unidad}`)).toEqual(['2 días', '1 día', '0 días']);
    const fuera = semana([[1, 'Alba', 4]], 9, { posicion: 2, alias: 'Hugo', diasCompletados: 3, diasParaSuperarSiguiente: 1 });
    expect(vistaClasificacion(fuera, 'semana', FAMILIA_HUGO).animo).toBe('Te falta 1 día para pasar al siguiente.');
  });

  it('vacía: sin filas o nadie con días esta semana', () => {
    expect(vistaClasificacion(semana([], 0), 'semana', FAMILIA_HUGO).vacia).toBeTrue();
    expect(vistaClasificacion(semana([[1, 'Alba', 0], [1, 'Hugo', 0, true]], 2), 'semana', FAMILIA_HUGO).vacia).toBeTrue();
    expect(vistaClasificacion(semana([[1, 'Alba', 1]], 1), 'semana', FAMILIA_HUGO).vacia).toBeFalse();
  });

  it('vacía: sin ánimo ni contador, y dice a qué pestaña pertenece', () => {
    const v = vistaClasificacion(semana([[1, 'Alba', 0], [1, 'Hugo', 0, true]], 9), 'semana', FAMILIA_HUGO);
    expect(v.animo).toBeNull();
    expect(v.contador).toBeNull();
    expect(v.periodo).toBe('semana');
  });

  it('solo 5 filas aunque la API mande más', () => {
    const muchas = semana(
      Array.from({ length: 7 }, (_, i) => [i + 1, `A${i}`, 7 - i] as [number, string, number]),
      126
    );
    expect(vistaClasificacion(muchas, 'semana', FAMILIA_HUGO).filas.length).toBe(5);
  });

  it('etiqueta propia: «Tú» o el nombre del hijo', () => {
    expect(etiquetaPropia({ esFamilia: false, nombreAlumno: 'Javier' })).toBe('Tú');
    expect(etiquetaPropia({ esFamilia: true, nombreAlumno: 'Hugo' })).toBe('Hugo');
  });
});
