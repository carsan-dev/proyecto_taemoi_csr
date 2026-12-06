import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { EscaparateTarifasComponent } from './escaparate-tarifas.component';

describe('EscaparateTarifasComponent', () => {
  let fixture: ComponentFixture<EscaparateTarifasComponent>;

  const el = () => fixture.nativeElement as HTMLElement;
  const todos = (sel: string) => Array.from(el().querySelectorAll<HTMLElement>(sel));
  const texto = (e: Element | null) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(EscaparateTarifasComponent);
    fixture.detectChanges();
  });

  it('h1 corto y entrada del boceto', () => {
    expect(texto(el().querySelector('h1'))).toBe('Tarifas');
    expect(texto(el().querySelector('.entrada'))).toBe(
      'Clases de artes marciales en Umbrete (Sevilla). 2 clases por semana; acondicionamiento físico, 1 o 2, sin permanencia. Primera clase gratis.'
    );
  });

  it('«Precio al mes» va primero, con las cinco clases de siempre y Acondicionamiento físico al final', () => {
    expect(texto(todos('.hoja-h2')[0])).toBe('Precio al mes');
    const filas = todos('.precio-fila').map((f) => ({
      nombre: texto(f.querySelector('.nombre')),
      edad: texto(f.querySelector('.edad')),
      importe: texto(f.querySelector('.importe')),
    }));
    expect(filas).toEqual([
      { nombre: 'Taekwondo infantil', edad: '4 a 12 años', importe: 'desde 30 €/mes' },
      { nombre: 'Taekwondo adulto', edad: 'desde 13 años', importe: 'desde 32 €/mes' },
      { nombre: 'Kickboxing Light', edad: 'desde 12 años', importe: '32 €/mes' },
      { nombre: 'Pilates Balance', edad: 'personas adultas', importe: 'desde 30 €/mes' },
      { nombre: 'Defensa personal femenina', edad: 'adultas', importe: '25 €/mes' },
      { nombre: 'Acondicionamiento físico', edad: 'desde 12 años', importe: 'desde 20 €/mes' },
    ]);
  });

  it('Acondicionamiento físico: las cuatro cifras exactas en su línea de rasgos, en negrita', () => {
    const fila = todos('.precio-fila').at(-1)!;
    expect(texto(fila.querySelector('.rasgos'))).toBe(
      'Si ya entrenas taekwondo, kickboxing o defensa personal femenina: 20 € un día por semana y 30 € dos días. Si solo vienes a acondicionamiento: 25 € un día por semana y 40 € dos días.',
    );
    expect(Array.from(fila.querySelectorAll('.rasgos b')).map(texto)).toEqual(['20 €', '30 €', '25 €', '40 €']);
    // El resto, con sus rasgos de siempre.
    expect(texto(todos('.precio-fila')[2].querySelector('.rasgos'))).toBe(
      'Flexibilidad de horarios · Entrenamiento personalizado',
    );
  });

  it('las cifras barajan sin que el lector de pantalla oiga dígitos falsos: el importe real siempre en el DOM', () => {
    const cifras = todos('.cifra');
    expect(cifras.length).toBe(6);
    for (const c of cifras) {
      const caja = c.querySelector<HTMLElement>('[escaparateBarajarCifra]');
      expect(caja).withContext('caja que baraja').not.toBeNull();
      expect(caja!.querySelector('.real')!.textContent).toMatch(/^\d+$/);
      const falsa = caja!.querySelector<HTMLElement>('.falsa')!;
      expect(falsa.getAttribute('aria-hidden')).toBe('true');
      expect(falsa.textContent).withContext('vacía fuera del barajado').toBe('');
    }
    expect(texto(cifras[0])).toBe('30 €');
  });

  it('etiquetas: «Más popular» en taekwondo infantil y «Recién llegado» en acondicionamiento físico', () => {
    const etiquetas = todos('.etiqueta-mano');
    expect(etiquetas.map((e) => texto(e))).toEqual(['Más popular', 'Recién llegado']);
    expect(
      etiquetas.map((e) => e.closest('.precio-fila')!.querySelector('.nombre')!.textContent!.trim()),
    ).toEqual(['Taekwondo infantil', 'Acondicionamiento físico']);
  });

  it('descuentos y «Lo que conviene saber» sin cifras inventadas ni huecos pendientes', () => {
    const descuentos = texto(el().querySelector('.descuentos'));
    expect(descuentos).toContain('Para familias (padres o madres con hijos o hijas), hermanos o hermanas y discapacidad.');
    expect(descuentos).toContain('Te indicamos condiciones según disciplina y grupo.');
    expect(todos('.saber dt').map(texto)).toEqual(['Primera clase gratis', 'Sin permanencia', 'Cómo se paga', 'Matrícula']);
    expect(texto(todos('.saber dd')[3])).toBe('Matrícula reducida en determinadas épocas del año.');
    expect(el().textContent).not.toContain('PENDIENTE');
    expect(el().querySelector('.pendiente')).toBeNull();
  });

  describe('preguntas (acordeón)', () => {
    const preguntas = () => todos('.preguntas details') as HTMLDetailsElement[];

    it('seis preguntas de siempre, cerradas, con el resumen como botón nativo', () => {
      expect(preguntas().length).toBe(6);
      expect(texto(preguntas()[0].querySelector('summary'))).toBe('¿Cuánto cuesta apuntarse a taekwondo en Umbrete?');
      expect(texto(preguntas()[5].querySelector('summary'))).toBe('¿Puedo cambiar de horario o disciplina si me apunto?');
      expect(preguntas().every((d) => !d.open)).toBeTrue();
    });

    it('al pulsar la pregunta se abre su respuesta, y al volver a pulsar se cierra', () => {
      const d = preguntas()[2];
      d.querySelector('summary')!.click();
      expect(d.open).toBeTrue();
      expect(texto(d.querySelector('p'))).toContain('El pago se realiza en efectivo a principios de cada mes.');
      d.querySelector('summary')!.click();
      expect(d.open).toBeFalse();
    });
  });

  it('el pie de la hoja lleva a contacto y el cierre a horarios y contacto (la preinscripción ya es su botón gemelo)', () => {
    expect(el().querySelector('.pie-hoja a')!.getAttribute('href')).toBe('/contacto');
    const cierre = todos('app-escaparate-cierre .otros a').map((a) => a.getAttribute('href'));
    expect(cierre).toEqual(['/horarios', '/contacto']);
  });

  it('lleva la barra fija del móvil', () => {
    expect(el().querySelector('app-escaparate-barra-reserva')).not.toBeNull();
  });
});
