import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';

import { EndpointsService } from '../../../../servicios/endpoints/endpoints.service';
import { CONTACTO_ESCUELA } from '../contacto/datos-contacto';
import { TurnoApi } from '../horarios/turnos-horario';
import { ClaveDisciplina, DISCIPLINAS } from './disciplinas';
import { DATO_DISCIPLINA, EscaparateDisciplinaComponent } from './escaparate-disciplina.component';

const t = (dia: string, inicio: string, fin: string, tipoGrupo: string): TurnoApi => ({
  diaSemana: dia,
  horaInicio: inicio,
  horaFin: fin,
  tipoGrupo,
  rangoEdadMin: null,
  rangoEdadMax: null,
});

const TURNOS: TurnoApi[] = [
  t('Lunes', '17:00', '18:00', 'Taekwondo Primer Turno Lunes'),
  t('Lunes', '18:00', '19:00', 'Taekwondo Segundo Turno Lunes'),
  t('Lunes', '20:15', '21:15', 'Kickboxing Lunes'),
  t('Martes', '10:00', '11:15', 'Pilates Martes'),
  t('Miércoles', '20:00', '21:00', 'Kickboxing Miércoles'),
  t('Jueves', '20:00', '21:30', 'Taekwondo Competición'),
  t('Viernes', '18:30', '19:30', 'Defensa Personal Femenina Viernes'),
];

describe('EscaparateDisciplinaComponent', () => {
  let fixture: ComponentFixture<EscaparateDisciplinaComponent>;
  let turnos$: () => Observable<TurnoApi[]>;
  let obtenerTurnosDTO: jasmine.Spy;

  const el = () => fixture.nativeElement as HTMLElement;
  const todos = (sel: string) => Array.from(el().querySelectorAll<HTMLElement>(sel));
  const limpio = (e: Element | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const texto = (sel: string) => limpio(el().querySelector(sel));
  const enlace = (texto: string) => todos('a').find((a) => limpio(a) === texto) as HTMLAnchorElement;

  function crear(clave: ClaveDisciplina | string): void {
    obtenerTurnosDTO = jasmine.createSpy('obtenerTurnosDTO').and.callFake(() => turnos$());
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: EndpointsService, useValue: { obtenerTurnosDTO } },
        { provide: ActivatedRoute, useValue: { snapshot: { data: { [DATO_DISCIPLINA]: clave } } } },
      ],
    });
    fixture = TestBed.createComponent(EscaparateDisciplinaComponent);
    fixture.detectChanges();
  }

  /** Lo que se ve en «Cuándo»: «Día 17:00 – 18:00 …», una línea por día. */
  const cuando = () =>
    todos('.semana-corta li').map(
      (li) =>
        `${limpio(li.querySelector('.dia'))} ${Array.from(li.querySelectorAll('.horas > span > [aria-hidden]'))
          .map(limpio)
          .join(' ')}`
    );

  describe('con turnos', () => {
    beforeEach(() => (turnos$ = () => of(TURNOS)));

    it('pide los turnos frescos y en silencio (el error se pinta en la página)', () => {
      crear('kickboxing');
      expect(obtenerTurnosDTO).toHaveBeenCalledWith(true, true);
    });

    it('cabeza: h1, entrada y la foto con pie a mano, sin carga diferida', () => {
      crear('kickboxing');
      expect(todos('h1').length).toBe(1);
      expect(texto('h1')).toBe('Kickboxing Light en Umbrete, Aljarafe');
      expect(texto('.entrada')).toBe("Cardio y técnica. Entrena con seguridad en Club Moi's Kim Do.");
      const img = el().querySelector<HTMLImageElement>('.foto-cabeza img')!;
      expect(img.getAttribute('src')).toBe('assets/media/kickboxing_grupo-720.webp');
      expect(img.getAttribute('srcset')).toBe(
        'assets/media/kickboxing_grupo-480.webp 480w, assets/media/kickboxing_grupo-720.webp 720w, ' +
          'assets/media/kickboxing_grupo-960.webp 960w',
      );
      expect(img.getAttribute('sizes')).toBe('(min-width: 960px) 460px, min(500px, calc(100vw - 75px))');
      expect(img.getAttribute('fetchpriority')).toBe('high');
      expect(img.getAttribute('width')).toBe('1280');
      expect(img.getAttribute('height')).toBe('960');
      expect(img.getAttribute('loading')).toBeNull();
      expect(texto('.foto-cabeza figcaption')).toBe('Entrenamiento seguro y dinámico');
    });

    it('«De un vistazo»: banda, para quién, cuándo (sin competición) y cuánto', () => {
      crear('kickboxing');
      expect(texto('.banda h2')).toBe('Kickboxing Light');
      expect(el().querySelector('.banda')!.classList).toContain('d-kick');
      expect(texto('.banda .edad')).toBe('desde 12 años');
      expect(todos('.para li').map((li) => [limpio(li.querySelector('b')), limpio(li.querySelector('.linea'))])).toEqual([
        ['Kickboxing Light · desde 12 años', 'Técnica y cardio, con contacto ligero.'],
      ]);
      expect(cuando()).toEqual(['Lunes 20:15 – 21:15', 'Miércoles 20:00 – 21:00']);
      expect(texto('.semana-corta .vh')).toBe('de 20:15 a 21:15');
      expect(todos('.cuanto .importe').map(limpio)).toEqual(['32 €/mes']);
      expect(texto('.cuanto + .nota-vistazo')).toBe('Sin permanencia. Ver tarifas');
    });

    it('taekwondo sin rango de edad: todos sus turnos juntos, sin separar ni hueco pendiente', () => {
      crear('taekwondo');
      expect(cuando()).toEqual(['Lunes 17:00 – 18:00 18:00 – 19:00']);
      expect(el().querySelector('.cuando-fila')).toBeNull();
      expect(el().textContent).not.toContain('PENDIENTE');
      expect(el().textContent).not.toContain('Competición');
    });

    it('taekwondo: dos filas de precio, de la misma fuente que Tarifas, y la nota de descuentos del boceto', () => {
      crear('taekwondo');
      expect(
        todos('.cuanto li').map((li) => `${limpio(li.querySelector('.quien'))}: ${limpio(li.querySelector('.importe'))}`)
      ).toEqual(['4 a 12 años: desde 30 €/mes', 'Desde 13 años: desde 32 €/mes']);
      expect(texto('.cuanto + .nota-vistazo')).toBe(
        'Sin permanencia. Descuentos para familias, hermanos o hermanas y discapacidad (solo en taekwondo). Ver tarifas'
      );
      expect(todos('.para .sello').map((s) => s.classList.contains('d-tkd-inf') || s.classList.contains('d-tkd'))).toEqual([
        true,
        true,
      ]);
    });

    it('«Pide tu clase gratis» lleva a la reserva de la home con la clase elegida', () => {
      crear('pilates');
      const boton = enlace('Pide tu clase gratis');
      expect(boton.classList).toContain('boton');
      expect(boton.getAttribute('href')).toBe('/?clase=pilates#reserva');
    });

    it('Taekwondo no elige clase en la reserva (distingue infantil y adulto)', () => {
      crear('taekwondo');
      expect(todos('.acciones a')[0].getAttribute('href')).toBe('/#reserva');
    });

    it('«Ver horarios y plazas libres» abre Horarios con el deporte filtrado', () => {
      crear('defensa');
      expect(enlace('Ver horarios y plazas libres').getAttribute('href')).toBe('/horarios?deporte=defensa');
    });

    it('junto a «Pide tu clase gratis», su gemelo «Inscríbete ya» (contorno) con el deporte ya elegido', () => {
      crear('pilates');
      const hijos = Array.from(el().querySelector('.acciones')!.children);
      expect(hijos.map(limpio)).toEqual(['Pide tu clase gratis', 'Inscríbete ya', 'Ver horarios y plazas libres']);
      const gemelo = hijos[1] as HTMLAnchorElement;
      expect(gemelo.classList).toContain('boton-contorno');
      expect(gemelo.getAttribute('href')).toBe('/preinscripcion?deporte=PILATES');
      expect(el().querySelector('.ya-conoces')).withContext('sin el enlace de texto de antes').toBeNull();
    });

    it('el cierre lleva el mismo gemelo «Inscríbete ya» con el deporte; la barra del móvil, «Inscríbete»', () => {
      crear('kickboxing');
      const gemelo = el().querySelector<HTMLAnchorElement>('app-escaparate-cierre .boton-gemelo')!;
      expect(limpio(gemelo)).toBe('Inscríbete ya');
      expect(gemelo.getAttribute('href')).toBe('/preinscripcion?deporte=KICKBOXING');
      const barra = el().querySelector<HTMLAnchorElement>('app-escaparate-barra-reserva a.inscribete')!;
      expect(barra.getAttribute('href')).toBe('/preinscripcion?deporte=KICKBOXING');
    });

    it('WhatsApp (barra y flotante) lleva ya escrito el mensaje de este deporte', () => {
      crear('defensa');
      const esperado = `https://wa.me/34625752354?text=${encodeURIComponent(
        'Hola, quiero información sobre defensa personal femenina.'
      )}`;
      expect(el().querySelector('app-escaparate-barra-reserva a.whatsapp')!.getAttribute('href')).toBe(esperado);
      expect(el().querySelector('app-escaparate-whatsapp a')!.getAttribute('href')).toBe(esperado);
    });

    it('el naranja solo en «Pide tu clase gratis»', () => {
      crear('kickboxing');
      // En las hojas de la página (la cabecera y el cierre son del marco).
      expect(todos('app-escaparate-hoja .boton').map(limpio)).toEqual(['Pide tu clase gratis']);
    });

    it('cómo es: los tres apartados con sus claves', () => {
      crear('defensa');
      expect(todos('.como article h2').map(limpio)).toEqual([
        '¿Por qué defensa personal femenina en Umbrete?',
        'Nuestra formación',
        '¿Y si nunca lo he hecho antes?',
      ]);
      expect(todos('.como article')[2].querySelectorAll('.claves li').length).toBe(2);
    });

    it('fotos del tablón con medidas, carga diferida y sin pie; Pilates con sus tres fotos', () => {
      crear('defensa');
      const fotos = todos('.tablon-fotos img') as HTMLImageElement[];
      expect(fotos.length).toBe(3);
      expect(fotos.every((f) => f.getAttribute('loading') === 'lazy' && !!f.getAttribute('width') && !!f.alt)).toBeTrue();
      expect(el().querySelector('.tablon-fotos figcaption')).toBeNull();
      TestBed.resetTestingModule();
      crear('pilates');
      expect((todos('.tablon-fotos img') as HTMLImageElement[]).length).toBe(3);
    });

    it('preguntas frecuentes visibles: las de la disciplina, en acordeón nativo cerrado que se abre', () => {
      crear('pilates');
      const detalles = todos('.preguntas details') as HTMLDetailsElement[];
      expect(detalles.map((d) => limpio(d.querySelector('summary')))).toEqual(
        DISCIPLINAS.pilates.preguntas.map((p) => p.pregunta)
      );
      expect(detalles.every((d) => !d.open)).toBeTrue();
      detalles[0].querySelector('summary')!.click();
      expect(detalles[0].open).toBeTrue();
      expect(limpio(detalles[0].querySelector('p'))).toBe(DISCIPLINAS.pilates.preguntas[0].respuesta);
    });

    it('«También ofrecemos»: las otras cuatro con su identidad, edades y precio, a dos columnas', () => {
      crear('kickboxing');
      const otras = todos('.otras a');
      expect(otras.map((a) => a.getAttribute('href'))).toEqual([
        '/taekwondo',
        '/pilates',
        '/defensa-personal-femenina',
        '/acondicionamiento-fisico',
      ]);
      expect(otras.map((a) => limpio(a.querySelector('small')))).toEqual([
        '4 a 12 años · desde 13 años · desde 30 €/mes',
        'personas adultas · desde 30 €/mes',
        'adultas · 25 €/mes',
        'desde 12 años · desde 20 €/mes',
      ]);
      expect(otras[0].querySelector('.sello')!.classList).toContain('d-tkd');
      expect(otras[3].querySelector('.sello')!.classList).toContain('d-acond');
      expect(el().querySelector('.otras')!.classList).toContain('pares');
    });

    describe('Acondicionamiento físico (boceto «fase2-acondicionamiento»)', () => {
      beforeEach(() => crear('acondicionamiento'));

      it('cabeza con su foto y el h1 de palabra larga', () => {
        expect(texto('h1')).toBe('Acondicionamiento físico en Umbrete');
        expect(el().querySelector('.cabeza')!.classList).toContain('titulo-palabra');
        expect(el().querySelector('.foto-cabeza img')!.getAttribute('src')).toBe(
          'assets/media/acondicionamiento_banner-720.webp',
        );
        expect(texto('.foto-cabeza figcaption')).toBe('Desde 12 años, en el mismo tatami');
      });

      it('banda amarilla con la mancuerna y «desde 12 años»', () => {
        const banda = el().querySelector('.banda')!;
        expect(banda.classList).toContain('d-acond');
        expect(limpio(banda.querySelector('h2'))).toBe('Acondicionamiento físico');
        expect(limpio(banda.querySelector('.edad'))).toBe('desde 12 años');
        expect(banda.querySelectorAll('svg rect').length).withContext('mancuerna').toBe(4);
      });

      it('«Cuándo · 1 o 2 clases por semana»: viernes y sábado del horario fijo, con su nota', () => {
        expect(texto('.col-cuando h3')).toBe('Cuándo · 1 o 2 clases por semana');
        expect(cuando()).toEqual(['Viernes 19:00 – 20:30', 'Sábado 10:00 – 11:30']);
        expect(texto('.col-cuando .nota-vistazo')).toBe('Vienes un día o los dos, como prefieras.');
      });

      it('«Cuánto»: la tabla 2 × 2 (caso × días) con las cuatro cifras exactas de tarifas.ts', () => {
        const casos = todos('.caso').map((c) => ({
          quien: limpio(c.querySelector('.caso-quien')),
          detalle: limpio(c.querySelector('.caso-detalle')),
          filas: Array.from(c.querySelectorAll('.cuanto li')).map(
            (li) => `${limpio(li.querySelector('.quien'))}: ${limpio(li.querySelector('.importe'))}`,
          ),
        }));
        expect(casos).toEqual([
          {
            quien: "Si ya entrenas en Moi's Kim Do",
            detalle: 'En taekwondo, kickboxing o defensa personal femenina.',
            filas: ['1 día por semana viernes o sábado: 20 €/mes', '2 días por semana viernes y sábado: 30 €/mes'],
          },
          {
            quien: 'Si vienes solo a esta clase',
            detalle: '',
            filas: ['1 día por semana viernes o sábado: 25 €/mes', '2 días por semana viernes y sábado: 40 €/mes'],
          },
        ]);
        const sellos = todos('.caso-quien .sellos .sello');
        expect(sellos.map((x) => x.className.match(/d-\w+/)![0])).toEqual(['d-tkd', 'd-kick', 'd-dpf']);
        expect(el().querySelector('.caso-quien .sellos')!.getAttribute('aria-hidden')).toBe('true');
        expect(el().querySelector('.vistazo')!.classList).toContain('con-casos');
        expect(texto('.col-cuanto > .nota-vistazo')).toBe('Sin permanencia. Ver tarifas');
      });

      it('sin preinscripción online: «Pide tu clase gratis» con su clase, su gemelo de WhatsApp y «Ver horarios»', () => {
        expect(enlace('Pide tu clase gratis').getAttribute('href')).toBe('/?clase=acondicionamiento#reserva');
        expect(enlace('Ver horarios').getAttribute('href')).toBe('/horarios?deporte=acondicionamiento');
        expect(todos('a').some((a) => limpio(a) === 'Ver horarios y plazas libres')).toBeFalse();
        const hijos = Array.from(el().querySelector('.acciones')!.children);
        expect(hijos.map(limpio)).toEqual(['Pide tu clase gratis', 'Escríbenos por WhatsApp', 'Ver horarios']);
        const whatsapp = hijos[1] as HTMLAnchorElement;
        expect(whatsapp.classList).toContain('boton-contorno');
        expect(whatsapp.getAttribute('href')).toBe(
          `https://wa.me/34695613028?text=${encodeURIComponent('Hola, quiero información sobre acondicionamiento físico.')}`
        );
        expect(whatsapp.getAttribute('target')).toBe('_blank');
        expect(whatsapp.getAttribute('rel')).toBe('noopener noreferrer');
        expect(el().querySelector('.ya-conoces')).withContext('sin la línea del teléfono').toBeNull();
        // El pie común lleva su «Preinscripción» general; la página no enlaza a la preinscripción, y nada con su deporte.
        expect(el().querySelector('app-escaparate-hoja a[href^="/preinscripcion"]')).toBeNull();
        expect(el().querySelector('a[href*="/preinscripcion?"]')).toBeNull();
      });

      it('el cierre lleva «Escríbenos por WhatsApp» y la barra del móvil, sin «Inscríbete», el icono de WhatsApp', () => {
        const cierre = el().querySelector('app-escaparate-cierre')!;
        expect(cierre.querySelector('a[href^="/preinscripcion"]')).toBeNull();
        expect(limpio(cierre.querySelector('.boton-gemelo'))).toBe('Escríbenos por WhatsApp');
        expect(cierre.querySelector('.boton-gemelo')!.getAttribute('href')).toContain('https://wa.me/34695613028?text=');
        const barra = el().querySelector('app-escaparate-barra-reserva')!;
        expect(barra.querySelector('a.inscribete')).toBeNull();
        expect(barra.querySelector('a.whatsapp')).not.toBeNull();
      });

      it('«Quién da la clase» con el retrato de Moisés Sánchez Román', () => {
        const profe = el().querySelector('.profe')!;
        expect(limpio(profe.querySelector('h2'))).toBe('Quién da la clase');
        expect(limpio(profe.querySelector('.cargo'))).toBe(
          'Moisés Sánchez Román, preparador físico y cinturón negro 3.º DAN.',
        );
        const img = profe.querySelector('img')!;
        expect(img.getAttribute('src')).toBe('assets/media/profesor_moises_roman.webp');
        expect(img.getAttribute('loading')).toBe('lazy');
        expect(limpio(profe.querySelector('figcaption'))).toBe('Moisés Sánchez Román');
      });

      it('tres fotos en el tablón, siete preguntas y las otras cuatro clases', () => {
        expect(todos('.tablon-fotos img').map((i) => i.getAttribute('src'))).toEqual([
          'assets/media/acondicionamiento_1-360.webp',
          'assets/media/acondicionamiento_2.webp',
          'assets/media/acondicionamiento_3-360.webp',
        ]);
        // La foto sin variantes va sin srcset ni sizes; la última, impar, ocupa todo el ancho en el móvil.
        expect(todos('.tablon-fotos img').map((i) => i.getAttribute('sizes'))).toEqual([
          '(min-width: 760px) min(360px, calc(33.3vw - 60px)), calc(50vw - 52px)',
          null,
          '(min-width: 760px) min(360px, calc(33.3vw - 60px)), calc(100vw - 75px)',
        ]);
        expect(todos('.tablon-fotos img')[1].getAttribute('srcset')).toBeNull();
        expect(todos('.preguntas details').length).toBe(7);
        expect(todos('.otras a').map((a) => a.getAttribute('href'))).toEqual([
          '/taekwondo',
          '/kickboxing',
          '/pilates',
          '/defensa-personal-femenina',
        ]);
      });
    });

    it('las otras páginas siguen con «2 clases por semana» y con la preinscripción', () => {
      crear('pilates');
      expect(texto('.col-cuando h3')).toBe('Cuándo · 2 clases por semana');
      expect(el().querySelector('.caso')).toBeNull();
      expect(enlace('Ver horarios y plazas libres')).toBeDefined();
    });

    it('con una persona: «Quién da la clase», un retrato y su cargo (Pilates)', () => {
      crear('pilates');
      const profe = el().querySelector('.profe')!;
      expect(profe.classList).not.toContain('dos');
      expect(limpio(profe.querySelector('h2'))).toBe('Quién da la clase');
      expect(Array.from(profe.querySelectorAll('figcaption')).map(limpio)).toEqual(['Minerva Teodoro Sanz']);
      expect(Array.from(profe.querySelectorAll('.cargo')).map(limpio)).toEqual([
        'Minerva Teodoro Sanz, instructora de Pilates.',
      ]);
      expect(profe.querySelector('img')!.getAttribute('src')).toBe('assets/media/profesora_minerva.webp');
    });

    it('con dos personas: «Quién da las clases», el maestro primero y el contacto sigue siendo el de la escuela', () => {
      crear('kickboxing');
      const profe = el().querySelector('.profe')!;
      expect(profe.classList).toContain('dos');
      expect(limpio(profe.querySelector('h2'))).toBe('Quién da las clases');
      expect(Array.from(profe.querySelectorAll('figcaption')).map(limpio)).toEqual([
        'Moisés Sánchez Fajardo',
        'Rafael Castaño Conejo',
      ]);
      expect(Array.from(profe.querySelectorAll('img')).map((i) => i.getAttribute('src'))).toEqual([
        'assets/media/profesor_moises_fajardo_kickboxing.webp',
        'assets/media/profesor_rafael_castano_dobok.webp',
      ]);
      const cargos = Array.from(profe.querySelectorAll('.cargo')).map(limpio);
      expect(cargos).toEqual([
        'Moisés Sánchez Fajardo, maestro y director de la escuela, con muchos años de experiencia.',
        'Rafael Castaño Conejo, ayuda en las clases, con años de experiencia en artes marciales.',
      ]);
      expect(cargos.some((c) => c.includes('DAN'))).toBe(false);
      expect(fixture.componentInstance.contacto).toEqual(CONTACTO_ESCUELA);
    });

    it('la foto con guantes del maestro es solo de kickboxing: taekwondo conserva la del equipo', () => {
      crear('taekwondo');
      expect(el().querySelector('.profe img')!.getAttribute('src')).toBe(
        'assets/media/profesor_moises_fajardo_dobok.webp',
      );
    });

    it('cierre con horarios, tarifas y contacto', () => {
      crear('kickboxing');
      expect(todos('.otros a').map(limpio)).toEqual(['Ver horarios →', 'Ver tarifas →', 'Contactar →']);
    });

    it('una disciplina desconocida cae en Taekwondo', () => {
      crear('karate');
      expect(texto('h1')).toBe('Taekwondo en Umbrete para niños y adultos');
    });
  });

  it('cargando: el esqueleto se anuncia con rol de estado', () => {
    turnos$ = () => new Subject<TurnoApi[]>();
    crear('kickboxing');
    expect(el().querySelector('.esqueleto[role=status][aria-label="Cargando el horario"]')).not.toBeNull();
  });

  it('error: el texto de Horarios y «Volver a intentar» recarga y deja el foco en «Cuándo»', () => {
    let falla = true;
    turnos$ = () => (falla ? throwError(() => new Error('red')) : of(TURNOS));
    crear('kickboxing');
    expect(texto('.fallo[role=alert] p')).toBe('No hemos podido obtener el horario.');
    expect(el().querySelector('.fallo a[href="tel:+34625752354"]')).not.toBeNull();
    falla = false;
    el().querySelector<HTMLButtonElement>('.fallo .boton-negro')!.click();
    fixture.detectChanges();
    expect(obtenerTurnosDTO).toHaveBeenCalledTimes(2);
    expect(el().querySelector('.fallo')).toBeNull();
    expect(cuando()).toEqual(['Lunes 20:15 – 21:15', 'Miércoles 20:00 – 21:00']);
    expect(document.activeElement).toBe(el().querySelector('.col-cuando'));
  });

  it('sin turnos de ese deporte: lo dice como Horarios', () => {
    turnos$ = () => of([TURNOS[0]]);
    crear('pilates');
    expect(todos('.vacio p').map(limpio)).toEqual(['Ahora mismo no hay clases publicadas.', 'Llama al 625 752 354 y te contamos.']);
  });

  it('el enlace de Horarios lleva al deporte aunque se navegue con el router', async () => {
    turnos$ = () => of(TURNOS);
    crear('kickboxing');
    const router = TestBed.inject(Router);
    const navegar = spyOn(router, 'navigateByUrl').and.resolveTo(true);
    enlace('Ver horarios y plazas libres').click();
    expect(router.serializeUrl(navegar.calls.mostRecent().args[0] as never)).toBe('/horarios?deporte=kickboxing');
  });

  describe('contacto de la página', () => {
    const contacto = () => ({
      tel: Array.from(el().querySelectorAll('a[href^="tel:"]')).map((a) => a.getAttribute('href')),
      wa: Array.from(el().querySelectorAll('a[href^="https://wa.me/"]')).map((a) => a.getAttribute('href')!.split('?')[0]),
    });

    it('Acondicionamiento: todo el contacto va a Moisés Sánchez Román (695 61 30 28)', () => {
      turnos$ = () => throwError(() => new Error('red'));
      crear('acondicionamiento');
      const a = el().querySelector('.fallo a[href^="tel:"]')!;
      expect(a.getAttribute('href')).toBe('tel:+34695613028');
      expect(limpio(a)).toBe('695 61 30 28');
      const c = contacto();
      expect(c.tel.length).toBeGreaterThan(0);
      expect(new Set(c.tel.filter((h) => h !== null))).toEqual(new Set(['tel:+34695613028']));
      expect(new Set(c.wa)).toEqual(new Set(['https://wa.me/34695613028']));
      expect(el().querySelector('app-escaparate-whatsapp a')!.getAttribute('href')).toContain('https://wa.me/34695613028?text=');
      expect(el().querySelector('app-escaparate-barra-reserva a.whatsapp')!.getAttribute('href')).toContain(
        'https://wa.me/34695613028?text='
      );
    });

    it('Pilates: los números de la escuela', () => {
      turnos$ = () => throwError(() => new Error('red'));
      crear('pilates');
      expect(el().querySelector('.fallo a[href^="tel:"]')!.getAttribute('href')).toBe('tel:+34625752354');
      expect(new Set(contacto().wa)).toEqual(new Set(['https://wa.me/34625752354']));
      expect(new Set(contacto().tel.filter((h) => h !== 'tel:+34625752354' && h !== 'tel:+34625753952')).size).toBe(0);
    });
  });
});
