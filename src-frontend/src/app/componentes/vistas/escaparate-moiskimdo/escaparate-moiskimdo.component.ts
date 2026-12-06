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
import { ActivatedRoute, Router, Scroll } from '@angular/router';
import { filter } from 'rxjs';

import { AuthenticationService } from '../../../servicios/authentication/authentication.service';
import { RedireccionEscaparateService } from '../../../servicios/generales/redireccion-escaparate.service';
import { EscaparateBarraReservaComponent } from './escaparate-barra-reserva/escaparate-barra-reserva.component';
import { EscaparateCabeceraComponent } from './escaparate-cabecera/escaparate-cabecera.component';
import { EscaparateCinturonComponent } from './escaparate-cinturon/escaparate-cinturon.component';
import { EscaparateEquipoComponent } from './escaparate-equipo/escaparate-equipo.component';
import { EscaparateGruposComponent } from './escaparate-grupos/escaparate-grupos.component';
import { EscaparateIntroComponent } from './escaparate-intro/escaparate-intro.component';
import { EscaparatePieComponent } from './escaparate-pie/escaparate-pie.component';
import { EscaparatePrimeraClaseComponent } from './escaparate-primera-clase/escaparate-primera-clase.component';
import { EscaparatePuertaComponent } from './escaparate-puerta/escaparate-puerta.component';
import { EscaparateQuienComponent } from './escaparate-quien/escaparate-quien.component';
import { EscaparateReservaComponent } from './escaparate-reserva/escaparate-reserva.component';
import { EscaparateReservaService, PARAMETRO_CLASE, claseDeParametro } from './escaparate-reserva.service';
import { FRAGMENTO_RESERVA } from './interior/escaparate-reserva-interior.service';
import { marcarWeb } from './marca-web';
import { EscaparateResenasComponent } from './escaparate-resenas/escaparate-resenas.component';
import { EscaparateWhatsappComponent } from './whatsapp/escaparate-whatsapp.component';

/**
 * La cabecera se vuelve sólida cuando el botón del héroe llega a esta distancia del borde superior: su alto (60 px) y un
 * margen. Así el botón nunca pasa por encima de la cabecera transparente (en la maqueta, con el borde inferior de la
 * puerta a 62 px, sí se montaba). Durante la animación el botón está quieto abajo, en el escenario pegajoso: solo sube
 * al acabar la puerta.
 */
const CABECERA_SOLIDA_CON_CTA_A = 60 + 12;

/**
 * Home nueva de Moiskimdo (rediseño de la web pública, maqueta «Tablón de club»). Reparte la página en un componente
 * por bloque y, al hacer scroll, pinta la animación de la puerta y decide cuándo la cabecera es sólida y cuándo se ve la
 * barra fija del móvil.
 * Provee el estado compartido con la reserva (`EscaparateReservaService`).
 */
@Component({
  selector: 'app-escaparate-moiskimdo',
  standalone: true,
  imports: [
    EscaparateIntroComponent,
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
    EscaparateWhatsappComponent,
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
  /**
   * Barra fija del móvil: tras la puerta y mientras la reserva aún no se acerca. En escritorio, la misma regla decide el
   * botón flotante de WhatsApp.
   */
  readonly barraVisible = signal(false);
  /** Un Maki de «Quién» o «Primera clase» está en pantalla: se esconden el del botón flotante y el de la barra del móvil. */
  readonly makiVisible = signal(false);
  /** El botón flotante de WhatsApp sale al acabar la animación de la puerta y se va con la reserva y el pie. */
  readonly flotanteVisible = signal(false);

  private pendiente = false;
  private usuarioLogueado = false;
  private readonly verWeb: boolean;

  constructor() {
    marcarWeb();
    // Quien ya tiene sesión va a su panel, igual que en la home de hoy (misma lógica compartida).
    this.verWeb = this.redireccion.visitaDesdeVerWeb();
    this.usuarioLogueado = this.authService.comprobarLogueado();
    this.authService.usuarioLogueadoCambio.pipe(takeUntilDestroyed()).subscribe((estado) => {
      this.usuarioLogueado = estado;
      this.redirigir(this.authService.getRolesActuales());
    });
    this.authService.rolesCambio.pipe(takeUntilDestroyed()).subscribe((roles) => this.redirigir(roles));

    afterNextRender(() => this.escucharScroll());
    this.elegirClaseDeLaUrl();
    this.llegarALaReserva();
  }

  /**
   * «Pide tu clase gratis» de una página de disciplina llega con su clase (`/?clase=pilates#reserva`): queda elegida en
   * el formulario. Un valor que no es una clase de la reserva se ignora.
   */
  private elegirClaseDeLaUrl(): void {
    const clase = claseDeParametro(inject(ActivatedRoute).snapshot.queryParamMap.get(PARAMETRO_CLASE));
    if (clase) {
      this.reserva.elegirClase(clase);
    }
  }

  /**
   * Se llega con `/#reserva` (el botón «Pide tu clase gratis» de una página interior): el desplazamiento genérico al
   * ancla (`RouteScrollCoordinator`) no conoce la cabecera de la home ni el `scroll-margin` del panel y lo deja debajo
   * de ella. Justo después se corrige con el mismo desplazamiento que usan los botones de la home.
   */
  private llegarALaReserva(): void {
    inject(Router)
      .events.pipe(
        filter((e): e is Scroll => e instanceof Scroll && e.routerEvent.url.endsWith(`#${FRAGMENTO_RESERVA}`)),
        takeUntilDestroyed()
      )
      // El genérico desplaza en el siguiente fotograma; esta corrección va en el de después y manda.
      .subscribe(() => requestAnimationFrame(() => requestAnimationFrame(() => this.reserva.irAReserva())));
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

  /** Un fotograma: primero se lee todo (puerta, botón, reserva) y después se escribe (la puerta y, si cambia, la cabecera). */
  private medir(): void {
    const puerta = this.puerta();
    if (!puerta) {
      return;
    }
    const progreso = puerta.progreso();
    const pasada = puerta.bordeSuperiorCta() <= CABECERA_SOLIDA_CON_CTA_A;
    const ancla = this.reserva.anclaReserva;
    const reservaLejos = !ancla || ancla.getBoundingClientRect().top > globalThis.innerHeight * 0.75;
    const barra = pasada && reservaLejos;
    const maki = this.hayMakiEnPantalla();
    // Solo al acabar la animación de la puerta (sin recorrido, con menos movimiento, ya está acabada).
    const flotante = (progreso === null || progreso >= 1) && reservaLejos;
    puerta.pintar(progreso);
    if (
      pasada === this.puertaPasada() &&
      barra === this.barraVisible() &&
      maki === this.makiVisible() &&
      flotante === this.flotanteVisible()
    ) {
      return;
    }
    // Solo cuando algo cambia se vuelve a la zona para repintar.
    this.zone.run(() => {
      this.puertaPasada.set(pasada);
      this.barraVisible.set(barra);
      this.makiVisible.set(maki);
      this.flotanteVisible.set(flotante);
    });
  }

  /** ¿Se ve algún otro Maki de la home (el de «Quién viene» o el de «Primera clase»)? Nunca dos a la vez. */
  private hayMakiEnPantalla(): boolean {
    const alto = globalThis.innerHeight;
    return Array.from(
      document.querySelectorAll('app-escaparate-quien img.maki, app-escaparate-primera-clase .maki-pasos img')
    ).some((img) => {
      const r = img.getBoundingClientRect();
      return r.height > 0 && r.bottom > 0 && r.top < alto;
    });
  }
}
