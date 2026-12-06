import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { CanActivateChildFn, CanActivateFn, CanMatchFn, Router } from '@angular/router';
import { Observable, catchError, isObservable, map, of, shareReplay, take, timeout } from 'rxjs';

import { Catalogo } from '../features/catalogo/catalogo.models';
import { CatalogoService } from '../features/catalogo/catalogo.service';
import { catalogoEsLegadoTaemoi } from '../features/catalogo/legado-taemoi';
import { hayMetaWebPlantilla } from './web-plantilla.guard';

/** Lo más que espera el guard al catálogo antes de quedarse con el área clásica. */
export const ESPERA_MAXIMA_AREA_CLASICA_MS = 10000;

/**
 * La última decisión del guard, compartida para que la espera máxima sea UNA por navegación y por petición en curso, y
 * no una por cada ruta que evalúa el guard (en `/userpage/clases` lo miran la clásica `userpage`, el cierre y, tras su
 * redirección, otra vez `userpage`): con el catálogo colgado serían 10 s por evaluación.
 *
 * - Misma navegación (`Router.currentNavigation().id`): la misma decisión, aunque el catálogo llegue a mitad. Así la
 *   clásica y el cierre nunca deciden distinto dentro de una navegación.
 * - Misma petición del catálogo aún en curso (`CatalogoService.cargar()` devuelve el mismo observable mientras dura):
 *   la misma decisión, también en la navegación siguiente; si ya agotó la espera, sin volver a esperar.
 * - En cualquier otro caso se vuelve a decidir: con el catálogo ya cargado `cargar()` devuelve uno nuevo cada vez, y al
 *   cambiar de sesión o de escuela `CatalogoService` descarta la petición anterior, así que nunca pasa una decisión de
 *   una escuela o una sesión a otra.
 */
@Injectable({ providedIn: 'root' })
export class DecisionAreaClasica {
  private ultima: {
    readonly navegacion: number | null;
    readonly fuente: Observable<Catalogo>;
    readonly decision: Observable<boolean>;
  } | null = null;

  decidir(catalogo: CatalogoService, navegacion: number | null): Observable<boolean> {
    const ultima = this.ultima;
    if (ultima && navegacion !== null && ultima.navegacion === navegacion) {
      return ultima.decision;
    }
    const fuente = catalogo.cargar();
    if (ultima && ultima.fuente === fuente) {
      this.ultima = { ...ultima, navegacion };
      return ultima.decision;
    }
    const decision = fuente.pipe(
      take(1),
      map((datos) => !catalogoEsLegadoTaemoi(datos)),
      timeout({ first: ESPERA_MAXIMA_AREA_CLASICA_MS }),
      catchError(() => of(true)),
      shareReplay(1)
    );
    this.ultima = { navegacion, fuente, decision };
    return decision;
  }
}

/** `true` (área clásica) o la decisión pendiente del catálogo. Se llama en un contexto de inyección. */
function decidirAreaClasica(): true | Observable<boolean> {
  if (hayMetaWebPlantilla(inject(DOCUMENT))) {
    return true;
  }
  const navegacion = inject(Router).currentNavigation()?.id ?? null;
  return inject(DecisionAreaClasica).decidir(inject(CatalogoService), navegacion);
}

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
 * La decisión se comparte dentro de una navegación y mientras dura la petición del catálogo (`DecisionAreaClasica`).
 *
 * Vive fuera de `area-moiskimdo/`: `app.routes.ts` lo importa de forma estática y no debe arrastrar nada del chunk.
 */
export const areaClasicaGuard: CanMatchFn = () => decidirAreaClasica();

/**
 * Defensa en profundidad del área nueva (`canActivate` y `canActivateChild` de su ruta padre; el segundo, para que
 * también actúe al cambiar de pestaña sin salir del marco, donde el `canActivate` del padre no vuelve a correr): si `areaClasicaGuard` decide «área clásica»,
 * no se pinta el área nueva, se vuelve a `/userpage` con la consulta y el fragmento. Normalmente no actúa (las rutas
 * clásicas y el cierre ya casan antes); está por si una URL rara se cuela por un hueco del emparejado. Sin bucles: con
 * «área clásica», `/userpage` casa antes con la ruta clásica y no llega aquí; en la misma navegación la decisión es la
 * misma que la del `canMatch`.
 */
export const areaNuevaGuard: CanActivateFn & CanActivateChildFn = (ruta) => {
  const router = inject(Router);
  const aLaClasica = () =>
    router.createUrlTree(['/userpage'], { queryParams: ruta.queryParams, fragment: ruta.fragment ?? undefined });
  const decision = decidirAreaClasica();
  if (!isObservable(decision)) {
    return aLaClasica();
  }
  return decision.pipe(map((esClasica) => (esClasica ? aLaClasica() : true)));
};
