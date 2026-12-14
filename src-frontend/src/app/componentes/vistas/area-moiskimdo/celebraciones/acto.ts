/** Curvas del boceto. */
export const ENTRA = 'cubic-bezier(.16,1,.3,1)';
export const CAE = 'cubic-bezier(.5,0,.9,.5)';
export const SUBE = 'cubic-bezier(.15,.6,.4,1)';
export const VAIVEN = 'cubic-bezier(.4,0,.3,1)';

/**
 * Todo lo que se mueve o espera en una celebración cuelga de un acto y se cancela de una vez: animaciones, relojes,
 * fotogramas, oyentes y lo que haya que deshacer (`alCancelar`). Vive fuera de la detección de cambios de Angular.
 */
export class Acto {
  private readonly anims = new Set<Animation>();
  private readonly relojes = new Set<ReturnType<typeof setTimeout>>();
  private readonly cuadros = new Set<number>();
  private readonly oyentes = new AbortController();
  private readonly deshacer = new Set<() => void>();
  private estaVivo = true;
  /** Quién recoge lo que falle en un reloj, un fotograma, un oyente o al acabar una animación; si no hay nadie, se lanza. */
  alFallar: ((error: unknown) => void) | null = null;

  get vivo(): boolean {
    return this.estaVivo;
  }

  anima(el: Element | null, fotogramas: Keyframe[], opciones: KeyframeAnimationOptions): Animation | null {
    if (!el || !this.estaVivo) return null;
    // Con fotogramas intermedios, cada tramo trae su curva y el conjunto va lineal: si no, se deforman los tiempos.
    const a = el.animate(fotogramas, { fill: 'backwards', easing: fotogramas.length > 2 ? 'linear' : ENTRA, ...opciones });
    this.anims.add(a);
    a.finished.then(
      () => {
        if (a.effect?.getTiming().fill !== 'forwards' && a.effect?.getTiming().fill !== 'both') this.anims.delete(a);
      },
      () => this.anims.delete(a)
    );
    return a;
  }

  /** Llama a `f` cuando la animación llega al final (si no hay animación, ya), no si se cancela. */
  alAcabar(a: Animation | null, f: () => void): void {
    if (!a) return this.intenta(f);
    a.finished.then(
      () => this.intenta(f),
      () => undefined
    );
  }

  /** Llama a `f` si el acto sigue vivo; si falla, lo recoge `alFallar`. */
  intenta(f: () => void): void {
    if (!this.estaVivo) return;
    try {
      f();
    } catch (error) {
      if (!this.alFallar) throw error;
      this.alFallar(error);
    }
  }

  /** Cancela las animaciones de dentro de `raiz` (un elemento pasa de una coreografía a otra). */
  corta(raiz: Element): void {
    for (const a of [...this.anims]) {
      const objetivo = (a.effect as KeyframeEffect | null)?.target;
      if (objetivo && raiz.contains(objetivo)) {
        a.cancel();
        this.anims.delete(a);
      }
    }
  }

  tras(ms: number, f: () => void): ReturnType<typeof setTimeout> {
    const t = setTimeout(() => {
      this.relojes.delete(t);
      this.intenta(f);
    }, ms);
    this.relojes.add(t);
    return t;
  }

  olvida(t: ReturnType<typeof setTimeout>): void {
    clearTimeout(t);
    this.relojes.delete(t);
  }

  cuadro(f: (t: number) => void): number {
    const id = requestAnimationFrame((t) => {
      this.cuadros.delete(id);
      this.intenta(() => f(t));
    });
    this.cuadros.add(id);
    return id;
  }

  olvidaCuadro(id: number): void {
    cancelAnimationFrame(id);
    this.cuadros.delete(id);
  }

  oye(el: EventTarget, evento: string, f: (ev: Event) => void): void {
    if (this.estaVivo) el.addEventListener(evento, (ev) => this.intenta(() => f(ev)), { signal: this.oyentes.signal });
  }

  /** Se llama al cancelar, salvo que se quite antes con la función que devuelve. */
  alCancelar(f: () => void): () => void {
    this.deshacer.add(f);
    return () => this.deshacer.delete(f);
  }

  cancela(): void {
    if (!this.estaVivo) return;
    this.estaVivo = false;
    this.oyentes.abort();
    this.relojes.forEach((t) => clearTimeout(t));
    this.relojes.clear();
    this.cuadros.forEach((id) => cancelAnimationFrame(id));
    this.cuadros.clear();
    this.anims.forEach((a) => a.cancel());
    this.anims.clear();
    this.deshacer.forEach((f) => f());
    this.deshacer.clear();
  }
}
