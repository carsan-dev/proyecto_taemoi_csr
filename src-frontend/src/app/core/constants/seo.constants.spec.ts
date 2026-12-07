import { SEO_DEFAULTS, SEO_ROUTES, SeoMeta } from './seo.constants';

describe('SEO_ROUTES y SEO_DEFAULTS', () => {
  const entradas: Array<[string, SeoMeta]> = [
    ['defaults', SEO_DEFAULTS],
    ...Object.entries(SEO_ROUTES).filter(([clave]) => clave !== 'noIndex'),
  ];

  for (const [clave, seo] of entradas) {
    it(`${clave}: título de 60 caracteres o menos y descripción de 155 o menos`, () => {
      expect([...(seo.title ?? '')].length).toBeLessThanOrEqual(60);
      expect([...(seo.description ?? '')].length).toBeLessThanOrEqual(155);
    });

    it(`${clave}: sin palabras corrientes sin tilde`, () => {
      const texto = `${seo.title} ${seo.description}`;
      expect(texto).not.toMatch(/\b(informacion|fisico|fisica|Politica|mas|ninos|jovenes|tecnica)\b/);
    });
  }

  it('la home reutiliza los textos por defecto', () => {
    expect(SEO_ROUTES.home.title).toBe(SEO_DEFAULTS.title);
    expect(SEO_ROUTES.home.description).toBe(SEO_DEFAULTS.description);
  });
});
