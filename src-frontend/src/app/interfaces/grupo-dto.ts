import { AlumnoDTO } from "./alumno-dto";

export interface GrupoDTO {
  id: number;
  nombre: string;
  deporte?: string;
  rangoEdadMin?: number | null;
  rangoEdadMax?: number | null;
  /** Sede del grupo (E9-1); null si no tiene. */
  sedeId?: number | null;
  /** Si los horarios públicos enseñan las plazas del grupo; si falta, sí. */
  mostrarPlazasWeb?: boolean;
  alumnos: AlumnoDTO[];
}
