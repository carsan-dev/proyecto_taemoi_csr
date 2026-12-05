import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * Aviso de cookies con el estilo de la web de Moiskimdo (boceto «fase2-bloque4», pestaña «Aviso de cookies»): una nota
 * de papel fija abajo, con chincheta y Maki asomando, que no tapa la página ni la barra de reserva y no atrapa el foco.
 * Solo pinta y avisa de la elección: qué se guarda y cuándo se carga la analítica lo decide el skeleton, que lo monta
 * en la web de Moiskimdo (también el acceso y el área de usuarios); el panel sigue con el aviso de siempre.
 */
@Component({
  selector: 'app-escaparate-aviso-cookies',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section id="cookie-consent" class="aviso-cookies" role="region" aria-label="Aviso de cookies">
      <span class="chincheta" aria-hidden="true"></span>
      <img class="maki-aviso" src="assets/media/escaparate/maki-invitar-3d.webp" alt="" width="512" height="512" />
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
        <button id="cookie-consent-reject" type="button" class="boton-contorno" (click)="rechazar.emit()">Rechazar</button>
        <button id="cookie-consent-accept" type="button" class="boton-negro" (click)="aceptar.emit()">
          Aceptar analíticas
        </button>
      </div>
    </section>
  `,
  styleUrl: './escaparate-aviso-cookies.component.scss',
})
export class EscaparateAvisoCookiesComponent {
  readonly rechazar = output<void>();
  readonly aceptar = output<void>();
}
