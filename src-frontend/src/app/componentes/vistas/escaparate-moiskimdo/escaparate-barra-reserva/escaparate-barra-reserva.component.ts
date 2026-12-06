import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { MENSAJE_WHATSAPP_GENERICO, WHATSAPP_ESCUELA, enlaceWhatsApp } from '../contacto/datos-contacto';
import { EscaparateReservaService } from '../escaparate-reserva.service';
import { IconoWhatsappComponent } from '../whatsapp/icono-whatsapp.component';

/** Clase del body con la barra a la vista (la lee el aviso de cookies). */
export const CLASE_BARRA_A_LA_VISTA = 'con-barra-reserva';

/**
 * Barra fija inferior del móvil: «Clase gratis» (primario), «Inscríbete» (contorno) y el icono de WhatsApp, en una línea
 * también a 320 px. Sin preinscripción online (Acondicionamiento físico), sin «Inscríbete». La página decide cuándo se ve.
 */
@Component({
  selector: 'app-escaparate-barra-reserva',
  standalone: true,
  imports: [RouterLink, IconoWhatsappComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="barra" [class.es-visible]="visible()" [attr.inert]="visible() ? null : ''">
      <button type="button" class="boton" (click)="pedirClase()">Clase gratis</button>
      @if (inscripcion()) {
        <a class="inscribete" routerLink="/preinscripcion" [queryParams]="paramsInscripcion()">Inscríbete</a>
      }
      <a class="whatsapp" [href]="whatsapp()" target="_blank" rel="noopener noreferrer" aria-label="Escribir por WhatsApp"
        ><svg escaparateIconoWhatsapp class="icono"></svg
      ></a>
    </div>
  `,
  styleUrl: './escaparate-barra-reserva.component.scss',
})
export class EscaparateBarraReservaComponent {
  private readonly reserva = inject(EscaparateReservaService);
  private readonly document = inject(DOCUMENT);

  readonly visible = input(false);
  /** Con preinscripción online para lo que cuenta la página: «Inscríbete». */
  readonly inscripcion = input(true);
  /** La preinscripción con el deporte de la página ya elegido (`?deporte=`); `null`, sin elegir. */
  readonly paramsInscripcion = input<Record<string, string> | null>(null);
  /** Mensaje ya escrito de WhatsApp: el genérico o el del deporte de la página. */
  readonly mensajeWhatsApp = input(MENSAJE_WHATSAPP_GENERICO);

  /** Número de WhatsApp (el de la escuela salvo que la página lo cambie). */
  readonly numeroWhatsApp = input(WHATSAPP_ESCUELA);

  readonly whatsapp = computed(() => enlaceWhatsApp(this.mensajeWhatsApp(), this.numeroWhatsApp()));

  constructor() {
    // Mientras se ve, el aviso de cookies (que cuelga del skeleton) sube justo encima de ella.
    effect(() => this.document.body.classList.toggle(CLASE_BARRA_A_LA_VISTA, this.visible()));
    inject(DestroyRef).onDestroy(() => this.document.body.classList.remove(CLASE_BARRA_A_LA_VISTA));
  }

  pedirClase(): void {
    this.reserva.irAReserva();
  }
}
