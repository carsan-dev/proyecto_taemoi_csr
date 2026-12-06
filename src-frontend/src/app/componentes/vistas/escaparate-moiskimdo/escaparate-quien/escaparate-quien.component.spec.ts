import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { EscaparateReservaService } from '../escaparate-reserva.service';
import { EscaparateQuienComponent } from './escaparate-quien.component';

describe('EscaparateQuienComponent', () => {
  let reserva: EscaparateReservaService;
  let raiz: HTMLElement;
  let fixture: ReturnType<typeof TestBed.createComponent<EscaparateQuienComponent>>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [EscaparateQuienComponent],
      providers: [provideRouter([]), EscaparateReservaService],
    });
    reserva = TestBed.inject(EscaparateReservaService);
    fixture = TestBed.createComponent(EscaparateQuienComponent);
    fixture.detectChanges();
    raiz = fixture.nativeElement;
  });

  const notas = () => Array.from(raiz.querySelectorAll<HTMLElement>('article.nota'));
  /** Título de la nota como se lee, sin los guiones opcionales (U+00AD) que solo se ven al partir. */
  const tituloLeido = (nota: HTMLElement) => nota.querySelector('h3')?.textContent?.replace(/­/g, '');
  const visibles = () => notas().filter((n) => !n.hidden).map(tituloLeido);
  const radio = (valor: string) => raiz.querySelector<HTMLInputElement>(`input[value="${valor}"]`)!;
  const verTodas = () =>
    Array.from(raiz.querySelectorAll('button')).find((b) => b.textContent?.includes('Ver todas las clases'));

  it('sin filtro muestra las seis clases y no hay «Ver todas las clases»', () => {
    expect(notas().length).toBe(6);
    expect(visibles().length).toBe(6);
    expect(verTodas()).toBeUndefined();
    expect(raiz.textContent).not.toContain('Foto de kickboxing pendiente');
    const kick = notas()[2].querySelector<HTMLImageElement>('.foto-nota img')!;
    expect(kick.getAttribute('src')).toBe('assets/media/kickboxing_quien_viene-240.webp');
    expect(kick.getAttribute('srcset')).toContain('assets/media/kickboxing_quien_viene-720.webp 720w');
    expect(kick.getAttribute('sizes')).toBeTruthy();
    expect(kick.getAttribute('width')).toBe('1280');
    expect(kick.getAttribute('height')).toBe('960');
    expect(kick.alt).toContain('kickboxing');
  });

  it('«Para mi hijo o hija» deja infantil, taekwondo, kickboxing y acondicionamiento y avisa al formulario', () => {
    radio('peque').click();
    fixture.detectChanges();
    expect(visibles()).toEqual(['Taekwondo infantil', 'Taekwondo', 'Kickboxing Light', 'Acondicionamiento físico']);
    expect(verTodas()).toBeDefined();
    expect(reserva.quien()).toBe('peque');
  });

  it('«Para mí» deja taekwondo, kickboxing, pilates, defensa personal y acondicionamiento', () => {
    radio('yo').click();
    fixture.detectChanges();
    expect(visibles()).toEqual([
      'Taekwondo',
      'Kickboxing Light',
      'Pilates Balance',
      'Defensa personal femenina',
      'Acondicionamiento físico',
    ]);
    expect(reserva.quien()).toBe('yo');
  });

  it('«Ver todas las clases» vuelve a mostrarlas y desmarca el filtro', () => {
    radio('yo').click();
    fixture.detectChanges();
    verTodas()!.click();
    fixture.detectChanges();
    expect(visibles().length).toBe(6);
    expect(radio('yo').checked).toBeFalse();
    expect(verTodas()).toBeUndefined();
  });

  it('«Probar gratis →» guarda la clase y hace scroll hasta la reserva', () => {
    const scroll = spyOn(reserva, 'irAReserva');
    const botones = Array.from(raiz.querySelectorAll<HTMLButtonElement>('button.probar'));
    botones[2].click(); // Kickboxing Light
    expect(reserva.clase()).toBe('kick');
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it('«Probar gratis →» de Taekwondo infantil deja «Para mi hijo o hija»', () => {
    spyOn(reserva, 'irAReserva');
    raiz.querySelector<HTMLButtonElement>('button.probar')!.click();
    expect(reserva.clase()).toBe('tkd-inf');
    expect(reserva.quien()).toBe('peque');
  });

  it('«Saber más» apunta a la página de cada clase', () => {
    const enlaces = Array.from(raiz.querySelectorAll('a.saber-mas')).map((a) => a.getAttribute('href'));
    expect(enlaces).toEqual([
      '/taekwondo',
      '/taekwondo',
      '/kickboxing',
      '/pilates',
      '/defensa-personal-femenina',
      '/acondicionamiento-fisico',
    ]);
  });

  it('la sexta nota es Acondicionamiento físico, con la foto de su página y un texto alternativo descriptivo', () => {
    const nota = notas()[5];
    expect(tituloLeido(nota)).toBe('Acondicionamiento físico');
    // En el móvil «Acondicionamiento» no cabe en la columna de texto: parte con guion en vez de salirse de la nota.
    expect(nota.querySelector('h3')?.textContent).toBe('Acondiciona­miento físico');
    expect(nota.querySelector('.edad')?.textContent).toBe('desde 12 años');
    const foto = nota.querySelector<HTMLImageElement>('.foto-nota img')!;
    expect(foto.getAttribute('src')).toBe('assets/media/acondicionamiento_1-240.webp');
    expect(foto.getAttribute('srcset')).toContain('assets/media/acondicionamiento_1.webp 720w');
    expect(foto.getAttribute('width')).toBe('720');
    expect(foto.getAttribute('height')).toBe('540');
    expect(foto.alt.length).toBeGreaterThan(20);
    expect(nota.querySelector('.maki')).toBeNull();
  });

  it('«Probar gratis →» de Acondicionamiento físico la deja elegida en la reserva', () => {
    spyOn(reserva, 'irAReserva');
    raiz.querySelectorAll<HTMLButtonElement>('button.probar')[5].click();
    expect(reserva.clase()).toBe('acondicionamiento');
  });
});
