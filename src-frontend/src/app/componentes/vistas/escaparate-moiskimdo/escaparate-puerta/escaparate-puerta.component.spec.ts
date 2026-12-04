import { TestBed } from '@angular/core/testing';

import { EscaparateReservaService } from '../escaparate-reserva.service';
import { CONSULTA_MOVIL } from './escaparate-puerta.animacion';
import { EscaparatePuertaComponent } from './escaparate-puerta.component';

const esperar = (ms = 60) => new Promise<void>((r) => setTimeout(r, ms));

const RUTA = 'assets/media/escaparate/puerta/';

/** Capas que pinta el recorrido: solo pueden llevar transform, opacity y (mientras dura) will-change. */
const CAPAS_PINTADAS = ['.fachada', '.interior', '.negro', '.texto-a', '.texto-b', '.aviso', '.maki'];

describe('EscaparatePuertaComponent', () => {
  let menosMovimiento: boolean;
  let movil: boolean;
  /** Avisos de «en reposo» pendientes: el test decide cuándo llegan. */
  let enReposo: (() => void)[];

  function montar() {
    TestBed.configureTestingModule({
      imports: [EscaparatePuertaComponent],
      providers: [EscaparateReservaService],
    });
    const fixture = TestBed.createComponent(EscaparatePuertaComponent);
    fixture.detectChanges();
    const raiz: HTMLElement = fixture.nativeElement;
    return { fixture, componente: fixture.componentInstance, raiz };
  }

  /** Monta con un escenario de 1440×900 medido (como tras el primer `progreso()` de la home). */
  function montarMedido() {
    const montado = montar();
    const escenario = capa(montado.raiz, '.escenario');
    spyOnProperty(escenario, 'clientWidth').and.returnValue(1440);
    spyOnProperty(escenario, 'offsetHeight').and.returnValue(900);
    return montado;
  }

  const capa = (raiz: HTMLElement, selector: string) => raiz.querySelector<HTMLElement>(selector)!;
  const propiedades = (el: HTMLElement) => Array.from({ length: el.style.length }, (_, i) => el.style.item(i));

  beforeEach(() => {
    menosMovimiento = false;
    movil = false;
    enReposo = [];
    spyOn(globalThis, 'matchMedia').and.callFake(
      (consulta: string) =>
        ({
          get matches() {
            return consulta.includes('reduce') ? menosMovimiento : consulta === CONSULTA_MOVIL && movil;
          },
          media: consulta,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList
    );
    spyOn(globalThis, 'requestIdleCallback').and.callFake(((avisar: () => void) => {
      enReposo.push(avisar);
      return enReposo.length;
    }) as never);
  });

  it('un solo h1 con el nombre (accesible aunque se vea al final), el titular, el botón y «Baja para entrar ↓»', () => {
    const { raiz } = montar();
    expect(raiz.querySelectorAll('h1').length).toBe(1);
    expect(raiz.querySelector('h1')?.textContent).toContain("Moi's Kim Do");
    expect(raiz.textContent).toContain('Pasa al tatami.');
    expect(raiz.querySelector('button')?.textContent?.trim()).toBe('Pide tu clase gratis');
    expect(raiz.textContent).toContain('Baja para entrar ↓');
  });

  it('la fachada es un <picture> nítido y prioritario: fuentes de escritorio y de móvil con srcset y sizes', () => {
    const { raiz } = montar();
    const fuente = capa(raiz, '.fachada source') as HTMLSourceElement;
    expect(fuente.getAttribute('media')).toBe(CONSULTA_MOVIL);
    expect(fuente.getAttribute('srcset')).toBe(
      `${RUTA}fachada-movil-720.webp 720w, ${RUTA}fachada-movil-1080.webp 1080w`
    );
    expect(fuente.getAttribute('sizes')).toBeTruthy();
    const imagen = capa(raiz, '.fachada img') as HTMLImageElement;
    expect(imagen.getAttribute('srcset')).toBe(
      `${RUTA}fachada-escritorio-1280.webp 1280w, ${RUTA}fachada-escritorio-1920.webp 1920w, ${RUTA}fachada-escritorio-2560.webp 2560w`
    );
    expect(imagen.getAttribute('src')).toBe(`${RUTA}fachada-escritorio-1920.webp`);
    expect(imagen.getAttribute('sizes')).toBeTruthy();
    expect(imagen.getAttribute('fetchpriority')).toBe('high');
    expect(imagen.getAttribute('loading')).toBeNull();
    expect(imagen.alt).toContain('Fachada de la escuela');
  });

  it('Maki es decorativo: sin texto alternativo y oculto a los lectores', () => {
    const { raiz } = montar();
    const maki = capa(raiz, '.maki');
    expect(maki.getAttribute('aria-hidden')).toBe('true');
    expect((maki.querySelector('img') as HTMLImageElement).getAttribute('alt')).toBe('');
  });

  it('el interior no se pide al cargar: llega en reposo, tras el load, y no compite con la fachada', async () => {
    const { fixture, raiz } = montar();
    expect(raiz.querySelector('.interior img')).withContext('nada en el primer render').toBeNull();
    await esperar();
    expect(enReposo.length).withContext('espera al reposo').toBe(1);
    expect(raiz.querySelector('.interior img')).toBeNull();
    enReposo[0]();
    fixture.detectChanges();
    const imagen = capa(raiz, '.interior img') as HTMLImageElement;
    expect(imagen.getAttribute('srcset')).toBe(
      `${RUTA}interior-escritorio-1280.webp 1280w, ${RUTA}interior-escritorio-1920.webp 1920w`
    );
    expect(imagen.getAttribute('fetchpriority')).toBe('low');
    expect(imagen.getAttribute('alt')).toBe('');
    expect(capa(raiz, '.interior source').getAttribute('srcset')).toBe(
      `${RUTA}interior-movil-720.webp 720w, ${RUTA}interior-movil-1080.webp 1080w`
    );
    expect(capa(raiz, '.interior').getAttribute('aria-hidden')).toBe('true');
    fixture.destroy();
  });

  it('pinta solo transform y opacity: al final, el interior entero, sin velo, sin fachada y con el nombre', () => {
    const { componente, raiz } = montarMedido();
    componente.pintar(1);
    expect(capa(raiz, '.texto-a').style.opacity).toBe('0');
    expect(capa(raiz, '.texto-a').style.transform).toBe('translateY(-24px)');
    expect(capa(raiz, '.aviso').style.opacity).toBe('0');
    expect(capa(raiz, '.maki').style.opacity).toBe('0');
    expect(capa(raiz, '.fachada').style.opacity).toBe('0');
    expect(capa(raiz, '.negro').style.opacity).toBe('0');
    expect(capa(raiz, '.interior').style.opacity).toBe('1');
    expect(capa(raiz, '.interior').style.transform).toBe('scale(1)');
    expect(capa(raiz, '.texto-b').style.opacity).toBe('1');
    expect(capa(raiz, '.texto-b').style.transform).toBe('scale(1)');
    for (const selector of CAPAS_PINTADAS) {
      const lista = propiedades(capa(raiz, selector));
      expect(lista.every((p) => p === 'transform' || p === 'opacity'))
        .withContext(`${selector}: ${lista.join(', ')}`)
        .toBeTrue();
    }
  });

  it('a mitad del recorrido la fachada se acerca hacia el hueco con will-change, que se quita al llegar', async () => {
    const { fixture, componente, raiz } = montarMedido();
    componente.pintar(0.5);
    const fachada = capa(raiz, '.fachada');
    expect(fachada.style.transform).toMatch(/^translate\(-?[\d.]+px, -?[\d.]+px\) scale\([\d.]+\)$/);
    const escala = Number(/scale\(([\d.]+)\)/.exec(fachada.style.transform)![1]);
    expect(escala).toBeGreaterThan(1);
    expect(fachada.style.willChange).toBe('transform');
    expect(capa(raiz, '.interior').style.willChange).toBe('transform, opacity');
    // El origen del acercamiento de entrada sigue al hueco (en el escenario, no en las capas pintadas).
    expect(capa(raiz, '.escenario').style.getPropertyValue('--origen')).toMatch(/px .*px/);

    // La inercia lleva lo pintado hasta el final; al asentarse en 1 ya no hace falta.
    componente.pintar(1);
    await esperar(900);
    expect(fachada.style.willChange).toBe('');
    expect(capa(raiz, '.interior').style.willChange).toBe('');
    fixture.destroy();
  });

  it('el vaivén de «Baja para entrar» se detiene con el primer scroll', () => {
    const { componente, raiz } = montarMedido();
    componente.pintar(0);
    expect(capa(raiz, '.aviso').classList).not.toContain('quieto');
    componente.pintar(0.02);
    expect(capa(raiz, '.aviso').classList).toContain('quieto');
  });

  it('sin progreso (no hay recorrido) no pinta nada', () => {
    const { componente, raiz } = montar();
    componente.pintar(null);
    for (const selector of CAPAS_PINTADAS) {
      expect(capa(raiz, selector).getAttribute('style')).withContext(selector).toBeNull();
    }
  });

  it('con inercia: tras un salto, lo pintado persigue al progreso, llega en menos de 1 s y el bucle se para', async () => {
    const { fixture, componente, raiz } = montarMedido();
    componente.pintar(0);
    await esperar(300);
    const raf = spyOn(globalThis, 'requestAnimationFrame').and.callThrough();
    componente.pintar(1);
    const nombre = () => Number(capa(raiz, '.texto-b').style.opacity);
    // Al principio del salto aún no se ve el nombre del final (no salta al final).
    expect(nombre()).toBe(0);
    expect(raf).toHaveBeenCalled();
    await esperar(900);
    expect(nombre()).toBe(1);
    expect(capa(raiz, '.texto-a').style.opacity).toBe('0');
    const llamadas = raf.calls.count();
    await esperar(200);
    expect(raf.calls.count()).withContext('el bucle se para al asentarse').toBe(llamadas);
    fixture.destroy();
  });

  it('en móvil el acercamiento usa el hueco de la fachada vertical', () => {
    movil = true;
    const { componente, raiz } = montar();
    const escenario = capa(raiz, '.escenario');
    spyOnProperty(escenario, 'clientWidth').and.returnValue(390);
    spyOnProperty(escenario, 'offsetHeight').and.returnValue(844);
    componente.pintar(0.75);
    const enMovil = capa(raiz, '.fachada').style.transform;
    movil = false;
    componente.pintar(0.75);
    expect(capa(raiz, '.fachada').style.transform).not.toBe(enMovil);
  });

  for (const [caso, preparar] of [
    ['menos movimiento', () => (menosMovimiento = true)],
    [
      'ahorro de datos',
      () =>
        spyOnProperty(navigator as Navigator & { connection?: unknown }, 'connection').and.returnValue({ saveData: true }),
    ],
  ] as const) {
    it(`con ${caso}: fachada fija, sin recorrido, sin interior, sin pintar y sin animaciones de entrada`, async () => {
      preparar();
      const { componente, raiz } = montar();
      expect(raiz.classList).toContain('sin-recorrido');
      expect(raiz.querySelector('.interior')).toBeNull();
      expect(raiz.querySelector('.negro')).toBeNull();
      await esperar();
      expect(enReposo.length).withContext('no precarga el interior').toBe(0);
      componente.pintar(0.5);
      for (const selector of CAPAS_PINTADAS.filter((s) => raiz.querySelector(s))) {
        expect(capa(raiz, selector).getAttribute('style')).withContext(selector).toBeNull();
      }
      for (const selector of ['.fachada img', '.texto-a .a', '.entrada-cta', '.maki img', '.vaiven']) {
        expect(getComputedStyle(capa(raiz, selector)).animationName).withContext(selector).toBe('none');
      }
      // El titular y el botón se ven; Maki puede estar, quieto.
      expect(getComputedStyle(capa(raiz, '.texto-a')).opacity).toBe('1');
      expect(getComputedStyle(capa(raiz, '.boton')).display).not.toBe('none');
    });
  }

  it('con movimiento, la entrada está animada (acercamiento de la fachada, titular, botón, Maki y vaivén)', () => {
    const { raiz } = montar();
    expect(raiz.classList).not.toContain('sin-recorrido');
    for (const selector of ['.fachada img', '.texto-a .a', '.entrada-cta', '.maki img', '.vaiven']) {
      expect(getComputedStyle(capa(raiz, selector)).animationName).withContext(selector).not.toBe('none');
    }
  });

  it('al destruirse no pide el interior ni sigue pintando', async () => {
    const { fixture, componente, raiz } = montarMedido();
    componente.pintar(0);
    const raf = spyOn(globalThis, 'requestAnimationFrame').and.callThrough();
    const cancelar = spyOn(globalThis, 'cancelIdleCallback').and.callThrough();
    await esperar();
    fixture.destroy();
    expect(cancelar).toHaveBeenCalled();
    enReposo.forEach((avisar) => avisar());
    componente.pintar(1);
    expect(raf).not.toHaveBeenCalled();
    expect(raiz.querySelector('.interior img')).toBeNull();
  });

  it('progreso mide el contenedor y el escenario', () => {
    const { componente, raiz } = montar();
    const puerta = capa(raiz, '.puerta');
    const escenario = capa(raiz, '.escenario');
    spyOn(puerta, 'getBoundingClientRect').and.returnValue({ top: -350 } as DOMRect);
    spyOnProperty(puerta, 'offsetHeight').and.returnValue(1700);
    spyOnProperty(escenario, 'offsetHeight').and.returnValue(1000);
    expect(componente.progreso()).toBe(0.5);
  });

  it('bordeSuperiorCta es el borde superior del botón del héroe', () => {
    const { componente, raiz } = montar();
    spyOn(capa(raiz, '.cta'), 'getBoundingClientRect').and.returnValue({ top: 321 } as DOMRect);
    expect(componente.bordeSuperiorCta()).toBe(321);
  });
});
