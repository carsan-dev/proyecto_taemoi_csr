import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { EscaparateHojaComponent } from '../../escaparate-moiskimdo/interior/escaparate-hoja.component';

/**
 * Estado «cargando» de una pantalla (A.1 punto 6): `aria-busy` y un aviso oculto para el lector de pantalla
 * («Cargando tus datos…»); dentro, las hojas de esqueleto con la forma de las de verdad (la rejilla la pone la pantalla).
 *
 * `<app-area-cargando texto="Cargando tus clases…"><app-area-esqueleto-hoja [forma]="['t', 'l', 'l corta']" /></app-area-cargando>`
 */
@Component({
  selector: 'app-area-cargando',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-busy': 'true' },
  template: `<p class="vh" role="status">{{ texto() }}</p><ng-content />`,
  styles: `
    :host {
      display: block;
    }
    .vh {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
      margin: 0;
    }
  `,
})
export class AreaCargandoComponent {
  readonly texto = input('Cargando tus datos…');
}

/**
 * Pieza de un esqueleto: `t` titular, `c` cinturón, `g` grado, `l` línea, `l corta`, `fila` (cuadro + dos líneas, la
 * forma de una fila de documento o de material) y `fila-texto` (dos líneas sin cuadro: un día de clases).
 */
export type PiezaEsqueleto = 't' | 'c' | 'g' | 'l' | 'l corta' | 'fila' | 'fila-texto';

/**
 * Hoja de esqueleto (bocetos, `.hoja` con `.esq` y brillo; quieta con movimiento reducido). Decorativa: oculta al
 * lector de pantalla (lo dice `app-area-cargando`).
 */
@Component({
  selector: 'app-area-esqueleto-hoja',
  standalone: true,
  imports: [EscaparateHojaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    <app-escaparate-hoja [papel]="papel()">
      @for (pieza of forma(); track $index) {
        @switch (pieza) {
          @case ('fila') {
            <div class="esq-fila"><span class="esq cuadro"></span><span class="esq l"></span><span class="esq l corta"></span></div>
          }
          @case ('fila-texto') {
            <div class="esq-fila texto"><span class="esq l corta"></span><span class="esq l"></span></div>
          }
          @default {
            <span [class]="'esq ' + pieza"></span>
          }
        }
      }
    </app-escaparate-hoja>
  `,
  styleUrl: './esqueletos.component.scss',
})
export class AreaEsqueletoHojaComponent {
  readonly forma = input<readonly PiezaEsqueleto[]>(['t', 'l', 'l corta']);
  readonly papel = input(false);
}
