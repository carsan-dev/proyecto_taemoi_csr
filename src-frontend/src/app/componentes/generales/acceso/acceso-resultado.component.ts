import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, input, output, viewChild } from '@angular/core';

import { AccesoIconoComponent, IconoAcceso } from './acceso-icono.component';

/**
 * Pantalla de resultado dentro de la hoja: sello, título, una frase (el contenido proyectado) y UN botón. Lleva el h1
 * de la página y recibe el foco al salir, para que se lea. `hecho` añade el «¡Hecho!» a mano.
 */
@Component({
  selector: 'app-acceso-resultado',
  standalone: true,
  imports: [AccesoIconoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'resultado aparece' },
  template: `
    <span class="sello" [class.bien]="tono() === 'bien'" [class.mal]="tono() === 'mal'"><app-acceso-icono [nombre]="icono()" /></span>
    @if (hecho()) {
      <p class="hecho" aria-hidden="true">¡Hecho!</p>
    }
    <h1 #titular id="h1-acceso" tabindex="-1">{{ titulo() }}</h1>
    <p class="texto"><ng-content /></p>
    <button type="button" class="boton-negro ancho" (click)="pulsado.emit()">
      <app-acceso-icono [nombre]="iconoBoton()" />{{ boton() }}
    </button>
  `,
})
export class AccesoResultadoComponent {
  readonly tono = input<'neutro' | 'bien' | 'mal'>('neutro');
  readonly icono = input.required<IconoAcceso>();
  readonly hecho = input(false);
  readonly titulo = input.required<string>();
  readonly boton = input.required<string>();
  readonly iconoBoton = input<IconoAcceso>('flecha');
  readonly pulsado = output<void>();

  private readonly titular = viewChild.required<ElementRef<HTMLElement>>('titular');

  constructor() {
    afterNextRender(() => this.titular().nativeElement.focus());
  }
}
