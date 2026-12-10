import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { DeportesPlataformaService, EscuelaConDeportes } from '../../../servicios/plataforma/deportes-plataforma.service';
import { AcentoEscuelaDirective } from '../../acento-escuela.directive';
import { BloqueErrorComponent } from '../../carga/bloque-error.component';
import { plural } from '../../formato/formato-es';
import { textoDeportesEscuela } from './escuelas-vista';

/**
 * Plataforma › Escuelas (boceto del catálogo común, estado 6): qué deportes imparte cada escuela y si sus grados están
 * al día con el catálogo. Solo la plataforma (`plataformaGuard`).
 */
@Component({
  selector: 'pn-escuelas-plataforma',
  standalone: true,
  imports: [RouterLink, AcentoEscuelaDirective, BloqueErrorComponent],
  templateUrl: './escuelas-plataforma.component.html',
  styleUrls: ['./escuelas-plataforma.component.scss'],
})
export class EscuelasPlataformaComponent implements OnInit {
  private readonly servicio = inject(DeportesPlataformaService);
  private readonly destroyRef = inject(DestroyRef);

  readonly escuelas = signal<EscuelaConDeportes[] | null>(null);
  readonly error = signal(false);
  readonly textoDeportes = textoDeportesEscuela;

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.error.set(false);
    this.escuelas.set(null);
    this.servicio
      .escuelas()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (lista) => this.escuelas.set(lista ?? []),
        error: () => this.error.set(true),
      });
  }

  contador(n: number): string {
    return plural(n, 'escuela', 'escuelas');
  }
}
