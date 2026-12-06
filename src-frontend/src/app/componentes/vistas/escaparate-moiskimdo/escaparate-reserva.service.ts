import { Injectable, signal } from '@angular/core';

/**
 * Clase del desplegable «¿Qué clase te interesa?» de la reserva. `nose` es «Aún no lo sé». Es también el código que
 * se manda al API (`acondicionamiento` es Acondicionamiento físico).
 */
export type ClaseEscaparate = 'nose' | 'tkd-inf' | 'tkd' | 'kick' | 'pilates' | 'dpf' | 'acondicionamiento';

const CLASES: readonly ClaseEscaparate[] = ['nose', 'tkd-inf', 'tkd', 'kick', 'pilates', 'dpf', 'acondicionamiento'];

/** Parámetro con el que una página de disciplina deja su clase elegida en la reserva de la home (`/?clase=kick#reserva`). */
export const PARAMETRO_CLASE = 'clase';

/** La clase del parámetro `clase`, si es una de la reserva; si no, `null` (se ignora). */
export function claseDeParametro(valor: string | null | undefined): ClaseEscaparate | null {
  return CLASES.find((c) => c === valor) ?? null;
}

/** «¿Para quién es?»: para quien reserva o para su hijo o hija. */
export type QuienEscaparate = 'yo' | 'peque';

/**
 * Estado compartido entre los bloques de la home y el formulario de reserva. Se provee en el componente raíz de la home
 * (no es global): cada visita a «/» empieza con «Aún no lo sé» y «Para mí».
 *
 * El formulario lee `clase` y `quien` (y sus escritores `elegirClase` / `elegirQuien` si los cambia el propio usuario),
 * y registra su panel con `registrarAncla` para que todos los botones «Pide tu clase gratis» le lleven.
 */
@Injectable()
export class EscaparateReservaService {
  /** Clase elegida en «Probar gratis →»; `nose` si nadie ha elegido. */
  readonly clase = signal<ClaseEscaparate>('nose');
  /** «Para mí» o «Para mi hijo o hija»; lo cambian el filtro de «¿Quién viene?», «Probar gratis →» de Taekwondo infantil y el formulario. */
  readonly quien = signal<QuienEscaparate>('yo');

  private ancla: HTMLElement | null = null;

  /** El panel de reserva, si ya está en pantalla (la home lo usa para saber cuándo ocultar la barra fija). */
  get anclaReserva(): HTMLElement | null {
    return this.ancla;
  }

  /** El panel de reserva se registra al crearse (y con `null` al destruirse). */
  registrarAncla(elemento: HTMLElement | null): void {
    this.ancla = elemento;
  }

  elegirQuien(quien: QuienEscaparate): void {
    this.quien.set(quien);
  }

  elegirClase(clase: ClaseEscaparate): void {
    this.clase.set(clase);
    if (clase === 'tkd-inf') {
      this.quien.set('peque');
    }
  }

  /** «Probar gratis →» de una clase: la deja elegida y lleva a la reserva. */
  probar(clase: ClaseEscaparate): void {
    this.elegirClase(clase);
    this.irAReserva();
  }

  /** Desplazamiento suave hasta el panel de reserva; sin animación si el sistema pide menos movimiento. */
  irAReserva(): void {
    const reducir = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.ancla?.scrollIntoView({ behavior: reducir ? 'auto' : 'smooth', block: 'start' });
  }
}
