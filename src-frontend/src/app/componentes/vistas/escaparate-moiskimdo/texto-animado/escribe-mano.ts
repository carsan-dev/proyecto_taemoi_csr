import { isPlatformBrowser } from '@angular/common';
import { afterNextRender, DestroyRef, Directive, ElementRef, inject, PLATFORM_ID } from '@angular/core';

import { esperarAVer, OpcionesAlVer } from './al-ver';

/** Ritmo de la mano (boceto «fase2-texto-animado», manuscrita): 38 ms por carácter, entre 260 y 640 ms. */
export const MS_POR_CARACTER = 38;
export const MS_ESCRITURA_MINIMA = 260;
export const MS_ESCRITURA_MAXIMA = 640;

/** Lo que tarda en escribirse una frase a mano según su largo. */
export function duracionEscritura(texto: string): number {
  const largo = [...texto.trim()].length;
  return Math.max(MS_ESCRITURA_MINIMA, Math.min(MS_ESCRITURA_MAXIMA, largo * MS_POR_CARACTER));
}

/**
 * Deja la frase lista para escribirse una vez al verse: fija su duración en `--dur-mano` y espera (`espera`, luego
 * `en-vista`; la animación la pone el mixin `escribe-mano`). Se observa el contenedor: una frase recortada del todo
 * no cuenta como visible. Con menos movimiento o sin `IntersectionObserver`, escrita y quieta.
 */
export function escribirAlVer(el: HTMLElement, opciones: OpcionesAlVer = {}): () => void {
  el.style.setProperty('--dur-mano', `${duracionEscritura(el.textContent ?? '')}ms`);
  return esperarAVer(el, undefined, { ...opciones, objetivo: opciones.objetivo ?? el.parentElement ?? el });
}

/**
 * `escaparateEscribe`: una frase a mano (Gochi Hand) que se escribe de izquierda a derecha la primera vez que se ve.
 * La frase no se parte: el lector de pantalla la lee entera. Solo en el navegador, tras pintarse.
 */
@Directive({
  selector: '[escaparateEscribe]',
  standalone: true,
})
export class EscribeManoDirective {
  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return;
    }
    let parar: () => void = () => undefined;
    afterNextRender(() => {
      parar = escribirAlVer(el);
    });
    inject(DestroyRef).onDestroy(() => parar());
  }
}
