import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, InjectionToken, inject } from '@angular/core';
import { Observable, map, of } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../../core/http-context';
import { Documento } from '../../../../interfaces/documento';
import { nombreDescarga } from '../logica/documentos';

/** Lo que el servicio usa de la ventana: abrir pestañas, navegar, URL de blobs y el enlace de descarga. */
export type VentanaDocumentos = Pick<Window, 'open' | 'setTimeout'> & {
  readonly location: Pick<Location, 'assign'>;
  readonly navigator: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'>;
  readonly URL: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>;
  readonly document: Pick<Document, 'createElement'>;
};

/** La ventana del navegador (sustituible en los specs). */
export const VENTANA_DOCUMENTOS = new InjectionToken<VentanaDocumentos | null>('VENTANA_DOCUMENTOS', {
  providedIn: 'root',
  factory: () => inject(DOCUMENT).defaultView as unknown as VentanaDocumentos | null,
});

/** Tiempo que vive la URL del blob abierta en otra pestaña (como la vista vieja). */
const VIDA_URL_VER_MS = 60_000;

/**
 * «Ver» y «Descargar» de un documento del alumno en el área (boceto fase3-bloque2, `.doc-acciones`). Copia el
 * comportamiento de la vista vieja (`vista-principal-user.component.ts`, `descargarDocumento`): en iPhone/iPad, la URL
 * directa (Safari no abre blobs en otra pestaña); en lo demás, el fichero como blob con la sesión y, o se abre en otra
 * pestaña, o se guarda con su nombre.
 *
 * Va aparte de `EndpointsService` porque aquella petición no admite contexto: aquí lleva `ERROR_HANDLED_LOCALLY`, así
 * un fallo no abre el diálogo de error global y la pantalla lo pinta en la fila. Vive en el chunk del área.
 */
@Injectable({ providedIn: 'root' })
export class DocumentosDescargaService {
  private readonly http = inject(HttpClient);
  private readonly ventana = inject(VENTANA_DOCUMENTOS);
  private readonly api = environment.apiUrl;

  /** Abre el documento en otra pestaña. Emite al terminar; si la petición falla, da error. */
  ver(alumnoId: number, documento: Documento): Observable<void> {
    const ventana = this.ventana;
    if (!ventana) {
      return of(undefined);
    }
    if (this.esIOS()) {
      ventana.open(this.url(alumnoId, documento.id, false), '_blank', 'noopener');
      return of(undefined);
    }
    return this.pedir(alumnoId, documento.id, false).pipe(
      map((blob) => {
        const url = ventana.URL.createObjectURL(blob);
        ventana.open(url, '_blank', 'noopener');
        ventana.setTimeout(() => ventana.URL.revokeObjectURL(url), VIDA_URL_VER_MS);
      })
    );
  }

  /** Guarda el documento con su nombre (y la extensión de su tipo si no la trae). Si la petición falla, da error. */
  descargar(alumnoId: number, documento: Documento): Observable<void> {
    const ventana = this.ventana;
    if (!ventana) {
      return of(undefined);
    }
    if (this.esIOS()) {
      ventana.location.assign(this.url(alumnoId, documento.id, true));
      return of(undefined);
    }
    return this.pedir(alumnoId, documento.id, true).pipe(
      map((blob) => {
        const url = ventana.URL.createObjectURL(blob);
        const enlace = ventana.document.createElement('a');
        enlace.href = url;
        enlace.download = nombreDescarga(documento.nombre, documento.tipo);
        enlace.click();
        ventana.URL.revokeObjectURL(url);
      })
    );
  }

  private url(alumnoId: number, documentoId: number, forzarDescarga: boolean): string {
    const base = `${this.api}/alumnos/${alumnoId}/documentos/${documentoId}/descargar`;
    return forzarDescarga ? `${base}?download=true` : base;
  }

  private pedir(alumnoId: number, documentoId: number, forzarDescarga: boolean): Observable<Blob> {
    return this.http.get(this.url(alumnoId, documentoId, forzarDescarga), {
      withCredentials: true,
      responseType: 'blob',
      context: new HttpContext().set(ERROR_HANDLED_LOCALLY, true),
    });
  }

  /** iPhone, iPod, iPad o el iPad que se presenta como Mac (táctil), como `esDispositivoIOS` de la vista vieja. */
  private esIOS(): boolean {
    const nav = this.ventana?.navigator;
    if (!nav) {
      return false;
    }
    const esIOSClasico = /iPad|iPhone|iPod/.test(nav.userAgent ?? '');
    const esIPadOS = nav.platform === 'MacIntel' && nav.maxTouchPoints > 1;
    return esIOSClasico || esIPadOS;
  }
}
