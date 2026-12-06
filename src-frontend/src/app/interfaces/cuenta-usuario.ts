/**
 * Ficha que ve la cuenta de la sesión. `GET /api/auth/user/alumnos` la manda completa; en `GET /api/auth/user`
 * (`alumnoDTO`) solo llegan `id`, `nombre` y `apellidos`.
 */
export interface AlumnoParaUsuarioDTO {
  id: number;
  nombre: string;
  apellidos: string;
  /** Género de la ficha. Ausente si la ficha no lo tiene. */
  genero?: 'FEMENINO' | 'MASCULINO';
  /**
   * Relación de la cuenta con la ficha en la escuela de la sesión: su propia ficha o la de alguien a su cargo.
   * Ausente si la cuenta ve la ficha sin vínculo guardado (por el email, en la escuela con comportamiento heredado).
   */
  relacion?: 'PROPIO' | 'TUTOR';
}

/** Respuesta de `GET /api/auth/user`: la cuenta de la sesión. */
export interface UsuarioConAlumnoAsociadoDTO {
  id: number;
  email: string;
  /** Ficha preferida de la cuenta en la escuela de la sesión; null si no tiene. */
  alumnoDTO: AlumnoParaUsuarioDTO | null;
  /** Nombre corto de la cuenta: el preferido y, si no, el nombre. Ausente si los dos están vacíos. */
  nombreCorto?: string;
}
