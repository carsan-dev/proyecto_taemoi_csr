import { DestroyRef, Directive, ElementRef, NgZone, inject } from '@angular/core';

/** Saludo de Maki (boceto «fase2-movimiento», pieza 7): giro de 4° y vuelta en 240 ms, ease-in-out. */
export const MS_SALUDO_MAKI = 240;

/**
 * Maki saluda al pasar el ratón por encima o al tocarlo. Se suma al gesto en curso (`composite: 'add'`) y no se apila:
 * mientras saluda, otro toque no hace nada. Con movimiento reducido, Maki se queda quieto. El eje del giro
 * (`transform-origin: 50% 88%`) y que reciba el puntero los pone cada página, porque dependen de dónde está.
 */
@Directive({
  selector: 'img[escaparateMakiSaluda]',
  standalone: true,
})
export class MakiSaludaDirective {
  private saludo?: Animation;
  private readonly maki = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const maki = this.maki;
    const alEntrar = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') this.saludar();
    };
    const alTocar = () => this.saludar();
    // Fuera de la zona: solo se anima el elemento, sin detección de cambios.
    inject(NgZone).runOutsideAngular(() => {
      maki.addEventListener('pointerenter', alEntrar);
      maki.addEventListener('click', alTocar);
    });
    inject(DestroyRef).onDestroy(() => {
      maki.removeEventListener('pointerenter', alEntrar);
      maki.removeEventListener('click', alTocar);
      this.saludo?.cancel();
    });
  }

  /** Saluda una vez (también desde fuera: al pasar el ratón o enfocar el enlace que Maki acompaña). */
  saludar(): void {
    const maki = this.maki;
    const reducido = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (reducido || this.saludo?.playState === 'running' || !maki.animate) return;
    this.saludo = maki.animate(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(4deg)' }, { transform: 'rotate(0deg)' }],
      { duration: MS_SALUDO_MAKI, easing: 'ease-in-out', composite: 'add' },
    );
  }
}
