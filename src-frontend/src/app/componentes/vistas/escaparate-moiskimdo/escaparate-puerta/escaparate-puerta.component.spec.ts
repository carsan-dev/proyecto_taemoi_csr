import { TestBed } from '@angular/core/testing';

import { EscaparateReservaService } from '../escaparate-reserva.service';
import { FOTOGRAMAS, FotogramaCargado, ordenPrecarga, rutaFotograma } from './escaparate-puerta.animacion';
import { EscaparatePuertaComponent } from './escaparate-puerta.component';

/** Una carga de fotograma que el test resuelve o rechaza cuando quiere. */
interface CargaPendiente {
  ruta: string;
  resolver: (f: FotogramaCargado) => void;
  rechazar: (e: unknown) => void;
}

/** Fotograma falso: un lienzo pequeño sirve de fuente para drawImage. */
function fotograma(): FotogramaCargado {
  const fuente = document.createElement('canvas');
  fuente.width = 16;
  fuente.height = 9;
  return { fuente, ancho: 16, alto: 9 };
}

/** Deja pasar el primer pintado (requestAnimationFrame + setTimeout) y las promesas resueltas. */
const esperar = (ms = 60) => new Promise<void>((r) => setTimeout(r, ms));

describe('EscaparatePuertaComponent', () => {
  let menosMovimiento: boolean;
  let movil: boolean;
  let cargas: CargaPendiente[];
  /** Quien escucha el cambio de la consulta del juego vertical (girar la pantalla o cambiar su tamaño). */
  let cambiosDeConsulta: (() => void)[];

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

  /** Monta, da tamaño al escenario y espera a que arranque la precarga. */
  async function montarConPrecarga() {
    const montado = montar();
    const escenario = capa(montado.raiz, '.escenario');
    spyOnProperty(escenario, 'clientWidth').and.returnValue(320);
    spyOnProperty(escenario, 'offsetHeight').and.returnValue(180);
    await esperar();
    return montado;
  }

  const capa = (raiz: HTMLElement, selector: string) => raiz.querySelector<HTMLElement>(selector)!;
  const rutas = () => cargas.map((c) => c.ruta.split('/').slice(-2).join('/'));
  /** Las rutas (carpeta/fichero) que pide la precarga del juego, en su orden. */
  const rutasEnOrden = (juego: 'escritorio' | 'movil') =>
    ordenPrecarga(FOTOGRAMAS[juego]).map((i) => rutaFotograma(juego, i).split('/').slice(-2).join('/'));
  /** Progreso cuya posición en la secuencia de escritorio es `posicion` (fraccionaria). */
  const progresoDe = (posicion: number) => 0.08 + (0.8 * posicion) / (FOTOGRAMAS.escritorio - 1);

  beforeEach(() => {
    menosMovimiento = false;
    movil = false;
    cargas = [];
    cambiosDeConsulta = [];
    spyOn(globalThis, 'matchMedia').and.callFake(
      (consulta: string) =>
        ({
          get matches() {
            return consulta.includes('reduce') ? menosMovimiento : consulta.includes('max-width: 767px') && movil;
          },
          media: consulta,
          addEventListener: (_tipo: string, avisar: () => void) => cambiosDeConsulta.push(avisar),
          removeEventListener: (_tipo: string, avisar: () => void) =>
            (cambiosDeConsulta = cambiosDeConsulta.filter((a) => a !== avisar)),
        }) as unknown as MediaQueryList
    );
    spyOn(EscaparatePuertaComponent.prototype as unknown as { cargarImagen: () => void }, 'cargarImagen').and.callFake(
      ((ruta: string) =>
        new Promise<FotogramaCargado>((resolver, rechazar) => cargas.push({ ruta, resolver, rechazar }))) as never
    );
  });

  it('un solo h1 con el nombre (accesible aunque se vea al final), el titular y «Baja para entrar ↓»', () => {
    const { raiz } = montar();
    expect(raiz.querySelectorAll('h1').length).toBe(1);
    expect(raiz.querySelector('h1')?.textContent).toContain("Moi's Kim Do");
    expect(raiz.textContent).toContain('Pasa al tatami.');
    expect(raiz.textContent).toContain('Baja para entrar ↓');
  });

  it('el primer fotograma es una imagen normal y prioritaria con alt; el lienzo queda oculto a los lectores', () => {
    const { raiz } = montar();
    const imagen = capa(raiz, 'img.fachada') as HTMLImageElement;
    expect(imagen.getAttribute('src')).toBe('assets/media/escaparate/puerta/escritorio/f-001.webp');
    expect(imagen.getAttribute('fetchpriority')).toBe('high');
    expect(imagen.getAttribute('loading')).toBeNull();
    expect(imagen.alt).toContain('Fachada de la escuela');
    expect(capa(raiz, 'source').getAttribute('srcset')).toBe('assets/media/escaparate/puerta/movil/f-001.webp');
    expect(capa(raiz, 'canvas').getAttribute('aria-hidden')).toBe('true');
    expect(raiz.querySelectorAll('img').length).toBe(1);
  });

  it('pinta los textos y el velo solo con transform y opacity según el progreso', () => {
    const { componente, raiz } = montar();
    componente.pintar(1);
    expect(capa(raiz, '.texto-a').style.opacity).toBe('0');
    expect(capa(raiz, '.texto-a').style.transform).toBe('translateY(-24px)');
    expect(capa(raiz, '.velo-titular').style.opacity).toBe('0');
    expect(capa(raiz, '.texto-b').style.opacity).toBe('1');
    expect(capa(raiz, '.texto-b').style.transform).toBe('scale(1)');
    expect(capa(raiz, '.aviso').style.opacity).toBe('0');
    for (const selector of ['.texto-a', '.texto-b', '.aviso', '.velo-titular', 'canvas']) {
      const estilo = capa(raiz, selector).style;
      const propiedades = Array.from({ length: estilo.length }, (_, i) => estilo.item(i));
      expect(propiedades.every((p) => p === 'transform' || p === 'opacity'))
        .withContext(`${selector}: ${propiedades.join(', ')}`)
        .toBeTrue();
    }
  });

  it('sin progreso (no hay recorrido) no pinta nada', () => {
    const { componente, raiz } = montar();
    componente.pintar(null);
    expect(capa(raiz, '.texto-a').getAttribute('style')).toBeNull();
    expect(capa(raiz, '.texto-b').getAttribute('style')).toBeNull();
  });

  it('precarga después del primer pintado, de cuatro en cuatro: f-001 y luego uno de cada tres', async () => {
    const { fixture } = montar();
    expect(cargas.length).withContext('nada antes del primer pintado').toBe(0);
    await esperar();
    const orden = rutasEnOrden('escritorio');
    expect(rutas()).toEqual(['escritorio/f-001.webp', 'escritorio/f-004.webp', 'escritorio/f-007.webp', 'escritorio/f-010.webp']);
    expect(rutas()).toEqual(orden.slice(0, 4));
    cargas[1].resolver(fotograma());
    await esperar(0);
    expect(rutas()[4]).toBe(orden[4]);
    expect(cargas.length).toBe(5);
    fixture.destroy();
  });

  it('acaba pidiendo todos los fotogramas del juego, cada uno una vez', async () => {
    const { fixture } = montar();
    await esperar();
    for (let resueltas = 0; resueltas < cargas.length; resueltas++) {
      cargas[resueltas].resolver(fotograma());
      await esperar(0);
    }
    expect(rutas()).toEqual(rutasEnOrden('escritorio'));
    expect(new Set(rutas()).size).toBe(FOTOGRAMAS.escritorio);
    fixture.destroy();
  });

  it(`en móvil (o en vertical) carga el juego de ${FOTOGRAMAS.movil} fotogramas verticales`, async () => {
    movil = true;
    const { fixture } = montar();
    await esperar();
    expect(rutas()[0]).toBe('movil/f-001.webp');
    expect(rutas()).toEqual(rutasEnOrden('movil').slice(0, 4));
    fixture.destroy();
  });

  it('si la pantalla pasa de vertical a apaisada, cambia al juego de escritorio (como la imagen de respaldo)', async () => {
    movil = true;
    const { fixture, componente, raiz } = await montarConPrecarga();
    const lienzo = capa(raiz, 'canvas') as HTMLCanvasElement;
    const dibujar = spyOn(CanvasRenderingContext2D.prototype, 'drawImage').and.callThrough();
    const vertical = fotograma();
    cargas[0].resolver(vertical);
    componente.pintar(0);
    await esperar();
    expect(dibujar.calls.mostRecent().args[0]).toBe(vertical.fuente);
    expect(lienzo.style.opacity).toBe('1');

    // Gira (o se ensancha): cambia la consulta del juego vertical.
    movil = false;
    cambiosDeConsulta.forEach((avisar) => avisar());
    await esperar();
    // Mientras no llega el primero del juego nuevo, se ve el respaldo (que el <picture> ya cambió a escritorio).
    expect(lienzo.style.opacity).toBe('0');
    expect(rutas().slice(-4)).toEqual(rutasEnOrden('escritorio').slice(0, 4));
    // Lo que llegue tarde del juego vertical no se pinta ni cuenta.
    dibujar.calls.reset();
    cargas[1].resolver(fotograma());
    await esperar();
    expect(dibujar).not.toHaveBeenCalled();

    const apaisado = fotograma();
    cargas[cargas.length - 4].resolver(apaisado);
    await esperar();
    expect(dibujar.calls.mostRecent().args[0]).toBe(apaisado.fuente);
    expect(lienzo.style.opacity).toBe('1');
    fixture.destroy();
  });

  it('dibuja en el lienzo el fotograma más cercano ya cargado y lo muestra; no redibuja si no cambia', async () => {
    const { fixture, componente, raiz } = await montarConPrecarga();
    const lienzo = capa(raiz, 'canvas') as HTMLCanvasElement;
    const dibujar = spyOn(CanvasRenderingContext2D.prototype, 'drawImage').and.callThrough();
    componente.pintar(0.5);
    expect(dibujar).not.toHaveBeenCalled();
    expect(lienzo.style.opacity).toBe('');

    cargas[0].resolver(fotograma());
    await esperar();
    // Se pidió el fotograma de 0,5 (hacia la mitad del paseo) y solo está el 1: se dibuja ese, sin esperar a un scroll.
    expect(dibujar).toHaveBeenCalledTimes(1);
    expect(lienzo.style.opacity).toBe('1');
    expect(lienzo.width).toBe(320 * Math.min(globalThis.devicePixelRatio || 1, 2));

    componente.pintar(0.5);
    componente.pintar(0.51);
    expect(dibujar).withContext('mismo fotograma disponible').toHaveBeenCalledTimes(1);
    fixture.destroy();
  });

  it('entre dos fotogramas cargados dibuja el anterior y funde encima el siguiente con la parte decimal', async () => {
    const { fixture, componente } = await montarConPrecarga();
    // Carga hasta tener f-001 y f-002 (f-002 llega en la segunda pasada de la precarga).
    const fuentes = new Map<string, CanvasImageSource>();
    for (let resueltas = 0; !fuentes.has('escritorio/f-002.webp') && resueltas < cargas.length; resueltas++) {
      const f = fotograma();
      fuentes.set(rutas()[resueltas], f.fuente);
      cargas[resueltas].resolver(f);
      await esperar(0);
    }
    const alfas: number[] = [];
    const dibujar = spyOn(CanvasRenderingContext2D.prototype, 'drawImage').and.callFake(function (
      this: CanvasRenderingContext2D
    ) {
      alfas.push(this.globalAlpha);
    } as never);
    // Primer pintado (sin inercia): está en reposo en 0,25 y se asienta en un solo fotograma, sin fundido.
    componente.pintar(progresoDe(0.25));
    expect(dibujar.calls.count()).toBeLessThanOrEqual(1);
    expect(alfas.every((a) => a === 1)).toBeTrue();

    // En movimiento (la inercia aún no ha llegado) se dibuja el anterior y encima el siguiente con la parte decimal.
    dibujar.calls.reset();
    alfas.length = 0;
    componente.pintar(progresoDe(5));
    expect(dibujar).toHaveBeenCalledTimes(2);
    expect(dibujar.calls.argsFor(0)[0]).toBe(fuentes.get('escritorio/f-001.webp')!);
    expect(dibujar.calls.argsFor(1)[0]).toBe(fuentes.get('escritorio/f-002.webp')!);
    expect(alfas[0]).toBe(1);
    expect(alfas[1]).toBeGreaterThan(0.05);
    expect(alfas[1]).toBeLessThan(0.99);

    fixture.destroy();
  });

  it('con inercia: tras un salto, lo pintado persigue al progreso, llega en menos de 1 s y el bucle se para', async () => {
    const { fixture, componente, raiz } = montar();
    componente.pintar(0);
    // Un rato en reposo: el primer paso del salto no puede contar todo ese tiempo como si fuera un cuadro.
    await esperar(300);
    const raf = spyOn(globalThis, 'requestAnimationFrame').and.callThrough();
    componente.pintar(1);
    const titular = () => Number(capa(raiz, '.texto-a').style.opacity);
    // Al principio del salto aún se ve casi todo el titular (no salta al final).
    expect(titular()).toBeGreaterThan(0.5);
    expect(raf).toHaveBeenCalled();
    await esperar(900);
    expect(titular()).toBe(0);
    expect(capa(raiz, '.texto-b').style.opacity).toBe('1');
    // Asentado: no queda ningún requestAnimationFrame pidiendo más cuadros.
    const llamadas = raf.calls.count();
    await esperar(200);
    expect(raf.calls.count()).withContext('el bucle se para al asentarse').toBe(llamadas);
    fixture.destroy();
  });

  it('si un fotograma falla, se salta y la precarga sigue', async () => {
    const { fixture } = await montarConPrecarga();
    cargas[0].rechazar(new Error('404'));
    await esperar(0);
    expect(rutas()[4]).toBe(rutasEnOrden('escritorio')[4]);
    fixture.destroy();
  });

  it('con menos movimiento no hay secuencia: no precarga, no pinta y el escenario no tiene recorrido', async () => {
    menosMovimiento = true;
    const { componente, raiz } = montar();
    await esperar();
    expect(cargas.length).toBe(0);
    expect(raiz.classList).toContain('sin-secuencia');
    componente.pintar(0.5);
    for (const selector of ['.texto-a', '.texto-b', '.aviso', '.velo-titular', 'canvas']) {
      expect(capa(raiz, selector).getAttribute('style')).withContext(selector).toBeNull();
    }
  });

  it('con ahorro de datos tampoco hay secuencia ni precarga', async () => {
    spyOnProperty(navigator as Navigator & { connection?: unknown }, 'connection').and.returnValue({ saveData: true });
    const { raiz } = montar();
    await esperar();
    expect(cargas.length).toBe(0);
    expect(raiz.classList).toContain('sin-secuencia');
  });

  it('al destruirse antes del primer pintado no llega a precargar', async () => {
    const { fixture } = montar();
    fixture.destroy();
    await esperar();
    expect(cargas.length).toBe(0);
  });

  it('al destruirse a media precarga no pide más fotogramas ni dibuja', async () => {
    const { fixture, componente } = await montarConPrecarga();
    const dibujar = spyOn(CanvasRenderingContext2D.prototype, 'drawImage');
    componente.pintar(0);
    fixture.destroy();
    for (const carga of cargas) {
      carga.resolver(fotograma());
    }
    await esperar();
    expect(cargas.length).toBe(4);
    expect(dibujar).not.toHaveBeenCalled();
  });

  it('progreso mide el contenedor y el escenario', () => {
    const { componente, raiz } = montar();
    const puerta = capa(raiz, '.puerta');
    const escenario = capa(raiz, '.escenario');
    spyOn(puerta, 'getBoundingClientRect').and.returnValue({ top: -450 } as DOMRect);
    spyOnProperty(puerta, 'offsetHeight').and.returnValue(1900);
    spyOnProperty(escenario, 'offsetHeight').and.returnValue(1000);
    expect(componente.progreso()).toBe(0.5);
  });

  it('bordeSuperiorCta es el borde superior del botón del héroe', () => {
    const { componente, raiz } = montar();
    spyOn(capa(raiz, '.cta'), 'getBoundingClientRect').and.returnValue({ top: 321 } as DOMRect);
    expect(componente.bordeSuperiorCta()).toBe(321);
  });
});
