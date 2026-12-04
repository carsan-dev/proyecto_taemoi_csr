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

  /** La puerta ya quedó atrás: fondo sólido. */
  readonly solida = input(false);

  /** En las páginas interiores la marca lleva a la home (en la home es solo texto). */
  readonly marcaEnlace = input(false);

  /** Panel del menú móvil desplegado (con él abierto la cabecera es siempre sólida). */
  readonly abierto = signal(false);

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
  }

  alternar(): void {
    this.abierto.update((v) => !v);
  }

  cerrar(): void {
    this.abierto.set(false);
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
