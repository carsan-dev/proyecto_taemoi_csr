import { nombreDeporteArea } from './nombre-deporte';

describe('nombreDeporteArea', () => {
  it('da el nombre de la web de cada deporte de Moiskimdo', () => {
    expect(nombreDeporteArea('TAEKWONDO')).toBe('Taekwondo');
    expect(nombreDeporteArea('KICKBOXING')).toBe('Kickboxing Light');
    expect(nombreDeporteArea('PILATES')).toBe('Pilates Balance');
    expect(nombreDeporteArea('DEFENSA_PERSONAL_FEMENINA')).toBe('Defensa personal femenina');
    expect(nombreDeporteArea('taekwondo')).toBe('Taekwondo');
  });

  it('sin nombre propio, el código legible; sin código, vacío', () => {
    expect(nombreDeporteArea('ATLETISMO_INFANTIL')).toBe('Atletismo infantil');
    expect(nombreDeporteArea(null)).toBe('');
  });
});
