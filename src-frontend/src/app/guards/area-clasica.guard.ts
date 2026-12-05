import { DOCUMENT } from '@angular/common';
import { inject } from '@angular/core';
import { CanMatchFn } from '@angular/router';
import { catchError, map, of, take, timeout } from 'rxjs';

import { CatalogoService } from '../features/catalogo/catalogo.service';
import { catalogoEsLegadoTaemoi } from '../features/catalogo/legado-taemoi';
import { hayMetaWebPlantilla } from './web-plantilla.guard';

/** Lo más que espera el guard al catálogo antes de quedarse con el área clásica. */
export const ESPERA_MAXIMA_AREA_CLASICA_MS = 10000;

/**
 * ¿Área de usuario clásica (`vista-principal-user`) o la nueva de Moiskimdo (`area-moiskimdo/`)? Va como `canMatch` en
 * las rutas de hoy (`/userpage` y `/userpage/turnos`), que están ANTES que las nuevas: `true` las deja casar (área
 * clásica); `false` deja pasar a las nuevas, que no llevan `canMatch` para que el skeleton deduzca en la carga directa
 * que no lleva cabecera ni pie globales (`rutaSinMarcoGlobal` ignora las rutas con `canMatch`).
 *
 * Área nueva ⇔ sin la meta de la web por plantilla Y sesión de Moiskimdo (`comportamientoLegadoTaemoi`). El área
 * nueva lleva el escudo, la dirección y el teléfono de Moiskimdo: nadie de otra escuela debe verla nunca. Por eso,
 * ante cualquier duda (catálogo con error o sin respuesta), área clásica, que es la de siempre.
 *
 * «Ver como familia» del panel (`/userpage?alumnoId=` con gestión) también sigue esta regla: en Moiskimdo abre el área
 * nueva en vista previa, fijada a ese alumno (decisión del propietario del 05/12/2026; la decide `AreaService`). Sin
 * sesión da igual lo que diga: las dos rutas llevan `roleGuard`, que manda al login.
 *
 * Vive fuera de `area-moiskimdo/`: `app.routes.ts` lo importa de forma estática y no debe arrastrar nada del chunk.
 */
export const areaClasicaGuard: CanMatchFn = () => {
  if (hayMetaWebPlantilla(inject(DOCUMENT))) {
    return true;
  }
  return inject(CatalogoService)
    .cargar()
    .pipe(
      take(1),
      map((datos) => !catalogoEsLegadoTaemoi(datos)),
      timeout({ first: ESPERA_MAXIMA_AREA_CLASICA_MS }),
      catchError(() => of(true))
    );
};
