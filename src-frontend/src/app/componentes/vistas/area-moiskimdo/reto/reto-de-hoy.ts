import { InjectionToken } from '@angular/core';

import { DeporteReto, retoDiarioSegunFecha } from '../logica/reto-diario';

/**
 * El reto de hoy de un alumno: su texto («Burpees: 2 series de 8») o `null` si no hay. Hoy siempre hay reto (también en
 * Pilates, que tiene su lista; sin lista, «5 min de movilidad suave»), pero la pantalla pinta «Hoy no hay reto.» si
 * llega a faltar (boceto fase3-bloque3, estado `sin-reto`).
 */
export type RetoDeHoy = (alumnoId: number, deportes: readonly DeporteReto[], dia?: string) => string | null;

/**
 * Un instante del día del reto `dia` («2027-01-14»): las 12:00 UTC, que en Madrid (UTC+1 o UTC+2) caen en ese mismo
 * día. `retoDiarioSegunFecha` solo usa la fecha de Madrid (`claveFechaReto`), así que da el reto de ese día.
 */
function instanteDelDia(dia: string): Date {
  return new Date(`${dia}T12:00:00Z`);
}

/**
 * Cómo se elige el reto de hoy. Por defecto, el de la app (`retoDiarioSegunFecha` con la lista de Moiskimdo: el área
 * nueva solo se ve con su sesión) para `dia` (`AreaService.hoy()`, que cambia a medianoche) o, sin él, para la hora de
 * ahora. Es un token para que los specs fijen el reto.
 */
export const RETO_DE_HOY = new InjectionToken<RetoDeHoy>('RETO_DE_HOY', {
  providedIn: 'root',
  factory: () => (alumnoId, deportes, dia) =>
    retoDiarioSegunFecha(dia ? instanteDelDia(dia) : new Date(), alumnoId, deportes, true),
});
