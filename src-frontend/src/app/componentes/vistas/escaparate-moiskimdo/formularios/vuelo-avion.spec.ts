import { RelojManual } from './testing/reloj-avion.testing';
import { RIZO_MS, SALIDA_MS, VUELTA_MS, VueloAvion } from './vuelo-avion';

describe('VueloAvion (botón de enviar con avión, pieza 6)', () => {
  let reloj: RelojManual;
  let boton: HTMLButtonElement;
  let capa: HTMLElement;
  let avion: HTMLElement;
  let estela: SVGSVGElement;
  let vuelo: VueloAvion;

  const rayasEncendidas = () => Array.from(estela.querySelectorAll('line')).filter((l) => l.style.opacity === '1').length;

  beforeEach(() => {
    reloj = new RelojManual();
    boton = document.createElement('button');
    capa = document.createElement('span');
    avion = document.createElement('span');
    estela = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    capa.append(estela, avion);
    boton.append(capa);
    document.body.append(boton);
    vuelo = new VueloAvion({ boton, capa, avion, estela }, reloj);
  });

  afterEach(() => {
    vuelo.parar();
    boton.remove();
  });

  it('el primer rizo va entero aunque la respuesta llegue enseguida, y luego sale en 500 ms', () => {
    const listo = jasmine.createSpy('listo');
    vuelo.despegar();
    reloj.avanzar(100);
    vuelo.aterrizar(true, listo);
    reloj.avanzar(RIZO_MS - 100 - 20);
    expect(listo).not.toHaveBeenCalled();
    expect(capa.classList.contains('saliendo')).toBeFalse();
    reloj.avanzar(40);
    expect(capa.classList.contains('saliendo')).toBeTrue();
    reloj.avanzar(SALIDA_MS - 60);
    expect(listo).not.toHaveBeenCalled();
    reloj.avanzar(80);
    expect(listo).toHaveBeenCalledTimes(1);
    // Al acabar, en reposo: sin transformación, sin capa de salida y sin estela.
    expect(avion.style.transform).toBe('');
    expect(capa.classList.contains('saliendo')).toBeFalse();
    expect(rayasEncendidas()).toBe(0);
  });

  it('si la respuesta llega a mitad del segundo rizo, acaba ese rizo antes de salir', () => {
    const listo = jasmine.createSpy('listo');
    vuelo.despegar();
    reloj.avanzar(RIZO_MS + 300);
    vuelo.aterrizar(true, listo);
    reloj.avanzar(RIZO_MS - 300 - 20);
    expect(capa.classList.contains('saliendo')).toBeFalse();
    reloj.avanzar(SALIDA_MS + 60);
    expect(listo).toHaveBeenCalledTimes(1);
  });

  it('fallo: acaba el rizo y vuelve a su sitio en 160 ms; nunca sale', () => {
    const listo = jasmine.createSpy('listo');
    vuelo.despegar();
    reloj.avanzar(50);
    vuelo.aterrizar(false, listo);
    reloj.avanzar(RIZO_MS - 50 - 20);
    expect(listo).not.toHaveBeenCalled();
    reloj.avanzar(VUELTA_MS + 40);
    expect(listo).toHaveBeenCalledTimes(1);
    expect(avion.style.transform).toBe('');
    expect(capa.classList.contains('saliendo')).toBeFalse();
  });

  it('rizos en bucle mientras no hay respuesta, con una estela de 5 o 6 rayas como mucho', () => {
    vuelo.despegar();
    reloj.avanzar(RIZO_MS * 3 + 450);
    expect(vuelo.fase).toBe('rizo');
    const encendidas = rayasEncendidas();
    expect(encendidas).toBeGreaterThanOrEqual(4);
    expect(encendidas).toBeLessThanOrEqual(6);
    expect(avion.style.transform).toMatch(/scale\(0\.80*\)/);
  });

  it('arranca desde el icono en reposo: en el primer fotograma apenas se ha movido', () => {
    vuelo.despegar();
    reloj.avanzar(16);
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(avion.style.transform)!;
    expect(Math.hypot(Number(m[1]), Number(m[2]))).toBeLessThan(0.5);
  });

  it('movimiento reducido: no vuela, no pide fotogramas y el resultado no espera', () => {
    reloj.reducir = true;
    const listo = jasmine.createSpy('listo');
    vuelo.despegar();
    vuelo.aterrizar(true, listo);
    expect(listo).toHaveBeenCalledTimes(1);
    expect(reloj.pedidos).toBe(0);
    expect(avion.style.transform).toBe('');
  });

  it('parar en pleno vuelo deja el avión en reposo y no avisa', () => {
    const listo = jasmine.createSpy('listo');
    vuelo.despegar();
    reloj.avanzar(300);
    vuelo.aterrizar(true, listo);
    vuelo.parar();
    reloj.avanzar(2000);
    expect(listo).not.toHaveBeenCalled();
    expect(vuelo.fase).toBeNull();
    expect(avion.style.transform).toBe('');
  });

  it('en una hoja estrecha el arco de salida se encoge para no salirse', () => {
    const ancho = new VueloAvion({ boton, capa, avion, estela }, reloj);
    spyOn(avion, 'getBoundingClientRect').and.returnValue(new DOMRect(100, 0, 20, 20));
    const hoja = document.createElement('app-escaparate-hoja');
    document.body.append(hoja);
    hoja.append(boton);
    spyOn(hoja, 'getBoundingClientRect').and.returnValue(new DOMRect(0, 0, 200, 400));
    ancho.despegar();
    ancho.aterrizar(true, () => undefined);
    reloj.avanzar(RIZO_MS + SALIDA_MS - 40);
    const m = /translate\(([-\d.]+)px/.exec(avion.style.transform)!;
    // Sitio a la derecha del icono: 200 − 110 − 12 = 78 px (en lugar de 160).
    expect(Number(m[1])).toBeLessThanOrEqual(78);
    ancho.parar();
    hoja.remove();
  });

  describe('con la pestaña en segundo plano', () => {
    beforeEach(() => jasmine.clock().install());
    afterEach(() => jasmine.clock().uninstall());

    it('respuesta con la pestaña oculta: entrega al momento, sin esperar fotogramas', () => {
      const listo = jasmine.createSpy('listo');
      vuelo.despegar();
      reloj.avanzar(100);
      spyOnProperty(document, 'hidden').and.returnValue(true);
      vuelo.aterrizar(false, listo);
      expect(listo).toHaveBeenCalledTimes(1);
      expect(vuelo.fase).toBeNull();
      expect(avion.style.transform).toBe('');
      expect(rayasEncendidas()).toBe(0);
    });

    it('la pestaña se oculta en pleno vuelo con la respuesta ya llegada: entrega en el acto', () => {
      const listo = jasmine.createSpy('listo');
      vuelo.despegar();
      reloj.avanzar(100);
      vuelo.aterrizar(true, listo);
      expect(listo).not.toHaveBeenCalled();
      spyOnProperty(document, 'hidden').and.returnValue(true);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(listo).toHaveBeenCalledTimes(1);
      expect(vuelo.fase).toBeNull();
      expect(avion.style.transform).toBe('');
    });

    it('el tope de seguridad entrega una sola vez si los fotogramas no avanzan', () => {
      const listo = jasmine.createSpy('listo');
      vuelo.despegar();
      vuelo.aterrizar(true, listo);
      jasmine.clock().tick(RIZO_MS + SALIDA_MS + 400);
      expect(listo).not.toHaveBeenCalled();
      jasmine.clock().tick(200);
      expect(listo).toHaveBeenCalledTimes(1);
      // Si luego llegan fotogramas o el aviso de visibilidad, no hay segunda entrega.
      reloj.avanzar(RIZO_MS + SALIDA_MS + 100);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(listo).toHaveBeenCalledTimes(1);
    });

    it('la animación que acaba antes del tope entrega una vez y el tope no repite', () => {
      const listo = jasmine.createSpy('listo');
      vuelo.despegar();
      vuelo.aterrizar(false, listo);
      reloj.avanzar(RIZO_MS + VUELTA_MS + 40);
      expect(listo).toHaveBeenCalledTimes(1);
      jasmine.clock().tick(5000);
      expect(listo).toHaveBeenCalledTimes(1);
    });
  });
});
