import { isPlatformBrowser } from '@angular/common';
import { afterNextRender, DestroyRef, Directive, ElementRef, inject, NgZone, PLATFORM_ID } from '@angular/core';

import { esperarAVer } from './al-ver';

/** Lo que dura el barajado y cada paso (boceto «fase2-texto-animado», cifras: 420 ms). */
export const MS_BARAJAR = 420;
export const MS_PASO_BARAJAR = 40;

/** Clase mientras baraja: la cifra real se vuelve transparente (sigue en el árbol accesible) y se ve la falsa encima. */
export const CLASE_BARAJANDO = 'barajando';

/** Dígitos al azar del mismo largo que `cifra` (las cifras van con ancho fijo: no se mueve nada). */
export function digitosAlAzar(cifra: string, azar: () => number = Math.random): string {
  return [...cifra].map((c) => (/\d/.test(c) ? String(Math.floor(azar() * 10) % 10) : c)).join('');
}

/**
 * Baraja: cada `MS_PASO_BARAJAR` pinta dígitos al azar y, a los `MS_BARAJAR`, llama a `fin`. Devuelve cómo pararlo.
 */
export function barajar(cifra: string, pinta: (texto: string) => void, fin: () => void, azar: () => number = Math.random): () => void {
  pinta(digitosAlAzar(cifra, azar));
  const paso = setInterval(() => pinta(digitosAlAzar(cifra, azar)), MS_PASO_BARAJAR);
  const final = setTimeout(() => {
    clearInterval(paso);
    fin();
  }, MS_BARAJAR);
  return () => {
    clearInterval(paso);
    clearTimeout(final);
  };
}

/**
 * `escaparateBarajarCifra`, en un `span` con dos hijos: `.real` (el importe de verdad, siempre en el DOM y en el árbol
 * accesible) y `.falsa` (`aria-hidden`, vacía). La primera vez que asoma un 20 %, la falsa baraja dígitos encima de la
 * real, que se vuelve transparente, y a los 420 ms se vacía: queda el importe real. Con menos movimiento, sin
 * `IntersectionObserver` o en el servidor no baraja. El lector de pantalla nunca lee los dígitos de paso.
 */
@Directive({
  selector: '[escaparateBarajarCifra]',
  standalone: true,
})
export class BarajarCifraDirective {
  constructor() {
    const caja = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return;
    }
    const zona = inject(NgZone);
    let parar: () => void = () => undefined;
    let pararBarajado: () => void = () => undefined;
    afterNextRender(() => {
      zona.runOutsideAngular(() => {
        parar = esperarAVer(caja, () => {
          const real = caja.querySelector('.real')?.textContent?.trim() ?? '';
          const falsa = caja.querySelector<HTMLElement>('.falsa');
          if (!real || !falsa) {
            return;
          }
          caja.classList.add(CLASE_BARAJANDO);
          pararBarajado = barajar(
            real,
            (t) => (falsa.textContent = t),
            () => {
              falsa.textContent = '';
              caja.classList.remove(CLASE_BARAJANDO);
            }
          );
        });
      });
    });
    inject(DestroyRef).onDestroy(() => {
      parar();
      pararBarajado();
    });
  }
}
