import { Injectable } from '@angular/core';
import { Observable, throwError } from 'rxjs';

import { SolicitudClasePrueba } from './solicitud-clase-prueba';

/** El envío aún no tiene a dónde ir (ver `SolicitudClasePruebaService`). */
export class EnvioSolicitudPendienteError extends Error {
  constructor() {
    super('El envío de la solicitud de clase de prueba está pendiente de su endpoint.');
    this.name = 'EnvioSolicitudPendienteError';
  }
}

/**
 * Envío de «Pide tu clase de prueba gratis».
 *
 * PENDIENTE: el correo de contacto de hoy (`POST /api/mail/enviar`, `EmailRequest`) exige apellidos y un correo válido,
 * y este formulario pide un solo «Teléfono o correo» y ningún apellido. No se rellenan datos falsos: hasta que el
 * propietario apruebe el endpoint propio, el envío falla siempre y el formulario muestra su aviso de fallo (con el
 * teléfono de la escuela) sin perder lo escrito. Al conectarlo, este método hará el POST de la solicitud en el
 * cuerpo (nunca en la URL) y nada más: sin registros en consola, analítica ni almacenamiento local.
 */
@Injectable({ providedIn: 'root' })
export class SolicitudClasePruebaService {
  /** Emite una vez cuando la escuela ha recibido la solicitud; falla con error si no. */
  enviar(solicitud: SolicitudClasePrueba): Observable<void> {
    void solicitud;
    return throwError(() => new EnvioSolicitudPendienteError());
  }
}
