import { DOCUMENT } from '@angular/common';
import { inject } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { Observable, catchError, map, of, switchMap, take, timeout } from 'rxjs';

import { CatalogoService } from '../features/catalogo/catalogo.service';
import { catalogoEsLegadoTaemoi } from '../features/catalogo/legado-taemoi';
import { AuthenticationService } from '../servicios/authentication/authentication.service';
import { hayMetaWebPlantilla } from './web-plantilla.guard';

/** Lo más que espera el guard al catálogo o a los alumnos antes de quedarse con el área clásica. */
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
 * «Ver como familia» del panel (`/userpage?alumnoId=` con gestión) no tiene boceto en el área nueva: si el alumno no
 * es de los de la cuenta, sigue en la clásica. Con un hijo propio (el selector del área también escribe `alumnoId`) se
 * queda en la nueva. Sin sesión da igual lo que diga: las dos rutas llevan `roleGuard`, que manda al login.
 *
 * Vive fuera de `area-moiskimdo/`: `app.routes.ts` lo importa de forma estática y no debe arrastrar nada del chunk.
 */
export const areaClasicaGuard: CanMatchFn = () => {
  if (hayMetaWebPlantilla(inject(DOCUMENT))) {
    return true;
  }
  const catalogo = inject(CatalogoService);
  const auth = inject(AuthenticationService);
  const navegacion = inject(Router).currentNavigation();
  const alumnoId = (navegacion?.extractedUrl ?? navegacion?.initialUrl)?.queryParamMap.get('alumnoId') ?? null;

  const segunCatalogo = (): Observable<boolean> =>
    catalogo.cargar().pipe(
      take(1),
      map((datos) => !catalogoEsLegadoTaemoi(datos))
    );

  const decision$: Observable<boolean> =
    alumnoId === null
      ? segunCatalogo()
      : auth.resolverRolesDisponibles().pipe(
          take(1),
          switchMap((roles) =>
            !auth.tieneAccesoAdmin(roles)
              ? segunCatalogo()
              : auth.obtenerTodosLosAlumnos().pipe(
                  take(1),
                  switchMap((propios) => {
                    const esPropio = (Array.isArray(propios) ? propios : []).some((a) => String(a?.id) === alumnoId);
                    return esPropio ? segunCatalogo() : of(true);
                  })
                )
          )
        );

  return decision$.pipe(
    timeout({ first: ESPERA_MAXIMA_AREA_CLASICA_MS }),
    catchError(() => of(true))
  );
};
