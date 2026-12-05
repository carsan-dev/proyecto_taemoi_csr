export interface Turno {
  id: number;
  diaSemana: string;
  horaInicio: string;
  horaFin: string;
  tipoGrupo: string;
  /** Grupo del turno (`TurnoDTO` de `GET /api/alumnos/{id}/turnos`); `null` si el turno no tiene grupo. */
  grupoId?: number | null;
  /** Nombre del grupo («Taekwondo infantil (5 a 10 años)»). */
  grupoNombre?: string | null;
}
