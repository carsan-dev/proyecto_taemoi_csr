import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { EndpointsService } from '../../../../servicios/endpoints/endpoints.service';
import { CORREO_ESCUELA, DIRECCION, MAPA_ESCUELA, NOMBRE_ESCUELA, TELEFONOS } from '../contacto/datos-contacto';
import { ClaveDeporte, Deporte, deporte } from '../deportes/deportes';
import { IconoDeporteComponent } from '../deportes/icono-deporte.component';
import { DISCIPLINAS, ORDEN_DISCIPLINAS } from '../disciplina/disciplinas';
import { conHorarioFijo } from '../escaparate-grupos/horarios-grupos';
import { TurnoApi, TurnoHorario, prepararTurnos } from '../horarios/turnos-horario';
import { EnlaceCierre } from '../interior/escaparate-cierre.component';
import { EscaparateHojaComponent } from '../interior/escaparate-hoja.component';
import { EscaparateInteriorComponent } from '../interior/escaparate-interior.component';
import { precioTexto, tarifaDe } from '../tarifas/tarifas';
import { calcular, lineaHoras } from './horario-localidad';
import { LOCALIDADES, Localidad, TextoPagina, esClaveLocalidad } from './localidades';
import { TrozoTexto } from './preguntas-localidades';

/** Clave de `data` de la ruta con la localidad de la página. */
export const DATO_LOCALIDAD = 'localidad';

/** Una banda de «Qué clases hay»: una por disciplina, con su identidad. */
interface ClaseLocalidad {
  readonly ruta: string;
  readonly deporte: Deporte;
  readonly claves: readonly ClaveDeporte[];
  readonly edades: string;
  readonly precio: string;
  readonly texto: string;
}

/**
 * Página de localidad de la web de Moiskimdo (fase 2 del rediseño, boceto «fase2-bloque2»): una sola plantilla para
 * `/aljarafe` y `/sevilla`, que la ruta elige con `data.localidad`. Textos en `localidades.ts` y
 * `preguntas-localidades.ts`; días y horas de `/api/turnos/dto` (como Horarios, sin competición); precios de
 * `tarifas/tarifas.ts`. Las frases que dependen del horario se calculan con los turnos y, sin ellos, no se pintan.
 */
@Component({
  selector: 'app-escaparate-localidad',
  standalone: true,
  imports: [NgTemplateOutlet, RouterLink, EscaparateInteriorComponent, EscaparateHojaComponent, IconoDeporteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-localidad.component.html',
  styleUrl: './escaparate-localidad.component.scss',
})
export class EscaparateLocalidadComponent {
  private readonly endpoints = inject(EndpointsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly l: Localidad;
  readonly nombreEscuela = NOMBRE_ESCUELA;
  readonly direccion = DIRECCION;
  readonly mapa = MAPA_ESCUELA;
  readonly telefonos = TELEFONOS;
  readonly correo = CORREO_ESCUELA;

  readonly enlacesCierre: readonly EnlaceCierre[] = [
    { texto: 'Ver horarios →', ruta: '/horarios' },
    { texto: 'Ver tarifas →', ruta: '/tarifas' },
    { texto: 'Contactar →', ruta: '/contacto' },
  ];

  // Todas las clases de la escuela, Acondicionamiento físico incluido (el último), como en la home y en Horarios.
  readonly clases: readonly ClaseLocalidad[] = ORDEN_DISCIPLINAS.map((c) => {
    const d = DISCIPLINAS[c];
    return {
      ruta: d.ruta,
      deporte: deporte(d.principal),
      claves: d.filas,
      edades: d.filas.map((f) => deporte(f).edad).join(' · '),
      precio: precioTexto(tarifaDe(d.filas[0])),
      texto: d.filas.map((f) => d.lineas[f] ?? '').join(' '),
    };
  });

  readonly estado = signal<'cargando' | 'listo' | 'error'>('cargando');
  private readonly turnos = signal<TurnoHorario[] | null>(null);
  /**
   * Los turnos de las bandas: con el horario fijo de Acondicionamiento físico mientras su grupo no esté en la base
   * (como en Horarios y en su página). Las frases calculadas siguen con los turnos del API: sus textos hablan de las
   * otras clases.
   */
  private readonly turnosBandas = signal<TurnoHorario[] | null>(null);

  /** La línea de horas de cada banda; vacía si la clase no tiene turnos publicados. */
  readonly horas = computed(() => {
    const turnos = this.turnosBandas() ?? [];
    return this.clases.map((c) => lineaHoras(turnos, c.claves));
  });

  readonly razones = computed(() => this.resolverLista(this.l.zona.razones));
  readonly pasos = computed(() => this.resolverLista(this.l.zona.pasos));
  readonly nota = computed(() => this.resolver(this.l.zona.nota.texto));

  constructor() {
    const clave = inject(ActivatedRoute).snapshot.data[DATO_LOCALIDAD];
    this.l = LOCALIDADES[esClaveLocalidad(clave) ? clave : 'aljarafe'];
    this.cargar();
  }

  private cargar(): void {
    // Como Horarios: frescos y sin el diálogo de error del interceptor (el fallo se pinta en cada banda).
    this.endpoints
      .obtenerTurnosDTO(true, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (turnos: TurnoApi[]) => {
          const delApi = Array.isArray(turnos) ? turnos : [];
          this.turnos.set(prepararTurnos(delApi, 0));
          this.turnosBandas.set(prepararTurnos(conHorarioFijo(delApi), 0));
          this.estado.set('listo');
        },
        error: () => this.estado.set('error'),
      });
  }

  /**
   * Un texto con sus trozos calculados ya resueltos con los turnos. `null` si falta alguno obligatorio (cargando,
   * error o sin turnos): entonces la frase no se pinta. Los opcionales, sin datos, se quedan vacíos.
   */
  private resolver(texto: TextoPagina): TrozoTexto[] | null {
    const turnos = this.turnos();
    const listo: TrozoTexto[] = [];
    for (const trozo of texto) {
      if (typeof trozo === 'string' || 'texto' in trozo) {
        listo.push(trozo);
        continue;
      }
      const valor = turnos ? calcular(trozo.calculo, turnos) : null;
      if (valor === null && !trozo.opcional) return null;
      if (valor) listo.push(valor);
    }
    return listo;
  }

  private resolverLista(textos: readonly TextoPagina[] | undefined): TrozoTexto[][] {
    return (textos ?? []).map((t) => this.resolver(t)).filter((t): t is TrozoTexto[] => t !== null);
  }
}
