import { isPlatformBrowser } from '@angular/common';
import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input, NgZone, output, PLATFORM_ID } from '@angular/core';

import { ConstructorObservador } from '../interior/revelar-al-bajar';

/** Parte visible para darlo por visto (boceto «fase2-texto-animado»: títulos y trazos, al asomar un 20 %). */
export const UMBRAL_AL_VER = 0.2;

/** Clase mientras espera a verse (el estado oculto lo pone el script: sin JS, todo se ve). */
export const CLASE_ESPERA = 'espera';
/** Clase cuando ya se ha visto: arranca su animación (CSS) y no se repite. */
export const CLASE_EN_VISTA = 'en-vista';

export interface OpcionesAlVer {
  readonly umbral?: number;
  /** Con menos movimiento no se anima nada: el estado final, directo. */
  readonly reducido?: boolean;
  readonly Observador?: ConstructorObservador | null;
  /** Elemento cuya visibilidad cuenta (por defecto, el propio): p. ej. el contenedor de algo recortado del todo. */
  readonly objetivo?: Element;
}

/** ¿Pide el sistema menos movimiento? */
export function menosMovimiento(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/**
 * Espera a que el elemento asome (`umbral`) para animarlo una sola vez: mientras tanto lleva `espera` y, al verse,
 * `en-vista`, y se llama a `alVer`. Con menos movimiento o sin `IntersectionObserver` no toca nada (se queda en su
 * estado final y `alVer` no se llama). Devuelve cómo dejar de observar.
 */
export function esperarAVer(el: HTMLElement, alVer: () => void = () => undefined, opciones: OpcionesAlVer = {}): () => void {
  const Observador = opciones.Observador === undefined ? (globalThis.IntersectionObserver ?? null) : opciones.Observador;
  const reducido = opciones.reducido ?? menosMovimiento();
  if (reducido || !Observador) {
    return () => undefined;
  }
  el.classList.add(CLASE_ESPERA);
  const observador = new Observador(
    (entradas) => {
      if (entradas.some((e) => e.isIntersecting)) {
        observador.disconnect();
        el.classList.remove(CLASE_ESPERA);
        el.classList.add(CLASE_EN_VISTA);
        alVer();
      }
    },
    { threshold: opciones.umbral ?? UMBRAL_AL_VER }
  );
  observador.observe(opciones.objetivo ?? el);
  return () => observador.disconnect();
}

/**
 * `escaparateAlVer`: el elemento se anima (por CSS, con `.espera` y `.en-vista`) la primera vez que asoma, y emite
 * `visto`. Solo en el navegador, tras pintarse; en el servidor y con menos movimiento no hace nada.
 */
@Directive({
  selector: '[escaparateAlVer]',
  standalone: true,
})
export class AlVerDirective {
  readonly umbral = input(UMBRAL_AL_VER);
  readonly visto = output<void>();

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return;
    }
    const zona = inject(NgZone);
    let parar: () => void = () => undefined;
    afterNextRender(() => {
      parar = esperarAVer(el, () => zona.run(() => this.visto.emit()), { umbral: this.umbral() });
    });
    inject(DestroyRef).onDestroy(() => parar());
  }
}
