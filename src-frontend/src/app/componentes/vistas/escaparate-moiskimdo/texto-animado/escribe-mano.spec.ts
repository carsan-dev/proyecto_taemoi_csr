import { ConstructorObservador } from '../interior/revelar-al-bajar';
import { CLASE_EN_VISTA, CLASE_ESPERA } from './al-ver';
import { duracionEscritura, escribirAlVer } from './escribe-mano';

/** Observador falso: guarda el callback y lo que observa para dispararlo a mano. */
class ObservadorFalso {
  static ultimo: ObservadorFalso | null = null;
  observados: Element[] = [];

  constructor(readonly callback: IntersectionObserverCallback) {
    ObservadorFalso.ultimo = this;
  }

  observe(e: Element): void {
    this.observados.push(e);
  }

  disconnect(): void {
    /* nada */
  }

  asoma(): void {
    this.callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
}

describe('escribe-mano (frases a mano que se escriben una vez al verse)', () => {
  const Falso = ObservadorFalso as unknown as ConstructorObservador;

  beforeEach(() => (ObservadorFalso.ultimo = null));

  it('dura 38 ms por carácter, entre 260 y 640 ms (boceto: «¡Hola!» 260, «¡Anímate a probar!» 640)', () => {
    expect(duracionEscritura('¡Hola!')).toBe(260);
    expect(duracionEscritura('¡Anímate a probar!')).toBe(640);
    expect(duracionEscritura('Un momento…')).toBe(418);
    expect(duracionEscritura('  404  ')).toBe(260);
    expect(duracionEscritura('Temporada 2026/27')).toBe(640);
  });

  it('pone su duración, espera oculta y observa el contenedor (recortada del todo no contaría como visible)', () => {
    const caja = document.createElement('div');
    const frase = document.createElement('p');
    frase.textContent = 'Un momento…';
    caja.append(frase);
    escribirAlVer(frase, { reducido: false, Observador: Falso });
    expect(frase.style.getPropertyValue('--dur-mano')).toBe('418ms');
    expect(frase.classList).toContain(CLASE_ESPERA);
    expect(ObservadorFalso.ultimo!.observados).toEqual([caja]);
    ObservadorFalso.ultimo!.asoma();
    expect(frase.classList).toContain(CLASE_EN_VISTA);
  });

  it('con menos movimiento se queda escrita: ni espera ni observa', () => {
    const caja = document.createElement('div');
    const frase = document.createElement('p');
    frase.textContent = '404';
    caja.append(frase);
    escribirAlVer(frase, { reducido: true, Observador: Falso });
    expect(frase.className).toBe('');
    expect(ObservadorFalso.ultimo).toBeNull();
  });
});
