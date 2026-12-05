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
        <linearGradient [attr.id]="idSombraArriba" gradientUnits="userSpaceOnUse" x1="0" y1="15.2" x2="0" y2="18.4">
          <stop offset="0" stop-color="#000" stop-opacity="0.75" />
          <stop offset="1" stop-color="#000" stop-opacity="0" />
        </linearGradient>
        <linearGradient [attr.id]="idSombraLado" gradientUnits="userSpaceOnUse" x1="38.8" y1="0" x2="35.6" y2="0">
          <stop offset="0" stop-color="#000" stop-opacity="0.75" />
          <stop offset="1" stop-color="#000" stop-opacity="0" />
        </linearGradient>
      </defs>
      <!-- La banda abraza la esquina por detrás: nace bajo el borde de arriba del papel, que tapa su arranque y le deja
           una sombra fina, baja en diagonal hasta el nudo y vuelve a esconderse tras el canto derecho. Solo se perfilan
           sus dos lados en diagonal; nada asoma por encima del marco. -->
      <polygon class="banda" points="8,14 30,14 40,24 40,46" />
      <path class="pespunte" d="M26 14L40 28M22 14L40 32M16 14L40 38M12 14L40 42" />
      <polygon [attr.fill]="'url(#' + idSombraArriba + ')'" points="8,14 30,14 34.4,18.4 12.4,18.4" />
      <polygon [attr.fill]="'url(#' + idSombraLado + ')'" points="35.6,19.6 40,24 40,46 35.6,41.6" />
      <path class="canto" d="M8 14L40 46M30 14L40 24" />
      <path class="borde-papel" d="M7 14.7H31.5M39.3 22.5V47" />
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
  protected readonly idSombraArriba = `${this.idOro}-sombra-arriba`;
  protected readonly idSombraLado = `${this.idOro}-sombra-lado`;

  /** Coordenada `y` de cada barra, desde el remate hacia el nudo. */
  protected readonly barras = computed(() => {
    const n = Math.min(DANES_MAX, Math.max(DANES_MIN, Math.trunc(this.danes()) || DANES_MIN));
    return Array.from({ length: n }, (_, i) => Math.round((BARRA.abajo - BARRA.grosor - i * BARRA.paso) * 100) / 100);
  });
}
