import { RenderMode, ServerRoute } from '@angular/ssr';

/**
 * Páginas públicas de moiskimdo.es que se prerenderizan en el build (`outputMode: "static"`, sin servidor Node).
 * `scripts/colocar-prerender.mjs` las saca a `dist/.../prerender/` y comprueba cada una; nginx las sirve solo en el
 * server de moiskimdo.es. Si se añade o se quita una, hay que cambiar también la lista del script y la regex de las
 * dos confs de nginx (el test del script compara esta lista con la suya).
 */
export const RUTAS_PRERENDER = [
  '',
  'aljarafe',
  'sevilla',
  'taekwondo',
  'kickboxing',
  'pilates',
  'defensa-personal-femenina',
  'acondicionamiento-fisico',
  'horarios',
  'eventos',
  'contacto',
  'tarifas',
  'politica-privacidad',
  'politica-cookies',
  'aviso-legal',
] as const;

/** Las 15 públicas, prerenderizadas; todo lo demás (panel, acceso, área de familias, web por plantilla), en el navegador. */
export const serverRoutes: ServerRoute[] = [
  ...RUTAS_PRERENDER.map((path): ServerRoute => ({ path, renderMode: RenderMode.Prerender })),
  { path: '**', renderMode: RenderMode.Client },
];
