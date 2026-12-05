import { ApplicationRef, WritableSignal, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';

import { Documento } from '../../../../interfaces/documento';
import { AreaService, EstadoCarga, PersonaArea, tituloPantalla } from '../comun/area.service';
import { AreaDocumentosComponent } from './area-documentos.component';
import { DocumentosDescargaService } from './documentos-descarga.service';

// Datos de los estados del boceto (fase3-bloque2.html, pestaña Documentos).
const PDF = 'application/pdf';
const JPG = 'image/jpeg';
const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
let siguienteId = 1;
const doc = (nombre: string, tipo: string): Documento => ({ id: siguienteId++, nombre, tipo, url: '', ruta: '' });

const docsHugo = (): Documento[] => [
  doc('Ficha de inscripción 2026-2027', PDF),
  doc('Autorización de imagen', PDF),
  doc('Diploma de cinturón amarillo', JPG),
  doc('Normas de la escuela', WORD),
];
const docsHugoMuchos = (): Documento[] => [
  ...docsHugo(),
  doc('Justificante de pago de la matrícula', PDF),
  doc('Autorización para la exhibición', PDF),
  doc('Ficha de inscripción 2025-2026', PDF),
  doc('Diploma de cinturón blanco-amarillo', JPG),
  doc('Ficha de inscripción 2024-2025', PDF),
  doc('Autorización de salida a competición', PDF),
  doc('Diploma de cinturón blanco', JPG),
  doc('Justificante de seguro deportivo', PDF),
  doc('Normas del examen de cinturón', WORD),
];
const docsLucia = (): Documento[] => [
  doc('Ficha de inscripción 2026-2027', PDF),
  doc('Diploma de cinturón amarillo-naranja', JPG),
  doc('Autorización para competir en Kickboxing', PDF),
];
const docsJavier = (): Documento[] => [doc('Ficha de inscripción 2026-2027', PDF), doc('Certificado de 1.º DAN', PDF)];

const HUGO: PersonaArea = { id: 1, nombre: 'Hugo', relacion: 'TUTOR' };
const LUCIA: PersonaArea = { id: 2, nombre: 'Lucía', relacion: 'TUTOR', genero: 'FEMENINO' };
const DANIEL: PersonaArea = { id: 3, nombre: 'Daniel', relacion: 'TUTOR' };
const JAVIER: PersonaArea = { id: 4, nombre: 'Javier', relacion: 'PROPIO' };

/** Doble del estado del área: personas, persona elegida y la carga de documentos por alumno. */
class AreaFalsa {
  readonly cargaPersonas: WritableSignal<EstadoCarga<PersonaArea[]>>;
  readonly pedida = signal<number | null>(null);
  readonly personas = computed<readonly PersonaArea[]>(() => {
    const carga = this.cargaPersonas();
    return carga.estado === 'listo' ? carga.datos : [];
  });
  readonly elegida = computed(() => this.personas().find((p) => p.id === this.pedida()) ?? this.personas()[0] ?? null);
  readonly tituloConNombre = computed(() => !!this.elegida() && this.elegida()?.relacion !== 'PROPIO');
  readonly consulta = computed(() => ({}));
  readonly reintentarPersonas = jasmine.createSpy('reintentarPersonas');
  readonly cargas = new Map<number, WritableSignal<EstadoCarga<Documento[]>>>();
  readonly reintentos = new Map<number, jasmine.Spy>();

  constructor(personas: PersonaArea[] | 'cargando' | 'error', private readonly docs: Record<number, EstadoCarga<Documento[]>>) {
    this.cargaPersonas = signal(
      personas === 'cargando' || personas === 'error' ? { estado: personas } : { estado: 'listo', datos: personas }
    );
  }

  titulo(pantalla: 'documentos'): string {
    return tituloPantalla(pantalla, this.elegida());
  }

  elegir(id: number): void {
    this.pedida.set(id);
  }

  documentos(id: number) {
    if (!this.cargas.has(id)) {
      this.cargas.set(id, signal(this.docs[id] ?? { estado: 'listo', datos: [] }));
      this.reintentos.set(id, jasmine.createSpy('reintentar'));
    }
    return { estado: this.cargas.get(id)!.asReadonly(), reintentar: this.reintentos.get(id)! };
  }
}

describe('AreaDocumentosComponent (pantalla Documentos, bloque 2)', () => {
  let fixture: ComponentFixture<AreaDocumentosComponent>;
  let area: AreaFalsa;
  let descarga: { ver: jasmine.Spy; descargar: jasmine.Spy };
  let raiz: HTMLElement;

  const listo = (datos: Documento[]): EstadoCarga<Documento[]> => ({ estado: 'listo', datos });

  function montar(personas: PersonaArea[] | 'cargando' | 'error', docs: Record<number, EstadoCarga<Documento[]>> = {}): void {
    area = new AreaFalsa(personas, docs);
    descarga = {
      ver: jasmine.createSpy('ver').and.returnValue(of(undefined)),
      descargar: jasmine.createSpy('descargar').and.returnValue(of(undefined)),
    };
    TestBed.configureTestingModule({
      imports: [AreaDocumentosComponent],
      providers: [
        provideRouter([]),
        { provide: AreaService, useValue: area },
        { provide: DocumentosDescargaService, useValue: descarga },
      ],
    });
    fixture = TestBed.createComponent(AreaDocumentosComponent);
    raiz = fixture.nativeElement as HTMLElement;
    document.body.appendChild(raiz);
    fixture.detectChanges();
  }

  afterEach(() => raiz?.remove());

  const texto = (s: string) => raiz.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  const filas = () => Array.from(raiz.querySelectorAll<HTMLLIElement>('ul.documentos > li'));
  const nombres = () => filas().map((li) => li.querySelector('.doc-nombre')?.textContent?.trim());
  const boton = (etiqueta: string) => raiz.querySelector<HTMLButtonElement>(`button[aria-label="${etiqueta}"]`);

  it('lista: «Documentos de Hugo», una fila por documento con tipo legible; «Ver» solo en los previsualizables', () => {
    montar([HUGO], { 1: listo(docsHugo()) });
    expect(texto('h1')).toBe('Documentos de Hugo');
    expect(raiz.querySelector('h1')?.classList).toContain('largo');
    expect(nombres()).toEqual([
      'Ficha de inscripción 2026-2027',
      'Autorización de imagen',
      'Diploma de cinturón amarillo',
      'Normas de la escuela',
    ]);
    expect(filas().map((li) => li.querySelector('.doc-tipo')?.textContent?.trim())).toEqual(['PDF', 'PDF', 'Imagen', 'Word']);
    expect(filas().map((li) => li.querySelector('.doc-icono')?.getAttribute('data-icono'))).toEqual([
      'pdf',
      'pdf',
      'imagen',
      'texto',
    ]);
    expect(filas()[0].querySelector('.doc-icono')?.getAttribute('aria-hidden')).toBe('true');
    const ver = boton('Ver Autorización de imagen')!;
    expect(ver.textContent?.trim()).toBe('Ver');
    expect(boton('Descargar Autorización de imagen')?.textContent?.trim()).toBe('Descargar');
    expect(boton('Ver Diploma de cinturón amarillo')).not.toBeNull();
    // El Word solo se descarga.
    expect(boton('Ver Normas de la escuela')).toBeNull();
    expect(boton('Descargar Normas de la escuela')).not.toBeNull();
    // Con 8 o menos, sin contador ni «Ver más».
    expect(raiz.querySelector('.contador')).toBeNull();
    expect(raiz.querySelector('fieldset')).toBeNull();
    // La hoja de la lista es una región con el nombre del h1 (boceto, `section#docs-real`).
    const hoja = raiz.querySelector('app-escaparate-hoja')!;
    expect(hoja.getAttribute('role')).toBe('region');
    expect(hoja.getAttribute('aria-labelledby')).toBe('h1-documentos');
    expect(hoja.contains(raiz.querySelector('ul.documentos'))).toBeTrue();
  });

  it('«Ver» y «Descargar» piden el documento de la persona elegida', () => {
    montar([HUGO], { 1: listo(docsHugo()) });
    boton('Ver Autorización de imagen')!.click();
    expect(descarga.ver).toHaveBeenCalledOnceWith(1, jasmine.objectContaining({ nombre: 'Autorización de imagen' }));
    boton('Descargar Normas de la escuela')!.click();
    expect(descarga.descargar).toHaveBeenCalledOnceWith(1, jasmine.objectContaining({ nombre: 'Normas de la escuela' }));
  });

  it('varios: selector de tres hijos; al elegir a Daniel (sin documentos), el vacío con Maki «leer»', () => {
    montar([LUCIA, HUGO, DANIEL], { 2: listo(docsLucia()), 1: listo(docsHugo()), 3: listo([]) });
    expect(texto('h1')).toBe('Documentos de Lucía');
    expect(raiz.querySelectorAll('fieldset input[type="radio"]').length).toBe(3);
    expect(nombres().length).toBe(3);
    expect(raiz.querySelector('.hoja-docs')?.className).not.toContain('aparece');
    area.elegir(3);
    fixture.detectChanges();
    // Al cambiar de persona, la hoja aparece.
    expect(raiz.querySelector('.hoja-docs')?.classList).toContain('aparece');
    expect(texto('h1')).toBe('Documentos de Daniel');
    expect(filas().length).toBe(0);
    expect(texto('h2')).toBe('Aún no hay documentos.');
    expect(texto('.aviso-sub')).toBe('Cuando la escuela te suba alguno, aparecerá aquí.');
    expect(raiz.querySelector('img.maki-aviso')?.getAttribute('src')).toContain('maki-leer-3d.webp');
    expect(raiz.querySelector('app-area-aviso-maki button')).toBeNull();
  });

  it('adulto: «Tus documentos», sin selector', () => {
    montar([JAVIER], { 4: listo(docsJavier()) });
    expect(texto('h1')).toBe('Tus documentos');
    // El boceto pinta siempre la variante larga del h1 en Documentos.
    expect(raiz.querySelector('h1')?.classList).toContain('largo');
    expect(raiz.querySelector('fieldset')).toBeNull();
    expect(nombres()).toEqual(['Ficha de inscripción 2026-2027', 'Certificado de 1.º DAN']);
  });

  it('muchos: se ven 8 de 13; «Ver más documentos» enseña el resto y lleva el foco al primero nuevo', () => {
    montar([HUGO], { 1: listo(docsHugoMuchos()) });
    expect(filas().length).toBe(8);
    expect(texto('.contador')).toBe('Viendo 8 de 13');
    expect(raiz.querySelector('.contador')?.getAttribute('role')).toBe('status');
    const verMas = Array.from(raiz.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Ver más documentos')!;
    expect(verMas).toBeDefined();
    verMas.click();
    fixture.detectChanges();
    TestBed.inject(ApplicationRef).tick();
    expect(filas().length).toBe(13);
    expect(texto('.contador')).toBe('Viendo 13 de 13');
    expect(Array.from(raiz.querySelectorAll('button')).some((b) => b.textContent?.trim() === 'Ver más documentos')).toBeFalse();
    expect(document.activeElement).toBe(boton('Ver Ficha de inscripción 2024-2025'));
    // Los nuevos aparecen; los de antes, no.
    expect(filas()[8].classList).toContain('aparece');
    expect(filas()[0].classList).not.toContain('aparece');
  });

  it('vacio: el vacío con Maki «leer» y sin botón', () => {
    montar([DANIEL], { 3: listo([]) });
    expect(texto('h1')).toBe('Documentos de Daniel');
    expect(texto('h2')).toBe('Aún no hay documentos.');
    expect(texto('.aviso-sub')).toBe('Cuando la escuela te suba alguno, aparecerá aquí.');
    expect(raiz.querySelector('ul.documentos')).toBeNull();
    expect(raiz.querySelector('app-area-aviso-maki .aviso-maki')?.classList).toContain('centrado');
  });

  it('cargando: esqueletos con aria-busy y «Cargando tus documentos…» para el lector', () => {
    montar([HUGO], { 1: { estado: 'cargando' } });
    const cargando = raiz.querySelector('app-area-cargando')!;
    expect(cargando.getAttribute('aria-busy')).toBe('true');
    expect(texto('app-area-cargando [role="status"]')).toBe('Cargando tus documentos…');
    expect(raiz.querySelectorAll('.esq-docs .esq-fila').length).toBe(4);
    expect(raiz.querySelector('.esq-docs')?.getAttribute('aria-hidden')).toBe('true');
    expect(raiz.querySelector('ul.documentos')).toBeNull();
  });

  it('cargando también mientras llegan las personas', () => {
    montar('cargando');
    expect(raiz.querySelector('app-area-cargando')).not.toBeNull();
  });

  it('error: Maki «dudar», textos del boceto y «Volver a intentar» vuelve a pedir los documentos', () => {
    montar([HUGO], { 1: { estado: 'error' } });
    expect(texto('h2')).toBe('No hemos podido cargar tus documentos.');
    expect(texto('.aviso-sub')).toBe('Comprueba tu conexión.');
    expect(raiz.querySelector('img.maki-aviso')?.getAttribute('src')).toContain('maki-dudar-3d.webp');
    const reintentar = raiz.querySelector<HTMLButtonElement>('app-area-aviso-maki button.boton-negro')!;
    expect(reintentar.textContent?.trim()).toBe('Volver a intentar');
    expect(raiz.querySelector('app-area-aviso-maki .aviso-maki')?.classList).toContain('centrado');
    reintentar.click();
    expect(area.reintentos.get(1)).toHaveBeenCalledTimes(1);
  });

  it('«Volver a intentar» deja el foco en el h1 (el botón desaparece al recargar)', () => {
    montar([HUGO], { 1: { estado: 'error' } });
    raiz.querySelector<HTMLButtonElement>('app-area-aviso-maki button.boton-negro')!.click();
    area.cargas.get(1)!.set({ estado: 'cargando' });
    fixture.detectChanges();
    expect(document.activeElement).toBe(raiz.querySelector('h1#h1-documentos'));
  });

  it('error al cargar las personas: el mismo aviso, y reintentar vuelve a pedir las personas', () => {
    montar('error');
    expect(texto('h2')).toBe('No hemos podido cargar tus documentos.');
    raiz.querySelector<HTMLButtonElement>('app-area-aviso-maki button.boton-negro')!.click();
    expect(area.reintentarPersonas).toHaveBeenCalledTimes(1);
  });

  it('descarga-fallida: si «Ver» falla, el aviso sale solo en esa fila (role="alert") y se va al reintentar con éxito', () => {
    montar([HUGO], { 1: listo(docsHugo()) });
    descarga.ver.and.returnValue(throwError(() => new Error('500')));
    boton('Ver Autorización de imagen')!.click();
    fixture.detectChanges();
    const avisos = raiz.querySelectorAll('.aviso-fila');
    expect(avisos.length).toBe(1);
    expect(filas()[1].querySelector('.aviso-fila')).toBe(avisos[0]);
    expect(avisos[0].getAttribute('role')).toBe('alert');
    expect(avisos[0].textContent?.trim()).toBe('No se ha podido abrir. Inténtalo otra vez.');
    descarga.ver.and.returnValue(of(undefined));
    boton('Ver Autorización de imagen')!.click();
    fixture.detectChanges();
    expect(raiz.querySelector('.aviso-fila')).toBeNull();
  });

  it('si «Descargar» falla, también se queda en su fila; el resto de la lista sigue igual', () => {
    montar([HUGO], { 1: listo(docsHugo()) });
    descarga.descargar.and.returnValue(throwError(() => new Error('red')) as Observable<void>);
    boton('Descargar Normas de la escuela')!.click();
    fixture.detectChanges();
    expect(filas().length).toBe(4);
    expect(filas()[3].querySelector('.aviso-fila[role="alert"]')).not.toBeNull();
    expect(raiz.querySelectorAll('.aviso-fila').length).toBe(1);
  });

  it('al cambiar de persona se olvidan el fallo de la fila y el «Ver más»', () => {
    montar([HUGO, LUCIA], { 1: listo(docsHugoMuchos()), 2: listo(docsLucia()) });
    descarga.ver.and.returnValue(throwError(() => new Error('500')));
    boton('Ver Autorización de imagen')!.click();
    Array.from(raiz.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Ver más documentos')!
      .click();
    fixture.detectChanges();
    expect(filas().length).toBe(13);
    area.elegir(2);
    fixture.detectChanges();
    area.elegir(1);
    fixture.detectChanges();
    expect(filas().length).toBe(8);
    expect(raiz.querySelector('.aviso-fila')).toBeNull();
  });
});
