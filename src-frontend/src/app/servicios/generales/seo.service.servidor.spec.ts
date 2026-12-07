import { Component, PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { SeoService } from './seo.service';

@Component({ standalone: true, template: '' })
class PantallaFalsaComponent {}

/**
 * Prerender de moiskimdo.es (decisión 573): en el servidor, `SeoService` escribe en el `DOCUMENT` de Angular el
 * canonical, el hreflang y los JSON-LD de la ruta (migas y esquemas de la página), para que el HTML prerenderizado los
 * lleve. Con una navegación posterior se sustituyen, no se acumulan. En el navegador, igual que siempre.
 */
for (const plataforma of ['server', 'browser'] as const) {
  describe(`SeoService · canonical, hreflang y JSON-LD por ruta (${plataforma})`, () => {
    let hijosAnteriores: Set<Element>;
    let atributosAnteriores: Map<Element, string>;
    let tituloAnterior: string;

    const cabeza = () => document.head;
    const canonicales = () => Array.from(cabeza().querySelectorAll<HTMLLinkElement>("link[rel='canonical']"));
    const alternativa = (idioma: string) =>
      cabeza().querySelector<HTMLLinkElement>(`link[rel='alternate'][hreflang='${idioma}']`)?.getAttribute('href');
    const migas = () => cabeza().querySelectorAll('script[data-breadcrumb]');
    const esquemasDeRuta = () => Array.from(cabeza().querySelectorAll('script[data-route-schema]'));

    beforeEach(() => {
      tituloAnterior = document.title;
      hijosAnteriores = new Set(Array.from(cabeza().children));
      atributosAnteriores = new Map(Array.from(cabeza().children).map((e) => [e, e.outerHTML]));
      TestBed.configureTestingModule({
        providers: [
          { provide: PLATFORM_ID, useValue: plataforma },
          provideRouter(
            ['taekwondo', 'contacto', 'mi-caja'].map((path) => ({ path, component: PantallaFalsaComponent }))
          ),
        ],
      });
      TestBed.inject(SeoService);
    });

    afterEach(() => {
      for (const hijo of Array.from(cabeza().children)) {
        if (!hijosAnteriores.has(hijo)) {
          hijo.remove();
        }
      }
      for (const [elemento, html] of atributosAnteriores) {
        if (elemento.outerHTML !== html) {
          const copia = document.createElement('template');
          copia.innerHTML = html;
          elemento.replaceWith(copia.content.firstElementChild!);
        }
      }
      document.title = tituloAnterior;
    });

    it('escribe el canonical y el hreflang de la ruta en la cabeza', async () => {
      await TestBed.inject(Router).navigateByUrl('/taekwondo');
      expect(canonicales().length).toBe(1);
      expect(canonicales()[0].getAttribute('href')).toBe('https://moiskimdo.es/taekwondo');
      expect(alternativa('es-ES')).toBe('https://moiskimdo.es/taekwondo');
      expect(alternativa('x-default')).toBe('https://moiskimdo.es/taekwondo');
    });

    it('escribe las migas y los JSON-LD de la ruta, válidos', async () => {
      await TestBed.inject(Router).navigateByUrl('/taekwondo');
      expect(migas().length).toBe(1);
      const lista = JSON.parse(migas()[0].textContent!);
      expect(lista['@type']).toBe('BreadcrumbList');
      expect(lista.itemListElement.length).toBe(2);
      expect(esquemasDeRuta().length).toBeGreaterThan(0);
      esquemasDeRuta().forEach((s) => expect(() => JSON.parse(s.textContent!)).not.toThrow());
    });

    it('al cambiar de ruta sustituye canonical, migas y JSON-LD, sin acumularlos', async () => {
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/taekwondo');
      const deTaekwondo = esquemasDeRuta().map((s) => s.textContent);
      await router.navigateByUrl('/contacto');
      expect(canonicales().length).toBe(1);
      expect(canonicales()[0].getAttribute('href')).toBe('https://moiskimdo.es/contacto');
      expect(alternativa('es-ES')).toBe('https://moiskimdo.es/contacto');
      expect(migas().length).toBe(1);
      expect(esquemasDeRuta().map((s) => s.textContent)).not.toEqual(deTaekwondo);
      expect(cabeza().querySelectorAll("link[rel='alternate'][hreflang='es-ES']").length).toBe(1);
    });

    it('en una ruta sin migas ni esquemas, quita los de la ruta anterior', async () => {
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/taekwondo');
      await router.navigateByUrl('/mi-caja');
      expect(migas().length).toBe(0);
      expect(esquemasDeRuta().length).toBe(0);
      expect(canonicales()[0].getAttribute('href')).toBe('https://moiskimdo.es/mi-caja');
    });
  });
}
