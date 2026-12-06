import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { EscaparateGruposService } from './escaparate-grupos.service';
import { FilaGrupo, HorarioFila, horariosPorFila } from './horarios-grupos';
import { precioTexto, tarifaDe } from '../tarifas/tarifas';

interface FilaPlantilla {
  clave: FilaGrupo;
  nombre: string;
  detalle: string;
  precio: string;
}

/**
 * «¿Qué grupo te encaja?»: seis filas con los días y horas reales de `/api/turnos/dto`. Mientras carga deja el hueco
 * vacío; sin turnos asignados o con error de red muestra «Consulta el horario» (enlace a `/horarios`).
 */
@Component({
  selector: 'app-escaparate-grupos',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-grupos.component.html',
  styleUrl: './escaparate-grupos.component.scss',
})
export class EscaparateGruposComponent {
  private readonly servicio = inject(EscaparateGruposService);
  private readonly destruir = inject(DestroyRef);

  readonly filas: FilaPlantilla[] = [
    { clave: 'tkd-inf', nombre: 'Taekwondo infantil', detalle: '4 a 12 años', precio: 'desde 30 €/mes' },
    { clave: 'tkd', nombre: 'Taekwondo', detalle: 'desde 13 años', precio: 'desde 32 €/mes' },
    { clave: 'kick', nombre: 'Kickboxing Light', detalle: 'desde 12 años', precio: '32 €/mes' },
    { clave: 'pilates', nombre: 'Pilates Balance', detalle: 'personas adultas', precio: 'desde 30 €/mes' },
    { clave: 'dpf', nombre: 'Defensa personal femenina', detalle: 'adultas', precio: '25 €/mes' },
    // Sin grupo en la base, su horario fijo llega por `horariosPorFila`; el precio, de `tarifas.ts`.
    {
      clave: 'acondicionamiento',
      nombre: 'Acondicionamiento físico',
      detalle: 'todas las edades',
      precio: precioTexto(tarifaDe('acondicionamiento')),
    },
  ];

  /** `cargando` hasta que responde la API; `listo` con los horarios (o vacíos); `error` si falla la red. */
  readonly estado = signal<'cargando' | 'listo' | 'error'>('cargando');
  private readonly horarios = signal<Record<FilaGrupo, HorarioFila | null> | null>(null);

  constructor() {
    this.servicio
      .turnos()
      .pipe(takeUntilDestroyed(this.destruir))
      .subscribe({
        next: (turnos) => {
          this.horarios.set(horariosPorFila(Array.isArray(turnos) ? turnos : []));
          this.estado.set('listo');
        },
        error: () => this.estado.set('error'),
      });
  }

  horario(clave: FilaGrupo): HorarioFila | null {
    return this.horarios()?.[clave] ?? null;
  }
}
