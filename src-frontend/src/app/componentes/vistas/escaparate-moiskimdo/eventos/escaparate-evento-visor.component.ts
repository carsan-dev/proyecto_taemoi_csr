import { DOCUMENT } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { ScrollLockRelease, ScrollLockService } from '../../../../servicios/generales/scroll-lock.service';
import { urlFotoConAncho } from '../../eventos/evento-detalle/evento-fotos-url';
import { IconoEventoComponent } from './icono-evento.component';

/** Una foto del visor: la URL de la API (sin `?w=`) y su texto alternativo. */
export interface FotoVisor {
  readonly url: string;
  readonly alt: string;
}

/** El visor pide el original reducido a 1800 px, como hoy. */
export const ANCHO_VISOR = 1800;
const UMBRAL_DESLIZAR = 50;

/** El índice al que lleva una flecha o una tecla: sin bucle, dentro de `[0, total - 1]`. */
export function indiceDestino(actual: number, paso: number, total: number): number {
  return Math.min(Math.max(0, actual + paso), Math.max(0, total - 1));
}

/**
 * Visor a pantalla completa de las páginas de eventos (boceto «fase2-bloque3»): uno para la galería y para ampliar el
 * cartel. Contador, flechas sin bucle (la que no lleva a ningún sitio se esconde sin mover las demás), Esc, ←/→,
 * deslizar en móvil, foco atrapado dentro y devuelto al cerrar. Mismo comportamiento que el visor de la vista vieja.
 */
@Component({
  selector: 'app-escaparate-evento-visor',
  standalone: true,
  imports: [IconoEventoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './escaparate-evento-visor.component.html',
  styleUrl: './escaparate-evento-visor.component.scss',
  host: { '(document:keydown)': 'alTeclear($event)' },
})
export class EscaparateEventoVisorComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly fotos = input.required<readonly FotoVisor[]>();
  /** El título del evento, en la barra de arriba. */
  readonly titulo = input('');
  /** Nombre del diálogo para el lector de pantalla («Fotos del evento …», «Cartel del evento …»). */
  readonly etiqueta = input('');
  readonly indiceInicial = input(0);
  /** Elemento al que vuelve el foco al cerrar; si falta, el que lo tenía al abrir. */
  readonly retornoFoco = input<HTMLElement | null>(null);
  readonly cerrar = output<void>();

  readonly indice = signal(0);
  readonly total = computed(() => this.fotos().length);
  readonly varias = computed(() => this.total() > 1);
  readonly actual = computed<FotoVisor | undefined>(() => this.fotos()[this.indice()]);
  readonly urlActual = computed(() => urlFotoConAncho(this.actual()?.url ?? '', ANCHO_VISOR));
  readonly hayAnterior = computed(() => this.indice() > 0);
  readonly haySiguiente = computed(() => this.indice() < this.total() - 1);
  readonly contador = computed(() => (this.varias() ? `${this.indice() + 1} de ${this.total()}` : ''));
  /** Las vecinas se piden por adelantado para que la flecha no espere. */
  readonly vecinas = computed(() =>
    [this.indice() + 1, this.indice() - 1]
      .map((i) => this.fotos()[i])
      .filter((f): f is FotoVisor => !!f)
      .map((f) => urlFotoConAncho(f.url, ANCHO_VISOR)),
  );

  private readonly document = inject(DOCUMENT);
  private readonly scrollLock = inject(ScrollLockService);
  private readonly dialogo = viewChild.required<ElementRef<HTMLElement>>('dialogo');
  private readonly botonCerrar = viewChild.required<ElementRef<HTMLButtonElement>>('botonCerrar');
  private liberarScroll: ScrollLockRelease | null = null;
  private previo: HTMLElement | null = null;
  private inicioToque: { x: number; y: number } | null = null;
  private temporizadorFoco: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    this.indice.set(indiceDestino(Math.floor(this.indiceInicial()) || 0, 0, this.total()));
    const activo = this.document.activeElement;
    this.previo = activo instanceof HTMLElement ? activo : null;
    this.liberarScroll = this.scrollLock.lock();
  }

  ngAfterViewInit(): void {
    this.botonCerrar().nativeElement.focus();
  }

  ngOnDestroy(): void {
    if (this.temporizadorFoco) {
      clearTimeout(this.temporizadorFoco);
    }
    this.liberarScroll?.();
    this.liberarScroll = null;
    const destino = this.retornoFoco() ?? this.previo;
    if (destino?.isConnected) {
      destino.focus();
    }
  }

  anterior(): void {
    this.ir(-1);
  }

  siguiente(): void {
    this.ir(1);
  }

  alTeclear(evento: KeyboardEvent): void {
    switch (evento.key) {
      case 'Escape':
        evento.preventDefault();
        this.cerrar.emit();
        break;
      case 'ArrowLeft':
        evento.preventDefault();
        this.anterior();
        break;
      case 'ArrowRight':
        evento.preventDefault();
        this.siguiente();
        break;
      case 'Tab':
        this.atraparFoco(evento);
        break;
    }
  }

  /** Un clic en el fondo (fuera de la foto) cierra. */
  alPulsarEscenario(evento: MouseEvent): void {
    if (evento.target === evento.currentTarget) {
      this.cerrar.emit();
    }
  }

  alEmpezarToque(evento: TouchEvent): void {
    const toque = evento.changedTouches[0];
    this.inicioToque = toque ? { x: toque.clientX, y: toque.clientY } : null;
  }

  alTerminarToque(evento: TouchEvent): void {
    const toque = evento.changedTouches[0];
    const inicio = this.inicioToque;
    this.inicioToque = null;
    if (!toque || !inicio) {
      return;
    }
    const dx = toque.clientX - inicio.x;
    const dy = toque.clientY - inicio.y;
    if (Math.abs(dx) < UMBRAL_DESLIZAR || Math.abs(dx) < Math.abs(dy) * 1.5) {
      return;
    }
    this.ir(dx < 0 ? 1 : -1);
  }

  private ir(paso: number): void {
    const destino = indiceDestino(this.indice(), paso, this.total());
    if (destino === this.indice()) {
      return;
    }
    this.indice.set(destino);
    // Si la flecha pulsada desaparece (primera o última), el foco pasa a «Cerrar» en vez de perderse.
    this.temporizadorFoco = setTimeout(() => {
      const activo = this.document.activeElement as HTMLElement | null;
      if (!this.dialogo().nativeElement.contains(activo) || activo?.hidden) {
        this.botonCerrar().nativeElement.focus();
      }
    });
  }

  private atraparFoco(evento: KeyboardEvent): void {
    const raiz = this.dialogo().nativeElement;
    const enfocables = Array.from(raiz.querySelectorAll<HTMLButtonElement>('button')).filter((b) => !b.hidden);
    if (enfocables.length === 0) {
      evento.preventDefault();
      return;
    }
    const primero = enfocables[0];
    const ultimo = enfocables[enfocables.length - 1];
    const activo = this.document.activeElement;
    if (!raiz.contains(activo)) {
      evento.preventDefault();
      (evento.shiftKey ? ultimo : primero).focus();
    } else if (evento.shiftKey && activo === primero) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && activo === ultimo) {
      evento.preventDefault();
      primero.focus();
    }
  }
}
