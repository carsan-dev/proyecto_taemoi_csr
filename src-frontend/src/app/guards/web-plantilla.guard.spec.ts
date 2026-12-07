import { DOCUMENT } from '@angular/common';
import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Route, UrlSegment } from '@angular/router';

import { esWebPlantilla, hayMetaWebPlantilla } from './web-plantilla.guard';
import { ponerMetaWebPlantilla, quedaMetaWebPlantilla } from '../testing/meta-web-plantilla';

describe('esWebPlantilla (fase4-web-plan.md §3.2)', () => {
  let quitarMeta: (() => void) | null = null;

  const ejecutar = () => TestBed.runInInjectionContext(() => esWebPlantilla({} as Route, [] as UrlSegment[]));

  afterEach(() => {
    quitarMeta?.();
    quitarMeta = null;
    expect(quedaMetaWebPlantilla()).withContext('la meta no se queda').toBeFalse();
  });

  it('sin la meta (index.html de Moiskimdo): no casa', () => {
    expect(ejecutar()).toBeFalse();
    expect(hayMetaWebPlantilla(document)).toBeFalse();
  });

  it('con la meta de index-plantilla.html: casa, de forma síncrona (booleano, no observable ni promesa)', () => {
    quitarMeta = ponerMetaWebPlantilla();
    expect(ejecutar()).toBeTrue();
    expect(hayMetaWebPlantilla(document)).toBeTrue();
  });

  it('una meta taemoi-web con otro valor no casa', () => {
    quitarMeta = ponerMetaWebPlantilla('otra');
    expect(ejecutar()).toBeFalse();
  });

  describe('en el navegador (PLATFORM_ID browser): como siempre', () => {
    beforeEach(() => TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'browser' }] }));

    it('con la meta de index-plantilla.html: casa', () => {
      quitarMeta = ponerMetaWebPlantilla();
      expect(ejecutar()).toBeTrue();
    });

    it('sin la meta: no casa', () => {
      expect(ejecutar()).toBeFalse();
    });
  });

  describe('en el servidor (prerender de moiskimdo.es): falla cerrado hacia Moiskimdo', () => {
    it('no casa aunque el documento lleve la meta', () => {
      TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'server' }] });
      quitarMeta = ponerMetaWebPlantilla();
      expect(ejecutar()).toBeFalse();
    });

    it('no casa con un DOM de servidor cuya consulta no devuelve null (devuelve undefined)', () => {
      const documentoServidor = { head: { querySelector: () => undefined } } as unknown as Document;
      TestBed.configureTestingModule({
        providers: [
          { provide: PLATFORM_ID, useValue: 'server' },
          { provide: DOCUMENT, useValue: documentoServidor },
        ],
      });
      expect(ejecutar()).toBeFalse();
    });
  });
});

describe('hayMetaWebPlantilla: solo verdadero si encuentra la meta', () => {
  it('una consulta que devuelve undefined (DOM del servidor) no cuenta como meta', () => {
    const documento = { head: { querySelector: () => undefined } } as unknown as Document;
    expect(hayMetaWebPlantilla(documento)).toBeFalse();
  });

  it('sin head no hay meta', () => {
    expect(hayMetaWebPlantilla({} as Document)).toBeFalse();
  });
});
