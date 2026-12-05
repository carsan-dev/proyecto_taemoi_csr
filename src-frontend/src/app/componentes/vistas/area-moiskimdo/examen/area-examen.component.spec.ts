import { WritableSignal, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { CatalogoService } from '../../../../features/catalogo/catalogo.service';
import { AlumnoDeporteDTO } from '../../../../interfaces/alumno-deporte-dto';
import { ConvocatoriaDTO } from '../../../../interfaces/convocatoria-dto';
import { MaterialExamenDTO, MaterialExamenDocumentoDTO, MaterialExamenVideoDTO } from '../../../../interfaces/material-examen';
import { EndpointsService } from '../../../../servicios/endpoints/endpoints.service';
import { ScrollLockService } from '../../../../servicios/generales/scroll-lock.service';
import { AreaService, EstadoCarga, PersonaArea, Recurso, tituloPantalla } from '../comun/area.service';
import { ArchivosMaterialService } from './archivos-material.service';
import { AreaExamenComponent } from './area-examen.component';

/**
 * Los 13 estados del boceto fase3-bloque4 (pestaña Examen), con los datos de ejemplo del boceto: Hugo (8 años,
 * Taekwondo, amarillo con 3 rallitas y media, examen el 23 de enero), Lucía (Taekwondo y Kickboxing), Daniel y Javier
 * (adulto 1.º DAN). Fecha fija: lunes 11/01/2027.
 */

// Nombres en MAYÚSCULAS, como los da hoy el catálogo de Moiskimdo.
const GRADOS: Record<string, { nombre: string; color1: string; color2: string | null }> = {
  BLANCO: { nombre: 'BLANCO', color1: '#FFFFFF', color2: null },
  BLANCO_AMARILLO: { nombre: 'BLANCO-AMARILLO', color1: '#FFFFFF', color2: '#FFFF00' },
  AMARILLO: { nombre: 'AMARILLO', color1: '#FFFF00', color2: null },
  AMARILLO_NARANJA: { nombre: 'AMARILLO-NARANJA', color1: '#FFFF00', color2: '#FFA500' },
  NARANJA: { nombre: 'NARANJA', color1: '#FFA500', color2: null },
  NEGRO_1_DAN: { nombre: 'NEGRO 1.º DAN', color1: '#000000', color2: null },
  NEGRO_2_DAN: { nombre: 'NEGRO 2.º DAN', color1: '#000000', color2: null },
};
const DISCIPLINAS: Record<string, { nombre: string; material: boolean }> = {
  TAEKWONDO: { nombre: 'Taekwondo', material: true },
  KICKBOXING: { nombre: 'Kickboxing Light', material: true },
  PILATES: { nombre: 'Pilates Balance', material: false },
};

const API = '/api/alumnos';
const doc = (fileName: string, order: number, title = ''): MaterialExamenDocumentoDTO => ({
  id: fileName, fileName, title, order, mimeType: 'application/pdf', previewable: true, openUrl: 'x', downloadUrl: 'x',
});
const vid = (title: string, i: number): MaterialExamenVideoDTO => ({ id: `v${i}.mp4`, title, order: i, streamUrl: '' });

function material(
  deporte: string,
  actual: string,
  siguiente: string | null,
  videos: string[],
  apoyo: string[],
  repaso: Array<{ titulo: string; videos: string[] }>
): MaterialExamenDTO {
  return {
    deporte, gradoActual: actual, siguienteGrado: siguiente, bloqueId: 'b',
    temario: { fileName: 'temario.pdf', downloadUrl: '' },
    documentos: [doc('temario.pdf', 0), ...apoyo.map((t, i) => doc(`apoyo-${i}.pdf`, i + 1, t))],
    videos: videos.map(vid),
    videosAnteriores: [],
    gruposVideosAnteriores: repaso.map((g, k) => ({ grado: 'G', titulo: g.titulo, bloqueId: `r${k}`, videos: g.videos.map((t, i) => vid(t, 100 * (k + 1) + i)) })),
  };
}
const materialHugo = () =>
  material('TAEKWONDO', 'AMARILLO', 'AMARILLO_NARANJA', ['Taeguk Ee Jang', 'Dollyo chagi (patada circular)', 'Combinación de defensa y ataque'],
    ['Vocabulario coreano del examen', 'Cómo se saluda en el examen'], [{ titulo: 'Taeguks/Pumses de Blanco-amarillo', videos: ['Taeguk Il Jang'] }]);
const materialMuchos = () =>
  material('TAEKWONDO', 'AMARILLO', 'AMARILLO_NARANJA',
    ['Taeguk Ee Jang', 'Dollyo chagi (patada circular)', 'Combinación de defensa y ataque', 'Ap chagi con salto', 'Posiciones: ap kubi y dwit kubi'],
    ['Vocabulario coreano del examen', 'Cómo se saluda en el examen', 'Normas del examen de cinturón', 'Historia del taekwondo'],
    [{ titulo: 'Taeguks/Pumses de Blanco', videos: ['Saludo y posición de firmes', 'Kibon (técnica básica)'] },
      { titulo: 'Taeguks/Pumses de Blanco-amarillo', videos: ['Taeguk Il Jang'] }]);
const sinNada = (deporte: string, actual: string, siguiente: string | null): MaterialExamenDTO => ({
  ...material(deporte, actual, siguiente, [], [], []), bloqueId: null, temario: null, documentos: [],
});

function inscripcion(deporte: string, grado: string | null, extra: Partial<AlumnoDeporteDTO> = {}): AlumnoDeporteDTO {
  return { id: 1, deporte, grado, aptoParaExamen: false, activo: true, principal: false, ...extra } as AlumnoDeporteDTO;
}

interface Persona extends PersonaArea {
  deportes: AlumnoDeporteDTO[];
  convocatorias: ConvocatoriaDTO[];
  material: Record<string, MaterialExamenDTO>;
}
const hugo = (): Persona => ({
  id: 1, nombre: 'Hugo', relacion: 'TUTOR', genero: 'MASCULINO',
  deportes: [inscripcion('TAEKWONDO', 'AMARILLO', { mediasRallas: 7, aplicaRallas: true })],
  convocatorias: [{ id: 1, fechaConvocatoria: '2027-01-23', deporte: 'TAEKWONDO' }],
  material: { TAEKWONDO: materialHugo() },
});
const lucia = (): Persona => ({
  id: 2, nombre: 'Lucía', relacion: 'TUTOR', genero: 'FEMENINO',
  deportes: [
    inscripcion('TAEKWONDO', 'AMARILLO_NARANJA', { mediasRallas: 4, aplicaRallas: true, principal: true }),
    inscripcion('KICKBOXING', 'BLANCO_AMARILLO', { aplicaRallas: false }),
  ],
  convocatorias: [
    { id: 2, fechaConvocatoria: '2027-01-23', deporte: 'TAEKWONDO' },
    { id: 3, fechaConvocatoria: '2027-02-06', deporte: 'KICKBOXING' },
  ],
  material: {
    TAEKWONDO: material('TAEKWONDO', 'AMARILLO_NARANJA', 'NARANJA', ['Taeguk Sam Jang', 'Yop chagi (patada lateral)'], ['Vocabulario coreano del examen'], [{ titulo: 'Taeguks/Pumses de Amarillo', videos: ['Taeguk Ee Jang'] }]),
    KICKBOXING: material('KICKBOXING', 'BLANCO_AMARILLO', 'AMARILLO', ['Guardia y desplazamientos', 'Jab y cross'], [], []),
  },
});
const daniel = (): Persona => ({
  id: 3, nombre: 'Daniel', relacion: 'TUTOR',
  deportes: [inscripcion('TAEKWONDO', 'BLANCO', { mediasRallas: 0, aplicaRallas: true })],
  convocatorias: [],
  material: { TAEKWONDO: material('TAEKWONDO', 'BLANCO', 'BLANCO_AMARILLO', ['Saludo y posición de firmes', 'Kibon (técnica básica)'], [], []) },
});
const javier = (): Persona => ({
  id: 4, nombre: 'Javier', relacion: 'PROPIO',
  deportes: [inscripcion('TAEKWONDO', 'NEGRO_1_DAN', { mediasRallas: null, aplicaRallas: true })],
  convocatorias: [{ id: 4, fechaConvocatoria: '2027-02-27', deporte: 'TAEKWONDO' }],
  material: { TAEKWONDO: material('TAEKWONDO', 'NEGRO_1_DAN', 'NEGRO_2_DAN', ['Koryo', 'Combate de un paso'], ['Teoría del taekwondo para DAN'], [{ titulo: 'Taeguks/Pumses de Negro 1.º DAN', videos: ['Taeguk Pal Jang'] }]) },
});

/** AreaService de mentira: las cargas son señales que el test controla. */
class AreaFalso {
  readonly cargaPersonas: WritableSignal<EstadoCarga<PersonaArea[]>> = signal({ estado: 'cargando' });
  readonly personas = computed(() => {
    const c = this.cargaPersonas();
    return c.estado === 'listo' ? c.datos : [];
  });
  readonly pedida = signal<number | null>(null);
  readonly elegida = computed(() => this.personas().find((p) => p.id === this.pedida()) ?? this.personas()[0] ?? null);
  readonly generoElegida = computed(() => (this.elegida()?.genero === 'FEMENINO' || this.elegida()?.genero === 'MASCULINO' ? this.elegida()?.genero : null));
  readonly tituloConNombre = computed(() => !!this.elegida() && this.elegida()?.relacion !== 'PROPIO');
  readonly consulta = computed(() => ({}));
  readonly cargas = new Map<string, WritableSignal<EstadoCarga<unknown>>>();
  readonly reintentos = new Map<string, jasmine.Spy>();
  reintentarPersonas = jasmine.createSpy('reintentarPersonas');
  titulo(p: 'examen') {
    return tituloPantalla(p, this.elegida());
  }
  elegir(id: number) {
    this.pedida.set(id);
  }
  private recurso<T>(clave: string, inicial: () => EstadoCarga<T>): Recurso<T> {
    if (!this.cargas.has(clave)) {
      this.cargas.set(clave, signal(inicial() as EstadoCarga<unknown>));
      this.reintentos.set(clave, jasmine.createSpy(`reintentar ${clave}`));
    }
    return { estado: this.cargas.get(clave)!.asReadonly() as never, reintentar: this.reintentos.get(clave)! };
  }
  datos: Persona[] = [];
  deportes(id: number) {
    return this.recurso(`deportes:${id}`, () => ({ estado: 'listo', datos: this.datos.find((p) => p.id === id)!.deportes }));
  }
  convocatorias(id: number) {
    return this.recurso(`convocatorias:${id}`, () => ({ estado: 'listo', datos: this.datos.find((p) => p.id === id)!.convocatorias }));
  }
  material(id: number, deporte: string) {
    return this.recurso(`material:${id}:${deporte}`, () => ({ estado: 'listo', datos: this.datos.find((p) => p.id === id)!.material[deporte] }));
  }
  /** Precarga un estado concreto (cargando / error) antes de que la pantalla pida. */
  fijar(clave: string, estado: EstadoCarga<unknown>) {
    this.recurso(clave, () => estado);
    this.cargas.get(clave)!.set(estado);
  }
}

describe('AreaExamenComponent (bloque 4, pestaña Examen)', () => {
  let fixture: ComponentFixture<AreaExamenComponent>;
  let raiz: HTMLElement;
  let area: AreaFalso;
  let archivos: { blob: jasmine.Spy; guardar: jasmine.Spy; abrirDirecto: jasmine.Spy; esIOS: jasmine.Spy };

  beforeEach(() => {
    area = new AreaFalso();
    archivos = {
      blob: jasmine.createSpy('blob').and.returnValue(of(new Blob(['%PDF'], { type: 'application/pdf' }))),
      guardar: jasmine.createSpy('guardar'),
      abrirDirecto: jasmine.createSpy('abrirDirecto'),
      esIOS: jasmine.createSpy('esIOS').and.returnValue(false),
    };
    const catalogo = {
      tieneMaterialExamen: (c: string) => DISCIPLINAS[c]?.material === true,
      // Etiqueta del catálogo («Kickboxing»): el área pinta su propio nombre («Kickboxing Light»).
      etiquetaDisciplina: (c: string) => ({ TAEKWONDO: 'Taekwondo', KICKBOXING: 'Kickboxing', PILATES: 'Pilates' })[c] ?? c,
      grado: (_d: string, c: string) => (GRADOS[c] ? { codigo: c, ...GRADOS[c] } : undefined),
    };
    const endpoints = {
      obtenerUrlTemarioMaterialExamenAlumno: (a: number, d: string, dl = false) => `${API}/${a}/deportes/${d}/material-examen/temario${dl ? '?download=true' : ''}`,
      obtenerUrlVideoMaterialExamenAlumno: (a: number, d: string, f: string) => `${API}/${a}/deportes/${d}/material-examen/videos/${f}`,
      obtenerUrlDocumentoMaterialExamenAlumno: (a: number, d: string, f: string, dl = false) =>
        `${API}/${a}/deportes/${d}/material-examen/documentacion/${f}${dl ? '?download=true' : ''}`,
    };
    TestBed.configureTestingModule({
      imports: [AreaExamenComponent],
      providers: [
        provideRouter([]),
        { provide: AreaService, useValue: area },
        { provide: CatalogoService, useValue: catalogo },
        { provide: EndpointsService, useValue: endpoints },
        { provide: ArchivosMaterialService, useValue: archivos },
        { provide: ScrollLockService, useValue: { lock: () => () => undefined } },
      ],
    });
  });

  afterEach(() => raiz?.remove());

  /** La pantalla con la fecha fija de los bocetos. */
  function crear(): void {
    fixture = TestBed.createComponent(AreaExamenComponent);
    fixture.componentInstance.ahora = () => new Date(2027, 0, 11, 10, 0);
    raiz = fixture.nativeElement as HTMLElement;
    document.body.appendChild(raiz);
  }

  function abrir(personas: Persona[], antes?: () => void): void {
    area.datos = personas;
    antes?.();
    area.cargaPersonas.set({ estado: 'listo', datos: personas });
    crear();
    fixture.detectChanges();
  }

  const texto = (sel: string) => raiz.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  const textos = (sel: string) => Array.from(raiz.querySelectorAll(sel)).map((e) => e.textContent!.replace(/\s+/g, ' ').trim());
  /** «Ahora Amarillo», «El siguiente Amarillo-naranja» (dos líneas en pantalla). */
  const pasos = () =>
    Array.from(raiz.querySelectorAll('#hoja-cinturon .paso-nombre')).map(
      (p) => `${p.querySelector('.cual')!.textContent!.trim()} ${p.querySelector('.nombre-grado')!.textContent!.trim()}`
    );
  const hojaCinturon = () => raiz.querySelector<HTMLElement>('#hoja-cinturon')!;
  const hojaMaterial = () => raiz.querySelector<HTMLElement>('#hoja-material')!;
  const dialogo = () => raiz.querySelector<HTMLElement>('[role="dialog"]');
  const boton = (etiqueta: string) => raiz.querySelector<HTMLButtonElement>(`button[aria-label="${etiqueta}"]`)!;
  async function estable(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('nino: «El examen de Hugo» con Maki «prepararse», sin selectores; dos cinturones, fecha y ánimo', () => {
    abrir([hugo()]);
    expect(texto('h1')).toBe('El examen de Hugo');
    expect(raiz.querySelector('h1')!.classList).toContain('largo');
    expect(raiz.querySelector('.cabeza img.maki')!.getAttribute('src')).toContain('maki-prepararse-3d.webp');
    expect(raiz.querySelector('app-area-selector-persona fieldset')).toBeNull();
    expect(raiz.querySelector('.selector-deporte')).toBeNull();

    expect(texto('#hoja-cinturon h2')).toBe('Para tu próximo cinturón');
    expect(texto('#hoja-cinturon .deporte-linea')).toBe('Taekwondo');
    expect(hojaCinturon().querySelectorAll('.par-cinturones app-area-cinturon').length).toBe(2);
    expect(pasos()).toEqual(['Ahora Amarillo', 'El siguiente Amarillo-naranja']);
    // El actual lleva sus 3 rallitas y media; el siguiente, ninguna.
    const [actual, siguiente] = Array.from(hojaCinturon().querySelectorAll('app-area-cinturon'));
    expect(actual.querySelectorAll('rect[fill="#000"]').length).toBe(4);
    expect(siguiente.querySelectorAll('rect[fill="#000"]').length).toBe(0);
    expect(texto('#hoja-cinturon .cuando')).toBe('Examen el 23 de enero');
    expect(texto('#hoja-cinturon .animo')).toBe('Te falta 1 y media para estar listo para el examen.');
    expect(texto('#hoja-cinturon .enlace-flecha')).toBe('Ver mis rallitas');
    expect(raiz.querySelector('#hoja-cinturon .enlace-flecha')!.getAttribute('href')).toBe('/userpage');
    expect(raiz.querySelector('#hoja-cinturon .indicadores')).toBeNull();
  });

  it('nino: material agrupado en orden Temario, Vídeos, Material de apoyo y repaso, con su tipo y sus botones', () => {
    abrir([hugo()]);
    expect(texto('#hoja-material h2')).toBe('Material para preparar');
    expect(textos('#hoja-material .grupo-material h3')).toEqual(['Temario', 'Vídeos', 'Material de apoyo', 'Taeguks/Pumses de Blanco-amarillo']);
    expect(textos('#hoja-material .doc-nombre')).toEqual([
      'Temario para cinturón amarillo-naranja', 'Taeguk Ee Jang', 'Dollyo chagi (patada circular)', 'Combinación de defensa y ataque',
      'Vocabulario coreano del examen', 'Cómo se saluda en el examen', 'Taeguk Il Jang',
    ]);
    expect(textos('#hoja-material .doc-tipo')).toEqual([
      'PDF', 'Vídeo', 'Vídeo', 'Vídeo', 'PDF · Solo se puede ver aquí', 'PDF · Solo se puede ver aquí', 'Vídeo',
    ]);
    const filas = Array.from(hojaMaterial().querySelectorAll('.documentos > li'));
    expect(filas.map((li) => Array.from(li.querySelectorAll('.doc-acciones button')).map((b) => b.textContent!.trim()))).toEqual([
      ['Ver', 'Descargar'], ['Ver'], ['Ver'], ['Ver'], ['Ver'], ['Ver'], ['Ver'],
    ]);
    expect(boton('Ver Temario para cinturón amarillo-naranja').getAttribute('aria-haspopup')).toBe('dialog');
    expect(boton('Descargar Temario para cinturón amarillo-naranja')).toBeTruthy();
    expect(raiz.textContent).not.toContain('Abrir');
    // Con 7 filas no hay contador.
    expect(raiz.querySelector('.docs-mas')).toBeNull();
  });

  it('adulto: «Tu examen» (cuenta propia), 1.º DAN → 2.º DAN con rayas doradas y sin frase de rallitas', () => {
    abrir([javier()]);
    expect(texto('h1')).toBe('Tu examen');
    expect(raiz.querySelector('h1')!.classList).not.toContain('largo');
    expect(pasos()).toEqual(['Ahora Negro 1.º DAN', 'El siguiente Negro 2.º DAN']);
    const [actual, siguiente] = Array.from(hojaCinturon().querySelectorAll('app-area-cinturon'));
    expect(actual.querySelectorAll('rect[fill="#D9A12A"]').length).toBe(1);
    expect(siguiente.querySelectorAll('rect[fill="#D9A12A"]').length).toBe(2);
    expect(texto('#hoja-cinturon .cuando')).toBe('Examen el 27 de febrero');
    expect(raiz.querySelector('#hoja-cinturon .animo')).toBeNull();
    expect(raiz.querySelector('#hoja-cinturon .enlace-flecha')).toBeNull();
    expect(texto('.doc-nombre')).toBe('Temario para cinturón negro 2.º DAN');
  });

  it('varios: chips de persona; al elegir a Daniel cambian título, cinturón y material', () => {
    abrir([lucia(), hugo(), daniel()]);
    expect(textos('app-area-selector-persona .chip span')).toEqual(['Lucía', 'Hugo', 'Daniel']);
    expect(texto('h1')).toBe('El examen de Lucía');
    const radio = raiz.querySelectorAll<HTMLInputElement>('app-area-selector-persona input')[2];
    radio.click();
    fixture.detectChanges();
    expect(texto('h1')).toBe('El examen de Daniel');
    expect(pasos()).toEqual(['Ahora Blanco', 'El siguiente Blanco-amarillo']);
    expect(raiz.querySelector('#hoja-cinturon .cuando')).toBeNull();
    expect(texto('#hoja-cinturon .animo')).toBe('Aún no tienes rallitas. Las primeras llegan pronto.');
    expect(textos('.doc-nombre')[0]).toBe('Temario para cinturón blanco-amarillo');
  });

  it('varios-deportes: chips de deporte con icono (leyenda «Deporte»); al cambiar, el material y la fecha del otro', () => {
    abrir([lucia()]);
    const selector = raiz.querySelector('.selector-deporte')!;
    expect(texto('.selector-deporte legend')).toBe('Deporte');
    expect(textos('.selector-deporte .chip > span')).toEqual(['Taekwondo', 'Kickboxing Light']);
    expect(selector.querySelectorAll('app-area-deporte-icono .deporte-icono').length).toBe(2);
    expect(texto('#hoja-cinturon .animo')).toBe('Te faltan 3 para estar lista para el examen.');
    expect(texto('#hoja-cinturon .cuando')).toBe('Examen el 23 de enero');

    selector.querySelectorAll<HTMLInputElement>('input')[1].click();
    fixture.detectChanges();
    expect(texto('#hoja-cinturon .deporte-linea')).toBe('Kickboxing Light');
    expect(pasos()).toEqual(['Ahora Blanco-amarillo', 'El siguiente Amarillo']);
    expect(texto('#hoja-cinturon .cuando')).toBe('Examen el 6 de febrero');
    // Kickboxing no usa rallitas: ni frase ni enlace.
    expect(raiz.querySelector('#hoja-cinturon .animo')).toBeNull();
    expect(textos('#hoja-material .grupo-material h3')).toEqual(['Temario', 'Vídeos']);
  });

  it('varios-deportes: al elegir un deporte cuyo material aún se carga, los chips siguen y el foco no se pierde', () => {
    abrir([lucia()], () => area.fijar('material:2:KICKBOXING', { estado: 'cargando' }));
    const selector = raiz.querySelector('.selector-deporte')!;
    const kick = selector.querySelectorAll<HTMLInputElement>('input')[1];
    kick.focus();
    kick.click();
    fixture.detectChanges();
    // La pantalla carga, pero el mismo fieldset sigue en su sitio con el chip elegido y el foco en él.
    expect(raiz.querySelector('app-area-cargando')).toBeTruthy();
    expect(raiz.querySelector('.selector-deporte')).toBe(selector);
    expect(kick.checked).toBeTrue();
    expect(document.activeElement).toBe(kick);
  });

  it('visor: si se cambia de deporte mientras llega el PDF, la respuesta se descarta y «Ver» deja de estar ocupado', async () => {
    const pdf = new Subject<Blob>();
    archivos.blob.and.returnValue(pdf);
    abrir([lucia()]);
    boton('Ver Temario para cinturón naranja').click();
    fixture.detectChanges();
    expect(boton('Ver Temario para cinturón naranja').getAttribute('aria-busy')).toBe('true');

    raiz.querySelectorAll<HTMLInputElement>('.selector-deporte input')[1].click();
    fixture.detectChanges();
    pdf.next(new Blob(['%PDF'], { type: 'application/pdf' }));
    pdf.complete();
    await estable();
    expect(dialogo()).toBeNull();
    expect(raiz.querySelector('[aria-busy="true"]:not(app-area-cargando)')).toBeNull();
    // En el deporte nuevo se puede abrir otro material.
    archivos.blob.and.returnValue(of(new Blob(['%PDF'], { type: 'application/pdf' })));
    boton('Ver Temario para cinturón amarillo').click();
    await estable();
    expect(dialogo()).toBeTruthy();
  });

  it('visor: si se cambia de persona mientras el PDF falla, el aviso no aparece en la otra', async () => {
    const pdf = new Subject<Blob>();
    archivos.blob.and.returnValue(pdf);
    abrir([lucia(), hugo()]);
    boton('Ver Temario para cinturón naranja').click();
    fixture.detectChanges();
    raiz.querySelectorAll<HTMLInputElement>('app-area-selector-persona input')[1].click();
    fixture.detectChanges();
    pdf.error(new Error('500'));
    await estable();
    expect(texto('h1')).toBe('El examen de Hugo');
    expect(raiz.querySelector('.aviso-fila')).toBeNull();
    expect(dialogo()).toBeNull();
  });

  it('apto: «Examen: Apto» (Apta en femenino) en lugar de la frase de rallitas', () => {
    const h = hugo();
    h.deportes[0] = { ...h.deportes[0], mediasRallas: 10, aptoParaExamen: true };
    abrir([h]);
    expect(texto('#hoja-cinturon .indicadores')).toBe('Examen: Apto');
    expect(raiz.querySelector('#hoja-cinturon .pastilla.bien')).toBeTruthy();
    expect(raiz.querySelector('#hoja-cinturon .animo')).toBeNull();
    expect(raiz.querySelector('#hoja-cinturon .enlace-flecha')).toBeNull();
  });

  it('apto sin género: «Examen: Puede examinarse»', () => {
    const h = { ...hugo(), genero: null };
    h.deportes[0] = { ...h.deportes[0], mediasRallas: 10, aptoParaExamen: true };
    abrir([h]);
    expect(texto('#hoja-cinturon .indicadores')).toBe('Examen: Puede examinarse');
  });

  it('apto en femenino: «Examen: Apta»', () => {
    const l = lucia();
    l.deportes[0] = { ...l.deportes[0], aptoParaExamen: true };
    abrir([l]);
    expect(texto('#hoja-cinturon .indicadores')).toBe('Examen: Apta');
  });

  it('sin-fecha: sin convocatoria no sale «Examen el …» (las pasadas no cuentan)', () => {
    const h = hugo();
    h.convocatorias = [{ id: 9, fechaConvocatoria: '2026-12-12', deporte: 'TAEKWONDO' }];
    abrir([h]);
    expect(raiz.querySelector('#hoja-cinturon .cuando')).toBeNull();
    expect(texto('#hoja-cinturon .animo')).toBe('Te falta 1 y media para estar listo para el examen.');
  });

  it('muchos: 8 filas contando todos los grupos, «Viendo 8 de 13» y «Ver más material» (foco al primero nuevo)', async () => {
    const h = hugo();
    h.material = { TAEKWONDO: materialMuchos() };
    abrir([h]);
    expect(raiz.querySelectorAll('#hoja-material .documentos > li').length).toBe(8);
    expect(textos('#hoja-material .grupo-material h3')).toEqual(['Temario', 'Vídeos', 'Material de apoyo']);
    expect(texto('.docs-mas .contador')).toBe('Viendo 8 de 13');
    expect(raiz.querySelector('.docs-mas .contador')!.getAttribute('role')).toBe('status');
    const mas = raiz.querySelector<HTMLButtonElement>('.docs-mas button')!;
    expect(mas.textContent!.trim()).toBe('Ver más material');
    mas.click();
    await estable();
    expect(raiz.querySelectorAll('#hoja-material .documentos > li').length).toBe(13);
    expect(texto('.docs-mas .contador')).toBe('Viendo 13 de 13');
    expect(raiz.querySelector('.docs-mas button')).toBeNull();
    expect(textos('#hoja-material .grupo-material h3')).toEqual([
      'Temario', 'Vídeos', 'Material de apoyo', 'Taeguks/Pumses de Blanco', 'Taeguks/Pumses de Blanco-amarillo',
    ]);
    expect(document.activeElement).toBe(boton('Ver Normas del examen de cinturón'));
  });

  it('visor: «Ver» del temario pide el PDF privado y abre el diálogo de 760 px con Maki «explicar», el tipo y «Descargar»', async () => {
    abrir([hugo()]);
    const ver = boton('Ver Temario para cinturón amarillo-naranja');
    ver.focus();
    ver.click();
    await estable();
    expect(archivos.blob).toHaveBeenCalledWith(`${API}/1/deportes/TAEKWONDO/material-examen/temario`);
    const d = dialogo()!;
    expect(d.getAttribute('aria-modal')).toBe('true');
    expect(d.classList).toContain('visor');
    expect(texto('[role="dialog"] h2')).toBe('Temario para cinturón amarillo-naranja');
    expect(document.activeElement).toBe(d.querySelector('h2'));
    expect(d.querySelector('img.maki-visor')!.getAttribute('src')).toContain('maki-explicar-3d.webp');
    expect(texto('[role="dialog"] .ayuda-volumen')).toBe('PDF');
    expect(d.querySelector('app-pdf-viewer')).toBeTruthy();
    expect(Array.from(d.querySelectorAll('.ayuda-acciones button')).map((b) => b.textContent!.trim())).toEqual(['Descargar']);

    // «Descargar» en el visor: el temario con ?download=true y un nombre legible.
    d.querySelector<HTMLButtonElement>('.ayuda-acciones button')!.click();
    expect(archivos.blob).toHaveBeenCalledWith(`${API}/1/deportes/TAEKWONDO/material-examen/temario?download=true`);
    expect(archivos.guardar).toHaveBeenCalledWith(jasmine.any(Blob), 'Temario para cinturón amarillo-naranja.pdf');

    // Escape cierra y el foco vuelve a «Ver».
    d.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await estable();
    expect(dialogo()).toBeNull();
    expect(document.activeElement).toBe(ver);
  });

  it('visor de vídeo: <video> sin descarga ni menú contextual, sin «Descargar»; Tab no sale del diálogo', async () => {
    abrir([hugo()]);
    const ver = boton('Ver Taeguk Ee Jang');
    ver.focus();
    ver.click();
    await estable();
    expect(archivos.blob).not.toHaveBeenCalled();
    const d = dialogo()!;
    expect(texto('[role="dialog"] .ayuda-volumen')).toBe('Vídeo');
    const video = d.querySelector('video')!;
    expect(video.getAttribute('src')).toBe(`${API}/1/deportes/TAEKWONDO/material-examen/videos/v0.mp4`);
    expect(video.hasAttribute('controls')).toBeTrue();
    expect(video.getAttribute('controlslist')).toContain('nodownload');
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    video.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBeTrue();
    expect(d.querySelector('.ayuda-acciones')).toBeNull();

    // Tab desde el último enfocable vuelve al primero («Cerrar» es el primero).
    const focos = Array.from(d.querySelectorAll<HTMLElement>('button, video[controls]'));
    focos[focos.length - 1].focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    focos[focos.length - 1].dispatchEvent(tab);
    expect(tab.defaultPrevented).toBeTrue();
    expect(document.activeElement).toBe(focos[0]);

    // «Cerrar» cierra y devuelve el foco.
    d.querySelector<HTMLButtonElement>('button.cerrar')!.click();
    await estable();
    expect(dialogo()).toBeNull();
    expect(document.activeElement).toBe(ver);
  });

  it('visor: un vídeo que no carga cierra el visor y deja el fallo en su fila', async () => {
    abrir([hugo()]);
    boton('Ver Taeguk Ee Jang').click();
    await estable();
    dialogo()!.querySelector('video')!.dispatchEvent(new Event('error'));
    await estable();
    expect(dialogo()).toBeNull();
    const fila = boton('Ver Taeguk Ee Jang').closest('li')!;
    expect(fila.querySelector('.aviso-fila[role="alert"]')!.textContent!.trim()).toBe('No se ha podido abrir. Inténtalo otra vez.');
  });

  it('fallo-abrir: si el PDF no llega, no se abre el visor y el aviso queda en la fila (sin emergentes)', async () => {
    archivos.blob.and.returnValue(throwError(() => new Error('500')));
    abrir([hugo()]);
    boton('Ver Temario para cinturón amarillo-naranja').click();
    await estable();
    expect(dialogo()).toBeNull();
    const avisos = raiz.querySelectorAll('.aviso-fila[role="alert"]');
    expect(avisos.length).toBe(1);
    expect(avisos[0].closest('li')!.querySelector('.doc-nombre')!.textContent).toBe('Temario para cinturón amarillo-naranja');
    expect(avisos[0].textContent!.trim()).toBe('No se ha podido abrir. Inténtalo otra vez.');
    expect(document.querySelector('.swal2-container')).toBeNull();

    // Volver a pulsar «Ver» quita el aviso mientras lo intenta.
    archivos.blob.and.returnValue(new Subject<Blob>());
    boton('Ver Temario para cinturón amarillo-naranja').click();
    fixture.detectChanges();
    expect(raiz.querySelector('.aviso-fila')).toBeNull();
  });

  it('fallo al descargar el temario desde la fila: aviso en esa fila', () => {
    archivos.blob.and.returnValue(throwError(() => new Error('500')));
    abrir([hugo()]);
    boton('Descargar Temario para cinturón amarillo-naranja').click();
    fixture.detectChanges();
    expect(archivos.guardar).not.toHaveBeenCalled();
    expect(boton('Descargar Temario para cinturón amarillo-naranja').closest('li')!.querySelector('.aviso-fila')).toBeTruthy();
  });

  it('sin-material: Maki «esperar», «Aún no hay material para tu cinturón.» y «Tu profesor te lo dará en clase.»', () => {
    const h = hugo();
    h.material = { TAEKWONDO: sinNada('TAEKWONDO', 'AMARILLO', 'AMARILLO_NARANJA') };
    abrir([h]);
    expect(texto('#hoja-cinturon h2')).toBe('Para tu próximo cinturón');
    const aviso = hojaMaterial().querySelector('app-area-aviso-maki')!;
    expect(aviso.querySelector('img')!.getAttribute('src')).toContain('maki-esperar-3d.webp');
    expect(texto('#hoja-material .aviso-titulo')).toBe('Aún no hay material para tu cinturón.');
    expect(texto('#hoja-material .aviso-sub')).toBe('Tu profesor te lo dará en clase.');
    expect(raiz.querySelector('#hoja-material .documentos')).toBeNull();
  });

  it('solo Pilates (sin deportes con material): el mismo vacío, sin hoja de cinturón ni chips', () => {
    const p: Persona = { id: 5, nombre: 'Rosa', relacion: 'PROPIO', genero: 'FEMENINO', deportes: [inscripcion('PILATES', null)], convocatorias: [], material: {} };
    abrir([p]);
    expect(texto('h1')).toBe('Tu examen');
    expect(raiz.querySelector('#hoja-cinturon')).toBeNull();
    expect(texto('#hoja-material .aviso-titulo')).toBe('Aún no hay material para tu cinturón.');
    expect(texto('#hoja-material .aviso-sub')).toBe('Tu profesor te lo dará en clase.');
  });

  it('cinturon-maximo: sin siguiente, «Tu cinturón», un cinturón, su nombre y «No hay otro cinturón después de este.»; temario «Temario»', () => {
    const j = javier();
    j.deportes[0] = inscripcion('TAEKWONDO', 'NEGRO_2_DAN', { aplicaRallas: true });
    j.convocatorias = [];
    j.material = { TAEKWONDO: material('TAEKWONDO', 'NEGRO_2_DAN', null, ['Koryo', 'Keumgang'], ['Teoría del taekwondo para DAN'], []) };
    abrir([j]);
    expect(texto('#hoja-cinturon h2')).toBe('Tu cinturón');
    expect(hojaCinturon().querySelectorAll('app-area-cinturon').length).toBe(1);
    expect(raiz.querySelector('.par-cinturones')).toBeNull();
    expect(texto('#hoja-cinturon .grado')).toBe('Negro 2.º DAN');
    expect(texto('#hoja-cinturon .sin-dato')).toBe('No hay otro cinturón después de este.');
    expect(raiz.querySelector('#hoja-cinturon .bloque-examen')).toBeNull();
    expect(textos('.doc-nombre')[0]).toBe('Temario');
  });

  it('cargando: esqueletos con la forma de las dos hojas, aria-busy y «Cargando el material de examen…»', () => {
    abrir([hugo()], () => area.fijar('material:1:TAEKWONDO', { estado: 'cargando' }));
    const cargando = raiz.querySelector('app-area-cargando')!;
    expect(cargando.getAttribute('aria-busy')).toBe('true');
    expect(texto('app-area-cargando [role="status"]')).toBe('Cargando el material de examen…');
    expect(cargando.querySelectorAll('app-escaparate-hoja').length).toBe(2);
    expect(cargando.querySelectorAll('.esq-par .esq.cint').length).toBe(2);
    expect(cargando.querySelectorAll('.esq-fila').length).toBe(4);
    expect(raiz.querySelector('#hoja-cinturon')).toBeNull();
    // Aun cargando, el título y Maki ya están.
    expect(texto('h1')).toBe('El examen de Hugo');
  });

  it('cargando también mientras llegan las personas', () => {
    crear();
    fixture.detectChanges();
    expect(raiz.querySelector('app-area-cargando')).toBeTruthy();
  });

  it('error: Maki «dudar» dentro de la hoja de material, textos del boceto y «Volver a intentar» reintenta', () => {
    abrir([hugo()], () => area.fijar('material:1:TAEKWONDO', { estado: 'error' }));
    const aviso = hojaMaterial().querySelector('app-area-aviso-maki')!;
    expect(aviso.querySelector('img')!.getAttribute('src')).toContain('maki-dudar-3d.webp');
    expect(texto('#hoja-material .aviso-titulo')).toBe('No hemos podido cargar el material de examen.');
    expect(texto('#hoja-material .aviso-sub')).toBe('Comprueba tu conexión.');
    // Solo el titular es la alerta (como `p.aviso-titulo` del boceto); el botón queda fuera.
    const alertas = hojaMaterial().querySelectorAll('[role="alert"]');
    expect(alertas.length).toBe(1);
    expect(alertas[0].classList).toContain('aviso-titulo');
    expect(alertas[0].querySelector('button')).toBeNull();
    const reintentar = hojaMaterial().querySelector<HTMLButtonElement>('.boton-negro')!;
    expect(reintentar.textContent!.trim()).toBe('Volver a intentar');
    reintentar.click();
    expect(area.reintentos.get('material:1:TAEKWONDO')).toHaveBeenCalled();
    // La hoja del cinturón sigue (su grado no depende del material); sin grado siguiente conocido, uno solo.
    expect(texto('#hoja-cinturon h2')).toBe('Tu cinturón');
    expect(texto('#hoja-cinturon .grado')).toBe('Amarillo');
    expect(raiz.querySelector('#hoja-cinturon .sin-dato')).toBeNull();
    expect(texto('#hoja-cinturon .cuando')).toBe('Examen el 23 de enero');
  });

  it('error al cargar los deportes: aviso suelto con Maki «dudar» y reintento de los deportes', () => {
    abrir([hugo()], () => area.fijar('deportes:1', { estado: 'error' }));
    expect(raiz.querySelector('#hoja-material')).toBeNull();
    expect(texto('.aviso-titulo')).toBe('No hemos podido cargar el material de examen.');
    raiz.querySelector<HTMLButtonElement>('.boton-negro')!.click();
    expect(area.reintentos.get('deportes:1')).toHaveBeenCalled();
  });

  it('error al cargar las personas: reintenta las personas', () => {
    area.cargaPersonas.set({ estado: 'error' });
    crear();
    fixture.detectChanges();
    raiz.querySelector<HTMLButtonElement>('.boton-negro')!.click();
    expect(area.reintentarPersonas).toHaveBeenCalled();
  });
});
