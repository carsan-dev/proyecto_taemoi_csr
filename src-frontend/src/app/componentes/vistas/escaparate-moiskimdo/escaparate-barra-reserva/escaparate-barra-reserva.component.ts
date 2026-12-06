import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AvisoCookiesService } from '../../../../servicios/generales/aviso-cookies.service';
import { MENSAJE_WHATSAPP_GENERICO, WHATSAPP_ESCUELA, enlaceWhatsApp } from '../contacto/datos-contacto';
import { EscaparateReservaService } from '../escaparate-reserva.service';
import { IconoWhatsappComponent } from '../whatsapp/icono-whatsapp.component';

/** Clase del body con la barra a la vista (la lee el aviso de cookies). */
export const CLASE_BARRA_A_LA_VISTA = 'con-barra-reserva';

/** Desde aquí la barra no se pinta (`$bp-escritorio`): WhatsApp va en el botón flotante, con su propio Maki. */
const CONSULTA_ESCRITORIO = '(min-width: 960px)';

/**
 * Barra fija inferior del móvil: «Clase gratis» (primario), «Inscríbete» (contorno) y el icono de WhatsApp, en una línea
 * también a 320 px. Sin preinscripción online (Acondicionamiento físico), sin «Inscríbete». La página decide cuándo se ve.
 *
 * Sobre el botón de WhatsApp se asoma Maki, agarrado al borde de la barra, con las mismas reglas que el Maki del botón
 * flotante del escritorio: se esconde tras la barra si hay otro Maki a la vista o con el aviso de cookies en pantalla o
 * retenido. Decorativo: ni se lee ni recibe toques. En escritorio no se pinta (ni se descarga).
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
      @if (!escritorio()) {
        <span class="maki-asoma" [class.es-visible]="makiAsoma()" aria-hidden="true"
          ><img
            src="assets/media/escaparate/maki-asomarse-3d-120.webp"
            srcset="assets/media/escaparate/maki-asomarse-3d-80.webp 80w, assets/media/escaparate/maki-asomarse-3d-120.webp 120w, assets/media/escaparate/maki-asomarse-3d-180.webp 180w"
            sizes="56px"
            alt=""
            width="784"
            height="840"
            loading="lazy"
            decoding="async"
        /></span>
      }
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

  /**
   * Otro Maki está a la vista (el de «Quién» o «Primera clase» en la home, el del cierre en las interiores): el de la
   * barra se esconde tras ella y vuelve a asomarse cuando el otro sale. La misma señal que `ocultarMaki` del flotante.
   */
  readonly ocultarMaki = input(false);

  private readonly avisos = inject(AvisoCookiesService);

  /** Ancho de escritorio: la barra no se ve y Maki no se pinta (así su imagen tampoco se descarga). */
  readonly escritorio = signal(false);

  /** Maki asoma con la barra a la vista, sin otro Maki ni el aviso de cookies (en pantalla o retenido). */
  readonly makiAsoma = computed(
    () => this.visible() && !this.ocultarMaki() && !this.avisos.enPantalla() && !this.avisos.enEspera()
  );

  constructor() {
    const consulta = globalThis.matchMedia?.(CONSULTA_ESCRITORIO);
    if (consulta) {
      this.escritorio.set(consulta.matches);
      const alCambiar = (e: MediaQueryListEvent) => this.escritorio.set(e.matches);
      consulta.addEventListener('change', alCambiar);
      inject(DestroyRef).onDestroy(() => consulta.removeEventListener('change', alCambiar));
    }

    // Mientras se ve, el aviso de cookies (que cuelga del skeleton) sube justo encima de ella.
    effect(() => this.document.body.classList.toggle(CLASE_BARRA_A_LA_VISTA, this.visible()));
    inject(DestroyRef).onDestroy(() => this.document.body.classList.remove(CLASE_BARRA_A_LA_VISTA));
  }

  pedirClase(): void {
    this.reserva.irAReserva();
  }
}
