import { DestroyRef, Injectable, InjectionToken, NgZone, inject } from '@angular/core';

import { menosMovimiento } from '../texto-animado/al-ver';

/**
 * Lo que dura la entrada de la cabecera de una página interior desde que su h1 se ve: el título sale de la máscara
 * (560 ms), la entradilla se enfoca (180 + 420 ms) y se cuelgan las primeras hojas. Unos 900 ms.
 */
export const DURACION_ENTRADA_MS = 900;
/** Tope de la espera si el h1 no llega a verse (sin `IntersectionObserver`, página sin título): lo pendiente sale igual. */
export const ESPERA_MAXIMA_ENTRADA_MS = 2500;

export interface OpcionesFinDeEntrada {
  /** Con menos movimiento no hay entrada animada: nada espera. Por defecto, lo que diga el sistema. */
  readonly reducido?: boolean;
}

/** Opciones de `FinDeEntrada` (en las pruebas, `{ reducido: true }` pinta todo al momento). */
export const OPCIONES_FIN_DE_ENTRADA = new InjectionToken<OpcionesFinDeEntrada>('OPCIONES_FIN_DE_ENTRADA');

/**
 * Fin de la entrada de la cabecera de una página interior. La entradilla se enfoca con `filter: blur`, que no va en el
 * compositor: cualquier tarea larga del hilo principal mientras dura (pintar los turnos que llegan de la API, medir la
 * página) le da un tirón. Lo que no corre prisa se deja aquí con `cuandoTermine` y sale al acabar la entrada:
 * `DURACION_ENTRADA_MS` después de verse el h1 (`empieza`) o, si no llega a verse, a los `ESPERA_MAXIMA_ENTRADA_MS`.
 * Con menos movimiento ya ha terminado: nada espera.
 *
 * La da el marco (`EscaparateInteriorComponent`); una página que quiera usarla también la provee (`providers`) y el
 * marco usa esa misma.
 */
@Injectable()
export class FinDeEntrada {
  private readonly zone = inject(NgZone);
  private terminada = inject(OPCIONES_FIN_DE_ENTRADA, { optional: true })?.reducido ?? menosMovimiento();
  private pendientes: (() => void)[] = [];
  private readonly temporizadores: ReturnType<typeof setTimeout>[] = [];

  constructor() {
    if (!this.terminada) {
      this.esperar(ESPERA_MAXIMA_ENTRADA_MS);
    }
    inject(DestroyRef).onDestroy(() => {
      this.temporizadores.forEach(clearTimeout);
      this.pendientes = [];
    });
  }

  /** El h1 se ha visto: la entrada acaba `DURACION_ENTRADA_MS` después. */
  empieza(): void {
    if (!this.terminada) {
      this.esperar(DURACION_ENTRADA_MS);
    }
  }

  /** `fn` al acabar la entrada (ya acabada, al momento; si espera, corre fuera de la zona de Angular). Devuelve cómo cancelarla. */
  cuandoTermine(fn: () => void): () => void {
    if (this.terminada) {
      fn();
      return () => undefined;
    }
    this.pendientes.push(fn);
    return () => {
      this.pendientes = this.pendientes.filter((p) => p !== fn);
    };
  }

  private esperar(ms: number): void {
    this.zone.runOutsideAngular(() => this.temporizadores.push(setTimeout(() => this.terminar(), ms)));
  }

  private terminar(): void {
    if (this.terminada) {
      return;
    }
    this.terminada = true;
    this.temporizadores.forEach(clearTimeout);
    const pendientes = this.pendientes;
    this.pendientes = [];
    pendientes.forEach((fn) => fn());
  }
}
