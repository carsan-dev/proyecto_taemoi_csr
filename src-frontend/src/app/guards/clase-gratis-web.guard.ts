import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { CatalogoService } from '../features/catalogo/catalogo.service';
import { catalogoEsLegadoTaemoi } from '../features/catalogo/legado-taemoi';

/**
 * Alumnos › Clases gratis: solo en escuelas cuya web ofrece la clase gratis con su asunción de responsabilidad. Hoy es
 * solo la web propia de Moiskimdo (`comportamientoLegadoTaemoi`); la web por plantilla no la tiene. Espera al catálogo
 * (los guards van antes que `catalogoResolver`) y, si no es esa escuela o el catálogo no se puede leer, redirige a la
 * portada como `sinLegadoTaemoiGuard`: falla cerrado. Si la plantilla llega a ofrecerla, esta condición pasa a leer
 * un dato de la escuela en vez del flag legado.
 */
export const claseGratisWebGuard: CanActivateFn = () => {
  const catalogo = inject(CatalogoService);
  const router = inject(Router);

  return catalogo.cargar().pipe(
    map((datos) => {
      if (catalogoEsLegadoTaemoi(datos)) {
        return true;
      }
      router.navigate(['/']);
      return false;
    }),
    catchError(() => {
      router.navigate(['/']);
      return of(false);
    })
  );
};
