import { agruparPorSede, etiquetaGrupoConSede } from './agrupar-por-sede';

describe('agruparPorSede', () => {
  const g = (id: number, sedeNombre?: string | null) => ({ id, sedeNombre });

  it('con una sede devuelve vacío', () => {
    expect(agruparPorSede([g(1, 'Casariche')], false)).toEqual([]);
  });

  it('con varias, ordena las sedes, deja «Sin sede» al final y conserva el orden de los grupos', () => {
    const bloques = agruparPorSede([g(1, 'Herrera'), g(2, null), g(3, 'Casariche'), g(4, 'Herrera'), g(5, '  '), g(6, 'Ágreda')], true);
    expect(bloques.map((b) => b.sede)).toEqual(['Ágreda', 'Casariche', 'Herrera', 'Sin sede']);
    expect(bloques.map((b) => b.grupos.map((x) => x.id))).toEqual([[6], [3], [1, 4], [2, 5]]);
  });
});

describe('etiquetaGrupoConSede', () => {
  it('con varias sedes añade « · sede»; sin sede, solo el nombre', () => {
    expect(etiquetaGrupoConSede({ nombre: 'Taekwondo L-X 17:00', sedeNombre: 'Casariche' }, true)).toBe('Taekwondo L-X 17:00 · Casariche');
    expect(etiquetaGrupoConSede({ nombre: 'Huérfano', sedeNombre: null }, true)).toBe('Huérfano');
  });

  it('con una sola sede, solo el nombre', () => {
    expect(etiquetaGrupoConSede({ nombre: 'Taekwondo L-X 17:00', sedeNombre: 'Casariche' }, false)).toBe('Taekwondo L-X 17:00');
  });
});
