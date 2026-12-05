import {
  franjasDoradas,
  mediasVisibles,
  piezasRallitas,
  textoAnimoRallitas,
  textoLlevas,
  textoRacha,
  tiempoEnGrado,
} from './rallitas';

describe('Área de Moiskimdo · rallitas, tiempo en el grado y racha', () => {
  describe('mediasVisibles', () => {
    it('pinta las medias solo con aplicaRallas verdadero y grado sin rayas doradas', () => {
      expect(mediasVisibles({ grado: 'AMARILLO', mediasRallas: 7, aplicaRallas: true })).toBe(7);
      expect(mediasVisibles({ grado: 'BLANCO', mediasRallas: 0, aplicaRallas: true })).toBe(0);
      expect(mediasVisibles({ grado: 'NARANJA_VERDE', mediasRallas: 12, aplicaRallas: true })).toBe(10);
    });

    it('sin dato del API, sin rallas en la disciplina o en PUM/DAN no hay fila', () => {
      expect(mediasVisibles({ grado: 'AMARILLO' })).toBeNull();
      expect(mediasVisibles({ grado: 'AMARILLO', mediasRallas: 7 })).toBeNull();
      expect(mediasVisibles({ grado: 'AMARILLO', mediasRallas: null, aplicaRallas: true })).toBeNull();
      expect(mediasVisibles({ grado: 'BLANCO_AMARILLO', mediasRallas: null, aplicaRallas: false })).toBeNull();
      expect(mediasVisibles({ grado: 'NEGRO_1_DAN', mediasRallas: 4, aplicaRallas: true })).toBeNull();
      expect(mediasVisibles(null)).toBeNull();
    });
  });

  it('franjasDoradas cuenta el número de PUM/DAN', () => {
    expect(franjasDoradas('NEGRO_1_DAN')).toBe(1);
    expect(franjasDoradas('ROJO_NEGRO_2_PUM')).toBe(2);
    expect(franjasDoradas('AMARILLO')).toBe(0);
    expect(franjasDoradas(null)).toBe(0);
  });

  it('piezas: llena, media y vacía', () => {
    expect(piezasRallitas(7)).toEqual(['llena', 'llena', 'llena', 'media', 'vacia']);
    expect(piezasRallitas(0)).toEqual(['vacia', 'vacia', 'vacia', 'vacia', 'vacia']);
    expect(piezasRallitas(10)).toEqual(['llena', 'llena', 'llena', 'llena', 'llena']);
  });

  it('«Llevas …» con los textos del boceto 1; no sale con 0 ni sin dato', () => {
    expect(textoLlevas(1)).toBe('Llevas media rallita de 5');
    expect(textoLlevas(2)).toBe('Llevas 1 rallita de 5');
    expect(textoLlevas(3)).toBe('Llevas 1 rallita y media de 5');
    expect(textoLlevas(4)).toBe('Llevas 2 rallitas de 5');
    expect(textoLlevas(7)).toBe('Llevas 3 rallitas y media de 5');
    expect(textoLlevas(0)).toBeNull();
    expect(textoLlevas(null)).toBeNull();
  });

  it('ánimo: los textos exactos del boceto 1, en masculino y femenino', () => {
    expect(textoAnimoRallitas(0, null)).toBe('Aún no tienes rallitas. Las primeras llegan pronto.');
    expect(textoAnimoRallitas(9, 'MASCULINO')).toBe('Te falta media para estar listo para el examen.');
    expect(textoAnimoRallitas(8, 'MASCULINO')).toBe('Te falta 1 para estar listo para el examen.');
    expect(textoAnimoRallitas(7, 'MASCULINO')).toBe('Te falta 1 y media para estar listo para el examen.');
    expect(textoAnimoRallitas(6, 'FEMENINO')).toBe('Te faltan 2 para estar lista para el examen.');
    expect(textoAnimoRallitas(4, 'FEMENINO')).toBe('Te faltan 3 para estar lista para el examen.');
    expect(textoAnimoRallitas(10, 'FEMENINO')).toBe('¡Las tienes todas! Ya estás lista.');
    expect(textoAnimoRallitas(10, 'MASCULINO')).toBe('¡Las tienes todas! Ya estás listo.');
    // Sin género: forma neutra
    expect(textoAnimoRallitas(9, null)).toBe('Te falta media para poder examinarte.');
    expect(textoAnimoRallitas(6, undefined)).toBe('Te faltan 2 para poder examinarte.');
    expect(textoAnimoRallitas(7, null)).toBe('Te falta 1 y media para poder examinarte.');
    expect(textoAnimoRallitas(10, null)).toBe('¡Las tienes todas! Ya puedes examinarte.');
    expect(textoAnimoRallitas(null, null)).toBeNull();
  });

  it('tiempo en el grado: cumplido, te falta 1 mes, te faltan N meses; sin dato, nada', () => {
    expect(tiempoEnGrado(0)).toEqual({ texto: 'cumplido', cumplido: true });
    expect(tiempoEnGrado(1)).toEqual({ texto: 'te falta 1 mes', cumplido: false });
    expect(tiempoEnGrado(2)).toEqual({ texto: 'te faltan 2 meses', cumplido: false });
    expect(tiempoEnGrado(undefined)).toBeNull();
    expect(tiempoEnGrado(null)).toBeNull();
  });

  it('racha: «Llevas N días seguidos»; nada con 0', () => {
    expect(textoRacha(1)).toBe('Llevas 1 día seguido');
    expect(textoRacha(5)).toBe('Llevas 5 días seguidos');
    expect(textoRacha(0)).toBeNull();
    expect(textoRacha(null)).toBeNull();
  });
});
