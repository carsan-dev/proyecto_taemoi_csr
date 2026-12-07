import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ReplaySubject, Subject } from 'rxjs';

import { EscaparateGruposService } from '../escaparate-grupos/escaparate-grupos.service';
import { TurnoPublico } from '../escaparate-grupos/horarios-grupos';

import { environment } from '../../../../../environments/environment';

import { EscaparateReservaService } from '../escaparate-reserva.service';
import { EscaparateReservaFormularioComponent } from './escaparate-reserva-formulario.component';
import { TEXTOS_RESPONSABILIDAD } from './responsabilidad-clase-prueba';
import { SolicitudClasePrueba } from './solicitud-clase-prueba';
import { RespuestaClasePrueba, SolicitudClasePruebaService } from './solicitud-clase-prueba.service';
import { GeneradorValeService } from './escaparate-vale/generador-vale.service';
import { DatosVale, TEXTO_SIN_HORARIO, formatearFechaVale } from './vale-clase-gratis';

const ACEPTA_YO =
  'He leído y acepto que, al no estar federado/a, asumo la responsabilidad por los accidentes o lesiones propios de la práctica en mi clase de prueba.';
const ACEPTA_PEQUE =
  'Como padre, madre o tutor, acepto que, al no estar federado/a, asumo la responsabilidad por los accidentes o lesiones propios de la práctica en la clase de prueba de mi hijo o hija.';
const PIE_ANA = 'Responsabilidad aceptada por Ana Pérez el 07/12/2026 a las 10:30 ·\u00a0N.º\u00a00007';

describe('EscaparateReservaFormularioComponent', () => {
  let reserva: EscaparateReservaService;
  let raiz: HTMLElement;
  let fixture: ReturnType<typeof TestBed.createComponent<EscaparateReservaFormularioComponent>>;
  let envios: SolicitudClasePrueba[];
  let respuesta: Subject<RespuestaClasePrueba>;
  let generador: jasmine.SpyObj<GeneradorValeService>;
  let turnos: ReplaySubject<TurnoPublico[]>;

  beforeEach(() => {
    generador = jasmine.createSpyObj<GeneradorValeService>('GeneradorValeService', ['descargar']);
    generador.descargar.and.resolveTo();
    turnos = new ReplaySubject<TurnoPublico[]>(1);
    envios = [];
    respuesta = new Subject<RespuestaClasePrueba>();
    const envio = {
      enviar: (solicitud: SolicitudClasePrueba) => {
        envios.push(solicitud);
        return respuesta.asObservable();
      },
    };
    TestBed.configureTestingModule({
      imports: [EscaparateReservaFormularioComponent],
      providers: [
        provideRouter([]),
        EscaparateReservaService,
        { provide: SolicitudClasePruebaService, useValue: envio },
        { provide: GeneradorValeService, useValue: generador },
        { provide: EscaparateGruposService, useValue: { turnos: () => turnos.asObservable() } },
      ],
    });
    reserva = TestBed.inject(EscaparateReservaService);
    fixture = TestBed.createComponent(EscaparateReservaFormularioComponent);
    fixture.autoDetectChanges();
    raiz = fixture.nativeElement;
    document.body.appendChild(raiz);
  });

  afterEach(() => raiz.remove());

  const campo = (nombre: string) => raiz.querySelector<HTMLInputElement>(`input[name="${nombre}"]`);
  const radio = (grupo: string, valor: string) =>
    raiz.querySelector<HTMLInputElement>(`input[name="${grupo}"][value="${valor}"]`)!;
  const form = () => raiz.querySelector<HTMLFormElement>('form');
  const botonEnviar = () => raiz.querySelector<HTMLButtonElement>('button.enviar')!;
  const error = (input: HTMLInputElement) => {
    const ids = (input.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean);
    return ids.map((id) => raiz.querySelector(`#${id}`)).find((n) => n?.classList.contains('error'))?.textContent?.trim();
  };
  const escribir = (nombre: string, valor: string) => {
    const input = campo(nombre)!;
    input.value = valor;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const enviar = () => {
    botonEnviar().click();
    fixture.detectChanges();
  };
  const casilla = () => campo('acepta')!;
  const marcar = (marcada = true) => {
    if (casilla().checked !== marcada) {
      casilla().click();
    }
    fixture.detectChanges();
  };
  const rellenar = () => {
    escribir('nombre', '  Ana Pérez ');
    escribir('contacto', '625 75 23 54');
    marcar();
  };
  const paraPeque = (nombre = 'Marta') => {
    radio('reserva-quien', 'peque').click();
    fixture.detectChanges();
    escribir('participante', nombre);
  };
  const textoCasilla = () => raiz.querySelector(`label[for="${casilla().id}"]`)?.textContent?.replace(/\s+/g, ' ').trim();

  describe('campos y textos de la maqueta', () => {
    it('pinta los campos, la ayuda, los chips y el texto legal', () => {
      expect(raiz.querySelector('label[for="reserva-nombre"]')?.textContent?.trim()).toBe('Tu nombre');
      expect(raiz.querySelector('label[for="reserva-contacto"]')?.textContent?.trim()).toBe('Teléfono o correo');
      expect(raiz.textContent).toContain('Por si hay que avisarte de algún cambio.');
      const leyendas = Array.from(raiz.querySelectorAll('legend')).map((l) => l.textContent?.trim());
      expect(leyendas).toEqual(['¿Para quién es?', '¿Qué clase te interesa?']);
      const chips = Array.from(raiz.querySelectorAll('.chip span')).map((s) => s.textContent?.trim());
      expect(chips).toEqual([
        'Para mí',
        'Para mi hijo o hija',
        'Aún no lo sé',
        'Taekwondo infantil',
        'Taekwondo',
        'Kickboxing Light',
        'Pilates Balance',
        'Defensa personal femenina',
        'Acondicionamiento físico',
      ]);
      expect(botonEnviar().textContent?.trim()).toBe('Pedir mi clase gratis');
      expect(raiz.querySelector('.legal')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'Solo usamos tus datos para tu clase de prueba. Más en la política de privacidad.',
      );
      expect(raiz.querySelector('.legal')?.textContent).not.toContain('aceptas');
      expect(raiz.querySelector('.legal a')?.getAttribute('href')).toBe('/politica-privacidad');
      expect(raiz.textContent).not.toContain('Maqueta');
    });

    it('autocompletado y teclados adecuados', () => {
      expect(campo('nombre')!.autocomplete).toBe('name');
      expect(campo('contacto')!.getAttribute('autocomplete')).toBe('tel');
      expect(campo('nombre')!.maxLength).toBe(50);
      expect(campo('contacto')!.maxLength).toBe(160);
      reserva.elegirQuien('peque');
      fixture.detectChanges();
      const edad = campo('edad')!;
      expect(edad.type).toBe('number');
      expect(edad.getAttribute('inputmode')).toBe('numeric');
      expect(edad.min).toBe('3');
      expect(edad.max).toBe('17');
      const participante = campo('participante')!;
      expect(participante.type).toBe('text');
      expect(participante.maxLength).toBe(50);
      expect(participante.getAttribute('autocomplete')).toBe('off');
      expect(participante.required).toBeTrue();
    });

    it('«Nombre de tu hijo o hija» solo para su hijo o hija, antes de «Su edad»', () => {
      expect(campo('participante')).toBeNull();
      reserva.elegirQuien('peque');
      fixture.detectChanges();
      const participante = campo('participante')!;
      expect(raiz.querySelector(`label[for="${participante.id}"]`)?.textContent?.trim()).toBe('Nombre de tu hijo o hija');
      const fila = participante.closest('.fila-peque')!;
      expect(fila.contains(campo('edad'))).toBeTrue();
      expect(participante.compareDocumentPosition(campo('edad')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('la casilla, obligatoria, va antes de «Pedir mi clase gratis» y su texto cambia con «¿Para quién es?»', () => {
      expect(casilla().type).toBe('checkbox');
      expect(casilla().required).toBeTrue();
      expect(casilla().checked).toBeFalse();
      expect(casilla().compareDocumentPosition(botonEnviar()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(textoCasilla()).toBe(ACEPTA_YO);
      radio('reserva-quien', 'peque').click();
      fixture.detectChanges();
      expect(textoCasilla()).toBe(ACEPTA_PEQUE);
      radio('reserva-quien', 'yo').click();
      fixture.detectChanges();
      expect(textoCasilla()).toBe(ACEPTA_YO);
    });
  });

  describe('«Leer el documento»', () => {
    const leer = () =>
      Array.from(raiz.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === 'Leer el documento')!;
    const dialogo = () => raiz.querySelector<HTMLDialogElement>('dialog')!;
    const abrir = () => {
      leer().focus();
      leer().click();
      fixture.detectChanges();
    };

    it('es un botón que no envía ni marca la casilla, y anuncia el diálogo', () => {
      expect(leer().type).toBe('button');
      expect(leer().getAttribute('aria-haspopup')).toBe('dialog');
      expect(leer().getAttribute('aria-controls')).toBe(dialogo().id);
      abrir();
      expect(envios.length).toBe(0);
      expect(casilla().checked).toBeFalse();
      dialogo().close();
    });

    it('abre el documento como modal, con su título, versión y «Cerrar»', () => {
      expect(dialogo().open).toBeFalse();
      abrir();
      expect(dialogo().open).toBeTrue();
      expect(dialogo().matches(':modal')).toBeTrue();
      const titulo = dialogo().querySelector('h2')!;
      expect(titulo.textContent?.replace(/\s+/g, ' ').trim()).toBe('Asunción de responsabilidad · Clase de prueba');
      expect(dialogo().getAttribute('aria-labelledby')).toBe(titulo.id);
      expect(dialogo().textContent).toContain('Versión 1 · diciembre de 2026');
      expect(dialogo().textContent).toContain('Quien acepta declara:');
      // El documento sale de la misma fuente que el panel (versión vigente).
      const parrafos = Array.from(dialogo().querySelectorAll('.doc-cuerpo > p:not(.doc-version)')).map((p) =>
        p.textContent?.trim(),
      );
      expect(parrafos).toEqual([...TEXTOS_RESPONSABILIDAD[1].parrafos]);
      expect(dialogo().querySelector('.declara p:last-child')?.textContent?.trim()).toBe(
        `«${TEXTOS_RESPONSABILIDAD[1].declaracion}»`,
      );
      const cerrar = dialogo().querySelector<HTMLButtonElement>('.doc-pie button')!;
      expect(cerrar.textContent?.trim()).toBe('Cerrar');
      expect(cerrar.type).toBe('button');
      dialogo().close();
    });

    it('con el documento abierto, un elemento fijo con z-index alto (el aviso de cookies) queda bajo el velo e inerte', () => {
      const aviso = document.createElement('section');
      aviso.style.cssText = 'position:fixed;left:0;top:0;width:40px;height:40px;z-index:1045';
      aviso.innerHTML = '<button type="button">Aceptar</button>';
      document.body.appendChild(aviso);
      try {
        abrir();
        expect(dialogo().matches(':modal')).toBeTrue();
        // El velo (::backdrop) pertenece al diálogo: si algo estuviera por encima, el impacto daría otro elemento.
        expect(document.elementFromPoint(20, 20)).toBe(dialogo());
        aviso.querySelector('button')!.focus();
        expect(document.activeElement).not.toBe(aviso.querySelector('button'));
        dialogo().close();
        expect(aviso.contains(document.elementFromPoint(20, 20))).toBeTrue();
      } finally {
        aviso.remove();
      }
    });

    it('«Cerrar» lo cierra y el foco vuelve a «Leer el documento»', () => {
      abrir();
      dialogo().querySelector<HTMLButtonElement>('.doc-pie button')!.click();
      fixture.detectChanges();
      expect(dialogo().open).toBeFalse();
      expect(document.activeElement).toBe(leer());
    });

    it('un clic fuera (en el velo) lo cierra; uno dentro, no', () => {
      abrir();
      dialogo().querySelector<HTMLElement>('.doc-cuerpo p')!.click();
      expect(dialogo().open).toBeTrue();
      dialogo().dispatchEvent(new MouseEvent('click', { bubbles: true }));
      fixture.detectChanges();
      expect(dialogo().open).toBeFalse();
      expect(document.activeElement).toBe(leer());
    });

    it('cerrado como con Esc (cancel + close), el foco vuelve a «Leer el documento»', () => {
      abrir();
      (document.activeElement as HTMLElement | null)?.blur();
      dialogo().dispatchEvent(new Event('cancel', { cancelable: true }));
      dialogo().close();
      fixture.detectChanges();
      expect(dialogo().open).toBeFalse();
      expect(document.activeElement).toBe(leer());
    });
  });

  describe('sincronía con la reserva', () => {
    it('refleja la clase y el «para quién» que fijan los botones «Probar gratis →»', () => {
      expect(radio('reserva-clase', 'nose').checked).toBeTrue();
      expect(radio('reserva-quien', 'yo').checked).toBeTrue();
      expect(campo('edad')).toBeNull();

      reserva.elegirClase('tkd-inf');
      fixture.detectChanges();
      expect(radio('reserva-clase', 'tkd-inf').checked).toBeTrue();
      expect(radio('reserva-quien', 'peque').checked).toBeTrue();
      expect(campo('edad')).not.toBeNull();

      reserva.elegirClase('pilates');
      fixture.detectChanges();
      expect(radio('reserva-clase', 'pilates').checked).toBeTrue();
    });

    it('los chips del usuario actualizan la reserva', () => {
      radio('reserva-clase', 'dpf').click();
      fixture.detectChanges();
      expect(reserva.clase()).toBe('dpf');

      radio('reserva-quien', 'peque').click();
      fixture.detectChanges();
      expect(reserva.quien()).toBe('peque');
      expect(campo('edad')).not.toBeNull();

      radio('reserva-quien', 'yo').click();
      fixture.detectChanges();
      expect(reserva.quien()).toBe('yo');
      expect(campo('edad')).toBeNull();
    });
  });

  describe('validación al enviar', () => {
    it('sin tocar nada no muestra errores', () => {
      expect(raiz.querySelectorAll('.error').length).toBe(0);
      expect(campo('nombre')!.getAttribute('aria-invalid')).toBe('false');
    });

    it('vacío: marca los campos y la casilla, los asocia y lleva el foco al primero; no envía', () => {
      enviar();
      expect(envios.length).toBe(0);
      expect(campo('nombre')!.getAttribute('aria-invalid')).toBe('true');
      expect(campo('contacto')!.getAttribute('aria-invalid')).toBe('true');
      expect(casilla().getAttribute('aria-invalid')).toBe('true');
      expect(error(campo('nombre')!)).toBe('Escribe tu nombre.');
      expect(error(campo('contacto')!)).toBe('Escribe un teléfono o un correo.');
      expect(error(casilla())).toBe('Marca la casilla para reservar tu clase gratis.');
      expect(document.activeElement).toBe(campo('nombre'));
    });

    it('todo bien salvo la casilla: no envía, la marca y lleva el foco a ella', () => {
      escribir('nombre', 'Ana');
      escribir('contacto', '625752354');
      enviar();
      expect(envios.length).toBe(0);
      expect(casilla().getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(casilla());
      marcar();
      expect(casilla().getAttribute('aria-invalid')).toBe('false');
      expect(error(casilla())).toBeUndefined();
    });

    it('para su hijo o hija sin su nombre: error propio y foco en él antes que en la edad y la casilla', () => {
      escribir('nombre', 'Ana');
      escribir('contacto', '625752354');
      paraPeque('  ');
      escribir('edad', '40');
      enviar();
      expect(envios.length).toBe(0);
      expect(campo('participante')!.getAttribute('aria-invalid')).toBe('true');
      expect(error(campo('participante')!)).toBe('Escribe el nombre de tu hijo o hija.');
      expect(campo('edad')!.getAttribute('aria-invalid')).toBe('true');
      expect(casilla().getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(campo('participante'));
    });

    it('con contacto mal y el nombre del hijo o hija vacío, el foco va al contacto', () => {
      escribir('nombre', 'Ana');
      escribir('contacto', '12');
      paraPeque('');
      enviar();
      expect(document.activeElement).toBe(campo('contacto'));
    });

    it('la edad mal va antes que la casilla', () => {
      escribir('nombre', 'Ana');
      escribir('contacto', '625752354');
      paraPeque('Marta');
      escribir('edad', '40');
      enviar();
      expect(document.activeElement).toBe(campo('edad'));
    });

    it('con nombre y contacto no válido, el foco va al contacto', () => {
      escribir('nombre', 'Ana');
      escribir('contacto', '1234');
      enviar();
      expect(envios.length).toBe(0);
      expect(campo('nombre')!.getAttribute('aria-invalid')).toBe('false');
      expect(campo('contacto')!.getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(campo('contacto'));
    });

    it('el error desaparece al corregir el campo', () => {
      enviar();
      escribir('nombre', 'Ana');
      expect(campo('nombre')!.getAttribute('aria-invalid')).toBe('false');
      expect(error(campo('nombre')!)).toBeUndefined();
    });

    it('edad fuera de 3–17 para su hijo o hija: no envía y lleva el foco a la edad', () => {
      rellenar();
      paraPeque();
      escribir('edad', '25');
      enviar();
      expect(envios.length).toBe(0);
      expect(campo('edad')!.getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(campo('edad'));
    });

    it('una edad y un nombre de hijo o hija escritos y luego «Para mí» no bloquean ni se envían', () => {
      rellenar();
      paraPeque('Marta');
      escribir('edad', '25');
      radio('reserva-quien', 'yo').click();
      fixture.detectChanges();
      enviar();
      expect(envios.length).toBe(1);
      expect(envios[0].edad).toBeNull();
      expect(envios[0].participante).toBeNull();
    });

    it('«Para mi hijo o hija» con el nombre vacío pero luego «Para mí» no bloquea', () => {
      rellenar();
      paraPeque('');
      radio('reserva-quien', 'yo').click();
      fixture.detectChanges();
      enviar();
      expect(envios.length).toBe(1);
    });
  });

  describe('envío', () => {
    it('envía la solicitud compuesta con la clase y el «para quién» elegidos', () => {
      rellenar();
      reserva.elegirClase('tkd-inf');
      fixture.detectChanges();
      escribir('participante', ' Marta ');
      escribir('edad', '8');
      enviar();
      expect(envios).toEqual([
        {
          nombre: 'Ana Pérez',
          contacto: '625752354',
          tipoContacto: 'telefono',
          quien: 'peque',
          participante: 'Marta',
          edad: 8,
          clase: 'tkd-inf',
        },
      ]);
    });

    it('con Acondicionamiento físico elegido en su chip, manda la clase «acondicionamiento»', () => {
      rellenar();
      radio('reserva-clase', 'acondicionamiento').click();
      fixture.detectChanges();
      expect(reserva.clase()).toBe('acondicionamiento');
      enviar();
      expect(envios).toEqual([
        {
          nombre: 'Ana Pérez',
          contacto: '625752354',
          tipoContacto: 'telefono',
          quien: 'yo',
          participante: null,
          edad: null,
          clase: 'acondicionamiento',
        },
      ]);
    });

    it('mientras envía, el botón se deshabilita y no hay doble envío', () => {
      rellenar();
      enviar();
      expect(botonEnviar().disabled).toBeTrue();
      expect(form()!.getAttribute('aria-busy')).toBe('true');
      form()!.dispatchEvent(new Event('submit'));
      botonEnviar().click();
      fixture.detectChanges();
      expect(envios.length).toBe(1);
    });

    const ACEPTADA_EN = new Date('2026-12-07T10:30:00+01:00');
    const responderBien = async (cuerpo: RespuestaClasePrueba = { numero: 7, aceptadaEn: ACEPTADA_EN }) => {
      respuesta.next(cuerpo);
      respuesta.complete();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const filasVale = () =>
      Array.from(raiz.querySelectorAll('app-escaparate-vale .fila')).map((fila) => [
        fila.querySelector('dt')?.textContent?.trim(),
        fila.querySelector('dd')?.textContent?.trim(),
      ]);
    const botonDescargar = () =>
      Array.from(raiz.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === 'Descargar vale');

    it('éxito: sin formulario, «Hecho, {nombre}» con role="status" y el foco en la nota', async () => {
      rellenar();
      enviar();
      await responderBien();
      expect(form()).toBeNull();
      const nota = raiz.querySelector<HTMLElement>('[role="status"]')!;
      expect(nota.querySelector('.hecho-titulo')?.textContent?.trim()).toBe('Hecho, Ana Pérez');
      expect(nota.querySelector('.hecho-texto')?.textContent?.trim()).toBe(
        'Ya tienes tu clase gratis: ven a cualquier clase de tu grupo y enseña el vale al llegar.',
      );
      expect(document.activeElement).toBe(nota);
      expect(raiz.textContent).not.toContain('Hemos recibido');
      expect(raiz.textContent).not.toContain('Maqueta');
    });

    const turnosPilates: TurnoPublico[] = [
      { diaSemana: 'LUNES', horaInicio: '19:00:00', horaFin: '20:00:00', tipoGrupo: 'Pilates' },
      { diaSemana: 'MIERCOLES', horaInicio: '19:00:00', horaFin: '20:00:00', tipoGrupo: 'Pilates' },
      { diaSemana: 'MARTES', horaInicio: '10:00:00', horaFin: '11:00:00', tipoGrupo: 'Pilates' },
    ];

    const pieVale = () => raiz.querySelector('app-escaparate-vale .acepta')?.textContent?.trim();

    it('éxito: el vale con Maki, sus cuatro filas, la nota, el pie de la aceptación y «Descargar vale»', async () => {
      turnos.next(turnosPilates);
      rellenar();
      reserva.elegirClase('pilates');
      fixture.detectChanges();
      enviar();
      await responderBien();
      const vale = raiz.querySelector<HTMLElement>('app-escaparate-vale')!;
      expect(vale.querySelector('img')?.getAttribute('src')).toBe('assets/media/escaparate/maki-invitar-3d.webp');
      expect(vale.querySelector('.marca')?.textContent?.trim()).toBe("Moi's Kim Do");
      expect(vale.querySelector('.titulo-vale')?.textContent?.trim()).toBe('Vale por una clase gratis');
      expect(filasVale()).toEqual([
        ['Para', 'Ana Pérez'],
        ['Clase', 'Pilates Balance'],
        ['Horario', 'L y X 19:00–20:00 · M 10:00–11:00'],
        ['Pedido el', '7 de diciembre de 2026'],
      ]);
      expect(vale.querySelector('.nota')?.textContent?.trim()).toBe(
        'Enséñalo en la escuela cuando vengas a probar. Sin permanencia y sin compromiso.',
      );
      expect(pieVale()).toBe(PIE_ANA);
      expect(botonDescargar()).toBeDefined();
      expect(vale.querySelector('.filas')?.textContent).not.toMatch(/caduca|válido hasta|código|n\.?º/i);
    });

    it('para su hijo o hija: Reserva · Participante · Clase · Horario · Pedido el, y el pie nombra a quien reserva', async () => {
      rellenar();
      reserva.elegirClase('tkd-inf');
      fixture.detectChanges();
      escribir('participante', 'Martina Ortega');
      enviar();
      await responderBien();
      expect(filasVale().map((f) => f[0])).toEqual(['Reserva', 'Participante', 'Clase', 'Horario', 'Pedido el']);
      expect(filasVale()[0]).toEqual(['Reserva', 'Ana Pérez']);
      expect(filasVale()[1]).toEqual(['Participante', 'Martina Ortega']);
      expect(pieVale()).toBe(PIE_ANA);
      expect(raiz.querySelector('.hecho-titulo')?.textContent?.trim()).toBe('Hecho, Ana Pérez');
    });

    it('respuesta sin número (campo trampa): éxito igual, sin pie y con la fecha de hoy', async () => {
      rellenar();
      enviar();
      await responderBien({ numero: null, aceptadaEn: null });
      expect(raiz.querySelector('[role="status"]')).not.toBeNull();
      expect(raiz.querySelector('app-escaparate-vale .acepta')).toBeNull();
      expect(filasVale()[3]).toEqual(['Pedido el', formatearFechaVale(new Date())]);
    });

    it('con «Aún no lo sé» la clase del vale es «Por decidir» y el horario remite a la web', async () => {
      turnos.next(turnosPilates);
      rellenar();
      enviar();
      await responderBien();
      expect(filasVale()[1]).toEqual(['Clase', 'Por decidir']);
      expect(filasVale()[2]).toEqual(['Horario', 'Consulta el horario en moiskimdo.es']);
    });

    it('si el grupo de la clase no tiene horario cargado, el horario remite a la web', async () => {
      turnos.next(turnosPilates);
      rellenar();
      reserva.elegirClase('kick');
      fixture.detectChanges();
      enviar();
      await responderBien();
      expect(filasVale()[2]).toEqual(['Horario', TEXTO_SIN_HORARIO]);
    });

    it('si la carga de turnos falla, el vale sale igual con el horario remitido a la web', async () => {
      turnos.error(new Error('sin red'));
      rellenar();
      reserva.elegirClase('pilates');
      fixture.detectChanges();
      enviar();
      await responderBien();
      expect(filasVale()[2]).toEqual(['Horario', TEXTO_SIN_HORARIO]);
    });

    it('si los turnos aún no han llegado, el horario remite a la web y se completa al llegar', async () => {
      rellenar();
      reserva.elegirClase('pilates');
      fixture.detectChanges();
      enviar();
      await responderBien();
      expect(filasVale()[2]).toEqual(['Horario', TEXTO_SIN_HORARIO]);
      turnos.next(turnosPilates);
      fixture.detectChanges();
      expect(filasVale()[2]).toEqual(['Horario', 'L y X 19:00–20:00 · M 10:00–11:00']);
    });

    it('«Descargar vale» pide la imagen con los datos del vale', async () => {
      turnos.next([{ diaSemana: 'viernes', horaInicio: '20:00', horaFin: '21:00', tipoGrupo: 'Kickboxing Light' }]);
      rellenar();
      reserva.elegirClase('kick');
      fixture.detectChanges();
      enviar();
      await responderBien();
      botonDescargar()!.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(generador.descargar).toHaveBeenCalledOnceWith({
        nombre: 'Ana Pérez',
        participante: null,
        clase: 'Kickboxing Light',
        horario: 'V 20:00–21:00',
        fecha: '7 de diciembre de 2026',
        pie: PIE_ANA,
      } satisfies DatosVale);
      expect(raiz.querySelector('.sin-imagen')).toBeNull();
    });

    it('si no se puede crear la imagen, avisa bajo el botón y el vale sigue ahí', async () => {
      generador.descargar.and.rejectWith(new Error('sin lienzo'));
      rellenar();
      enviar();
      await responderBien();
      botonDescargar()!.click();
      await fixture.whenStable();
      fixture.detectChanges();
      const aviso = raiz.querySelector<HTMLElement>('.sin-imagen')!;
      expect(aviso.textContent?.trim()).toBe('No se pudo crear la imagen. Haz una captura de pantalla del vale.');
      expect(aviso.getAttribute('role')).toBe('alert');
      expect(botonDescargar()!.disabled).toBeFalse();
      expect(filasVale().length).toBe(4);
    });

    it('el nombre se pinta como texto: «<b>» no se interpreta', async () => {
      escribir('nombre', '<b>Ana</b>');
      escribir('contacto', '625752354');
      marcar();
      enviar();
      await responderBien();
      expect(raiz.querySelector('[role="status"] b')).toBeNull();
      expect(raiz.querySelector('app-escaparate-vale b')).toBeNull();
      expect(raiz.querySelector('.hecho-titulo')?.textContent?.trim()).toBe('Hecho, <b>Ana</b>');
      expect(filasVale()[0]).toEqual(['Para', '<b>Ana</b>']);
    });

    it('un cierre sin respuesta no cuenta como enviado', () => {
      rellenar();
      enviar();
      respuesta.complete();
      fixture.detectChanges();
      expect(raiz.querySelector('[role="status"]')).toBeNull();
      expect(form()).not.toBeNull();
    });

    it('salir de la página a mitad de envío no falla ni da por enviado', () => {
      rellenar();
      enviar();
      expect(() => fixture.destroy()).not.toThrow();
      expect(() => respuesta.next({ numero: 7, aceptadaEn: new Date() })).not.toThrow();
    });

    it('fallo: aviso con «Volver a intentar» y el teléfono, conservando los datos', () => {
      rellenar();
      reserva.elegirClase('kick');
      fixture.detectChanges();
      enviar();
      respuesta.error(new Error('500'));
      fixture.detectChanges();

      const aviso = raiz.querySelector<HTMLElement>('[role="alert"]')!;
      expect(aviso.textContent).toContain('No se ha podido enviar. Tus datos siguen aquí.');
      expect(aviso.textContent).toContain('o llama al 625 752 354');
      expect(campo('nombre')!.value).toBe('  Ana Pérez ');
      expect(campo('contacto')!.value).toBe('625 75 23 54');
      expect(casilla().checked).toBeTrue();
      expect(radio('reserva-clase', 'kick').checked).toBeTrue();
      expect(botonEnviar().disabled).toBeFalse();
      expect(form()).not.toBeNull();
    });

    it('«Volver a intentar» reenvía los mismos datos y oculta el aviso mientras tanto', () => {
      rellenar();
      enviar();
      respuesta.error(new Error('500'));
      fixture.detectChanges();

      respuesta = new Subject<RespuestaClasePrueba>();
      const reintentar = raiz.querySelector<HTMLButtonElement>('[role="alert"] button')!;
      expect(reintentar.textContent?.trim()).toBe('Volver a intentar');
      reintentar.click();
      fixture.detectChanges();
      expect(envios.length).toBe(2);
      expect(envios[1]).toEqual(envios[0]);
      expect(raiz.querySelector('[role="alert"]')).toBeNull();
    });
  });

  describe('con el servicio real', () => {
    let http: HttpTestingController;
    const url = `${environment.apiUrl}/mail/clase-prueba`;

    beforeEach(() => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [EscaparateReservaFormularioComponent],
        providers: [provideRouter([]), EscaparateReservaService, provideHttpClient(), provideHttpClientTesting()],
      });
      reserva = TestBed.inject(EscaparateReservaService);
      http = TestBed.inject(HttpTestingController);
      fixture = TestBed.createComponent(EscaparateReservaFormularioComponent);
      fixture.autoDetectChanges();
      raiz = fixture.nativeElement;
      document.body.appendChild(raiz);
    });

    afterEach(() => http.verify());

    it('el campo trampa está fuera de la vista, sin foco ni etiqueta, y no se pinta con display:none', () => {
      const trampa = campo('web')!;
      expect(trampa.type).toBe('text');
      expect(trampa.tabIndex).toBe(-1);
      expect(trampa.getAttribute('autocomplete')).toBe('off');
      expect(trampa.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(raiz.querySelector('label[for="' + trampa.id + '"]')).toBeNull();
      expect(trampa.id).toBe('');
      const caja = trampa.closest<HTMLElement>('.trampa')!;
      expect(getComputedStyle(caja).display).not.toBe('none');
      expect(caja.getBoundingClientRect().right).toBeLessThan(0);
    });

    it('envía el POST con el cuerpo exacto y, al responder 200, muestra la nota de recibido', async () => {
      rellenar();
      reserva.elegirClase('tkd-inf');
      fixture.detectChanges();
      escribir('participante', 'Marta');
      escribir('edad', '8');
      enviar();
      expect(botonEnviar().disabled).toBeTrue();
      enviar();
      const req = http.expectOne(url);
      expect(req.request.body).toEqual({
        nombre: 'Ana Pérez',
        contacto: '625752354',
        quien: 'peque',
        participante: 'Marta',
        edad: 8,
        clase: 'tkd-inf',
        aceptaResponsabilidad: true,
        versionTexto: 1,
        web: '',
      });
      req.flush({ numero: 7, aceptadaEn: '2026-12-07T10:30:00+01:00' });
      await fixture.whenStable();
      fixture.detectChanges();
      expect(raiz.querySelector('[role="status"]')).not.toBeNull();
      expect(form()).toBeNull();
      // El vale pide los turnos al llegar (una sola vez): con ellos, su horario es el de la home.
      http.expectOne(`${environment.apiUrl}/turnos/dto`).flush([
        { diaSemana: 'Lunes', horaInicio: '17:00', horaFin: '18:00', tipoGrupo: 'Taekwondo', rangoEdadMin: 4, rangoEdadMax: 12 },
      ]);
      fixture.detectChanges();
      const filaHorario = raiz.querySelectorAll('app-escaparate-vale .fila')[3];
      expect(filaHorario.querySelector('dt')?.textContent?.trim()).toBe('Horario');
      expect(filaHorario.querySelector('dd')?.textContent?.trim()).toBe('L 17:00–18:00');
      expect(raiz.querySelector('app-escaparate-vale .acepta')?.textContent?.trim()).toBe(PIE_ANA);
    });

    it('el valor del campo trampa viaja tal cual', () => {
      rellenar();
      escribir('web', 'x');
      enviar();
      const req = http.expectOne(url);
      expect(req.request.body.web).toBe('x');
      req.flush('');
    });

    it('«Para mí» no envía edad ni participante', () => {
      rellenar();
      enviar();
      const req = http.expectOne(url);
      expect('edad' in req.request.body).toBeFalse();
      expect('participante' in req.request.body).toBeFalse();
      req.flush('');
    });

    for (const [nombre, responder] of [
      ['400', (r: TestRequest) => r.flush({ mensaje: 'Datos no válidos' }, { status: 400, statusText: 'Bad Request' })],
      ['409', (r: TestRequest) => r.flush('', { status: 409, statusText: 'Conflict' })],
      ['error de red', (r: TestRequest) => r.error(new ProgressEvent('error'))],
    ] as Array<[string, (r: TestRequest) => void]>) {
      it(`${nombre}: panel de fallo, datos conservados y botón activo`, () => {
        rellenar();
        enviar();
        responder(http.expectOne(url));
        fixture.detectChanges();
        expect(raiz.querySelector('[role="alert"]')?.textContent).toContain('No se ha podido enviar. Tus datos siguen aquí.');
        expect(campo('nombre')!.value).toBe('  Ana Pérez ');
        expect(botonEnviar().disabled).toBeFalse();
        expect(raiz.querySelector('[role="status"]')).toBeNull();
      });
    }
  });
});
