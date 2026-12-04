import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Home nueva de Moiskimdo (rediseño de la web pública). Provisional: el diseño llega en tareas posteriores. */
@Component({
  selector: 'app-escaparate-moiskimdo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<main><h1>Pasa al tatami.</h1></main>`,
})
export class EscaparateMoiskimdoComponent {}
