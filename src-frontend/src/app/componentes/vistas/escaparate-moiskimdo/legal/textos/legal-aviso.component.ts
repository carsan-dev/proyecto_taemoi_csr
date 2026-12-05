import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Texto del aviso legal (literal de la página de antes); lo pinta `EscaparateLegalComponent`. */
@Component({
  selector: 'app-legal-aviso',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './legal-aviso.component.html',
  styleUrl: './legal-texto.scss',
})
export class LegalAvisoComponent {}
