import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, throwError } from 'rxjs';

import { MailService } from '../../../../servicios/contacto/mail.service';
import { RelojManual } from '../formularios/testing/reloj-avion.testing';
import { RIZO_MS, RELOJ_AVION, SALIDA_MS, VUELTA_MS } from '../formularios/vuelo-avion';
import { EscaparateContactoComponent } from './escaparate-contacto.component';

describe('EscaparateContactoComponent', () => {
  let fixture: ComponentFixture<EscaparateContactoComponent>;
  let enviarMail: jasmine.Spy;
  let respuesta$: Subject<unknown>;
  /** Avión del botón: sin vuelo (movimiento reducido) salvo en los tests que lo hacen volar. */
  let reloj: RelojManual;

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends Element = HTMLElement>(sel: string) => el().querySelector<T>(sel);
  const todos = (sel: string) => Array.from(el().querySelectorAll<HTMLElement>(sel));
  const texto = (e: Element | null) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const visibles = (sel: string) => todos(sel).filter((e) => !e.hidden);

  const escribir = (id: string, valor: string) => {
    const campo = q<HTMLInputElement | HTMLTextAreaElement>('#' + id)!;
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const elegir = (valor: string) => {
    const select = q<HTMLSelectElement>('#c-asunto')!;
    select.value = valor;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };
  const marcar = (sel: string) => {
    q<HTMLInputElement>(sel)!.click();
    fixture.detectChanges();
  };
  const enviar = () => {
    q<HTMLButtonElement>('button[type=submit]')!.click();
    fixture.detectChanges();
  };
  const rellenar = () => {
    escribir('c-nombre', 'Lucía');
    escribir('c-apellidos', 'Romero');
    escribir('c-email', 'lucia@ejemplo.es');
    elegir('Consulta de horarios');
    marcar('input[value="Taekwondo"]');
    marcar('input[value="Pilates Balance"]');
    escribir('c-mensaje', 'Hola, ¿a qué hora es el grupo de mi hija?');
    marcar('#c-consentimiento');
  };

  beforeEach(() => {
    respuesta$ = new Subject();
    enviarMail = jasmine.createSpy('enviarMail').and.callFake(() => respuesta$);
    reloj = new RelojManual();
    reloj.reducir = true;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: MailService, useValue: { enviarMail } },
        { provide: RELOJ_AVION, useValue: reloj },
      ],
    });
    fixture = TestBed.createComponent(EscaparateContactoComponent);
    fixture.detectChanges();
  });

  describe('contenido', () => {
    it('h1, entrada y «Cómo llegar» y «Llama o escribe» antes del formulario', () => {
      expect(texto(q('h1'))).toBe('Contacta con nuestra escuela de Umbrete');
      expect(texto(q('.entrada'))).toBe('Estamos en Umbrete, en el Aljarafe, Sevilla.');
      expect(todos('.hoja-h2').map(texto)).toEqual(['Cómo llegar', 'Llama o escribe', 'Escríbenos un mensaje']);
    });

    it('foto de la fachada con medidas, variantes por ancho y texto alternativo; sin mapa incrustado', () => {
      const img = q<HTMLImageElement>('.foto img')!;
      expect(img.getAttribute('src')).toMatch(/\.webp$/);
      expect(img.getAttribute('width')).toBeTruthy();
      expect(img.getAttribute('height')).toBeTruthy();
      // Se ve sin bajar (en el móvil y en escritorio): sin carga diferida.
      expect(img.getAttribute('loading')).toBeNull();
      expect(img.getAttribute('srcset')).toContain('assets/media/fachada_escuela-480.webp 480w');
      expect(img.alt).toBe("Fachada de la escuela Moi's Kim Do");
      expect(q('iframe')).toBeNull();
      const mapa = q<HTMLAnchorElement>('a.mapa')!;
      // La ficha de la escuela en Google Maps (su CID), no unas coordenadas sueltas.
      expect(mapa.href).toBe('https://maps.google.com/?cid=10210107733786484991');
      expect(mapa.rel).toContain('noopener');
    });

    it('WhatsApp, dos teléfonos y el correo de siempre', () => {
      expect(todos('.via').map((a) => a.getAttribute('href'))).toEqual([
        'https://wa.me/34625752354',
        'tel:+34625752354',
        'tel:+34625753952',
        'mailto:moiskimdotaekwondo@gmail.com',
      ]);
    });

    it('sin barra fija del móvil (Contacto no la lleva)', () => {
      expect(q('app-escaparate-barra-reserva')).toBeNull();
    });
  });

  describe('validación', () => {
    it('los botones no se desactivan con el formulario vacío', () => {
      expect(q<HTMLButtonElement>('button[type=submit]')!.disabled).toBeFalse();
      expect(q<HTMLButtonElement>('button.por-whatsapp')!.disabled).toBeFalse();
    });

    it('al enviar vacío salen todos los errores de siempre, el foco va al nombre y no se envía nada', () => {
      enviar();
      expect(visibles('.error').map(texto)).toEqual([
        'El campo nombre es obligatorio',
        'El campo apellidos es obligatorio',
        'Debes proporcionar un email válido',
        'El campo asunto es obligatorio',
        'Selecciona al menos un deporte',
        'El campo mensaje es obligatorio',
        'Debes aceptar la política de privacidad',
      ]);
      expect(document.activeElement).toBe(q('#c-nombre'));
      expect(q('#c-nombre')!.getAttribute('aria-invalid')).toBe('true');
      expect(q('#c-nombre')!.getAttribute('aria-describedby')).toBe('e-nombre');
      expect(enviarMail).not.toHaveBeenCalled();
    });

    it('el foco va al primer campo con error (el correo mal escrito)', () => {
      rellenar();
      escribir('c-email', 'lucia@');
      enviar();
      expect(visibles('.error').map(texto)).toEqual(['Debes proporcionar un email válido']);
      expect(document.activeElement).toBe(q('#c-email'));
    });

    it('sin deporte, el foco va a la primera casilla de deportes', () => {
      rellenar();
      marcar('input[value="Taekwondo"]');
      marcar('input[value="Pilates Balance"]');
      enviar();
      expect(visibles('.error').map(texto)).toEqual(['Selecciona al menos un deporte']);
      expect(document.activeElement).toBe(q('input[value="Taekwondo"]'));
    });

    it('WhatsApp también valida y no abre nada si falta algo', () => {
      const abrir = spyOn(window, 'open');
      q<HTMLButtonElement>('button.por-whatsapp')!.click();
      fixture.detectChanges();
      expect(abrir).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(q('#c-nombre'));
    });
  });

  describe('envío', () => {
    it('manda el mismo payload de siempre a MailService (deportes en el mensaje), con el fallo en la página', () => {
      rellenar();
      enviar();
      expect(enviarMail).toHaveBeenCalledOnceWith(
        {
          nombre: 'Lucía',
          apellidos: 'Romero',
          email: 'lucia@ejemplo.es',
          asunto: 'Consulta de horarios',
          mensaje: 'Hola, ¿a qué hora es el grupo de mi hija?\nDeportes de interes: Taekwondo, Pilates Balance',
        },
        true
      );
    });

    it('evita el doble envío mientras está en curso', () => {
      rellenar();
      enviar();
      const boton = q<HTMLButtonElement>('button[type=submit]')!;
      expect(boton.disabled).toBeTrue();
      expect(boton.getAttribute('aria-busy')).toBe('true');
      enviar();
      q('form')!.dispatchEvent(new Event('submit'));
      fixture.detectChanges();
      expect(enviarMail).toHaveBeenCalledTimes(1);
    });

    it('enviado: aviso en la página (role=status) con el foco, y el formulario vacío', () => {
      rellenar();
      enviar();
      respuesta$.next({});
      respuesta$.complete();
      fixture.detectChanges();
      const aviso = q('.estado-envio.bien')!;
      expect(aviso.hidden).toBeFalse();
      expect(aviso.getAttribute('role')).toBe('status');
      expect(texto(aviso)).toContain('Correo enviado');
      expect(document.activeElement).toBe(aviso);
      expect(q<HTMLInputElement>('#c-nombre')!.value).toBe('');
      expect(q<HTMLInputElement>('input[value="Taekwondo"]')!.checked).toBeFalse();
      expect(q<HTMLInputElement>('#c-consentimiento')!.checked).toBeFalse();
      expect(visibles('.error').length).toBe(0);
      expect(q<HTMLButtonElement>('button[type=submit]')!.disabled).toBeFalse();
    });

    it('fallo: alerta en la página, los datos siguen y se puede reintentar', () => {
      enviarMail.and.returnValue(throwError(() => new Error('500')));
      rellenar();
      enviar();
      const alerta = q('.estado-envio.mal')!;
      expect(alerta.hidden).toBeFalse();
      expect(alerta.getAttribute('role')).toBe('alert');
      expect(texto(alerta)).toContain('No se ha podido enviar. Tus datos siguen aquí.');
      expect(q<HTMLInputElement>('#c-nombre')!.value).toBe('Lucía');
      expect(q<HTMLButtonElement>('button[type=submit]')!.disabled).toBeFalse();
      expect(q('.estado-envio.bien')!.hidden).toBeTrue();
      enviar();
      expect(enviarMail).toHaveBeenCalledTimes(2);
    });

    describe('botón con avión (pieza 6)', () => {
      beforeEach(() => (reloj.reducir = false));

      it('«Enviando…» sin mover el botón; el aviso de enviado espera a que el avión salga', () => {
        rellenar();
        const boton = q<HTMLButtonElement>('button[type=submit]')!;
        expect(texto(boton)).toBe('Enviar mensaje');
        expect(boton.querySelector('.vuelo .avion svg')).not.toBeNull();
        const ancho = getComputedStyle(boton).width;
        enviar();
        expect(texto(boton)).toBe('Enviando…');
        expect(boton.style.width).toBe(ancho);
        respuesta$.next({});
        respuesta$.complete();
        fixture.detectChanges();
        expect(q('.estado-envio.bien')!.hidden).toBeTrue();
        expect(boton.disabled).toBeTrue();
        reloj.avanzar(RIZO_MS + SALIDA_MS + 60);
        fixture.detectChanges();
        expect(q('.estado-envio.bien')!.hidden).toBeFalse();
        expect(boton.disabled).toBeFalse();
        expect(boton.style.width).toBe('');
        expect(texto(boton)).toBe('Enviar mensaje');
        expect(enviarMail).toHaveBeenCalledTimes(1);
      });

      it('fallo: el avión vuelve, el botón se reactiva y la alerta sale en la página', () => {
        rellenar();
        enviar();
        respuesta$.error(new Error('500'));
        fixture.detectChanges();
        expect(q('.estado-envio.mal')!.hidden).toBeTrue();
        reloj.avanzar(RIZO_MS + VUELTA_MS + 60);
        fixture.detectChanges();
        expect(q('.estado-envio.mal')!.hidden).toBeFalse();
        expect(q<HTMLButtonElement>('button[type=submit]')!.disabled).toBeFalse();
      });
    });

    it('no usa SweetAlert ni escribe datos en la consola', () => {
      const log = spyOn(console, 'log');
      const error = spyOn(console, 'error');
      enviarMail.and.returnValue(throwError(() => new Error('500')));
      rellenar();
      enviar();
      expect(log).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
      expect(document.querySelector('.swal2-container')).toBeNull();
    });

    it('«Enviarlo por WhatsApp» abre wa.me con el mismo texto de siempre', () => {
      const abrir = spyOn(window, 'open');
      rellenar();
      q<HTMLButtonElement>('button.por-whatsapp')!.click();
      const texto =
        'Nombre completo: Lucía Romero\nCorreo electrónico: lucia@ejemplo.es\nAsunto: Consulta de horarios\n' +
        'Deportes de interes: Taekwondo, Pilates Balance\nCuerpo del mensaje: Hola, ¿a qué hora es el grupo de mi hija?';
      expect(abrir).toHaveBeenCalledOnceWith(`https://wa.me/34625752354?text=${encodeURIComponent(texto)}`, '_blank');
      expect(enviarMail).not.toHaveBeenCalled();
    });
  });
});
