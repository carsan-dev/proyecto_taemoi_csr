import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';

/**
 * Ficheros privados del material de examen (PDF para el visor y descarga del temario). Como la vista vieja
 * (`descargarArchivoPrivado` y `descargarDocumentoSeleccionado`), pero con `ERROR_HANDLED_LOCALLY`: el fallo se
 * pinta en la fila («No se ha podido abrir. Inténtalo otra vez.»), nunca con el diálogo del interceptor ni con Swal.
 * Vive en el chunk de la pantalla de Examen (solo la usa ella).
 */
@Injectable({ providedIn: 'root' })
export class ArchivosMaterialService {
  private readonly http = inject(HttpClient);

  /** El fichero como `Blob` (con la sesión). */
  blob(url: string): Observable<Blob> {
    return this.http.get(url, {
      withCredentials: true,
      responseType: 'blob',
      context: new HttpContext().set(ERROR_HANDLED_LOCALLY, true),
    });
  }

  /** Guarda el fichero con su nombre; en iOS lo abre en otra pestaña (allí `download` no funciona), como hoy. */
  guardar(blob: Blob, nombre: string): void {
    const url = globalThis.URL.createObjectURL(blob);
    if (this.esIOS()) {
      const pestana = globalThis.window?.open(url, '_blank', 'noopener');
      if (!pestana) {
        globalThis.window?.location.assign(url);
      }
      setTimeout(() => globalThis.URL.revokeObjectURL(url), 60_000);
      return;
    }
    const enlace = globalThis.document?.createElement('a');
    if (enlace) {
      enlace.href = url;
      enlace.download = nombre;
      enlace.click();
    }
    globalThis.URL.revokeObjectURL(url);
  }

  /** iOS: si el `Blob` falla, la vista vieja abre la URL directa (Safari descarga con la cookie de sesión). */
  abrirDirecto(url: string): void {
    globalThis.window?.location.assign(url);
  }

  esIOS(): boolean {
    const nav = globalThis.navigator;
    if (!nav) return false;
    return /iPad|iPhone|iPod/.test(nav.userAgent ?? '') || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  }
}
