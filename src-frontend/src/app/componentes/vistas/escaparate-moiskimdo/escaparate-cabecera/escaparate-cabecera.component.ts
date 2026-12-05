import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter } from 'rxjs';

import { EscaparateReservaService } from '../escaparate-reserva.service';

/** Mismo punto de corte que `$bp-escritorio` de los estilos: desde aquí el menú es el de escritorio. */
const CONSULTA_ESCRITORIO = '(min-width: 960px)';

/**
 * El panel del menú móvil se recoge en 140 ms (boceto «fase2-movimiento», pieza 5) y con movimiento reducido se funde en
 * 100: hasta entonces sigue a la vista, por encima de la página.
 */
export const MS_CIERRE_MENU = 140;
export const MS_CIERRE_MENU_REDUCIDO = 100;

/**
 * Cabecera de la home: transparente sobre la puerta y sólida (negra) una vez pasada. En móvil el botón «Menú» despliega
 * un panel a todo el ancho bajo la cabecera. En las páginas interiores va siempre sólida, la marca enlaza a la home y el
 * enlace de la página actual lleva `aria-current="page"`.
 */
@Component({
  selector: 'app-escaparate-cabecera',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-cabecera.component.html',
  styleUrl: './escaparate-cabecera.component.scss',
})
export class EscaparateCabeceraComponent {
  private readonly reserva = inject(EscaparateReservaService);
  private readonly router = inject(Router);
  private readonly zona = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private readonly botonMenu = viewChild<ElementRef<HTMLButtonElement>>('botonMenu');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private relojCierre?: ReturnType<typeof setTimeout>;

  /** La puerta ya quedó atrás: fondo sólido. */
  readonly solida = input(false);

  /** En las páginas interiores la marca lleva a la home (en la home es solo texto). */
  readonly marcaEnlace = input(false);

  /** Panel del menú móvil desplegado (con él abierto la cabecera es siempre sólida). */
  readonly abierto = signal(false);

  /** El panel está en pantalla: abierto o recogiéndose (pieza 5); oculto (no tabulable) al acabar. */
  readonly panelMostrado = signal(false);

  constructor() {
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationStart),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.cerrar());

    const escritorio = globalThis.matchMedia?.(CONSULTA_ESCRITORIO);
    if (escritorio) {
      const alCambiar = (e: MediaQueryListEvent) => {
        if (e.matches) {
          this.zona.run(() => this.cerrar());
        }
      };
      escritorio.addEventListener('change', alCambiar);
      this.destroyRef.onDestroy(() => escritorio.removeEventListener('change', alCambiar));
    }
    this.destroyRef.onDestroy(() => clearTimeout(this.relojCierre));
  }

  alternar(): void {
    if (this.abierto()) {
      this.cerrar();
    } else {
      this.abrir();
    }
  }

  /**
   * Baja el panel (pieza 5): se muestra, se fuerza un cálculo de estilos y entonces se pone `abierto`, para que la
   * transición parta del estado cerrado (8 px más arriba y transparente) y no del final.
   */
  private abrir(): void {
    clearTimeout(this.relojCierre);
    this.abierto.set(true);
    this.panelMostrado.set(true);
    const panel = this.panel()?.nativeElement;
    if (panel) {
      panel.hidden = false;
      void panel.offsetWidth;
      panel.classList.add('abierto');
    }
  }

  /** Se recoge de una vez y se oculta al acabar; si se vuelve a abrir antes, sigue desde donde está. */
  cerrar(): void {
    if (!this.abierto()) {
      return;
    }
    this.abierto.set(false);
    this.panel()?.nativeElement.classList.remove('abierto');
    clearTimeout(this.relojCierre);
    const reducido = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.relojCierre = setTimeout(
      () => this.panelMostrado.set(false),
      reducido ? MS_CIERRE_MENU_REDUCIDO : MS_CIERRE_MENU
    );
  }

  /** Escape cierra el panel y devuelve el foco al botón. */
  alEscape(): void {
    if (!this.abierto()) {
      return;
    }
    this.cerrar();
    this.botonMenu()?.nativeElement.focus();
  }

  pedirClase(): void {
    this.cerrar();
    this.reserva.irAReserva();
  }
}
