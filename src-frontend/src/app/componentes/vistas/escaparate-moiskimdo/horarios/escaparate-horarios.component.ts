import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  viewChild,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription, catchError, forkJoin, of } from 'rxjs';

import { disciplinaDeEtiquetaHorario } from '../../../../features/catalogo/legado-taemoi';
import { EndpointsService } from '../../../../servicios/endpoints/endpoints.service';
import { ClaveDeporte, DEPORTES, Deporte, IconoDeporte, deporte } from '../deportes/deportes';
import { IconoDeporteComponent } from '../deportes/icono-deporte.component';
import { TELEFONOS } from '../contacto/datos-contacto';
import { EscaparateHojaComponent } from '../interior/escaparate-hoja.component';
import { EnlaceCierre } from '../interior/escaparate-cierre.component';
import { EscaparateInteriorComponent } from '../interior/escaparate-interior.component';
import { PARAMETRO_CLASE } from '../escaparate-reserva.service';
import { FRAGMENTO_RESERVA, RUTA_RESERVA } from '../interior/escaparate-reserva-interior.service';
import { conHorarioFijo } from '../escaparate-grupos/horarios-grupos';
import { FundidoCruzado } from './fundido-cruzado';
import {
  FiltroQuien,
  GrupoHorario,
  PARAMETRO_DEPORTE,
  TurnoApi,
  TurnoHorario,
  agruparPorGrupo,
  deporteDelTurno,
  deporteParaQuien,
  deportesDeParametro,
  diasDeLaSemana,
  filasPorHora,
  prepararTurnos,
  repetido,
} from './turnos-horario';

/** Límite común de alumnos por turno si `/api/turnos/limite` no responde (el mismo de la página de siempre). */
export const LIMITE_POR_DEFECTO = 36;

/** «Ver todos» (boceto «fase2-movimiento», pieza 4): aparece con un fundido de 140 ms y se va en 100 ms. */
export const MS_QUITAR_ENTRA = 140;
export const MS_QUITAR_SALE = 100;

const reducido = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export type VistaHorario = 'clase' | 'dia';

/** Línea bajo los días de un grupo, para deportes que no piden los dos días (boceto «fase2-acondicionamiento»). */
const NOTA_GRUPO: Readonly<Partial<Record<ClaveDeporte, string>>> = {
  acondicionamiento: 'Puedes venir un día o los dos',
};

/** Deportes que se apuntan por teléfono: sin preinscripción online ni, por tanto, lista de espera. */
const SIN_PREINSCRIPCION_ONLINE: ReadonlySet<ClaveDeporte> = new Set<ClaveDeporte>(['acondicionamiento']);

interface BloqueDeporte {
  readonly deporte: Deporte;
  /** Una fila por grupo (vista «Por clase»). */
  readonly grupos: GrupoHorario[];
  readonly visible: boolean;
  /** La edad del deporte, si todos sus grupos la confirman con su rango (ver `TurnoHorario.edadClara`). */
  readonly edad: string | null;
  /**
   * «Pide tu clase gratis →» del bloque: la reserva de la home con la clase ya elegida. Taekwondo sin edad confirmada
   * va sin clase (hay dos de taekwondo y no se sabe cuál es), como en su página.
   */
  readonly paramsReserva: Record<string, string> | null;
}

interface ColumnaDia {
  readonly dia: string;
  readonly indice: number;
  readonly turnos: { turno: TurnoHorario; fila: number; atenuada: boolean }[];
}

/**
 * Página de horarios de la web de Moiskimdo (fase 2 del rediseño, boceto «fase2-bloque1»). Turnos reales de
 * `/api/turnos/dto` (sin competición), filtrables por «¿Quién viene?» y por deporte, en dos vistas: por clase y por día.
 */
@Component({
  selector: 'app-escaparate-horarios',
  standalone: true,
  imports: [NgTemplateOutlet, RouterLink, EscaparateInteriorComponent, EscaparateHojaComponent, IconoDeporteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-horarios.component.html',
  styleUrl: './escaparate-horarios.component.scss',
})
export class EscaparateHorariosComponent {
  private readonly endpoints = inject(EndpointsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private carga?: Subscription;
  private readonly resultado = viewChild<ElementRef<HTMLElement>>('resultado');
  private readonly botonQuitar = viewChild<ElementRef<HTMLButtonElement>>('quitar');
  private readonly cruce = new FundidoCruzado();
  private animQuitar?: Animation;
  private quitarSaliendo = false;

  readonly telefono = TELEFONOS[0];
  readonly rutaReserva = RUTA_RESERVA;
  readonly fragmentoReserva = FRAGMENTO_RESERVA;
  readonly enlacesCierre: readonly EnlaceCierre[] = [
    { texto: 'Ver tarifas →', ruta: '/tarifas' },
    { texto: 'Contactar →', ruta: '/contacto' },
  ];

  readonly estado = signal<'cargando' | 'listo' | 'error'>('cargando');
  readonly turnos = signal<TurnoHorario[]>([]);
  readonly dias = signal<string[]>(diasDeLaSemana([]));
  readonly quien = signal<FiltroQuien>('todas');
  /** Deportes pulsados en la leyenda; vacío = todos. */
  readonly elegidos = signal<ReadonlySet<ClaveDeporte>>(new Set());
  readonly vista = signal<VistaHorario>('clase');
  /** Lo que se anuncia (aria-live) al cambiar los filtros. */
  readonly aviso = signal('');
  /** «Ver todos» en pantalla (también mientras se desvanece). */
  readonly quitarMostrado = signal(false);

  /** Deportes de la leyenda: todos mientras carga; después, solo los que tienen clases. */
  readonly deportesLeyenda = computed(() => {
    if (this.estado() !== 'listo') return DEPORTES;
    const conTurnos = new Set(this.turnos().map((t) => t.clave));
    return DEPORTES.filter((d) => conTurnos.has(d.clave));
  });

  readonly vacio = computed(() => this.estado() === 'listo' && this.turnos().length === 0);

  readonly bloques = computed<BloqueDeporte[]>(() => {
    const turnos = this.turnos();
    return this.deportesLeyenda()
      .map((d) => {
        const suyos = turnos.filter((t) => t.clave === d.clave);
        const edad = suyos.every((t) => t.edadClara) ? d.edad : null;
        return {
          deporte: d,
          grupos: agruparPorGrupo(suyos),
          visible: this.cabe(d.clave) && this.destacado(d.clave),
          edad,
          paramsReserva: d.clave === 'tkd' && !edad ? null : { [PARAMETRO_CLASE]: d.clave },
        };
      })
      .filter((b) => b.grupos.length > 0);
  });

  readonly columnas = computed<ColumnaDia[]>(() => {
    const visibles = this.turnos().filter((t) => this.cabe(t.clave));
    const dias = this.dias();
    const filas = filasPorHora(visibles, dias);
    return dias.map((dia, indice) => ({
      dia,
      indice,
      turnos: visibles
        .filter((t) => t.dia === dia)
        .map((turno) => ({ turno, fila: filas.get(turno)!, atenuada: !this.destacado(turno.clave) })),
    }));
  });

  constructor() {
    // «Ver horarios y plazas libres» de una página de disciplina llega con su deporte ya marcado en la leyenda.
    const marcados = deportesDeParametro(inject(ActivatedRoute).snapshot.queryParamMap.get(PARAMETRO_DEPORTE));
    if (marcados.length) {
      this.elegidos.set(new Set(marcados));
      this.quitarMostrado.set(true);
    }
    this.cargar();
    this.destroyRef.onDestroy(() => {
      this.cruce.limpiar();
      this.animQuitar?.cancel();
    });
  }

  /** «Volver a intentar»: el botón desaparece al recargar, así que el foco pasa al contenedor estable del listado. */
  reintentar(): void {
    this.cargar();
    this.resultado()?.nativeElement.focus();
  }

  cargar(): void {
    this.carga?.unsubscribe();
    this.estado.set('cargando');
    this.carga = forkJoin({
      limite: this.endpoints.obtenerLimiteTurno().pipe(catchError(() => of(LIMITE_POR_DEFECTO))),
      // Siempre frescos (las plazas cambian) y sin el diálogo de error del interceptor: el fallo se pinta aquí.
      turnos: this.endpoints.obtenerTurnosDTO(true, true),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ limite, turnos }) => {
          // Con el horario fijo de Acondicionamiento físico mientras su grupo no esté en la base.
          const crudos: TurnoApi[] = conHorarioFijo(Array.isArray(turnos) ? turnos : []);
          this.dias.set(diasDeLaSemana(crudos.filter((t) => deporteDelTurno(t) !== null)));
          this.turnos.set(prepararTurnos(crudos, typeof limite === 'number' ? limite : LIMITE_POR_DEFECTO));
          this.estado.set('listo');
        },
        error: () => this.estado.set('error'),
      });
  }

  /** ¿Cabe el deporte en «¿Quién viene?»? */
  cabe(clave: ClaveDeporte): boolean {
    return deporteParaQuien(clave, this.quien());
  }

  destacado(clave: ClaveDeporte): boolean {
    const elegidos = this.elegidos();
    return elegidos.size === 0 || elegidos.has(clave);
  }

  pulsado(clave: ClaveDeporte): boolean {
    return this.elegidos().has(clave);
  }

  elegirQuien(quien: FiltroQuien): void {
    this.cruzarLista();
    this.quien.set(quien);
    // Jerarquía: primero «¿Quién viene?» (qué deportes caben), después el deporte.
    this.elegidos.set(new Set([...this.elegidos()].filter((c) => this.cabe(c))));
    this.anunciar();
    this.verQuitar();
  }

  alternarDeporte(clave: ClaveDeporte): void {
    this.cruzarLista();
    const elegidos = new Set(this.elegidos());
    if (elegidos.has(clave)) {
      elegidos.delete(clave);
    } else {
      elegidos.add(clave);
    }
    this.elegidos.set(elegidos);
    this.anunciar();
    this.verQuitar();
  }

  verTodos(): void {
    this.cruzarLista();
    this.elegidos.set(new Set());
    this.anunciar();
    this.verQuitar();
    // El botón desaparece: el foco pasa al primer deporte de la leyenda.
    this.host.nativeElement.querySelector<HTMLButtonElement>('.deporte:not([hidden])')?.focus();
  }

  elegirVista(vista: VistaHorario): void {
    this.vista.set(vista);
  }

  repetido(turno: TurnoHorario): boolean {
    return repetido(this.turnos(), turno);
  }

  nombre(clave: ClaveDeporte): string {
    return deporte(clave).nombre;
  }

  iconoDe(clave: ClaveDeporte): IconoDeporte {
    return deporte(clave).icono;
  }

  claseDe(clave: ClaveDeporte): string {
    return deporte(clave).clase;
  }

  /** Línea del grupo: su nombre si hay que distinguirlo de otro; si no, la nota de su deporte (o nada). */
  notaGrupo(g: GrupoHorario): string | null {
    return g.nombre ?? NOTA_GRUPO[g.clave] ?? null;
  }

  /**
   * Solo los deportes con disciplina en la base y preinscripción online tienen lista de espera. Acondicionamiento
   * físico ya es disciplina, pero se apunta por teléfono.
   */
  admiteEspera(turno: TurnoHorario): boolean {
    return (
      !SIN_PREINSCRIPCION_ONLINE.has(turno.clave) &&
      disciplinaDeEtiquetaHorario(deporte(turno.clave).etiquetaHorario) !== null
    );
  }

  /** Lista de espera de un turno completo: la preinscripción con su deporte y el turno, como la página de siempre. */
  esperaParams(turno: TurnoHorario): Record<string, string | number> {
    const params: Record<string, string | number> = {};
    const codigo = disciplinaDeEtiquetaHorario(deporte(turno.clave).etiquetaHorario);
    if (codigo) params['deporte'] = codigo;
    if (turno.id != null) params['turnoId'] = turno.id;
    return params;
  }

  /** Pieza 4: la lista que se ve queda encima y se desvanece mientras llega la filtrada (antes de cambiar los filtros). */
  private cruzarLista(): void {
    const caja = this.resultado()?.nativeElement;
    const lista = caja?.querySelector<HTMLElement>(':scope > .por-clase, :scope > .semana') ?? null;
    if (caja) {
      this.cruce.cruzar(caja, lista, reducido());
    }
  }

  /** «Ver todos» aparece y se va con un fundido; si se pide lo contrario a mitad, sigue desde donde está. */
  private verQuitar(): void {
    const ver = this.elegidos().size > 0;
    if (ver === (this.quitarMostrado() && !this.quitarSaliendo)) {
      return;
    }
    const boton = this.botonQuitar()?.nativeElement;
    const animable = !!boton && typeof boton.animate === 'function';
    const desde = animable ? Number(getComputedStyle(boton).opacity) : 1;
    this.animQuitar?.cancel();
    this.animQuitar = undefined;
    if (ver) {
      // Si se estaba yendo, vuelve desde la opacidad que tenía; si no estaba, desde 0.
      const inicio = this.quitarSaliendo ? desde : 0;
      this.quitarSaliendo = false;
      this.quitarMostrado.set(true);
      if (animable) {
        this.animQuitar = boton.animate([{ opacity: inicio }, { opacity: 1 }], {
          duration: reducido() ? Math.min(MS_QUITAR_ENTRA, 100) : MS_QUITAR_ENTRA,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        });
      }
      return;
    }
    if (!animable) {
      this.quitarMostrado.set(false);
      return;
    }
    this.quitarSaliendo = true;
    const sale = boton.animate([{ opacity: desde }, { opacity: 0 }], {
      duration: MS_QUITAR_SALE,
      easing: 'cubic-bezier(0.4, 0, 1, 1)',
      fill: 'forwards',
    });
    this.animQuitar = sale;
    sale.onfinish = () => {
      if (this.animQuitar !== sale) {
        return;
      }
      this.quitarSaliendo = false;
      this.quitarMostrado.set(false);
      sale.cancel();
      this.animQuitar = undefined;
    };
  }

  private anunciar(): void {
    const elegidos = [...this.elegidos()];
    this.aviso.set(elegidos.length ? 'Solo ' + elegidos.map((c) => this.nombre(c)).join(', ') : 'Todos los deportes');
  }
}
