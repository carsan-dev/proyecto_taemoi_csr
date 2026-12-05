import { ConstructorObservador } from '../interior/revelar-al-bajar';
import { CLASE_EN_VISTA, CLASE_ESPERA, UMBRAL_AL_VER, esperarAVer } from './al-ver';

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

describe('esperarAVer (texto animado: una vez al asomar)', () => {
  const Falso = ObservadorFalso as unknown as ConstructorObservador;

  beforeEach(() => (ObservadorFalso.ultimo = null));

  it('espera oculto y, al asomar un 20 %, pasa a «en-vista», avisa una sola vez y deja de observar', () => {
    const el = document.createElement('h1');
    const alVer = jasmine.createSpy('alVer');
    esperarAVer(el, alVer, { reducido: false, Observador: Falso });
    const obs = ObservadorFalso.ultimo!;
    expect(obs.opciones?.threshold).toBe(UMBRAL_AL_VER);
    expect(UMBRAL_AL_VER).toBe(0.2);
    expect(obs.observados).toEqual([el]);
    expect(el.classList).toContain(CLASE_ESPERA);
    obs.asoma(false);
    expect(alVer).not.toHaveBeenCalled();
    obs.asoma(true);
    expect(el.classList).not.toContain(CLASE_ESPERA);
    expect(el.classList).toContain(CLASE_EN_VISTA);
    expect(alVer).toHaveBeenCalledTimes(1);
    expect(obs.desconectado).toBeTrue();
  });

  it('con menos movimiento no oculta nada ni observa: estado final directo', () => {
    const el = document.createElement('h1');
    const alVer = jasmine.createSpy('alVer');
    esperarAVer(el, alVer, { reducido: true, Observador: Falso });
    expect(ObservadorFalso.ultimo).toBeNull();
    expect(el.className).toBe('');
    expect(alVer).not.toHaveBeenCalled();
  });

  it('sin IntersectionObserver no oculta nada', () => {
    const el = document.createElement('h1');
    esperarAVer(el, undefined, { reducido: false, Observador: null });
    expect(el.className).toBe('');
  });

  it('con `objetivo` observa otro elemento (el contenedor) y marca el propio', () => {
    const caja = document.createElement('div');
    const el = document.createElement('p');
    caja.append(el);
    esperarAVer(el, undefined, { reducido: false, Observador: Falso, objetivo: caja });
    const obs = ObservadorFalso.ultimo!;
    expect(obs.observados).toEqual([caja]);
    expect(el.classList).toContain(CLASE_ESPERA);
    expect(caja.className).toBe('');
    obs.asoma(true);
    expect(el.classList).toContain(CLASE_EN_VISTA);
    expect(caja.className).toBe('');
  });

  it('devuelve cómo dejar de observar', () => {
    const el = document.createElement('h1');
    const parar = esperarAVer(el, undefined, { reducido: false, Observador: Falso });
    parar();
    expect(ObservadorFalso.ultimo!.desconectado).toBeTrue();
  });
});
