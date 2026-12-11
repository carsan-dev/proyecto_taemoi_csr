import { Component, DestroyRef, ElementRef, Injector, OnInit, afterNextRender, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';

import { DeportesPlataformaService } from '../../../servicios/plataforma/deportes-plataforma.service';
import { AccesoEscuela, PlataformaService } from '../../../servicios/plataforma/plataforma.service';
import { AcentoEscuelaDirective } from '../../acento-escuela.directive';
import { AvisosService } from '../../avisos/avisos.service';
import { BloqueErrorComponent } from '../../carga/bloque-error.component';
import { ConfirmacionService } from '../../dialogo/confirmacion.service';
import { plural } from '../../formato/formato-es';
import { SelectorEscuelaService } from '../../selector-escuela/selector-escuela.service';
import { FilaEscuela, TEXTOS_ACCESO, escuelaParaEntrar, filasEscuelas, textoDeportesEscuela } from './escuelas-vista';

/**
 * Plataforma › Escuelas (boceto del catálogo común, estado 6, y boceto `fase4-darme-acceso`): qué deportes imparte cada
 * escuela, si sus grados están al día con el catálogo y si la cuenta de plataforma es propietaria («Darme acceso»).
 * Solo la plataforma (`plataformaGuard`).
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
  private readonly plataforma = inject(PlataformaService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly avisos = inject(AvisosService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  /** Un «Darme acceso» abierto (diálogo o petición en vuelo): un segundo clic no hace nada. */
  private dandoAcceso = false;

  readonly escuelas = signal<FilaEscuela[] | null>(null);
  readonly error = signal(false);
  readonly textoDeportes = textoDeportesEscuela;

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.error.set(false);
    this.escuelas.set(null);
    forkJoin([this.servicio.escuelas(), this.plataforma.escuelas()])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ([deportes, escuelas]) => this.escuelas.set(filasEscuelas(deportes ?? [], escuelas ?? [])),
        error: () => this.error.set(true),
      });
  }

  contador(n: number): string {
    return plural(n, 'escuela', 'escuelas');
  }

  /**
   * Confirmación normal (no de peligro) con el botón ocupado mientras dura el `POST`. Bien: la fila pasa a «Eres
   * propietario» sin recargar, el foco va a ese texto y sale el aviso con «Entrar en la escuela». Mal: aviso de error y
   * el foco vuelve al botón (lo devuelve `ConfirmacionService`).
   */
  async darmeAcceso(escuela: FilaEscuela): Promise<void> {
    if (this.dandoAcceso || escuela.soyPropietario) {
      return;
    }
    this.dandoAcceso = true;
    try {
      const resultado = await this.confirmacion.confirmar<AccesoEscuela>({
        titulo: TEXTOS_ACCESO.titulo(escuela.nombre),
        mensaje: TEXTOS_ACCESO.mensaje,
        bloques: [{ tipo: 'parrafo', partes: [TEXTOS_ACCESO.explicacion] }],
        accion: TEXTOS_ACCESO.accion,
        accionOcupada: TEXTOS_ACCESO.ocupada,
        cancelar: 'Cancelar',
        nombre: 'darme-acceso',
        ejecutar: () => this.plataforma.darmeAcceso(escuela.organizacionId),
      });
      if (!resultado.confirmado) {
        return;
      }
      if (resultado.error !== undefined) {
        this.avisos.error(TEXTOS_ACCESO.fallo);
        return;
      }
      this.escuelas.update((lista) =>
        lista?.map((e) => (e.organizacionId === escuela.organizacionId ? { ...e, soyPropietario: true } : e)) ?? lista
      );
      this.enfocarPropietario(escuela.organizacionId);
      this.refrescarSelector();
      this.avisos.exito(TEXTOS_ACCESO.hecho(escuela.nombre), {
        texto: TEXTOS_ACCESO.entrar,
        alPulsar: () => this.entrar(escuela),
      });
    } finally {
      this.dandoAcceso = false;
    }
  }

  /**
   * La cuenta ya tiene una escuela más: se recarga la lista del selector de la cabecera. Si falla, el acceso ya está
   * dado y el aviso sale igual (la cabecera se pondrá al día en la próxima carga).
   */
  private refrescarSelector(): void {
    this.injector.get(SelectorEscuelaService).recargarOrganizaciones().subscribe({ error: () => undefined });
  }

  /** El mismo cambio que el selector de escuela de la cabecera: sale de la pantalla, cambia la sesión y recarga. */
  private entrar(escuela: FilaEscuela): void {
    // Se pide al pulsar: crear el selector al abrir la pantalla arrancaría la comprobación de sesión sin necesidad.
    this.injector.get(SelectorEscuelaService).cambiar(escuelaParaEntrar(escuela)).subscribe({
      error: () => this.avisos.error(TEXTOS_ACCESO.falloCambio),
    });
  }

  /** El botón ya no existe: el foco va a «Eres propietario» de la misma fila, no se pierde en el `body`. */
  private enfocarPropietario(organizacionId: number): void {
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLElement>(`[data-escuela="${organizacionId}"] .esc-fila__propietario`)
          ?.focus(),
      { injector: this.injector }
    );
  }
}
