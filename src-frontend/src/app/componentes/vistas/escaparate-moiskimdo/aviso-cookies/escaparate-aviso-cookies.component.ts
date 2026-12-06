import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OutputEmitterRef, inject, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AvisoCookiesService } from '../../../../servicios/generales/aviso-cookies.service';
import { CLASE_WEB } from '../marca-web';
import { MakiSaludaDirective } from '../maki/maki-saluda.directive';

/**
 * En la web (boceto «fase2-movimiento», pieza 8) el aviso sale por donde entró: baja y se desvanece en 160 ms (100 con
 * movimiento reducido) y entonces avisa de la elección. Fuera de la web, al instante, como siempre.
 */
export const MS_SALIDA_AVISO = 160;
export const MS_SALIDA_AVISO_REDUCIDO = 100;

/** Solo la primera vez que sale en la carga espera 400 ms; al reabrirlo desde «Configurar cookies», no. */
let yaHaSalido = false;

/**
 * Aviso de cookies con el estilo de la web de Moiskimdo (boceto «fase2-bloque4», pestaña «Aviso de cookies»): una nota
 * de papel fija abajo, con chincheta y Maki asomando, que no tapa la página ni la barra de reserva y no atrapa el foco.
 * Solo pinta y avisa de la elección: qué se guarda y cuándo se carga la analítica lo decide el skeleton, que lo monta
 * en la web de Moiskimdo (también el acceso y el área de usuarios); el panel sigue con el aviso de siempre.
 */
@Component({
  selector: 'app-escaparate-aviso-cookies',
  standalone: true,
  imports: [RouterLink, MakiSaludaDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      id="cookie-consent"
      class="aviso-cookies"
      [class.con-retraso]="conRetraso"
      [class.saliendo]="saliendo()"
      role="region"
      aria-label="Aviso de cookies"
    >
      <span class="chincheta" aria-hidden="true"></span>
      <img
        class="maki-aviso"
        escaparateMakiSaluda
        src="assets/media/escaparate/maki-invitar-3d-240.webp"
        srcset="assets/media/escaparate/maki-invitar-3d-160.webp 160w, assets/media/escaparate/maki-invitar-3d-240.webp 240w, assets/media/escaparate/maki-invitar-3d-400.webp 400w, assets/media/escaparate/maki-invitar-3d.webp 512w"
        sizes="(min-width: 760px) 88px, 72px"
        alt=""
        width="512"
        height="512"
      />
      <p class="mano-aviso">Un momento…</p>
      <h2>Cookies y privacidad</h2>
      <p class="texto-aviso">
        Usamos cookies de análisis para mejorar la experiencia. Puedes aceptarlas o rechazarlas en cualquier momento.
      </p>
      <p class="enlaces-aviso">
        <a routerLink="/politica-privacidad">Política de privacidad</a>
        <span aria-hidden="true">·</span>
        <a routerLink="/politica-cookies">Política de cookies</a>
      </p>
      <div class="acciones-aviso-cookies">
        <button id="cookie-consent-reject" type="button" class="boton-contorno" (click)="elegir(rechazar)">Rechazar</button>
        <button id="cookie-consent-accept" type="button" class="boton-negro" (click)="elegir(aceptar)">
          Aceptar analíticas
        </button>
      </div>
    </section>
  `,
  styleUrl: './escaparate-aviso-cookies.component.scss',
})
export class EscaparateAvisoCookiesComponent {
  private readonly body = inject(DOCUMENT).body;
  private reloj?: ReturnType<typeof setTimeout>;

  readonly rechazar = output<void>();
  readonly aceptar = output<void>();

  /** Primera aparición en esta carga: en la web entra 400 ms después (pieza 8). */
  readonly conRetraso = !yaHaSalido;
  /** Se está yendo tras elegir (solo en la web). */
  readonly saliendo = signal(false);

  constructor() {
    yaHaSalido = true;
    // Mientras está montado, el botón flotante de WhatsApp (con su Maki) espera.
    const servicio = inject(AvisoCookiesService);
    servicio.marcarEnPantalla(true);
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.reloj);
      servicio.marcarEnPantalla(false);
    });
  }

  /** Avisa de la elección; en la web, después de salir (un segundo toque mientras sale no cuenta dos veces). */
  elegir(eleccion: OutputEmitterRef<void>): void {
    if (this.saliendo()) {
      return;
    }
    if (!this.body.classList.contains(CLASE_WEB)) {
      eleccion.emit();
      return;
    }
    this.saliendo.set(true);
    const reducido = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.reloj = setTimeout(() => eleccion.emit(), reducido ? MS_SALIDA_AVISO_REDUCIDO : MS_SALIDA_AVISO);
  }
}
