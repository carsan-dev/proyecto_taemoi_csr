import { ChangeDetectionStrategy, Component, computed, input, viewChild } from '@angular/core';

import { AreaHojaInferiorComponent } from '../comun/hoja-inferior.component';
import { construirRetoDiarioInfo, urlBuscarVideoReto } from '../logica/reto-diario';

/** Pasos que se ven de los 5 de la app (boceto fase3-bloque1: «los 4 primeros de 5»). */
const PASOS_VISIBLES = 4;

/**
 * «¿Cómo se hace?» del reto (boceto fase3-bloque1, `abrirAyuda`; el bloque 3 usa la misma): hoja inferior en el móvil y
 * diálogo de 520 px desde 760 px, con el título y el volumen partidos del texto del reto, el objetivo, «Paso a paso»
 * (los 4 primeros pasos), «Errores típicos», «Si te cuesta: …» (volumen × 0,6), «Buscar un vídeo» (Google vídeos, en
 * otra pestaña) y «Entendido». Los textos salen de `logica/reto-diario.ts` (los de la app de hoy).
 *
 * Reutilizable: la pantalla de Inicio la importa de aquí. Va fuera de las hojas clavadas (ver `AreaHojaInferiorComponent`).
 *
 * ```html
 * <button #origen type="button" aria-haspopup="dialog" (click)="ayuda.abrir(origen)">¿Cómo se hace?</button>
 * <app-area-ayuda-reto #ayuda [reto]="'Burpees: 2 series de 8'" [nombreDeporte]="'Taekwondo'" />
 * ```
 */
@Component({
  selector: 'app-area-ayuda-reto',
  standalone: true,
  imports: [AreaHojaInferiorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ayuda-reto.component.html',
  styleUrl: './ayuda-reto.component.scss',
})
export class AreaAyudaRetoComponent {
  /** Texto completo del reto de hoy («Burpees: 2 series de 8»). */
  readonly reto = input.required<string>();
  /** Nombre del primer deporte activo, para la búsqueda del vídeo; sin él, «entrenamiento deportivo». */
  readonly nombreDeporte = input<string | null>(null);

  private readonly hoja = viewChild.required(AreaHojaInferiorComponent);

  readonly info = computed(() => construirRetoDiarioInfo(this.reto()));
  readonly pasos = computed(() => this.info().pasos.slice(0, PASOS_VISIBLES));
  /** «Si te cuesta: haz 1 serie de 8 …»: la versión fácil de la app, con la primera letra en minúscula. */
  readonly facil = computed(() => {
    const texto = this.info().versionFacil;
    return texto.charAt(0).toLowerCase() + texto.slice(1);
  });
  readonly urlVideo = computed(() => urlBuscarVideoReto(this.info().titulo, this.nombreDeporte()));

  /** ¿Está abierta? */
  readonly abierta = computed(() => this.hoja().abierta());

  /** Abre la hoja; `origen` («¿Cómo se hace?») recibe el foco al cerrar. */
  abrir(origen?: HTMLElement | null): void {
    this.hoja().abrir(origen);
  }

  cerrar(): void {
    this.hoja().cerrar();
  }
}
