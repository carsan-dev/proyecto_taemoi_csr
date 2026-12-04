import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  NgZone,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AuthenticationService } from '../../../servicios/authentication/authentication.service';
import { RedireccionEscaparateService } from '../../../servicios/generales/redireccion-escaparate.service';
import { EscaparateBarraReservaComponent } from './escaparate-barra-reserva/escaparate-barra-reserva.component';
import { EscaparateCabeceraComponent } from './escaparate-cabecera/escaparate-cabecera.component';
import { EscaparateCinturonComponent } from './escaparate-cinturon/escaparate-cinturon.component';
import { EscaparateEquipoComponent } from './escaparate-equipo/escaparate-equipo.component';
import { EscaparateGruposComponent } from './escaparate-grupos/escaparate-grupos.component';
import { EscaparatePieComponent } from './escaparate-pie/escaparate-pie.component';
import { EscaparatePrimeraClaseComponent } from './escaparate-primera-clase/escaparate-primera-clase.component';
import { EscaparatePuertaComponent } from './escaparate-puerta/escaparate-puerta.component';
import { EscaparateQuienComponent } from './escaparate-quien/escaparate-quien.component';
import { EscaparateReservaComponent } from './escaparate-reserva/escaparate-reserva.component';
import { EscaparateReservaService } from './escaparate-reserva.service';
import { EscaparateResenasComponent } from './escaparate-resenas/escaparate-resenas.component';

/** Margen bajo el borde de la puerta a partir del cual la cabecera se vuelve sólida (el de la maqueta). */
const MARGEN_CABECERA_SOLIDA = 62;

/**
 * Home nueva de Moiskimdo (rediseño de la web pública, maqueta «Tablón de club»). Reparte la página en un componente
 * por bloque y decide, al hacer scroll, cuándo la cabecera es sólida y cuándo se ve la barra fija del móvil.
 * Provee el estado compartido con la reserva (`EscaparateReservaService`).
 */
@Component({
  selector: 'app-escaparate-moiskimdo',
  standalone: true,
  imports: [
    EscaparateCabeceraComponent,
    EscaparatePuertaComponent,
    EscaparateQuienComponent,
    EscaparatePrimeraClaseComponent,
    EscaparateEquipoComponent,
    EscaparateCinturonComponent,
    EscaparateResenasComponent,
    EscaparateGruposComponent,
    EscaparateReservaComponent,
    EscaparatePieComponent,
    EscaparateBarraReservaComponent,
  ],
  providers: [EscaparateReservaService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-moiskimdo.component.html',
  styleUrl: './escaparate-moiskimdo.component.scss',
})
export class EscaparateMoiskimdoComponent {
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reserva = inject(EscaparateReservaService);
  private readonly authService = inject(AuthenticationService);
  private readonly redireccion = inject(RedireccionEscaparateService);
  private readonly puerta = viewChild(EscaparatePuertaComponent);

  /** La puerta ya quedó atrás: cabecera sólida. */
  readonly puertaPasada = signal(false);
  /** Barra fija del móvil: tras la puerta y mientras la reserva aún no se acerca. */
  readonly barraVisible = signal(false);

  private pendiente = false;
  private usuarioLogueado = false;
  private readonly verWeb: boolean;

  constructor() {
    // Quien ya tiene sesión va a su panel, igual que en la home de hoy (misma lógica compartida).
    this.verWeb = this.redireccion.visitaDesdeVerWeb();
    this.usuarioLogueado = this.authService.comprobarLogueado();
    this.authService.usuarioLogueadoCambio.pipe(takeUntilDestroyed()).subscribe((estado) => {
      this.usuarioLogueado = estado;
      this.redirigir(this.authService.getRolesActuales());
    });
    this.authService.rolesCambio.pipe(takeUntilDestroyed()).subscribe((roles) => this.redirigir(roles));

    afterNextRender(() => this.escucharScroll());
  }

  private redirigir(roles: string[]): void {
    this.redireccion.redirigirUsuarioAutenticado(roles, this.usuarioLogueado, this.verWeb);
  }

  /** El scroll se escucha fuera de la zona (no dispara detección de cambios) y solo se escribe lo que cambia. */
  private escucharScroll(): void {
    const alMover = () => {
      if (this.pendiente) {
        return;
      }
      this.pendiente = true;
      requestAnimationFrame(() => {
        this.pendiente = false;
        this.medir();
      });
    };
    this.zone.runOutsideAngular(() => {
      globalThis.addEventListener('scroll', alMover, { passive: true });
      globalThis.addEventListener('resize', alMover);
    });
    this.destroyRef.onDestroy(() => {
      globalThis.removeEventListener('scroll', alMover);
      globalThis.removeEventListener('resize', alMover);
    });
    this.medir();
  }

  private medir(): void {
    const puerta = this.puerta()?.elemento.nativeElement;
    if (!puerta) {
      return;
    }
    const pasada = puerta.getBoundingClientRect().bottom <= MARGEN_CABECERA_SOLIDA;
    const ancla = this.reserva.anclaReserva;
    const reservaLejos = !ancla || ancla.getBoundingClientRect().top > globalThis.innerHeight * 0.75;
    const barra = pasada && reservaLejos;
    if (pasada === this.puertaPasada() && barra === this.barraVisible()) {
      return;
    }
    // Solo cuando algo cambia se vuelve a la zona para repintar.
    this.zone.run(() => {
      this.puertaPasada.set(pasada);
      this.barraVisible.set(barra);
    });
  }
}
