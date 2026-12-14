import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import { BehaviorSubject } from 'rxjs';

import { environment } from '../../../environments/environment';
import { ClaseAsistencia, ClasesDelGrupo } from '../../interfaces/asistencia';
import { AlumnoDeGrupo, DeporteDelAlumno } from '../../interfaces/profesor';
import { AuthenticationService } from '../../servicios/authentication/authentication.service';
import { CONSULTA_HOJA } from '../capas/capa-modal';
import { ConfirmacionService } from '../dialogo/confirmacion.service';
import { OpcionesConfirmacion } from '../dialogo/dialogo.component';
import { EstilosPanelService } from '../estilos-panel.service';
import { FichaProfesorPanelComponent } from './ficha-profesor-panel.component';
import { GrupoPanelComponent } from './grupo.component';

describe('GrupoPanelComponent', () => {
  let fixture: ComponentFixture<GrupoPanelComponent>;
  let http: HttpTestingController;
  let parametros: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let consulta: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  const api = `${environment.apiUrl}/profesor`;
  const elemento = (): HTMLElement => fixture.nativeElement;
  const alumnos: AlumnoDeGrupo[] = [
    { id: 21, nombre: 'Lucía', apellidos: 'Romero', deportes: [
      { deporte: 'TAEKWONDO', deporteNombre: 'Taekwondo', grado: { codigo: 'AMARILLO', nombre: 'Amarillo' }, fechaGrado: null, apto: true, delGrupo: true },
      { deporte: 'KICKBOXING', deporteNombre: 'Kickboxing', grado: null, fechaGrado: null, apto: true, delGrupo: false },
    ] },
    { id: 22, nombre: 'Hugo', apellidos: 'Martín', deportes: [
      { deporte: 'TAEKWONDO', deporteNombre: 'Taekwondo', grado: null, fechaGrado: null, apto: false, delGrupo: true },
    ] },
  ];

  function cargar(lista: AlumnoDeGrupo[] = alumnos, id = 7): void {
    http.expectOne(`${api}/grupos`).flush([{ id, nombre: 'Infantil', sede: { id: 1, nombre: 'Umbrete' }, rol: 'TITULAR', alumnosActivos: lista.length, disciplina: null, turnos: [] }]);
    http.expectOne(`${api}/grupos/${id}/alumnos`).flush(lista);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    parametros = new BehaviorSubject(convertToParamMap({ grupoId: '7' }));
    consulta = new BehaviorSubject(convertToParamMap({}));
    await TestBed.configureTestingModule({
      imports: [GrupoPanelComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: parametros, queryParamMap: consulta } },
        { provide: EstilosPanelService, useValue: { cargar: () => Promise.resolve() } },
        // La ficha embebida inyecta la sesión: con la real, su constructor deja abierta una petición a auth-status.
        { provide: AuthenticationService, useValue: { getRolesActuales: () => ['ROLE_PROFESOR'] } }],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(GrupoPanelComponent);
    fixture.detectChanges();
  });

  // La tarjeta de hoy y la constancia piden sus datos aparte: lo que un test no contesta se cierra vacío.
  afterEach(() => {
    const abiertas = (coincide: (url: string) => boolean) => http.match(r => coincide(r.url)).filter(r => !r.cancelled);
    abiertas(u => u.endsWith('/clases')).forEach(r => r.flush({ hoy: [], recientes: [], proxima: null }));
    abiertas(u => u.endsWith('/asistencia/resumen')).forEach(r => r.flush([]));
    abiertas(u => /\/alumnos\/\d+\/asistencia$/.test(u)).forEach(r => r.flush({ presentes: 0, clases: 0, dias: [] }));
    http.verify();
    fixture.destroy();
  });

  it('muestra el esqueleto y carga título, sede y papel', () => {
    expect(elemento().querySelector('pn-esqueleto')).not.toBeNull();
    expect(fixture.componentInstance.cargando).toBeTrue();
    cargar();
    expect(elemento().querySelector('h1')?.textContent).toContain('Infantil');
    expect(elemento().textContent).toContain('Umbrete');
    expect(elemento().textContent).toContain('Titular');
  });

  it('con fotoId pinta la foto sin iniciales; sin fotoId quedan las iniciales; si falla, vuelven', () => {
    cargar([{ ...alumnos[0], fotoId: 55 }, alumnos[1]]);
    const filas = elemento().querySelectorAll('.grupo-profesor__fila');
    const img = filas[0].querySelector<HTMLImageElement>('.grupo-profesor__avatar img')!;
    expect(img.getAttribute('src')).toMatch(/\/alumnos\/21\/imagen\?w=120&v=55$/);
    expect(img.getAttribute('alt')).toBe('');
    expect(filas[0].querySelector('.grupo-profesor__avatar')?.textContent?.trim()).toBe('');
    expect(filas[1].querySelector('.grupo-profesor__avatar img')).toBeNull();
    expect(filas[1].querySelector('.grupo-profesor__avatar')?.textContent?.trim()).toBe('HM');
    img.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(filas[0].querySelector('.grupo-profesor__avatar img')).toBeNull();
    expect(filas[0].querySelector('.grupo-profesor__avatar')?.textContent?.trim()).toBe('LR');
  });

  it('migas «Mis grupos /» con enlace en vez de «Volver»', () => {
    cargar();
    const miga = elemento().querySelector('nav.grupo-profesor__migas a')!;
    expect(miga.textContent?.trim()).toBe('Mis grupos');
    expect(miga.getAttribute('href')).toBe('/mis-grupos');
    expect(elemento().textContent).not.toContain('Volver');
  });

  it('la fila lleva el nombre como enlace, el grado formateado con su color, sin pastilla «Apto» ni chevron', () => {
    cargar([{ id: 21, nombre: 'Lucía', apellidos: 'Romero', deportes: [
      { deporte: 'TAEKWONDO', deporteNombre: 'Taekwondo', grado: { codigo: 'BLANCO_AMARILLO', nombre: 'BLANCO-AMARILLO' }, fechaGrado: null, apto: true, delGrupo: true },
    ] }]);
    const fila = elemento().querySelector('.grupo-profesor__fila')!;
    expect(fila.querySelector('a.grupo-profesor__alumno')?.textContent?.trim()).toBe('Lucía Romero');
    expect(fila.textContent).not.toContain('BLANCO-AMARILLO');
    expect(fila.querySelector('pn-cinturon.grupo-profesor__cinto svg [data-franja]')).not.toBeNull();
    expect(fila.querySelector('.grupo-profesor__apto')).toBeNull();
    // Los únicos SVG son el cinturón y las dos marcas de requisitos: no hay chevron.
    expect(fila.querySelectorAll('svg:not([data-tamano])').length).toBe(2);
    expect(fila.querySelectorAll('pn-requisitos-grado svg').length).toBe(2);
    expect(fila.querySelector('.grupo-profesor__avatar')?.textContent?.trim()).toBe('LR');
  });

  describe('aviso de pago por alumno (boceto-mis-grupos-pago.html)', () => {
    const conPagos = (pagosVencidos: AlumnoDeGrupo['pagosVencidos']): AlumnoDeGrupo => ({ ...alumnos[0], pagosVencidos });
    const pagos = () => Array.from(elemento().querySelectorAll<HTMLElement>('pn-pago-alumno'));

    it('quien debe algo lo lleva una sola vez, entre el nombre y las disciplinas', () => {
      for (const [vencidos, esperado] of [
        [['MENSUALIDAD'], 'Mensualidad sin pagar'], [['EXAMEN'], 'Examen sin pagar'],
        [['MENSUALIDAD', 'EXAMEN'], 'Mensualidad y examen sin pagar'],
      ] as [AlumnoDeGrupo['pagosVencidos'], string][]) {
        if (esperado !== 'Mensualidad sin pagar') fixture.componentInstance.cargar();
        cargar([conPagos(vencidos), alumnos[1]]);
        expect(pagos().map((p) => p.textContent!.trim())).toEqual([esperado]);
        const pago = pagos()[0];
        expect(pago.previousElementSibling!.classList).toContain('grupo-profesor__alumno');
        expect(pago.nextElementSibling!.classList).toContain('grupo-profesor__deporte');
        expect(pago.parentElement!.querySelectorAll('.grupo-profesor__deporte').length).toBe(2);
        expect(getComputedStyle(pago.querySelector('svg')!).width).toBe('12px');
      }
    });

    it('al día, sin saberlo o con un API anterior, nada', () => {
      cargar([conPagos([]), { ...alumnos[1], pagosVencidos: null }, { ...alumnos[1], id: 23 }]);
      expect(pagos()).toEqual([]);
      expect(elemento().textContent).not.toContain('Pago al día');
    });

    it('los pagos releídos en la ficha ponen al día la fila de ese alumno, sin tocar nada más', () => {
      cargar([conPagos([]), { ...alumnos[1], pagosVencidos: ['MENSUALIDAD'] }]);
      const antes = fixture.componentInstance.alumnos;
      fixture.componentInstance.alCambiarPagos({ alumnoId: 21, pagosVencidos: ['EXAMEN'] });
      fixture.detectChanges();
      expect(pagos().map((p) => p.textContent!.trim())).toEqual(['Examen sin pagar', 'Mensualidad sin pagar']);
      expect(fixture.componentInstance.alumnos).toEqual([{ ...antes[0], pagosVencidos: ['EXAMEN'] }, antes[1]]);
      fixture.componentInstance.alCambiarPagos({ alumnoId: 21, pagosVencidos: null });
      fixture.componentInstance.alCambiarPagos({ alumnoId: 22, pagosVencidos: [] });
      fixture.componentInstance.alCambiarPagos({ alumnoId: 99, pagosVencidos: ['EXAMEN'] });
      fixture.detectChanges();
      expect(fixture.componentInstance.alumnos.map((a) => a.pagosVencidos)).toEqual([null, []]);
      expect(pagos()).toEqual([]);
    });

    it('la relectura de la lista tras la fecha de grado no toca los pagos: puede ser anterior a la de la ficha', () => {
      cargar([conPagos([]), alumnos[1]]);
      fixture.componentInstance.alCambiarFechaGrado({ alumnoId: 21, deporte: 'TAEKWONDO', apto: true });
      fixture.componentInstance.alCambiarPagos({ alumnoId: 21, pagosVencidos: ['EXAMEN'] });
      http.expectOne(`${api}/grupos/7/alumnos`).flush([conPagos([]), alumnos[1]]);
      fixture.detectChanges();
      expect(pagos().map((p) => p.textContent!.trim())).toEqual(['Examen sin pagar']);
    });

    it('cambiar el apto o las rayas no pierde el pago', () => {
      cargar([conPagos(['EXAMEN']), alumnos[1]]);
      fixture.componentInstance.alCambiarApto({ alumnoId: 21, deporte: 'TAEKWONDO', apto: false });
      fixture.componentInstance.alCambiarRallas({ alumnoId: 21, deporte: 'TAEKWONDO', medias: 4 });
      fixture.detectChanges();
      expect(pagos().map((p) => p.textContent!.trim())).toEqual(['Examen sin pagar']);
    });
  });

  describe('«Tiempo» y «Apto» por disciplina (boceto-mis-grupos-tiempo-apto.html)', () => {
    type Deporte = AlumnoDeGrupo['deportes'][number];
    const deporte = (parcial: Partial<Deporte> = {}): Deporte => ({
      deporte: 'TAEKWONDO', deporteNombre: 'Taekwondo', grado: { codigo: 'VERDE', nombre: 'Verde' }, fechaGrado: null, apto: false,
      delGrupo: true, mediasRallas: 4, aplicaRallas: true, cumpleTiempo: false, ...parcial,
    });
    const alumno = (deportes: Deporte[], genero: string | null = null): AlumnoDeGrupo => ({ id: 31, nombre: 'Alba', apellidos: 'Vega', genero, deportes });
    const lineas = () => Array.from(elemento().querySelectorAll<HTMLElement>('pn-requisitos-grado'));
    /** «si Tiempo / no Apto»: la marca y el texto de cada requisito. */
    const leer = (linea: HTMLElement) => Array.from(linea.querySelectorAll<HTMLElement>('[data-req]'))
      .map(r => `${/marca--(\w+)/.exec(r.querySelector('svg')!.getAttribute('class')!)![1]} ${r.textContent!.trim()}`).join(' / ');
    const oculto = (linea: HTMLElement) => linea.querySelector('.oculto')!.textContent!.trim();
    const peso = () => getComputedStyle(elemento().querySelector('.grupo-profesor__deporte')!).fontWeight;

    it('los dos cumplidos: dos marcas llenas, «Apta» y disciplina y grado en peso 600', () => {
      cargar([alumno([deporte({ cumpleTiempo: true, apto: true, mediasRallas: 10 })], 'FEMENINO')]);
      expect(leer(lineas()[0])).toBe('si Tiempo / si Apta');
      expect(oculto(lineas()[0])).toBe('Para pasar de grado: tiempo cumplido; apta para examen.');
      expect(peso()).toBe('600');
      expect(elemento().querySelector('pn-distintivo-examen')).toBeNull();
    });

    it('solo tiempo o solo apto: el otro, hueco, y peso normal', () => {
      cargar([alumno([deporte({ cumpleTiempo: true }), deporte({ deporte: 'KICKBOXING', deporteNombre: 'Kickboxing', apto: true })])]);
      expect(lineas().map(leer)).toEqual(['si Tiempo / no Apto', 'no Tiempo / si Apto']);
      expect(peso()).toBe('400');
    });

    it('todas las rayas sin apto: «Listo» o «Lista», sin el distintivo «para examen»', () => {
      cargar([
        alumno([deporte({ cumpleTiempo: true, mediasRallas: 10 })]),
        { ...alumno([deporte({ mediasRallas: 10 })], 'FEMENINO'), id: 32 },
      ]);
      expect(lineas().map(leer)).toEqual(['si Tiempo / lista Listo', 'no Tiempo / lista Lista']);
      expect(oculto(lineas()[1])).toBe('Para pasar de grado: tiempo sin cumplir; lista para examen, sin apto.');
      expect(elemento().querySelector('pn-distintivo-examen')).toBeNull();
    });

    it('sin nada cumplido, o con un API que no manda el tiempo, no hay línea', () => {
      cargar([alumno([deporte(), deporte({ deporte: 'KICKBOXING', cumpleTiempo: undefined })])]);
      expect(lineas().length).toBe(0);
    });

    it('cada disciplina lleva su línea justo debajo de su grado', () => {
      cargar([alumno([
        deporte({ cumpleTiempo: true, apto: true }),
        deporte({ deporte: 'KICKBOXING', deporteNombre: 'Kickboxing', cumpleTiempo: true }),
      ], 'FEMENINO')]);
      const hijos = Array.from(elemento().querySelector('.grupo-profesor__identidad')!.children).slice(1);
      expect(hijos.map(h => h.tagName)).toEqual(['SPAN', 'PN-REQUISITOS-GRADO', 'SPAN', 'PN-REQUISITOS-GRADO']);
      expect(lineas().map(leer)).toEqual(['si Tiempo / si Apta', 'si Tiempo / no Apta']);
    });

    it('sin grado no hay línea; si es apto, se dice tras «Sin grado»', () => {
      cargar([
        alumno([deporte({ grado: null, mediasRallas: null, aplicaRallas: false, apto: true })], 'FEMENINO'),
        { ...alumno([deporte({ grado: null, mediasRallas: null, aplicaRallas: false })]), id: 32 },
      ]);
      expect(lineas().length).toBe(0);
      const textos = Array.from(elemento().querySelectorAll('.grupo-profesor__deporte')).map(d => d.textContent!.replace(/\s+/g, ' ').trim());
      expect(textos).toEqual(['Taekwondo · Sin grado · Apta', 'Taekwondo · Sin grado']);
    });
  });

  it('rayas (solo lectura): el cinturón con sus rayas, el texto oculto y «Listo» con las 5; sin grado, punta vacía', () => {
    cargar([
      { id: 21, nombre: 'Lucía', apellidos: 'Romero', deportes: [
        { deporte: 'TAEKWONDO', deporteNombre: 'Taekwondo', grado: { codigo: 'VERDE', nombre: 'Verde' }, fechaGrado: null, apto: false, delGrupo: true, mediasRallas: 10, aplicaRallas: true },
      ] },
      { id: 22, nombre: 'Carla', apellidos: 'Núñez', deportes: [
        { deporte: 'TAEKWONDO', deporteNombre: 'Taekwondo', grado: { codigo: 'AMARILLO', nombre: 'Amarillo' }, fechaGrado: null, apto: false, delGrupo: true, mediasRallas: 5, aplicaRallas: true },
      ] },
      { id: 23, nombre: 'Raúl', apellidos: 'Medina', deportes: [
        { deporte: 'TAEKWONDO', deporteNombre: 'Taekwondo', grado: { codigo: 'NEGRO_1_DAN', nombre: 'Negro 1º DAN' }, fechaGrado: null, apto: false, delGrupo: true, mediasRallas: null, aplicaRallas: false },
      ] },
      { id: 24, nombre: 'Nora', apellidos: 'Esteban', deportes: [
        { deporte: 'TAEKWONDO', deporteNombre: 'Taekwondo', grado: null, fechaGrado: null, apto: false, delGrupo: true, mediasRallas: null, aplicaRallas: false },
      ] },
    ]);
    const filas = Array.from(elemento().querySelectorAll('.grupo-profesor__fila'));
    const rallas = (i: number) => filas[i].querySelectorAll('pn-cinturon [data-ralla]').length;
    expect(rallas(0)).toBe(5);
    expect(filas[0].querySelector('[data-req="examen"]')?.textContent?.trim()).toBe('Listo');
    expect(rallas(1)).toBe(3);
    expect(filas[1].querySelector('.grupo-profesor__deporte')?.textContent).toContain(', 2 y media de 5 rayas');
    expect(filas[1].querySelector('pn-requisitos-grado')).toBeNull();
    expect(rallas(2)).toBe(0);
    expect(filas[2].querySelector('.grupo-profesor__deporte')?.textContent).not.toContain('rallas');
    expect(filas[3].querySelector('pn-cinturon rect[stroke-dasharray]')).not.toBeNull();
    // Solo lectura: ninguna punta es un botón.
    expect(elemento().querySelector('button pn-cinturon')).toBeNull();
  });

  it('muestra error y permite reintentar las mismas lecturas', () => {
    http.expectOne(`${api}/grupos`).flush([]);
    http.expectOne(`${api}/grupos/7/alumnos`).flush({}, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(elemento().textContent).toContain('No se ha podido cargar el grupo.');
    elemento().querySelector<HTMLButtonElement>('pn-bloque-error button')!.click();
    cargar();
    expect(elemento().querySelector('pn-bloque-error')).toBeNull();
  });

  it('muestra el vacío sin alumnos activos', () => {
    cargar([]);
    expect(elemento().textContent).toContain('Este grupo no tiene alumnos activos.');
    expect(elemento().querySelector('pn-mascota')).toBeNull();
  });

  it('cuenta alumnos aptos una sola vez aunque tengan dos deportes aptos y filtra', () => {
    cargar();
    const aptos = elemento().querySelector<HTMLButtonElement>('[data-filtro="aptos"]')!;
    expect(aptos.textContent?.replace(/\s+/g, ' ').trim()).toBe('Aptos 1');
    aptos.click();
    fixture.detectChanges();
    expect(elemento().querySelectorAll('.grupo-profesor__alumno').length).toBe(1);
    expect(aptos.getAttribute('aria-checked')).toBe('true');
    expect(elemento().textContent).toContain('Lucía Romero');
    expect(elemento().textContent).not.toContain('Hugo Martín');
    expect(elemento().textContent).toContain('Taekwondo · Amarillo');
    expect(elemento().textContent).toContain('Kickboxing · Sin grado');
  });

  it('permite cambiar de filtro con el teclado y devuelve el foco al segmento', () => {
    cargar();
    elemento().querySelector('[role="radiogroup"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.filtro).toBe('aptos');
    expect(elemento().querySelector('[data-filtro="aptos"]')?.getAttribute('tabindex')).toBe('0');
  });

  it('muestra el vacío propio del filtro aptos', () => {
    cargar([alumnos[1]]);
    elemento().querySelector<HTMLButtonElement>('[data-filtro="aptos"]')!.click();
    fixture.detectChanges();
    expect(elemento().textContent).toContain('Ningún alumno de este grupo está apto para examen.');
  });

  it('en pantalla estrecha (<1024) enlaza al alumno con el grupo y navega a su pantalla propia', () => {
    cargar();
    spyOn(fixture.componentInstance, 'esEscritorio').and.returnValue(false);
    const navegar = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const enlace = elemento().querySelector<HTMLAnchorElement>('.grupo-profesor__alumno')!;
    expect(enlace.getAttribute('href')).toBe('/mis-grupos/alumnos/21?grupo=7');
    enlace.click();
    expect(navegar).toHaveBeenCalledOnceWith(['/mis-grupos/alumnos', 21], { queryParams: { grupo: 7 } });
    expect(elemento().querySelector('app-navegacion-profesor')).toBeNull();
  });

  describe('ficha del alumno en escritorio (≥1024)', () => {
    const ficha = { id: 21, nombre: 'Lucía', apellidos: 'Romero', edad: 9, grupos: [], contacto: [], deportes: [] };

    // El panel es hoja inferior bajo 768 px: el test no puede depender del tamaño de la ventana de Chrome Headless.
    beforeEach(() => {
      spyOn(window, 'matchMedia').and.callFake((consulta: string) => ({
        matches: consulta !== CONSULTA_HOJA,
        media: consulta,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList);
    });

    it('pulsar un alumno lo refleja en la URL (?alumno=) sin abandonar el grupo', () => {
      cargar();
      spyOn(fixture.componentInstance, 'esEscritorio').and.returnValue(true);
      const navegar = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      elemento().querySelector<HTMLAnchorElement>('.grupo-profesor__alumno')!.click();
      expect(navegar).toHaveBeenCalledOnceWith([], jasmine.objectContaining({ queryParams: { alumno: 21 }, queryParamsHandling: 'merge' }));
    });

    it('con ?alumno= abre el panel lateral de 420 px con su ficha y la lista sigue en pantalla', () => {
      cargar();
      spyOn(fixture.componentInstance, 'esEscritorio').and.returnValue(true);
      consulta.next(convertToParamMap({ alumno: '21' }));
      fixture.detectChanges();
      const panel = elemento().querySelector<HTMLElement>('pn-panel-lateral');
      expect(panel).not.toBeNull();
      expect(panel!.querySelector<HTMLElement>('dialog')!.style.width).toBe('420px');
      expect(panel!.querySelector('.pn-panel__titulo')?.textContent).toContain('Lucía Romero');
      http.expectOne(`${api}/alumnos/21`).flush(ficha);
      fixture.detectChanges();
      expect(panel!.querySelector('pn-ficha-profesor')).not.toBeNull();
      expect(elemento().querySelectorAll('.grupo-profesor__alumno').length).toBe(2);
    });

    it('cambiar «Apto» en la ficha actualiza la línea de la fila y el contador «Aptos»', () => {
      cargar([alumnos[0], { ...alumnos[1], deportes: [{ ...alumnos[1].deportes[0], grado: { codigo: 'VERDE', nombre: 'Verde' }, cumpleTiempo: true }] }]);
      spyOn(fixture.componentInstance, 'esEscritorio').and.returnValue(true);
      consulta.next(convertToParamMap({ alumno: '22' }));
      fixture.detectChanges();
      http.expectOne(`${api}/alumnos/22`).flush({ ...ficha, id: 22 });
      fixture.detectChanges();
      const aptos = () => elemento().querySelector('[data-filtro="aptos"]')!.textContent!.replace(/\s+/g, ' ').trim();
      const examen = () => elemento().querySelectorAll('.grupo-profesor__fila')[1].querySelector('[data-req="examen"]')!.classList;
      expect(aptos()).toBe('Aptos 1');
      expect(examen()).toContain('req--no');
      const anterior = fixture.componentInstance.alumnos;
      fixture.debugElement.query(By.directive(FichaProfesorPanelComponent)).componentInstance
        .aptoCambiado.emit({ alumnoId: 22, deporte: 'TAEKWONDO', apto: true });
      fixture.detectChanges();
      expect(aptos()).toBe('Aptos 2');
      expect(examen()).toContain('req--si');
      expect(elemento().querySelectorAll('.grupo-profesor__fila')[1].querySelector('[data-req="tiempo"]')!.classList).toContain('req--si');
      expect(elemento().querySelectorAll('.grupo-profesor__deporte--completo').length).toBe(1);
      expect(fixture.componentInstance.alumnos).not.toBe(anterior);
      expect(anterior[1].deportes[0].apto).toBeFalse();
    });

    it('las rayas dadas en la ficha (decisión 514) ponen al día el cinturón y la línea de requisitos de la fila', () => {
      const conRallas: AlumnoDeGrupo[] = [alumnos[0], { id: 22, nombre: 'Hugo', apellidos: 'Martín', deportes: [
        { deporte: 'TAEKWONDO', deporteNombre: 'Taekwondo', grado: { codigo: 'AMARILLO', nombre: 'Amarillo' }, fechaGrado: null, apto: false, delGrupo: true, mediasRallas: 9, aplicaRallas: true },
      ] }];
      cargar(conRallas);
      spyOn(fixture.componentInstance, 'esEscritorio').and.returnValue(true);
      consulta.next(convertToParamMap({ alumno: '22' }));
      fixture.detectChanges();
      http.expectOne(`${api}/alumnos/22`).flush({ ...ficha, id: 22 });
      fixture.detectChanges();
      const fila = () => elemento().querySelectorAll<HTMLElement>('.grupo-profesor__fila')[1];
      const examen = () => fila().querySelector('[data-req="examen"]');
      const aptos = () => elemento().querySelector('[data-filtro="aptos"]')!.textContent!.replace(/\s+/g, ' ').trim();
      const fichaHija = fixture.debugElement.query(By.directive(FichaProfesorPanelComponent)).componentInstance as FichaProfesorPanelComponent;
      expect(fila().querySelector('pn-requisitos-grado')).toBeNull();
      expect(fila().querySelectorAll('pn-cinturon [data-ralla]').length).toBe(5);

      fichaHija.rallasCambiadas.emit({ alumnoId: 22, deporte: 'TAEKWONDO', medias: 10, apto: false });
      fixture.detectChanges();
      expect(examen()?.textContent?.trim()).toBe('Listo');
      expect(aptos()).toBe('Aptos 1');

      fichaHija.rallasCambiadas.emit({ alumnoId: 22, deporte: 'TAEKWONDO', medias: 0, apto: true });
      fixture.detectChanges();
      expect(fila().querySelectorAll('pn-cinturon [data-ralla]').length).toBe(0);
      expect(examen()?.textContent?.trim()).toBe('Apto');
      expect(examen()?.classList).toContain('req--si');
      expect(aptos()).toBe('Aptos 2');
    });

    it('una fecha de grado guardada en la ficha: el apto al momento y el tiempo de la API, sin pisar lo demás', () => {
      const conGrado = (cumpleTiempo: boolean, apto: boolean, mediasRallas: number): AlumnoDeGrupo[] => [alumnos[0], { ...alumnos[1], deportes: [
        { ...alumnos[1].deportes[0], grado: { codigo: 'VERDE', nombre: 'Verde' }, aplicaRallas: true, mediasRallas, apto, cumpleTiempo },
      ] }];
      cargar(conGrado(false, false, 10));
      spyOn(fixture.componentInstance, 'esEscritorio').and.returnValue(true);
      consulta.next(convertToParamMap({ alumno: '22' }));
      fixture.detectChanges();
      http.expectOne(`${api}/alumnos/22`).flush({ ...ficha, id: 22 });
      fixture.detectChanges();
      const req = (cual: string) => elemento().querySelectorAll('.grupo-profesor__fila')[1].querySelector(`[data-req="${cual}"]`)!.classList;
      const fichaHija = fixture.debugElement.query(By.directive(FichaProfesorPanelComponent)).componentInstance as FichaProfesorPanelComponent;

      fichaHija.fechaGradoCambiada.emit({ alumnoId: 22, deporte: 'TAEKWONDO', apto: true });
      fixture.detectChanges();
      expect(req('examen')).toContain('req--si');
      expect(req('tiempo')).toContain('req--no');
      expect(elemento().querySelector('pn-esqueleto[etiqueta="Cargando el grupo…"]')).toBeNull();

      // Lo que cambie mientras llega la lectura no se pierde: de ella solo se toma el tiempo.
      fichaHija.rallasCambiadas.emit({ alumnoId: 22, deporte: 'TAEKWONDO', medias: 6 });
      http.expectOne(`${api}/grupos/7/alumnos`).flush(conGrado(true, false, 10));
      fixture.detectChanges();
      expect(req('tiempo')).toContain('req--si');
      expect(req('examen')).toContain('req--si');
      expect(fixture.componentInstance.alumnos[1].deportes[0].mediasRallas).toBe(6);
      expect(elemento().querySelector('pn-panel-lateral')).not.toBeNull();

      // Si la lectura falla, la lista sigue en pantalla.
      fichaHija.fechaGradoCambiada.emit({ alumnoId: 22, deporte: 'TAEKWONDO', apto: true });
      http.expectOne(`${api}/grupos/7/alumnos`).flush({}, { status: 500, statusText: 'Error' });
      fixture.detectChanges();
      expect(req('tiempo')).toContain('req--si');
      expect(elemento().querySelector('pn-bloque-error')).toBeNull();
    });

    describe('el pago de la fila sigue al de la ficha', () => {
      const deporteFicha: DeporteDelAlumno = {
        deporte: 'TAEKWONDO', deporteNombre: 'Taekwondo', grado: { codigo: 'AMARILLO', nombre: 'Amarillo' }, fechaGrado: '2026-03-12', apto: true,
        deMisGrupos: true, admitePases: true, siguienteGrado: { codigo: 'NARANJA', nombre: 'Naranja' }, pideRojoBordado: false, mediasRallas: 10, aplicaRallas: true,
      };
      const conPago = (pagosVencidos: AlumnoDeGrupo['pagosVencidos']) => ({
        ...ficha, grupos: [{ id: 7, nombre: 'Infantil', sede: null, deporte: 'TAEKWONDO', puedeCambiarRallas: true }], deportes: [deporteFicha], pagosVencidos,
      });
      const fila = () => elemento().querySelector('.grupo-profesor__fila pn-pago-alumno')?.textContent?.trim() ?? null;

      function abrirFicha(pagosVencidos: AlumnoDeGrupo['pagosVencidos']): FichaProfesorPanelComponent {
        cargar([{ ...alumnos[0], pagosVencidos }, alumnos[1]]);
        spyOn(fixture.componentInstance, 'esEscritorio').and.returnValue(true);
        consulta.next(convertToParamMap({ alumno: '21' }));
        fixture.detectChanges();
        http.expectOne(`${api}/alumnos/21`).flush(conPago(pagosVencidos));
        fixture.detectChanges();
        return fixture.debugElement.query(By.directive(FichaProfesorPanelComponent)).componentInstance;
      }

      it('al proponer un pase', async () => {
        const hija = abrirFicha([]);
        expect(fila()).toBeNull();
        spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.callFake((async (o: OpcionesConfirmacion) => {
          const creado = o.comprobar!({ 'tipo-pase': 'examen' });
          http.expectOne((r) => r.method === 'POST').flush({ deporte: deporteFicha, cargo: { id: 9, concepto: 'Pase', importe: 30 } });
          await creado;
          return { confirmado: true, valor: null };
        }) as never);
        await hija.proponerPase(hija.ficha!.deportes[0]);
        http.expectOne(`${api}/alumnos/21`).flush(conPago(['EXAMEN']));
        fixture.detectChanges();
        expect(fila()).toBe('Examen sin pagar');
        expect(hija.ficha!.pagosVencidos).toEqual(['EXAMEN']);
      });

      it('al quitar rayas borrando el pase; si la relectura falla, se queda como estaba', async () => {
        const hija = abrirFicha(['EXAMEN']);
        const pase = { id: 55, concepto: 'Pase', importe: 30 };
        spyOn(TestBed.inject(ConfirmacionService), 'confirmar').and.resolveTo({
          confirmado: true, valor: null,
          respuesta: { alumnoId: 21, deporte: 'TAEKWONDO', mediasRallas: 8, aptoParaExamen: false, pasesBorrados: [pase] },
        } as never);
        const quitar = async () => {
          hija.hojaRallas = 'TAEKWONDO';
          hija.darPaso(-2);
          http.expectOne((r) => r.url.endsWith('/al-quitar')).flush({
            alumnoId: 21, deporte: 'TAEKWONDO', mediasRallas: 10, aptoParaExamen: true, pases: [pase], convocatorias: [],
          });
          await fixture.whenStable();
          return http.expectOne(`${api}/alumnos/21`);
        };
        (await quitar()).flush({}, { status: 500, statusText: 'Error' });
        fixture.detectChanges();
        expect(fila()).toBe('Examen sin pagar');
        expect(elemento().querySelector('pn-bloque-error')).toBeNull();

        hija.ficha = { ...hija.ficha!, deportes: [deporteFicha] };
        (await quitar()).flush(conPago([]));
        fixture.detectChanges();
        expect(fila()).toBeNull();
        expect(fixture.componentInstance.alumnos[0].deportes[0].mediasRallas).withContext('las rayas, las del paso').toBe(8);
      });

      it('al cambiar la fecha de grado, ficha y fila quedan con el mismo dato', () => {
        const hija = abrirFicha([]);
        hija.edicionDe(hija.ficha!.deportes[0]).valor = '2026-01-10';
        hija.guardarFecha(hija.ficha!.deportes[0]);
        http.expectOne((r) => r.method !== 'GET').flush({ ...deporteFicha, fechaGrado: '2026-01-10' });
        http.expectOne(`${api}/grupos/7/alumnos`).flush([{ ...alumnos[0], pagosVencidos: [] }, alumnos[1]]);
        http.expectOne(`${api}/alumnos/21`).flush(conPago(['MENSUALIDAD']));
        fixture.detectChanges();
        expect(fila()).toBe('Mensualidad sin pagar');
        expect(hija.ficha!.pagosVencidos).toEqual(['MENSUALIDAD']);
        expect(hija.ficha!.deportes[0].fechaGrado).toBe('2026-01-10');
      });
    });

    it('el panel no es modal: sin velo, la lista sigue activa, la fila abierta queda marcada y el contenido se estrecha', () => {
      cargar();
      spyOn(fixture.componentInstance, 'esEscritorio').and.returnValue(true);
      consulta.next(convertToParamMap({ alumno: '21' }));
      fixture.detectChanges();
      http.expectOne(`${api}/alumnos/21`).flush(ficha);
      fixture.detectChanges();
      const dialogo = elemento().querySelector<HTMLDialogElement>('pn-panel-lateral dialog')!;
      expect(dialogo.open).toBeTrue();
      expect(dialogo.matches(':modal')).toBeFalse();
      expect(dialogo.classList).toContain('pn-panel--sin-velo');
      const filas = elemento().querySelectorAll('.grupo-profesor__fila');
      expect(filas[0].classList).toContain('grupo-profesor__fila--abierta');
      expect(filas[1].classList).not.toContain('grupo-profesor__fila--abierta');
      expect(elemento().querySelector('.grupo-profesor--con-panel')).not.toBeNull();
      // La lista no queda inerte: se puede enfocar y pulsar otro alumno.
      expect(elemento().querySelector('.grupo-profesor__lista')!.closest('[inert]')).toBeNull();
    });

    it('cambiar de alumno con el panel abierto actualiza la ficha y el título sin cerrar el panel', () => {
      cargar();
      spyOn(fixture.componentInstance, 'esEscritorio').and.returnValue(true);
      consulta.next(convertToParamMap({ alumno: '21' }));
      fixture.detectChanges();
      http.expectOne(`${api}/alumnos/21`).flush(ficha);
      const panel = elemento().querySelector('pn-panel-lateral');
      consulta.next(convertToParamMap({ alumno: '22' }));
      fixture.detectChanges();
      expect(elemento().querySelector('pn-panel-lateral')).toBe(panel);
      expect(panel!.querySelector('.pn-panel__titulo')?.textContent).toContain('Hugo Martín');
      http.expectOne(`${api}/alumnos/22`).flush({ ...ficha, id: 22, nombre: 'Hugo', apellidos: 'Martín' });
    });

    it('Esc cierra el panel aunque el foco esté en la lista, y cerrar devuelve el foco a la fila abierta', fakeAsync(() => {
      cargar();
      spyOn(fixture.componentInstance, 'esEscritorio').and.returnValue(true);
      consulta.next(convertToParamMap({ alumno: '22' }));
      fixture.detectChanges();
      http.expectOne(`${api}/alumnos/22`).flush({ ...ficha, id: 22 });
      const navegar = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      elemento().querySelector<HTMLElement>('.grupo-profesor__lista')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(navegar).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { alumno: null } }));
      consulta.next(convertToParamMap({}));
      fixture.detectChanges();
      tick();
      expect(elemento().querySelector('pn-panel-lateral')).toBeNull();
      expect(document.activeElement).toBe(elemento().querySelector('[data-alumno="22"]'));
    }));

    it('con la hoja de rayas abierta, Esc cierra solo la hoja y el foco vuelve a la punta; otro Esc cierra el panel', () => {
      cargar();
      spyOn(fixture.componentInstance, 'esEscritorio').and.returnValue(true);
      consulta.next(convertToParamMap({ alumno: '22' }));
      fixture.detectChanges();
      http.expectOne(`${api}/alumnos/22`).flush({
        ...ficha, id: 22, nombre: 'Hugo', apellidos: 'Martín',
        grupos: [{ id: 7, nombre: 'Infantil', sede: null, deporte: 'TAEKWONDO', puedeCambiarRallas: true }],
        deportes: [{
          deporte: 'TAEKWONDO', deporteNombre: 'Taekwondo', grado: { codigo: 'AMARILLO', nombre: 'Amarillo' }, fechaGrado: null,
          apto: false, deMisGrupos: true, admitePases: false, siguienteGrado: null, pideRojoBordado: false, mediasRallas: 4, aplicaRallas: true,
        }],
      });
      fixture.detectChanges();
      const navegar = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const punta = () => elemento().querySelector<HTMLButtonElement>('pn-panel-lateral button.ficha__punta');
      punta()!.focus();
      punta()!.click();
      fixture.detectChanges();
      const hoja = () => document.querySelector<HTMLDialogElement>('dialog[data-dialogo="rallas"]');
      expect(hoja()).not.toBeNull();

      hoja()!.querySelector<HTMLElement>('[data-paso="1"]')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      fixture.detectChanges();
      expect(hoja()).toBeNull();
      expect(navegar).not.toHaveBeenCalled();
      expect(elemento().querySelector('pn-panel-lateral')).not.toBeNull();
      expect(document.activeElement).toBe(punta());

      punta()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      expect(navegar).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { alumno: null } }));
    });

    it('cerrar quita ?alumno= de la URL', () => {
      cargar();
      spyOn(fixture.componentInstance, 'esEscritorio').and.returnValue(true);
      consulta.next(convertToParamMap({ alumno: '21' }));
      fixture.detectChanges();
      http.expectOne(`${api}/alumnos/21`).flush(ficha);
      const navegar = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      elemento().querySelector<HTMLButtonElement>('.pn-panel__cerrar')!.click();
      expect(navegar).toHaveBeenCalledOnceWith([], jasmine.objectContaining({ queryParams: { alumno: null }, queryParamsHandling: 'merge' }));
    });

    it('bajo 1024 px ?alumno= no abre el panel', () => {
      cargar();
      spyOn(fixture.componentInstance, 'esEscritorio').and.returnValue(false);
      consulta.next(convertToParamMap({ alumno: '21' }));
      fixture.detectChanges();
      expect(elemento().querySelector('pn-panel-lateral')).toBeNull();
    });

    it('un ?alumno= que no es de este grupo se ignora', () => {
      cargar();
      spyOn(fixture.componentInstance, 'esEscritorio').and.returnValue(true);
      consulta.next(convertToParamMap({ alumno: '999' }));
      fixture.detectChanges();
      expect(elemento().querySelector('pn-panel-lateral')).toBeNull();
    });
  });

  it('recarga al cambiar el grupo sin conservar alumnos ni filtro anteriores', () => {
    cargar();
    fixture.componentInstance.filtro = 'aptos';
    parametros.next(convertToParamMap({ grupoId: '8' }));
    expect(fixture.componentInstance.alumnos).toEqual([]);
    cargar([], 8);
    expect(fixture.componentInstance.filtro).toBe('todos');
  });

  it('pide el PDF del mes elegido y conserva documento y foco para el visor', fakeAsync(() => {
    cargar();
    fixture.componentInstance.mes = fixture.componentInstance.meses[1].valor;
    const mes = fixture.componentInstance.meses[1];
    const boton = elemento().querySelector<HTMLButtonElement>('.grupo-profesor__boton')!;
    boton.click();
    const peticion = http.expectOne(r => r.url === `${api}/grupos/7/asistencia`);
    expect(peticion.request.params.get('year')).toBe(String(mes.year));
    expect(peticion.request.params.get('month')).toBe(String(mes.month));
    expect(peticion.request.params.get('marcada')).toBe('true');
    peticion.flush(new Blob(['pdf'], { type: 'application/pdf' }), { headers: { 'Content-Disposition': 'attachment; filename="lista.pdf"' } });
    tick();
    expect(fixture.componentInstance.documentos[0].nombreArchivo).toBe('lista.pdf');
    expect(fixture.componentInstance.focoRetorno).toBe(boton);
    fixture.componentInstance.cerrarVisor();
    expect(fixture.componentInstance.documentos).toEqual([]);
  }));

  it('presenta un error recuperable si falla la hoja de asistencia', fakeAsync(() => {
    cargar();
    elemento().querySelector<HTMLButtonElement>('.grupo-profesor__boton')!.click();
    http.expectOne(r => r.url === `${api}/grupos/7/asistencia`).flush(null, { status: 500, statusText: 'Error' });
    tick();
    fixture.detectChanges();
    expect(elemento().textContent).toContain('No se ha podido descargar la hoja de asistencia.');
    expect(fixture.componentInstance.descargando).toBeFalse();
  }));

  describe('interruptor «Marcar lo ya pasado»', () => {
    const interruptor = () => elemento().querySelector<HTMLButtonElement>('.grupo-profesor__asistencia .grupo-profesor__interruptor')!;
    const botonHoja = () => elemento().querySelector<HTMLButtonElement>('.grupo-profesor__asistencia .grupo-profesor__boton')!;

    it('va entre el mes y «Hoja en PDF», encendido, y alterna aria-checked', () => {
      cargar();
      const hijos = Array.from(elemento().querySelector('.grupo-profesor__asistencia')!.children);
      expect(hijos.indexOf(interruptor())).toBe(1);
      expect(hijos.indexOf(botonHoja())).toBe(2);
      expect(interruptor().textContent).toContain('Marcar lo ya pasado');
      expect(interruptor().getAttribute('aria-checked')).toBe('true');
      interruptor().click();
      fixture.detectChanges();
      expect(interruptor().getAttribute('aria-checked')).toBe('false');
    });

    it('apagado, la hoja se pide sin marcada', () => {
      cargar();
      interruptor().click();
      botonHoja().click();
      const peticion = http.expectOne(r => r.url === `${api}/grupos/7/asistencia`);
      expect(peticion.request.params.has('marcada')).toBeFalse();
      peticion.flush(new Blob(['pdf']));
    });

    it('mientras descarga está deshabilitado y no cambia; el reintento tras error conserva lo elegido', fakeAsync(() => {
      cargar();
      interruptor().click();
      botonHoja().click();
      fixture.detectChanges();
      expect(interruptor().getAttribute('aria-disabled')).toBe('true');
      interruptor().click();
      expect(fixture.componentInstance.marcarAsistencia).toBeFalse();
      http.expectOne(r => r.url === `${api}/grupos/7/asistencia`).flush(null, { status: 500, statusText: 'Error' });
      tick();
      fixture.detectChanges();
      expect(interruptor().getAttribute('aria-disabled')).toBeNull();
      expect(interruptor().getAttribute('aria-checked')).toBe('false');
      fixture.componentInstance.descargarAsistencia();
      const reintento = http.expectOne(r => r.url === `${api}/grupos/7/asistencia`);
      expect(reintento.request.params.has('marcada')).toBeFalse();
      reintento.flush(new Blob(['pdf']));
      tick();
    }));
  });

  describe('tarjeta de hoy', () => {
    const clase = (cambios: Partial<ClaseAsistencia> = {}): ClaseAsistencia => ({
      turnoId: 9, fecha: '2026-10-28', horaInicio: '18:00', horaFin: '19:00', pasada: false, presentes: null, total: null, alumnos: 18, festivo: null, ...cambios,
    });
    const tarjeta = () => elemento().querySelector<HTMLElement>('section[aria-label^="Clase"]')!;

    function conClases(clases: Partial<ClasesDelGrupo>): void {
      cargar();
      http.expectOne(`${api}/grupos/7/clases`).flush({ hoy: [], recientes: [], proxima: null, ...clases });
      fixture.detectChanges();
    }

    it('esqueleto mientras carga, sin tumbar el resto', () => {
      cargar();
      expect(elemento().querySelector('pn-esqueleto')).not.toBeNull();
      expect(elemento().textContent).toContain('Lucía Romero');
    });

    it('sin pasar: título con el día, «Sin pasar lista» y botón principal con turno y fecha', () => {
      conClases({ hoy: [clase()] });
      expect(tarjeta().textContent).toContain('Hoy, miércoles · 18:00–19:00');
      expect(tarjeta().textContent).toContain('Sin pasar lista');
      const enlace = tarjeta().querySelector<HTMLAnchorElement>('a')!;
      expect(enlace.textContent?.trim()).toBe('Pasar lista');
      expect(enlace.getAttribute('href')).toBe('/mis-grupos/7/lista?turno=9&fecha=2026-10-28');
    });

    it('con lista: «12 de 18 presentes» y «Corregir lista»; pasada no significa lista', () => {
      conClases({ hoy: [clase({ presentes: 12, total: 18, pasada: true })] });
      expect(tarjeta().textContent).toContain('12 de 18 presentes');
      expect(tarjeta().querySelector('a')?.textContent?.trim()).toBe('Corregir lista');
    });

    it('una clase pasada sin lista sigue siendo «Pasar lista»', () => {
      conClases({ hoy: [clase({ pasada: true })] });
      expect(tarjeta().querySelector('a')?.textContent?.trim()).toBe('Pasar lista');
    });

    it('turno sin alumnos: lo dice y no hay botón', () => {
      conClases({ hoy: [clase({ alumnos: 0 })] });
      expect(tarjeta().textContent).toContain('Este turno no tiene alumnos asignados.');
      expect(tarjeta().querySelector('a, button')).toBeNull();
    });

    it('turno vaciado con lista guardada: muestra «12 de 18 presentes»', () => {
      conClases({ hoy: [clase({ alumnos: 0, presentes: 12, total: 18 })] });
      expect(tarjeta().textContent).toContain('12 de 18 presentes');
      expect(tarjeta().textContent).not.toContain('no tiene alumnos');
    });

    it('turno vaciado con lista guardada, con dos clases hoy: también la cuenta', () => {
      conClases({ hoy: [clase({ alumnos: 0, presentes: 5, total: 8 }), clase({ turnoId: 10, horaInicio: '19:00', horaFin: '20:00' })] });
      const filas = elemento().querySelectorAll('.grupo-profesor__hoy-fila');
      expect(filas[0].textContent).toContain('5 de 8 presentes');
    });

    it('dos clases hoy: una fila por clase con «Corregir» y «Pasar lista»', () => {
      conClases({ hoy: [clase({ presentes: 12, total: 18 }), clase({ turnoId: 10, horaInicio: '19:00', horaFin: '20:00' })] });
      const filas = elemento().querySelectorAll('.grupo-profesor__hoy-fila');
      expect(filas.length).toBe(2);
      expect(filas[0].textContent).toContain('18:00–19:00');
      expect(filas[0].textContent).toContain('12 de 18 presentes');
      expect(filas[0].querySelector('a')?.textContent?.trim()).toBe('Corregir');
      expect(filas[1].querySelector('a')?.textContent?.trim()).toBe('Pasar lista');
      expect(filas[1].querySelector('a')?.getAttribute('href')).toBe('/mis-grupos/7/lista?turno=10&fecha=2026-10-28');
    });

    const festivo = { id: 31, nombre: 'Feria de Estepa', tipo: 'DIA' as const, deUnDiaYUnaSede: true, fechaDesde: '2026-10-28', fechaHasta: '2026-10-28', sedes: 1 };

    it('clase festiva: «Festivo» con su icono, sin «Sin pasar lista» ni botón de pasar lista', () => {
      conClases({ hoy: [clase({ festivo })] });
      expect(tarjeta().textContent).toContain('Hoy, miércoles · 18:00–19:00');
      const estado = tarjeta().querySelector('.grupo-profesor__hoy-festivo')!;
      expect(estado.textContent?.trim()).toBe('Festivo');
      expect(estado.querySelector('svg')).not.toBeNull();
      expect(tarjeta().textContent).not.toContain('Sin pasar lista');
      expect(tarjeta().querySelector('a, button')).toBeNull();
    });

    it('dos clases hoy, una festiva: esa fila dice «Festivo» y no ofrece pasar lista', () => {
      conClases({ hoy: [clase({ festivo }), clase({ turnoId: 10, horaInicio: '19:00', horaFin: '20:00' })] });
      const filas = elemento().querySelectorAll('.grupo-profesor__hoy-fila');
      expect(filas[0].querySelector('.grupo-profesor__hoy-festivo')?.textContent?.trim()).toBe('Festivo');
      expect(filas[0].textContent).not.toContain('Sin pasar lista');
      expect(filas[0].querySelector('a')).toBeNull();
      expect(filas[1].querySelector('a')?.textContent?.trim()).toBe('Pasar lista');
    });

    it('sin clase hoy: próxima y «Pasar otra clase» si hay recientes', () => {
      conClases({ recientes: [clase({ fecha: '2026-10-26' })], proxima: { fecha: '2026-11-02', horaInicio: '18:00' } });
      expect(tarjeta().textContent).toContain('Hoy no hay clase');
      expect(tarjeta().textContent).toContain('Próxima: lunes 2 de noviembre, 18:00');
      const enlace = tarjeta().querySelector<HTMLAnchorElement>('a')!;
      expect(enlace.textContent?.trim()).toBe('Pasar otra clase');
      expect(enlace.getAttribute('href')).toBe('/mis-grupos/7/lista');
    });

    it('sin clase hoy, sin próxima y sin recientes: ni línea ni botón', () => {
      conClases({});
      expect(tarjeta().textContent).toContain('Hoy no hay clase');
      expect(tarjeta().textContent).not.toContain('Próxima');
      expect(tarjeta().querySelector('a, button')).toBeNull();
    });

    it('si falla, error compacto con reintentar y el resto sigue en pie', () => {
      cargar();
      http.expectOne(`${api}/grupos/7/clases`).flush({}, { status: 500, statusText: 'Error' });
      fixture.detectChanges();
      expect(tarjeta().textContent).toContain('No se ha podido cargar la clase de hoy.');
      expect(elemento().textContent).toContain('Lucía Romero');
      tarjeta().querySelector('button')!.click();
      http.expectOne(`${api}/grupos/7/clases`).flush({ hoy: [clase()], recientes: [], proxima: null });
      fixture.detectChanges();
      expect(tarjeta().textContent).toContain('Sin pasar lista');
    });
  });

  describe('constancia del mes', () => {
    it('el botón del PDF se llama «Hoja en PDF»', () => {
      cargar();
      expect(elemento().querySelector('.grupo-profesor__asistencia .grupo-profesor__boton')?.textContent?.trim()).toBe('Hoja en PDF');
    });

    it('«{presentes} de {clases}» por fila, «—» sin datos e ignora a quien ya no está', () => {
      cargar();
      const peticion = http.expectOne(r => r.url === `${api}/grupos/7/asistencia/resumen`);
      const mes = fixture.componentInstance.meses[0];
      expect(peticion.request.params.get('year')).toBe(String(mes.year));
      expect(peticion.request.params.get('month')).toBe(String(mes.month));
      peticion.flush([{ alumnoId: 21, presentes: 3, clases: 4 }, { alumnoId: 999, presentes: 1, clases: 1 }]);
      fixture.detectChanges();
      const filas = elemento().querySelectorAll('.grupo-profesor__fila');
      expect(filas.length).toBe(2);
      expect(filas[0].querySelector('.grupo-profesor__constancia')?.textContent?.trim()).toBe('3 de 4');
      expect(filas[1].querySelector('.grupo-profesor__constancia')?.textContent).toContain('—');
      expect(filas[1].querySelector('.grupo-profesor__constancia .grupo-profesor__oculto')?.textContent).toBe('sin lista este mes');
      expect(elemento().querySelector('.grupo-profesor__cabecera-lista')?.textContent).toContain('Asistencia en ');
    });

    it('al cambiar de mes vuelve a pedir el resumen', () => {
      cargar();
      http.expectOne(r => r.url === `${api}/grupos/7/asistencia/resumen`).flush([]);
      const select = elemento().querySelector<HTMLSelectElement>('select')!;
      const mes = fixture.componentInstance.meses[1];
      select.value = mes.valor;
      select.dispatchEvent(new Event('change'));
      const peticion = http.expectOne(r => r.url === `${api}/grupos/7/asistencia/resumen`);
      expect(peticion.request.params.get('month')).toBe(String(mes.month));
      peticion.flush([]);
    });

    it('si falla el resumen, las filas quedan sin cifra y sin error a pantalla completa', () => {
      cargar();
      http.expectOne(r => r.url === `${api}/grupos/7/asistencia/resumen`).flush({}, { status: 500, statusText: 'Error' });
      fixture.detectChanges();
      expect(elemento().querySelectorAll('.grupo-profesor__fila').length).toBe(2);
      expect(elemento().querySelector('.grupo-profesor__constancia')).toBeNull();
      expect(elemento().querySelector('.grupo-profesor__cabecera-lista')).toBeNull();
      expect(elemento().querySelector('pn-bloque-error')).toBeNull();
    });
  });

  describe('ya no están en el grupo', () => {
    const resumenMes = () => http.expectOne(r => r.url === `${api}/grupos/7/asistencia/resumen`);
    const bloque = () => elemento().querySelector('ul[aria-label="Alumnos que ya no están en el grupo"]');

    it('sin ex alumnos no hay bloque', () => {
      cargar();
      resumenMes().flush([{ alumnoId: 21, nombre: 'Lucía', apellidos: 'Romero', presentes: 3, clases: 4, delGrupo: true }]);
      fixture.detectChanges();
      expect(bloque()).toBeNull();
      expect(elemento().textContent).not.toContain('Ya no están en el grupo');
    });

    it('con ex alumnos: encabezado y filas por nombre (colación española), sin contar en el total ni en los filtros', () => {
      cargar();
      resumenMes().flush([
        { alumnoId: 21, nombre: 'Lucía', apellidos: 'Romero', presentes: 3, clases: 4, delGrupo: true },
        { alumnoId: 91, nombre: 'Óscar', apellidos: 'Pérez', presentes: 1, clases: 2, delGrupo: false },
        { alumnoId: 92, nombre: 'Álvaro', apellidos: 'Díaz', presentes: 2, clases: 2, delGrupo: false },
        { alumnoId: 93, nombre: 'Zoe', apellidos: 'Ruiz', presentes: 0, clases: 3, delGrupo: false },
      ]);
      fixture.detectChanges();
      const titulo = elemento().querySelector('h2.grupo-profesor__cabecera-lista');
      expect(titulo?.textContent?.trim()).toBe('Ya no están en el grupo');
      const filas = Array.from(bloque()!.querySelectorAll('.grupo-profesor__fila'));
      expect(filas.map(f => f.querySelector('a')?.textContent?.trim())).toEqual(['Álvaro Díaz', 'Óscar Pérez', 'Zoe Ruiz']);
      expect(filas.map(f => f.querySelector('.grupo-profesor__constancia')?.textContent?.trim())).toEqual(['2 de 2', '1 de 2', '0 de 3']);
      expect(filas[0].querySelector('.grupo-profesor__avatar')?.textContent?.trim()).toBe('ÁD');
      // Sin acciones ni datos de la ficha: ni «Apto», ni deportes, ni botones.
      expect(filas[0].querySelector('.grupo-profesor__apto, .grupo-profesor__deporte, button')).toBeNull();
      // El grupo sigue con sus 2 alumnos.
      expect(elemento().querySelector('.grupo-profesor__secundario')?.textContent).toContain('2 alumnos');
      expect(elemento().querySelector('[data-filtro="todos"] [data-cifras]')?.textContent?.trim()).toBe('2');
      expect(elemento().querySelectorAll('ul[aria-label="Alumnos activos"] .grupo-profesor__fila').length).toBe(2);
    });

    it('no sale como ex alumno quien sigue en la lista aunque el filtro «Aptos» lo oculte', () => {
      cargar();
      resumenMes().flush([{ alumnoId: 22, nombre: 'Hugo', apellidos: 'Martín', presentes: 1, clases: 1, delGrupo: true }]);
      elemento().querySelector<HTMLButtonElement>('[data-filtro="aptos"]')!.click();
      fixture.detectChanges();
      expect(bloque()).toBeNull();
    });

    it('quien sigue en el grupo pero no sale en la lista (de baja o sin inscripción activa) no es ex alumno; el resumen sin delGrupo tampoco', () => {
      cargar();
      resumenMes().flush([
        { alumnoId: 94, nombre: 'Baja', apellidos: 'Del Grupo', presentes: 1, clases: 2, delGrupo: true },
        { alumnoId: 95, nombre: 'Sin', apellidos: 'Campo', presentes: 1, clases: 2 },
        { alumnoId: 96, nombre: 'Ya', apellidos: 'Salió', presentes: 1, clases: 2, delGrupo: false },
      ]);
      fixture.detectChanges();
      const filas = Array.from(bloque()!.querySelectorAll('.grupo-profesor__fila'));
      expect(filas.map(f => f.querySelector('a')?.textContent?.trim())).toEqual(['Ya Salió']);
    });

    it('el enlace lleva a su asistencia (?grupo y ?ex) con nombre accesible claro', () => {
      cargar();
      resumenMes().flush([{ alumnoId: 91, nombre: 'Óscar', apellidos: 'Pérez', presentes: 1, clases: 2, delGrupo: false }]);
      fixture.detectChanges();
      const enlace = bloque()!.querySelector<HTMLAnchorElement>('a')!;
      expect(enlace.getAttribute('href')).toBe(`/mis-grupos/alumnos/91?grupo=7&ex=1&mes=${fixture.componentInstance.meses[0].valor}`);
      expect(enlace.getAttribute('aria-label')).toBe('Ver la asistencia de Óscar Pérez, que ya no está en el grupo');
      const navegar = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      enlace.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
      expect(navegar).toHaveBeenCalledWith(['/mis-grupos/alumnos', 91], jasmine.objectContaining({
        queryParams: { grupo: 7, ex: 1, mes: fixture.componentInstance.meses[0].valor },
        state: { nombre: 'Óscar Pérez', grupoNombre: 'Infantil' },
      }));
    });

    it('el enlace lleva el mes elegido, también si es de un mes pasado', () => {
      cargar();
      resumenMes().flush([]);
      const select = elemento().querySelector<HTMLSelectElement>('select')!;
      const pasado = fixture.componentInstance.meses[3];
      select.value = pasado.valor;
      select.dispatchEvent(new Event('change'));
      resumenMes().flush([{ alumnoId: 91, nombre: 'Óscar', apellidos: 'Pérez', presentes: 1, clases: 2, delGrupo: false }]);
      fixture.detectChanges();
      expect(bloque()!.querySelector('a')!.getAttribute('href')).toBe(`/mis-grupos/alumnos/91?grupo=7&ex=1&mes=${pasado.valor}`);
    });

    it('con un filtro activo («Aptos») el bloque se oculta; al volver a «Todos» reaparece', () => {
      cargar();
      resumenMes().flush([{ alumnoId: 91, nombre: 'Óscar', apellidos: 'Pérez', presentes: 1, clases: 2, delGrupo: false }]);
      fixture.detectChanges();
      expect(bloque()).not.toBeNull();
      elemento().querySelector<HTMLButtonElement>('[data-filtro="aptos"]')!.click();
      fixture.detectChanges();
      expect(bloque()).toBeNull();
      expect(elemento().textContent).not.toContain('Ya no están en el grupo');
      elemento().querySelector<HTMLButtonElement>('[data-filtro="todos"]')!.click();
      fixture.detectChanges();
      expect(bloque()).not.toBeNull();
    });

    it('si el resumen llega antes que la lista del grupo no hay bloque hasta que carga; al cambiar de mes se recalcula', () => {
      resumenMes().flush([{ alumnoId: 91, nombre: 'Óscar', apellidos: 'Pérez', presentes: 1, clases: 2, delGrupo: false }]);
      fixture.detectChanges();
      expect(bloque()).toBeNull();
      cargar();
      expect(bloque()!.querySelectorAll('.grupo-profesor__fila').length).toBe(1);
      const select = elemento().querySelector<HTMLSelectElement>('select')!;
      select.value = fixture.componentInstance.meses[1].valor;
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      expect(bloque()).toBeNull();
      resumenMes().flush([]);
    });
  });
});
