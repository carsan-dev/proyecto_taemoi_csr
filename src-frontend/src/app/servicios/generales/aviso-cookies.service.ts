import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

/**
 * Pide al skeleton que vuelva a abrir el aviso de cookies («Configurar cookies»). Lo usan los pies que no cuelgan del
 * skeleton (el de la home nueva, que lo oculta con `data.sinMarcoGlobal`); el pie global le habla por su `@Output`.
 *
 * También deja que una página retenga el aviso un momento: la introducción de la home («Maki te recibe») lo retiene
 * mientras está en pantalla y lo suelta al acabar o al saltarla; entonces sale igual que siempre.
 */
@Injectable({ providedIn: 'root' })
export class AvisoCookiesService {
  private readonly peticion = new Subject<void>();
  private readonly retenido = signal(false);

  /** Una emisión por cada «Configurar cookies» pulsado. */
  readonly reabrir$ = this.peticion.asObservable();

  /** Una página tiene el aviso retenido: el skeleton no lo pinta hasta que lo suelte. */
  readonly enEspera = this.retenido.asReadonly();

  reabrir(): void {
    this.peticion.next();
  }

  retener(): void {
    this.retenido.set(true);
  }

  soltar(): void {
    this.retenido.set(false);
  }
}
