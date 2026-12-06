import { TARIFAS, importeVariante, precioTexto, tarifaDe } from './tarifas';

describe('tarifas de la web de Moiskimdo', () => {
  it('mantiene las cinco tarifas de siempre con sus cifras', () => {
    const cifras = TARIFAS.filter((t) => t.clave !== 'acondicionamiento').map((t) => [t.clave, t.importe, t.desde]);
    expect(cifras).toEqual([
      ['tkd-inf', 30, true],
      ['tkd', 32, true],
      ['kick', 32, false],
      ['pilates', 30, true],
      ['dpf', 25, false],
    ]);
    expect(TARIFAS.filter((t) => t.clave !== 'acondicionamiento').every((t) => !t.variantes)).toBeTrue();
  });

  describe('Acondicionamiento físico', () => {
    const acond = tarifaDe('acondicionamiento');

    it('va la última, detrás de Defensa personal femenina', () => {
      expect(TARIFAS.at(-1)).toBe(acond);
      expect(TARIFAS.at(-2)?.clave).toBe('dpf');
    });

    it('tiene las cuatro variantes exactas: caso × días', () => {
      expect(importeVariante(acond, 'ya-entrena', 1)).toBe(20);
      expect(importeVariante(acond, 'ya-entrena', 2)).toBe(30);
      expect(importeVariante(acond, 'solo-esta', 1)).toBe(25);
      expect(importeVariante(acond, 'solo-esta', 2)).toBe(40);
      expect(acond.variantes?.length).toBe(4);
    });

    it('resume «desde 20 €/mes»: el importe es la variante más barata', () => {
      expect(acond.importe).toBe(20);
      expect(acond.desde).toBeTrue();
      expect(precioTexto(acond)).toBe('desde 20 €/mes');
    });

    it('sin variante de ese caso y días, lanza (nunca inventa una cifra)', () => {
      expect(() => importeVariante(tarifaDe('kick'), 'ya-entrena', 1)).toThrowError();
    });
  });
});
