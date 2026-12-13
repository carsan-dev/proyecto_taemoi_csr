import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ViewEncapsulation, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { hayMetaWebPlantilla } from '../../../guards/web-plantilla.guard';
import { AvisoCookiesService } from '../../../servicios/generales/aviso-cookies.service';
import {
  MARCA_NEUTRA,
  MarcaEscuelaLoginService,
  MarcaLogin,
  inicialesEscuela,
} from '../../vistas/vista-login/marca-escuela-login.service';
import { VolverAccesoComponent } from '../volver-acceso/volver-acceso.component';
import { COLORES_LEGADO, COLORES_NEUTROS, coloresMarca } from './colores-marca';

/** Si la marca de la escuela no llega en este tiempo, la pantalla se queda neutra (sin nombre ni logo). */
export const ESPERA_MARCA_MS = 3000;

/**
 * Marco común de las pantallas de acceso (boceto `fase4-acceso/boceto-acceso.html`): fondo del color de la escuela,
 * «Volver», escudo o monograma con el nombre, la hoja blanca y el pie legal. La marca es la de la escuela del Host y la
 * pide el propio marco; mientras llega, o si no llega, colores neutros y el hueco vacío.
 *
 * Uso: `<app-acceso-marco>…contenido de la hoja…</app-acceso-marco>`. El contenido lleva siempre
 * `<h1 id="h1-acceso" tabindex="-1">` (da nombre a la hoja; `app-acceso-resultado` ya lo trae). Los enlaces bajo la hoja
 * van en `<nav accesoSecundarios class="secundarios" aria-label="Otras opciones">`.
 *
 * Sus estilos no van encapsulados (todos cuelgan de `.acceso`): así valen para las demás piezas `app-acceso-*` y para
 * las clases que escribe cada pantalla (`formulario`, `sub`, `nota`, `comprobando`, `aparece`…).
 */
@Component({
  selector: 'app-acceso-marco',
  standalone: true,
  imports: [RouterLink, VolverAccesoComponent],
  templateUrl: './acceso-marco.component.html',
  styleUrl: './acceso.scss',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccesoMarcoComponent {
  private readonly avisoCookies = inject(AvisoCookiesService);
  private readonly servicioMarca = inject(MarcaEscuelaLoginService);

  protected readonly marca = signal<MarcaLogin>({ tipo: 'pendiente' });
  private readonly logoRoto = signal(false);

  /** En la web por plantilla no hay cookies que configurar y el aviso no se abre nunca: sin botón. */
  protected readonly conCookies = !hayMetaWebPlantilla(inject(DOCUMENT));

  protected readonly nombre = computed(() => {
    const marca = this.marca();
    return marca.tipo === 'pendiente' || marca.tipo === 'neutra' ? '' : marca.nombre;
  });
  protected readonly iniciales = computed(() => inicialesEscuela(this.nombre()));
  /** El escudo de Moiskimdo solo con `LEGADO`. Un logo que no carga deja el monograma. */
  protected readonly logo = computed(() => {
    const marca = this.marca();
    if (this.logoRoto()) {
      return null;
    }
    if (marca.tipo === 'legado') {
      return {
        src: 'assets/media/logo-moiskimdo-80.webp',
        srcset: 'assets/media/logo-moiskimdo-80.webp 1x, assets/media/logo-moiskimdo-160.webp 2x',
      };
    }
    return marca.tipo === 'subido' ? { src: marca.url, srcset: null } : null;
  });
  protected readonly colores = computed(() => {
    const marca = this.marca();
    if (marca.tipo === 'legado') {
      return COLORES_LEGADO;
    }
    return marca.tipo === 'subido' || marca.tipo === 'ninguno' ? coloresMarca(marca.tema) : COLORES_NEUTROS;
  });

  constructor() {
    // Una respuesta tardía todavía se aplica: la espera solo quita el «pendiente».
    const espera = setTimeout(() => {
      if (this.marca().tipo === 'pendiente') {
        this.marca.set(MARCA_NEUTRA);
      }
    }, ESPERA_MARCA_MS);
    inject(DestroyRef).onDestroy(() => clearTimeout(espera));
    this.servicioMarca
      .escuela()
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: (escuela) => {
          clearTimeout(espera);
          this.marca.set(this.servicioMarca.marcaDe(escuela));
        },
        error: () => {
          clearTimeout(espera);
          this.marca.set(MARCA_NEUTRA);
        },
      });
  }

  protected logoFallo(): void {
    this.logoRoto.set(true);
  }

  protected configurarCookies(): void {
    this.avisoCookies.reabrir();
  }
}
