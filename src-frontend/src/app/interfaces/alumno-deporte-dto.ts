/**
 * DTO for AlumnoDeporte - represents a student's participation in a specific sport
 * IMPORTANT: Property names must match backend AlumnoDeporteDTO.java
 * All per-sport fields are included here (tarifa, grado, licencia, competidor, etc.)
 */
export interface AlumnoDeporteDTO {
  id: number;
  deporte: string; // TAEKWONDO, KICKBOXING, PILATES, DEFENSA_PERSONAL_FEMENINA

  // Grade data (per-sport)
  grado: string | null; // código del grado en el catálogo (p. ej. "BLANCO")
  fechaGrado: Date | string | null;
  aptoParaExamen: boolean;
  /**
   * Rallas hacia el examen (0-10 medias); null si no se usan. Llegan al panel y, desde la fase 3 del área de
   * familias, también a la familia de sus alumnos. Opcionales: un API anterior no las manda.
   */
  mediasRallas?: number | null;
  aplicaRallas?: boolean | null;
  /**
   * Cumple el tiempo mínimo en su grado. Lo mandan el listado de alumnos (`GET /api/alumnos`) y
   * `GET /api/alumnos/{id}/deportes` leído como familia (solo inscripciones activas donde se puede medir).
   */
  cumpleTiempo?: boolean;
  /**
   * Meses naturales que faltan para cumplir el tiempo en el grado, redondeados hacia arriba (0 si ya lo cumple).
   * Solo en `GET /api/alumnos/{id}/deportes` leído como familia, junto a `cumpleTiempo`; ausente si no se puede medir
   * (de baja, sin grado, grado sin meses).
   */
  mesesParaCumplirTiempo?: number;

  // Status and dates
  activo: boolean;
  principal?: boolean;
  fechaAlta: Date | string;
  fechaAltaInicial: Date | string | null; // For seniority calculation
  fechaBaja: Date | string | null;
  antiguedad: string | null; // e.g., "3 años, 2 meses" - calculated from fechaAltaInicial

  // Tarifa (per-sport)
  tipoTarifa: string | null; // Código de la tarifa del catálogo
  cuantiaTarifa: number | null;
  rolFamiliar: string | null; // Para tarifas con requiereRolFamiliar
  grupoFamiliar: string | null; // Para tarifas con requiereGrupoFamiliar

  // Competitor data (per-sport)
  competidor: boolean;
  fechaAltaCompeticion: Date | string | null; // Date when became competitor
  fechaAltaCompetidorInicial: Date | string | null; // Initial competitor registration date (for seniority)
  antiguedadCompetidor: string | null; // e.g., "1 año, 3 meses" - calculated from fechaAltaCompetidorInicial
  categoria: string | null; // Category for competitors (per-sport, only for Taekwondo)
  peso: number | null;
  fechaPeso: Date | string | null;

  // License data (per-sport)
  tieneLicencia: boolean;
  numeroLicencia: number | null;
  fechaLicencia: Date | string | null;
}

/**
 * Alumno completo con todos sus deportes
 */
export interface AlumnoConDeportesDTO {
  // Datos básicos del alumno
  id: number;
  nombre: string;
  apellidos: string;
  nif: string | null;
  fechaNacimiento: Date | string;
  edad: number;
  sexo: string | null;
  email: string | null;
  telefono: string | null;
  telefono2: string | null;
  responsableLegalNombre: string | null;
  responsableLegalNif: string | null;
  telefonoFamiliar: string | null;
  rolFamiliar: string | null;
  grupoFamiliar: string | null;
  numeroExpediente: string | null;
  numeroLicencia: string | null;
  fechaLicencia: Date | string | null;
  peso: number | null;
  altura: number | null;
  talla: string | null;
  activo: boolean;
  fechaAlta: Date | string | null;
  fechaBaja: Date | string | null;
  observaciones: string | null;

  // Datos de fotografía
  fotoAlumno: {
    id: number;
    nombre: string;
    tipo: string;
    datos: string;
  } | null;

  // Datos de tarifa
  tarifa: string | null;
  cuantiaTarifa: number;
  tarifaId: number | null;

  // Datos de categoría
  esCompetidor: boolean;
  categoria: {
    id: number;
    nombre: string;
  } | null;

  // Datos deprecados (single-sport legacy)
  /** @deprecated Use deportes array instead */
  deporte: string | null;
  /** @deprecated Use deportes array instead */
  grado: {
    id: number;
    tipoGrado: string;
  } | null;
  /** @deprecated Use deportes array instead */
  fechaGrado: Date | string | null;
  /** @deprecated Use deportes array instead */
  aptoParaExamen: boolean;

  // Datos multi-deporte (NUEVO)
  deportes: AlumnoDeporteDTO[];

  // Relaciones
  grupos: any[]; // Array de grupos
  turnos: any[]; // Array de turnos
  documentos: any[]; // Array de documentos
}

/**
 * Request para agregar un deporte a un alumno
 */
export interface AgregarDeporteRequest {
  deporte: string;
  gradoInicial: string; // código del grado en el catálogo
}

/**
 * Request para actualizar grado de un deporte
 */
export interface ActualizarGradoDeporteRequest {
  nuevoGrado: string; // código del grado en el catálogo
}
