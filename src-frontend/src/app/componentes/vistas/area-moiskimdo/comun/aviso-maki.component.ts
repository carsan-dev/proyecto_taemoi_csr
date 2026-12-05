import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { EscaparateHojaComponent } from '../../escaparate-moiskimdo/interior/escaparate-hoja.component';
import { PoseMaki, imagenMaki } from './area-cabeza.component';

/**
 * Aviso de error o de vacío de las pantallas del área (bocetos 2-4, `.aviso-maki`): Maki pequeña a un lado (encima en
 * el móvil), el titular, el texto y, si se pide, el botón negro de reintentar. Nunca avisos emergentes.
 *
 * - Suelto (por defecto): una hoja clavada propia (`.hoja.aviso-hoja.aviso-maki`), con el titular en `h2`.
 * - `enHoja`: dentro de otra hoja (clasificación vacía, material sin nada), con el titular en `h3` o `p`.
 * - `icono` en lugar de Maki: el error y la cuenta sin alumno de Inicio (bloque 1) llevan un icono grande.
 *
 * Lo que vaya proyectado se pinta tras el texto (el teléfono de «lo arreglamos», p. ej.).
 *
 * `<app-area-aviso-maki pose="dudar" titulo="No hemos podido cargar tus clases." texto="Comprueba tu conexión."
 *    textoReintentar="Volver a intentar" (reintentar)="turnos.reintentar()" />`
 */
@Component({
  selector: 'app-area-aviso-maki',
  standalone: true,
  imports: [EscaparateHojaComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './aviso-maki.component.html',
  styleUrl: './aviso-maki.component.scss',
})
export class AreaAvisoMakiComponent {
  readonly pose = input<PoseMaki | null>(null);
  /** Icono grande en lugar de Maki (bloque 1): `error` (círculo con exclamación) o `enlace` (cuenta sin vincular). */
  readonly icono = input<'error' | 'enlace' | null>(null);
  readonly titulo = input.required<string>();
  readonly texto = input('');
  /** Texto del botón de reintentar («Volver a intentar» / «Volver a intentarlo»); vacío, sin botón. */
  readonly textoReintentar = input('');
  readonly enHoja = input(false);
  /** Nivel del titular dentro de otra hoja (suelto siempre es `h2`). */
  readonly encabezado = input<'h3' | 'p'>('h3');
  readonly reintentar = output<void>();

  readonly imagen = computed(() => {
    const pose = this.pose();
    return pose ? imagenMaki(pose) : null;
  });
  readonly nivel = computed(() => (this.enHoja() ? this.encabezado() : 'h2'));
}
