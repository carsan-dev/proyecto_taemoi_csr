import {
  ALTO_VALE,
  ANCHO_VALE,
  ajustarTexto,
  dibujarVale,
  formatearFechaVale,
  nombreClaseVale,
  partirEnLineas,
} from './vale-clase-gratis';

describe('vale-clase-gratis', () => {
  describe('formatearFechaVale', () => {
    it('escribe la fecha local en español, con el día sin cero delante', () => {
      expect(formatearFechaVale(new Date(2026, 11, 4))).toBe('4 de diciembre de 2026');
      expect(formatearFechaVale(new Date(2027, 0, 1))).toBe('1 de enero de 2027');
      expect(formatearFechaVale(new Date(2026, 11, 31, 23, 59))).toBe('31 de diciembre de 2026');
      expect(formatearFechaVale(new Date(2028, 1, 29))).toBe('29 de febrero de 2028');
      expect(formatearFechaVale(new Date(2026, 8, 15))).toBe('15 de septiembre de 2026');
    });
  });

  describe('nombreClaseVale', () => {
    it('da el nombre de cada clase del escaparate y «Por decidir» si aún no se sabe', () => {
      expect(nombreClaseVale('tkd-inf')).toBe('Taekwondo infantil');
      expect(nombreClaseVale('tkd')).toBe('Taekwondo');
      expect(nombreClaseVale('kick')).toBe('Kickboxing Light');
      expect(nombreClaseVale('pilates')).toBe('Pilates Balance');
      expect(nombreClaseVale('dpf')).toBe('Defensa personal femenina');
      expect(nombreClaseVale('nose')).toBe('Por decidir');
    });
  });

  describe('ajustarTexto', () => {
    // Medida falsa: cada carácter ocupa la mitad del cuerpo.
    const medir = (texto: string, cuerpo: number) => texto.length * cuerpo * 0.5;

    it('deja el texto corto en el cuerpo mayor', () => {
      expect(ajustarTexto('Ana', 300, medir, 48, 32)).toEqual({ texto: 'Ana', cuerpo: 48 });
    });

    it('reduce el cuerpo hasta que cabe', () => {
      // 12 caracteres: a 48 ocupan 288; a 40, 240.
      const ajuste = ajustarTexto('Ana Martínez', 250, medir, 48, 32);
      expect(ajuste.texto).toBe('Ana Martínez');
      expect(ajuste.cuerpo).toBeLessThan(48);
      expect(medir(ajuste.texto, ajuste.cuerpo)).toBeLessThanOrEqual(250);
    });

    it('con el cuerpo mínimo y aún largo, corta con «…» sin pasarse del ancho', () => {
      const largo = 'María de los Ángeles Fernández de la Concepción';
      const ajuste = ajustarTexto(largo, 300, medir, 48, 32);
      expect(ajuste.cuerpo).toBe(32);
      expect(ajuste.texto.endsWith('…')).toBeTrue();
      expect(largo.startsWith(ajuste.texto.slice(0, -1))).toBeTrue();
      expect(medir(ajuste.texto, 32)).toBeLessThanOrEqual(300);
      expect(ajuste.texto).not.toMatch(/\s…$/);
    });

    it('si ni «…» cabe, devuelve el texto vacío', () => {
      expect(ajustarTexto('Ana', 1, medir, 48, 32).texto).toBe('');
    });
  });

  describe('partirEnLineas', () => {
    const medir = (texto: string) => texto.length * 10;

    it('parte por palabras sin pasarse del ancho', () => {
      expect(partirEnLineas('Vale por una clase gratis', 130, medir)).toEqual(['Vale por una', 'clase gratis']);
    });

    it('una palabra más larga que el ancho va sola en su línea', () => {
      expect(partirEnLineas('Supercalifragilístico sí', 100, medir)).toEqual(['Supercalifragilístico', 'sí']);
    });
  });

  describe('dibujarVale', () => {
    it('dibuja sin fallar en un lienzo de 1080×1350, con o sin Maki, y escribe los datos', () => {
      const lienzo = document.createElement('canvas');
      lienzo.width = ANCHO_VALE;
      lienzo.height = ALTO_VALE;
      const ctx = lienzo.getContext('2d')!;
      const escritos: string[] = [];
      const original = ctx.fillText.bind(ctx);
      spyOn(ctx, 'fillText').and.callFake((texto: string, x: number, y: number) => {
        escritos.push(texto);
        original(texto, x, y);
      });
      const datos = { nombre: 'Lucía', clase: 'Taekwondo infantil', fecha: '4 de diciembre de 2026' };

      expect(() => dibujarVale(ctx, datos, null)).not.toThrow();
      expect(escritos).toContain('Lucía');
      expect(escritos).toContain('Taekwondo infantil');
      expect(escritos).toContain('4 de diciembre de 2026');
      expect(escritos).toContain('Para');
      expect(escritos).toContain('Clase');
      expect(escritos).toContain('Pedido el');
      expect(escritos).toContain("Moi's Kim Do");
      expect(ANCHO_VALE).toBe(1080);
      expect(ALTO_VALE).toBe(1350);
    });
  });
});
