import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { DeporteResumen, DeportesPlataformaService } from '../../../servicios/plataforma/deportes-plataforma.service';
import { AcentoEscuelaDirective } from '../../acento-escuela.directive';
import { BloqueErrorComponent } from '../../carga/bloque-error.component';
import { plural } from '../../formato/formato-es';
import { listaConY } from './ficha-deporte-vista';

/**
 * Plataforma › Deportes (boceto del catálogo común, estado 2): el catálogo común, cada deporte con sus grados y las
 * escuelas que lo imparten; «Nuevo deporte» abre la ficha vacía. Solo la plataforma (`plataformaGuard`).
 */
@Component({
  selector: 'pn-deportes-plataforma',
  standalone: true,
  imports: [RouterLink, AcentoEscuelaDirective, BloqueErrorComponent],
  templateUrl: './deportes-plataforma.component.html',
  styleUrls: ['./deportes-plataforma.component.scss'],
})
export class DeportesPlataformaComponent implements OnInit {
  private readonly servicio = inject(DeportesPlataformaService);
  private readonly destroyRef = inject(DestroyRef);

  readonly deportes = signal<DeporteResumen[] | null>(null);
  readonly error = signal(false);

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.error.set(false);
    this.deportes.set(null);
    this.servicio
      .deportes()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (lista) => this.deportes.set(lista ?? []),
        error: () => this.error.set(true),
      });
  }

  contador(n: number): string {
    return plural(n, 'deporte', 'deportes');
  }

  textoGrados(d: DeporteResumen): string {
    return d.tieneGrados ? plural(d.grados, 'grado', 'grados') : 'Sin grados';
  }

  textoEscuelas(d: DeporteResumen): string {
    return d.escuelas.length ? plural(d.escuelas.length, 'escuela', 'escuelas') : 'Ninguna escuela';
  }

  nombresEscuelas(d: DeporteResumen): string {
    return listaConY(d.escuelas.map((e) => e.nombre));
  }
}
