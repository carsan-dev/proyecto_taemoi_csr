import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { EscaparateGruposService } from '../../escaparate-grupos/escaparate-grupos.service';
import { FilaGrupo, HorarioFila, horariosPorFila } from '../../escaparate-grupos/horarios-grupos';
import { ClaseEscaparate } from '../../escaparate-reserva.service';
import {
  DatosVale,
  RUTA_MAKI_VALE,
  TEXTO_NOTA_VALE,
  formatearFechaVale,
  formatearPieVale,
  horarioVale,
  nombreClaseVale,
} from '../vale-clase-gratis';
import { GeneradorValeService } from './generador-vale.service';

/** Número y hora de la aceptación de responsabilidad que devuelve el servidor. */
export interface AceptacionVale {
  numero: number;
  fecha: Date;
}

/**
 * El vale «por una clase gratis» que aparece al pedir la clase de prueba, con su botón «Descargar vale» (PNG). Para un
 * menor lleva «Reserva» (quien reserva) y «Participante» (su hijo o hija); con número de aceptación, el pie
 * «Responsabilidad aceptada por …». Los nombres solo viven aquí, en memoria: no se guardan ni se registran en ningún sitio. El horario sale de los turnos que ya
 * carga la home (`EscaparateGruposService` los comparte); si no hay o no llegan, el vale remite a la web.
 */
@Component({
  selector: 'app-escaparate-vale',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-vale.component.html',
  styleUrl: './escaparate-vale.component.scss',
})
export class EscaparateValeComponent {
  private readonly generador = inject(GeneradorValeService);
  private readonly grupos = inject(EscaparateGruposService);

  readonly nombre = input.required<string>();
  /** El hijo o hija que viene a probar; `null` si la clase es para quien reserva. */
  readonly participante = input<string | null>(null);
  readonly clase = input.required<ClaseEscaparate>();
  /** «Pedido el». */
  readonly fecha = input.required<Date>();
  /** Sin ella (el servidor no dio número) el vale va sin pie. */
  readonly aceptacion = input<AceptacionVale | null>(null);

  protected readonly rutaMaki = RUTA_MAKI_VALE;
  protected readonly nota = TEXTO_NOTA_VALE;

  private readonly horarios = signal<Record<FilaGrupo, HorarioFila | null> | null>(null);

  protected readonly datos = computed<DatosVale>(() => {
    const aceptacion = this.aceptacion();
    return {
      nombre: this.nombre(),
      participante: this.participante() || null,
      clase: nombreClaseVale(this.clase()),
      horario: horarioVale(this.clase(), this.horarios()),
      fecha: formatearFechaVale(this.fecha()),
      pie: aceptacion ? formatearPieVale(this.nombre(), aceptacion.numero, aceptacion.fecha) : null,
    };
  });

  protected readonly creando = signal(false);
  protected readonly fallo = signal(false);

  constructor() {
    this.grupos
      .turnos()
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe({
        next: (turnos) => this.horarios.set(horariosPorFila(Array.isArray(turnos) ? turnos : [])),
        // Sin horario el vale sigue valiendo: remite a la web.
        error: () => this.horarios.set(null),
      });
  }

  async descargar(): Promise<void> {
    if (this.creando()) {
      return;
    }
    this.creando.set(true);
    this.fallo.set(false);
    try {
      await this.generador.descargar(this.datos());
    } catch {
      this.fallo.set(true);
    } finally {
      this.creando.set(false);
    }
  }
}
