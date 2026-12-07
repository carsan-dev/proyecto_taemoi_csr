import { isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  NgZone,
  OnDestroy,
  PLATFORM_ID,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { EscaparateIntroService } from '../escaparate-intro/escaparate-intro.service';
import { EscaparateReservaService } from '../escaparate-reserva.service';
import {
  baseFachada,
  baseInterior,
  Capa,
  CONSULTA_MOVIL,
  Encuadre,
  Escena,
  estadoTexto,
  fotograma,
  FotosListas,
  montarEscena,
  pasoInercia,
  progresoPuerta,
  relativaABase,
  TODAS_LISTAS,
  UMBRAL_INERCIA,
} from './escaparate-puerta.animacion';

/** Duración de un cuadro a 60 Hz (ms): el paso con el que arranca la inercia tras estar en reposo. */
const CUADRO_MS = 1000 / 60;

/** Tope de espera al reposo para pedir las fotos del paso (ms): llegan antes de que se baje hasta ellas. */
const ESPERA_REPOSO_MS = 1500;

/** Las fotos del paso, en el orden en que se piden y se apilan. */
export type PasoPuerta = keyof FotosListas;
const PASOS: readonly PasoPuerta[] = ['umbral', 'tatami'];

/** El titular, palabra a palabra y letra a letra (las letras se juntan al bajar). */
const TITULAR = 'Pasa al tatami.';

/** Redondeo para no escribir en el estilo decimales que no se ven. */
const redondear = (v: number, decimales: number) => {
  const f = 10 ** decimales;
  return Math.round(v * f) / f || 0;
};

const transformar = (t: Capa) =>
  `translate(${redondear(t.x, 2)}px, ${redondear(t.y, 2)}px) scale(${redondear(t.escala, 5)})`;

/** `navigator.connection` (Network Information API) aún no está en los tipos de TypeScript. */
type NavegadorConConexion = Navigator & { connection?: { saveData?: boolean } };

/**
 * «La puerta»: la fachada nítida a pantalla completa, con la hoja pequeña abierta, y, con el scroll, un solo travelling
 * hacia delante que entra en la escuela (el clip aprobado): una cámara en perspectiva atraviesa la fachada (su hueco es
 * transparente), el umbral de cristal (su paso, recortado hasta el suelo) y se detiene en el tatami. La matemática es
 * la de la animación (`fotograma`); aquí solo se mide y se pinta. Al cargar, la portada aparece ya quieta en su encuadre:
 * la cámara solo se mueve con el scroll. El contenedor alto, el escenario pegajoso y la entrada animada del titular, del
 * botón y del vaivén de la pista van en la hoja de estilos.
 * El bucle (scroll pasivo fuera de la zona, un requestAnimationFrame por fotograma) es el de la home, que en el mismo
 * fotograma mide la puerta para la cabecera y la llama: primero se lee (`progreso`, `bordeSuperiorCta`) y luego se
 * escribe (`pintar`).
 *
 * Lo que se pinta no salta al progreso del scroll: lo persigue con inercia (`pasoInercia`), en un requestAnimationFrame
 * propio que solo vive mientras no se ha asentado. Solo se tocan `transform` y `opacity` (y `will-change`, ver abajo).
 *
 * Las dos fotos del interior se piden en reposo tras la carga, una detrás de otra, y cada una se decodifica
 * (`img.decode()`) antes de darla por lista; mientras falta alguna, la cámara no pasa de la fachada (por el hueco solo se
 * ve el fondo oscuro). Si la introducción de la home está en pantalla, no se piden hasta que acaba: pedirlas,
 * decodificarlas y subirlas a la GPU mientras se tiende el cinturón le daba paradas de 150–250 ms. Con las dos listas, los tres planos llevan `will-change` ya arriba, antes del primer scroll, y lo
 * conservan siempre, también al llegar al final: así el navegador sube las fotos grandes a la GPU mientras se mira la
 * portada y no en los primeros fotogramas del recorrido (en frío daban tirones de 100–200 ms; medido con trazas de
 * Chrome), y al asentarse no se rehacen las capas (eso dejaba en Android un fotograma sin el tatami). Con menos movimiento o ahorro de datos no hay
 * recorrido: la fachada fija con el titular y el botón, sin entrada animada, y el interior (umbral y tatami) fijo tras el
 * hueco, colocado una sola vez como en el fotograma 0.
 */
@Component({
  selector: 'app-escaparate-puerta',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-puerta.component.html',
  styleUrl: './escaparate-puerta.component.scss',
  host: { '[class.sin-recorrido]': 'sinRecorrido' },
})
export class EscaparatePuertaComponent implements OnDestroy {
  private readonly reserva = inject(EscaparateReservaService);
  private readonly intro = inject(EscaparateIntroService);
  private readonly zone = inject(NgZone);

  private readonly puerta = viewChild.required<ElementRef<HTMLElement>>('puerta');
  private readonly escenario = viewChild.required<ElementRef<HTMLElement>>('escenario');
  private readonly fachada = viewChild.required<ElementRef<HTMLElement>>('fachada');
  private readonly umbral = viewChild<ElementRef<HTMLElement>>('umbral');
  private readonly tatami = viewChild<ElementRef<HTMLElement>>('tatami');
  private readonly penumbra = viewChild.required<ElementRef<HTMLElement>>('penumbra');
  private readonly destello = viewChild.required<ElementRef<HTMLElement>>('destello');
  private readonly titular = viewChild.required<ElementRef<HTMLElement>>('titular');
  private readonly letrasTitular = viewChild.required<ElementRef<HTMLElement>>('letrasTitular');
  private readonly nombre = viewChild.required<ElementRef<HTMLElement>>('nombre');
  private readonly aviso = viewChild.required<ElementRef<HTMLElement>>('aviso');
  private readonly cta = viewChild.required<ElementRef<HTMLElement>>('cta');

  /** Con menos movimiento o ahorro de datos: la fachada fija, sin recorrido ni fotos del interior. */
  readonly sinRecorrido: boolean;
  /** Las letras de «Pasa al tatami.», por palabras. */
  readonly palabrasTitular: readonly (readonly string[])[] = TITULAR.split(' ').map((p) => [...p]);
  /** Ancho para el que se colocaron las letras del titular (si cambia, cambian las líneas). */
  private anchoLetras = -1;

  /** Cuántas fotos del interior se han pedido ya (0–2, en orden: umbral, tatami). */
  readonly pedidas = signal(0);
  /** Las fotos del interior que ya han llegado. */
  private readonly listas: FotosListas = { umbral: false, tatami: false };
  /** Las fotos del interior que ya se están decodificando (un segundo `load` no las vuelve a decodificar). */
  private readonly decodificando = new Set<PasoPuerta>();

  /** La consulta de las fotos verticales: se lee en cada pintado (girar la pantalla cambia de foto y de medidas). */
  private consultaMovil: MediaQueryList | undefined;

  /** Progreso que pide el scroll y progreso pintado (null hasta el primer pintado, que no lleva inercia). */
  private objetivo = 0;
  private pintado: number | null = null;
  private instante = 0;
  private rafInercia = 0;

  private anchoEscenario = 0;
  private altoEscenario = 0;
  /** La escena montada para el encuadre y las medidas actuales (se rehace solo si cambian). */
  private escena: Escena | undefined;
  /** Los tres planos llevan `will-change`. */
  private capasPreparadas = false;
  private avisoQuieto = false;
  private destruido = false;
  private reposo = 0;
  private readonly alCargar = () => this.esperarReposo();

  /** En el servidor (prerender) no hay fotogramas ni scroll: la puerta se pinta quieta. */
  private readonly navegador = isPlatformBrowser(inject(PLATFORM_ID)) && typeof window !== 'undefined';

  constructor() {
    const navegador = this.navegador;
    const consulta = (q: string) => (navegador ? (globalThis.matchMedia?.(q).matches ?? false) : false);
    const ahorroDatos = navegador && (globalThis.navigator as NavegadorConConexion | undefined)?.connection?.saveData === true;
    this.sinRecorrido = consulta('(prefers-reduced-motion: reduce)') || ahorroDatos;
    if (navegador) {
      this.consultaMovil = globalThis.matchMedia?.(CONSULTA_MOVIL);
      if (this.sinRecorrido) {
        // Fijo: el interior se pide ya y se coloca una sola vez, como en el fotograma 0.
        this.pedidas.set(PASOS.length);
        afterNextRender(() => this.colocarInteriorFijo());
      } else {
        afterNextRender(() => {
          this.colocarLetrasTitular();
          // Con la letra buena las líneas pueden cambiar: se vuelven a colocar al cargar las fuentes.
          globalThis.document?.fonts?.ready.then(() => !this.destruido && this.colocarLetrasTitular());
          // Tras la introducción, si está en pantalla (sin ella, enseguida).
          this.intro.alAcabar(() => this.pedirFotosTrasCarga());
        });
      }
    }
  }

  ngOnDestroy(): void {
    this.destruido = true;
    if (this.navegador) {
      cancelAnimationFrame(this.rafInercia);
    }
    if (this.reposo) {
      globalThis.cancelIdleCallback?.(this.reposo);
    }
    globalThis.removeEventListener?.('load', this.alCargar);
  }

  pedirClase(): void {
    this.reserva.irAReserva();
  }

  /**
   * Llegó (o falló) una foto del interior: se pide la siguiente y, si llegó, se decodifica y se repinta con ella. Sin
   * recorrido no se decodifica aparte: la foto queda fija y el navegador la decodifica al pintarla.
   */
  fotoTerminada(paso: PasoPuerta, llego: boolean): void {
    if (this.destruido) {
      return;
    }
    const siguiente = PASOS.indexOf(paso) + 2;
    if (siguiente <= PASOS.length && this.pedidas() < siguiente) {
      this.pedidas.set(siguiente);
    }
    if (!llego || this.decodificando.has(paso) || this.sinRecorrido) {
      return;
    }
    this.decodificando.add(paso);
    const imagen = this[paso]()?.nativeElement.querySelector('img');
    // Si la decodificación falla, la foto se usa igual (el navegador la decodificará al pintarla).
    const decodificada = imagen?.decode ? imagen.decode().catch(() => undefined) : Promise.resolve();
    decodificada.then(() => this.fotoLista(paso));
  }

  private fotoLista(paso: PasoPuerta): void {
    if (this.destruido || this.listas[paso]) {
      return;
    }
    this.listas[paso] = true;
    if (this.pintado !== null) {
      this.pintarCapas(this.pintado);
    } else if (this.interiorListo()) {
      this.prepararCapas(true);
    }
  }

  private interiorListo(): boolean {
    return this.listas.umbral && this.listas.tatami;
  }

  /** `will-change` en los tres planos: se pone o se quita solo cuando cambia. */
  private prepararCapas(preparar: boolean): void {
    if (preparar === this.capasPreparadas) {
      return;
    }
    this.capasPreparadas = preparar;
    const cambio = preparar ? 'transform, opacity' : '';
    for (const plano of [this.fachada(), this.umbral(), this.tatami()]) {
      if (plano) {
        plano.nativeElement.style.willChange = cambio;
      }
    }
  }

  /** Progreso del scroll dentro de la puerta (0–1), o null si no hay recorrido. Solo lee. */
  progreso(): number | null {
    const puerta = this.puerta().nativeElement;
    const escenario = this.escenario().nativeElement;
    this.medir();
    return progresoPuerta(puerta.getBoundingClientRect().top, puerta.offsetHeight, escenario.offsetHeight);
  }

  /** Borde superior del botón del héroe en la pantalla: la home vuelve sólida la cabecera antes de que llegue a ella. */
  bordeSuperiorCta(): number {
    return this.cta().nativeElement.getBoundingClientRect().top;
  }

  /** Pide pintar el progreso p. La primera vez se pinta tal cual; después, con inercia hacia p. */
  pintar(p: number | null): void {
    if (p === null || this.sinRecorrido || this.destruido || !this.navegador) {
      return;
    }
    this.objetivo = p;
    const ahora = performance.now();
    if (!this.rafInercia) {
      // En reposo, el último paso es de hace mucho: el primero de un movimiento nuevo cuenta como un solo cuadro.
      this.instante = ahora - CUADRO_MS;
    }
    this.avanzar(ahora);
  }

  /** Un paso de la inercia hasta `ahora`: pinta el progreso suavizado y sigue en el próximo fotograma si no ha llegado. */
  private avanzar(ahora: number): void {
    let p = this.pintado === null ? this.objetivo : pasoInercia(this.pintado, this.objetivo, ahora - this.instante);
    if (Math.abs(this.objetivo - p) < UMBRAL_INERCIA) {
      p = this.objetivo;
    }
    this.pintado = p;
    this.instante = ahora;
    this.pintarCapas(p);
    if (p !== this.objetivo) {
      this.programarInercia();
    }
  }

  /** Fuera de la zona: el bucle de la inercia solo toca estilos. */
  private programarInercia(): void {
    if (this.rafInercia) {
      return;
    }
    this.zone.runOutsideAngular(() => {
      this.rafInercia = requestAnimationFrame(() => {
        this.rafInercia = 0;
        if (!this.destruido) {
          this.avanzar(performance.now());
        }
      });
    });
  }

  /**
   * Sin recorrido: el umbral y el tatami detrás del hueco de la fachada, en su sitio del fotograma 0 (sin balanceo),
   * escritos una sola vez. Sin escuchas de scroll ni de cambio de tamaño, sin requestAnimationFrame y sin will-change.
   */
  private colocarInteriorFijo(): void {
    if (this.destruido) {
      return;
    }
    this.medir();
    if (!this.anchoEscenario || !this.altoEscenario) {
      return;
    }
    const escena = this.escenaActual();
    const f = fotograma(escena, 0, TODAS_LISTAS, false);
    this.pintarPlano(this.umbral()?.nativeElement.style, f.umbral, baseInterior(escena, 'umbral'));
    this.pintarPlano(this.tatami()?.nativeElement.style, f.tatami, baseInterior(escena, 'tatami'));
  }

  /**
   * Coloca cada letra del titular respecto al centro de SU línea (`--d`, de −0,5 a 0,5): arriba del todo están
   * separadas hasta 0,8 em en los extremos y se juntan al bajar (boceto «fase2-texto-animado»). Primero lee, luego escribe.
   */
  private colocarLetrasTitular(): void {
    const caja = this.letrasTitular().nativeElement;
    const letras = Array.from(caja.querySelectorAll<HTMLElement>('.letra-j'));
    for (const l of letras) {
      l.style.removeProperty('--d');
    }
    const lineas = new Map<number, HTMLElement[]>();
    for (const l of letras) {
      const y = Math.round(l.offsetTop);
      lineas.set(y, [...(lineas.get(y) ?? []), l]);
    }
    for (const fila of lineas.values()) {
      const n = fila.length;
      fila.forEach((l, i) => l.style.setProperty('--d', n > 1 ? (i / (n - 1) - 0.5).toFixed(3) : '0'));
    }
    this.anchoLetras = this.anchoEscenario;
  }

  /** Tras la carga de la página (sin competir con la fachada), en el primer reposo del navegador. */
  private pedirFotosTrasCarga(): void {
    if (this.destruido) {
      return;
    }
    if (document.readyState === 'complete') {
      this.esperarReposo();
    } else {
      globalThis.addEventListener('load', this.alCargar, { once: true });
    }
  }

  private esperarReposo(): void {
    if (this.destruido || this.reposo) {
      return;
    }
    const pedir = () => {
      this.reposo = 0;
      if (!this.destruido) {
        this.zone.run(() => this.pedidas.set(Math.max(this.pedidas(), 1)));
      }
    };
    this.zone.runOutsideAngular(() => {
      if (typeof globalThis.requestIdleCallback === 'function') {
        this.reposo = globalThis.requestIdleCallback(pedir, { timeout: ESPERA_REPOSO_MS });
      } else {
        setTimeout(pedir, 200);
      }
    });
  }

  /** Mide el escenario (con decimales: la fachada de partida se encuadra con cqw y cqh) y rehace la escena si cambia. */
  private medir(): void {
    const caja = this.escenario().nativeElement.getBoundingClientRect();
    this.anchoEscenario = caja.width;
    this.altoEscenario = caja.height;
  }

  private escenaActual(): Escena {
    const encuadre: Encuadre = this.consultaMovil?.matches ? 'movil' : 'escritorio';
    const e = this.escena;
    if (!e || e.encuadre !== encuadre || e.ancho !== this.anchoEscenario || e.alto !== this.altoEscenario) {
      this.escena = montarEscena(encuadre, this.anchoEscenario, this.altoEscenario);
    }
    return this.escena as Escena;
  }

  private pintarPlano(estilo: CSSStyleDeclaration | undefined, capa: Capa, base: Capa, lista = true): void {
    if (!estilo) {
      return;
    }
    if (!capa.visible || !lista) {
      estilo.opacity = '0';
      return;
    }
    estilo.transform = transformar(relativaABase(capa, base));
    estilo.opacity = '1';
  }

  private pintarCapas(p: number): void {
    // Lecturas antes de cualquier escritura.
    if (!this.anchoEscenario || !this.altoEscenario) {
      this.medir();
    }
    if (!this.anchoEscenario || !this.altoEscenario) {
      return;
    }
    const escena = this.escenaActual();
    if (this.anchoLetras !== this.anchoEscenario) {
      this.colocarLetrasTitular();
    }
    const f = fotograma(escena, p, this.listas);
    const texto = estadoTexto(p);

    const capas = {
      fachada: this.fachada().nativeElement.style,
      umbral: this.umbral()?.nativeElement.style,
      tatami: this.tatami()?.nativeElement.style,
    };

    // Con el interior listo, desde arriba del todo (preparadas antes del primer scroll) y, una vez en marcha, ya siempre:
    // también al asentarse en el final. Soltarlas ahí rehacía la capa del escenario y Chrome en Android pintaba un
    // fotograma sin ella (el tatami desaparecía con el recorrido ya quieto); el tatami quieto se ve igual de nítido con
    // su capa.
    this.prepararCapas(p > 0 || this.interiorListo());
    if (p > 0 && !this.avisoQuieto) {
      // El vaivén es el único bucle: se para con el primer scroll y no vuelve.
      this.avisoQuieto = true;
      this.aviso().nativeElement.classList.add('quieto');
    }

    this.pintarPlano(capas.fachada, f.fachada, baseFachada(escena));
    this.pintarPlano(capas.umbral, f.umbral, baseInterior(escena, 'umbral'), this.listas.umbral);
    this.pintarPlano(capas.tatami, f.tatami, baseInterior(escena, 'tatami'), this.listas.tatami);
    this.penumbra().nativeElement.style.opacity = `${redondear(f.penumbra, 3)}`;
    this.destello().nativeElement.style.opacity = `${redondear(f.destello, 3)}`;

    const titular = this.titular().nativeElement.style;
    titular.opacity = `${redondear(texto.titular.opacidad, 3)}`;
    titular.transform = `translateY(${redondear(texto.titular.desplazamiento, 2)}px)`;
    const letras = this.letrasTitular().nativeElement.style;
    letras.setProperty('--j', `${redondear(1 - texto.titular.junta, 3)}`);
    letras.transform = `scale(${redondear(texto.titular.escala, 4)})`;
    const nombre = this.nombre().nativeElement.style;
    nombre.opacity = `${redondear(texto.nombre.opacidad, 3)}`;
    nombre.transform = `scale(${redondear(texto.nombre.escala, 4)})`;
    this.aviso().nativeElement.style.opacity = `${redondear(texto.aviso.opacidad, 3)}`;
  }
}
