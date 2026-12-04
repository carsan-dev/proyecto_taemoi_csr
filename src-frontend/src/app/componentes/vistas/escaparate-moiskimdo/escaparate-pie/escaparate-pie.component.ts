import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Pie de la home: dirección y contacto, clases, redes y enlaces legales. */
@Component({
  selector: 'app-escaparate-pie',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-pie.component.html',
  styleUrl: './escaparate-pie.component.scss',
})
export class EscaparatePieComponent {}
