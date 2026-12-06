import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Cinturón separador entre bloques, blanco o negro (decorativo). */
@Component({
  selector: 'app-escaparate-cinturon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="cinturon" [class.negro]="color() === 'negro'" aria-hidden="true">
      <div class="banda">
        <span class="cola cola-a"></span>
        <span class="cola cola-b"></span>
        <span class="nudo"></span>
      </div>
    </div>
  `,
  styleUrl: './escaparate-cinturon.component.scss',
})
export class EscaparateCinturonComponent {
  readonly color = input<'blanco' | 'negro'>('blanco');
}
