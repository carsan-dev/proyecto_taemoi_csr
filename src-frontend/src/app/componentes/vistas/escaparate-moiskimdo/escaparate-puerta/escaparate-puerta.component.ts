import { ChangeDetectionStrategy, Component, ElementRef, inject } from '@angular/core';

import { EscaparateReservaService } from '../escaparate-reserva.service';

/**
 * «La puerta»: foto de la fachada con el titular. Versión estática; la animación de scroll (la fachada se acerca y
 * deja ver el interior) se añade después dentro de este componente: el marcado ya trae las dos imágenes.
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
  /** El elemento que mide la home para saber cuándo se ha pasado la puerta. */
  readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);

  pedirClase(): void {
    this.reserva.irAReserva();
  }
}
