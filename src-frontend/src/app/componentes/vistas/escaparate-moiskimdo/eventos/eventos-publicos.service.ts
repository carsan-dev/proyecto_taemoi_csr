import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { EventoApi } from './eventos-escaparate';

/**
 * Las dos peticiones públicas de las páginas de eventos: las mismas que hacían las vistas viejas (`GET /eventos`, en el
 * orden de la API, y `GET /eventos/{id}` con credenciales), pero con `ERROR_HANDLED_LOCALLY`: el fallo se pinta dentro
 * de la página en vez de abrir el diálogo de error del interceptor. Vive en el chunk de las páginas, no en
 * `EndpointsService` (bundle inicial), como el servicio de turnos de la home.
 */
@Injectable({ providedIn: 'root' })
export class EventosPublicosService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  lista(): Observable<EventoApi[]> {
    return this.http
      .get<EventoApi[]>(`${this.base}/eventos`, { context: new HttpContext().set(ERROR_HANDLED_LOCALLY, true) })
      .pipe(map((eventos) => (Array.isArray(eventos) ? eventos : [])));
  }

  evento(id: number): Observable<EventoApi> {
    return this.http.get<EventoApi>(`${this.base}/eventos/${id}`, {
      withCredentials: true,
      context: new HttpContext().set(ERROR_HANDLED_LOCALLY, true),
    });
  }
}
