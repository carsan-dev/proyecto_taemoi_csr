import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AvisoCookiesService } from '../../../../servicios/generales/aviso-cookies.service';

/** Pie de la home: dirección y contacto, clases, redes y enlaces legales. */
@Component({
  selector: 'app-escaparate-pie',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-pie.component.html',
  styleUrl: './escaparate-pie.component.scss',
})
export class EscaparatePieComponent {
  private readonly avisoCookies = inject(AvisoCookiesService);

  /** «Configurar cookies»: vuelve a abrir el aviso de consentimiento (que cuelga del skeleton). */
  configurarCookies(): void {
    this.avisoCookies.reabrir();
  }
}
