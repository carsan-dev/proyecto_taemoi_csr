import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild,
  inject,
} from '@angular/core';

import { RELOJ_AVION, VueloAvion } from './vuelo-avion';

/**
 * Botón de enviar con el avión de papel (boceto «fase2-movimiento», pieza 6). Solo lo llevan los botones de enviar que
 * ya tenían el icono del avión. La página sigue mandando en el envío (`disabled`, `aria-busy`, guardas contra el doble
 * envío); este botón pone el rótulo, hace volar el avión mientras `enviando` y, cuando llega la respuesta, retrasa
 * SOLO su presentación hasta que el avión acaba (`aterrizar`). La petición no se toca.
 *
 * `<button type="submit" class="boton-negro" escaparateAvion rotulo="Enviar mensaje" [enviando]="enviando()">`
 *
 * El botón no cambia de sitio ni de tamaño al pasar a «Enviando…»: su ancho y el del rótulo se fijan antes de cambiar
 * el texto, que va a la izquierda dentro del rótulo, así que el avión despega justo desde el icono en reposo.
 */
@Component({
  selector: 'button[escaparateAvion]',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'con-avion' },
  template: `<span class="vuelo" aria-hidden="true" #capa
      ><svg class="estela" aria-hidden="true" #estela></svg
      ><span class="avion" #avion
        ><svg class="icono" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 12 20 4l-4 16-4-6-8-2z" /><path d="m12 14 8-10" /></svg></span></span
    ><span class="rotulo" #rotuloEl>{{ enviando ? 'Enviando…' : rotulo }}</span>`,
  styleUrl: './escaparate-boton-avion.component.scss',
})
export class EscaparateBotonAvionComponent implements OnChanges, OnDestroy {
  /** Texto en reposo («Enviar preinscripción», «Enviar mensaje»). */
  @Input({ required: true }) rotulo = '';
  /** El envío está en marcha (lo decide la página). */
  @Input() enviando = false;

  @ViewChild('capa', { static: true }) private capa!: ElementRef<HTMLElement>;
  @ViewChild('avion', { static: true }) private avion!: ElementRef<HTMLElement>;
  @ViewChild('estela', { static: true }) private estela!: ElementRef<SVGSVGElement>;
  @ViewChild('rotuloEl', { static: true }) private rotuloEl!: ElementRef<HTMLElement>;

  private readonly boton = inject<ElementRef<HTMLButtonElement>>(ElementRef).nativeElement;
  private readonly zona = inject(NgZone);
  private readonly reloj = inject(RELOJ_AVION);
  private vuelo?: VueloAvion;

  ngOnChanges(cambios: SimpleChanges): void {
    const cambio = cambios['enviando'];
    if (!cambio || cambio.firstChange || cambio.previousValue === cambio.currentValue) return;
    // Aún se ve el texto anterior: se mide ahora, antes de que cambie.
    const rotulo = this.rotuloEl.nativeElement;
    if (this.enviando) {
      // Ancho calculado, no getBoundingClientRect: este incluye la escala 0,97 del pulsado si aún está volviendo.
      this.boton.style.width = getComputedStyle(this.boton).width;
      rotulo.style.width = getComputedStyle(rotulo).width;
      this.zona.runOutsideAngular(() => this.obtenerVuelo().despegar());
    } else {
      this.boton.style.width = '';
      rotulo.style.width = '';
      this.vuelo?.parar();
    }
    // Con movimiento reducido el avión no vuela: el cambio de texto lo dice, con un fundido de 100 ms.
    if (this.reloj.reducido()) {
      rotulo.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 100, easing: 'linear' });
    }
  }

  /**
   * Llega la respuesta del servidor: `listo` (lo que la página enseña) espera a que el avión acabe el rizo en curso y
   * salga (ok) o vuelva a su sitio (fallo). Sin vuelo (movimiento reducido), en el acto.
   */
  aterrizar(ok: boolean, listo: () => void): void {
    if (!this.vuelo) {
      listo();
      return;
    }
    this.vuelo.aterrizar(ok, () => (NgZone.isInAngularZone() ? listo() : this.zona.run(listo)));
  }

  ngOnDestroy(): void {
    this.vuelo?.parar();
  }

  private obtenerVuelo(): VueloAvion {
    return (this.vuelo ??= new VueloAvion(
      {
        boton: this.boton,
        capa: this.capa.nativeElement,
        avion: this.avion.nativeElement,
        estela: this.estela.nativeElement,
      },
      this.reloj,
    ));
  }
}
