import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { AlVerDirective } from '../texto-animado/al-ver';

/** Danes que se pueden bordar: del 1.º al 9.º. */
export const DANES_MIN = 1;
export const DANES_MAX = 9;

/**
 * Bordado de los danes en la punta (unidades del viewBox, boceto «fase2-profesores-cinturon»). Proporciones de las
 * rayas del panel (`MEDIDAS_CINTURON.hoja`: barra 8 y hueco 6 en una banda de 30) llevadas a una punta de 16 u:
 * barra 4,3 u y hueco 3 u. La primera barra va a poco del remate (`abajo`) y las siguientes suben hacia el nudo.
 */
const BARRA = { grosor: 4.3, paso: 7.3, abajo: 166, x: 36, ancho: 16 } as const;

let siguienteId = 0;

/**
 * Cinturón negro de tela atado a la esquina superior derecha de un marco: la banda abraza la esquina, encima va el
 * nudo plano de la intro y de él salen las puntas. La larga cae por el lado con una barra dorada por dan; la corta
 * asoma hacia fuera. Se coloca solo respecto al marco que lo contiene (que debe ir `position: relative`) y se mide
 * con él si el marco es contenedor (`container-type: inline-size`).
 *
 * Es decorativo (`aria-hidden`): el grado tiene que ir también en el texto. La punta se balancea una vez al entrar en
 * pantalla; con menos movimiento, quieta.
 */
@Component({
  selector: 'app-escaparate-cinturon-danes',
  standalone: true,
  imports: [AlVerDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[style.--retardo]': "retardo() + 'ms'",
  },
  template: `
    <svg viewBox="0 0 62 184" aria-hidden="true" focusable="false" escaparateAlVer [umbral]="0.5">
      <defs>
        <linearGradient [attr.id]="idOro" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#f3cf6e" />
          <stop offset="0.35" stop-color="#e6b43f" />
          <stop offset="0.6" stop-color="#d9a12a" />
          <stop offset="1" stop-color="#a8771a" />
        </linearGradient>
      </defs>
      <!-- La banda entra por detrás de los dos cantos (asoma su grosor) y cruza la esquina por delante. -->
      <polygon class="detras" points="8,14 30,14 31.6,11.6 10.4,11.6" />
      <polygon class="detras" points="40,24 40,46 42.4,43.6 42.4,25.6" />
      <polygon class="tela" points="8,14 30,14 40,24 40,46" />
      <path class="pespunte" d="M26 14L40 28M22 14L40 32M16 14L40 38M12 14L40 42" />
      <!-- Las puntas salen de debajo del nudo: la corta asoma hacia fuera y la larga cae con los danes. -->
      <g class="cola">
        <polygon class="tela" points="39,33 44,30 59,57 52,60" />
        <polygon class="tela" points="34,37 40,37 52,58 52,176 36,176 36,54" />
        <path class="pespunte" d="M38.5 56V172M49.5 62V172" />
        <path class="remate" d="M37.2 172.4H50.8" />
        @for (y of barras(); track $index) {
          <rect class="barra" [attr.x]="barra.x" [attr.y]="y" [attr.width]="barra.ancho" [attr.height]="barra.grosor" [attr.fill]="relleno" />
          <path class="raso" [attr.d]="'M' + barra.x + ' ' + (y + barra.grosor / 2) + 'H' + (barra.x + barra.ancho)" [attr.stroke-width]="barra.grosor" />
        }
      </g>
      <!-- El nudo plano de la intro (cuadrado con su diagonal), girado con la banda. -->
      <g transform="rotate(45 35 30)">
        <rect class="nudo-sombra" x="25.5" y="22" width="20" height="18" rx="3.5" />
        <rect class="nudo" x="25" y="21" width="20" height="18" rx="3.5" />
        <path class="diagonal" d="M28 24 42 36" />
      </g>
    </svg>
  `,
  styleUrl: './cinturon-danes.component.scss',
})
export class CinturonDanesComponent {
  /** Grado en danes (1 a 9): una barra bordada por cada uno. */
  readonly danes = input.required<number>();
  /** Espera antes del balanceo, en ms (para escalonar varios cinturones a la vez). */
  readonly retardo = input(0);

  protected readonly barra = BARRA;
  protected readonly idOro = `oro-${++siguienteId}`;
  protected readonly relleno = `url(#${this.idOro})`;

  /** Coordenada `y` de cada barra, desde el remate hacia el nudo. */
  protected readonly barras = computed(() => {
    const n = Math.min(DANES_MAX, Math.max(DANES_MIN, Math.trunc(this.danes()) || DANES_MIN));
    return Array.from({ length: n }, (_, i) => Math.round((BARRA.abajo - BARRA.grosor - i * BARRA.paso) * 100) / 100);
  });
}
