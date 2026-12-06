import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationStart, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter } from 'rxjs';

import { DEPORTES } from '../deportes/deportes';
import { IconoDeporteComponent } from '../deportes/icono-deporte.component';
import { EscaparateReservaService } from '../escaparate-reserva.service';

/**
 * Los cinco deportes de «Clases» (boceto «fase2-preinscripcion-clases»; Acondicionamiento físico, el último, boceto
 * «fase2-acondicionamiento»), cada uno con su página. Taekwondo sale una sola vez: su página reúne infantil y adultos.
 */
const DEPORTES_CLASES = DEPORTES.filter((d) => d.clave !== 'tkd-inf');

function rutaSinParametros(url: string): string {
  return url.split(/[?#]/)[0];
}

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
 *
 * «Clases» (primera entrada) despliega los cinco deportes: en escritorio, un desplegable pegado a la cabecera que se
 * abre con clic, Intro o Espacio (patrón de divulgación, no `role=menu`); en el móvil, la primera fila del panel, que se
 * despliega en el sitio.
 */
@Component({
  selector: 'app-escaparate-cabecera',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, IconoDeporteComponent],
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
  private readonly clases = viewChild<ElementRef<HTMLElement>>('clases');
  private readonly clasesBoton = viewChild<ElementRef<HTMLButtonElement>>('clasesBoton');
  private readonly clasesLista = viewChild<ElementRef<HTMLElement>>('clasesLista');
  private readonly clasesSub = viewChild<ElementRef<HTMLElement>>('clasesSub');
  private relojCierre?: ReturnType<typeof setTimeout>;
  private relojCierreClases?: ReturnType<typeof setTimeout>;
  private quitarClicFuera?: () => void;

  readonly deportes = DEPORTES_CLASES;

  /** Desplegable «Clases» de escritorio abierto. */
  readonly clasesAbierto = signal(false);

  /** El desplegable está en pantalla: abierto o recogiéndose; oculto (no tabulable) al acabar. */
  readonly clasesMostrado = signal(false);

  /** «Clases» desplegado dentro del panel del móvil. */
  readonly clasesMovil = signal(false);

  private readonly ruta = signal(rutaSinParametros(this.router.url));

  /** En una página de deporte, «Clases» lleva la barra de «estás aquí». */
  readonly enDeporte = computed(() => this.deportes.some((d) => d.pagina === this.ruta()));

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
      .subscribe(() => {
        this.cerrar();
        this.cerrarClases();
      });
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((e) => this.ruta.set(rutaSinParametros(e.urlAfterRedirects)));

    const escritorio = globalThis.matchMedia?.(CONSULTA_ESCRITORIO);
    if (escritorio) {
      const alCambiar = (e: MediaQueryListEvent) => {
        this.zona.run(() => (e.matches ? this.cerrar() : this.cerrarClases(false, true)));
      };
      escritorio.addEventListener('change', alCambiar);
      this.destroyRef.onDestroy(() => escritorio.removeEventListener('change', alCambiar));
    }
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.relojCierre);
      clearTimeout(this.relojCierreClases);
      this.quitarClicFuera?.();
    });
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
    this.plegarClasesMovil();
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

  // ───────── «Clases» en escritorio ─────────

  alternarClases(): void {
    if (this.clasesAbierto()) {
      this.cerrarClases();
    } else {
      this.abrirClases();
    }
  }

  /** Baja igual que el panel del móvil (pieza 5): se muestra, se fuerza el cálculo de estilos y entonces `abierto`. */
  private abrirClases(): void {
    if (this.clasesAbierto()) {
      return;
    }
    clearTimeout(this.relojCierreClases);
    this.clasesAbierto.set(true);
    this.clasesMostrado.set(true);
    const lista = this.clasesLista()?.nativeElement;
    if (lista) {
      lista.hidden = false;
      void lista.offsetWidth;
      lista.classList.add('abierto');
    }
    this.escucharClicFuera();
  }

  /** Se recoge de una vez en 140 ms (100 con movimiento reducido) y se oculta al acabar. */
  cerrarClases(devolverFoco = false, inmediato = false): void {
    if (!this.clasesAbierto()) {
      return;
    }
    this.clasesAbierto.set(false);
    this.quitarClicFuera?.();
    this.quitarClicFuera = undefined;
    const lista = this.clasesLista()?.nativeElement;
    lista?.classList.remove('abierto');
    clearTimeout(this.relojCierreClases);
    if (inmediato) {
      this.clasesMostrado.set(false);
    } else {
      const reducido = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      this.relojCierreClases = setTimeout(
        () => this.clasesMostrado.set(false),
        reducido ? MS_CIERRE_MENU_REDUCIDO : MS_CIERRE_MENU
      );
    }
    if (devolverFoco) {
      this.clasesBoton()?.nativeElement.focus();
    }
  }

  /** ↓ sobre «Clases» lo abre y entra en el primero; ↑, en el último. */
  alTeclaClasesBoton(e: KeyboardEvent): void {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') {
      return;
    }
    e.preventDefault();
    this.abrirClases();
    const enlaces = this.enlacesClases();
    enlaces[e.key === 'ArrowDown' ? 0 : enlaces.length - 1]?.focus();
  }

  /** ↓ ↑ recorren la lista (con vuelta); Inicio y Fin van al primero y al último. */
  alTeclaClasesLista(e: KeyboardEvent): void {
    const enlaces = this.enlacesClases();
    const i = enlaces.indexOf(document.activeElement as HTMLAnchorElement);
    let destino: HTMLAnchorElement | undefined;
    if (e.key === 'ArrowDown') {
      destino = enlaces[(i + 1) % enlaces.length];
    } else if (e.key === 'ArrowUp') {
      destino = enlaces[(i - 1 + enlaces.length) % enlaces.length];
    } else if (e.key === 'Home') {
      destino = enlaces[0];
    } else if (e.key === 'End') {
      destino = enlaces[enlaces.length - 1];
    }
    if (destino) {
      e.preventDefault();
      destino.focus();
    }
  }

  /** Escape lo cierra y devuelve el foco a «Clases». */
  alEscapeClases(e: Event): void {
    if (this.clasesAbierto()) {
      e.preventDefault();
      this.cerrarClases(true);
    }
  }

  /** Salir con Tab (o llevar el foco a cualquier otro sitio) lo cierra. */
  alSalirFocoClases(e: FocusEvent): void {
    const destino = e.relatedTarget as Node | null;
    if (destino && !this.clases()?.nativeElement.contains(destino)) {
      this.cerrarClases();
    }
  }

  private enlacesClases(): HTMLAnchorElement[] {
    return Array.from(this.clasesLista()?.nativeElement.querySelectorAll('a') ?? []);
  }

  /** Clic fuera lo cierra. Se escucha solo con el desplegable abierto y fuera de Angular (no repinta en cada toque). */
  private escucharClicFuera(): void {
    this.quitarClicFuera?.();
    const alPulsar = (e: Event) => {
      if (!this.clases()?.nativeElement.contains(e.target as Node)) {
        this.zona.run(() => this.cerrarClases());
      }
    };
    this.zona.runOutsideAngular(() => document.addEventListener('pointerdown', alPulsar));
    this.quitarClicFuera = () => document.removeEventListener('pointerdown', alPulsar);
  }

  // ───────── «Clases» en el panel del móvil ─────────

  /** Se despliega en el sitio con el mismo movimiento que el panel; al plegar desaparece de una vez. */
  alternarClasesMovil(): void {
    if (this.clasesMovil()) {
      this.plegarClasesMovil();
      return;
    }
    this.clasesMovil.set(true);
    const sub = this.clasesSub()?.nativeElement;
    if (sub) {
      sub.hidden = false;
      void sub.offsetWidth;
      sub.classList.add('abierto');
    }
  }

  private plegarClasesMovil(): void {
    this.clasesMovil.set(false);
    this.clasesSub()?.nativeElement.classList.remove('abierto');
  }
}
