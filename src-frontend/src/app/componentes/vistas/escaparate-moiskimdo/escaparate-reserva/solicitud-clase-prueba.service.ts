import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { VERSION_TEXTO_RESPONSABILIDAD } from './responsabilidad-clase-prueba';
import { SolicitudClasePrueba } from './solicitud-clase-prueba';

/**
 * Lo que devuelve el servidor al recibir la solicitud: el número de la aceptación de responsabilidad y su hora. Los
 * dos son `null` si no llegan o no sirven (el servidor no da número a una solicitud del campo trampa): el envío cuenta
 * como hecho igual, pero el vale no lleva el pie de la aceptación.
 */
export interface RespuestaClasePrueba {
  numero: number | null;
  aceptadaEn: Date | null;
}

/** Lee el cuerpo de la respuesta 200 sin fiarse de su forma. */
export function leerRespuesta(cuerpo: unknown): RespuestaClasePrueba {
  const datos = typeof cuerpo === 'object' && cuerpo !== null ? (cuerpo as Record<string, unknown>) : {};
  const valor = datos['numero'];
  const numero = typeof valor === 'number' && Number.isInteger(valor) && valor > 0 ? valor : null;
  const fecha = typeof datos['aceptadaEn'] === 'string' ? new Date(datos['aceptadaEn']) : null;
  return { numero, aceptadaEn: fecha && !Number.isNaN(fecha.getTime()) ? fecha : null };
}

/**
 * Envío de «Pide tu clase de prueba gratis» (`POST /api/mail/clase-prueba`). Llamada propia, pública: sin credenciales
 * y con `ERROR_HANDLED_LOCALLY`, para que un fallo no abra el diálogo de error del interceptor y lo gestione el
 * formulario. La solicitud va en el cuerpo (nunca en la URL); sin registros en consola, analítica ni almacenamiento.
 * Con ella viaja la aceptación de la responsabilidad y la versión del texto aceptado. El servidor responde 200 con
 * `{ numero, aceptadaEn }`; 400 (datos no válidos) y 409 (la escuela no tiene buzón) llegan como error.
 */
@Injectable({ providedIn: 'root' })
export class SolicitudClasePruebaService {
  private readonly http = inject(HttpClient);

  /**
   * Emite una vez, con la respuesta leída, cuando la escuela ha recibido la solicitud; falla con error si no. `web` es
   * el campo trampa (siempre vacío en una persona real) y viaja tal cual.
   */
  enviar(solicitud: SolicitudClasePrueba, web = ''): Observable<RespuestaClasePrueba> {
    const cuerpo: Record<string, string | number | boolean> = {
      nombre: solicitud.nombre,
      contacto: solicitud.contacto,
      quien: solicitud.quien,
    };
    // El servidor rechaza el nombre y la edad del menor con «yo»: solo viajan para su hijo o hija.
    if (solicitud.quien === 'peque' && solicitud.participante) {
      cuerpo['participante'] = solicitud.participante;
    }
    if (solicitud.quien === 'peque' && solicitud.edad !== null) {
      cuerpo['edad'] = solicitud.edad;
    }
    cuerpo['clase'] = solicitud.clase;
    cuerpo['aceptaResponsabilidad'] = true;
    cuerpo['versionTexto'] = VERSION_TEXTO_RESPONSABILIDAD;
    cuerpo['web'] = web;
    return this.http
      .post<unknown>(`${environment.apiUrl}/mail/clase-prueba`, cuerpo, {
        context: new HttpContext().set(ERROR_HANDLED_LOCALLY, true),
        withCredentials: false,
      })
      .pipe(map(leerRespuesta));
  }
}
