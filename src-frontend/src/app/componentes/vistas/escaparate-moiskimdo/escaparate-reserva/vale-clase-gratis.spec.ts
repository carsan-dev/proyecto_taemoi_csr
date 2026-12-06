import {
  ALTO_VALE,
  ANCHO_VALE,
  ajustarTexto,
  dibujarVale,
  TEXTO_NOTA_VALE,
  TEXTO_SIN_HORARIO,
  DatosVale,
  formatearFechaVale,
  formatearPieVale,
  horarioVale,
  nombreClaseVale,
  partirEnLineas,
  partirHorario,
} from './vale-clase-gratis';

describe('vale-clase-gratis', () => {
  describe('formatearFechaVale', () => {
    it('escribe la fecha de Madrid en español, con el día sin cero delante', () => {
      expect(formatearFechaVale(new Date('2026-12-04T12:00:00+01:00'))).toBe('4 de diciembre de 2026');
      expect(formatearFechaVale(new Date('2027-01-01T00:10:00+01:00'))).toBe('1 de enero de 2027');
      expect(formatearFechaVale(new Date('2028-02-29T09:00:00+01:00'))).toBe('29 de febrero de 2028');
      expect(formatearFechaVale(new Date('2026-09-15T18:00:00+02:00'))).toBe('15 de septiembre de 2026');
    });

    it('usa el día de Madrid aunque en UTC aún sea el anterior', () => {
      // 23:30 UTC del 31 es ya la 00:30 del 1 de enero en Madrid (invierno, UTC+1).
      expect(formatearFechaVale(new Date('2026-12-31T23:30:00Z'))).toBe('1 de enero de 2027');
      // 22:30 UTC del 30 de junio es la 00:30 del 1 de julio en Madrid (verano, UTC+2).
      expect(formatearFechaVale(new Date('2026-06-30T22:30:00Z'))).toBe('1 de julio de 2026');
    });
  });

  describe('formatearPieVale', () => {
    it('nombra a quien aceptó, con fecha y hora de Madrid y el número con 4 cifras', () => {
      expect(formatearPieVale('Ana Pérez', 7, new Date('2026-12-07T10:30:00+01:00'))).toBe(
        'Responsabilidad aceptada por Ana Pérez el 07/12/2026 a las 10:30 ·\u00a0N.º\u00a00007',
      );
    });

    it('«N.º 0001» va unido con espacios no separables; números largos no se recortan', () => {
      const pie = formatearPieVale('Ana', 12345, new Date('2026-07-01T07:05:00Z'));
      expect(pie).toBe('Responsabilidad aceptada por Ana el 01/07/2026 a las 09:05 ·\u00a0N.º\u00a012345');
      expect(pie).not.toContain('N.º 1');
    });

    it('la medianoche se escribe 00:xx', () => {
      expect(formatearPieVale('Ana', 1, new Date('2026-12-06T23:05:00Z'))).toContain('el 07/12/2026 a las 00:05');
    });
  });

  describe('nombreClaseVale', () => {
    it('da el nombre de cada clase del escaparate y «Por decidir» si aún no se sabe', () => {
      expect(nombreClaseVale('tkd-inf')).toBe('Taekwondo infantil');
      expect(nombreClaseVale('tkd')).toBe('Taekwondo');
      expect(nombreClaseVale('kick')).toBe('Kickboxing Light');
      expect(nombreClaseVale('pilates')).toBe('Pilates Balance');
      expect(nombreClaseVale('dpf')).toBe('Defensa personal femenina');
      expect(nombreClaseVale('acondicionamiento')).toBe('Acondicionamiento físico');
      expect(nombreClaseVale('nose')).toBe('Por decidir');
    });
  });

  describe('horarioVale', () => {
    const horarios = {
      'tkd-inf': { texto: 'L y X 17:00–18:00 · M y J 18:00–19:00', etiqueta: '' },
      tkd: null,
      kick: null,
      pilates: null,
      dpf: null,
      acondicionamiento: { texto: 'V 19:00–20:30 · S 10:00–11:30', etiqueta: '' },
    };

    it('da el mismo texto que la home para el grupo de la clase', () => {
      expect(horarioVale('tkd-inf', horarios)).toBe('L y X 17:00–18:00 · M y J 18:00–19:00');
      expect(horarioVale('acondicionamiento', horarios)).toBe('V 19:00–20:30 · S 10:00–11:30');
    });

    it('remite a la web con «Aún no lo sé», sin horario del grupo o sin horarios cargados', () => {
      expect(horarioVale('nose', horarios)).toBe(TEXTO_SIN_HORARIO);
      expect(horarioVale('tkd', horarios)).toBe(TEXTO_SIN_HORARIO);
      expect(horarioVale('tkd-inf', null)).toBe(TEXTO_SIN_HORARIO);
      expect(TEXTO_SIN_HORARIO).toBe('Consulta el horario en moiskimdo.es');
    });
  });

  it('la nota del vale es la aprobada', () => {
    expect(TEXTO_NOTA_VALE).toBe('Enséñalo en la escuela cuando vengas a probar. Sin permanencia y sin compromiso.');
  });

  describe('partirHorario', () => {
    const medir = (texto: string) => texto.length * 10;

    it('un horario corto va en una línea', () => {
      expect(partirHorario('L y X 17:00–18:00', 400, medir)).toEqual(['L y X 17:00–18:00']);
    });

    it('parte por tramos sin cortarlos y sin pasarse del ancho', () => {
      const texto = 'L y X 17:00–18:00 · M y J 18:00–19:00';
      expect(partirHorario(texto, 250, medir)).toEqual(['L y X 17:00–18:00', 'M y J 18:00–19:00']);
    });

    it('junta tramos mientras caben', () => {
      const texto = 'L 10:00–11:00 · M 10:00–11:00 · X 18:00–19:00';
      expect(partirHorario(texto, 320, medir)).toEqual(['L 10:00–11:00 · M 10:00–11:00', 'X 18:00–19:00']);
    });

    it('un tramo que no cabe solo se parte por palabras', () => {
      expect(partirHorario('L, M, X, J y V 17:00–18:00', 120, medir).every((l) => medir(l) <= 120)).toBeTrue();
    });

    it('con más de tres líneas, deja tres y recorta la última con «…» sin pasarse del ancho', () => {
      const texto = ['L 10:00–11:00', 'M 11:00–12:00', 'X 12:00–13:00', 'J 13:00–14:00', 'V 14:00–15:00'].join(' · ');
      const lineas = partirHorario(texto, 140, medir);
      expect(lineas.length).toBe(3);
      expect(lineas[2].endsWith('…')).toBeTrue();
      lineas.forEach((l) => expect(medir(l)).toBeLessThanOrEqual(140));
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

    it('no parte por un espacio no separable', () => {
      expect(partirEnLineas('a las 10:30 ·\u00a0N.º\u00a00007', 140, medir)).toEqual(['a las 10:30', '·\u00a0N.º\u00a00007']);
    });
  });

  describe('dibujarVale', () => {
    it('con un horario largo lo parte en hasta tres líneas dentro del lienzo', () => {
      const lienzo = document.createElement('canvas');
      lienzo.width = ANCHO_VALE;
      lienzo.height = ALTO_VALE;
      const ctx = lienzo.getContext('2d')!;
      const escritos: Array<{ texto: string; x: number; y: number }> = [];
      spyOn(ctx, 'fillText').and.callFake((texto: string, x: number, y: number) => {
        escritos.push({ texto, x, y });
      });
      const horario = 'L y X 17:00–18:00 · M y J 18:00–19:00 · V 19:00–20:00 · S 10:00–11:00 · D 10:00–11:00';
      dibujarVale(
        ctx,
        { nombre: 'Lucía', participante: null, clase: 'Taekwondo', horario, fecha: '4 de diciembre de 2026', pie: null },
        null,
      );
      const lineas = escritos.filter((e) => /\d\d:\d\d/.test(e.texto));
      expect(lineas.length).toBeGreaterThanOrEqual(2);
      expect(lineas.length).toBeLessThanOrEqual(3);
      expect(new Set(lineas.map((l) => l.x)).size).toBe(1);
      escritos.forEach((e) => expect(e.y).toBeLessThan(ALTO_VALE));
      const nota = escritos.filter((e) => e.texto.includes('permanencia') || e.texto.includes('Enséñalo'));
      expect(nota.length).toBeGreaterThan(0);
      nota.forEach((e) => expect(e.y).toBeLessThan(ALTO_VALE - 40));
    });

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
      const datos: DatosVale = {
        nombre: 'Lucía',
        participante: null,
        clase: 'Taekwondo infantil',
        horario: 'L y X 17:00–18:00 · M y J 18:00–19:00',
        fecha: '4 de diciembre de 2026',
        pie: null,
      };

      expect(() => dibujarVale(ctx, datos, null)).not.toThrow();
      expect(escritos).toContain('Lucía');
      expect(escritos).toContain('Taekwondo infantil');
      expect(escritos).toContain('4 de diciembre de 2026');
      expect(escritos).toContain('Para');
      expect(escritos).toContain('Clase');
      expect(escritos).toContain('Pedido el');
      expect(escritos).toContain('Horario');
      expect(escritos.some((t) => t.includes('17:00–18:00'))).toBeTrue();
      expect(escritos).toContain("Moi's Kim Do");
      expect(escritos).not.toContain('Participante');
      expect(escritos.some((t) => t.startsWith('Responsabilidad'))).toBeFalse();
      expect(ANCHO_VALE).toBe(1080);
      expect(ALTO_VALE).toBe(1350);
    });

    const dibujar = (datos: DatosVale) => {
      const lienzo = document.createElement('canvas');
      lienzo.width = ANCHO_VALE;
      lienzo.height = ALTO_VALE;
      const ctx = lienzo.getContext('2d')!;
      const escritos: Array<{ texto: string; x: number; y: number }> = [];
      const rectangulos: Array<{ x: number; y: number; w: number; h: number }> = [];
      const texto = ctx.fillText.bind(ctx);
      const rect = ctx.fillRect.bind(ctx);
      spyOn(ctx, 'fillText').and.callFake((t: string, x: number, y: number) => {
        escritos.push({ texto: t, x, y });
        texto(t, x, y);
      });
      spyOn(ctx, 'fillRect').and.callFake((x: number, y: number, w: number, h: number) => {
        rectangulos.push({ x, y, w, h });
        rect(x, y, w, h);
      });
      dibujarVale(ctx, datos, null);
      return { escritos, rectangulos };
    };
    const pie = formatearPieVale('Javier Ortega', 2, new Date('2026-12-06T22:50:00+01:00'));
    const menor: DatosVale = {
      nombre: 'Javier Ortega',
      participante: 'Martina Ortega',
      clase: 'Taekwondo infantil',
      horario: 'M y J 17:30–18:30',
      fecha: '6 de diciembre de 2026',
      pie,
    };

    it('menor: «Reserva» (no «Para») y «Participante» justo debajo, antes de Clase, Horario y Pedido el', () => {
      const { escritos } = dibujar(menor);
      const etiquetas = escritos
        .map((e) => e.texto)
        .filter((t) => ['Para', 'Reserva', 'Participante', 'Clase', 'Horario', 'Pedido el'].includes(t));
      expect(etiquetas).toEqual(['Reserva', 'Participante', 'Clase', 'Horario', 'Pedido el']);
      expect(escritos.map((e) => e.texto)).toContain('Martina Ortega');
    });

    it('adulto: «Para», sin «Participante», con el pie', () => {
      const { escritos } = dibujar({ ...menor, participante: null });
      const textos = escritos.map((e) => e.texto);
      expect(textos).toContain('Para');
      expect(textos).not.toContain('Reserva');
      expect(textos).not.toContain('Participante');
      expect(textos.some((t) => t.startsWith('Responsabilidad aceptada por Javier Ortega'))).toBeTrue();
    });

    it('el pie va bajo la nota, sin partir «N.º 0002», y todo cabe con margen aun con un horario de tres líneas', () => {
      const horario = 'L y X 17:00–18:00 · M y J 18:00–19:00 · V 19:00–20:00 · S 10:00–11:00 · D 10:00–11:00';
      const { escritos, rectangulos } = dibujar({ ...menor, horario });
      // La nota acaba en «compromiso.»; lo que se escribe después es el pie.
      const finNota = escritos.map((e) => e.texto.endsWith('compromiso.')).lastIndexOf(true);
      expect(finNota).toBeGreaterThan(0);
      const lineasPie = escritos.slice(finNota + 1);
      expect(lineasPie.map((e) => e.texto).join(' ')).toBe(pie);
      expect(lineasPie.some((e) => e.texto.includes('N.º 0002'))).toBeTrue();
      const ultimaPie = Math.max(...lineasPie.map((e) => e.y));
      expect(Math.min(...lineasPie.map((e) => e.y))).toBeGreaterThan(escritos[finNota].y);
      // Cada línea del pie (cuerpo 30) acaba antes del borde del tique y este 40 px antes del lienzo.
      expect(ultimaPie + 30).toBeLessThanOrEqual(ALTO_VALE - 40);
      // El tique blanco tampoco se sale.
      const tique = rectangulos.find((r) => r.w === ANCHO_VALE - 144 && r.h > 900)!;
      expect(tique).toBeDefined();
      expect(tique.y + tique.h).toBeLessThanOrEqual(ALTO_VALE - 40);
    });

    it('sin pie (sin número), no se escribe ninguna línea de responsabilidad', () => {
      const { escritos } = dibujar({ ...menor, pie: null });
      expect(escritos.some((e) => e.texto.startsWith('Responsabilidad'))).toBeFalse();
    });
  });
});
