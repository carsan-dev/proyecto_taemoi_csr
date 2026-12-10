import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../core/http-context';

/**
 * Catálogo común de deportes, API de plataforma (PR-B; `PlataformaDeportesController`; boceto
 * `fase4-catalogo-deportes/boceto-catalogo-deportes.html`, estados 2-10). Solo la sesión de plataforma (d577). Los
 * errores los presenta cada pantalla: traen `{mensaje}` en español.
 */

/** `AplicaGrado`: «Ambos» es `TODOS`; «Nadie (no se usa)», `NINGUNO` (d586, d590). */
export type AplicaGrado = 'TODOS' | 'MENORES' | 'ADULTOS' | 'NINGUNO';

export interface EscuelaRef {
  id: number;
  nombre: string;
}

/** Fila de la lista del catálogo (estado 2). `grados`: los vigentes del molde. */
export interface DeporteResumen {
  id: number;
  codigo: string;
  nombre: string;
  tieneGrados: boolean;
  grados: number;
  activo: boolean;
  orden: number;
  escuelas: EscuelaRef[];
}

export interface GradoMolde {
  id: number;
  codigo: string;
  nombre: string;
  orden: number | null;
  color1: string | null;
  color2: string | null;
  aplicaA: AplicaGrado;
  requiereExamen: boolean;
  mesesMinimosMenor: number | null;
  mesesMinimosAdulto: number | null;
}

/** Ficha del deporte (estados 3-5). */
export interface FichaDeporte {
  id: number;
  codigo: string;
  nombre: string;
  tieneGrados: boolean;
  edadAdulto: number | null;
  permiteCompeticion: boolean;
  requiereLicencia: boolean;
  activo: boolean;
  actualizadoEn: string | null;
  grados: GradoMolde[];
  escuelas: EscuelaRef[];
}

/** Un grado al guardar: con `id`, uno vigente; sin él, nuevo. `requiereExamen` nulo: el que tenía (o sí, si es nuevo). */
export interface GradoMoldeRequest {
  id: number | null;
  nombre: string;
  color1: string;
  color2: string | null;
  aplicaA: AplicaGrado;
  requiereExamen: boolean | null;
  mesesMinimosMenor: number | null;
  mesesMinimosAdulto: number | null;
}

/** La ficha entera, todo o nada. Un grado vigente que no viene se quita. */
export interface FichaDeporteRequest {
  nombre: string;
  tieneGrados: boolean;
  edadAdulto: number | null;
  permiteCompeticion: boolean;
  requiereLicencia: boolean;
  grados: GradoMoldeRequest[];
}

export type EstadoGrados = 'AL_DIA' | 'HAY_CAMBIOS' | 'SIN_GRADOS';

export interface ResumenCambios {
  nuevos: number;
  nombres: number;
  ordenes: number;
  colores: number;
  aplicaA: number;
  requiereExamen: number;
  quitados: number;
  noAplicables: number;
}

/** Tarjeta de un deporte que la escuela imparte (estado 7). */
export interface DeporteDeEscuela {
  deporteId: number;
  codigo: string;
  nombre: string;
  nombreVisible: string;
  tieneGrados: boolean;
  alumnosActivos: number;
  grupos: number;
  grados: number;
  estado: EstadoGrados;
  cambios: ResumenCambios;
  gradosSincronizadosEn: string | null;
}

/** Tarjeta de un deporte del catálogo que la escuela no imparte. */
export interface DeporteDisponible {
  deporteId: number;
  codigo: string;
  nombre: string;
  tieneGrados: boolean;
  grados: number;
}

export interface DeportesDeEscuela {
  organizacionId: number;
  nombre: string;
  imparte: DeporteDeEscuela[];
  noImparte: DeporteDisponible[];
}

export interface DeporteEnResumen {
  deporteId: number;
  codigo: string;
  nombre: string;
  estado: EstadoGrados;
}

/** Fila del estado 6. */
export interface EscuelaConDeportes {
  organizacionId: number;
  nombre: string;
  deportes: DeporteEnResumen[];
  deportesConCambios: number;
}

export type TipoCambio = 'NUEVO' | 'CAMBIADO' | 'QUITADO';

/** Campo distinto entre el molde y la copia: `nombre`, `orden`, `color1`, `color2`, `aplicaA` o `requiereExamen`. */
export interface CampoCambiado {
  campo: string;
  antes: string | null;
  despues: string | null;
}

/** Motivo de un cambio que no se aplica (`ComparacionGrados`). */
export type MotivoNoAplicable = 'CON_ALUMNOS' | 'CON_PRODUCTOS' | 'CODIGO_OCUPADO' | 'MESES_NO_APLICABLES';

export interface CambioGrado {
  tipo: TipoCambio;
  deporteGradoId: number | null;
  gradoId: number | null;
  codigo: string | null;
  nombre: string;
  despuesDe: string | null;
  campos: CampoCambiado[];
  alumnos: number;
  conProductos: boolean;
  seAplica: boolean;
  motivo: MotivoNoAplicable | string | null;
}

export interface CambiosDeDeporte {
  deporteId: number;
  nombre: string;
  gradosSincronizadosEn: string | null;
  cambios: CambioGrado[];
}

export interface ResultadoSincronizacion {
  deporteId: number;
  gradosSincronizadosEn: string | null;
  aplicados: CambioGrado[];
  noAplicados: CambioGrado[];
}

/** Cuerpo del 409 de quitar (d578). */
export interface DeporteEnUso {
  mensaje: string;
  alumnosActivos: number;
  grupos: number;
}

/** El `{mensaje}` (o el texto) de una respuesta de error; null si no trae ninguno. */
export function mensajeDeErrorApi(error: unknown): string | null {
  if (!(error instanceof HttpErrorResponse)) {
    return null;
  }
  const cuerpo = error.error;
  if (typeof cuerpo === 'string' && cuerpo.trim()) {
    return cuerpo.trim();
  }
  const mensaje = cuerpo?.mensaje ?? cuerpo?.message;
  return typeof mensaje === 'string' && mensaje.trim() ? mensaje.trim() : null;
}

@Injectable({ providedIn: 'root' })
export class DeportesPlataformaService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/plataforma`;

  private opciones() {
    return { withCredentials: true, context: new HttpContext().set(ERROR_HANDLED_LOCALLY, true) };
  }

  deportes(): Observable<DeporteResumen[]> {
    return this.http.get<DeporteResumen[]>(`${this.base}/deportes`, this.opciones());
  }

  ficha(id: number): Observable<FichaDeporte> {
    return this.http.get<FichaDeporte>(`${this.base}/deportes/${id}`, this.opciones());
  }

  crear(ficha: FichaDeporteRequest): Observable<FichaDeporte> {
    return this.http.post<FichaDeporte>(`${this.base}/deportes`, ficha, this.opciones());
  }

  guardar(id: number, ficha: FichaDeporteRequest): Observable<FichaDeporte> {
    return this.http.put<FichaDeporte>(`${this.base}/deportes/${id}`, ficha, this.opciones());
  }

  escuelas(): Observable<EscuelaConDeportes[]> {
    return this.http.get<EscuelaConDeportes[]>(`${this.base}/escuelas/deportes`, this.opciones());
  }

  deportesDeEscuela(organizacionId: number): Observable<DeportesDeEscuela> {
    return this.http.get<DeportesDeEscuela>(`${this.base}/escuelas/${organizacionId}/deportes`, this.opciones());
  }

  activar(organizacionId: number, deporteId: number): Observable<DeporteDeEscuela> {
    return this.http.post<DeporteDeEscuela>(`${this.base}/escuelas/${organizacionId}/deportes/${deporteId}`, null, this.opciones());
  }

  quitar(organizacionId: number, deporteId: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/escuelas/${organizacionId}/deportes/${deporteId}`, this.opciones());
  }

  cambios(organizacionId: number, deporteId: number): Observable<CambiosDeDeporte> {
    return this.http.get<CambiosDeDeporte>(`${this.base}/escuelas/${organizacionId}/deportes/${deporteId}/cambios`, this.opciones());
  }

  aplicar(organizacionId: number, deporteId: number): Observable<ResultadoSincronizacion> {
    return this.http.post<ResultadoSincronizacion>(
      `${this.base}/escuelas/${organizacionId}/deportes/${deporteId}/cambios`,
      null,
      this.opciones()
    );
  }
}
