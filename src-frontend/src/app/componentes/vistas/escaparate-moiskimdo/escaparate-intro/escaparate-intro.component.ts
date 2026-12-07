import { DOCUMENT, isPlatformBrowser } from '@angular/common';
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
import { EscaparateIntroService } from './escaparate-intro.service';

/** Marca de la sesión: la introducción ya se vio y no se repite hasta cerrar la pestaña. */
export const CLAVE_INTRO_VISTA = 'moiskimdo.escaparate.intro-vista';

/**
 * Clase que pone el script de `src/index.html` en la home cuando la introducción va a salir (decisión d573): con la
 * home prerenderizada, tapa la página de azul hasta que la introducción arranca, como antes del prerender. Se quita al
 * montarse este componente, salga o no la introducción.
 */
export const CLASE_INTRO_PENDIENTE = 'escaparate-intro-pendiente';

/** Lo que dura la introducción entera (la hoja de estilos lleva los mismos tiempos: el telón acaba a los 2520 ms). */
export const DURACION_INTRO_MS = 2600;

/** Con menos movimiento: la escena final, quieta, se funde en este tiempo (sin movimiento). */
export const DURACION_INTRO_REDUCIDA_MS = 300;

/** Lo que tarda en irse cuando se salta (toque, tecla, rueda o gesto). */
export const DURACION_SALTO_MS = 120;

/** Gestos que la saltan: cualquiera que diga «ya quiero ver la página». */
const GESTOS_SALTAR = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;

/** Una letra del nombre y su orden (escalona su salida por la máscara). */
export interface LetraIntro {
  readonly c: string;
  readonly i: number;
}

/** «Moi's Kim Do», palabra a palabra y letra a letra, con el orden de cada letra en todo el nombre. */
function letrasPorPalabra(nombre: string): readonly (readonly LetraIntro[])[] {
  let i = 0;
  return nombre.split(' ').map((p) => [...p].map((c) => ({ c, i: i++ })));
}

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
 * «Maki te recibe», variante A · Cinturón (boceto «fase2-texto-animado»): la primera vez en la sesión, una capa azul a
 * pantalla completa en la que Maki entra con un rebote suave y saluda («¡Hola!»), «Moi's Kim Do» sale letra a letra por
 * una máscara y se asienta con un golpe corto, y un cinturón negro se tiende desde los dos bordes hasta el centro, donde
 * se forma el nudo y caen las puntas con un balanceo que se apaga; «Umbrete» se escribe debajo. El cinturón es el corte:
 * el azul se abre hacia arriba y hacia abajo y deja ver la portada, que se ha cargado debajo desde el principio. Se queda
 * quieta 800 ms con la escena completa antes de abrirse y dura 2,6 s, se salta con cualquier gesto y se retira del DOM al acabar. Con menos movimiento es un fundido de 300 ms de la
 * escena final, quieta. No se muestra con ahorro de datos ni si se llega con la página ya desplazada. Es decorativa:
 * oculta a los lectores de pantalla y sin nada enfocable. Mientras está en pantalla retiene el aviso de cookies, que sale
 * al retirarse (sola o saltada). También lo dice a la puerta (`EscaparateIntroService`), que deja para entonces las fotos
 * grandes del interior.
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
  private readonly estado = inject(EscaparateIntroService);

  /** El nombre, letra a letra. */
  readonly palabras = letrasPorPalabra("Moi's Kim Do");
  /** Con menos movimiento: fundido corto de la escena final, sin movimiento. */
  readonly reducida: boolean;

  /** La capa está en el DOM. */
  readonly visible = signal(false);
  /** Se ha saltado: se desvanece en DURACION_SALTO_MS y deja pasar los toques. */
  readonly saltando = signal(false);

  private temporizador: ReturnType<typeof setTimeout> | undefined;
  private escuchando = false;
  private readonly alGesto = () => this.zone.run(() => this.saltar());

  constructor() {
    const navegador = isPlatformBrowser(inject(PLATFORM_ID)) && typeof window !== 'undefined';
    this.reducida = navegador && (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    if (!navegador) {
      return;
    }
    // Se quita antes de pintar: en el mismo ciclo sale la capa de la introducción (o la home, si no toca).
    inject(DOCUMENT).documentElement.classList.remove(CLASE_INTRO_PENDIENTE);
    if (!this.debeMostrarse()) {
      return;
    }
    marcarVista();
    this.avisoCookies.retener();
    this.estado.empezar();
    this.visible.set(true);
    afterNextRender(() => this.empezar());
  }

  ngOnDestroy(): void {
    this.limpiar();
  }

  private debeMostrarse(): boolean {
    const ahorroDatos = (globalThis.navigator as NavegadorConConexion | undefined)?.connection?.saveData === true;
    return !ahorroDatos && !paginaDesplazada() && !yaVista();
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
    this.temporizador = setTimeout(() => this.retirar(), this.reducida ? DURACION_INTRO_REDUCIDA_MS : DURACION_INTRO_MS);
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

  /** Deja de escuchar y de contar, y suelta el aviso de cookies (y avisa a la puerta) si estaba en pantalla. */
  private limpiar(): void {
    if (this.visible()) {
      this.avisoCookies.soltar();
      this.estado.acabar();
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
