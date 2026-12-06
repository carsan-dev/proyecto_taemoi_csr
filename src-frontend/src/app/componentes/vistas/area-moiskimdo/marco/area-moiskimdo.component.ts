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
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet, UrlTree } from '@angular/router';
import { filter, map, of, switchMap, take } from 'rxjs';

import { AuthenticationService } from '../../../../servicios/authentication/authentication.service';
import { Capacidad, PermisosSesionService, pidePermisos } from '../../../../servicios/authentication/permisos-sesion.service';
import { AvisoCookiesService } from '../../../../servicios/generales/aviso-cookies.service';
import { NavegacionPreviaService, PaginaVisitada } from '../../../../servicios/generales/navegacion-previa.service';
import { marcarWeb } from '../../escaparate-moiskimdo/marca-web';
import { AreaService } from '../comun/area.service';
import { SesionMenu, destinoPanel, opcionesMenuCuenta } from './menu-cuenta';

/** Pestañas de la navegación del área (la pantalla del reto no tiene: marca Inicio). */
export type SeccionArea = 'inicio' | 'clases' | 'examen' | 'documentos';

export const SECCIONES_AREA: readonly { readonly id: SeccionArea; readonly texto: string; readonly ruta: string }[] = [
  { id: 'inicio', texto: 'Inicio', ruta: '/userpage' },
  { id: 'clases', texto: 'Clases', ruta: '/userpage/clases' },
  { id: 'examen', texto: 'Examen', ruta: '/userpage/examen' },
  { id: 'documentos', texto: 'Documentos', ruta: '/userpage/documentos' },
];

function sinConsulta(url: string): string {
  return (url.split(/[?#]/)[0] || '/').replace(/\/+$/, '');
}

/** La pestaña de una URL del área (`/userpage/reto` y lo desconocido, Inicio). */
export function seccionDeUrl(url: string): SeccionArea {
  const ruta = sinConsulta(url);
  return SECCIONES_AREA.find((s) => s.id !== 'inicio' && ruta === s.ruta)?.id ?? 'inicio';
}

/** ¿La página anterior es una del panel desde la que se abrió la vista previa? Privada y fuera del área. */
export function esPaginaDelPanel(pagina: PaginaVisitada | null): pagina is PaginaVisitada {
  return !!pagina && pagina.privada && !sinConsulta(pagina.url).startsWith('/userpage');
}

/**
 * `scroll-padding-top` del documento (boceto 1, `html { scroll-padding-top }`): 76 px y, desde 960 px (cabecera y
 * navegación pegadas arriba), 132 px; con la franja de vista previa visible, más su alto.
 */
export function margenDesplazamiento(escritorio: boolean, altoFranja: number): string {
  return `${Math.round((escritorio ? 132 : 76) + altoFranja)}px`;
}

const SIN_SESION: SesionMenu ={ gestion: false, panelSede: false, dual: false, profesor: false, capacidadMisGrupos: false };

/**
 * Marco del área de familias de Moiskimdo (bocetos «fase3-bloque1…4»): cabecera negra con el escudo y el menú
 * «Cuenta», navegación del área (barra fija abajo hasta 959 px, pegada bajo la cabecera desde 960), la pantalla (ruta
 * hija) y el pie corto. Provee el estado común (`AreaService`). Es la ruta padre `userpage` (`rutaAreaMoiskimdo` de
 * `app.routes.ts`) con las pantallas como hijas: al cambiar de pestaña este marco y su `AreaService` siguen vivos. Lleva
 * `sinMarcoGlobal`: el skeleton no pinta la cabecera ni el pie viejos.
 *
 * Al llegar a una pantalla desde otra (del área o de fuera), el foco va al `h1` de la nueva (el lector de pantalla la
 * anuncia); en la carga directa y al cambiar solo de persona (`?alumnoId`) no se mueve. Marca el body como página de
 * la web (`marcarWeb()`): el aviso de cookies sale con el aspecto de
 * la web, el que se aprobó.
 *
 * En la vista previa del panel («Ver como familia», `AreaService.vistaPrevia`) pinta encima de la cabecera la franja
 * «Vista previa. Así ve su área …» con «Volver al panel»: a la pantalla del panel desde la que se abrió o, si no se
 * sabe, al destino del panel de la cuenta (el del cambio de vista del menú).
 */
@Component({
  selector: 'app-area-moiskimdo',
  standalone: true,
  imports: [RouterLink, RouterOutlet],
  providers: [AreaService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'alPulsarDocumento($event)' },
  templateUrl: './area-moiskimdo.component.html',
  styleUrl: './area-moiskimdo.component.scss',
})
export class AreaMoiskimdoComponent {
  readonly area = inject(AreaService);
  private readonly auth = inject(AuthenticationService);
  private readonly permisos = inject(PermisosSesionService);
  private readonly avisoCookies = inject(AvisoCookiesService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly raiz = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly navegacionPrevia = inject(NavegacionPreviaService);
  private readonly destroyRef = inject(DestroyRef);

  readonly secciones = SECCIONES_AREA;
  readonly seccion = signal<SeccionArea>(seccionDeUrl(this.router.url));
  readonly menuAbierto = signal(false);

  private readonly sesion = signal<SesionMenu>(SIN_SESION);
  readonly opciones = computed(() => opcionesMenuCuenta(this.sesion()));
  /** Nombre del botón: el de la cuenta si llega (hoy la API no lo da a la familia); si no, «Cuenta». */
  readonly textoCuenta = computed(() => this.area.nombreCuenta() ?? 'Cuenta');
  /** Por debajo de 360 px el texto se oculta: el nombre accesible no puede depender de él. */
  readonly etiquetaCuenta = computed(() => {
    const nombre = this.area.nombreCuenta();
    return nombre ? `Cuenta de ${nombre}` : 'Cuenta';
  });

  /** La pantalla del panel desde la que se llegó al área (se mira en la primera navegación), si se sabe. */
  private readonly paginaDelPanel = signal<string | null>(null);

  /** «Volver al panel»: la pantalla del panel de origen o, sin ella, el destino del panel de la cuenta. */
  readonly volverAlPanel = computed<string | UrlTree>(() => {
    const pagina = this.paginaDelPanel();
    return pagina ? this.router.parseUrl(pagina) : destinoPanel(this.sesion());
  });

  private readonly botonCuenta = viewChild<ElementRef<HTMLButtonElement>>('botonCuenta');

  constructor() {
    marcarWeb();
    // La cabecera de hoy (que aquí no se monta) recuerda así que la cuenta dual está en la vista de familia.
    this.auth.marcarVistaPreferidaSegunRuta(this.router.url);

    this.auth
      .getRoles()
      .pipe(
        switchMap((roles) =>
          (pidePermisos(roles) ? this.permisos.capacidades() : of<readonly Capacidad[]>([])).pipe(
            map((capacidades) => ({ roles, capacidades }))
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe(({ roles, capacidades }) =>
        this.sesion.set({
          gestion: this.auth.tieneAccesoAdmin(roles),
          panelSede: capacidades.includes('PANEL_SEDE'),
          dual: this.auth.tieneAccesoDual(roles, capacidades),
          profesor: this.auth.tieneRolProfesor(roles),
          capacidadMisGrupos: capacidades.includes('MIS_GRUPOS'),
        })
      );

    // El foco va al h1 cuando cambia la pantalla: en la primera navegación, solo si el marco se crea viniendo de otra
    // página (no en la carga directa); después, cuando cambia la ruta sin contar la consulta (cambiar de persona solo
    // toca `?alumnoId` y no lo mueve).
    const desdeOtraPagina = this.router.navigated;
    let rutaAnterior: string | null = null;
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe((e) => {
        const ruta = sinConsulta(e.urlAfterRedirects);
        if (rutaAnterior === null) {
          const anterior = this.navegacionPrevia.anterior;
          this.paginaDelPanel.set(esPaginaDelPanel(anterior) ? anterior.url : null);
        }
        this.seccion.set(seccionDeUrl(e.urlAfterRedirects));
        this.menuAbierto.set(false);
        if (rutaAnterior === null ? desdeOtraPagina : ruta !== rutaAnterior) {
          afterNextRender(() => this.enfocarTitulo(), { injector: this.injector });
        }
        rutaAnterior = ruta;
      });

    afterNextRender(() => this.reservarDesplazamiento());
  }

  alternarMenu(): void {
    this.menuAbierto.update((abierto) => !abierto);
  }

  cerrarMenu(): void {
    this.menuAbierto.set(false);
  }

  /** Escape cierra el menú y devuelve el foco al botón «Cuenta». */
  alEscape(): void {
    if (!this.menuAbierto()) {
      return;
    }
    this.menuAbierto.set(false);
    this.botonCuenta()?.nativeElement.focus();
  }

  /** Un clic fuera del menú lo cierra. */
  alPulsarDocumento(evento: MouseEvent): void {
    if (!this.menuAbierto()) {
      return;
    }
    const cuenta = this.raiz.nativeElement.querySelector('.cuenta');
    if (!(evento.target instanceof Node) || !cuenta?.contains(evento.target)) {
      this.menuAbierto.set(false);
    }
  }

  /** Cambio de vista (acceso dual): como la cabecera de hoy, recuerda la vista y va a su destino. */
  cambiarVista(destino: string): void {
    this.menuAbierto.set(false);
    this.auth.guardarVistaPreferida('admin');
    void this.router.navigate([destino]);
  }

  /** «Volver al panel» deja recordada la vista del panel, como el cambio de vista del menú. */
  alVolverAlPanel(): void {
    this.auth.guardarVistaPreferida('admin');
  }

  /** «Cerrar sesión» sin avisos emergentes (como el panel nuevo): se nota al llegar a la web pública. */
  cerrarSesion(): void {
    this.menuAbierto.set(false);
    this.auth.logout();
    this.auth.usuarioLogueadoCambio
      .pipe(
        filter((logueado) => !logueado),
        take(1)
      )
      .subscribe(() => void this.router.navigate(['/']));
  }

  /** «Configurar cookies»: vuelve a abrir el aviso de consentimiento (cuelga del skeleton). */
  configurarCookies(): void {
    this.avisoCookies.reabrir();
  }

  /**
   * Mientras el área está abierta, el documento reserva arriba lo que tapa lo fijo (anclas y foco no quedan debajo):
   * se recalcula al cambiar el alto de lo pegado arriba (aparece la franja, pasa a dos líneas o se cruza 960 px).
   */
  private reservarDesplazamiento(): void {
    const html = globalThis.document?.documentElement;
    const arriba = this.raiz.nativeElement.querySelector<HTMLElement>('.arriba');
    if (!html || !arriba) {
      return;
    }
    const escritorio = globalThis.matchMedia?.('(min-width: 960px)');
    const aplicar = () => {
      const franja = arriba.querySelector<HTMLElement>('.franja-previa');
      html.style.scrollPaddingTop = margenDesplazamiento(!!escritorio?.matches, franja?.getBoundingClientRect().height ?? 0);
    };
    aplicar();
    const observador = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(aplicar);
    observador?.observe(arriba);
    escritorio?.addEventListener?.('change', aplicar);
    this.destroyRef.onDestroy(() => {
      observador?.disconnect();
      escritorio?.removeEventListener?.('change', aplicar);
      html.style.removeProperty('scroll-padding-top');
    });
  }

  private enfocarTitulo(): void {
    this.raiz.nativeElement.querySelector<HTMLElement>('.pantalla h1')?.focus({ preventScroll: true });
  }
}
