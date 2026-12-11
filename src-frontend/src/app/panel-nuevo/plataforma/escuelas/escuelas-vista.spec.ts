import { CambioGrado, GradoMolde, ResumenCambios } from '../../../servicios/plataforma/deportes-plataforma.service';
import {
  cintosCambio,
  escuelaParaEntrar,
  filasEscuelas,
  detalleCambio,
  frasesBloqueo,
  textoAplicado,
  textoAplicar,
  textoDeportesEscuela,
  textoMotivo,
  textoResumenCambios,
  textoRevisar,
  tipoCambio,
} from './escuelas-vista';

const NINGUNO: ResumenCambios = { nuevos: 0, nombres: 0, ordenes: 0, colores: 0, aplicaA: 0, requiereExamen: 0, quitados: 0, noAplicables: 0 };

function cambio(extra: Partial<CambioGrado>): CambioGrado {
  return {
    tipo: 'CAMBIADO',
    deporteGradoId: 9,
    gradoId: 109,
    codigo: 'AZUL_ROJO',
    nombre: 'AZUL-ROJO',
    despuesDe: null,
    campos: [],
    alumnos: 0,
    conProductos: false,
    seAplica: true,
    motivo: null,
    ...extra,
  };
}

const texto = (trozos: { texto: string }[]) => trozos.map((t) => t.texto).join('');

describe('escuelas-vista (catálogo común, estados 6-10)', () => {
  it('estado 6: deportes de la escuela', () => {
    expect(
      textoDeportesEscuela({
        organizacionId: 1,
        nombre: 'Moiskimdo',
        deportesConCambios: 0,
        deportes: ['Taekwondo', 'Kickboxing', 'Pilates', 'Defensa personal femenina'].map((nombre, i) => ({
          deporteId: i,
          codigo: nombre,
          nombre,
          estado: 'AL_DIA' as const,
        })),
      })
    ).toBe('4 deportes: Taekwondo, Kickboxing, Pilates y Defensa personal femenina');
  });

  it('estado 7: resumen de cambios de la tarjeta', () => {
    expect(textoResumenCambios({ ...NINGUNO, nuevos: 1, colores: 1, quitados: 1, noAplicables: 1 })).toBe(
      '1 grado nuevo, 1 color cambiado y 1 grado quitado.'
    );
    expect(textoResumenCambios({ ...NINGUNO, nuevos: 2 })).toBe('2 grados nuevos.');
    expect(textoResumenCambios(NINGUNO)).toBe('');
  });

  it('estado 9: el bloqueo dice cuántos alumnos y grupos y qué hacer', () => {
    const f = frasesBloqueo('Taekwondo Sierra Sur', 'Taekwondo', { alumnosActivos: 248, grupos: 14 });
    expect(texto(f.situacion)).toBe('Taekwondo Sierra Sur tiene 248 alumnos activos y 14 grupos activos de taekwondo.');
    expect(f.situacion.filter((t) => t.fuerte).map((t) => t.texto)).toEqual(['248 alumnos activos', '14 grupos activos']);
    expect(f.salida).toBe('Pasa esos alumnos a otro deporte o dalos de baja, y cierra los grupos. Después podrás quitarlo.');
    expect(texto(frasesBloqueo('X', 'Pilates', { alumnosActivos: 0, grupos: 1 }).situacion)).toBe('X tiene 1 grupo activo de pilates.');
    expect(frasesBloqueo('X', 'Pilates', { alumnosActivos: 0, grupos: 1 }).salida).toBe('Cierra ese grupo. Después podrás quitarlo.');
  });

  it('cada motivo de no aplicación tiene su texto humano', () => {
    expect(textoMotivo({ motivo: 'CON_ALUMNOS', conProductos: true })).toBe(
      'No se aplica mientras haya alumnos en ese grado. Tampoco si tiene productos de examen. Cámbialos de grado y vuelve a sincronizar.'
    );
    for (const motivo of ['CON_ALUMNOS', 'CON_PRODUCTOS', 'CODIGO_OCUPADO', 'MESES_NO_APLICABLES']) {
      const t = textoMotivo({ motivo, conProductos: false });
      expect(t).withContext(motivo).toMatch(/^No se aplica/);
      expect(t).withContext(motivo).not.toContain(motivo);
    }
  });

  it('tipo y detalle de cada cambio', () => {
    expect(tipoCambio(cambio({ tipo: 'NUEVO' })).texto).toBe('Grado nuevo');
    expect(texto(detalleCambio(cambio({ tipo: 'NUEVO', despuesDe: 'NEGRO 5º DAN' })))).toBe('Después de NEGRO 5º DAN.');
    const color = cambio({ campos: [{ campo: 'color2', antes: '#FF0000', despues: '#C8102E' }] });
    expect(tipoCambio(color).texto).toBe('Color cambiado');
    expect(texto(detalleCambio(color))).toBe('Arriba: #FF0000 → #C8102E.');
    const aplica = cambio({ campos: [{ campo: 'aplicaA', antes: 'TODOS', despues: 'MENORES' }] });
    expect(texto(detalleCambio(aplica))).toBe('A quién aplica: Ambos → Menores.');
    const quitado = cambio({ tipo: 'QUITADO', alumnos: 6, seAplica: false, motivo: 'CON_ALUMNOS' });
    expect(tipoCambio(quitado).texto).toBe('Grado quitado');
    expect(texto(detalleCambio(quitado))).toBe('6 alumnos tienen este grado.');
  });

  it('cinturones: el de antes sale del molde con los colores de antes', () => {
    const molde = new Map<number, GradoMolde>([
      [
        9,
        {
          id: 9,
          codigo: 'AZUL_ROJO',
          nombre: 'AZUL-ROJO',
          orden: 9,
          color1: '#0000FF',
          color2: '#C8102E',
          aplicaA: 'TODOS',
          requiereExamen: true,
          mesesMinimosMenor: 10,
          mesesMinimosAdulto: null,
        },
      ],
    ]);
    const c = cintosCambio(cambio({ campos: [{ campo: 'color2', antes: '#FF0000', despues: '#C8102E' }] }), molde);
    expect(c.antes).toEqual({ color1: '#0000FF', color2: '#FF0000' });
    expect(c.despues).toEqual({ color1: '#0000FF', color2: '#C8102E' });
    expect(cintosCambio(cambio({ tipo: 'QUITADO' }), molde)).toEqual({ antes: null, despues: null });
  });

  it('textos del diálogo y del aviso', () => {
    expect(textoRevisar('Taekwondo', 'Taekwondo Sierra Sur', '2026-11-12T10:00:00')).toBe(
      'El catálogo de Taekwondo ha cambiado desde la última vez (12/11/2026). Revisa los cambios antes de aplicarlos a Taekwondo Sierra Sur.'
    );
    expect(textoAplicar(2)).toBe('Aplicar 2 cambios');
    expect(textoAplicar(0)).toBe('Aplicar');
    expect(textoAplicado('Taekwondo', 2, 1)).toBe('Taekwondo: 2 cambios aplicados; 1 no se ha aplicado.');
  });
});

describe('escuelas-vista: «Darme acceso»', () => {
  const deporte = (organizacionId: number) => ({ organizacionId, nombre: `Escuela ${organizacionId}`, deportes: [], deportesConCambios: 0 });

  it('filasEscuelas: el logo con la regla de la API (subido, heredado o ninguno) y sin datos, sin acceso', () => {
    const filas = filasEscuelas(
      [deporte(1), deporte(2), deporte(3), deporte(4)],
      [
        { id: 1, nombre: 'Escuela 1', tieneLogo: true, marcaHeredada: true, colorPrimario: '#1A2230', soyPropietario: true },
        { id: 2, nombre: 'Escuela 2', tieneLogo: false, marcaHeredada: true, colorPrimario: null, soyPropietario: false },
        { id: 3, nombre: 'Escuela 3', tieneLogo: false, marcaHeredada: false, colorPrimario: '#C8102E', soyPropietario: false },
      ]
    );
    expect(filas.map((f) => f.logo)).toEqual(['SUBIDO', 'LEGADO', 'NINGUNO', 'NINGUNO']);
    expect(filas.map((f) => f.soyPropietario)).toEqual([true, false, false, false]);
    expect(filas[3].colorPrimario).toBeNull();
  });

  it('escuelaParaEntrar: con logo subido lleva una versión (para su URL); sin él, ninguna', () => {
    const base = { organizacionId: 2, nombre: 'Taekwondo Sierra Sur', colorPrimario: '#C8102E' };
    expect(escuelaParaEntrar({ ...base, logo: 'SUBIDO' }, 1234)).toEqual(
      jasmine.objectContaining({ id: 2, nombre: 'Taekwondo Sierra Sur', logo: 'SUBIDO', logoVersion: 1234, colorPrimario: '#C8102E' })
    );
    expect(escuelaParaEntrar({ ...base, logo: 'LEGADO' }, 1234)).toEqual(jasmine.objectContaining({ logo: 'LEGADO', logoVersion: null }));
    expect(escuelaParaEntrar({ ...base, logo: 'NINGUNO' }, 1234)).toEqual(jasmine.objectContaining({ logo: 'NINGUNO', logoVersion: null }));
  });
});
