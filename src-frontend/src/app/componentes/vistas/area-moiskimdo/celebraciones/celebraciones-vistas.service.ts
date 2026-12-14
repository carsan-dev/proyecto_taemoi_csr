import { Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AuthenticationService } from '../../../../servicios/authentication/authentication.service';
import { TipoCelebracion } from './celebraciones';

/**
 * Las celebraciones que ya han salido en esta sesión, en memoria (nunca en `localStorage`): aunque falle el aviso a la
 * API, no se repiten al volver a Inicio ni al salir del área y entrar otra vez. También las que han fallado al salir.
 * Al cerrar sesión se olvidan.
 */
@Injectable({ providedIn: 'root' })
export class CelebracionesVistasService {
  private readonly vistas = signal<ReadonlySet<string>>(new Set());

  constructor() {
    inject(AuthenticationService)
      .usuarioLogueadoCambio.pipe(takeUntilDestroyed())
      .subscribe((logueado) => {
        if (!logueado) this.vaciar();
      });
  }

  /** Se puede leer en un `computed`. */
  vista(alumnoId: number, tipo: TipoCelebracion, clave: number): boolean {
    return this.vistas().has(`${alumnoId}:${tipo}:${clave}`);
  }

  anotar(alumnoId: number, tipo: TipoCelebracion, clave: number): void {
    this.vistas.update((v) => new Set(v).add(`${alumnoId}:${tipo}:${clave}`));
  }

  vaciar(): void {
    if (this.vistas().size) this.vistas.set(new Set());
  }
}
