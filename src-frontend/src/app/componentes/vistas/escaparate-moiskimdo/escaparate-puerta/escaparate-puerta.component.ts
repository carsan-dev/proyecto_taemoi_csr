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
  viewChild,
} from '@angular/core';

import { EscaparateReservaService } from '../escaparate-reserva.service';
import {
  CONSULTA_MOVIL,
  encuadreCover,
  EstadoPuerta,
  estadoPuerta,
  FOTOGRAMAS,
  FotogramaCargado,
  fotogramaCercano,
  indiceFotograma,
  JuegoFotogramas,
  progresoPuerta,
  rutaFotograma,
  tamanoLienzo,
} from './escaparate-puerta.animacion';

/** Descargas de fotogramas a la vez. */
const CONCURRENCIA = 4;

/** Redondeo para no escribir en el estilo decimales que no se ven. */
const redondear = (v: number, decimales: number) => {
  const f = 10 ** decimales;
  return Math.round(v * f) / f || 0;
};

/** `navigator.connection` (Network Information API) aún no está en los tipos de TypeScript. */
type NavegadorConConexion = Navigator & { connection?: { saveData?: boolean } };

/**
 * «La puerta»: el paseo grabado de la fachada al tatami, fotograma a fotograma en un lienzo según el scroll, con el
 * titular al principio y el nombre de la escuela al final. El contenedor alto y el escenario pegajoso van en la hoja de
 * estilos; aquí solo se mide y se pinta. El bucle (scroll pasivo fuera de la zona, un requestAnimationFrame por
 * fotograma) es el de la home, que en el mismo fotograma mide la puerta para la cabecera y la llama: primero se lee
 * (`progreso`, `bordeSuperiorCta`) y luego se escribe (`pintar`).
 *
 * El primer fotograma es un `<img>` normal (lo primero que se ve y el respaldo); el resto se precarga tras el primer
 * pintado y el lienzo se muestra encima en cuanto tiene uno dibujado. Con menos movimiento o ahorro de datos no hay
 * secuencia: queda el primer fotograma fijo, sin recorrido y sin descargar nada más.
 */
@Component({
  selector: 'app-escaparate-puerta',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-puerta.component.html',
  styleUrl: './escaparate-puerta.component.scss',
  host: { '[class.sin-secuencia]': 'sinSecuencia' },
})
export class EscaparatePuertaComponent implements OnDestroy {
  private readonly reserva = inject(EscaparateReservaService);
  private readonly zone = inject(NgZone);

  private readonly puerta = viewChild.required<ElementRef<HTMLElement>>('puerta');
  private readonly escenario = viewChild.required<ElementRef<HTMLElement>>('escenario');
  private readonly lienzo = viewChild.required<ElementRef<HTMLCanvasElement>>('lienzo');
  private readonly velo = viewChild.required<ElementRef<HTMLElement>>('velo');
  private readonly titular = viewChild.required<ElementRef<HTMLElement>>('titular');
  private readonly nombre = viewChild.required<ElementRef<HTMLElement>>('nombre');
  private readonly aviso = viewChild.required<ElementRef<HTMLElement>>('aviso');
  private readonly cta = viewChild.required<ElementRef<HTMLElement>>('cta');

  /** Primer fotograma de cada juego: el `<picture>` elige con la misma consulta que la secuencia. */
  readonly primerFotograma = { escritorio: rutaFotograma('escritorio', 0), movil: rutaFotograma('movil', 0) };
  readonly consultaMovil = CONSULTA_MOVIL;

  /** Con menos movimiento o ahorro de datos: solo el primer fotograma, sin recorrido ni precarga. */
  readonly sinSecuencia: boolean;
  /** Juego elegido al iniciar; si luego cambia la orientación se sigue con él (el encuadre cover lo resuelve). */
  private readonly juego: JuegoFotogramas;
  private readonly fotogramas: (FotogramaCargado | undefined)[];
  private readonly cargados: boolean[];
  private readonly enVuelo = new Set<HTMLImageElement>();

  private siguiente = 0;
  private pedido = 0;
  private dibujado = -1;
  private lienzoVisible = false;
  private contexto: CanvasRenderingContext2D | null = null;
  private anchoEscenario = 0;
  private altoEscenario = 0;
  private destruido = false;
  private rafInicio = 0;
  private rafRedibujo = 0;
  private temporizador: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const navegador = isPlatformBrowser(inject(PLATFORM_ID)) && typeof window !== 'undefined';
    const consulta = (q: string) => (navegador ? (globalThis.matchMedia?.(q).matches ?? false) : false);
    const ahorroDatos = navegador && (globalThis.navigator as NavegadorConConexion | undefined)?.connection?.saveData === true;
    this.sinSecuencia = consulta('(prefers-reduced-motion: reduce)') || ahorroDatos;
    this.juego = consulta(CONSULTA_MOVIL) ? 'movil' : 'escritorio';
    const total = FOTOGRAMAS[this.juego];
    this.fotogramas = new Array(total);
    this.cargados = new Array(total).fill(false);
    if (navegador && !this.sinSecuencia) {
      afterNextRender(() => this.programarPrecarga());
    }
  }

  ngOnDestroy(): void {
    this.destruido = true;
    cancelAnimationFrame(this.rafInicio);
    cancelAnimationFrame(this.rafRedibujo);
    clearTimeout(this.temporizador);
    for (const imagen of this.enVuelo) {
      imagen.src = '';
    }
    this.enVuelo.clear();
    this.fotogramas.length = 0;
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

  /** Pinta el progreso p: el fotograma en el lienzo y los textos (solo `transform` y `opacity`). */
  pintar(p: number | null): void {
    if (p === null || this.sinSecuencia || this.destruido) {
      return;
    }
    this.pedido = indiceFotograma(p, this.cargados.length);
    this.dibujar();
    this.pintarTextos(estadoPuerta(p));
  }

  /** Descarga y decodifica un fotograma sin bloquear (punto de sustitución en los tests). */
  protected cargarImagen(ruta: string): Promise<FotogramaCargado> {
    const imagen = new Image();
    imagen.decoding = 'async';
    this.enVuelo.add(imagen);
    imagen.src = ruta;
    return imagen
      .decode()
      .then(() => ({ fuente: imagen, ancho: imagen.naturalWidth, alto: imagen.naturalHeight }))
      .finally(() => this.enVuelo.delete(imagen));
  }

  /** Tras el primer pintado (el fotograma siguiente y una tarea más), para no competir con lo que se ve al entrar. */
  private programarPrecarga(): void {
    this.zone.runOutsideAngular(() => {
      this.rafInicio = requestAnimationFrame(() => {
        this.temporizador = setTimeout(() => {
          for (let i = 0; i < CONCURRENCIA; i++) {
            this.cargarSiguiente();
          }
        });
      });
    });
  }

  /** En orden; cada descarga que acaba (bien o mal: si falla se salta) arranca la siguiente. */
  private cargarSiguiente(): void {
    if (this.destruido || this.siguiente >= this.cargados.length) {
      return;
    }
    const indice = this.siguiente++;
    this.cargarImagen(rutaFotograma(this.juego, indice))
      .then(
        (fotograma) => {
          if (this.destruido) {
            return;
          }
          this.fotogramas[indice] = fotograma;
          this.cargados[indice] = true;
          // Si mejora lo que se ve (p. ej. el usuario ya bajó y no ha vuelto a hacer scroll), se redibuja.
          if (fotogramaCercano(this.pedido, this.cargados) !== this.dibujado) {
            this.programarRedibujo();
          }
        },
        () => undefined
      )
      .finally(() => this.cargarSiguiente());
  }

  private programarRedibujo(): void {
    if (this.rafRedibujo) {
      return;
    }
    this.rafRedibujo = requestAnimationFrame(() => {
      this.rafRedibujo = 0;
      if (!this.destruido) {
        this.dibujar();
      }
    });
  }

  /** Dibuja el fotograma pedido o el más cercano ya cargado; nada si no cambia ni el fotograma ni el tamaño. */
  private dibujar(): void {
    const indice = fotogramaCercano(this.pedido, this.cargados);
    const fotograma = indice === null ? undefined : this.fotogramas[indice];
    if (indice === null || !fotograma) {
      return;
    }
    if (!this.anchoEscenario || !this.altoEscenario) {
      const escenario = this.escenario().nativeElement;
      this.anchoEscenario = escenario.clientWidth;
      this.altoEscenario = escenario.offsetHeight;
    }
    const { ancho, alto } = tamanoLienzo(this.anchoEscenario, this.altoEscenario, globalThis.devicePixelRatio);
    const lienzo = this.lienzo().nativeElement;
    const otroTamano = lienzo.width !== ancho || lienzo.height !== alto;
    if (!ancho || !alto || (indice === this.dibujado && !otroTamano)) {
      return;
    }
    if (otroTamano) {
      lienzo.width = ancho;
      lienzo.height = alto;
      this.contexto = null;
    }
    this.contexto ??= lienzo.getContext('2d');
    if (!this.contexto) {
      return;
    }
    const e = encuadreCover(ancho, alto, fotograma.ancho, fotograma.alto);
    try {
      this.contexto.drawImage(fotograma.fuente, e.x, e.y, e.ancho, e.alto);
    } catch {
      return;
    }
    this.dibujado = indice;
    if (!this.lienzoVisible) {
      this.lienzoVisible = true;
      lienzo.style.opacity = '1';
    }
  }

  private pintarTextos(e: EstadoPuerta): void {
    const titular = this.titular().nativeElement.style;
    titular.opacity = `${redondear(e.titular.opacidad, 3)}`;
    titular.transform = `translateY(${redondear(e.titular.desplazamiento, 2)}px)`;
    this.velo().nativeElement.style.opacity = `${redondear(e.velo.opacidad, 3)}`;
    const nombre = this.nombre().nativeElement.style;
    nombre.opacity = `${redondear(e.nombre.opacidad, 3)}`;
    nombre.transform = `scale(${redondear(e.nombre.escala, 4)})`;
    this.aviso().nativeElement.style.opacity = `${redondear(e.aviso.opacidad, 3)}`;
  }
}
