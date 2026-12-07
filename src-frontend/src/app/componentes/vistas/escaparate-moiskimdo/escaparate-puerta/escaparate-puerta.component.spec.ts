import { ApplicationRef, PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { EscaparateIntroService } from '../escaparate-intro/escaparate-intro.service';
import { EscaparateReservaService } from '../escaparate-reserva.service';
import {
  baseFachada,
  cajaInterior,
  CONSULTA_MOVIL,
  ESCENAS,
  fotograma,
  montarEscena,
  REDUCCION_INTERIOR,
  relativaABase,
} from './escaparate-puerta.animacion';
import { EscaparatePuertaComponent } from './escaparate-puerta.component';

const esperar = (ms = 60) => new Promise<void>((r) => setTimeout(r, ms));

const RUTA = 'assets/media/escaparate/puerta/';

/** Capas que pinta el recorrido: solo pueden llevar transform y opacity (y los tres planos, will-change). */
const CAPAS_PINTADAS = ['.fachada', '.umbral', '.tatami', '.penumbra', '.destello', '.texto-a', '.texto-b', '.aviso'];
const PLANOS = ['.fachada', '.umbral', '.tatami'];

/** La transformación que escribe el componente: translate + una sola escala. */
const TRANSFORMACION = /^translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)$/;
const leer = (t: string) => {
  const m = TRANSFORMACION.exec(t);
  expect(m).withContext(t).not.toBeNull();
  return { x: Number(m![1]), y: Number(m![2]), escala: Number(m![3]) };
};

/** Las fotos del interior, en el orden en que se piden. */
const PASOS = ['umbral', 'tatami'] as const;

describe('EscaparatePuertaComponent', () => {
  let menosMovimiento: boolean;
  let movil: boolean;
  /** Avisos de «en reposo» pendientes: el test decide cuándo llegan. */
  let enReposo: (() => void)[];
  /** `img.decode()` de las fotos del interior: por defecto termina enseguida. */
  let decodificar: jasmine.Spy;

  /** `antes`: lo que haya que hacer con el módulo ya configurado y antes de crear la puerta (p. ej., la intro en pantalla). */
  function montar(antes?: () => void) {
    TestBed.configureTestingModule({
      imports: [EscaparatePuertaComponent],
      providers: [EscaparateReservaService, provideRouter([])],
    });
    antes?.();
    const fixture = TestBed.createComponent(EscaparatePuertaComponent);
    fixture.detectChanges();
    const raiz: HTMLElement = fixture.nativeElement;
    return { fixture, componente: fixture.componentInstance, raiz };
  }

  /** Monta con un escenario medido (como tras el primer `progreso()` de la home); por defecto, 1440×900. */
  function montarMedido(ancho = 1440, alto = 900, antes?: () => void) {
    const montado = montar(antes);
    medir(montado.raiz, ancho, alto);
    return montado;
  }

  function medir(raiz: HTMLElement, ancho: number, alto: number) {
    spyOn(capa(raiz, '.escenario'), 'getBoundingClientRect').and.returnValue({ width: ancho, height: alto } as DOMRect);
  }

  /** Pide y deja llegar las dos fotos del interior. */
  async function conInterior(fixture: { detectChanges(): void }, raiz: HTMLElement) {
    await esperar();
    enReposo[0]();
    fixture.detectChanges();
    for (const paso of PASOS) {
      await llega(raiz, paso);
      fixture.detectChanges();
    }
  }

  /**
   * Reloj y fotogramas simulados para la inercia (que mide el tiempo con `performance.now`): el test avanza los
   * fotogramas a mano, así que lo que comprueba no depende de lo cargada que esté la máquina.
   */
  function relojSimulado() {
    let ahora = 1000;
    let siguienteId = 0;
    const cola = new Map<number, FrameRequestCallback>();
    spyOn(performance, 'now').and.callFake(() => ahora);
    const raf = spyOn(globalThis, 'requestAnimationFrame').and.callFake((llamar: FrameRequestCallback) => {
      cola.set(++siguienteId, llamar);
      return siguienteId;
    });
    spyOn(globalThis, 'cancelAnimationFrame').and.callFake((id: number) => {
      cola.delete(id);
    });
    /** Un fotograma de 60 Hz: avanza el reloj y ejecuta lo que se pidió para él. */
    const fotograma = () => {
      ahora += 1000 / 60;
      const pedidos = [...cola.values()];
      cola.clear();
      pedidos.forEach((llamar) => llamar(ahora));
    };
    return {
      raf,
      fotograma,
      /** Avanza fotogramas mientras haya alguno pedido, hasta `limite` ms; devuelve los ms simulados que han pasado. */
      hastaAsentarse(limite = 3000): number {
        const inicio = ahora;
        while (cola.size && ahora - inicio < limite) {
          fotograma();
        }
        return ahora - inicio;
      },
    };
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
    decodificar = spyOn(HTMLImageElement.prototype, 'decode').and.returnValue(Promise.resolve());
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

  it('el titular se lee entero (texto oculto) y sus letras sueltas, colocadas respecto al centro de su línea, son decorativas', () => {
    const { raiz } = montar();
    const a = capa(raiz, '.texto-a .a');
    expect(a.querySelector('.vh')!.textContent).toBe('Pasa al tatami.');
    const escala = a.querySelector<HTMLElement>('.a-escala')!;
    expect(escala.getAttribute('aria-hidden')).toBe('true');
    const letras = Array.from(escala.querySelectorAll<HTMLElement>('.letra-j'));
    expect(letras.map((l) => l.textContent).join('')).toBe('Pasaaltatami.');
    TestBed.inject(ApplicationRef).tick();
    const d = letras.map((l) => Number(l.style.getPropertyValue('--d')));
    expect(Math.min(...d)).toBe(-0.5);
    expect(Math.max(...d)).toBe(0.5);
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

  it('Maki ya no está en la portada (saluda en la introducción)', () => {
    const { raiz } = montar();
    expect(raiz.querySelector('.maki')).toBeNull();
    expect(raiz.querySelector('img[src*="maki"]')).toBeNull();
  });

  /** Simula que llega una foto del paso (su evento load) y deja terminar su decodificación. */
  async function llega(raiz: HTMLElement, paso: (typeof PASOS)[number]) {
    capa(raiz, `.${paso} img`).dispatchEvent(new Event('load'));
    await esperar(0);
  }

  it('las fotos del paso no se piden al cargar: llegan en reposo, tras el load, una detrás de otra', async () => {
    const { fixture, raiz } = montar();
    for (const paso of PASOS) {
      expect(raiz.querySelector(`.${paso} img`)).withContext(`${paso}: nada en el primer render`).toBeNull();
    }
    await esperar();
    expect(enReposo.length).withContext('espera al reposo').toBe(1);
    expect(raiz.querySelector('.umbral img')).toBeNull();
    enReposo[0]();
    fixture.detectChanges();
    for (const [i, paso] of PASOS.entries()) {
      const imagen = capa(raiz, `.${paso} img`) as HTMLImageElement;
      const nombre = paso;
      // El umbral de escritorio (la foto vertical en el centro de un fichero ancho de penumbra) llega a 3848 px: la foto
      // a su resolución original.
      const anchos = paso === 'umbral' ? [1920, 2880, 3848] : [1280, 1920, 2560];
      expect(imagen.getAttribute('srcset')).toBe(
        anchos.map((w) => `${RUTA}${nombre}-escritorio-${w}.webp ${w}w`).join(', ')
      );
      expect(capa(raiz, `.${paso} source`).getAttribute('srcset')).toBe(
        `${RUTA}${nombre}-movil-720.webp 720w, ${RUTA}${nombre}-movil-1080.webp 1080w`
      );
      expect(imagen.getAttribute('fetchpriority')).toBe('low');
      expect(imagen.getAttribute('loading')).toBeNull();
      expect(imagen.getAttribute('alt')).toBe('');
      expect(capa(raiz, `.${paso}`).getAttribute('aria-hidden')).toBe('true');
      const siguiente = PASOS[i + 1];
      if (siguiente) {
        expect(raiz.querySelector(`.${siguiente} img`)).withContext(`${siguiente} espera a ${paso}`).toBeNull();
      }
      await llega(raiz, paso);
      fixture.detectChanges();
    }
    expect(raiz.querySelectorAll('img[fetchpriority="high"]').length).withContext('solo la fachada es prioritaria').toBe(1);
    // Tres planos y nada más: sin ventanas ni fotos de la puerta abierta aparte.
    expect(raiz.querySelectorAll('.plano').length).toBe(3);
    expect(raiz.querySelector('.ventana, [srcset*="puerta-abierta"]')).toBeNull();
    fixture.destroy();
  });

  it('con la introducción en pantalla no pide, ni decodifica ni prepara el interior: lo hace al acabar ella', async () => {
    const { fixture, componente, raiz } = montarMedido(1440, 900, () => TestBed.inject(EscaparateIntroService).empezar());
    const intro = TestBed.inject(EscaparateIntroService);
    componente.pintar(0);
    await esperar();
    expect(enReposo.length).withContext('no espera al reposo mientras se anima el cinturón').toBe(0);
    expect(raiz.querySelector('.umbral img')).toBeNull();
    expect(decodificar).not.toHaveBeenCalled();
    expect(capa(raiz, '.fachada').style.willChange).toBe('');
    intro.acabar();
    await esperar();
    expect(enReposo.length).withContext('al acabar, en el primer reposo').toBe(1);
    enReposo[0]();
    fixture.detectChanges();
    for (const paso of PASOS) {
      await llega(raiz, paso);
      fixture.detectChanges();
    }
    expect(decodificar).toHaveBeenCalledTimes(2);
    expect(capa(raiz, '.fachada').style.willChange).withContext('preparada antes del primer scroll').toBe('transform, opacity');
    fixture.destroy();
  });

  it('sin introducción (ya vista en la sesión) prepara el interior enseguida, en el primer reposo', async () => {
    const { fixture } = montar();
    expect(TestBed.inject(EscaparateIntroService).enCurso()).toBeFalse();
    await esperar();
    expect(enReposo.length).toBe(1);
    fixture.destroy();
  });

  it('si se destruye con la introducción en pantalla, al acabar ella no pide nada', async () => {
    const { fixture, raiz } = montar(() => TestBed.inject(EscaparateIntroService).empezar());
    const intro = TestBed.inject(EscaparateIntroService);
    await esperar();
    fixture.destroy();
    intro.acabar();
    await esperar();
    expect(enReposo.length).toBe(0);
    expect(raiz.querySelector('.umbral img')).toBeNull();
  });

  it('mientras falta una foto del interior la cámara no pasa de la fachada; al llegar, repinta sin esperar al scroll', async () => {
    const { fixture, componente, raiz } = montarMedido();
    await esperar();
    enReposo[0]();
    fixture.detectChanges();
    // Ninguna ha llegado: a mitad del recorrido la fachada sigue a la vista y el interior, apagado.
    componente.pintar(0.7);
    expect(capa(raiz, '.fachada').style.opacity).toBe('1');
    expect(capa(raiz, '.umbral').style.opacity).toBe('0');
    const quieta = leer(capa(raiz, '.fachada').style.transform).escala;
    await llega(raiz, 'umbral');
    fixture.detectChanges();
    expect(capa(raiz, '.fachada').style.opacity).withContext('sin tatami tampoco cruza').toBe('1');
    expect(leer(capa(raiz, '.fachada').style.transform).escala).toBeCloseTo(quieta, 4);
    await llega(raiz, 'tatami');
    // Con las dos, el mismo progreso ya está dentro: la fachada y el umbral quedaron atrás.
    expect(capa(raiz, '.fachada').style.opacity).toBe('0');
    expect(capa(raiz, '.tatami').style.opacity).toBe('1');
    fixture.destroy();
  });

  it('cada foto del interior se decodifica antes de que la cámara la use (si falla la decodificación, se usa igual)', async () => {
    const pendientes: (() => void)[] = [];
    decodificar.and.callFake(
      () => new Promise<void>((resolver, rechazar) => pendientes.push(pendientes.length ? resolver : () => rechazar(new Error('x'))))
    );
    const { fixture, componente, raiz } = montarMedido();
    await esperar();
    enReposo[0]();
    fixture.detectChanges();
    componente.pintar(0.7);
    await llega(raiz, 'umbral');
    fixture.detectChanges();
    await llega(raiz, 'tatami');
    fixture.detectChanges();
    expect(decodificar).toHaveBeenCalledTimes(2);
    // Han llegado las dos pero aún se decodifican: la cámara sigue ante la fachada.
    expect(capa(raiz, '.fachada').style.opacity).toBe('1');
    expect(capa(raiz, '.umbral').style.opacity).toBe('0');
    pendientes[0]();
    await esperar(0);
    expect(capa(raiz, '.fachada').style.opacity).withContext('falta el tatami').toBe('1');
    pendientes[1]();
    await esperar(0);
    expect(capa(raiz, '.fachada').style.opacity).toBe('0');
    expect(capa(raiz, '.tatami').style.opacity).toBe('1');
    fixture.destroy();
  });

  it('con el interior listo, los tres planos se preparan como capas (will-change) aún arriba, antes del primer scroll', async () => {
    const { fixture, componente, raiz } = montarMedido();
    componente.pintar(0);
    for (const selector of ['.fachada', '.umbral', '.tatami']) {
      expect(capa(raiz, selector).style.willChange).withContext(`${selector} sin interior`).toBe('');
    }
    await conInterior(fixture, raiz);
    for (const selector of ['.fachada', '.umbral', '.tatami']) {
      expect(capa(raiz, selector).style.willChange).withContext(selector).toBe('transform, opacity');
    }
    // Volver arriba del todo no las quita: el siguiente recorrido no tiene que volver a prepararlas.
    const reloj = relojSimulado();
    componente.pintar(0.3);
    componente.pintar(0);
    expect(reloj.raf).withContext('la inercia ha corrido').toHaveBeenCalled();
    expect(reloj.hastaAsentarse()).withContext('se asienta en 0').toBeLessThan(1000);
    expect(capa(raiz, '.umbral').style.willChange).toBe('transform, opacity');
    fixture.destroy();
  });

  it('pinta solo transform y opacity, con los valores de la cámara: al final, el tatami solo, con luz plena y el nombre', async () => {
    const { fixture, componente, raiz } = montarMedido();
    await conInterior(fixture, raiz);
    componente.pintar(1);
    expect(capa(raiz, '.texto-a').style.opacity).toBe('0');
    expect(capa(raiz, '.texto-a').style.transform).toBe('translateY(-24px)');
    // Las letras del titular, ya juntas y crecidas un 12 %.
    expect(capa(raiz, '.a-escala').style.getPropertyValue('--j')).toBe('0');
    expect(capa(raiz, '.a-escala').style.transform).toBe('scale(1.12)');
    expect(capa(raiz, '.aviso').style.opacity).toBe('0');
    expect(capa(raiz, '.fachada').style.opacity).toBe('0');
    expect(capa(raiz, '.umbral').style.opacity).toBe('0');
    expect(capa(raiz, '.tatami').style.opacity).toBe('1');
    expect(capa(raiz, '.penumbra').style.opacity).toBe('0');
    expect(capa(raiz, '.destello').style.opacity).toBe('0');
    // El tatami, donde lo pone la cámara (fotograma 1, sin balanceo al estar parada). Su caja es la foto reducida
    // (REDUCCION_INTERIOR): la escala que se escribe es la de la cámara por esa reducción, y la esquina no cambia.
    const esperado = fotograma(montarEscena('escritorio', 1440, 900), 1).tatami;
    const pintado = leer(capa(raiz, '.tatami').style.transform);
    expect(pintado.x).toBeCloseTo(esperado.x, 1);
    expect(pintado.y).toBeCloseTo(esperado.y, 1);
    expect(pintado.escala).toBeCloseTo(esperado.escala * REDUCCION_INTERIOR.escritorio.tatami, 4);
    expect(capa(raiz, '.texto-b').style.opacity).toBe('1');
    expect(capa(raiz, '.texto-b').style.transform).toBe('scale(1)');
    for (const selector of CAPAS_PINTADAS) {
      const lista = propiedades(capa(raiz, selector));
      const permitidas = PLANOS.includes(selector) ? ['transform', 'opacity', 'will-change'] : ['transform', 'opacity'];
      expect(lista.every((p) => permitidas.includes(p)))
        .withContext(`${selector}: ${lista.join(', ')}`)
        .toBeTrue();
    }
    fixture.destroy();
  });

  it('en 0 la fachada se queda en la caja de la hoja de estilos (la del primer pintado) y se ve el interior oscuro', async () => {
    const { fixture, componente, raiz } = montarMedido();
    await conInterior(fixture, raiz);
    componente.pintar(0);
    expect(capa(raiz, '.fachada').style.transform).toBe('translate(0px, 0px) scale(1)');
    expect(capa(raiz, '.fachada').style.opacity).toBe('1');
    expect(capa(raiz, '.umbral').style.opacity).toBe('1');
    expect(capa(raiz, '.tatami').style.opacity).toBe('1');
    expect(capa(raiz, '.penumbra').style.opacity).toBe('0.8');
    fixture.destroy();
  });

  it('el umbral y el tatami tienen la caja de su foto reducida y en pantalla quedan donde y como los pone la cámara', async () => {
    // Las cajas las pone la hoja de estilos con la consulta real del navegador de las pruebas: se usa ese encuadre.
    const encuadre = innerWidth <= 767 || innerHeight >= innerWidth ? 'movil' : 'escritorio';
    movil = encuadre === 'movil';
    const { fixture, componente, raiz } = montarMedido(1440, 900);
    await conInterior(fixture, raiz);
    const reloj = relojSimulado();
    let vistos = 0;
    for (const p of [0, 0.5, 0.82]) {
      componente.pintar(p);
      reloj.hastaAsentarse();
      const f = fotograma(montarEscena(encuadre, 1440, 900), p);
      const camara = capa(raiz, '.camara').getBoundingClientRect();
      for (const plano of ['umbral', 'tatami'] as const) {
        const el = capa(raiz, `.${plano}`);
        const [ancho, alto] = cajaInterior(ESCENAS[encuadre][plano], REDUCCION_INTERIOR[encuadre][plano]);
        expect(el.offsetWidth).withContext(`${plano}: ancho de la caja`).toBe(ancho);
        expect(el.offsetHeight).withContext(`${plano}: alto de la caja`).toBe(alto);
        if (!f[plano].visible) {
          continue;
        }
        vistos++;
        // En pantalla, el fichero entero a la escala de la cámara y con su esquina donde ella dice.
        const [anchoFoto, altoFoto] = cajaInterior(ESCENAS[encuadre][plano], 1);
        const r = el.getBoundingClientRect();
        expect(r.width).withContext(`${plano} en ${p}`).toBeCloseTo(anchoFoto * f[plano].escala, 0);
        expect(r.height).withContext(`${plano} en ${p}`).toBeCloseTo(altoFoto * f[plano].escala, 0);
        expect(r.left - camara.left).withContext(`${plano} en ${p}`).toBeCloseTo(f[plano].x, 0);
        expect(r.top - camara.top).withContext(`${plano} en ${p}`).toBeCloseTo(f[plano].y, 0);
      }
    }
    expect(vistos).toBeGreaterThan(2);
    fixture.destroy();
  });

  it('a mitad del recorrido la fachada se acerca relativa a su caja, con will-change, que se conserva al llegar', async () => {
    const { fixture, componente, raiz } = montarMedido();
    await conInterior(fixture, raiz);
    componente.pintar(0.5);
    const escena = montarEscena('escritorio', 1440, 900);
    const esperado = relativaABase(fotograma(escena, 0.5).fachada, baseFachada(escena));
    const fachada = capa(raiz, '.fachada');
    const pintado = leer(fachada.style.transform);
    expect(pintado.escala).toBeCloseTo(esperado.escala, 4);
    expect(pintado.x).toBeCloseTo(esperado.x, 1);
    expect(pintado.escala).toBeGreaterThan(2);
    for (const selector of ['.fachada', '.umbral', '.tatami']) {
      expect(capa(raiz, selector).style.willChange).withContext(selector).toBe('transform, opacity');
    }

    // La inercia lleva lo pintado hasta el final; al asentarse en 1 las capas siguen preparadas.
    const reloj = relojSimulado();
    componente.pintar(1);
    expect(capa(raiz, '.fachada').style.willChange).withContext('aún en camino').toBe('transform, opacity');
    expect(reloj.hastaAsentarse()).toBeLessThan(1000);
    for (const selector of PLANOS) {
      expect(capa(raiz, selector).style.willChange).withContext(selector).toBe('transform, opacity');
    }
    fixture.destroy();
  });

  it('al asentarse en el final no suelta ninguna capa: el tatami quieto no pasa por un fotograma sin su foto', async () => {
    const { fixture, componente, raiz } = montarMedido(412, 915);
    await conInterior(fixture, raiz);
    componente.pintar(0);
    // Cada valor de will-change que tuvo un plano antes de cada escritura de su estilo (los fotogramas simulados corren
    // seguidos, así que se lee el valor anterior de cada cambio y no el de cuando avisa el observador).
    const escritos = new Map(PLANOS.map((s) => [s, [] as string[]]));
    const leerWillChange = (estilo: string | null) => {
      const el = document.createElement('div');
      el.setAttribute('style', estilo ?? '');
      return el.style.willChange;
    };
    const anotar = (cambios: MutationRecord[]) => {
      for (const c of cambios) {
        const s = PLANOS.find((p) => (c.target as HTMLElement).matches(p))!;
        escritos.get(s)!.push(leerWillChange(c.oldValue));
      }
    };
    const observador = new MutationObserver(anotar);
    for (const s of PLANOS) {
      observador.observe(capa(raiz, s), { attributes: true, attributeFilter: ['style'], attributeOldValue: true });
    }
    const reloj = relojSimulado();
    // Baja hasta el final, se asienta, sigue quieto y vuelve a subir un poco: la capa nunca se suelta ni se rehace.
    componente.pintar(0.6);
    reloj.hastaAsentarse();
    componente.pintar(1);
    expect(reloj.hastaAsentarse()).withContext('se asienta en 1').toBeLessThan(1000);
    expect(capa(raiz, '.tatami').style.opacity).toBe('1');
    for (let i = 0; i < 30; i++) {
      reloj.fotograma();
    }
    componente.pintar(0.9);
    reloj.hastaAsentarse();
    anotar(observador.takeRecords());
    observador.disconnect();
    for (const s of PLANOS) {
      expect(escritos.get(s)!.length).withContext(`${s}: se ha pintado`).toBeGreaterThan(0);
      expect(capa(raiz, s).style.willChange).withContext(s).toBe('transform, opacity');
      expect(escritos.get(s)!.every((v) => v === 'transform, opacity'))
        .withContext(`${s}: ${escritos.get(s)!.join(' → ')}`)
        .toBeTrue();
    }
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
    const reloj = relojSimulado();
    componente.pintar(1);
    const nombre = () => Number(capa(raiz, '.texto-b').style.opacity);
    // Al principio del salto aún no se ve el nombre del final (no salta al final).
    expect(nombre()).toBe(0);
    expect(reloj.raf).toHaveBeenCalled();
    expect(reloj.hastaAsentarse()).toBeLessThan(1000);
    expect(nombre()).toBe(1);
    expect(capa(raiz, '.texto-a').style.opacity).toBe('0');
    const llamadas = reloj.raf.calls.count();
    for (let i = 0; i < 12; i++) {
      reloj.fotograma();
    }
    expect(reloj.raf.calls.count()).withContext('el bucle se para al asentarse').toBe(llamadas);
    fixture.destroy();
  });

  it('en móvil la cámara usa la escena de las fotos verticales, y cambia al girar la pantalla', async () => {
    movil = true;
    const { fixture, componente, raiz } = montarMedido(390, 844);
    await conInterior(fixture, raiz);
    componente.pintar(0.5);
    const esperado = fotograma(montarEscena('movil', 390, 844), 0.5).umbral;
    const enMovil = leer(capa(raiz, '.umbral').style.transform);
    expect(enMovil.escala).toBeCloseTo(esperado.escala * REDUCCION_INTERIOR.movil.umbral, 4);
    expect(enMovil.x).toBeCloseTo(esperado.x, 1);
    movil = false;
    componente.pintar(0.5);
    expect(leer(capa(raiz, '.umbral').style.transform).escala).not.toBeCloseTo(enMovil.escala, 4);
    fixture.destroy();
  });

  for (const [caso, preparar] of [
    ['menos movimiento', () => (menosMovimiento = true)],
    [
      'ahorro de datos',
      () =>
        spyOnProperty(navigator as Navigator & { connection?: unknown }, 'connection').and.returnValue({ saveData: true }),
    ],
  ] as const) {
    it(`con ${caso}: fachada fija, interior fijo tras el hueco, sin recorrido ni animaciones de entrada`, async () => {
      preparar();
      spyOn(Element.prototype, 'getBoundingClientRect').and.returnValue({ width: 1440, height: 900 } as DOMRect);
      const raf = spyOn(globalThis, 'requestAnimationFrame').and.callThrough();
      const { componente, raiz } = montar();
      expect(raiz.classList).toContain('sin-recorrido');
      // El umbral y el tatami están, con su foto, colocados como en el fotograma 0 y sin will-change.
      const f0 = fotograma(montarEscena('escritorio', 1440, 900), 0, undefined, false);
      for (const plano of ['umbral', 'tatami'] as const) {
        const el = capa(raiz, `.${plano}`);
        expect(el.querySelector('img')).withContext(plano).not.toBeNull();
        const t = leer(el.style.transform);
        expect(t.escala).withContext(plano).toBeCloseTo(f0[plano].escala * REDUCCION_INTERIOR.escritorio[plano], 4);
        expect(t.x).withContext(plano).toBeCloseTo(f0[plano].x, 1);
        expect(t.y).withContext(plano).toBeCloseTo(f0[plano].y, 1);
        expect(el.style.opacity).withContext(plano).toBe('1');
        expect(el.style.willChange).withContext(plano).toBe('');
      }
      await esperar();
      expect(enReposo.length).withContext('no espera al reposo').toBe(0);
      componente.pintar(0.5);
      expect(raf).withContext('sin rAF').not.toHaveBeenCalled();
      const fijo = capa(raiz, '.umbral').style.transform;
      componente.pintar(1);
      expect(capa(raiz, '.umbral').style.transform).withContext('no se mueve').toBe(fijo);
      for (const selector of ['.fachada', '.penumbra', '.destello', '.texto-a', '.texto-b', '.aviso']) {
        expect(capa(raiz, selector).getAttribute('style')).withContext(selector).toBeNull();
      }
      for (const selector of ['.texto-a .a', '.entrada-cta', '.vaiven']) {
        expect(getComputedStyle(capa(raiz, selector)).animationName).withContext(selector).toBe('none');
      }
      // El titular y el botón se ven.
      expect(getComputedStyle(capa(raiz, '.texto-a')).opacity).toBe('1');
      expect(getComputedStyle(capa(raiz, '.boton')).display).not.toBe('none');
    });
  }

  it('con movimiento, la entrada del titular, del botón y el vaivén están animados; la cámara, quieta', () => {
    const { raiz } = montar();
    expect(raiz.classList).not.toContain('sin-recorrido');
    for (const selector of ['.texto-a .a', '.entrada-cta', '.vaiven']) {
      expect(getComputedStyle(capa(raiz, selector)).animationName).withContext(selector).not.toBe('none');
    }
  });

  it('al cargar, la portada aparece ya en su encuadre: la cámara no tiene acercamiento de entrada', () => {
    const { raiz } = montar();
    const camara = getComputedStyle(capa(raiz, '.camara'));
    expect(camara.animationName).toBe('none');
    expect(camara.transform).toBe('none');
  });

  it('al destruirse no pide las fotos del paso ni sigue pintando', async () => {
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
    expect(raiz.querySelector('.umbral img')).toBeNull();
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

  it('junto a «Pide tu clase gratis» va su gemelo «Inscríbete ya» (contorno), que lleva a la preinscripción', () => {
    const { raiz } = montar();
    const primario = capa(raiz, '.entrada-cta .boton');
    const gemelo = primario.nextElementSibling as HTMLAnchorElement;
    expect(gemelo.matches('a.boton-gemelo')).toBeTrue();
    expect(gemelo.textContent!.trim()).toBe('Inscríbete ya');
    expect(gemelo.getAttribute('href')).toBe('/preinscripcion');
  });

  it('bordeSuperiorCta es el borde superior del botón del héroe', () => {
    const { componente, raiz } = montar();
    spyOn(capa(raiz, '.cta'), 'getBoundingClientRect').and.returnValue({ top: 321 } as DOMRect);
    expect(componente.bordeSuperiorCta()).toBe(321);
  });

  it('en el navegador, al destruirse cancela el fotograma de la inercia', () => {
    const cancelar = spyOn(globalThis, 'cancelAnimationFrame').and.callThrough();
    const { fixture } = montar(() => TestBed.overrideProvider(PLATFORM_ID, { useValue: 'browser' }));
    fixture.destroy();
    expect(cancelar).toHaveBeenCalled();
  });

  it('en el servidor (prerender) no pide ni cancela fotogramas: ni al pintar ni al destruirse', () => {
    const pedir = spyOn(globalThis, 'requestAnimationFrame').and.callThrough();
    const cancelar = spyOn(globalThis, 'cancelAnimationFrame').and.callThrough();
    const { fixture, componente } = montar(() => TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' }));
    componente.pintar(0);
    componente.pintar(0.7);
    fixture.destroy();
    expect(pedir).not.toHaveBeenCalled();
    expect(cancelar).not.toHaveBeenCalled();
  });
});
