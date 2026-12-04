import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { TurnoPublico } from './horarios-grupos';

/**
 * Turnos públicos para la home. Llamada propia (sin `EndpointsService`): sin credenciales y con
 * `ERROR_HANDLED_LOCALLY`, para que un fallo no abra el diálogo de error del interceptor en una página pública.
 */
@Injectable({ providedIn: 'root' })
export class EscaparateGruposService {
  private readonly http = inject(HttpClient);

  turnos(): Observable<TurnoPublico[]> {
    return this.http.get<TurnoPublico[]>(`${environment.apiUrl}/turnos/dto`, {
      context: new HttpContext().set(ERROR_HANDLED_LOCALLY, true),
    });
  }
}
