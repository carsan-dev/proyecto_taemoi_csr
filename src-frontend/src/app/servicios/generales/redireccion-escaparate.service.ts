import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';

import { AuthenticationService } from '../authentication/authentication.service';

/**
 * Ya se mandó al panel en esta carga del documento. Vive en memoria: se reinicia solo con cada
 * carga (URL escrita, marcador, pestaña restaurada), de modo que la portada siempre vuelve a
 * redirigir y solo evita rebotar si dentro de la misma carga se navega a «/» sin «Ver la web».
 */
let redireccionHechaEnEstaCarga = false;

/** Solo para pruebas: simula una carga de documento nueva. */
export function reiniciarRedireccionEscaparate(): void {
  redireccionHechaEnEstaCarga = false;
}

/** El tipo de navegación del documento actual («navigate», «reload», «back_forward»…), si el navegador lo expone. */
function tipoNavegacionDocumento(): string | undefined {
  const entradas = globalThis.performance?.getEntriesByType?.('navigation') as
    | PerformanceNavigationTiming[]
    | undefined;
  return entradas?.[0]?.type;
}

/**
 * Lógica común de las portadas públicas (la de hoy y la nueva de Moiskimdo): quien llega a «/» con sesión
 * va a su panel, salvo que venga de «Ver la web» o ya se le haya mandado en esta carga.
 */
@Injectable({ providedIn: 'root' })
export class RedireccionEscaparateService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly authService = inject(AuthenticationService);
  private readonly router = inject(Router);

  /**
   * «Ver la web» solo cuenta si llega en la navegación en curso. `history.state` sobrevive a F5 y a
   * la restauración de pestañas, así que solo se respeta al recargar (F5) estando en «Ver la web».
   * Llamar al crear la portada, mientras la navegación sigue en curso.
   */
  visitaDesdeVerWeb(): boolean {
    const estadoNavegacion = this.router.getCurrentNavigation()?.extras.state;
    if (estadoNavegacion?.['verWeb'] === true) {
      return true;
    }
    if (!isPlatformBrowser(this.platformId)) {
      return false;
    }
    return tipoNavegacionDocumento() === 'reload' && globalThis.history?.state?.['verWeb'] === true;
  }

  /** Manda al panel que toque a quien tiene sesión, una sola vez por carga y solo si sigue en «/». */
  redirigirUsuarioAutenticado(roles: string[], usuarioLogueado: boolean, verWeb: boolean): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    if (!usuarioLogueado || verWeb || redireccionHechaEnEstaCarga) {
      return;
    }
    const urlActual = this.router.url.split('?')[0].split('#')[0];
    if (urlActual !== '/' && urlActual !== '') {
      return;
    }
    this.authService.resolverRutaInicio(roles).subscribe((rutaDestino) => {
      if (rutaDestino !== '/') {
        redireccionHechaEnEstaCarga = true;
        this.router.navigate([rutaDestino]);
      }
    });
  }
}
