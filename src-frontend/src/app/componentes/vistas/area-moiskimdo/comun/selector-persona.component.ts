import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { PersonaArea } from './area.service';

/** Hasta cuántas personas van en chips; con más, un desplegable (A.1 punto 4). */
export const MAX_CHIPS_PERSONA = 4;

let siguiente = 0;

/**
 * Selector de persona bajo el título de cada pantalla (bocetos, `#selector-hijo` / `#selector-persona`): solo con más
 * de una persona; chips de radio hasta cuatro (leyenda oculta «Elige a quién ver») y, con más, un `<select>` con su
 * etiqueta visible. Presentacional: la pantalla le da las personas y la elegida y escucha `elegir`.
 *
 * `<app-area-selector-persona [personas]="area.personas()" [elegida]="area.elegida()?.id ?? null" (elegir)="area.elegir($event)" />`
 */
@Component({
  selector: 'app-area-selector-persona',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './selector-persona.component.html',
  styleUrl: './selector-persona.component.scss',
})
export class AreaSelectorPersonaComponent {
  readonly personas = input.required<readonly PersonaArea[]>();
  readonly elegida = input<number | null>(null);
  readonly elegir = output<number>();

  /** Nombre del grupo de radios y id del `<select>`: únicos aunque haya dos selectores en la página. */
  readonly id = `selector-persona-${++siguiente}`;

  readonly visible = computed(() => this.personas().length > 1);
  readonly enLista = computed(() => this.personas().length > MAX_CHIPS_PERSONA);

  alCambiar(valor: string | number): void {
    const id = Number(valor);
    if (Number.isInteger(id) && id !== this.elegida()) {
      this.elegir.emit(id);
    }
  }
}
