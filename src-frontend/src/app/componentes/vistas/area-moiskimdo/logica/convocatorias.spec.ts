import {
  fechaConvocatoria,
  proximasConvocatorias,
  textoDentroDe,
  textoDiaMes,
  textoFechaConvocatoria,
  textoMas,
  textoTeExaminasDe,
} from './convocatorias';

/** Lunes 11/01/2027, fecha de los ejemplos del boceto 1. */
const AHORA = new Date(2027, 0, 11, 10, 0);

describe('Área de Moiskimdo · convocatorias', () => {
  const CONVS = [
    { id: 3, fechaConvocatoria: '2027-02-06', deporte: 'KICKBOXING' },
    { id: 1, fechaConvocatoria: '2027-01-23', deporte: 'TAEKWONDO' },
    { id: 2, fechaConvocatoria: '2027-03-20', deporte: 'TAEKWONDO' },
    { id: 4, fechaConvocatoria: '2027-01-09', deporte: 'TAEKWONDO' },
  ];

  it('próximas: desde hoy, por fecha y una por deporte', () => {
    expect(proximasConvocatorias(CONVS, AHORA).map((c) => c.convocatoria.id)).toEqual([1, 3]);
    expect(proximasConvocatorias(null, AHORA)).toEqual([]);
  });

  it('la de hoy cuenta como próxima', () => {
    const hoy = [{ id: 5, fechaConvocatoria: '2027-01-11', deporte: 'TAEKWONDO' }];
    expect(proximasConvocatorias(hoy, new Date(2027, 0, 11, 23, 30)).length).toBe(1);
  });

  it('fecha del boceto sin hora: «Sábado 23 de enero»; con hora, «…, a las 10:00»', () => {
    const fecha = fechaConvocatoria('2027-01-23')!;
    expect(textoFechaConvocatoria(fecha)).toBe('Sábado 23 de enero');
    expect(textoFechaConvocatoria(fecha, '10:00')).toBe('Sábado 23 de enero, a las 10:00');
    expect(textoDiaMes(fecha)).toBe('23 de enero');
  });

  it('«Dentro de 12 días», «Dentro de 26 días», «Dentro de 1 día» y «Hoy»', () => {
    expect(textoDentroDe(fechaConvocatoria('2027-01-23')!, AHORA)).toBe('Dentro de 12 días');
    expect(textoDentroDe(fechaConvocatoria('2027-02-06')!, AHORA)).toBe('Dentro de 26 días');
    expect(textoDentroDe(fechaConvocatoria('2027-01-12')!, AHORA)).toBe('Dentro de 1 día');
    expect(textoDentroDe(fechaConvocatoria('2027-01-11')!, AHORA)).toBe('Hoy');
  });

  it('«+1 más» y «Te examinas de: cinturón naranja»', () => {
    expect(textoMas(1)).toBe('+1 más');
    expect(textoTeExaminasDe('Naranja')).toBe('cinturón naranja');
    expect(textoTeExaminasDe('Amarillo-naranja')).toBe('cinturón amarillo-naranja');
    // El catálogo de Moiskimdo los da en MAYÚSCULAS: «cinturón verde», no «cinturón vERDE».
    expect(textoTeExaminasDe('VERDE')).toBe('cinturón verde');
    expect(textoTeExaminasDe('NEGRO 1º DAN')).toBe('cinturón negro 1º DAN');
    expect(textoTeExaminasDe(null)).toBeNull();
  });

  it('fecha inválida, sin fecha', () => {
    expect(fechaConvocatoria('')).toBeNull();
    expect(fechaConvocatoria('no-es-fecha')).toBeNull();
  });
});
