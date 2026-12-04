import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { SolicitudClasePrueba } from './solicitud-clase-prueba';

/**
 * Envío de «Pide tu clase de prueba gratis» (`POST /api/mail/clase-prueba`). Llamada propia, pública: sin credenciales
 * y con `ERROR_HANDLED_LOCALLY`, para que un fallo no abra el diálogo de error del interceptor y lo gestione el
 * formulario. La solicitud va en el cuerpo (nunca en la URL); sin registros en consola, analítica ni almacenamiento.
 * El servidor responde 200 sin cuerpo; 400 (datos no válidos) y 409 (la escuela no tiene buzón) llegan como error.
 */
@Injectable({ providedIn: 'root' })
export class SolicitudClasePruebaService {
  private readonly http = inject(HttpClient);

  /**
   * Emite una vez cuando la escuela ha recibido la solicitud; falla con error si no. `web` es el campo trampa
   * (siempre vacío en una persona real) y viaja tal cual.
   */
  enviar(solicitud: SolicitudClasePrueba, web = ''): Observable<void> {
    const cuerpo: Record<string, string | number> = {
      nombre: solicitud.nombre,
      contacto: solicitud.contacto,
      quien: solicitud.quien,
    };
    // El servidor rechaza la edad con «yo»: solo viaja para su hijo o hija y si se escribió.
    if (solicitud.quien === 'peque' && solicitud.edad !== null) {
      cuerpo['edad'] = solicitud.edad;
    }
    cuerpo['clase'] = solicitud.clase;
    cuerpo['web'] = web;
    return this.http
      .post(`${environment.apiUrl}/mail/clase-prueba`, cuerpo, {
        context: new HttpContext().set(ERROR_HANDLED_LOCALLY, true),
        withCredentials: false,
        responseType: 'text',
      })
      .pipe(map(() => undefined));
  }
}
