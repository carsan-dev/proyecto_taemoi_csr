import { isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  inject,
  NgZone,
  OnDestroy,
  PLATFORM_ID,
  signal,
} from '@angular/core';

import { AvisoCookiesService } from '../../../../servicios/generales/aviso-cookies.service';

/** Marca de la sesión: la introducción ya se vio y no se repite hasta cerrar la pestaña. */
export const CLAVE_INTRO_VISTA = 'moiskimdo.escaparate.intro-vista';

/** Lo que dura la introducción entera (la hoja de estilos lleva los mismos tiempos). */
export const DURACION_INTRO_MS = 1400;

/** Lo que tarda en irse cuando se salta (toque, tecla, rueda o gesto). */
export const DURACION_SALTO_MS = 120;

/** Gestos que la saltan: cualquiera que diga «ya quiero ver la página». */
const GESTOS_SALTAR = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;

/** `navigator.connection` (Network Information API) aún no está en los tipos de TypeScript. */
type NavegadorConConexion = Navigator & { connection?: { saveData?: boolean } };

/** Lee la marca de la sesión; si el almacenamiento falla, cuenta como no vista. */
function yaVista(): boolean {
  try {
    return globalThis.sessionStorage?.getItem(CLAVE_INTRO_VISTA) === '1';
  } catch {
    return false;
  }
}

function marcarVista(): void {
  try {
    globalThis.sessionStorage?.setItem(CLAVE_INTRO_VISTA, '1');
  } catch {
    // Sin almacenamiento se vuelve a ver en la próxima carga: no rompe nada.
  }
}

/** Se llega a mitad de página (scroll restaurado o ancla): la introducción taparía lo que se buscaba. */
function paginaDesplazada(): boolean {
  return (globalThis.scrollY ?? 0) > 0 || !!globalThis.location?.hash;
}

/**
 * «Maki te recibe»: la primera vez en la sesión, una capa azul a pantalla completa en la que Maki entra con un rebote
 * suave y saluda sobre «Moi's Kim Do · Umbrete»; después el azul se abre como un telón y deja ver la portada, que se ha
 * cargado debajo desde el principio (la intro no retrasa la fachada). Dura 1,4 s, se salta con cualquier gesto y se
 * retira del DOM al acabar. No se muestra con menos movimiento, con ahorro de datos ni si se llega con la página ya
 * desplazada. Es decorativa: oculta a los lectores de pantalla y sin nada enfocable. Mientras está en pantalla retiene el
 * aviso de cookies, que sale al retirarse (sola o saltada).
 */
@Component({
  selector: 'app-escaparate-intro',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-intro.component.html',
  styleUrl: './escaparate-intro.component.scss',
})
export class EscaparateIntroComponent implements OnDestroy {
  private readonly zone = inject(NgZone);
  private readonly avisoCookies = inject(AvisoCookiesService);

  /** La capa está en el DOM. */
  readonly visible = signal(false);
  /** Se ha saltado: se desvanece en DURACION_SALTO_MS y deja pasar los toques. */
  readonly saltando = signal(false);

  private temporizador: ReturnType<typeof setTimeout> | undefined;
  private escuchando = false;
  private readonly alGesto = () => this.zone.run(() => this.saltar());

  constructor() {
    const navegador = isPlatformBrowser(inject(PLATFORM_ID)) && typeof window !== 'undefined';
    if (!navegador || !this.debeMostrarse()) {
      return;
    }
    marcarVista();
    this.avisoCookies.retener();
    this.visible.set(true);
    afterNextRender(() => this.empezar());
  }

  ngOnDestroy(): void {
    this.limpiar();
  }

  private debeMostrarse(): boolean {
    const consulta = (q: string) => globalThis.matchMedia?.(q).matches ?? false;
    const ahorroDatos = (globalThis.navigator as NavegadorConConexion | undefined)?.connection?.saveData === true;
    return !consulta('(prefers-reduced-motion: reduce)') && !ahorroDatos && !paginaDesplazada() && !yaVista();
  }

  /** Ya pintada: arranca el reloj y escucha los gestos que la saltan (pasivos, fuera de la zona). */
  private empezar(): void {
    if (!this.visible()) {
      return;
    }
    this.zone.runOutsideAngular(() => {
      for (const gesto of GESTOS_SALTAR) {
        globalThis.addEventListener(gesto, this.alGesto, { passive: true, capture: true });
      }
    });
    this.escuchando = true;
    this.temporizador = setTimeout(() => this.retirar(), DURACION_INTRO_MS);
  }

  private saltar(): void {
    if (!this.visible() || this.saltando()) {
      return;
    }
    this.saltando.set(true);
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.retirar(), DURACION_SALTO_MS);
  }

  private retirar(): void {
    this.limpiar();
    this.visible.set(false);
  }

  /** Deja de escuchar y de contar, y suelta el aviso de cookies si lo tenía retenido. */
  private limpiar(): void {
    if (this.visible()) {
      this.avisoCookies.soltar();
    }
    clearTimeout(this.temporizador);
    this.temporizador = undefined;
    if (this.escuchando) {
      this.escuchando = false;
      for (const gesto of GESTOS_SALTAR) {
        globalThis.removeEventListener(gesto, this.alGesto, { capture: true });
      }
    }
  }
}
