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
  ABERTURA,
  aplicarAHueco,
  ASPECTO_FOTO,
  camaraFachada,
  CONSULTA_MOVIL,
  dentroDeVentana,
  Encuadre,
  ESCALA_ENTRADA,
  escalarEn,
  EstadoPuerta,
  estadoPuerta,
  FotosListas,
  HUECO,
  huecoEnPantalla,
  ORIGEN_TATAMI,
  ORIGEN_UMBRAL,
  pasoInercia,
  progresoPuerta,
  puntoEnPantalla,
  Transformacion,
  TransformacionLibre,
  UMBRAL_INERCIA,
  ventana,
  ventanaEnPantalla,
} from './escaparate-puerta.animacion';

/** Duración de un cuadro a 60 Hz (ms): el paso con el que arranca la inercia tras estar en reposo. */
const CUADRO_MS = 1000 / 60;

/** Tope de espera al reposo para pedir las fotos del paso (ms): llegan antes de que se baje hasta ellas. */
const ESPERA_REPOSO_MS = 1500;

/** Las fotos del paso, en el orden en que se piden y se apilan. */
export type PasoPuerta = keyof FotosListas;
const PASOS: readonly PasoPuerta[] = ['umbral', 'tatami'];

/** Redondeo para no escribir en el estilo decimales que no se ven. */
const redondear = (v: number, decimales: number) => {
  const f = 10 ** decimales;
  return Math.round(v * f) / f || 0;
};

const transformar = (t: Transformacion) =>
  `translate(${redondear(t.x, 2)}px, ${redondear(t.y, 2)}px) scale(${redondear(t.escala, 4)})`;

/** Ventanas y fotos dentro de ellas: escala distinta en cada eje (la ventana toma la forma de su abertura). */
const transformarLibre = (t: TransformacionLibre) =>
  `translate(${redondear(t.x, 2)}px, ${redondear(t.y, 2)}px) scale(${redondear(t.sx, 5)}, ${redondear(t.sy, 5)})`;

/** Por debajo de este ancho o alto (px) una ventana no se ve: se apaga en vez de escalar hacia cero. */
const VENTANA_MINIMA = 0.5;

/** `navigator.connection` (Network Information API) aún no está en los tipos de TypeScript. */
type NavegadorConConexion = Navigator & { connection?: { saveData?: boolean } };

/**
 * «La puerta»: la fachada nítida a pantalla completa, con la hoja pequeña abierta, y, con el scroll, el paso por la
 * puerta con tres fotos encadenadas (fachada, umbral, tatami), sin pantalla negra ni fundidos de foto entera: cada foto
 * nueva aparece dentro de una ventana (el hueco de la fachada, el paso del umbral) que crece hasta la pantalla. El contenedor alto y el escenario pegajoso
 * van en la hoja de estilos, igual que la entrada animada al cargar (acercamiento lento de la foto, titular, botón y el
 * vaivén de la pista); aquí solo se mide y se pinta. El bucle (scroll pasivo fuera de la zona, un
 * requestAnimationFrame por fotograma) es el de la home, que en el mismo fotograma mide la puerta para la cabecera y la
 * llama: primero se lee (`progreso`, `bordeSuperiorCta`) y luego se escribe (`pintar`).
 *
 * Lo que se pinta no salta al progreso del scroll: lo persigue con inercia (`pasoInercia`), en un requestAnimationFrame
 * propio que solo vive mientras no se ha asentado. Solo se tocan `transform` y `opacity` (y `will-change` mientras dura
 * el recorrido).
 *
 * Las dos fotos del paso se piden en reposo tras la carga, una detrás de otra; mientras una no llega, en su tramo se
 * mantiene la anterior. Con menos movimiento o ahorro de datos no hay recorrido: la fachada fija con el titular y el
 * botón, sin entrada animada y sin pedir las fotos del paso.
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
  private readonly imagenFachada = viewChild.required<ElementRef<HTMLElement>>('imagenFachada');
  private readonly ventanaUmbral = viewChild<ElementRef<HTMLElement>>('ventanaUmbral');
  private readonly umbral = viewChild<ElementRef<HTMLElement>>('umbral');
  private readonly ventanaTatami = viewChild<ElementRef<HTMLElement>>('ventanaTatami');
  private readonly tatami = viewChild<ElementRef<HTMLElement>>('tatami');
  private readonly titular = viewChild.required<ElementRef<HTMLElement>>('titular');
  private readonly nombre = viewChild.required<ElementRef<HTMLElement>>('nombre');
  private readonly aviso = viewChild.required<ElementRef<HTMLElement>>('aviso');
  private readonly cta = viewChild.required<ElementRef<HTMLElement>>('cta');

  /** Con menos movimiento o ahorro de datos: la fachada fija, sin recorrido ni fotos del paso. */
  readonly sinRecorrido: boolean;
  /** Cuántas fotos del paso se han pedido ya (0–2, en orden: umbral, tatami). */
  readonly pedidas = signal(0);
  /** Las fotos del paso que ya han llegado. */
  private readonly listas: FotosListas = { umbral: false, tatami: false };

  /** La consulta de las fotos verticales: se lee en cada pintado (girar la pantalla cambia de foto y de medidas). */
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
  /** El acercamiento de entrada ya llegó a su escala final: no hace falta volver a leerla. */
  private entradaAsentada = false;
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
      afterNextRender(() => this.pedirFotosTrasCarga());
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

  /** Llegó (o falló) una foto del paso: se pide la siguiente y, si llegó, se repinta con ella. */
  fotoTerminada(paso: PasoPuerta, llego: boolean): void {
    if (this.destruido) {
      return;
    }
    const siguiente = PASOS.indexOf(paso) + 2;
    if (siguiente <= PASOS.length && this.pedidas() < siguiente) {
      this.pedidas.set(siguiente);
    }
    if (llego && !this.listas[paso]) {
      this.listas[paso] = true;
      if (this.pintado !== null) {
        this.pintarCapas(this.pintado);
      }
    }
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

  /**
   * Escala actual del acercamiento lento de la entrada (1 → 1,06, centrado en el hueco): el hueco de la fachada se ve
   * así de grande y la ventana del umbral tiene que casar con él. Se lee mientras dura (12 s); después es fija.
   */
  private escalaEntrada(): number {
    if (this.entradaAsentada) {
      return ESCALA_ENTRADA;
    }
    const matriz = /matrix\(\s*([-\d.e]+)/.exec(getComputedStyle(this.imagenFachada().nativeElement).transform);
    const escala = matriz ? Number(matriz[1]) : 1;
    if (escala >= ESCALA_ENTRADA - 1e-4) {
      this.entradaAsentada = true;
    }
    return escala > 0 ? escala : 1;
  }

  /**
   * Una ventana (la abertura en pantalla, con el borde difuminado en la hoja de estilos) y su foto dentro, colocada para
   * que en pantalla quede en `foto` sin deformarse. Una ventana sin tamaño se apaga.
   */
  private pintarVentana(
    estiloVentana: CSSStyleDeclaration | undefined,
    estiloFoto: CSSStyleDeclaration | undefined,
    rectangulo: ReturnType<typeof ventana>,
    foto: Transformacion,
    opacidad: number
  ): void {
    if (!estiloVentana || !estiloFoto) {
      return;
    }
    const ancho = this.anchoEscenario;
    const alto = this.altoEscenario;
    if (opacidad <= 0 || rectangulo.ancho < VENTANA_MINIMA || rectangulo.alto < VENTANA_MINIMA) {
      estiloVentana.opacity = '0';
      return;
    }
    const v = ventanaEnPantalla(rectangulo, ancho, alto);
    estiloVentana.transform = transformarLibre(v);
    estiloVentana.opacity = `${redondear(opacidad, 3)}`;
    estiloFoto.transform = transformarLibre(dentroDeVentana(v, foto));
  }

  private pintarCapas(p: number): void {
    // Lecturas antes de cualquier escritura.
    const k = this.escalaEntrada();
    if (!this.anchoEscenario || !this.altoEscenario) {
      const escenario = this.escenario().nativeElement;
      this.anchoEscenario = escenario.clientWidth;
      this.altoEscenario = escenario.offsetHeight;
    }
    const ancho = this.anchoEscenario;
    const alto = this.altoEscenario;
    const encuadre: Encuadre = this.consultaMovil?.matches ? 'movil' : 'escritorio';
    const aspecto = ASPECTO_FOTO[encuadre];
    const e: EstadoPuerta = estadoPuerta(p, this.listas, encuadre);
    const hoja = huecoEnPantalla(ancho, alto, aspecto, HUECO[encuadre]);
    const hojaVista = { ...hoja, ancho: hoja.ancho * k, alto: hoja.alto * k };

    // El acercamiento lento de la entrada se centra en la hoja: así nunca la aparta del recorrido.
    const origen = `${redondear(hoja.cx, 1)}px ${redondear(hoja.cy, 1)}px`;
    if (origen !== this.origen) {
      this.origen = origen;
      this.escenario().nativeElement.style.setProperty('--origen', origen);
    }

    const capas = {
      fachada: this.fachada().nativeElement.style,
      ventanaUmbral: this.ventanaUmbral()?.nativeElement.style,
      umbral: this.umbral()?.nativeElement.style,
      ventanaTatami: this.ventanaTatami()?.nativeElement.style,
      tatami: this.tatami()?.nativeElement.style,
    };

    const enRecorrido = p > 0 && p < 1;
    if (enRecorrido !== this.enRecorrido) {
      this.enRecorrido = enRecorrido;
      const cambio = enRecorrido ? 'transform' : '';
      capas.fachada.willChange = cambio;
      for (const estilo of [capas.umbral, capas.tatami]) {
        if (estilo) {
          estilo.willChange = cambio;
        }
      }
      for (const estilo of [capas.ventanaUmbral, capas.ventanaTatami]) {
        if (estilo) {
          estilo.willChange = enRecorrido ? 'transform, opacity' : '';
        }
      }
    }
    if (p > 0 && !this.avisoQuieto) {
      // El vaivén es el único bucle: se para con el primer scroll y no vuelve.
      this.avisoQuieto = true;
      this.aviso().nativeElement.classList.add('quieto');
    }

    const camara = camaraFachada(e.camara, hojaVista, ancho, alto);
    capas.fachada.transform = transformar(camara.fachada);
    capas.fachada.opacity = `${e.fachada.opacidad}`;

    // El umbral, dentro del hueco de la fachada; el tatami, dentro del paso del umbral.
    const origenUmbral = puntoEnPantalla(ancho, alto, aspecto, ORIGEN_UMBRAL[encuadre]);
    const fotoUmbral = escalarEn(origenUmbral.x, origenUmbral.y, e.umbral.escala);
    this.pintarVentana(
      capas.ventanaUmbral,
      capas.umbral,
      ventana(camara.hueco, e.umbral.apertura, ancho, alto),
      fotoUmbral,
      e.umbral.opacidad
    );
    const origenTatami = puntoEnPantalla(ancho, alto, aspecto, ORIGEN_TATAMI[encuadre]);
    const paso = aplicarAHueco(fotoUmbral, huecoEnPantalla(ancho, alto, aspecto, ABERTURA[encuadre]));
    this.pintarVentana(
      capas.ventanaTatami,
      capas.tatami,
      ventana(paso, e.tatami.apertura, ancho, alto, true),
      escalarEn(origenTatami.x, origenTatami.y, e.tatami.escala),
      e.tatami.opacidad
    );

    const titular = this.titular().nativeElement.style;
    titular.opacity = `${redondear(e.titular.opacidad, 3)}`;
    titular.transform = `translateY(${redondear(e.titular.desplazamiento, 2)}px)`;
    const nombre = this.nombre().nativeElement.style;
    nombre.opacity = `${redondear(e.nombre.opacidad, 3)}`;
    nombre.transform = `scale(${redondear(e.nombre.escala, 4)})`;
    this.aviso().nativeElement.style.opacity = `${redondear(e.aviso.opacidad, 3)}`;
  }
}
