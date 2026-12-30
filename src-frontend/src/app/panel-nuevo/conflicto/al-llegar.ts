import { NavigationCancel, NavigationEnd, NavigationError, Router } from '@angular/router';
import { filter, take } from 'rxjs/operators';

/**
 * Hace `accion` ya, o al acabar la navegación en marcha. Al cambiar de pantalla se quitan los avisos de error de la
 * anterior: uno que se da mientras se sale tiene que esperar a haber llegado.
 */
export function alLlegar(router: Router, accion: () => void): void {
  if (!router.currentNavigation()) {
    accion();
    return;
  }
  router.events
    .pipe(
      filter((e) => e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError),
      take(1)
    )
    .subscribe(() => accion());
}
