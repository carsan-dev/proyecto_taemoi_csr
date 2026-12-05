import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/** Filas que se ven de entrada en Documentos y en el material de Examen (decisión W-X: sin carga automática). */
export const FILAS_POR_TANDA = 8;

/**
 * Pie de una lista larga (bloques 2 y 4, `.docs-mas`): el contador «Viendo 8 de 13» (`role="status"`, se anuncia al
 * cambiar) y el botón «Ver más …» mientras quede algo. Solo sale si la lista no cabe en la primera tanda. La pantalla
 * enseña el resto al recibir `verMas` y lleva el foco al primero nuevo.
 *
 * `<app-area-ver-mas [visibles]="tope()" [total]="docs.length" texto="Ver más documentos" (verMas)="verTodos()" />`
 */
@Component({
  selector: 'app-area-ver-mas',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ver-mas.component.html',
  styleUrl: './ver-mas.component.scss',
})
export class AreaVerMasComponent {
  readonly visibles = input.required<number>();
  readonly total = input.required<number>();
  readonly texto = input.required<string>();
  /** Tamaño de la primera tanda: con menos filas no hay contador. */
  readonly tanda = input(FILAS_POR_TANDA);
  readonly verMas = output<void>();

  readonly mostrar = computed(() => this.total() > this.tanda());
  readonly viendo = computed(() => Math.min(this.visibles(), this.total()));
  readonly quedan = computed(() => this.viendo() < this.total());
}
