import { Component, DestroyRef, Injector, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationCancel, NavigationEnd, NavigationError, Router, Routes } from '@angular/router';
import { Subject, catchError, filter, from, map, of, skip, switchMap, take } from 'rxjs';
import { FooterComponent } from '../footer/footer.component';
import { HeaderComponent } from '../header/header.component';
import { BotonscrollComponent } from '../../../generales/botonscroll/botonscroll.component';
import { CommonModule, DOCUMENT, Location, isPlatformBrowser } from '@angular/common';
import { borrarCookiesGa, cargarScriptGtag, urlSinToken } from '../../../../utils/analitica.util';
import { casaConHijaDeclarada, resolverPortalContexto, routes } from '../../../../app.routes';
import { PermisosSesionService } from '../../../../servicios/authentication/permisos-sesion.service';
import { AuthenticationService } from '../../../../servicios/authentication/authentication.service';
import { EstilosPanelService } from '../../../../panel-nuevo/estilos-panel.service';
import { esperarEstilos } from '../../../../panel-nuevo/esperar-estilos';
import { CabeceraPanelComponent } from '../../../../panel-nuevo/navegacion/cabecera-panel.component';
import { hayMetaWebPlantilla } from '../../../../guards/web-plantilla.guard';
import { AvisoCookiesService } from '../../../../servicios/generales/aviso-cookies.service';
import { EscaparateAvisoCookiesComponent } from '../../escaparate-moiskimdo/aviso-cookies/escaparate-aviso-cookies.component';

/** Rutas del panel sin `portalContext: 'admin'` que una sesión de gestión abre desde su menú (Mi caja, Mis grupos, plataforma). */
const RUTAS_PANEL = [
  '/mi-caja',
  '/mis-grupos',
  '/plataformaErrores',
  '/plataformaLogos',
  '/plataformaNuevaEscuela',
  '/plataformaImportarAlumnos',
  '/plataformaDeportes',
  '/plataformaEscuelas',
];

/** Ruta de gestión: la cabecera nueva solo va en ellas (8b-N); las públicas y las de familia siguen con las de hoy. */
export function esRutaDelPanel(url: string): boolean {
  const ruta = url.split(/[?#]/)[0] || '/';
  return (
    resolverPortalContexto(ruta) === 'admin' || RUTAS_PANEL.some((r) => ruta === r || ruta.startsWith(`${r}/`))
  );
}

/**
 * Ruta que casa con alguna de `app.routes` sin llegar al comodín `**`: mismo número de segmentos (los `:param` valen
 * cualquiera) o, si la ruta tiene hijas, como prefijo. Si dice «conocida» de más, solo se pierde el hueco; nunca retrasa
 * la cabecera de una pública.
 */
export function esRutaConocida(url: string, config: Routes = routes): boolean {
  const segmentos = (url.split(/[?#]/)[0] || '/').split('/').filter(Boolean);
  if (segmentos.length === 0) {
    return true;
  }
  return config.some((r) => {
    if (!r.path || r.path === '**') {
      return false;
    }
    const partes = r.path.split('/').filter(Boolean);
    const conHijas = !!(r.children || r.loadChildren);
    if (partes.length > segmentos.length || (!conHijas && partes.length !== segmentos.length)) {
      return false;
    }
    return partes.every((p, i) => p.startsWith(':') || p === segmentos[i]);
  });
}

/**
 * ¿La URL abre una ruta de primer nivel que trae su propia cabecera y su propio pie (`data.sinMarcoGlobal`, la home
 * nueva de Moiskimdo)? Solo para la carga directa, antes de que acabe la primera navegación: así no asoman la cabecera y
 * el pie globales mientras llega la página. Se ignoran las rutas con `canMatch` (la web por plantilla también es `''`).
 * `config`: la del router (en la aplicación, `app.routes`). Los segmentos `:param` casan con cualquier valor
 * (`eventos/:eventoId` con `/eventos/39`). Una URL que solo casa con el comodín sin `canMatch` (la página no encontrada
 * de Moiskimdo) cuenta si ese comodín lleva la marca. Una ruta de primer nivel con la marca, sin `canMatch` y con hijas
 * declaradas (el área nueva de usuario: `userpage` + `clases`, `reto`…) también cuenta para las URL de sus hijas.
 */
export function rutaSinMarcoGlobal(url: string, config: Routes = routes): boolean {
  const segmentos = (url.split(/[?#]/)[0] || '/').split('/').filter(Boolean);
  const casa = (path: string) => {
    const partes = path.split('/').filter(Boolean);
    return partes.length === segmentos.length && partes.every((p, i) => p.startsWith(':') || p === segmentos[i]);
  };
  const comodin = config.find((r) => r.path === '**' && !r.canMatch);
  return (
    config.some(
      (r) =>
        r.path !== undefined &&
        (casa(r.path) || casaConHijaDeclarada(r, url)) &&
        !r.canMatch &&
        r.data?.['sinMarcoGlobal'] === true
    ) ||
    (comodin?.data?.['sinMarcoGlobal'] === true && !esRutaConocida(url, config))
  );
}

/** Recordatorio global (sin cuenta ni email) de que la última sesión de este navegador era del panel nuevo. */
export const RECORDATORIO_PANEL = 'panelNuevo';

/** localStorage puede lanzar (modo privado, bloqueado): entonces, sin recordatorio. */
function recordatorio(accion: (s: Storage) => unknown): unknown {
  try {
    return accion(localStorage);
  } catch {
    return null;
  }
}

/**
 * `hoy`: cabecera y pie de hoy; `hueco`: aún no se sabe la sesión; `nuevo`: la navegación del panel nuevo;
 * `plantilla`: la web por plantilla, solo el contenido (fase4-web-plan.md §3.2, punto 6).
 */
type ModoCabecera = 'hoy' | 'hueco' | 'nuevo' | 'plantilla';

@Component({
  selector: 'app-skeleton',
  standalone: true,
  imports: [
    HeaderComponent,
    FooterComponent,
    BotonscrollComponent,
    CommonModule,
    CabeceraPanelComponent,
    EscaparateAvisoCookiesComponent,
  ],
  templateUrl: './skeleton.component.html',
  styleUrl: './skeleton.component.scss',
})
export class SkeletonComponent implements OnInit {
  private avisoCookies = false;
  private readonly storageKey = 'cookieConsent';
  private readonly measurementId = 'G-R3H7GC1T4X';
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly avisoCookiesService = inject(AvisoCookiesService);
  private readonly document = inject(DOCUMENT);
  /**
   * En el prerender del build (servidor) no hay almacenamiento ni consentimiento: ni aviso de cookies en el HTML ni
   * analítica. El navegador lo decide al arrancar, como siempre.
   */
  private readonly navegador = isPlatformBrowser(inject(PLATFORM_ID));
  private analiticaActiva = false;
  private ultimaPagina: string | null = null;
  private readonly injector = inject(Injector);
  private readonly rutaInicial = inject(Location).path();
  private readonly rutaPanel = signal(esRutaDelPanel(this.rutaInicial));
  /**
   * ¿Se sirvió `index-plantilla.html`? Con la meta no hay nada de la analítica de Moiskimdo en ninguna ruta (ni aviso
   * de cookies, ni GA4, ni la decisión guardada). Sin ella (Moiskimdo) nada de la web por plantilla se mira ni cambia.
   */
  private readonly conMetaPlantilla = hayMetaWebPlantilla(this.document);
  /**
   * ¿Ruta de la web por plantilla (`data.webPlantilla`)? Con la meta, hasta que acaba la primera navegación se da por
   * hecho que sí: así no asoma la cabecera de Moiskimdo antes de saber la ruta.
   */
  private readonly rutaPlantilla = signal(
    this.conMetaPlantilla && (!this.router.navigated || this.rutaMarcadaComoPlantilla())
  );

  /**
   * ¿Ruta con su propia cabecera y pie (`data.sinMarcoGlobal`)? Entonces, en modo «hoy», sin la cabecera ni el pie
   * globales; todo lo demás (aviso de cookies, GA4, botón de subir) sigue igual. Antes de la primera navegación se
   * deduce de la URL; con la meta de la web por plantilla no hace falta: hasta que acaba, el modo es «plantilla».
   */
  readonly sinMarcoGlobal = signal(
    this.router.navigated
      ? this.rutaMarcadaSinMarcoGlobal()
      : !this.conMetaPlantilla && rutaSinMarcoGlobal(this.rutaInicial, this.router.config)
  );

  /** Ha acabado (o fallado) la primera navegación. */
  private readonly primeraNavegacionHecha = signal(this.router.navigated);

  /**
   * El aviso espera sin pintarse: mientras una página lo retiene (la introducción de la home, `AvisoCookiesService`)
   * y, en una ruta con su propio marco (la home), hasta que acaba la primera navegación, que es cuando la página ya ha
   * dicho si lo retiene. En el resto de rutas sale desde el primer fotograma, como siempre.
   */
  readonly avisoEnEspera = computed(
    () => this.avisoCookiesService.enEspera() || (this.sinMarcoGlobal() && !this.primeraNavegacionHecha())
  );

  /**
   * ¿Aviso con el estilo de la web de Moiskimdo? En todas sus rutas (también el acceso y el área de usuarios); en las
   * del panel de gestión, el aviso de siempre. Solo cambia cómo se pinta: lo que se guarda y la analítica, igual.
   */
  readonly avisoEscaparate = computed(() => !this.rutaPanel());

  /** Aviso de cookies de Moiskimdo. Con la meta nunca se abre (tampoco desde «Configurar cookies»). */
  get showCookieBanner(): boolean {
    return this.avisoCookies;
  }

  set showCookieBanner(visible: boolean) {
    this.avisoCookies = visible && !this.conMetaPlantilla;
  }

  /**
   * Carga directa (F5 o URL pegada) de una URL que solo casa con el comodín: puede acabar en el 404 del panel
   * (`data.panelNuevo`), pero eso no se sabe hasta el primer NavigationEnd. Se apaga al acabar (o fallar) esa navegación.
   */
  private readonly desconocidaSinResolver = signal(
    !this.router.navigated && !this.rutaPanel() && !esRutaConocida(this.rutaInicial)
  );
  /** ¿Sesión del panel nuevo? (null: aún no se sabe, y en gestión se pinta el hueco). Se pide al entrar en una ruta de gestión. */
  private readonly encendido = signal<boolean | null>(null);
  private readonly recordado = signal(recordatorio((s) => s.getItem(RECORDATORIO_PANEL)) === '1');
  private evaluar$?: Subject<void>;

  /**
   * Fase3-e8b-plan.md §3 «Cabecera»: la de hoy salvo con una sesión del panel (gestión o profesor) y una ruta de
   * gestión. En una ruta de gestión, mientras no se sabe si la sesión es del panel (permisos u hoja sin llegar), siempre
   * el hueco de 64 px, con o sin recordatorio: nunca la cabecera de hoy, para no saltar a la nueva. El recordatorio
   * queda solo para la carga directa de una URL desconocida, que puede acabar en el 404 del panel.
   */
  readonly modo = computed<ModoCabecera>(() => {
    if (this.rutaPlantilla()) {
      return 'plantilla';
    }
    if (!this.rutaPanel()) {
      // Solo aquí cuenta el recordatorio: el hueco hasta saber si es el 404 del panel; sin él, o en una ruta conocida, lo de hoy.
      return this.desconocidaSinResolver() && this.recordado() ? 'hueco' : 'hoy';
    }
    const encendido = this.encendido();
    return encendido === null ? 'hueco' : encendido ? 'nuevo' : 'hoy';
  });

  ngOnInit(): void {
    // «Configurar cookies» del pie de la home nueva (no cuelga del skeleton).
    this.avisoCookiesService.reabrir$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => (this.showCookieBanner = true));
    // Un page_view por página, siempre sin el token de los enlaces de contraseña (revisión E8-6 F1). El page_location
    // se fija en cada navegación decida lo que decida el usuario. Sin consentimiento gtag.js no se carga (decisión 233)
    // y el `set` se queda en dataLayer sin mandar nada; si luego acepta, la cola ya va limpia.
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((e) => {
        this.alCambiarDeRuta(e.urlAfterRedirects);
        if (this.conMetaPlantilla || !this.navegador) {
          return; // host de la web por plantilla o prerender: sin GA4 en ninguna ruta, ni `set` ni page_view
        }
        const pagina = urlSinToken(`${globalThis.location?.origin ?? ''}${e.urlAfterRedirects}`);
        this.fijarPagina(pagina);
        if (this.analiticaActiva) {
          this.enviarPageView(pagina);
        }
      });
    if (!this.primeraNavegacionHecha()) {
      this.router.events
        .pipe(
          filter((e) => e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError),
          take(1),
          takeUntilDestroyed(this.destroyRef)
        )
        .subscribe(() => this.primeraNavegacionHecha.set(true));
    }
    if (this.desconocidaSinResolver()) {
      this.router.events
        .pipe(
          filter((e) => e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError),
          take(1),
          takeUntilDestroyed(this.destroyRef)
        )
        .subscribe(() => this.desconocidaSinResolver.set(false));
    }
    if (this.rutaPanel()) {
      this.evaluarSesionPanel();
    }
    if (this.conMetaPlantilla || !this.navegador) {
      // Host de la web por plantilla: ni aviso ni GA4, y la decisión guardada no se aplica en ninguna ruta. Prerender
      // (servidor): tampoco; el navegador lee la decisión y pinta el aviso al arrancar.
      return;
    }
    // La decisión guardada se vuelve a aplicar igual que al pulsar el botón (volver a guardarla no cambia nada).
    const stored = this.getStored();
    if (stored === 'accepted') {
      this.acceptCookies();
      return;
    }
    if (stored === 'rejected') {
      this.rejectCookies();
      return;
    }
    this.showCookieBanner = true;
  }

  /** Una ruta sin prefijo de gestión que se declara del panel con `data.panelNuevo` (el 404 del panel, 8b-M2b). */
  private rutaMarcadaComoPanel(): boolean {
    let ruta = this.router.routerState.snapshot.root;
    while (ruta.firstChild) {
      ruta = ruta.firstChild;
    }
    return ruta.data?.['panelNuevo'] === true;
  }

  /** Una ruta de la web por plantilla (`data.webPlantilla`, fase4-web-plan.md §3.2). */
  private rutaMarcadaComoPlantilla(): boolean {
    let ruta = this.router.routerState.snapshot.root;
    while (ruta.firstChild) {
      ruta = ruta.firstChild;
    }
    return ruta.data?.['webPlantilla'] === true;
  }

  /**
   * Una ruta que pinta su propia cabecera y su propio pie (`data.sinMarcoGlobal`). Manda la marca más cercana a la hoja:
   * con `paramsInheritanceStrategy: 'emptyOnly'` las hijas con camino (`userpage/clases`) no heredan la `data` del padre
   * (el marco del área nueva), así que de la raíz a la hoja se queda la última ruta que la declare. Con la meta de la
   * web por plantilla solo cuenta `data.sinMarcoGlobalEnPlantilla`, la de las cinco pantallas de acceso: son comunes a
   * todas las escuelas y su marco ya lleva la marca de la del Host. Las demás siguen allí con la cabecera y el pie.
   */
  private rutaMarcadaSinMarcoGlobal(): boolean {
    const clave = this.conMetaPlantilla ? 'sinMarcoGlobalEnPlantilla' : 'sinMarcoGlobal';
    let ruta = this.router.routerState.snapshot.root;
    let marca: unknown = ruta.data?.[clave];
    while (ruta.firstChild) {
      ruta = ruta.firstChild;
      marca = ruta.data?.[clave] ?? marca;
    }
    return marca === true;
  }

  private alCambiarDeRuta(url: string): void {
    this.rutaPlantilla.set(this.conMetaPlantilla && this.rutaMarcadaComoPlantilla());
    this.sinMarcoGlobal.set(this.rutaMarcadaSinMarcoGlobal());
    this.rutaPanel.set(esRutaDelPanel(url) || this.rutaMarcadaComoPanel());
    if (this.rutaPanel()) {
      this.evaluarSesionPanel();
    }
  }

  /**
   * Mira la sesión al entrar en cada ruta del panel (los permisos están en caché: solo hay petición tras
   * `reiniciar()`) y al entrar o salir de una cuenta. Los servicios se piden aquí, no al crear el componente: fuera del
   * panel no se pide nada. Cabecera nueva con gestión, profesor o responsable en la escuela (decisión 326, R6; sin interruptor desde
   * 8b-Z) y la hoja `panel-nuevo.css` cargada. Las familias y la plataforma siguen con la de hoy. Falla cerrado.
   * Mientras no hay respuesta, el hueco. Una respuesta válida guarda o borra el recordatorio (que solo sirve en la carga
   * directa de una URL desconocida); un error no lo toca; cerrar sesión lo borra y pasa a lo de hoy.
   */
  private evaluarSesionPanel(): void {
    if (!this.evaluar$) {
      const permisos = this.injector.get(PermisosSesionService);
      const estilos = this.injector.get(EstilosPanelService);
      const evaluar$ = (this.evaluar$ = new Subject<void>());
      evaluar$
        .pipe(
          switchMap(() =>
            permisos.obtener().pipe(
              take(1),
              map(
                (p) =>
                  (p?.roles ?? []).some((rol) => rol === 'PROPIETARIO' || rol === 'ADMINISTRADOR' || rol === 'PROFESOR') ||
                  !!p?.capacidades?.includes('PANEL_SEDE')
              ),
              switchMap((activo) => {
                this.recordar(activo);
                if (!activo) {
                  return of(false);
                }
                const carga = estilos.cargar();
                let fallo = false;
                carga.catch(() => {
                  fallo = true;
                });
                // esperarEstilos resuelve siempre (carga, error o tope): un error de la hoja sigue dando «lo de hoy».
                return from(esperarEstilos(carga).then(() => !fallo));
              }),
              catchError(() => of(false))
            )
          ),
          takeUntilDestroyed(this.destroyRef)
        )
        .subscribe((v) => this.encendido.set(v));
      this.injector
        .get(AuthenticationService)
        .usuarioLogueadoCambio.pipe(skip(1), takeUntilDestroyed(this.destroyRef))
        .subscribe((logueado) => {
          if (!logueado) {
            // Sin sesión no hay panel: lo de hoy ya, sin hueco hasta el 401 de permisos.
            this.encendido.set(false);
            this.recordar(false);
          } else if (this.encendido() === false) {
            // Volver a entrar sin recargar: de nuevo «no se sabe» (hueco en gestión) hasta que lleguen permisos y hoja.
            this.encendido.set(null);
          }
          if (this.rutaPanel()) {
            evaluar$.next();
          }
        });
    }
    this.evaluar$.next();
  }

  private recordar(encendido: boolean): void {
    this.recordado.set(encendido);
    recordatorio((s) => (encendido ? s.setItem(RECORDATORIO_PANEL, '1') : s.removeItem(RECORDATORIO_PANEL)));
  }

  acceptCookies(): void {
    if (this.conMetaPlantilla) {
      return; // sin aviso nadie lo llama; por si acaso, nada de GA4 de Moiskimdo en el host de una plantilla
    }
    this.setStored('accepted');
    this.desactivarGa(false);
    this.applyConsent(true);
    this.enableAnalytics();
    this.showCookieBanner = false;
  }

  /**
   * Rechazar, también desde «Configurar cookies» tras aceptar (decisión 250). Si gtag.js ya estaba cargado, el
   * `consent update` denegado y `ga-disable-<id>` hacen que deje de mandar hasta recargar; además se borran las
   * cookies _ga* que hubiera escrito.
   */
  rejectCookies(): void {
    if (this.conMetaPlantilla) {
      return;
    }
    this.setStored('rejected');
    this.applyConsent(false);
    this.desactivarGa(true);
    this.analiticaActiva = false;
    borrarCookiesGa(this.document);
    this.showCookieBanner = false;
  }

  private desactivarGa(desactivar: boolean): void {
    (globalThis as any)[`ga-disable-${this.measurementId}`] = desactivar;
  }

  private applyConsent(granted: boolean): void {
    const globalAny = globalThis as any;
    const update = {
      ad_storage: 'denied',
      analytics_storage: granted ? 'granted' : 'denied',
      functionality_storage: 'granted',
      security_storage: 'granted',
    };
    if (typeof globalAny.gtag === 'function') {
      globalAny.gtag('consent', 'update', update);
    } else {
      globalAny.dataLayer = globalAny.dataLayer || [];
      globalAny.dataLayer.push(['consent', 'update', update]);
    }
  }

  /**
   * El page_view automático de `config` usaría la URL de la barra, que en el arranque aún puede llevar `?token=`
   * (restablecer contraseña, invitación). Se desactiva y cada page_view se manda a mano con la URL sin el token.
   * Este `config` es el primero que ve gtag.js (consentimiento básico, decisión 233: el script se carga aquí, tras
   * aceptar) y ya lleva el page_location sin token. Lo que fija la página de los hits siguientes es el `set` de
   * page_location (`fijarPagina`).
   */
  private enableAnalytics(): void {
    const href = urlSinToken(globalThis.location?.href ?? '');
    const config = { anonymize_ip: true, send_page_view: false, page_location: href };
    this.gtag('js', new Date());
    this.gtag('config', this.measurementId, config);
    this.analiticaActiva = true;
    this.fijarPagina(href);
    this.enviarPageView(href);
    this.cargarScript();
  }

  /** gtag.js procesa al cargar la cola de dataLayer (consentimiento, config, set, page_view) en orden. */
  private cargarScript(): void {
    cargarScriptGtag(this.document, this.measurementId);
  }

  /** Fija la página de todos los hits siguientes de gtag.js; `set` no manda nada por sí mismo. */
  private fijarPagina(pagina: string): void {
    this.gtag('set', { page_location: urlSinToken(pagina) });
  }

  /** Manda el page_view de la página ya fijada con `fijarPagina`. */
  private enviarPageView(href: string): void {
    const pagina = urlSinToken(href);
    if (pagina === this.ultimaPagina) {
      return; // la navegación inicial (o quitar el token de la barra) no cuenta otra visita
    }
    this.ultimaPagina = pagina;
    let ruta = pagina;
    try {
      const url = new URL(pagina);
      ruta = url.pathname + url.search;
    } catch {
      // se manda tal cual
    }
    this.gtag('event', 'page_view', { page_location: pagina, page_path: ruta });
  }

  private gtag(...args: unknown[]): void {
    const globalAny = globalThis as any;
    if (typeof globalAny.gtag === 'function') {
      globalAny.gtag(...args);
    } else {
      globalAny.dataLayer = globalAny.dataLayer || [];
      globalAny.dataLayer.push(args);
    }
  }

  private getStored(): string | null {
    try {
      return localStorage.getItem(this.storageKey);
    } catch {
      return null;
    }
  }

  private setStored(value: string): void {
    try {
      localStorage.setItem(this.storageKey, value);
    } catch {
      // ignore
    }
  }
}
