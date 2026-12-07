import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { EscaparateHojaComponent } from '../interior/escaparate-hoja.component';
import { EscaparateInteriorComponent } from '../interior/escaparate-interior.component';
import { LegalAvisoComponent } from './textos/legal-aviso.component';
import { LegalCookiesComponent } from './textos/legal-cookies.component';
import { LegalPrivacidadComponent } from './textos/legal-privacidad.component';
import { ClaveLegal, TEXTOS_LEGALES, TextoLegal, ULTIMA_ACTUALIZACION } from './textos-legales';

/** Id del h1 de las tres páginas (destino de «Volver arriba»). */
export const ID_TITULO_LEGAL = 'h1-legal';

/**
 * Plantilla común de los textos legales de la web de Moiskimdo (fase 2 del rediseño, boceto «fase2-bloque4»): el
 * título sobre el tablón, una hoja blanca con la fecha de actualización, chips entre las tres páginas, el índice
 * «En esta página» (desplegable en el móvil; columna lateral fija desde 960 px) y el texto, sin barra de reserva ni
 * cierre de la clase gratis. Cada ruta dice qué texto lleva en `data.legal`.
 */
@Component({
  selector: 'app-escaparate-legal',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    RouterLink,
    EscaparateInteriorComponent,
    EscaparateHojaComponent,
    LegalPrivacidadComponent,
    LegalCookiesComponent,
    LegalAvisoComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-legal.component.html',
  styleUrl: './escaparate-legal.component.scss',
})
export class EscaparateLegalComponent {
  private readonly document = inject(DOCUMENT);
  private readonly clave: ClaveLegal = inject(ActivatedRoute).snapshot.data['legal'] ?? 'privacidad';

  readonly textos = TEXTOS_LEGALES;
  readonly texto: TextoLegal = TEXTOS_LEGALES.find((t) => t.clave === this.clave) ?? TEXTOS_LEGALES[0];
  readonly actualizada = ULTIMA_ACTUALIZACION[this.texto.clave];
  readonly idTitulo = ID_TITULO_LEGAL;

  /**
   * Salto dentro de la página (índice y «Volver arriba»): sin pasar por el router (el `href` con `#` iría a la home por
   * el `<base href="/">`). Desplaza, deja el foco en el destino y cierra el índice del móvil.
   * Un clic con ctrl/cmd/mayús/alt o con otro botón que el principal se deja al navegador (abrir en otra pestaña).
   */
  irA(evento: Event, id: string): void {
    if (evento instanceof MouseEvent && (evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey || evento.button !== 0)) {
      return;
    }
    evento.preventDefault();
    const destino = this.document.getElementById(id);
    if (!destino) {
      return;
    }
    if (!destino.hasAttribute('tabindex')) {
      destino.setAttribute('tabindex', '-1');
    }
    const reducir = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    destino.scrollIntoView({ block: 'start', behavior: reducir ? 'auto' : 'smooth' });
    destino.focus({ preventScroll: true });
    const indice = (evento.target as HTMLElement | null)?.closest('details');
    if (indice) {
      indice.open = false;
    }
  }
}
