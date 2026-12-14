import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AreaService } from './area.service';

/** Poses de Maki del área (`assets/media/escaparate/maki-<pose>-3d.webp`). */
export type PoseMaki =
  | 'animar'
  | 'buscar'
  | 'celebrar'
  | 'descansar'
  | 'dudar'
  | 'esperar'
  | 'explicar'
  | 'leer'
  | 'prepararse'
  | 'saludar';

/** Ruta de la imagen de una pose de Maki. */
export function imagenMaki(pose: PoseMaki): string {
  return `assets/media/escaparate/maki-${pose}-3d.webp`;
}

/**
 * Cabeza de cada pantalla del área sobre el tablón azul (A.1 punto 3): el `h1` (con `tabindex="-1"`: el marco le
 * lleva el foco al cambiar de pantalla), el texto a mano opcional en amarillo, Maki decorativa a la derecha y, debajo,
 * lo que la pantalla proyecte (el selector de persona, los chips de deporte). `volver` pone «Volver a Inicio» encima
 * (la pantalla del reto, que no tiene pestaña).
 *
 * En un cumpleaños (`fiesta`, Inicio), hueco arriba para los banderines y Maki con su pastel, que pasa a ser un botón:
 * `tocarMaki` repite el confeti. `asoma` la hace entrar con un saltito.
 *
 * `<app-area-cabeza titulo="Tus clases" idTitulo="h1-clases"><app-area-selector-persona … /></app-area-cabeza>`
 */
@Component({
  selector: 'app-area-cabeza',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './area-cabeza.component.html',
  styleUrl: './area-cabeza.component.scss',
})
export class AreaCabezaComponent {
  private readonly area = inject(AreaService, { optional: true });

  readonly titulo = input.required<string>();
  readonly idTitulo = input.required<string>();
  /** Títulos con nombre («El área de Hugo»): un punto menos para que quepan a 390 px. */
  readonly largo = input(false);
  /** Texto a mano sobre el título («¡Hola!»); vacío, no se pinta. */
  readonly aMano = input('');
  readonly maki = input<PoseMaki | null>(null);
  readonly volver = input(false);
  readonly fiesta = input(false);
  readonly asoma = input(false);
  readonly tocarMaki = output<void>();

  readonly imagen = computed(() => {
    if (this.fiesta()) return 'assets/media/escaparate/maki-cumpleanos-3d-280.webp';
    const pose = this.maki();
    return pose ? imagenMaki(pose) : null;
  });
  readonly consulta = computed(() => this.area?.consulta() ?? {});
}
