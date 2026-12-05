import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { EscaparateHojaComponent } from '../../escaparate-moiskimdo/interior/escaparate-hoja.component';
import { AreaCabezaComponent } from '../comun/area-cabeza.component';
import { AreaService } from '../comun/area.service';
import { AreaSelectorPersonaComponent } from '../comun/selector-persona.component';

/**
 * Pantalla Documentos (bloque 2) del área de familias. Provisional (pieza F0): la cabeza con su `h1` y una hoja vacía; la rellena
 * la pieza F3 sin tocar `app.routes.ts`. El título lleva el nombre de la persona elegida (sin saber aún si la
 * cuenta es de la familia o del propio alumno, hueco H1 del plan).
 */
@Component({
  selector: 'app-area-documentos',
  standalone: true,
  imports: [AreaCabezaComponent, AreaSelectorPersonaComponent, EscaparateHojaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './area-documentos.component.html',
  styleUrl: './area-documentos.component.scss',
})
export class AreaDocumentosComponent {
  readonly area = inject(AreaService);

  readonly titulo = computed(() => {
    const p = this.area.elegida();
    return p ? `Documentos de ${p.nombre}` : 'Tus documentos';
  });
}
