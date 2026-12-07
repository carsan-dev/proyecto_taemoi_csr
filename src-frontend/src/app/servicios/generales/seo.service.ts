import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Inject, Injectable, Injector, inject, PLATFORM_ID } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { SEO_DEFAULTS, SEO_ROUTES, SeoMeta } from '../../core/constants/seo.constants';
import { hayMetaWebPlantilla } from '../../guards/web-plantilla.guard';
import {
  ClaveDisciplina,
  PREGUNTAS_DISCIPLINA,
} from '../../componentes/vistas/escaparate-moiskimdo/disciplina/preguntas-disciplinas';
import {
  ClaveLocalidad,
  PREGUNTAS_LOCALIDAD,
  textoLlano,
} from '../../componentes/vistas/escaparate-moiskimdo/localidad/preguntas-localidades';
import { PREGUNTAS_TARIFAS } from '../../componentes/vistas/escaparate-moiskimdo/tarifas/preguntas-tarifas';

export interface BreadcrumbItem {
  name: string;
  url: string;
}

type JsonLdSchema = Record<string, unknown>;

@Injectable({
  providedIn: 'root',
})
export class SeoService {
  private readonly defaultRobots =
    'index,follow,max-snippet:-1,max-image-preview:large,max-video-preview:-1';
  private readonly baseUrl = 'https://moiskimdo.es';
  private readonly injector = inject(Injector);
  private nombreEscuela: string | null = null;
  private pidiendoNombre = false;

  private readonly routeBreadcrumbs: Record<string, BreadcrumbItem[]> = {
    '/': [{ name: 'Inicio', url: '/' }],
    '/inicio': [{ name: 'Inicio', url: '/' }],
    '/taekwondo': [
      { name: 'Inicio', url: '/' },
      { name: 'Taekwondo', url: '/taekwondo' },
    ],
    '/aljarafe': [
      { name: 'Inicio', url: '/' },
      { name: 'Aljarafe', url: '/aljarafe' },
    ],
    '/sevilla': [
      { name: 'Inicio', url: '/' },
      { name: 'Sevilla', url: '/sevilla' },
    ],
    '/kickboxing': [
      { name: 'Inicio', url: '/' },
      { name: 'Kickboxing', url: '/kickboxing' },
    ],
    '/pilates': [
      { name: 'Inicio', url: '/' },
      { name: 'Pilates', url: '/pilates' },
    ],
    '/defensa-personal-femenina': [
      { name: 'Inicio', url: '/' },
      { name: 'Defensa Personal Femenina', url: '/defensa-personal-femenina' },
    ],
    '/acondicionamiento-fisico': [
      { name: 'Inicio', url: '/' },
      { name: 'Acondicionamiento Físico', url: '/acondicionamiento-fisico' },
    ],
    '/horarios': [
      { name: 'Inicio', url: '/' },
      { name: 'Horarios', url: '/horarios' },
    ],
    '/eventos': [
      { name: 'Inicio', url: '/' },
      { name: 'Eventos', url: '/eventos' },
    ],
    '/contacto': [
      { name: 'Inicio', url: '/' },
      { name: 'Contacto', url: '/contacto' },
    ],
    '/politica-privacidad': [
      { name: 'Inicio', url: '/' },
      { name: 'Politica de privacidad', url: '/politica-privacidad' },
    ],
    '/politica-cookies': [
      { name: 'Inicio', url: '/' },
      { name: 'Politica de cookies', url: '/politica-cookies' },
    ],
    '/aviso-legal': [
      { name: 'Inicio', url: '/' },
      { name: 'Aviso legal', url: '/aviso-legal' },
    ],
    '/tarifas': [
      { name: 'Inicio', url: '/' },
      { name: 'Tarifas', url: '/tarifas' },
    ],
  };

  constructor(
    private readonly router: Router,
    private readonly title: Title,
    private readonly meta: Meta,
    @Inject(DOCUMENT) private readonly document: Document,
    @Inject(PLATFORM_ID) private readonly platformId: Object,
  ) {
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => {
        this.applyRouteSeo();
      });
  }

  /**
   * ¿Host de una web por plantilla (`index-plantilla.html`)? Entonces no se escribe nada del SEO de Moiskimdo en ninguna
   * ruta (título, meta, canonical, hreflang ni JSON-LD); la plantilla pone el suyo en sus rutas.
   */
  private enHostDePlantilla(): boolean {
    return hayMetaWebPlantilla(this.document);
  }

  private applyRouteSeo(): void {
    const route = this.getDeepestRoute(this.router.routerState.snapshot.root);
    if (this.enHostDePlantilla()) {
      this.aplicarFueraDeLaWebPlantilla(route.data?.['webPlantilla'] === true);
      return;
    }
    // Web por plantilla (fase4-web-plan.md §3.2, punto 7): no se toca nada; la plantilla pone su propio SEO.
    if (route.data?.['webPlantilla'] === true) {
      return;
    }
    const seo = (route.data?.['seo'] as SeoMeta | undefined) ?? {};
    const cleanPath = this.getCleanPath(this.router.url);

    const title = seo.title ?? SEO_DEFAULTS.title;
    const description = seo.description ?? SEO_DEFAULTS.description;
    const ogImage = seo.ogImage ?? SEO_DEFAULTS.ogImage;
    const canonical = seo.canonical ?? this.buildCanonical(this.router.url);
    const robots = seo.noIndex ? 'noindex, nofollow' : this.defaultRobots;

    this.title.setTitle(title);
    this.updateMetaTag('name', 'description', description);
    this.removeMetaTag('name', 'keywords');
    this.updateMetaTag('name', 'robots', robots);
    this.updateMetaTag('name', 'googlebot', robots);
    this.updateMetaTag('property', 'og:title', title);
    this.updateMetaTag('property', 'og:description', description);
    this.updateMetaTag('property', 'og:url', canonical);
    this.updateMetaTag('property', 'og:image', ogImage);
    this.updateMetaTag('property', 'og:image:alt', `Imagen de ${title}`);
    this.updateMetaTag('property', 'og:type', 'website');
    this.updateMetaTag('name', 'twitter:title', title);
    this.updateMetaTag('name', 'twitter:description', description);
    this.updateMetaTag('name', 'twitter:image', ogImage);
    this.updateMetaTag('name', 'twitter:card', 'summary_large_image');

    this.setCanonical(canonical);
    this.setHreflang(canonical);
    this.updateBreadcrumbSchema(cleanPath);
    this.updateRouteSchemas(cleanPath);
  }

  /**
   * Host de plantilla, rutas que NO son de la web pública (login, panel, familias…; decisión 509): título = nombre de
   * la escuela (vacío mientras no se sabe; nunca el de Moiskimdo) y `noindex, nofollow` marcado con `data-web-plantilla`
   * (valor `fuera`). En las rutas de la web pública se quita solo esa meta: manda el SEO de la plantilla.
   */
  private aplicarFueraDeLaWebPlantilla(rutaPublica: boolean): void {
    this.document.head.querySelectorAll('meta[name="robots"][data-web-plantilla="fuera"]').forEach((e) => e.remove());
    if (rutaPublica) {
      return;
    }
    const meta = this.document.createElement('meta');
    meta.setAttribute('name', 'robots');
    meta.setAttribute('content', 'noindex, nofollow');
    meta.setAttribute('data-web-plantilla', 'fuera');
    this.document.head.appendChild(meta);
    this.title.setTitle(this.nombreEscuela ?? '');
    if (this.nombreEscuela === null && !this.pidiendoNombre) {
      this.pidiendoNombre = true;
      // Carga perezosa: el servicio de la marca vive en el chunk del login y no entra en el bundle inicial.
      import('../../componentes/vistas/vista-login/marca-escuela-login.service')
        .then(({ MarcaEscuelaLoginService }) => this.injector.get(MarcaEscuelaLoginService).escuela().subscribe({
          next: (escuela) => {
            this.nombreEscuela = escuela?.nombre?.trim() || null;
            this.pidiendoNombre = false;
            this.reaplicarTituloFuera();
          },
          error: () => (this.pidiendoNombre = false),
        }))
        .catch(() => (this.pidiendoNombre = false));
    }
  }

  /** Llega el nombre: lo pone solo si seguimos fuera de la web pública (la meta nuestra sigue en la cabeza). */
  private reaplicarTituloFuera(): void {
    if (this.nombreEscuela && this.document.head.querySelector('meta[name="robots"][data-web-plantilla="fuera"]')) {
      this.title.setTitle(this.nombreEscuela);
    }
  }

  updateDynamicSeo(config: {
    title: string;
    description: string;
    ogImage?: string;
    canonical?: string;
    breadcrumbs?: BreadcrumbItem[];
    noIndex?: boolean;
    ogType?: 'article' | 'website';
  }): void {
    if (this.enHostDePlantilla()) {
      return;
    }
    const canonical = config.canonical ?? this.buildCanonical(this.router.url);
    const ogImage = config.ogImage ?? SEO_DEFAULTS.ogImage;
    const robots = config.noIndex ? 'noindex, nofollow' : this.defaultRobots;

    this.title.setTitle(config.title);
    this.updateMetaTag('name', 'description', config.description);
    this.removeMetaTag('name', 'keywords');
    this.updateMetaTag('name', 'robots', robots);
    this.updateMetaTag('name', 'googlebot', robots);
    this.updateMetaTag('property', 'og:title', config.title);
    this.updateMetaTag('property', 'og:description', config.description);
    this.updateMetaTag('property', 'og:url', canonical);
    this.updateMetaTag('property', 'og:image', ogImage);
    this.updateMetaTag('property', 'og:image:alt', `Imagen de ${config.title}`);
    this.updateMetaTag('property', 'og:type', config.ogType ?? 'website');
    this.updateMetaTag('name', 'twitter:title', config.title);
    this.updateMetaTag('name', 'twitter:description', config.description);
    this.updateMetaTag('name', 'twitter:image', ogImage);
    this.updateMetaTag('name', 'twitter:card', 'summary_large_image');

    this.setCanonical(canonical);
    this.setHreflang(canonical);

    if (config.breadcrumbs) {
      this.setBreadcrumbSchema(config.breadcrumbs);
    } else {
      this.updateBreadcrumbSchema(this.getCleanPath(this.router.url));
    }

    this.updateRouteSchemas(this.getCleanPath(this.router.url));
  }

  private updateMetaTag(
    attr: 'name' | 'property',
    key: string,
    content: string,
  ): void {
    this.meta.updateTag({ [attr]: key, content }, `${attr}='${key}'`);
  }

  private removeMetaTag(attr: 'name' | 'property', key: string): void {
    this.meta.removeTag(`${attr}='${key}'`);
  }

  private setCanonical(url: string): void {
    let link = this.document.querySelector(
      "link[rel='canonical']",
    ) as HTMLLinkElement | null;
    if (!link) {
      link = this.document.createElement('link');
      link.setAttribute('rel', 'canonical');
      this.document.head.appendChild(link);
    }
    link.setAttribute('href', url);
  }

  private setHreflang(url: string): void {
    this.setOrCreateLink('alternate', 'es-ES', url);
    this.setOrCreateLink('alternate', 'x-default', url);
  }

  private setOrCreateLink(rel: string, hreflang: string, href: string): void {
    let link = this.document.querySelector(
      `link[rel='${rel}'][hreflang='${hreflang}']`
    ) as HTMLLinkElement | null;

    if (!link) {
      link = this.document.createElement('link');
      link.setAttribute('rel', rel);
      link.setAttribute('hreflang', hreflang);
      this.document.head.appendChild(link);
    }

    link.setAttribute('href', href);
  }

  private buildCanonical(url: string): string {
    const cleaned = this.getCleanPath(url);
    if (!cleaned || cleaned === '/') {
      return `${this.baseUrl}/`;
    }
    return `${this.baseUrl}${cleaned}`;
  }

  private getCleanPath(url: string): string {
    return url.split('?')[0].split('#')[0];
  }

  private updateBreadcrumbSchema(path: string): void {
    const breadcrumbs = this.routeBreadcrumbs[path];
    if (breadcrumbs) {
      this.setBreadcrumbSchema(breadcrumbs);
      return;
    }

    this.removeSchemaBySelector('script[data-breadcrumb]');
  }

  private setBreadcrumbSchema(breadcrumbs: BreadcrumbItem[]): void {
    this.removeSchemaBySelector('script[data-breadcrumb]');

    const schema: JsonLdSchema = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: breadcrumbs.map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: item.name,
        item: `${this.baseUrl}${item.url}`,
      })),
    };

    const script = this.document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-breadcrumb', 'true');
    script.textContent = JSON.stringify(schema);
    this.document.head.appendChild(script);
  }

  private updateRouteSchemas(path: string): void {
    this.setRouteSchemas(this.getRouteSchemas(path));
  }

  private getSeoForPath(path: string): SeoMeta | null {
    switch (path) {
      case '/':
      case '/inicio':
        return SEO_ROUTES.home;
      case '/aljarafe':
        return SEO_ROUTES.aljarafe;
      case '/sevilla':
        return SEO_ROUTES.sevilla;
      case '/taekwondo':
        return SEO_ROUTES.taekwondo;
      case '/kickboxing':
        return SEO_ROUTES.kickboxing;
      case '/pilates':
        return SEO_ROUTES.pilates;
      case '/defensa-personal-femenina':
        return SEO_ROUTES.defensaPersonal;
      case '/acondicionamiento-fisico':
        return SEO_ROUTES.acondicionamiento;
      case '/horarios':
        return SEO_ROUTES.horarios;
      case '/eventos':
        return SEO_ROUTES.eventos;
      case '/contacto':
        return SEO_ROUTES.contacto;
      case '/tarifas':
        return SEO_ROUTES.tarifas;
      case '/politica-privacidad':
        return SEO_ROUTES.privacidad;
      case '/politica-cookies':
        return SEO_ROUTES.cookies;
      case '/aviso-legal':
        return SEO_ROUTES.avisoLegal;
      default:
        return null;
    }
  }

  private buildPageSchema(
    path: string,
    config?: {
      type?: string;
      idSuffix?: string;
      mainEntityId?: string;
      about?: JsonLdSchema | JsonLdSchema[];
    },
  ): JsonLdSchema {
    const seo = this.getSeoForPath(path);
    const canonical = seo?.canonical ?? this.buildCanonical(path);
    const schema: JsonLdSchema = {
      '@context': 'https://schema.org',
      '@type': config?.type ?? 'WebPage',
      '@id': `${canonical}#${config?.idSuffix ?? 'webpage'}`,
      name: seo?.title ?? SEO_DEFAULTS.title,
      description: seo?.description ?? SEO_DEFAULTS.description,
      url: canonical,
    };

    if (config?.mainEntityId) {
      schema['mainEntity'] = { '@id': config.mainEntityId };
    } else {
      schema['isPartOf'] = { '@id': `${this.baseUrl}/#club` };
    }

    if (config?.about && (!Array.isArray(config.about) || config.about.length)) {
      schema['about'] = config.about;
    }

    return schema;
  }

  /**
   * Página de localidad: trata del único negocio (`#club` de `index.html`, en Umbrete); no se crea otro por página, que
   * sería fingir una sede. Lleva sus preguntas visibles, palabra por palabra.
   */
  private buildLocationLandingSchemas(clave: ClaveLocalidad): JsonLdSchema[] {
    const path = `/${clave}`;
    return [
      this.buildPageSchema(path, { about: { '@id': `${this.baseUrl}/#club` } }),
      this.buildFaqSchema(
        PREGUNTAS_LOCALIDAD[clave].map((p) => ({ question: p.pregunta, answer: textoLlano(p.respuesta) })),
        path,
      ),
    ];
  }

  private getRouteSchemas(path: string): JsonLdSchema[] {
    switch (path) {
      case '/':
      case '/inicio':
        return [
          this.buildPageSchema('/', {
            mainEntityId: `${this.baseUrl}/#club`,
          }),
          this.buildFaqSchema(
            [
              {
                question: "¿Dónde está la escuela de taekwondo Moi's Kim Do en Umbrete?",
                answer:
                  'Estamos en Calle Parada de la Cigüeña 36, 41806 Umbrete, Sevilla, en el Aljarafe sevillano. Fácil acceso desde Sevilla y municipios cercanos.',
              },
              {
                question: '¿Qué clases de artes marciales ofrecéis en el Aljarafe y Sevilla?',
                answer:
                  'Ofrecemos clases de taekwondo, kickboxing light, pilates balance, defensa personal femenina y acondicionamiento físico para niños, jóvenes y adultos de todos los niveles.',
              },
              {
                question: '¿Hay clases de taekwondo para niños en Umbrete?',
                answer:
                  'Sí, tenemos grupos específicos para niños desde 4 años, jóvenes y adultos. Cada grupo está adaptado por edad y nivel de experiencia.',
              },
              {
                question: '¿Cuál es el horario de las clases de artes marciales?',
                answer:
                  'Lunes 17:00-21:05; martes 10:00-11:15 y 17:00-20:30; miércoles 17:00-21:05; jueves 10:00-11:15 y 17:00-20:00; viernes 19:00-20:30; sábado 10:00-11:30. Consulta los horarios específicos de cada deporte en nuestra web.',
              },
              {
                question: '¿Cuánto cuestan las clases de taekwondo o kickboxing?',
                answer:
                  'Las cuotas van de 20 a 40 € al mes según la edad y la modalidad: taekwondo desde 30 € y kickboxing 32 €. Hay descuentos familiares y la primera clase es gratis.',
              },
              {
                question: '¿Necesito experiencia previa para apuntarme?',
                answer:
                  'No, aceptamos alumnos de todos los niveles. Tenemos grupos de iniciación donde empezamos desde cero con atención personalizada.',
              },
            ],
            '/',
          ),
        ];
      case '/aljarafe':
        return this.buildLocationLandingSchemas('aljarafe');
      case '/sevilla':
        return this.buildLocationLandingSchemas('sevilla');
      case '/taekwondo':
        return [
          this.buildPageSchema('/taekwondo'),
          this.buildSportsServiceSchema(
            '/taekwondo',
            'Taekwondo',
            SEO_ROUTES.taekwondo.title ?? SEO_DEFAULTS.title,
            SEO_ROUTES.taekwondo.description ?? SEO_DEFAULTS.description,
          ),
          this.buildFaqSchema(this.preguntasDisciplina('taekwondo'), '/taekwondo'),
        ];
      case '/kickboxing':
        return [
          this.buildPageSchema('/kickboxing'),
          this.buildSportsServiceSchema(
            '/kickboxing',
            'Kickboxing',
            SEO_ROUTES.kickboxing.title ?? SEO_DEFAULTS.title,
            SEO_ROUTES.kickboxing.description ?? SEO_DEFAULTS.description,
          ),
          this.buildFaqSchema(this.preguntasDisciplina('kickboxing'), '/kickboxing'),
        ];
      case '/pilates':
        return [
          this.buildPageSchema('/pilates'),
          this.buildSportsServiceSchema(
            '/pilates',
            'Pilates',
            SEO_ROUTES.pilates.title ?? SEO_DEFAULTS.title,
            SEO_ROUTES.pilates.description ?? SEO_DEFAULTS.description,
          ),
          this.buildFaqSchema(this.preguntasDisciplina('pilates'), '/pilates'),
        ];
      case '/defensa-personal-femenina':
        return [
          this.buildPageSchema('/defensa-personal-femenina'),
          this.buildSportsServiceSchema(
            '/defensa-personal-femenina',
            'Defensa Personal Femenina',
            SEO_ROUTES.defensaPersonal.title ?? SEO_DEFAULTS.title,
            SEO_ROUTES.defensaPersonal.description ?? SEO_DEFAULTS.description,
          ),
          this.buildFaqSchema(this.preguntasDisciplina('defensa'), '/defensa-personal-femenina'),
        ];
      case '/acondicionamiento-fisico':
        return [
          this.buildPageSchema('/acondicionamiento-fisico'),
          this.buildSportsServiceSchema(
            '/acondicionamiento-fisico',
            'Acondicionamiento Físico',
            SEO_ROUTES.acondicionamiento.title ?? SEO_DEFAULTS.title,
            SEO_ROUTES.acondicionamiento.description ?? SEO_DEFAULTS.description,
          ),
          this.buildFaqSchema(this.preguntasDisciplina('acondicionamiento'), '/acondicionamiento-fisico'),
        ];
      case '/horarios':
        return [
          this.buildPageSchema('/horarios', {
            about: [
              { '@type': 'Thing', name: 'Taekwondo' },
              { '@type': 'Thing', name: 'Kickboxing' },
              { '@type': 'Thing', name: 'Pilates' },
              { '@type': 'Thing', name: 'Defensa Personal Femenina' },
              { '@type': 'Thing', name: 'Acondicionamiento Físico' },
            ],
          }),
        ];
      case '/tarifas':
        return [
          this.buildPageSchema('/tarifas'),
          this.buildFaqSchema(
            PREGUNTAS_TARIFAS.map((p) => ({ question: p.pregunta, answer: p.respuesta })),
            '/tarifas',
          ),
        ];
      case '/contacto':
        return [
          this.buildPageSchema('/contacto', {
            type: 'ContactPage',
            idSuffix: 'contact',
            mainEntityId: `${this.baseUrl}/#club`,
          }),
        ];
      case '/eventos':
        return [
          this.buildPageSchema('/eventos', {
            type: 'CollectionPage',
            idSuffix: 'collection',
            about: [
              { '@type': 'Thing', name: 'Taekwondo' },
              { '@type': 'Thing', name: 'Kickboxing' },
              { '@type': 'Place', name: 'Umbrete' },
              { '@type': 'Place', name: 'Sevilla' },
            ],
          }),
        ];
      default:
        return [];
    }
  }

  private buildSportsServiceSchema(
    path: string,
    serviceType: string,
    name: string,
    description: string,
  ): JsonLdSchema {
    return {
      '@context': 'https://schema.org',
      '@type': 'Service',
      '@id': `${this.baseUrl}${path}#service`,
      name,
      description,
      serviceType,
      provider: { '@id': `${this.baseUrl}/#club` },
      areaServed: this.getAreaServed(),
      url: `${this.baseUrl}${path}`,
      offers: {
        '@type': 'Offer',
        url: `${this.baseUrl}/contacto`,
        availability: 'https://schema.org/InStock',
      },
    };
  }

  /** Las preguntas visibles de la página de disciplina, palabra por palabra (Google pide que coincidan). */
  private preguntasDisciplina(clave: ClaveDisciplina): Array<{ question: string; answer: string }> {
    return PREGUNTAS_DISCIPLINA[clave].map((p) => ({ question: p.pregunta, answer: p.respuesta }));
  }

  private buildFaqSchema(
    questions: Array<{
      question: string;
      answer: string;
    }>,
    path: string,
  ): JsonLdSchema {
    const faqId =
      path === '/' ? `${this.baseUrl}/#faq` : `${this.baseUrl}${path}#faq`;

    return {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      '@id': faqId,
      mainEntity: questions.map((entry) => ({
        '@type': 'Question',
        name: entry.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: entry.answer,
        },
      })),
    };
  }

  private getAreaServed(): JsonLdSchema[] {
    // Igual que el `areaServed` de `#club` en `index.html`; los pueblos, confirmados por el propietario (05/12/2026)
    // y ampliados el 07/12/2026 con los de la pregunta de distancias de Aljarafe.
    return [
      { '@type': 'City', name: 'Umbrete' },
      { '@type': 'City', name: 'Sevilla' },
      { '@type': 'AdministrativeArea', name: 'Aljarafe' },
      { '@type': 'AdministrativeArea', name: 'Provincia de Sevilla' },
      { '@type': 'AdministrativeArea', name: 'Andalucía' },
      { '@type': 'City', name: 'Bollullos de la Mitación' },
      { '@type': 'City', name: 'Benacazón' },
      { '@type': 'City', name: 'Espartinas' },
      { '@type': 'City', name: 'Villanueva del Ariscal' },
      { '@type': 'City', name: 'Sanlúcar la Mayor' },
      { '@type': 'City', name: 'Olivares' },
      { '@type': 'City', name: 'Huévar del Aljarafe' },
      { '@type': 'City', name: 'Gines' },
      { '@type': 'City', name: 'Bormujos' },
      { '@type': 'City', name: 'Castilleja de la Cuesta' },
      { '@type': 'City', name: 'Mairena del Aljarafe' },
      { '@type': 'City', name: 'Carrión de los Céspedes' },
      { '@type': 'City', name: 'Pilas' },
    ];
  }

  private setRouteSchemas(schemas: JsonLdSchema[]): void {
    this.removeSchemasBySelector('script[data-route-schema]');

    schemas.forEach((schema, index) => {
      const script = this.document.createElement('script');
      script.type = 'application/ld+json';
      script.setAttribute('data-route-schema', `${index}`);
      script.textContent = JSON.stringify(schema);
      this.document.head.appendChild(script);
    });
  }

  private removeSchemaBySelector(selector: string): void {
    const script = this.document.querySelector(selector);
    if (script) {
      script.remove();
    }
  }

  private removeSchemasBySelector(selector: string): void {
    this.document
      .querySelectorAll(selector)
      .forEach((element) => element.remove());
  }

  private getDeepestRoute(
    route: ActivatedRouteSnapshot,
  ): ActivatedRouteSnapshot {
    let current = route;
    while (current.firstChild) {
      current = current.firstChild;
    }
    return current;
  }

  setEventSchema(config: {
    name: string;
    description: string;
    image?: string;
    url: string;
    startDate?: string;
    endDate?: string;
  }): void {
    if (this.enHostDePlantilla() || !isPlatformBrowser(this.platformId)) {
      return;
    }

    this.removeSchemaBySelector('script[data-event-schema]');

    const schema: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'Event',
      name: config.name,
      description: config.description,
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      eventStatus: 'https://schema.org/EventScheduled',
      location: {
        '@type': 'Place',
        name: "Moi's Kim Do",
        address: {
          '@type': 'PostalAddress',
          streetAddress: 'Calle Parada de la Cigüeña 36',
          addressLocality: 'Umbrete',
          addressRegion: 'Sevilla',
          postalCode: '41806',
          addressCountry: 'ES',
        },
      },
      organizer: {
        '@type': 'Organization',
        name: "Moi's Kim Do",
        url: 'https://moiskimdo.es',
      },
    };

    if (config.image) {
      schema['image'] = [config.image];
    }
    if (config.startDate) {
      schema['startDate'] = config.startDate;
    }
    if (config.endDate) {
      schema['endDate'] = config.endDate;
    }

    schema['url'] = `${this.baseUrl}${config.url}`;

    const script = this.document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-event-schema', 'true');
    script.textContent = JSON.stringify(schema);
    this.document.head.appendChild(script);
  }

  removeEventSchema(): void {
    if (this.enHostDePlantilla()) {
      return;
    }
    this.removeSchemaBySelector('script[data-event-schema]');
  }

  setReviewsSchema(
    reviews: Array<{
      author: string;
      rating: number;
      text: string;
      date?: string;
    }>,
  ): void {
    if (this.enHostDePlantilla() || !isPlatformBrowser(this.platformId)) {
      return;
    }

    this.removeSchemaBySelector('script[data-reviews-schema]');

    const reviewSchemas = reviews.map((review) => ({
      '@type': 'Review',
      author: {
        '@type': 'Person',
        name: review.author,
      },
      reviewRating: {
        '@type': 'Rating',
        ratingValue: review.rating,
        bestRating: 5,
        worstRating: 1,
      },
      reviewBody: review.text,
      ...(review.date && { datePublished: review.date }),
    }));

    const schema: JsonLdSchema = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@id': 'https://moiskimdo.es/#club',
          review: reviewSchemas,
        },
      ],
    };

    const script = this.document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-reviews-schema', 'true');
    script.textContent = JSON.stringify(schema);
    this.document.head.appendChild(script);
  }
}
