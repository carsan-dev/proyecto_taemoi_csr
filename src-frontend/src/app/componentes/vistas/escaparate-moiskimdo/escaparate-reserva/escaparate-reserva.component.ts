import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  viewChild,
} from '@angular/core';

import { EscaparateReservaService } from '../escaparate-reserva.service';

/**
 * «Pide tu clase de prueba gratis»: panel con Maki y los datos de contacto. La columna derecha es un hueco vacío
 * (`#reserva-formulario`): el formulario se construye después y lee la clase elegida de `EscaparateReservaService`.
 * El panel entero (`#reserva`) es el destino de todos los botones «Pide tu clase gratis».
 */
@Component({
  selector: 'app-escaparate-reserva',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-reserva.component.html',
  styleUrl: './escaparate-reserva.component.scss',
})
export class EscaparateReservaComponent {
  private readonly reserva = inject(EscaparateReservaService);
  private readonly ancla = viewChild.required<ElementRef<HTMLElement>>('ancla');

  constructor() {
    afterNextRender(() => this.reserva.registrarAncla(this.ancla().nativeElement));
    inject(DestroyRef).onDestroy(() => this.reserva.registrarAncla(null));
  }
}
