import { EscaparateReservaService, claseDeParametro } from './escaparate-reserva.service';

describe('EscaparateReservaService', () => {
  let servicio: EscaparateReservaService;

  beforeEach(() => {
    servicio = new EscaparateReservaService();
  });

  it('empieza con «Aún no lo sé» y «Para mí»', () => {
    expect(servicio.clase()).toBe('nose');
    expect(servicio.quien()).toBe('yo');
  });

  it('elegir una clase la guarda sin tocar «para quién»', () => {
    servicio.elegirClase('kick');
    expect(servicio.clase()).toBe('kick');
    expect(servicio.quien()).toBe('yo');
  });

  it('Taekwondo infantil deja «Para mi hijo o hija»', () => {
    servicio.elegirClase('tkd-inf');
    expect(servicio.clase()).toBe('tkd-inf');
    expect(servicio.quien()).toBe('peque');
  });

  it('probar guarda la clase y hace scroll suave hasta el panel', () => {
    const ancla = document.createElement('div');
    const scroll = spyOn(ancla, 'scrollIntoView');
    spyOn(globalThis, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    servicio.registrarAncla(ancla);
    servicio.probar('pilates');
    expect(servicio.clase()).toBe('pilates');
    expect(scroll).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
  });

  it('con prefers-reduced-motion el scroll es inmediato', () => {
    const ancla = document.createElement('div');
    const scroll = spyOn(ancla, 'scrollIntoView');
    spyOn(globalThis, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    servicio.registrarAncla(ancla);
    servicio.irAReserva();
    expect(scroll).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' });
  });

  it('sin panel registrado no falla', () => {
    expect(() => servicio.irAReserva()).not.toThrow();
  });

  describe('claseDeParametro', () => {
    it('acepta las clases de la reserva', () => {
      for (const clase of ['nose', 'tkd-inf', 'tkd', 'kick', 'pilates', 'dpf', 'acondicionamiento']) {
        expect(claseDeParametro(clase)).toBe(clase as never);
      }
    });

    it('ignora valores desconocidos o vacíos', () => {
      expect(claseDeParametro('karate')).toBeNull();
      expect(claseDeParametro('taekwondo')).toBeNull();
      expect(claseDeParametro('')).toBeNull();
      expect(claseDeParametro(null)).toBeNull();
    });
  });
});
