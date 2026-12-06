import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { MAPA_ESCUELA, enlaceWhatsApp } from '../contacto/datos-contacto';
import { EscaparateReservaService } from '../escaparate-reserva.service';
import { AlVerDirective } from '../texto-animado/al-ver';
import { EscaparateReservaFormularioComponent } from './escaparate-reserva-formulario.component';

/**
 * «Pide tu clase de prueba gratis»: panel con Maki y los datos de contacto. La columna derecha
 * (`#reserva-formulario`) lleva el formulario, que lee la clase elegida de `EscaparateReservaService`.
 * El panel entero (`#reserva`) es el destino de todos los botones «Pide tu clase gratis».
 */
@Component({
  selector: 'app-escaparate-reserva',
  standalone: true,
  imports: [RouterLink, EscaparateReservaFormularioComponent, AlVerDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-reserva.component.html',
  styleUrl: './escaparate-reserva.component.scss',
})
export class EscaparateReservaComponent {
  private readonly reserva = inject(EscaparateReservaService);
  private readonly ancla = viewChild.required<ElementRef<HTMLElement>>('ancla');

  /** «Prefiero WhatsApp»: el número de la escuela, sin mensaje (como siempre). */
  readonly whatsapp = enlaceWhatsApp();
  /** «Cómo llegar»: la ficha de la escuela en Google Maps. */
  readonly mapa = MAPA_ESCUELA;

  constructor() {
    afterNextRender(() => this.reserva.registrarAncla(this.ancla().nativeElement));
    inject(DestroyRef).onDestroy(() => this.reserva.registrarAncla(null));
  }
}
