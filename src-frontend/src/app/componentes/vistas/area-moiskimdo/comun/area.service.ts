import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { DestroyRef, Injectable, Signal, WritableSignal, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, Subscription, map, tap } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { AlumnoDeporteDTO } from '../../../../interfaces/alumno-deporte-dto';
import { ConvocatoriaDTO } from '../../../../interfaces/convocatoria-dto';
import { Documento } from '../../../../interfaces/documento';
import { MaterialExamenDTO } from '../../../../interfaces/material-examen';
import { RetoDiarioEstado } from '../../../../interfaces/reto-diario-estado';
import { RetoDiarioRankingGeneral } from '../../../../interfaces/reto-diario-ranking-general';
import { RetoDiarioRankingSemanal } from '../../../../interfaces/reto-diario-ranking-semanal';
import { Turno } from '../../../../interfaces/turno';

/** Una persona del selector: un alumno vinculado a la cuenta (`GET /api/auth/user/alumnos`). */
export interface PersonaArea {
  readonly id: number;
  readonly nombre: string;
  readonly apellidos?: string | null;
}

/** Turno tal como lo manda la API a la familia: la interfaz común aún no declara el grupo. */
export interface TurnoArea extends Turno {
  readonly grupoId?: number | null;
  readonly grupoNombre?: string | null;
}

/** Estado de una carga del área: cargando (esqueletos), lista o con error (aviso en la hoja, nunca emergente). */
export type EstadoCarga<T> =
  | { readonly estado: 'cargando' }
  | { readonly estado: 'listo'; readonly datos: T }
  | { readonly estado: 'error' };

/** Una carga cacheada: su estado y cómo volver a pedirla («Volver a intentar»). */
export interface Recurso<T> {
  readonly estado: Signal<EstadoCarga<T>>;
  reintentar(): void;
}

export type TipoClasificacion = 'semanal' | 'general';

/** Filas de cada clasificación (como hoy, decisión W-X). */
export const FILAS_CLASIFICACION = 5;

interface Entrada {
  readonly estado: WritableSignal<EstadoCarga<unknown>>;
  readonly peticion: () => Observable<unknown>;
  suscripcion: Subscription | null;
}

/**
 * Estado común del área de familias, provisto en el marco (`AreaMoiskimdoComponent`): las personas de la cuenta, la
 * persona elegida (la misma en todas las pestañas: se refleja en `?alumnoId` y los enlaces de la navegación la
 * llevan) y las cargas por alumno con su caché y su reintento.
 *
 * Todas las peticiones llevan `ERROR_HANDLED_LOCALLY`: el fallo se pinta dentro de la pantalla (aviso con Maki y
 * «Volver a intentar»), nunca con el diálogo del interceptor. Vive en el chunk del área, no en `EndpointsService`
 * (bundle inicial). La caché vive lo que vive el marco: cada pantalla es una ruta con su marco, así que al cambiar de
 * pestaña se vuelve a pedir (la persona elegida sigue, por la URL).
 */
@Injectable()
export class AreaService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly api = environment.apiUrl;
  private readonly cache = new Map<string, Entrada>();

  /**
   * Nombre corto de la cuenta para el botón «Cuenta» («Marta»). Hoy la API no lo da a la familia (hueco H2): se queda
   * vacío y el botón dice «Cuenta». No se usa la parte del correo antes de la @.
   */
  readonly nombreCuenta = signal<string | null>(null);

  private readonly personasRecurso = this.recurso<PersonaArea[]>('personas', () =>
    this.http
      .get<PersonaArea[]>(`${this.api}/auth/user/alumnos`, this.opciones())
      .pipe(map((personas) => (Array.isArray(personas) ? personas.filter((p) => p && typeof p.id === 'number') : [])))
  );

  /** La carga de las personas: «cargando» (esqueletos), «error» o la lista (vacía: cuenta sin alumno vinculado). */
  readonly cargaPersonas = this.personasRecurso.estado;
  readonly personas = computed<readonly PersonaArea[]>(() => {
    const carga = this.cargaPersonas();
    return carga.estado === 'listo' ? carga.datos : [];
  });

  /** `alumnoId` de la URL (o el último elegido). Si no es de la cuenta, se ve la primera persona. */
  private readonly pedida = signal<number | null>(null);

  readonly elegida = computed<PersonaArea | null>(() => {
    const personas = this.personas();
    const pedida = this.pedida();
    return personas.find((p) => p.id === pedida) ?? personas[0] ?? null;
  });

  /** Parámetros de consulta de los enlaces del área: la persona elegida, solo si hay donde elegir. */
  readonly consulta = computed<{ alumnoId?: number }>(() => {
    const elegida = this.elegida();
    return elegida && this.personas().length > 1 ? { alumnoId: elegida.id } : {};
  });

  constructor() {
    this.ruta.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((parametros) => {
      const id = Number(parametros.get('alumnoId'));
      this.pedida.set(Number.isInteger(id) && id > 0 ? id : null);
    });
    this.destroyRef.onDestroy(() => this.cache.forEach((e) => e.suscripcion?.unsubscribe()));
  }

  /** Vuelve a pedir las personas (botón «Volver a intentarlo» del aviso de error). */
  reintentarPersonas(): void {
    this.personasRecurso.reintentar();
  }

  /** Elige a quién ver y lo deja en la URL (sin nueva entrada en el historial). */
  elegir(id: number): void {
    if (!this.personas().some((p) => p.id === id)) {
      return;
    }
    this.pedida.set(id);
    void this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { alumnoId: id },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  deportes(alumnoId: number): Recurso<AlumnoDeporteDTO[]> {
    return this.lista(`deportes:${alumnoId}`, `${this.api}/alumnos/${alumnoId}/deportes`);
  }

  turnos(alumnoId: number): Recurso<TurnoArea[]> {
    return this.lista(`turnos:${alumnoId}`, `${this.api}/alumnos/${alumnoId}/turnos`);
  }

  convocatorias(alumnoId: number): Recurso<ConvocatoriaDTO[]> {
    return this.lista(`convocatorias:${alumnoId}`, `${this.api}/convocatorias/alumnos/${alumnoId}`);
  }

  documentos(alumnoId: number): Recurso<Documento[]> {
    return this.lista(`documentos:${alumnoId}`, `${this.api}/alumnos/${alumnoId}/documentos`);
  }

  estadoReto(alumnoId: number): Recurso<RetoDiarioEstado> {
    return this.recurso(`reto:${alumnoId}`, () =>
      this.http.get<RetoDiarioEstado>(`${this.api}/alumnos/${alumnoId}/reto-diario`, this.opciones())
    );
  }

  clasificacion(alumnoId: number, tipo: 'semanal', deporte: string): Recurso<RetoDiarioRankingSemanal>;
  clasificacion(alumnoId: number, tipo: 'general', deporte: string): Recurso<RetoDiarioRankingGeneral>;
  clasificacion(
    alumnoId: number,
    tipo: TipoClasificacion,
    deporte: string
  ): Recurso<RetoDiarioRankingSemanal | RetoDiarioRankingGeneral> {
    const params = new HttpParams().set('deporte', deporte).set('limit', String(FILAS_CLASIFICACION));
    return this.recurso(`clasificacion:${alumnoId}:${tipo}:${deporte}`, () =>
      this.http.get<RetoDiarioRankingSemanal | RetoDiarioRankingGeneral>(
        `${this.api}/alumnos/${alumnoId}/reto-diario/ranking-${tipo}`,
        { ...this.opciones(), params }
      )
    );
  }

  /**
   * Material de examen tal como llega de la API. Las URL de reproducción y descarga se arman en la pantalla de Examen
   * con los `obtenerUrl…MaterialExamenAlumno` de `EndpointsService` (como hace hoy su `normalizarUrlsMaterialExamen`).
   */
  material(alumnoId: number, deporte: string): Recurso<MaterialExamenDTO> {
    return this.recurso(`material:${alumnoId}:${deporte}`, () =>
      this.http.get<MaterialExamenDTO>(
        `${this.api}/alumnos/${alumnoId}/deportes/${encodeURIComponent(deporte)}/material-examen`,
        this.opciones()
      )
    );
  }

  /**
   * «Hecho»: marca el reto de hoy. Si sale bien, el estado del reto queda al día y las clasificaciones de ese alumno se
   * vuelven a pedir (como hoy). El fallo lo pinta la pantalla junto al botón.
   */
  completarReto(alumnoId: number): Observable<RetoDiarioEstado> {
    return this.http
      .put<RetoDiarioEstado>(`${this.api}/alumnos/${alumnoId}/reto-diario/completar`, {}, this.opciones())
      .pipe(
        tap((estado) => {
          this.entrada(`reto:${alumnoId}`)?.estado.set({ estado: 'listo', datos: estado });
          for (const [clave, entrada] of this.cache) {
            if (clave.startsWith(`clasificacion:${alumnoId}:`)) {
              this.pedir(entrada);
            }
          }
        })
      );
  }

  private opciones() {
    return { withCredentials: true, context: new HttpContext().set(ERROR_HANDLED_LOCALLY, true) };
  }

  private lista<T>(clave: string, url: string): Recurso<T[]> {
    return this.recurso(clave, () =>
      this.http.get<T[]>(url, this.opciones()).pipe(map((datos) => (Array.isArray(datos) ? datos : [])))
    );
  }

  private entrada(clave: string): Entrada | undefined {
    return this.cache.get(clave);
  }

  /** La carga de `clave`: la primera vez se pide; después, la misma (también si falló, hasta «Volver a intentar»). */
  private recurso<T>(clave: string, peticion: () => Observable<T>): Recurso<T> {
    let entrada = this.cache.get(clave);
    if (!entrada) {
      entrada = { estado: signal<EstadoCarga<unknown>>({ estado: 'cargando' }), peticion, suscripcion: null };
      this.cache.set(clave, entrada);
      this.pedir(entrada);
    }
    const fija = entrada;
    return {
      estado: fija.estado.asReadonly() as Signal<EstadoCarga<T>>,
      reintentar: () => this.pedir(fija),
    };
  }

  private pedir(entrada: Entrada): void {
    entrada.suscripcion?.unsubscribe();
    entrada.estado.set({ estado: 'cargando' });
    entrada.suscripcion = entrada.peticion().subscribe({
      next: (datos) => entrada.estado.set({ estado: 'listo', datos }),
      error: () => entrada.estado.set({ estado: 'error' }),
    });
  }
}
