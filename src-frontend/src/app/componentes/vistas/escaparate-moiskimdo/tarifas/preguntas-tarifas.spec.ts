import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SeoService } from '../../../../servicios/generales/seo.service';
import { PREGUNTAS_TARIFAS } from './preguntas-tarifas';
import { TARIFAS } from './tarifas';

describe('preguntas de Tarifas', () => {
  it('la respuesta del precio da las cifras reales de cada disciplina y no manda a contactar', () => {
    const respuesta = PREGUNTAS_TARIFAS[0].respuesta;
    expect(respuesta).toContain('Taekwondo infantil desde 30 €/mes');
    expect(respuesta).toContain('adulto desde 32 €/mes');
    expect(respuesta).toContain('kickboxing light 32 €/mes');
    expect(respuesta).toContain('pilates balance desde 30 €/mes');
    expect(respuesta).toContain('defensa personal femenina 25 €/mes');
    expect(respuesta).toContain('acondicionamiento físico desde 20 €/mes');
    expect(respuesta).not.toMatch(/cont[aá]cta/i);
    for (const t of TARIFAS) expect(respuesta).toContain(`${t.importe} €`);
  });

  it('/tarifas publica un FAQPage con las mismas preguntas y respuestas que la página', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const seo = TestBed.inject(SeoService);
    const esquemas = seo['getRouteSchemas']('/tarifas') as Array<Record<string, unknown>>;
    const faq = esquemas.find((e) => e['@type'] === 'FAQPage') as {
      mainEntity: Array<{ name: string; acceptedAnswer: { text: string } }>;
    };
    expect(faq.mainEntity.map((q) => ({ pregunta: q.name, respuesta: q.acceptedAnswer.text }))).toEqual(
      PREGUNTAS_TARIFAS.map((p) => ({ pregunta: p.pregunta, respuesta: p.respuesta }))
    );
  });

  it('la home da la dirección con ü y ñ y el horario real, sin tarjeta ni transferencia', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const seo = TestBed.inject(SeoService);
    const texto = JSON.stringify(seo['getRouteSchemas']('/'));
    expect(texto).toContain('Calle Parada de la Cigüeña 36');
    expect(texto).not.toContain('Ciguena');
    expect(texto).toContain('viernes 19:00-20:30');
    expect(texto).toContain('sábado 10:00-11:30');
    expect(texto).not.toMatch(/tarjeta|transferencia/i);
  });
});
