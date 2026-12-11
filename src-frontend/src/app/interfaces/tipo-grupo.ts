/**
 * Tipo de grupo de la escuela (`GET /api/grupos/tipos`, decisión P-6): cada disciplina activa y, si permite competición,
 * «X Competición» justo detrás. `nombre` es el texto que se guarda en el turno y la clave del conteo por tipo.
 */
export interface TipoGrupo {
  nombre: string;
  /** Código de la disciplina (el `deporte` del grupo). */
  disciplina: string;
  competicion: boolean;
}
