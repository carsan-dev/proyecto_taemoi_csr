import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { PaginatedResponse } from '../../interfaces/paginated-response';
import { contextoErrorLocal } from '../carga/lecturas-panel.service';

/** «¿Para quién es?» del formulario de la web: `yo` (para quien escribe) o `peque` (para su hijo o hija). */
export type QuienAceptacion = 'yo' | 'peque';

/** Una aceptación de la asunción de responsabilidad de la clase gratis (fila de `aceptacion_clase_prueba`). */
export interface AceptacionClaseGratis {
  /** El «N.º» del vale (id de la fila); en pantalla, con cuatro cifras. */
  numero: number;
  /** Cuándo se aceptó: ISO-8601 con el desfase de Europe/Madrid (`2027-03-15T10:30:00+01:00`). */
  aceptadaEn: string;
  /** Quien la pide y acepta. */
  nombre: string;
  /** Teléfono (9 cifras sin separadores) o correo, tal como se guardó. */
  contacto: string;
  quien: QuienAceptacion;
  /** Nombre del hijo o hija; `null` con `quien = 'yo'`. */
  participante: string | null;
  /** Edad del hijo o hija si la indicó; `null` si no (o con `quien = 'yo'`). */
  edad: number | null;
  /** Clave de la clase tal como la manda la web (`tkd-inf`, `tkd`, `kick`, `pilates`, `dpf`, `acondicionamiento`); `nose` o `null` = «Aún no lo sé». */
  clase: string | null;
  /** Versión del texto aceptado (hoy 1). */
  versionTexto: number;
}

export interface FiltrosAceptaciones {
  /** Lo escrito en el buscador, recortado; vacío = sin búsqueda. */
  texto: string;
  /** Día local `yyyy-MM-dd` (Europe/Madrid), inclusive; `null` = sin límite. */
  desde: string | null;
  hasta: string | null;
}

export const RUTA_ACEPTACIONES = `${environment.apiUrl}/clase-prueba/aceptaciones`;

/**
 * Lectura de las aceptaciones de la clase gratis para el panel (Alumnos › Clases gratis). Solo lectura.
 *
 * CONTRATO DE LA API (lo implementa después la rama de la API; mismos nombres y forma que `GET /api/admin/auditoria/eventos`):
 *
 *   GET /api/clase-prueba/aceptaciones?page=1&size=25[&texto=…][&desde=yyyy-MM-dd][&hasta=yyyy-MM-dd]
 *
 *   - Sesión: propietario o administrador de la escuela ACTIVA (ROLE_ADMIN o ROLE_MANAGER; membresía PROPIETARIO o
 *     ADMINISTRADOR). Responsable de sede, profesor y familias: 403. Solo las filas de la organización activa.
 *   - `page`: 1-based (por defecto 1). `size`: por defecto 25.
 *   - `texto` (opcional; el panel lo manda recortado y solo si no está vacío). La lógica es del SERVIDOR, sin tildes ni
 *     mayúsculas:
 *       · quitando un prefijo «N.º», «Nº», «N.», «N» y los espacios, si quedan de 1 a 4 cifras → SOLO el N.º (`id`):
 *         «7», «0007» y «N.º 0007» encuentran la 7;
 *       · si no, coincide por contenido en `nombre`, `participante` o `contacto`; y si quedan 5 cifras o más, también en
 *         el `contacto` sin espacios (el teléfono).
 *   - `desde` / `hasta` (opcionales, ISO `yyyy-MM-dd`): días locales de Europe/Madrid, los dos INCLUSIVOS, sobre
 *     `aceptada_en`. El panel no manda un rango cruzado (desde > hasta); si llegara, el servidor responde 400.
 *   - Orden: `aceptada_en` descendente y, a igualdad, `id` descendente (las más recientes primero).
 *   - Respuesta 200: la página de Spring, como el registro de acciones:
 *       { "content": [AceptacionClaseGratis…], "totalElements": 38, "totalPages": 2, "size": 25, "number": 0 }
 *     con cada elemento
 *       { "numero": 37, "aceptadaEn": "2027-03-15T10:30:00+01:00", "nombre": "Ana Pérez Ruiz",
 *         "contacto": "688000898", "quien": "peque", "participante": "Lucía Pérez", "edad": 8,
 *         "clase": "tkd-inf", "versionTexto": 1 }
 *     `aceptadaEn` en ISO-8601 con el desfase de Europe/Madrid (como `AceptacionClasePruebaResponse`); `participante`,
 *     `edad` y `clase` pueden ser `null`.
 *   - El detalle sale del elemento de la lista: no hay `GET …/{numero}`.
 */
@Injectable({ providedIn: 'root' })
export class AceptacionesClaseGratisService {
  private readonly http = inject(HttpClient);

  aceptaciones(filtros: FiltrosAceptaciones, page: number, size: number): Observable<PaginatedResponse<AceptacionClaseGratis>> {
    let params = new HttpParams().set('page', page.toString()).set('size', size.toString());
    const texto = filtros.texto.trim();
    if (texto) {
      params = params.set('texto', texto);
    }
    if (filtros.desde) {
      params = params.set('desde', filtros.desde);
    }
    if (filtros.hasta) {
      params = params.set('hasta', filtros.hasta);
    }
    return this.http.get<PaginatedResponse<AceptacionClaseGratis>>(RUTA_ACEPTACIONES, {
      params,
      withCredentials: true,
      context: contextoErrorLocal(),
    });
  }
}
