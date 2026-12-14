import { InjectionToken } from '@angular/core';

import type { DirectorCelebraciones } from './director';

/** Trae la puesta en escena en su propio fichero, solo cuando hay algo que celebrar. */
export const CARGAR_DIRECTOR = new InjectionToken<() => Promise<new () => DirectorCelebraciones>>('CARGAR_DIRECTOR', {
  providedIn: 'root',
  factory: () => () => import('./director').then((m) => m.DirectorCelebraciones),
});
