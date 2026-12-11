export interface GrupoConSede {
  sedeNombre?: string | null;
}

export interface BloqueDeSede<T> {
  sede: string;
  grupos: T[];
}

/**
 * Agrupa los grupos por sede para los selects (`<optgroup>`): solo con varias sedes; con una, devuelve [] y el select va plano.
 * Sedes por nombre, «Sin sede» al final; dentro de cada una se conserva el orden de entrada.
 */
export function agruparPorSede<T extends GrupoConSede>(grupos: readonly T[], variasSedes: boolean): BloqueDeSede<T>[] {
  if (!variasSedes) return [];
  const porSede = new Map<string, T[]>();
  for (const g of grupos) {
    const sede = g.sedeNombre?.trim() || '';
    porSede.set(sede, [...(porSede.get(sede) ?? []), g]);
  }
  const nombradas = [...porSede.keys()].filter((n) => n).sort((a, b) => a.localeCompare(b, 'es'));
  const bloques = nombradas.map((sede) => ({ sede, grupos: porSede.get(sede)! }));
  if (porSede.has('')) bloques.push({ sede: 'Sin sede', grupos: porSede.get('')! });
  return bloques;
}

/** «Nombre · Sede» con varias sedes (sin sede, solo el nombre); con una, el nombre como hasta ahora. */
export function etiquetaGrupoConSede(grupo: GrupoConSede & { nombre: string }, variasSedes: boolean): string {
  const sede = grupo.sedeNombre?.trim();
  return variasSedes && sede ? `${grupo.nombre} · ${sede}` : grupo.nombre;
}
