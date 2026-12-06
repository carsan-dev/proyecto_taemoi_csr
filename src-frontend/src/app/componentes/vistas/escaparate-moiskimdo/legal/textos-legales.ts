/** Los tres textos legales de la web de Moiskimdo; cada ruta dice el suyo en `data.legal`. */
export type ClaveLegal = 'privacidad' | 'cookies' | 'aviso';

/** Un punto del texto: el `id` de su h2 y su título tal cual (el índice «En esta página»). */
export interface SeccionLegal {
  readonly id: string;
  readonly titulo: string;
}

export interface TextoLegal {
  readonly clave: ClaveLegal;
  readonly ruta: string;
  /** Texto del chip que lleva a esta página. */
  readonly chip: string;
  readonly titulo: string;
  /** La línea que iba bajo el título en la página de antes. */
  readonly entrada: string;
  readonly secciones: readonly SeccionLegal[];
}

/** «Última actualización» de cada texto: privacidad, 07/12/2026 (apartado «10. Clase de prueba»); cookies y aviso legal, 03/02/2026. */
export const ULTIMA_ACTUALIZACION: Readonly<Record<ClaveLegal, { readonly texto: string; readonly fecha: string }>> = {
  privacidad: { texto: '07/12/2026', fecha: '2026-12-07' },
  cookies: { texto: '03/02/2026', fecha: '2026-02-03' },
  aviso: { texto: '03/02/2026', fecha: '2026-02-03' },
};

/** En el orden de los chips. Los títulos de las secciones son los h2 literales de cada texto. */
export const TEXTOS_LEGALES: readonly TextoLegal[] = [
  {
    clave: 'privacidad',
    ruta: '/politica-privacidad',
    chip: 'Privacidad',
    titulo: 'Política de privacidad',
    entrada: 'Información sobre el tratamiento de datos personales en moiskimdo.es.',
    secciones: [
      { id: 'pr-1', titulo: '1. Responsable del tratamiento' },
      { id: 'pr-2', titulo: '2. Qué datos tratamos' },
      { id: 'pr-3', titulo: '3. Finalidades del tratamiento' },
      { id: 'pr-4', titulo: '4. Base jurídica' },
      { id: 'pr-5', titulo: '5. Destinatarios y encargados' },
      { id: 'pr-6', titulo: '6. Transferencias internacionales' },
      { id: 'pr-7', titulo: '7. Plazos de conservación' },
      { id: 'pr-8', titulo: '8. Derechos' },
      { id: 'pr-9', titulo: '9. Información adicional sobre Google Analytics 4' },
      { id: 'pr-clase-prueba', titulo: '10. Clase de prueba' },
      { id: 'pr-10', titulo: '11. Contacto' },
    ],
  },
  {
    clave: 'cookies',
    ruta: '/politica-cookies',
    chip: 'Cookies',
    titulo: 'Política de cookies',
    entrada: 'Información sobre el uso de cookies en moiskimdo.es y cómo gestionarlas.',
    secciones: [
      { id: 'co-1', titulo: '1. Qué son las cookies' },
      { id: 'co-2', titulo: '2. Tipos de cookies que puede utilizar este sitio' },
      { id: 'co-3', titulo: '3. Cookies de terceros: Google Analytics 4 (GA4)' },
      { id: 'co-4', titulo: '4. Gestión del consentimiento' },
      { id: 'co-5', titulo: '5. Complemento de inhabilitación de Google Analytics (opcional)' },
      { id: 'co-6', titulo: '6. Cómo desactivar o eliminar cookies desde el navegador' },
      { id: 'co-7', titulo: '7. Contacto' },
    ],
  },
  {
    clave: 'aviso',
    ruta: '/aviso-legal',
    chip: 'Aviso legal',
    titulo: 'Aviso legal',
    entrada: 'Información general del sitio web moiskimdo.es y condiciones de uso.',
    secciones: [
      { id: 'av-1', titulo: '1. Identificación del titular' },
      { id: 'av-2', titulo: '2. Objeto' },
      { id: 'av-3', titulo: '3. Condiciones de uso' },
      { id: 'av-4', titulo: '4. Propiedad intelectual e industrial' },
      { id: 'av-5', titulo: '5. Responsabilidad' },
      { id: 'av-6', titulo: '6. Privacidad y cookies' },
      { id: 'av-7', titulo: '7. Legislación aplicable' },
      { id: 'av-8', titulo: '8. Contacto' },
    ],
  },
];
