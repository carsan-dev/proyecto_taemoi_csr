import { InjectionToken } from '@angular/core';

import { DeporteReto, retoDiarioSegunFecha } from '../logica/reto-diario';

/**
 * El reto de hoy de un alumno: su texto («Burpees: 2 series de 8») o `null` si no hay. Hoy siempre hay reto (también en
 * Pilates, que tiene su lista; sin lista, «5 min de movilidad suave»), pero la pantalla pinta «Hoy no hay reto.» si
 * llega a faltar (boceto fase3-bloque3, estado `sin-reto`).
 */
export type RetoDeHoy = (alumnoId: number, deportes: readonly DeporteReto[]) => string | null;

/**
 * Cómo se elige el reto de hoy. Por defecto, el de la app (`retoDiarioSegunFecha` con la hora de ahora y la lista de
 * Moiskimdo: el área nueva solo se ve con su sesión). Es un token para que los specs fijen el reto.
 */
export const RETO_DE_HOY = new InjectionToken<RetoDeHoy>('RETO_DE_HOY', {
  providedIn: 'root',
  factory: () => (alumnoId, deportes) => retoDiarioSegunFecha(new Date(), alumnoId, deportes, true),
});
