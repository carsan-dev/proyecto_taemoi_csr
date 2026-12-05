import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Texto de la política de privacidad (literal de la página de antes); lo pinta `EscaparateLegalComponent`. */
@Component({
  selector: 'app-legal-privacidad',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './legal-privacidad.component.html',
  styleUrl: './legal-texto.scss',
})
export class LegalPrivacidadComponent {}
