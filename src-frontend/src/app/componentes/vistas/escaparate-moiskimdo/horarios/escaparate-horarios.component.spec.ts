import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';

import { EndpointsService } from '../../../../servicios/endpoints/endpoints.service';
import { disciplinaDeEtiquetaHorario } from '../../../../features/catalogo/legado-taemoi';
import { EscaparateHorariosComponent, MS_QUITAR_SALE } from './escaparate-horarios.component';
import { CLASE_SALIENTE, MS_CRUCE, MS_CRUCE_REDUCIDO } from './fundido-cruzado';
import { TurnoApi } from './turnos-horario';

const t = (id: number, dia: string, inicio: string, fin: string, tipoGrupo: string, extra: Partial<TurnoApi> = {}): TurnoApi => ({
  id,
  diaSemana: dia,
  horaInicio: inicio,
  horaFin: fin,
  tipoGrupo,
  rangoEdadMin: null,
  rangoEdadMax: null,
  ocupacionEfectiva: 10,
  aforoEfectivo: 36,
  completo: false,
  ...extra,
});

const TURNOS: TurnoApi[] = [
  t(1, 'Lunes', '17:00', '18:00', 'Taekwondo Primer Turno Lunes', { rangoEdadMin: 4, rangoEdadMax: 12 }),
  t(2, 'Lunes', '19:00', '20:00', 'Taekwondo Tercer Turno Lunes', { grupoId: 3 }),
  t(7, 'Miércoles', '19:00', '20:30', 'Taekwondo Tercer Turno Miércoles', { grupoId: 3 }),
  t(3, 'Martes', '10:00', '11:15', 'Pilates Martes', { ocupacionEfectiva: 30 }),
  t(4, 'Miércoles', '20:00', '21:00', 'Kickboxing Miércoles', { completo: true, ocupacionEfectiva: 36 }),
  t(5, 'Viernes', '18:30', '19:30', 'Defensa Personal Femenina Viernes'),
  t(6, 'Jueves', '20:00', '21:30', 'Taekwondo Competición'),
];

describe('EscaparateHorariosComponent', () => {
  let fixture: ComponentFixture<EscaparateHorariosComponent>;
  let turnos$: () => Observable<TurnoApi[]>;
  let obtenerTurnosDTO: jasmine.Spy;

  const el = () => fixture.nativeElement as HTMLElement;
  // Sin la copia que se desvanece al filtrar (fundido cruzado): solo la lista de verdad.
  const todos = (sel: string) =>
    Array.from(el().querySelectorAll<HTMLElement>(sel)).filter((e) => !e.closest(`.${CLASE_SALIENTE}`));
  // Los fundidos usan la Web Animations API, que avanza con los fotogramas del navegador y no con el reloj de
  // setTimeout: con el runner cargado (CI) un fotograma puede llegar tarde y una espera fija no basta. Se espera al
  // evento «finish» de la propia animación (su manejador `onfinish` ya ha corrido, porque se registró antes).
  const animacionDe = (e: HTMLElement): Animation => {
    const anims = e.getAnimations();
    expect(anims.length).withContext('una sola animación en marcha').toBe(1);
    return anims[0];
  };
  const alAcabar = (a: Animation) => new Promise<void>((r) => a.addEventListener('finish', () => r(), { once: true }));
  const menosMovimiento = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const texto = (sel: string) => el().querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const visibles = (sel: string) => todos(sel).filter((e) => !e.hidden);
  const deporte = (clase: string) => el().querySelector<HTMLButtonElement>(`button.deporte.${clase}`)!;
  const radio = (valor: string) => el().querySelector<HTMLInputElement>(`input[value="${valor}"]`)!;
  const pulsar = (e: HTMLElement) => {
    e.click();
    fixture.detectChanges();
  };

  function crear(): void {
    obtenerTurnosDTO = jasmine.createSpy('obtenerTurnosDTO').and.callFake(() => turnos$());
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: EndpointsService, useValue: { obtenerTurnosDTO, obtenerLimiteTurno: () => of(36) } },
      ],
    });
    fixture = TestBed.createComponent(EscaparateHorariosComponent);
    fixture.detectChanges();
  }

  describe('grupo que oculta sus plazas en la web', () => {
    const oculto = { mostrarPlazas: false, ocupacionEfectiva: null, aforoEfectivo: null };
    beforeEach(() => {
      turnos$ = () =>
        of([
          t(1, 'Lunes', '19:00', '20:00', 'Taekwondo Tercer Turno Lunes', { grupoId: 3, ...oculto }),
          t(2, 'Martes', '19:00', '20:00', 'Taekwondo Segundo Turno Martes', { grupoId: 4, ...oculto, completo: true }),
          t(3, 'Viernes', '18:30', '19:30', 'Defensa Personal Femenina Viernes', { grupoId: 5, ocupacionEfectiva: 30 }),
        ]);
      crear();
    });

    it('por clase: sin cifra ni «pocas»; «Completo» y lista de espera si está lleno; el resto, como siempre', () => {
      expect(todos('.por-clase .plaza').map((p) => p.textContent!.trim())).toEqual(['Completo', 'Quedan pocas plazas']);
      expect(todos('.por-clase .ocupacion').length).withContext('solo el grupo que las enseña').toBe(1);
      expect(texto('.por-clase .ocupacion')).toBe('Ocupadas 30/36 plazas');
      expect(el().textContent).not.toContain('Ocupadas 0/36');
      expect(todos('a.g-espera').length).toBe(1);
    });

    it('por día: la ficha oculta no pinta cifra y la llena sigue diciendo «Completo»', () => {
      pulsar(radio('dia'));
      expect(todos('.semana .plaza').map((p) => p.textContent!.trim())).toEqual(['Completo', 'Quedan pocas plazas']);
      expect(todos('.semana .ocupacion').length).toBe(1);
    });
  });

  // «Quedan pocas plazas» y su cifra: dentro de la tarjeta a cualquier ancho, con el borde derecho alineado con la cifra
  // de las otras filas; junto a la hora, la etiqueta va encima de la cifra.
  describe('fila con «Quedan pocas plazas» (maquetación)', () => {
    beforeEach(() => {
      turnos$ = () =>
        of([
          t(1, 'Martes', '10:00', '11:15', 'Pilates Martes', { grupoId: 1, ocupacionEfectiva: 32 }),
          t(2, 'Jueves', '10:00', '11:15', 'Pilates Jueves', { grupoId: 1, ocupacionEfectiva: 32 }),
          t(3, 'Lunes', '20:15', '21:15', 'Kickboxing Lunes', { grupoId: 2, ocupacionEfectiva: 32 }),
          t(4, 'Miércoles', '20:00', '21:00', 'Kickboxing Miércoles', { grupoId: 2, ocupacionEfectiva: 32 }),
          t(5, 'Martes', '19:00', '20:00', 'Pilates Tarde Martes', { grupoId: 3, ocupacionEfectiva: 12 }),
        ]);
      crear();
    });

    afterEach(() => el().removeAttribute('style'));

    /** Mide con las animaciones de entrada ya acabadas (en curso, desplazan las filas una fracción de píxel). */
    const ancho = (px: number) => {
      el().style.display = 'block';
      el().style.width = `${px}px`;
      document.getAnimations().forEach((a) => a.finish());
    };

    for (const px of [300, 380, 440, 520, 560, 760]) {
      it(`a ${px} px: etiqueta encima de la cifra, dentro de la tarjeta y alineadas a la derecha con las otras filas`, () => {
        ancho(px);
        for (const tarjeta of todos('.por-clase .disciplina').filter((d) => d.querySelector('.plaza.pocas'))) {
          const borde = tarjeta.querySelector('.grupos')!.getBoundingClientRect().right;
          const bordes = Array.from(tarjeta.querySelectorAll('.grupo-fila .plaza, .grupo-fila .ocupacion')).map(
            (e) => e.getBoundingClientRect().right
          );
          for (const derecha of bordes) {
            expect(derecha).withContext('dentro de la tarjeta').toBeLessThanOrEqual(borde + 0.5);
            expect(derecha).withContext('alineada con las demás').toBeCloseTo(Math.max(...bordes), 0);
          }
          for (const fila of Array.from(tarjeta.querySelectorAll('.grupo-fila'))) {
            const plaza = fila.querySelector('.plaza');
            if (!plaza) continue;
            const etiqueta = plaza.getBoundingClientRect();
            const cifra = fila.querySelector('.ocupacion')!.getBoundingClientRect();
            expect(etiqueta.bottom).withContext('etiqueta encima de la cifra').toBeLessThanOrEqual(cifra.top + 2);
          }
          for (const hora of Array.from(tarjeta.querySelectorAll('.g-horas'))) {
            expect(hora.getBoundingClientRect().right).withContext('hora dentro de la tarjeta').toBeLessThanOrEqual(borde + 0.5);
          }
        }
      });
    }

    it('con sitio junto a la hora, la etiqueta va encima de la cifra y la fila solo crece lo que mide la pareja', () => {
      ancho(900);
      const fila = todos('.por-clase .grupo-fila').find((f) => f.querySelector('.plaza.pocas') && f.querySelectorAll('.linea-horario').length === 1)!;
      const plaza = fila.querySelector('.plaza')!.getBoundingClientRect();
      const cifra = fila.querySelector('.ocupacion')!.getBoundingClientRect();
      const hora = fila.querySelector('.g-horas')!.getBoundingClientRect();
      expect(plaza.bottom).withContext('etiqueta encima de la cifra').toBeLessThanOrEqual(cifra.top + 2);
      expect(plaza.left).withContext('a la derecha de la hora').toBeGreaterThan(hora.right);
      expect(plaza.top).withContext('a la altura de la hora').toBeLessThan(hora.bottom);
      const estilo = getComputedStyle(fila);
      const alto = fila.getBoundingClientRect().height - parseFloat(estilo.paddingTop) - parseFloat(estilo.paddingBottom);
      expect(alto).toBeLessThanOrEqual(Math.max(cifra.bottom, hora.bottom) - Math.min(plaza.top, hora.top) + 1);
    });
  });

  // Acondicionamiento físico ya es disciplina en la base (V32_13), pero se apunta por teléfono: sin preinscripción
  // online ni, por tanto, lista de espera.
  describe('acondicionamiento lleno (con disciplina en la base, sin preinscripción online)', () => {
    beforeEach(() => {
      turnos$ = () =>
        of([
          t(1, 'Lunes', '17:00', '18:00', 'Taekwondo Primer Turno Lunes'),
          t(9, 'Viernes', '19:00', '20:30', 'Acondicionamiento Físico Viernes', { completo: true, ocupacionEfectiva: 36 }),
        ]);
      crear();
    });

    it('no ofrece lista de espera ni enlace a la preinscripción, pero sí muestra «Completo»', () => {
      expect(disciplinaDeEtiquetaHorario('acondicionamiento')).withContext('la disciplina existe en el catálogo').toBe('ACONDICIONAMIENTO');
      expect(todos('.plaza').map((p) => p.textContent!.trim())).toContain('Completo');
      expect(todos('a.g-espera, a.espera').length).toBe(0);
      expect(el().querySelector('.disciplina-cab.d-acond')!.closest('section')!.querySelector('a[href^="/preinscripcion"]'))
        .withContext('sin preinscripción online')
        .toBeNull();
    });
  });

  describe('con turnos', () => {
    beforeEach(() => {
      turnos$ = () => of(TURNOS);
      crear();
    });

    it('pide los turnos frescos y en silencio (el error se pinta en la página)', () => {
      expect(obtenerTurnosDTO).toHaveBeenCalledWith(true, true);
    });

    it('h1 con Umbrete, entrada y cabecera con «Horarios» como página actual', () => {
      expect(texto('h1')).toBe('Horarios de clases en Umbrete');
      expect(texto('.entrada')).toBe('Clases de lunes a sábado en Umbrete. 2 clases por semana; acondicionamiento físico, 1 o 2.');
    });

    it('por clase: un bloque por deporte con clases, sin competición', () => {
      expect(todos('.disciplina h3').map((h) => h.textContent!.trim())).toEqual([
        'Taekwondo infantil',
        'Taekwondo',
        'Kickboxing Light',
        'Pilates Balance',
        'Defensa personal femenina',
        'Acondicionamiento físico',
      ]);
      expect(el().textContent).not.toContain('Competición');
      expect(todos('.grupo-fila').length).toBe(6);
    });

    it('Acondicionamiento físico sin grupo en el API: su horario fijo, un grupo de dos días, sin plazas', () => {
      const bloque = el().querySelector('.disciplina-cab.d-acond')!.closest('section')!;
      expect(bloque.querySelector('.edad')!.textContent).toBe('desde 12 años');
      expect(bloque.querySelector('.precio')!.textContent!.trim()).toBe('desde 20 €/mes');
      const filas = bloque.querySelectorAll('.grupo-fila');
      expect(filas.length).toBe(1);
      const lineas = Array.from(filas[0].querySelectorAll('.linea-horario')).map((l) =>
        [l.querySelector('.g-dias')!.textContent, l.querySelector('[aria-hidden=true]')!.textContent]
          .map((x) => x!.replace(/\s+/g, ' ').trim())
          .join(' ')
      );
      expect(lineas).toEqual(['Viernes 19:00 – 20:30', 'y sábado 10:00 – 11:30']);
      expect(filas[0].querySelector('.g-nombre')!.textContent).toBe('Puedes venir un día o los dos');
      expect(bloque.querySelector('.ocupacion, .plaza, .g-espera')).withContext('sin cifra de plazas').toBeNull();
      expect(bloque.querySelector('a.probar')!.getAttribute('href')).toBe('/?clase=acondicionamiento#reserva');
      expect(bloque.querySelector('a[href^="/preinscripcion"]')).withContext('sin preinscripción online').toBeNull();
    });

    it('por clase: una fila por grupo; horas distintas según el día, una línea por horario con «y»', () => {
      const fila = el().querySelector('.disciplina-cab.d-tkd')!.closest('section')!.querySelector('.grupo-fila')!;
      const lineas = Array.from(fila.querySelectorAll('.linea-horario')).map((l) =>
        [l.querySelector('.g-dias')!.textContent, l.querySelector('[aria-hidden=true]')!.textContent]
          .map((x) => x!.replace(/\s+/g, ' ').trim())
          .join(' ')
      );
      expect(lineas).toEqual(['Lunes 19:00 – 20:00', 'y miércoles 19:00 – 20:30']);
    });

    it('«Pide tu clase gratis →» por bloque, con la clase elegida; Taekwondo sin edad, sin clase', () => {
      const enlace = (clase: string) =>
        el().querySelector(`.disciplina-cab.${clase}`)!.closest('section')!.querySelector<HTMLAnchorElement>('a.probar')!;
      expect(todos('a.probar').length).toBe(6);
      expect(enlace('d-kick').getAttribute('href')).toBe('/?clase=kick#reserva');
      expect(enlace('d-tkd-inf').getAttribute('href')).toBe('/?clase=tkd-inf#reserva');
      expect(enlace('d-tkd').getAttribute('href')).toBe('/#reserva');
      expect(enlace('d-kick').textContent!.replace(/\s+/g, ' ').trim()).toBe('Pide tu clase gratis de Kickboxing Light →');
      expect(enlace('d-kick').querySelector('.vh')!.textContent).toBe(' de Kickboxing Light');
    });

    it('el grupo sin rango sale como «Taekwondo» y sin «desde 13 años»; el infantil con su edad', () => {
      const tkd = el().querySelector('.disciplina-cab.d-tkd')!;
      expect(tkd.querySelector('h3')!.textContent).toBe('Taekwondo');
      expect(tkd.querySelector('.edad')).toBeNull();
      expect(el().querySelector('.disciplina-cab.d-tkd-inf .edad')!.textContent).toBe('4 a 12 años');
    });

    it('nunca enseña las edades de los alumnos', () => {
      expect(el().textContent).not.toMatch(/edades del grupo|Sin alumnos/i);
    });

    it('plazas: aviso solo con pocas o completo; la cifra siempre, con su texto para lectores de pantalla', () => {
      const estados = todos('.por-clase .plaza').map((p) => p.textContent!.trim());
      expect(estados).toEqual(['Completo', 'Quedan pocas plazas']);
      expect(el().textContent).not.toContain('Plazas libres');
      expect(todos('.por-clase .ocupacion').length).toBe(5);
      expect(texto('.por-clase .ocupacion')).toBe('Ocupadas 10/36 plazas');
      expect(texto('.disciplina-cab.d-pilates ~ .grupos .g-aviso')).toBe('Quedan pocas plazas Ocupadas 30/36 plazas');
      expect(el().querySelector('.leyenda')).withContext('sin la leyenda «Plazas:»').toBeNull();
    });

    it('lista de espera solo en los turnos completos, con el deporte y el turno', () => {
      const esperas = todos('.por-clase a.g-espera');
      expect(esperas.length).toBe(1);
      expect(esperas[0].getAttribute('href')).toBe('/preinscripcion?deporte=KICKBOXING&turnoId=4');
    });

    it('la hora: inicio y fin juntos, y «de 17:00 a 18:00» para lectores de pantalla', () => {
      const hora = el().querySelector('.grupo-fila .horas')!;
      expect(hora.querySelector('[aria-hidden=true]')!.textContent).toBe('17:00 – 18:00');
      expect(hora.querySelector('.vh')!.textContent).toBe('de 17:00 a 18:00');
    });

    it('«Para mi hijo o hija»: esconde Pilates y Defensa personal (leyenda y bloques); el Taekwondo sigue', () => {
      pulsar(radio('peque'));
      expect(deporte('d-pilates').hidden).toBeTrue();
      expect(deporte('d-dpf').hidden).toBeTrue();
      expect(deporte('d-tkd').hidden).toBeFalse();
      expect(visibles('.disciplina').map((d) => d.querySelector('h3')!.textContent)).toEqual([
        'Taekwondo infantil',
        'Taekwondo',
        'Kickboxing Light',
        'Acondicionamiento físico',
      ]);
      pulsar(radio('yo'));
      expect(deporte('d-tkd-inf').hidden).toBeTrue();
      expect(deporte('d-tkd').hidden).withContext('sin rango: también «Para mí»').toBeFalse();
    });

    it('la leyenda filtra con aria-pressed, admite varios y «Ver todos» lo quita', () => {
      const quitar = () => el().querySelector<HTMLButtonElement>('.quitar')!;
      expect(quitar().hidden).toBeTrue();
      pulsar(deporte('d-kick'));
      pulsar(deporte('d-pilates'));
      expect(deporte('d-kick').getAttribute('aria-pressed')).toBe('true');
      expect(deporte('d-tkd').getAttribute('aria-pressed')).toBe('false');
      expect(visibles('.disciplina').length).toBe(2);
      expect(texto('[role=status]')).toBe('Solo Kickboxing Light, Pilates Balance');
      expect(quitar().hidden).toBeFalse();
      pulsar(quitar());
      expect(visibles('.disciplina').length).toBe(6);
      expect(texto('[role=status]')).toBe('Todos los deportes');
      expect(document.activeElement).toBe(deporte('d-tkd-inf'));
    });

    it('al filtrar, la lista vieja queda encima (oculta a lectores y sin foco) y se va en 160 ms', async () => {
      pulsar(deporte('d-kick'));
      const copia = el().querySelector<HTMLElement>(`.resultado > .${CLASE_SALIENTE}`)!;
      expect(copia).withContext('copia de la lista anterior').not.toBeNull();
      expect(copia.getAttribute('aria-hidden')).toBe('true');
      expect(copia.inert).toBeTrue();
      expect(copia.querySelectorAll('[id]').length).withContext('sin ids repetidos').toBe(0);
      expect(Array.from(copia.querySelectorAll<HTMLElement>('.disciplina')).filter((d) => !d.hidden).length)
        .withContext('tal como estaba: todos')
        .toBe(6);
      expect(el().querySelector('.resultado')!.classList).toContain('cruzando');
      const sale = animacionDe(copia);
      expect(sale.effect!.getTiming().duration).toBe(menosMovimiento() ? MS_CRUCE_REDUCIDO : MS_CRUCE);
      await alAcabar(sale);
      expect(el().querySelector(`.${CLASE_SALIENTE}`)).toBeNull();
      expect(el().querySelector('.resultado')!.classList).not.toContain('cruzando');
    });

    it('«Ver todos» se desvanece antes de ocultarse', async () => {
      const quitar = () => el().querySelector<HTMLButtonElement>('.quitar')!;
      pulsar(deporte('d-kick'));
      expect(quitar().hidden).toBeFalse();
      pulsar(quitar());
      expect(quitar().hidden).withContext('mientras se va').toBeFalse();
      const sale = animacionDe(quitar());
      expect(sale.effect!.getTiming().duration).toBe(MS_QUITAR_SALE);
      await alAcabar(sale);
      fixture.detectChanges();
      expect(quitar().hidden).toBeTrue();
    });

    it('filtros combinados: «¿Quién viene?» descarta el deporte elegido que ya no cabe', () => {
      pulsar(deporte('d-pilates'));
      pulsar(radio('peque'));
      expect(deporte('d-pilates').getAttribute('aria-pressed')).toBe('false');
      expect(visibles('.disciplina').length).toBe(4);
      expect(texto('[role=status]')).toBe('Todos los deportes');
    });

    it('por día: seis columnas (el sábado, por Acondicionamiento físico); lo no elegido queda atenuado y lo que no cabe desaparece', () => {
      pulsar(radio('dia'));
      expect(el().querySelector('.por-clase')).toBeNull();
      expect(todos('.columna-dia h3').map((h) => h.textContent)).toEqual([
        'Lunes',
        'Martes',
        'Miércoles',
        'Jueves',
        'Viernes',
        'Sábado',
      ]);
      expect(texto('.columna-dia:nth-child(4) .vacio-dia')).toBe('No hay clases este día');
      expect(todos('.ficha').length).toBe(8);
      expect(todos('.semana .plaza').map((p) => p.textContent!.trim())).toEqual(['Quedan pocas plazas', 'Completo']);
      expect(todos('.semana .ocupacion').length).withContext('cifra en cada ficha con grupo en la base').toBe(6);
      expect(todos('.ficha.d-acond .estado').length).withContext('el horario fijo, sin plazas').toBe(0);
      pulsar(deporte('d-kick'));
      expect(todos('.ficha.atenuada').length).toBe(7);
      expect(texto('.ficha.atenuada .ficha-cab')).toBe('17:00 · Taekwondo infantil');
      pulsar(radio('peque'));
      expect(todos('.ficha').length).toBe(6);
    });

    it('enlaces finales a las cinco disciplinas y a la preinscripción', () => {
      const enlaces = todos('.pie-hoja a').map((a) => a.getAttribute('href'));
      expect(enlaces).toEqual([
        '/taekwondo',
        '/kickboxing',
        '/pilates',
        '/defensa-personal-femenina',
        '/acondicionamiento-fisico',
        '/preinscripcion',
      ]);
    });

    it('el precio de cada deporte lleva a tarifas', () => {
      expect(el().querySelector('.disciplina-cab .precio a')!.getAttribute('href')).toBe('/tarifas');
    });
  });

  it('cargando: esqueleto con aria-busy y sin turnos', () => {
    const pendiente = new Subject<TurnoApi[]>();
    turnos$ = () => pendiente;
    crear();
    expect(el().querySelector('.esqueleto[aria-busy=true]')).not.toBeNull();
    expect(el().querySelector('.por-clase')).toBeNull();
    expect(todos('button.deporte').length).withContext('leyenda completa mientras carga').toBe(6);
  });

  it('error: aviso con «Volver a intentar», que vuelve a pedirlos', () => {
    let falla = true;
    turnos$ = () => (falla ? throwError(() => new Error('red')) : of(TURNOS));
    crear();
    expect(texto('.fallo[role=alert] p')).toBe('No hemos podido obtener el horario.');
    expect(el().querySelector('.fallo a[href="tel:+34625752354"]')).not.toBeNull();
    falla = false;
    pulsar(el().querySelector<HTMLButtonElement>('.fallo .boton-negro')!);
    expect(obtenerTurnosDTO).toHaveBeenCalledTimes(2);
    expect(el().querySelector('.fallo')).toBeNull();
    expect(todos('.grupo-fila').length).toBe(6);
  });

  it('error: «Volver a intentar» deja el foco en el contenedor del listado', () => {
    let falla = true;
    turnos$ = () => (falla ? throwError(() => new Error('red')) : of(TURNOS));
    crear();
    falla = false;
    pulsar(el().querySelector<HTMLButtonElement>('.fallo .boton-negro')!);
    const resultado = el().querySelector<HTMLElement>('.resultado')!;
    expect(resultado.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(resultado);
  });

  it('cargando: el esqueleto se anuncia con rol de estado', () => {
    turnos$ = () => new Subject<TurnoApi[]>();
    crear();
    expect(el().querySelector('.esqueleto[role=status][aria-label]')).not.toBeNull();
  });

  it('competición en sábado: la vista «Por día» no pinta la columna del sábado', () => {
    // Con Acondicionamiento físico ya en el API (en viernes): sin su horario fijo, que trae el sábado.
    turnos$ = () =>
      of([
        ...TURNOS,
        t(8, 'Viernes', '19:00', '20:30', 'Acondicionamiento físico'),
        t(9, 'Sábado', '10:00', '11:00', 'Taekwondo Competición'),
      ]);
    crear();
    pulsar(radio('dia'));
    expect(todos('.columna-dia h3').map((h) => h.textContent?.trim())).not.toContain('Sábado');
  });

  it('vacío: sin turnos publicables lo dice, y la leyenda queda sin deportes', () => {
    turnos$ = () => of(TURNOS.filter((x) => x.tipoGrupo === 'Taekwondo Competición'));
    crear();
    expect(el().querySelector('.vacio')).not.toBeNull();
    expect(todos('button.deporte').length).toBe(0);
  });

  describe('deporte ya elegido desde su página (?deporte=)', () => {
    async function llegar(url: string): Promise<void> {
      turnos$ = () => of(TURNOS);
      obtenerTurnosDTO = jasmine.createSpy('obtenerTurnosDTO').and.callFake(() => turnos$());
      TestBed.configureTestingModule({
        providers: [
          provideRouter([{ path: 'horarios', children: [] }]),
          { provide: EndpointsService, useValue: { obtenerTurnosDTO, obtenerLimiteTurno: () => of(36) } },
        ],
      });
      await TestBed.inject(Router).navigateByUrl(url);
      fixture = TestBed.createComponent(EscaparateHorariosComponent);
      fixture.detectChanges();
    }

    it('kickboxing: su pastilla sale pulsada y solo se ve su bloque', async () => {
      await llegar('/horarios?deporte=kickboxing');
      expect(deporte('d-kick').getAttribute('aria-pressed')).toBe('true');
      expect(deporte('d-pilates').getAttribute('aria-pressed')).toBe('false');
      expect(visibles('.disciplina').map((d) => texto('#' + d.getAttribute('aria-labelledby')))).toEqual([
        'Kickboxing Light',
      ]);
    });

    it('acondicionamiento: su pastilla sale pulsada y solo se ve su bloque', async () => {
      await llegar('/horarios?deporte=acondicionamiento');
      expect(deporte('d-acond').getAttribute('aria-pressed')).toBe('true');
      expect(visibles('.disciplina').map((d) => texto('#' + d.getAttribute('aria-labelledby')))).toEqual([
        'Acondicionamiento físico',
      ]);
    });

    it('taekwondo: marca las dos filas de taekwondo', async () => {
      await llegar('/horarios?deporte=taekwondo');
      expect(deporte('d-tkd-inf').getAttribute('aria-pressed')).toBe('true');
      expect(deporte('d-tkd').getAttribute('aria-pressed')).toBe('true');
      expect(deporte('d-kick').getAttribute('aria-pressed')).toBe('false');
    });

    it('un valor desconocido se ignora: todos los deportes', async () => {
      await llegar('/horarios?deporte=karate');
      expect(todos('button.deporte[aria-pressed=true]').length).toBe(0);
      expect(visibles('.disciplina').length).toBe(6);
    });
  });
});
