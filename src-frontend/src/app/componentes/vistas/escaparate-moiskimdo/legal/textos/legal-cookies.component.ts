import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AvisoCookiesService } from '../../../../../servicios/generales/aviso-cookies.service';

/**
 * Texto de la política de cookies (literal de la página de antes); lo pinta `EscaparateLegalComponent`. En el punto 4
 * lleva también «Configurar cookies», que vuelve a abrir el aviso igual que el del pie.
 */
@Component({
  selector: 'app-legal-cookies',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './legal-cookies.component.html',
  styleUrl: './legal-texto.scss',
})
export class LegalCookiesComponent {
  private readonly avisoCookies = inject(AvisoCookiesService);

  configurarCookies(): void {
    this.avisoCookies.reabrir();
  }
}
