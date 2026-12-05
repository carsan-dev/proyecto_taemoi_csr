import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AlVerDirective } from '../texto-animado/al-ver';

/** «Así es tu primera clase»: Maki y tres notas clavadas, con enlaces a cada clase. */
@Component({
  selector: 'app-escaparate-primera-clase',
  standalone: true,
  imports: [RouterLink, AlVerDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-primera-clase.component.html',
  styleUrl: './escaparate-primera-clase.component.scss',
})
export class EscaparatePrimeraClaseComponent {}
