import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Subscription, merge } from 'rxjs';

import { AuthenticationService } from '../../../../servicios/authentication/authentication.service';
import { EnlaceCierre } from '../interior/escaparate-cierre.component';
import { EscaparateHojaComponent } from '../interior/escaparate-hoja.component';
import { EscaparateInteriorComponent } from '../interior/escaparate-interior.component';
import { EventoApi, EventoVista, eventoVista, visibles } from './eventos-escaparate';
import { EventosPublicosService } from './eventos-publicos.service';
import { IconoEventoComponent } from './icono-evento.component';

/**
 * Listado de eventos de la web de Moiskimdo (fase 2 del rediseño, boceto «fase2-bloque3»). Los eventos de la API
 * pública, en su orden (`orden`): el primero, destacado arriba con el cartel entero; debajo, la «Cartelera completa»
 * con los demás, 11 al principio (el destacado incluido) y 9 más con cada «Cargar más eventos», como hoy. Cargando,
 * sin eventos y error se pintan dentro de la página.
 */
@Component({
  selector: 'app-escaparate-eventos',
  standalone: true,
  imports: [RouterLink, EscaparateInteriorComponent, EscaparateHojaComponent, IconoEventoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-eventos.component.html',
  styleUrl: './escaparate-eventos.component.scss',
})
export class EscaparateEventosComponent {
  private readonly api = inject(EventosPublicosService);
  private readonly auth = inject(AuthenticationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private carga?: Subscription;
  private readonly enlacesTarjeta = viewChildren<ElementRef<HTMLAnchorElement>>('enlaceTarjeta');

  readonly enlacesCierre: readonly EnlaceCierre[] = [
    { texto: 'Ver horarios →', ruta: '/horarios' },
    { texto: 'Ver tarifas →', ruta: '/tarifas' },
    { texto: 'Contactar →', ruta: '/contacto' },
  ];

  readonly estado = signal<'cargando' | 'listo' | 'error'>('cargando');
  /** «Volver a mi área» (con sesión de familia), como en la vista vieja. */
  readonly conSesion = signal(false);
  private readonly eventos = signal<EventoVista[]>([]);
  private readonly cargas = signal(0);

  readonly total = computed(() => this.eventos().length);
  readonly viendo = computed(() => visibles(this.total(), this.cargas()));
  readonly destacado = computed<EventoVista | null>(() => this.eventos()[0] ?? null);
  /** La cartelera: los visibles sin el destacado. */
  readonly cartelera = computed(() => this.eventos().slice(1, this.viendo()));
  readonly hayMas = computed(() => this.viendo() < this.total());
  readonly huecos = [0, 1, 2, 3, 4];

  constructor() {
    this.actualizarSesion();
    merge(this.auth.usuarioLogueadoCambio, this.auth.rolesCambio)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.actualizarSesion());
    this.cargar();
  }

  cargar(): void {
    this.carga?.unsubscribe();
    this.estado.set('cargando');
    const hoy = new Date();
    this.carga = this.api
      .lista()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (eventos: EventoApi[]) => {
          this.eventos.set(eventos.filter((e) => e && typeof e === 'object').map((e) => eventoVista(e, hoy)));
          this.cargas.set(0);
          this.estado.set('listo');
        },
        error: () => this.estado.set('error'),
      });
  }

  /** «Volver a intentarlo»: el aviso desaparece; si vuelve a fallar, el aviso nuevo (role=alert) se anuncia solo. */
  reintentar(): void {
    this.cargar();
  }

  /** Añade 9 a la cartelera y lleva el foco al primero de los nuevos (el botón puede desaparecer). */
  cargarMas(): void {
    if (!this.hayMas()) {
      return;
    }
    const primeroNuevo = this.cartelera().length;
    this.cargas.update((n) => n + 1);
    afterNextRender(() => this.enlacesTarjeta()[primeroNuevo]?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  private actualizarSesion(): void {
    this.conSesion.set(this.auth.comprobarLogueado() && this.auth.tieneRolUser());
  }
}
