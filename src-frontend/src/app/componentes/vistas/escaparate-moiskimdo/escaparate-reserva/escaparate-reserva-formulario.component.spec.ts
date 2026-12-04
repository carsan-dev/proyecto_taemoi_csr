import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';

import { environment } from '../../../../../environments/environment';

import { EscaparateReservaService } from '../escaparate-reserva.service';
import { EscaparateReservaFormularioComponent } from './escaparate-reserva-formulario.component';
import { SolicitudClasePrueba } from './solicitud-clase-prueba';
import { SolicitudClasePruebaService } from './solicitud-clase-prueba.service';

describe('EscaparateReservaFormularioComponent', () => {
  let reserva: EscaparateReservaService;
  let raiz: HTMLElement;
  let fixture: ReturnType<typeof TestBed.createComponent<EscaparateReservaFormularioComponent>>;
  let envios: SolicitudClasePrueba[];
  let respuesta: Subject<void>;

  beforeEach(() => {
    envios = [];
    respuesta = new Subject<void>();
    const envio = {
      enviar: (solicitud: SolicitudClasePrueba) => {
        envios.push(solicitud);
        return respuesta.asObservable();
      },
    };
    TestBed.configureTestingModule({
      imports: [EscaparateReservaFormularioComponent],
      providers: [provideRouter([]), EscaparateReservaService, { provide: SolicitudClasePruebaService, useValue: envio }],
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
  const rellenar = () => {
    escribir('nombre', '  Ana Pérez ');
    escribir('contacto', '625 75 23 54');
  };

  describe('campos y textos de la maqueta', () => {
    it('pinta los campos, la ayuda, los chips y el texto legal', () => {
      expect(raiz.querySelector('label[for="reserva-nombre"]')?.textContent?.trim()).toBe('Tu nombre');
      expect(raiz.querySelector('label[for="reserva-contacto"]')?.textContent?.trim()).toBe('Teléfono o correo');
      expect(raiz.textContent).toContain('Para confirmarte el grupo y el horario.');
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
      ]);
      expect(botonEnviar().textContent?.trim()).toBe('Pedir mi clase gratis');
      expect(raiz.querySelector('.legal')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'Al enviar aceptas la política de privacidad. Solo usamos tus datos para avisarte de la clase.',
      );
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

    it('vacío: marca los dos campos, los asocia y lleva el foco al primero; no envía', () => {
      enviar();
      expect(envios.length).toBe(0);
      expect(campo('nombre')!.getAttribute('aria-invalid')).toBe('true');
      expect(campo('contacto')!.getAttribute('aria-invalid')).toBe('true');
      expect(error(campo('nombre')!)).toBe('Escribe tu nombre.');
      expect(error(campo('contacto')!)).toBe('Escribe un teléfono o un correo para poder avisarte.');
      expect(document.activeElement).toBe(campo('nombre'));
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
      radio('reserva-quien', 'peque').click();
      fixture.detectChanges();
      escribir('edad', '25');
      enviar();
      expect(envios.length).toBe(0);
      expect(campo('edad')!.getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(campo('edad'));
    });

    it('una edad escrita y luego «Para mí» no bloquea ni se envía', () => {
      rellenar();
      radio('reserva-quien', 'peque').click();
      fixture.detectChanges();
      escribir('edad', '25');
      radio('reserva-quien', 'yo').click();
      fixture.detectChanges();
      enviar();
      expect(envios.length).toBe(1);
      expect(envios[0].edad).toBeNull();
    });
  });

  describe('envío', () => {
    it('envía la solicitud compuesta con la clase y el «para quién» elegidos', () => {
      rellenar();
      reserva.elegirClase('tkd-inf');
      fixture.detectChanges();
      escribir('edad', '8');
      enviar();
      expect(envios).toEqual([
        { nombre: 'Ana Pérez', contacto: '625752354', tipoContacto: 'telefono', quien: 'peque', edad: 8, clase: 'tkd-inf' },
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

    it('éxito: oculta el formulario y muestra la nota con role="status" y el foco en ella', async () => {
      rellenar();
      enviar();
      respuesta.next();
      respuesta.complete();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(form()).toBeNull();
      const nota = raiz.querySelector<HTMLElement>('[role="status"]')!;
      expect(nota.textContent?.trim()).toBe(
        'Hemos recibido tu solicitud. Te escribiremos para confirmar el grupo y el horario.',
      );
      expect(document.activeElement).toBe(nota);
      expect(raiz.textContent).not.toContain('Maqueta');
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
      expect(() => respuesta.next()).not.toThrow();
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
      expect(radio('reserva-clase', 'kick').checked).toBeTrue();
      expect(botonEnviar().disabled).toBeFalse();
      expect(form()).not.toBeNull();
    });

    it('«Volver a intentar» reenvía los mismos datos y oculta el aviso mientras tanto', () => {
      rellenar();
      enviar();
      respuesta.error(new Error('500'));
      fixture.detectChanges();

      respuesta = new Subject<void>();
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
      escribir('edad', '8');
      enviar();
      expect(botonEnviar().disabled).toBeTrue();
      enviar();
      const req = http.expectOne(url);
      expect(req.request.body).toEqual({
        nombre: 'Ana Pérez',
        contacto: '625752354',
        quien: 'peque',
        edad: 8,
        clase: 'tkd-inf',
        web: '',
      });
      req.flush('');
      await fixture.whenStable();
      fixture.detectChanges();
      expect(raiz.querySelector('[role="status"]')).not.toBeNull();
      expect(form()).toBeNull();
    });

    it('el valor del campo trampa viaja tal cual', () => {
      rellenar();
      escribir('web', 'x');
      enviar();
      const req = http.expectOne(url);
      expect(req.request.body.web).toBe('x');
      req.flush('');
    });

    it('«Para mí» no envía edad', () => {
      rellenar();
      enviar();
      const req = http.expectOne(url);
      expect('edad' in req.request.body).toBeFalse();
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
