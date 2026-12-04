import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';

import { ClaseEscaparate } from '../../escaparate-reserva.service';
import { DatosVale, RUTA_MAKI_VALE, TEXTO_NOTA_VALE, formatearFechaVale, nombreClaseVale } from '../vale-clase-gratis';
import { GeneradorValeService } from './generador-vale.service';

/**
 * El vale «por una clase gratis» que aparece al pedir la clase de prueba, con su botón «Descargar vale» (PNG). El
 * nombre solo vive aquí, en memoria: no se guarda ni se registra en ningún sitio.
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

  readonly nombre = input.required<string>();
  readonly clase = input.required<ClaseEscaparate>();
  readonly fecha = input.required<Date>();

  protected readonly rutaMaki = RUTA_MAKI_VALE;
  protected readonly nota = TEXTO_NOTA_VALE;

  protected readonly datos = computed<DatosVale>(() => ({
    nombre: this.nombre(),
    clase: nombreClaseVale(this.clase()),
    fecha: formatearFechaVale(this.fecha()),
  }));

  protected readonly creando = signal(false);
  protected readonly fallo = signal(false);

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
