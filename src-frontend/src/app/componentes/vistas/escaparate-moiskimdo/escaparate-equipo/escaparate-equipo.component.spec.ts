import { ComponentFixture, TestBed } from '@angular/core/testing';

import { EscaparateEquipoComponent } from './escaparate-equipo.component';

describe('EscaparateEquipoComponent', () => {
  let fixture: ComponentFixture<EscaparateEquipoComponent>;

  const tarjetas = (): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll('.huecos .hueco'));
  const pie = (t: HTMLElement): string => (t.querySelector('figcaption')?.textContent ?? '').replace(/\s+/g, ' ').trim();

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [EscaparateEquipoComponent] });
    fixture = TestBed.createComponent(EscaparateEquipoComponent);
    fixture.detectChanges();
  });

  it('pinta las cinco tarjetas en orden, con nombre, dos apellidos y cargo', () => {
    expect(tarjetas().map(pie)).toEqual([
      'Moisés Sánchez Fajardo · Director. Cinturón negro 6.º DAN',
      'Lola Román Ruíz · Presidenta. Cinturón negro 2.º DAN',
      'Rafael Castaño Conejo · Defensa personal femenina. Cinturón negro 4.º DAN',
      'Minerva Teodoro Sanz · Instructora de Pilates',
      'Moisés Sánchez Román · Preparador físico. Cinturón negro 3.º DAN',
    ]);
  });

  it('pega el «·» al nombre con un espacio duro', () => {
    expect(tarjetas()[0].querySelector('figcaption')?.textContent).toContain('Fajardo ·');
  });

  it('ata un cinturón con sus danes a quien tiene grado; Pilates va sin cinturón', () => {
    const barras = tarjetas().map((t) => {
      const cinturon = t.querySelector('app-escaparate-cinturon-danes');
      return cinturon ? cinturon.querySelectorAll('rect.barra').length : null;
    });
    expect(barras).toEqual([6, 2, 4, null, 3]);
    expect(tarjetas()[3].classList).not.toContain('con-cinturon');
    expect(tarjetas()[3].querySelector('.vh')).toBeNull();
  });

  it('deja el grado solo en texto para lectores de pantalla', () => {
    for (const t of tarjetas()) {
      const svg = t.querySelector('svg');
      if (svg) {
        expect(svg.getAttribute('aria-hidden')).toBe('true');
        expect(t.querySelector('.vh')?.textContent).toContain('DAN');
      }
    }
  });

  it('usa la foto de cada profesor en su tarjeta, sin huecos «Retrato pendiente»', () => {
    const fotoFajardo = tarjetas()[0].querySelector('img');
    expect(fotoFajardo?.getAttribute('src')).toBe('assets/media/profesor_moises_fajardo_dobok.webp');
    expect(fotoFajardo?.getAttribute('alt')).toBe(
      'Moisés Sánchez Fajardo, director de la escuela, con dobok amarillo, cinturón negro y los brazos cruzados'
    );
    const fotoRafael = tarjetas()[2].querySelector('img');
    expect(fotoRafael?.getAttribute('src')).toBe('assets/media/profesor_rafael_castano_dobok.webp');
    expect(fotoRafael?.getAttribute('alt')).toBe(
      'Rafael Castaño Conejo, profesor de defensa personal femenina, con dobok blanco y cinturón negro'
    );
    const foto = tarjetas()[1].querySelector('img');
    expect(foto?.getAttribute('src')).toBe('assets/media/profesora_podio.webp');
    expect(foto?.getAttribute('alt')).toBe(
      'Lola Román Ruíz, presidenta del club, con dobok, cinturón negro y medalla en el podio'
    );
    const fotoMinerva = tarjetas()[3].querySelector('img');
    expect(fotoMinerva?.getAttribute('src')).toBe('assets/media/profesora_minerva.webp');
    expect(fotoMinerva?.getAttribute('alt')).toBe(
      'Minerva Teodoro Sanz, instructora de Pilates, sentada con un jersey azul y sus apuntes'
    );
    const fotoMoises = tarjetas()[4].querySelector('img');
    expect(fotoMoises?.getAttribute('src')).toBe('assets/media/profesor_moises_roman.webp');
    expect(fotoMoises?.getAttribute('alt')).toBe('Moisés Sánchez Román, preparador físico, con dobok');
    expect(fixture.nativeElement.querySelectorAll('.huecos .retrato:not(img)').length).toBe(0);
  });
});
