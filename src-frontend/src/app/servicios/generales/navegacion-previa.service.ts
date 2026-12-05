import { Injectable, inject } from '@angular/core';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/** Página de la aplicación a la que se llegó con el router. */
export interface PaginaVisitada {
  url: string;
  /** Pide sesión: `data.requiredRoles` o un guard `canActivate` en su camino. */
  privada: boolean;
}

export interface EstadoNavegacion {
  actual: PaginaVisitada | null;
  previa: PaginaVisitada | null;
}

/**
 * Cómo cambió el historial del navegador: `empuja` (enlace o `navigate` normal), `reemplaza` (`replaceUrl` o
 * `skipLocationChange`: no hay entrada nueva a la que volver) o `historial` (atrás o adelante del navegador).
 */
export type TipoNavegacion = 'empuja' | 'reemplaza' | 'historial';

const PANTALLAS_DE_ACCESO = new Set([
  'login',
  'recuperar-contrasena',
  'reset-password',
  'crear-contrasena',
  'registro-confirmar',
  'elegir-escuela',
  'cambiando-escuela',
]);

/** ¿La URL es una pantalla del flujo de acceso? Mira el primer segmento, sin query, hash ni barra final. */
export function esPantallaDeAcceso(url: string): boolean {
  const ruta = url.split(/[?#]/)[0];
  const primero = ruta.split('/').filter((segmento) => segmento.length > 0)[0] ?? '';
  return PANTALLAS_DE_ACCESO.has(primero);
}

/**
 * Regla de «Volver» en las pantallas de acceso: atrás en el historial solo si la página anterior es de esta aplicación,
 * pública y no es otra pantalla del flujo de acceso (volver a «recuperar contraseña» desde el login, o a «nueva
 * contraseña» sin token, no es salir). Sin anterior (entrada directa, recarga o desde otra web) o si era privada (se
 * llegó al acceso echado por sesión caducada: volver allí devolvería al acceso), al inicio.
 */
export function volverAtras(anterior: PaginaVisitada | null): boolean {
  return !!anterior && !anterior.privada && !esPantallaDeAcceso(anterior.url);
}

/** Cuál es la página anterior tras una navegación. Con atrás o adelante del navegador no se sabe: se olvida. */
export function registrarNavegacion(
  estado: EstadoNavegacion,
  pagina: PaginaVisitada,
  tipo: TipoNavegacion
): EstadoNavegacion {
  if (tipo === 'reemplaza') {
    return { actual: pagina, previa: estado.previa };
  }
  return { actual: pagina, previa: tipo === 'historial' ? null : estado.actual };
}

/** ¿Alguna ruta del camino activo pide sesión (roles requeridos o un guard de activación)? */
export function esRutaPrivada(raiz: ActivatedRouteSnapshot): boolean {
  for (let ruta: ActivatedRouteSnapshot | null = raiz; ruta; ruta = ruta.firstChild) {
    const roles = ruta.data?.['requiredRoles'];
    const config = ruta.routeConfig;
    if (
      (Array.isArray(roles) && roles.length > 0) ||
      (config?.canActivate?.length ?? 0) > 0 ||
      (config?.canActivateChild?.length ?? 0) > 0
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Lleva la cuenta de la página anterior dentro de la aplicación (con el Router, no con `document.referrer`) para el
 * «Volver» de las pantallas de acceso. Se arranca en `AppComponent`, antes de la primera navegación.
 */
@Injectable({ providedIn: 'root' })
export class NavegacionPreviaService {
  private readonly router = inject(Router);
  private estado: EstadoNavegacion = { actual: null, previa: null };
  private iniciado = false;

  iniciar(): void {
    if (this.iniciado) {
      return;
    }
    this.iniciado = true;
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => {
        // La navegación en curso sigue disponible mientras se emite su NavigationEnd.
        const navegacion = this.router.currentNavigation();
        const extras = navegacion?.extras;
        const tipo: TipoNavegacion =
          navegacion?.trigger === 'popstate'
            ? 'historial'
            : extras?.replaceUrl || extras?.skipLocationChange
              ? 'reemplaza'
              : 'empuja';
        const pagina = { url: e.urlAfterRedirects, privada: esRutaPrivada(this.router.routerState.snapshot.root) };
        this.estado = registrarNavegacion(this.estado, pagina, tipo);
      });
  }

  /** La página anterior dentro de la aplicación, si se sabe. */
  get anterior(): PaginaVisitada | null {
    return this.estado.previa;
  }

  /** ¿«Volver» debe ir atrás en el historial? Si no, al inicio. */
  vuelveAtras(): boolean {
    return volverAtras(this.estado.previa);
  }
}
