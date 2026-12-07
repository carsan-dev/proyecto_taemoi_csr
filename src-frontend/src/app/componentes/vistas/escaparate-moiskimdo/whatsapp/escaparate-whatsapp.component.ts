import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  PLATFORM_ID,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

import { AvisoCookiesService } from '../../../../servicios/generales/aviso-cookies.service';
import { MENSAJE_WHATSAPP_GENERICO, WHATSAPP_ESCUELA, enlaceWhatsApp } from '../contacto/datos-contacto';
import { MakiSaludaDirective } from '../maki/maki-saluda.directive';
import { IconoWhatsappComponent } from './icono-whatsapp.component';

/** Páginas sin el botón: la preinscripción (ya está inscribiéndose) y contacto (WhatsApp ya está en la página). */
export const RUTAS_SIN_WHATSAPP: readonly string[] = ['/preinscripcion', '/contacto'];

/** Scroll (px) desde el que sale el botón: WhatsApp es una acción de apoyo (contacto) y aparece pronto, no tras el primer pantallazo. */
export const UMBRAL_SCROLL_WHATSAPP = 250;

/** Margen alrededor del botón (y de Maki) dentro del que un elemento enfocado se considera tapado. */
const MARGEN_FOCO = 8;

function rutaSinParametros(url: string): string {
  return url.split(/[?#]/)[0];
}

function seTocan(a: DOMRect, b: DOMRect, margen: number): boolean {
  return (
    a.left - margen < b.right && b.left < a.right + margen && a.top - margen < b.bottom && b.top < a.bottom + margen
  );
}

/**
 * Botón flotante de WhatsApp del escritorio (desde 960 px; en el móvil WhatsApp va en la barra fija), abajo a la
 * derecha, con Maki asomando por detrás como si te lo diera. Un enlace normal a `wa.me`, sin scripts de terceros.
 *
 * Cuándo se ve lo decide la página con `visible`: en la home, al acabar la animación de la puerta; en las interiores, a
 * los `UMBRAL_SCROLL_WHATSAPP` px de scroll; y nunca mientras se ve la reserva o el pie. Además: no sale mientras el aviso de cookies está en pantalla o retenido (que no coincidan
 * dos Makis), no está en `RUTAS_SIN_WHATSAPP` y se aparta si el foco cae debajo de él (WCAG 2.2, 2.4.11).
 */
@Component({
  selector: 'app-escaparate-whatsapp',
  standalone: true,
  imports: [IconoWhatsappComponent, MakiSaludaDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!rutaExcluida()) {
      <div class="flotante" [class.es-visible]="mostrar()" [class.sin-maki]="ocultarMaki()" [attr.inert]="mostrar() ? null : ''">
        <img
          class="maki"
          escaparateMakiSaluda
          src="assets/media/escaparate/maki-invitar-3d-240.webp"
          srcset="assets/media/escaparate/maki-invitar-3d-160.webp 160w, assets/media/escaparate/maki-invitar-3d-240.webp 240w, assets/media/escaparate/maki-invitar-3d-400.webp 400w, assets/media/escaparate/maki-invitar-3d.webp 512w"
          sizes="104px"
          alt=""
          width="512"
          height="512"
          decoding="async"
        />
        <a
          class="boton-whatsapp"
          [href]="enlace()"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Escribir por WhatsApp"
          (pointerenter)="alEntrar($event)"
          (focus)="saludar()"
          ><svg escaparateIconoWhatsapp class="icono"></svg
        ></a>
      </div>
    }
  `,
  styleUrl: './escaparate-whatsapp.component.scss',
})
export class EscaparateWhatsappComponent {
  private readonly router = inject(Router);
  private readonly avisos = inject(AvisoCookiesService);
  private readonly zona = inject(NgZone);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly maki = viewChild(MakiSaludaDirective);
  private pendiente = false;

  /** La página dice que toca verlo (la misma regla que la barra fija del móvil). */
  readonly visible = input(false);
  /**
   * Otro Maki está a la vista (el cierre de una página interior, o el de «Quién» o «Primera clase» en la home): solo se
   * esconde el Maki del botón, que se mete detrás de él. El botón se queda: así no hay dos Makis y nada parpadea.
   */
  readonly ocultarMaki = input(false);
  /** Mensaje ya escrito: el genérico o el del deporte de la página. */
  readonly mensaje = input(MENSAJE_WHATSAPP_GENERICO);

  /** Número de WhatsApp (el de la escuela salvo que la página lo cambie). */
  readonly numero = input(WHATSAPP_ESCUELA);

  readonly enlace = computed(() => enlaceWhatsApp(this.mensaje(), this.numero()));

  private readonly ruta = signal(rutaSinParametros(this.router.url));
  readonly rutaExcluida = computed(() => RUTAS_SIN_WHATSAPP.includes(this.ruta()));

  /** Un elemento enfocado queda debajo del botón o de Maki. */
  private readonly focoDebajo = signal(false);

  readonly mostrar = computed(
    () =>
      this.visible() &&
      !this.rutaExcluida() &&
      !this.avisos.enPantalla() &&
      !this.avisos.enEspera() &&
      !this.focoDebajo()
  );

  constructor() {
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe((e) => this.ruta.set(rutaSinParametros(e.urlAfterRedirects)));

    // En el servidor (prerender) no hay foco ni scroll que vigilar, ni `document` global.
    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return;
    }
    // Fuera de la zona: solo se vuelve a ella cuando cambia si el foco queda tapado.
    const alEnfocar = () => this.revisarFoco();
    const alMover = () => {
      if (this.pendiente) return;
      this.pendiente = true;
      requestAnimationFrame(() => {
        this.pendiente = false;
        this.revisarFoco();
      });
    };
    this.zona.runOutsideAngular(() => {
      document.addEventListener('focusin', alEnfocar);
      globalThis.addEventListener('scroll', alMover, { passive: true });
    });
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('focusin', alEnfocar);
      globalThis.removeEventListener('scroll', alMover);
    });
  }

  alEntrar(e: PointerEvent): void {
    if (e.pointerType === 'mouse') this.saludar();
  }

  saludar(): void {
    this.maki()?.saludar();
  }

  /** ¿El elemento enfocado (si no es el propio botón) cae bajo el botón o bajo Maki? */
  private revisarFoco(): void {
    const activo = document.activeElement as HTMLElement | null;
    let tapado = false;
    if (activo && activo !== document.body && !this.host.contains(activo)) {
      const foco = activo.getBoundingClientRect();
      const zonas = Array.from(this.host.querySelectorAll<HTMLElement>('.flotante, .maki'))
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0);
      tapado = foco.width + foco.height > 0 && zonas.some((z) => seTocan(z, foco, MARGEN_FOCO));
    }
    if (tapado !== this.focoDebajo()) {
      this.zona.run(() => this.focoDebajo.set(tapado));
    }
  }
}
