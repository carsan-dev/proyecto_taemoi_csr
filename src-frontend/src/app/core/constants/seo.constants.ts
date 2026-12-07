export interface SeoMeta {
  title?: string;
  description?: string;
  canonical?: string;
  ogImage?: string;
  noIndex?: boolean;
}

const BASE_URL = 'https://moiskimdo.es';

 export const SEO_DEFAULTS: Required<Pick<SeoMeta, 'title' | 'description' | 'ogImage'>> = {
  title: "Taekwondo y artes marciales en Umbrete | Moi's Kim Do",
  description:
    'Escuela de artes marciales en Umbrete (Sevilla): taekwondo, kickboxing, pilates, defensa personal y acondicionamiento físico. Primera clase gratis.',
  ogImage: `${BASE_URL}/assets/media/fachada_escuela.webp`,
};

export const SEO_ROUTES = {
  home: {
    ...SEO_DEFAULTS,
    canonical: `${BASE_URL}/`,
  },
  aljarafe: {
    title: "Taekwondo y kickboxing en el Aljarafe | Moi's Kim Do",
    description:
      'Escuela en Umbrete (Aljarafe): taekwondo desde 4 años, kickboxing, pilates, defensa personal femenina y acondicionamiento físico. Primera clase gratis.',
    canonical: `${BASE_URL}/aljarafe`,
    ogImage: `${BASE_URL}/assets/media/fachada_escuela.webp`,
  },
  sevilla: {
    title: "Taekwondo y kickboxing cerca de Sevilla | Moi's Kim Do",
    description:
      'Taekwondo, kickboxing, pilates, defensa personal y acondicionamiento físico en Umbrete (Aljarafe), cerca de Sevilla. Sin permanencia. Primera clase gratis.',
    canonical: `${BASE_URL}/sevilla`,
    ogImage: `${BASE_URL}/assets/media/fachada_escuela.webp`,
  },
  taekwondo: {
    title: "Taekwondo en Umbrete para niños y adultos | Moi's Kim Do",
    description:
      "Clases de taekwondo en Umbrete (Aljarafe, Sevilla) para niños desde 4 años, jóvenes y adultos. Iniciación y niveles avanzados. Primera clase gratis.",
    canonical: `${BASE_URL}/taekwondo`,
    ogImage: `${BASE_URL}/assets/media/taekwondo_banner.webp`,
  },
  kickboxing: {
    title: "Kickboxing en Umbrete (Aljarafe) | Moi's Kim Do",
    description:
      "Entrena kickboxing en Umbrete con Moi's Kim Do. Clases seguras y dinámicas para mejorar técnica, forma física y confianza personal.",
    canonical: `${BASE_URL}/kickboxing`,
    ogImage: `${BASE_URL}/assets/media/kickboxing_banner.webp`,
  },
  pilates: {
    title: "Pilates en Umbrete (Aljarafe) | Moi's Kim Do",
    description:
      "Clases de pilates en Umbrete con Moi's Kim Do. Mejora postura, fuerza y movilidad en grupos adaptados a diferentes niveles.",
    canonical: `${BASE_URL}/pilates`,
    ogImage: `${BASE_URL}/assets/media/pilates_suelo.webp`,
  },
  defensaPersonal: {
    title: "Defensa personal femenina en Umbrete | Moi's Kim Do",
    description:
      "Clases de defensa personal femenina en Umbrete con Moi's Kim Do. Trabajo práctico, técnica útil y mejora de la confianza en un entorno seguro.",
    canonical: `${BASE_URL}/defensa-personal-femenina`,
    ogImage: `${BASE_URL}/assets/media/defensa_personal_banner.webp`,
  },
  acondicionamiento: {
    title: "Acondicionamiento físico en Umbrete | Moi's Kim Do",
    description:
      "Clases de acondicionamiento físico en Umbrete con Moi's Kim Do: circuitos de fuerza, resistencia y movilidad, desde 12 años. Viernes y sábados.",
    canonical: `${BASE_URL}/acondicionamiento-fisico`,
    ogImage: `${BASE_URL}/assets/media/acondicionamiento_banner.webp`,
  },
  horarios: {
    title: "Horarios de clases en Umbrete | Moi's Kim Do",
    description:
      'Horarios de taekwondo, kickboxing, pilates, defensa personal y acondicionamiento físico en Umbrete (Sevilla). Clases de lunes a sábado.',
    canonical: `${BASE_URL}/horarios`,
    ogImage: `${BASE_URL}/assets/media/interior_escuela.webp`,
  },
  eventos: {
    title: "Eventos de taekwondo y kickboxing en Umbrete | Moi's Kim Do",
    description:
      "Eventos, competiciones y actividades de taekwondo y kickboxing de Moi's Kim Do en Umbrete, Aljarafe y Sevilla.",
    canonical: `${BASE_URL}/eventos`,
    ogImage: `${BASE_URL}/assets/media/campeonato_andalucia_cadete_2024-04-27.webp`,
  },
  contacto: {
    title: "Contacto y dirección en Umbrete | Moi's Kim Do",
    description:
      "Contacta con Moi's Kim Do en Umbrete (Sevilla): teléfono y dirección para taekwondo, kickboxing, pilates, defensa personal y acondicionamiento físico.",
    canonical: `${BASE_URL}/contacto`,
    ogImage: `${BASE_URL}/assets/media/recepcion_escuela.webp`,
  },
  privacidad: {
    title: "Política de privacidad | Moi's Kim Do",
    description:
      "Información sobre el tratamiento de datos personales y derechos de los usuarios en Moi's Kim Do.",
    canonical: `${BASE_URL}/politica-privacidad`,
    ogImage: `${BASE_URL}/assets/media/fachada_escuela.webp`,
  },
  cookies: {
    title: "Política de cookies | Moi's Kim Do",
    description:
      "Información sobre el uso de cookies y analítica en la web de Moi's Kim Do.",
    canonical: `${BASE_URL}/politica-cookies`,
    ogImage: `${BASE_URL}/assets/media/fachada_escuela.webp`,
  },
  avisoLegal: {
    title: "Aviso legal | Moi's Kim Do",
    description:
      "Información legal y condiciones de uso del sitio web de Moi's Kim Do.",
    canonical: `${BASE_URL}/aviso-legal`,
    ogImage: `${BASE_URL}/assets/media/fachada_escuela.webp`,
  },
  tarifas: {
    title: "Tarifas de artes marciales en Umbrete | Moi's Kim Do",
    description:
      'Tarifas de taekwondo, kickboxing, pilates, defensa personal y acondicionamiento físico en Umbrete: de 20 a 40 €/mes. Primera clase gratis.',
    canonical: `${BASE_URL}/tarifas`,
    ogImage: `${BASE_URL}/assets/media/fachada_escuela.webp`,
  },
  noIndex: {
    noIndex: true,
  },
} satisfies Record<string, SeoMeta>;
