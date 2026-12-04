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

import { EscaparateReservaService } from '../escaparate-reserva.service';
import {
  acercamientoFachada,
  ASPECTO_FACHADA,
  CONSULTA_MOVIL,
  Encuadre,
  EstadoPuerta,
  estadoPuerta,
  HUECO,
  huecoEnPantalla,
  pasoInercia,
  progresoPuerta,
  UMBRAL_INERCIA,
} from './escaparate-puerta.animacion';

/** Duración de un cuadro a 60 Hz (ms): el paso con el que arranca la inercia tras estar en reposo. */
const CUADRO_MS = 1000 / 60;

/** Tope de espera al reposo para pedir el interior (ms): llega antes de que se baje hasta el tatami. */
const ESPERA_REPOSO_MS = 1500;

/** Redondeo para no escribir en el estilo decimales que no se ven. */
const redondear = (v: number, decimales: number) => {
  const f = 10 ** decimales;
  return Math.round(v * f) / f || 0;
};

/** `navigator.connection` (Network Information API) aún no está en los tipos de TypeScript. */
type NavegadorConConexion = Navigator & { connection?: { saveData?: boolean } };

/**
 * «La puerta»: la fachada nítida a pantalla completa y, con el scroll, el paso por el hueco de la puerta hasta el
 * tatami. El contenedor alto y el escenario pegajoso van en la hoja de estilos, igual que la entrada animada al cargar
 * (acercamiento lento de la foto, titular, botón, Maki y el vaivén de la pista); aquí solo se mide y se pinta. El bucle
 * (scroll pasivo fuera de la zona, un requestAnimationFrame por fotograma) es el de la home, que en el mismo fotograma
 * mide la puerta para la cabecera y la llama: primero se lee (`progreso`, `bordeSuperiorCta`) y luego se escribe
 * (`pintar`).
 *
 * Lo que se pinta no salta al progreso del scroll: lo persigue con inercia (`pasoInercia`), en un requestAnimationFrame
 * propio que solo vive mientras no se ha asentado. Solo se tocan `transform` y `opacity` (y `will-change` mientras dura
 * el recorrido).
 *
 * Con menos movimiento o ahorro de datos no hay recorrido: la fachada fija con el titular y el botón, sin entrada
 * animada y sin pedir el interior.
 */
@Component({
  selector: 'app-escaparate-puerta',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-puerta.component.html',
  styleUrl: './escaparate-puerta.component.scss',
  host: { '[class.sin-recorrido]': 'sinRecorrido' },
})
export class EscaparatePuertaComponent implements OnDestroy {
  private readonly reserva = inject(EscaparateReservaService);
  private readonly zone = inject(NgZone);

  private readonly puerta = viewChild.required<ElementRef<HTMLElement>>('puerta');
  private readonly escenario = viewChild.required<ElementRef<HTMLElement>>('escenario');
  private readonly fachada = viewChild.required<ElementRef<HTMLElement>>('fachada');
  private readonly interior = viewChild<ElementRef<HTMLElement>>('interior');
  private readonly negro = viewChild<ElementRef<HTMLElement>>('negro');
  private readonly titular = viewChild.required<ElementRef<HTMLElement>>('titular');
  private readonly nombre = viewChild.required<ElementRef<HTMLElement>>('nombre');
  private readonly maki = viewChild.required<ElementRef<HTMLElement>>('maki');
  private readonly aviso = viewChild.required<ElementRef<HTMLElement>>('aviso');
  private readonly cta = viewChild.required<ElementRef<HTMLElement>>('cta');

  /** Con menos movimiento o ahorro de datos: la fachada fija, sin recorrido ni interior. */
  readonly sinRecorrido: boolean;
  /** Se pide la foto del tatami (en reposo, tras la carga de la página). */
  readonly interiorPedido = signal(false);

  /** La consulta de las fotos verticales: se lee en cada pintado (girar la pantalla cambia de foto y de hueco). */
  private consultaMovil: MediaQueryList | undefined;

  /** Progreso que pide el scroll y progreso pintado (null hasta el primer pintado, que no lleva inercia). */
  private objetivo = 0;
  private pintado: number | null = null;
  private instante = 0;
  private rafInercia = 0;

  private anchoEscenario = 0;
  private altoEscenario = 0;
  /** Último origen escrito para el acercamiento de entrada (no se reescribe si no cambia). */
  private origen = '';
  private enRecorrido = false;
  private avisoQuieto = false;
  private destruido = false;
  private reposo = 0;
  private readonly alCargar = () => this.esperarReposo();

  constructor() {
    const navegador = isPlatformBrowser(inject(PLATFORM_ID)) && typeof window !== 'undefined';
    const consulta = (q: string) => (navegador ? (globalThis.matchMedia?.(q).matches ?? false) : false);
    const ahorroDatos = navegador && (globalThis.navigator as NavegadorConConexion | undefined)?.connection?.saveData === true;
    this.sinRecorrido = consulta('(prefers-reduced-motion: reduce)') || ahorroDatos;
    if (navegador && !this.sinRecorrido) {
      this.consultaMovil = globalThis.matchMedia?.(CONSULTA_MOVIL);
      afterNextRender(() => this.pedirInteriorTrasCarga());
    }
  }

  ngOnDestroy(): void {
    this.destruido = true;
    cancelAnimationFrame(this.rafInercia);
    if (this.reposo) {
      globalThis.cancelIdleCallback?.(this.reposo);
    }
    globalThis.removeEventListener?.('load', this.alCargar);
  }

  pedirClase(): void {
    this.reserva.irAReserva();
  }

  /** Progreso del scroll dentro de la puerta (0–1), o null si no hay recorrido. Solo lee. */
  progreso(): number | null {
    const puerta = this.puerta().nativeElement;
    const escenario = this.escenario().nativeElement;
    this.anchoEscenario = escenario.clientWidth;
    this.altoEscenario = escenario.offsetHeight;
    return progresoPuerta(puerta.getBoundingClientRect().top, puerta.offsetHeight, this.altoEscenario);
  }

  /** Borde superior del botón del héroe en la pantalla: la home vuelve sólida la cabecera antes de que llegue a ella. */
  bordeSuperiorCta(): number {
    return this.cta().nativeElement.getBoundingClientRect().top;
  }

  /** Pide pintar el progreso p. La primera vez se pinta tal cual; después, con inercia hacia p. */
  pintar(p: number | null): void {
    if (p === null || this.sinRecorrido || this.destruido) {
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
    this.pintarCapas(p, estadoPuerta(p));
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

  /** Tras la carga de la página (sin competir con la fachada), en el primer reposo del navegador. */
  private pedirInteriorTrasCarga(): void {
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
        this.zone.run(() => this.interiorPedido.set(true));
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

  private pintarCapas(p: number, e: EstadoPuerta): void {
    if (!this.anchoEscenario || !this.altoEscenario) {
      const escenario = this.escenario().nativeElement;
      this.anchoEscenario = escenario.clientWidth;
      this.altoEscenario = escenario.offsetHeight;
    }
    const encuadre: Encuadre = this.consultaMovil?.matches ? 'movil' : 'escritorio';
    const hueco = huecoEnPantalla(this.anchoEscenario, this.altoEscenario, ASPECTO_FACHADA[encuadre], HUECO[encuadre]);

    // El acercamiento lento de la entrada se centra en el hueco: así nunca lo aparta del recorrido.
    const origen = `${redondear(hueco.cx, 1)}px ${redondear(hueco.cy, 1)}px`;
    if (origen !== this.origen) {
      this.origen = origen;
      this.escenario().nativeElement.style.setProperty('--origen', origen);
    }

    const enRecorrido = p > 0 && p < 1;
    const interior = this.interior()?.nativeElement.style;
    if (enRecorrido !== this.enRecorrido) {
      this.enRecorrido = enRecorrido;
      this.fachada().nativeElement.style.willChange = enRecorrido ? 'transform' : '';
      if (interior) {
        interior.willChange = enRecorrido ? 'transform, opacity' : '';
      }
    }
    if (p > 0 && !this.avisoQuieto) {
      // El vaivén es el único bucle: se para con el primer scroll y no vuelve.
      this.avisoQuieto = true;
      this.aviso().nativeElement.classList.add('quieto');
    }

    const t = acercamientoFachada(e.acercamiento, hueco, this.anchoEscenario, this.altoEscenario);
    const fachada = this.fachada().nativeElement.style;
    fachada.transform = `translate(${redondear(t.x, 2)}px, ${redondear(t.y, 2)}px) scale(${redondear(t.escala, 4)})`;
    fachada.opacity = `${e.fachada.opacidad}`;
    if (interior) {
      interior.opacity = `${redondear(e.interior.opacidad, 3)}`;
      interior.transform = `scale(${redondear(e.interior.escala, 4)})`;
    }
    const negro = this.negro()?.nativeElement.style;
    if (negro) {
      negro.opacity = `${redondear(e.velo.opacidad, 3)}`;
    }

    const titular = this.titular().nativeElement.style;
    titular.opacity = `${redondear(e.titular.opacidad, 3)}`;
    titular.transform = `translateY(${redondear(e.titular.desplazamiento, 2)}px)`;
    const nombre = this.nombre().nativeElement.style;
    nombre.opacity = `${redondear(e.nombre.opacidad, 3)}`;
    nombre.transform = `scale(${redondear(e.nombre.escala, 4)})`;
    const maki = this.maki().nativeElement.style;
    maki.opacity = `${redondear(e.maki.opacidad, 3)}`;
    maki.transform = `translateY(${redondear(e.maki.desplazamiento, 2)}px)`;
    this.aviso().nativeElement.style.opacity = `${redondear(e.aviso.opacidad, 3)}`;
  }
}
