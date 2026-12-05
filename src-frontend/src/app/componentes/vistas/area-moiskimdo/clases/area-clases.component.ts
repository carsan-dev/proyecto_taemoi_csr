import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { EscaparateHojaComponent } from '../../escaparate-moiskimdo/interior/escaparate-hoja.component';
import { AreaCabezaComponent } from '../comun/area-cabeza.component';
import { AreaService } from '../comun/area.service';
import { AreaSelectorPersonaComponent } from '../comun/selector-persona.component';

/**
 * Pantalla Clases (bloque 2) del área de familias. Provisional (pieza F0): la cabeza con su `h1` y una hoja vacía; la rellena
 * la pieza F2 sin tocar `app.routes.ts`. El título lleva el nombre de la persona elegida (sin saber aún si la
 * cuenta es de la familia o del propio alumno, hueco H1 del plan).
 */
@Component({
  selector: 'app-area-clases',
  standalone: true,
  imports: [AreaCabezaComponent, AreaSelectorPersonaComponent, EscaparateHojaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './area-clases.component.html',
  styleUrl: './area-clases.component.scss',
})
export class AreaClasesComponent {
  readonly area = inject(AreaService);

  readonly titulo = computed(() => {
    const p = this.area.elegida();
    return p ? `Las clases de ${p.nombre}` : 'Tus clases';
  });
}
