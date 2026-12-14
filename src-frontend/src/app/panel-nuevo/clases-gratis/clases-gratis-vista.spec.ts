import {
  contactoVisible,
  diaCorto,
  enMadrid,
  fechaBorrado,
  fechaHoyMadrid,
  fechaMadrid,
  fechasCruzadas,
  filtrosParaConsulta,
  hayFiltros,
  horaMadrid,
  nombreClase,
  numeroVale,
  paraQuien,
  textoEdad,
} from './clases-gratis-vista';
import { TEXTOS_RESPONSABILIDAD, textoDeVersion } from './textos-responsabilidad';

describe('clases-gratis-vista', () => {
  it('el N.º del vale lleva cuatro cifras', () => {
    expect(numeroVale(7)).toBe('0007');
    expect(numeroVale(1234)).toBe('1234');
    expect(numeroVale(12345)).toBe('12345');
  });

  it('la clase se ve con el nombre de los chips de la web; sin clase o «nose», «Aún no lo sé» (null)', () => {
    expect(nombreClase('tkd-inf')).toBe('Taekwondo infantil');
    expect(nombreClase('kick')).toBe('Kickboxing Light');
    expect(nombreClase('pilates')).toBe('Pilates Balance');
    expect(nombreClase('dpf')).toBe('Defensa personal femenina');
    expect(nombreClase('acondicionamiento')).toBe('Acondicionamiento físico');
    expect(nombreClase('tkd')).toBe('Taekwondo');
    expect(nombreClase('nose')).toBeNull();
    expect(nombreClase(null)).toBeNull();
    expect(nombreClase('otra')).toBe('otra');
  });

  it('edad, para quién y contacto', () => {
    expect(textoEdad(8)).toBe('8 años');
    expect(textoEdad(null)).toBe('edad sin indicar');
    expect(paraQuien({ quien: 'yo', participante: null, edad: null })).toBe('Para sí');
    expect(paraQuien({ quien: 'peque', participante: 'Lucía Pérez', edad: null })).toBe('Para Lucía Pérez, edad sin indicar');
    expect(contactoVisible('688000898')).toBe('688 000 898');
    expect(contactoVisible('ana@correo.example')).toBe('ana@correo.example');
  });

  it('las horas se leen en Madrid, venga el desfase que venga', () => {
    expect(enMadrid('2027-03-15T10:30:00+01:00')).toEqual({ anio: 2027, mes: 3, dia: 15, hora: '10:30' });
    expect(horaMadrid('2027-03-15T09:30:00Z')).toBe('10:30');
    expect(horaMadrid('2027-07-01T22:30:00Z')).toBe('00:30');
    expect(fechaMadrid('2027-07-01T22:30:00Z')).toBe('02/07/2027');
    expect(horaMadrid('no es una fecha')).toBe('-');
  });

  it('fechaHoyMadrid: «AAAA-MM-DD» del día de Madrid, no el UTC', () => {
    expect(fechaHoyMadrid(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
    expect(fechaHoyMadrid(new Date('2027-07-01T21:59:00Z'))).toBe('2027-07-01');
    expect(fechaHoyMadrid(new Date('2027-07-01T22:00:00Z'))).toBe('2027-07-02');
  });

  it('«Hoy», «Ayer» o la fecha, por días de Madrid', () => {
    const ahora = new Date('2027-03-15T12:00:00+01:00');
    expect(diaCorto('2027-03-15T00:10:00+01:00', ahora)).toBe('Hoy');
    expect(diaCorto('2027-03-14T23:50:00+01:00', ahora)).toBe('Ayer');
    expect(diaCorto('2027-03-13T23:50:00+01:00', ahora)).toBe('13/03/2027');
    expect(diaCorto('2027-02-28T10:00:00+01:00', new Date('2027-03-01T08:00:00+01:00'))).toBe('Ayer');
  });

  it('se borra sola el mismo día cinco años después (29/02 pasa al 28/02)', () => {
    expect(fechaBorrado('2027-03-15T10:30:00+01:00')).toBe('15/03/2032');
    expect(fechaBorrado('2028-02-29T10:00:00+01:00')).toBe('28/02/2033');
    expect(fechaBorrado('2026-12-31T23:30:00Z')).toBe('01/01/2032');
  });

  it('filtros: con las fechas cruzadas no se filtra por fecha', () => {
    expect(hayFiltros({ texto: '  ', desde: null, hasta: null })).toBeFalse();
    expect(hayFiltros({ texto: '', desde: '2027-01-01', hasta: null })).toBeTrue();
    expect(fechasCruzadas({ desde: '2027-03-01', hasta: '2027-02-01' })).toBeTrue();
    expect(fechasCruzadas({ desde: '2027-03-01', hasta: '2027-03-01' })).toBeFalse();
    expect(filtrosParaConsulta({ texto: ' ana ', desde: '2027-03-01', hasta: '2027-02-01' })).toEqual({ texto: 'ana', desde: null, hasta: null });
    expect(filtrosParaConsulta({ texto: '', desde: '2027-02-01', hasta: '2027-03-01' })).toEqual({
      texto: '',
      desde: '2027-02-01',
      hasta: '2027-03-01',
    });
  });

  it('el texto de la versión 1 es el de la web; una versión desconocida, null', () => {
    const v1 = textoDeVersion(1)!;
    expect(v1).toBe(TEXTOS_RESPONSABILIDAD[1]);
    expect(v1.fecha).toBe('diciembre de 2026');
    expect(v1.parrafos[0]).toContain("El Club Moi's Kim Do Taekwondo informa");
    expect(v1.casilla.yo).toContain('en mi clase de prueba.');
    expect(v1.casilla.peque).toContain('Como padre, madre o tutor');
    expect(textoDeVersion(2)).toBeNull();
    expect(textoDeVersion(null)).toBeNull();
  });
});
