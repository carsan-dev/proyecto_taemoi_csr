import { ChangeDetectionStrategy, Component, ElementRef, inject, viewChild } from '@angular/core';

import { EscaparateReservaService } from '../escaparate-reserva.service';
import { EstadoPuerta, estadoPuerta, progresoPuerta } from './escaparate-puerta.animacion';

/** Redondeo para no escribir en el estilo decimales que no se ven. */
const redondear = (v: number, decimales: number) => {
  const f = 10 ** decimales;
  return Math.round(v * f) / f || 0;
};

/**
 * «La puerta»: la fachada se acerca hasta la puerta naranja y deja ver el interior con el nombre de la escuela, ligado
 * al scroll (maqueta «Tablón de club»). El contenedor alto y el escenario pegajoso van en la hoja de estilos; aquí solo se
 * mide y se pinta. El bucle (scroll pasivo fuera de la zona, un requestAnimationFrame por fotograma) es el de la home,
 * que en el mismo fotograma mide la puerta para la cabecera y la llama: primero se lee (`progreso`, `bordeSuperiorCta`)
 * y luego se escribe (`pintar`). Con menos movimiento no se pinta nada y queda el estado estático de la hoja.
 */
@Component({
  selector: 'app-escaparate-puerta',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-puerta.component.html',
  styleUrl: './escaparate-puerta.component.scss',
})
export class EscaparatePuertaComponent {
  private readonly reserva = inject(EscaparateReservaService);

  private readonly puerta = viewChild.required<ElementRef<HTMLElement>>('puerta');
  private readonly escenario = viewChild.required<ElementRef<HTMLElement>>('escenario');
  private readonly fachada = viewChild.required<ElementRef<HTMLElement>>('fachada');
  private readonly interior = viewChild.required<ElementRef<HTMLElement>>('interior');
  private readonly titular = viewChild.required<ElementRef<HTMLElement>>('titular');
  private readonly nombre = viewChild.required<ElementRef<HTMLElement>>('nombre');
  private readonly aviso = viewChild.required<ElementRef<HTMLElement>>('aviso');
  private readonly cta = viewChild.required<ElementRef<HTMLElement>>('cta');

  pedirClase(): void {
    this.reserva.irAReserva();
  }

  /** Progreso del scroll dentro de la puerta (0–1), o null si no hay recorrido. Solo lee. */
  progreso(): number | null {
    const puerta = this.puerta().nativeElement;
    return progresoPuerta(
      puerta.getBoundingClientRect().top,
      puerta.offsetHeight,
      this.escenario().nativeElement.offsetHeight
    );
  }

  /** Borde superior del botón del héroe en la pantalla: la home vuelve sólida la cabecera antes de que llegue a ella. */
  bordeSuperiorCta(): number {
    return this.cta().nativeElement.getBoundingClientRect().top;
  }

  /** Pinta el fotograma del progreso p. Solo escribe (`transform` y `opacity`). */
  pintar(p: number | null): void {
    if (p === null || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const estado = estadoPuerta(p);
    this.pintarImagenes(estado);
    this.pintarTextos(estado);
  }

  /**
   * Las dos fotos. Punto de cambio para una secuencia de fotogramas: con ella, aquí se elegiría y dibujaría el fotograma
   * de p, y los textos seguirían igual.
   */
  private pintarImagenes(e: EstadoPuerta): void {
    const fachada = this.fachada().nativeElement.style;
    fachada.transform = `scale(${redondear(e.fachada.escala, 4)})`;
    fachada.opacity = `${redondear(e.fachada.opacidad, 3)}`;
    this.interior().nativeElement.style.transform = `scale(${redondear(e.interior.escala, 4)})`;
  }

  private pintarTextos(e: EstadoPuerta): void {
    const titular = this.titular().nativeElement.style;
    titular.opacity = `${redondear(e.titular.opacidad, 3)}`;
    titular.transform = `translateY(${redondear(e.titular.desplazamiento, 2)}px)`;
    const nombre = this.nombre().nativeElement.style;
    nombre.opacity = `${redondear(e.nombre.opacidad, 3)}`;
    nombre.transform = `scale(${redondear(e.nombre.escala, 4)})`;
    this.aviso().nativeElement.style.opacity = `${redondear(e.aviso.opacidad, 3)}`;
  }
}
