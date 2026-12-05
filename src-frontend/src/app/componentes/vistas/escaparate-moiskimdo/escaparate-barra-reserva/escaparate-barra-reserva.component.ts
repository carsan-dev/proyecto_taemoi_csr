import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input } from '@angular/core';

import { EscaparateReservaService } from '../escaparate-reserva.service';

/** Clase del body con la barra a la vista (la lee el aviso de cookies). */
export const CLASE_BARRA_A_LA_VISTA = 'con-barra-reserva';

/** Barra fija inferior del móvil con «Pide tu clase gratis»; la home decide cuándo se ve. */
@Component({
  selector: 'app-escaparate-barra-reserva',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="barra" [class.es-visible]="visible()" [attr.inert]="visible() ? null : ''">
      <button type="button" class="boton" (click)="pedirClase()">Pide tu clase gratis</button>
    </div>
  `,
  styleUrl: './escaparate-barra-reserva.component.scss',
})
export class EscaparateBarraReservaComponent {
  private readonly reserva = inject(EscaparateReservaService);
  private readonly document = inject(DOCUMENT);

  readonly visible = input(false);

  constructor() {
    // Mientras se ve, el aviso de cookies (que cuelga del skeleton) sube justo encima de ella.
    effect(() => this.document.body.classList.toggle(CLASE_BARRA_A_LA_VISTA, this.visible()));
    inject(DestroyRef).onDestroy(() => this.document.body.classList.remove(CLASE_BARRA_A_LA_VISTA));
  }

  pedirClase(): void {
    this.reserva.irAReserva();
  }
}
