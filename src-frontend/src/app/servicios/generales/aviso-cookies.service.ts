import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

/**
 * Pide al skeleton que vuelva a abrir el aviso de cookies («Configurar cookies»). Lo usan los pies que no cuelgan del
 * skeleton (el de la home nueva, que lo oculta con `data.sinMarcoGlobal`); el pie global le habla por su `@Output`.
 */
@Injectable({ providedIn: 'root' })
export class AvisoCookiesService {
  private readonly peticion = new Subject<void>();

  /** Una emisión por cada «Configurar cookies» pulsado. */
  readonly reabrir$ = this.peticion.asObservable();

  reabrir(): void {
    this.peticion.next();
  }
}
