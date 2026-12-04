import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { TurnoPublico } from './horarios-grupos';

/**
 * Turnos públicos para la home. Llamada propia (sin `EndpointsService`): sin credenciales y con
 * `ERROR_HANDLED_LOCALLY`, para que un fallo no abra el diálogo de error del interceptor en una página pública.
 * Los turnos se piden una sola vez por página y se comparten (bloque de grupos y vale de la clase de prueba); si la
 * petición falla no se guarda nada y la siguiente llamada vuelve a pedirlos.
 */
@Injectable({ providedIn: 'root' })
export class EscaparateGruposService {
  private readonly http = inject(HttpClient);

  private compartidos$: Observable<TurnoPublico[]> | null = null;

  turnos(): Observable<TurnoPublico[]> {
    this.compartidos$ ??= this.http
      .get<TurnoPublico[]>(`${environment.apiUrl}/turnos/dto`, {
        context: new HttpContext().set(ERROR_HANDLED_LOCALLY, true),
      })
      .pipe(shareReplay({ bufferSize: 1, refCount: false }));
    return this.compartidos$;
  }
}
