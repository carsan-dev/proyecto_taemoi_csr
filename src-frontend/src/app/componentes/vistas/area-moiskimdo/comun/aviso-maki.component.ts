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
  /**
   * Nivel del titular dentro de otra hoja (suelto siempre es `h2`). También fija las medidas de cada boceto: `h3`, las
   * del bloque 3 (Maki de 130 px, texto a 8 px y botón a 14 px); `p`, las del bloque 4 (150 px, 10 px y 18 px).
   */
  readonly encabezado = input<'h3' | 'p'>('h3');
  /**
   * Suelto: la hoja a todo el ancho y el aviso centrado (boceto 2, Documentos: `#docs-error`, `#docs-real .aviso-maki`).
   * Por defecto, la hoja de 760 px con el aviso a la izquierda (Clases).
   */
  readonly centrado = input(false);
  /** `role="alert"` solo en el titular (boceto 4, `p.aviso-titulo`): el lector lo anuncia sin leer el botón. */
  readonly alerta = input(false);
  readonly reintentar = output<void>();

  readonly imagen = computed(() => {
    const pose = this.pose();
    return pose ? imagenMaki(pose) : null;
  });
  readonly nivel = computed(() => (this.enHoja() ? this.encabezado() : 'h2'));
}
