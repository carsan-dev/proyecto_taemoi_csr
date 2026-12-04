import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';

import { EscaparateReservaService } from '../escaparate-reserva.service';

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

  readonly visible = input(false);

  pedirClase(): void {
    this.reserva.irAReserva();
  }
}
