import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { AvisoCookiesService } from '../../../../servicios/generales/aviso-cookies.service';
import { EscaparateLegalComponent } from './escaparate-legal.component';
import { TEXTOS_LEGALES } from './textos-legales';

@Component({ standalone: true, template: '' })
class VaciaComponent {}

describe('EscaparateLegalComponent (textos legales)', () => {
  let harness: RouterTestingHarness;

  const el = () => harness.routeNativeElement as HTMLElement;
  const todos = (sel: string) => Array.from(el().querySelectorAll<HTMLElement>(sel));
  const texto = (e: Element | null) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  async function abrir(url: string): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: VaciaComponent },
          { path: 'politica-privacidad', component: EscaparateLegalComponent, data: { legal: 'privacidad' } },
          { path: 'politica-cookies', component: EscaparateLegalComponent, data: { legal: 'cookies' } },
          { path: 'aviso-legal', component: EscaparateLegalComponent, data: { legal: 'aviso' } },
        ]),
      ],
    });
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
  }

  for (const t of TEXTOS_LEGALES) {
    describe(t.ruta, () => {
      beforeEach(() => abrir(t.ruta));

      it('h1 en el tablón con la entrada de antes, y la fecha en la cabecera de la hoja', () => {
        expect(texto(el().querySelector('h1'))).toBe(t.titulo);
        expect(el().querySelector('h1')!.id).toBe('h1-legal');
        expect(el().querySelector('.cabeza')!.classList).toContain('titulo-medio');
        expect(texto(el().querySelector('.entrada'))).toBe(t.entrada);
        const fecha = el().querySelector('app-escaparate-hoja .actualizada')!;
        const esperada = t.clave === 'privacidad' ? { texto: '07/12/2026', fecha: '2026-12-07' } : { texto: '03/02/2026', fecha: '2026-02-03' };
        expect(texto(fecha)).toBe('Última actualización: ' + esperada.texto);
        expect(fecha.querySelector('time')!.getAttribute('datetime')).toBe(esperada.fecha);
      });

      it('chips a las tres páginas, con aria-current solo en la actual', () => {
        const chips = todos('nav.chips-legal a.chip-legal');
        expect(chips.map(texto)).toEqual(['Privacidad', 'Cookies', 'Aviso legal']);
        expect(chips.map((c) => c.getAttribute('href'))).toEqual(['/politica-privacidad', '/politica-cookies', '/aviso-legal']);
        expect(chips.filter((c) => c.getAttribute('aria-current') === 'page').map((c) => c.getAttribute('href'))).toEqual([
          t.ruta,
        ]);
        expect(el().querySelector('nav.chips-legal')!.getAttribute('aria-label')).toBe('Textos legales');
      });

      it('índice «En esta página» (cerrado en el móvil y en la columna lateral) igual que los h2 del texto', () => {
        const h2 = todos('.legal-texto article h2').map((h) => ({ id: h.id, titulo: texto(h) }));
        expect(h2).toEqual(t.secciones.map((s) => ({ ...s })));
        const movil = el().querySelector<HTMLDetailsElement>('details.indice-movil')!;
        expect(movil.open).toBeFalse();
        expect(texto(movil.querySelector('summary'))).toBe('En esta página');
        for (const indice of [movil, el().querySelector('nav.indice-lateral')!]) {
          const enlaces = Array.from(indice.querySelectorAll('ol.indice a'));
          expect(enlaces.map(texto)).toEqual(t.secciones.map((s) => s.titulo));
          expect(enlaces.map((a) => a.getAttribute('href'))).toEqual(t.secciones.map((s) => `${t.ruta}#${s.id}`));
        }
      });

      it('sin barra de reserva ni cierre de la clase gratis; con el pie', () => {
        expect(el().querySelector('app-escaparate-barra-reserva')).toBeNull();
        expect(el().querySelector('app-escaparate-cierre')).toBeNull();
        expect(el().textContent).not.toContain('La primera clase es gratis');
        expect(el().querySelector('app-escaparate-pie footer')).not.toBeNull();
      });

      it('«Volver arriba» lleva al h1', () => {
        const volver = el().querySelector<HTMLAnchorElement>('.volver-arriba a')!;
        expect(texto(volver)).toBe('Volver arriba');
        expect(volver.getAttribute('href')).toBe(`${t.ruta}#h1-legal`);
      });
    });
  }

  it('un enlace del índice salta al h2 sin navegar, le pasa el foco y cierra el desplegable', async () => {
    await abrir('/aviso-legal');
    const movil = el().querySelector<HTMLDetailsElement>('details.indice-movil')!;
    movil.open = true;
    const destino = el().querySelector<HTMLElement>('#av-5')!;
    const desplazar = spyOn(destino, 'scrollIntoView');
    movil.querySelectorAll<HTMLAnchorElement>('ol.indice a')[4].click();
    expect(desplazar).toHaveBeenCalled();
    expect(document.activeElement).toBe(destino);
    expect(movil.open).toBeFalse();
    expect(TestBed.inject(Router).url).toBe('/aviso-legal');
  });

  it('un clic con modificador o botón no principal no se intercepta (abre en pestaña nueva)', async () => {
    await abrir('/aviso-legal');
    const desplazar = spyOn(Element.prototype, 'scrollIntoView');
    const enlace = el().querySelector<HTMLAnchorElement>('ol.indice a')!;
    // El oyente del documento anota si el componente ya canceló el clic y lo cancela él para que Karma no navegue.
    let canceladoPorElComponente = false;
    const anotar = (e: Event) => {
      canceladoPorElComponente = e.defaultPrevented;
      e.preventDefault();
    };
    document.addEventListener('click', anotar);
    try {
      const variantes: MouseEventInit[] = [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }];
      for (const init of variantes) {
        canceladoPorElComponente = false;
        enlace.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }));
        expect(canceladoPorElComponente).withContext(JSON.stringify(init)).toBeFalse();
      }
      enlace.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      expect(canceladoPorElComponente).withContext('clic normal').toBeTrue();
    } finally {
      document.removeEventListener('click', anotar);
    }
    expect(desplazar).toHaveBeenCalledTimes(1);
  });

  it('«Volver arriba» deja el foco en el h1', async () => {
    await abrir('/politica-privacidad');
    const h1 = el().querySelector<HTMLElement>('h1')!;
    spyOn(h1, 'scrollIntoView');
    el().querySelector<HTMLAnchorElement>('.volver-arriba a')!.click();
    expect(h1.scrollIntoView).toHaveBeenCalled();
    expect(h1.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(h1);
  });

  describe('textos literales', () => {
    it('privacidad: titular, enlaces a cookies por el router y la AEPD fuera', async () => {
      await abrir('/politica-privacidad');
      const cuerpo = texto(el().querySelector('.legal-texto article'));
      expect(cuerpo).toContain('Titular: Moisés Sánchez Fajardo');
      expect(cuerpo).toContain('Dirección: C. Parada de la Cigüeña, 36, 41806 Umbrete, Sevilla (España)');
      expect(cuerpo).toContain(
        'Mantenimiento y desarrollo web: Carlos Sánchez Román (soporte técnico/mantenimiento).'
      );
      expect(cuerpo).toContain(
        'Según la documentación oficial de Google, al recoger datos, Google Analytics 4 no registra ni almacena direcciones IP.'
      );
      expect(todos('.legal-texto a[href="/politica-cookies"]').length).toBe(2);
      const aepd = el().querySelector<HTMLAnchorElement>('.legal-texto a[href="https://www.aepd.es/"]')!;
      expect(texto(aepd)).toBe('Agencia Española de Protección de Datos');
      expect(aepd.target).toBe('_blank');
      expect(aepd.rel).toBe('noopener noreferrer');
      expect(el().querySelector('.legal-texto button')).withContext('«Configurar cookies» solo en la de cookies').toBeNull();
    });

    it('privacidad: la clase de prueba dice qué se guarda, para qué y cuánto tiempo', async () => {
      await abrir('/politica-privacidad');
      const seccion = el().querySelector('#pr-clase-prueba')!;
      expect(texto(seccion)).toBe('10. Clase de prueba');
      const cuerpo = texto(el().querySelector('.legal-texto article'));
      expect(cuerpo).toContain('Si pides una clase de prueba gratis desde esta web, guardamos:');
      expect(cuerpo).toContain('El nombre y la edad de tu hijo o hija, si la pides para él o ella.');
      expect(cuerpo).toContain(
        'La fecha y la hora en que aceptaste la asunción de responsabilidad, y la versión del texto que aceptaste.'
      );
      expect(cuerpo).toContain('Los guardamos durante 5 años como prueba de esa aceptación. Pasado ese plazo, se borran solos.');
    });

    it('cookies: tabla con sus dos cookies (etiquetas para el móvil) y los cuatro navegadores', async () => {
      await abrir('/politica-cookies');
      expect(todos('.tabla-cookies thead th').map(texto)).toEqual([
        'Cookie',
        'Finalidad',
        'Caducidad (por defecto)',
        'Proveedor',
      ]);
      const filas = todos('.tabla-cookies tbody tr').map((f) => Array.from(f.querySelectorAll('td')).map(texto));
      expect(filas).toEqual([
        ['_ga', 'Distinguir usuarios', '2 años', 'Google Analytics (GA4)'],
        ['_ga_<container-id>', 'Conservar el estado de la sesión', '2 años', 'Google Analytics (GA4)'],
      ]);
      expect(todos('.tabla-cookies tbody tr')[0].querySelectorAll('td[data-etiqueta]').length).toBe(4);
      const navegadores = todos('#co-6 ~ ul a');
      expect(navegadores.map(texto)).toEqual(['Google Chrome', 'Mozilla Firefox', 'Microsoft Edge', 'Safari']);
      expect(navegadores.every((a) => a.getAttribute('target') === '_blank')).toBeTrue();
      expect(el().querySelector('.legal-texto a[href="/politica-privacidad"]')).not.toBeNull();
      expect(el().querySelector('.legal-texto a[href="/aviso-legal"]')).not.toBeNull();
    });

    it('cookies: «Configurar cookies» del punto 4 vuelve a abrir el aviso', async () => {
      await abrir('/politica-cookies');
      const reabrir = spyOn(TestBed.inject(AvisoCookiesService), 'reabrir');
      const boton = Array.from(el().querySelectorAll<HTMLButtonElement>('.legal-texto button')).find(
        (b) => texto(b) === 'Configurar cookies'
      )!;
      expect(boton).withContext('botón en el texto').toBeDefined();
      expect(boton.type).toBe('button');
      expect(boton.closest('p')!.previousElementSibling!.previousElementSibling!.id).toBe('co-4');
      boton.click();
      expect(reabrir).toHaveBeenCalledTimes(1);
    });

    it('aviso legal: teléfono, dominio y enlaces en negrita a las otras dos páginas', async () => {
      await abrir('/aviso-legal');
      const cuerpo = texto(el().querySelector('.legal-texto article'));
      expect(cuerpo).toContain('Teléfono: 625 752 354');
      expect(cuerpo).toContain('Dominio: moiskimdo.es (registrado con GoDaddy)');
      expect(cuerpo).not.toContain('Última actualización');
      expect(texto(el().querySelector('.legal-texto a[href="/politica-privacidad"] strong'))).toBe('Política de privacidad');
      expect(texto(el().querySelector('.legal-texto a[href="/politica-cookies"] strong'))).toBe('Política de cookies');
    });
  });
});
