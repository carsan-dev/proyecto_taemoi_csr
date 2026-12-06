import { ConstructorObservador, UMBRAL_REVELAR, revelarAlBajar } from './revelar-al-bajar';

/** Observador falso: guarda el callback y lo que observa para dispararlo a mano. */
class ObservadorFalso {
  static ultimo: ObservadorFalso | null = null;
  observados: Element[] = [];
  desconectado = false;

  constructor(
    readonly callback: IntersectionObserverCallback,
    readonly opciones?: IntersectionObserverInit
  ) {
    ObservadorFalso.ultimo = this;
  }

  observe(e: Element): void {
    this.observados.push(e);
  }

  disconnect(): void {
    this.desconectado = true;
  }

  asoma(visible: boolean): void {
    this.callback([{ isIntersecting: visible } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
}

describe('revelarAlBajar (hojas al bajar, pieza 2 del boceto de movimiento)', () => {
  const Falso = ObservadorFalso as unknown as ConstructorObservador;

  function hojaEn(top: number, alto = 200): HTMLElement {
    const hoja = document.createElement('div');
    spyOn(hoja, 'getBoundingClientRect').and.returnValue({ top, bottom: top + alto } as DOMRect);
    return hoja;
  }

  beforeEach(() => (ObservadorFalso.ultimo = null));

  it('la hoja que ya se ve al cargar se queda quieta y visible: sin clases ni observador', () => {
    const hoja = hojaEn(300);
    revelarAlBajar(hoja, 800, Falso);
    expect(hoja.className).toBe('');
    expect(ObservadorFalso.ultimo).toBeNull();
  });

  it('una que asoma solo un poco por abajo también cuenta como vista', () => {
    const hoja = hojaEn(790);
    revelarAlBajar(hoja, 800, Falso);
    expect(hoja.classList).not.toContain('revela');
  });

  it('la que está por debajo espera (revela) y sube una sola vez al asomar un 12 %', () => {
    const hoja = hojaEn(1400);
    hoja.classList.add('cuelga');
    revelarAlBajar(hoja, 800, Falso);
    expect(hoja.classList).toContain('revela');
    expect(hoja.classList).withContext('fuera de la pantalla no se cuelga').not.toContain('cuelga');
    const observador = ObservadorFalso.ultimo!;
    expect(observador.observados).toEqual([hoja]);
    expect(observador.opciones!.threshold).toBe(UMBRAL_REVELAR);

    observador.asoma(false);
    expect(hoja.classList).not.toContain('visto');
    observador.asoma(true);
    expect(hoja.classList).toContain('visto');
    expect(observador.desconectado).withContext('una sola vez').toBeTrue();
  });

  it('sin IntersectionObserver no oculta nada', () => {
    const hoja = hojaEn(1400);
    revelarAlBajar(hoja, 800, null);
    expect(hoja.className).toBe('');
  });

  it('lo que devuelve deja de observar (al destruir la hoja)', () => {
    const hoja = hojaEn(1400);
    const dejar = revelarAlBajar(hoja, 800, Falso);
    dejar();
    expect(ObservadorFalso.ultimo!.desconectado).toBeTrue();
  });
});
