#!/usr/bin/env node
/**
 * Coloca y comprueba las páginas prerenderizadas de moiskimdo.es tras `ng build --configuration=production`
 * (`outputMode: "static"`, `src/app/app.routes.server.ts`).
 *
 * Angular deja la home prerenderizada en `browser/index.html`, la cáscara del navegador en `browser/index.csr.html` y
 * cada página en `browser/<ruta>/index.html`. Este script:
 *   1. comprueba las 15 páginas: existen, son del servidor (`ng-server-context`), con su `<title>` (distinto en cada
 *      una), su canonical `https://moiskimdo.es/<ruta>`, al menos un `<h1>`, su JSON-LD (en las interiores, la miga de
 *      pan con su URL) y texto de verdad, no un `<app-root>` vacío;
 *   2. las saca a `prerender/` (al lado de `browser/`): `prerender/index.html` y `prerender/<ruta>/index.html`;
 *   3. deja la cáscara en `browser/index.html`, como antes del prerender: el panel, el acceso, el área de familias y la
 *      web por plantilla (`generar-index-plantilla.mjs` la lee) siguen igual, y `browser/` no tiene carpetas por ruta
 *      (con ellas, `try_files $uri $uri/` de los hosts de plantilla daría 403).
 *
 * Sale con código distinto de 0 si algo falta o no cuadra. Angular puede decir «Prerendered 15 static routes», salir
 * con 0 y no escribir nada (pasó con un `document` en un constructor): este script es lo que para ese build.
 *
 * Uso: node scripts/colocar-prerender.mjs [--dist <carpeta con browser/>]
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST_POR_DEFECTO = join(RAIZ, 'dist', 'taemoi-angular-front');
const ORIGEN = 'https://moiskimdo.es';

/** Las mismas que `RUTAS_PRERENDER` de `src/app/app.routes.server.ts` (lo comprueba el test). */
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
];

/** Texto visible mínimo de una página (la más corta, /eventos sin datos, ronda los 1.060 caracteres). */
export const TEXTO_MINIMO = 800;

const nombreRuta = (ruta) => `/${ruta}`;

/** Fichero de Angular para la ruta, relativo a `browser/` (y su destino, relativo a `prerender/`). */
export function ficheroDeRuta(ruta) {
  return ruta === '' ? 'index.html' : join(ruta, 'index.html');
}

function atributo(etiqueta, nombre) {
  const m = new RegExp(`\\s${nombre}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(etiqueta);
  return m ? (m[1] ?? m[2] ?? m[3]) : null;
}

/** Texto visible del `<body>`: sin scripts, estilos, plantillas ni etiquetas, con los espacios juntados. */
export function textoVisible(html) {
  const cuerpo = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? '';
  return cuerpo
    .replace(/<(script|style|template|noscript)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Problemas de una página prerenderizada (vacío si está bien). */
export function problemasDePagina(html, ruta) {
  const problemas = [];
  const canonicalEsperado = `${ORIGEN}/${ruta}`;
  if (!/<app-root\b[^>]*\sng-server-context=/i.test(html)) {
    problemas.push('no es del servidor (sin ng-server-context en <app-root>)');
  }
  if (/<app-root\b[^>]*>\s*<\/app-root>/i.test(html)) {
    problemas.push('<app-root> vacío');
  }
  const titulo = /<title>([^<]*)<\/title>/i.exec(html)?.[1]?.trim();
  if (!titulo) {
    problemas.push('sin <title>');
  }
  const canonicals = [...html.matchAll(/<link\b[^>]*>/gi)]
    .map((m) => m[0])
    .filter((l) => atributo(l, 'rel')?.toLowerCase() === 'canonical')
    .map((l) => atributo(l, 'href'));
  if (canonicals.length !== 1 || canonicals[0] !== canonicalEsperado) {
    problemas.push(`canonical ${JSON.stringify(canonicals)} en vez de ["${canonicalEsperado}"]`);
  }
  if (!/<h1\b/i.test(html)) {
    problemas.push('sin <h1>');
  }
  const jsonLd = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(
    (m) => atributo(`<x ${m[1]}>`, 'type')?.toLowerCase() === 'application/ld+json'
  );
  if (jsonLd.length === 0) {
    problemas.push('sin JSON-LD');
  } else if (ruta !== '') {
    const miga = jsonLd.find((m) => /\sdata-breadcrumb\b/i.test(m[1]));
    if (!miga || !miga[2].includes(`"${canonicalEsperado}"`)) {
      problemas.push(`sin el JSON-LD de su miga de pan (${canonicalEsperado})`);
    }
  }
  const texto = textoVisible(html).length;
  if (texto < TEXTO_MINIMO) {
    problemas.push(`poco texto visible (${texto} < ${TEXTO_MINIMO})`);
  }
  return { titulo, problemas };
}

/** Problemas de la cáscara del navegador (la que sirve nginx a todo lo que no es una de las 15). */
export function problemasDeCascara(html) {
  const problemas = [];
  if (/ng-server-context=/i.test(html)) {
    problemas.push('es una página prerenderizada, no la cáscara');
  }
  if (!/<app-root\b[^>]*>\s*<\/app-root>/i.test(html)) {
    problemas.push('sin <app-root></app-root> vacío');
  }
  if (!/<script\b[^>]*\ssrc="[^"]*main-[^"]*\.js"[^>]*>/i.test(html)) {
    problemas.push('sin el script principal (main-….js)');
  }
  return problemas;
}

/** Ficheros `index.html` dentro de subcarpetas de `dir` (no el de la raíz). */
function indicesEnSubcarpetas(dir, base = dir) {
  const encontrados = [];
  for (const nombre of readdirSync(dir)) {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) {
      if (existsSync(join(ruta, 'index.html'))) {
        encontrados.push(join(ruta, 'index.html').slice(base.length + 1).replaceAll('\\', '/'));
      }
      encontrados.push(...indicesEnSubcarpetas(ruta, base));
    }
  }
  return encontrados;
}

/**
 * Comprueba y coloca. Lanza un Error con todos los problemas si algo no cuadra; antes de mover nada comprueba las 15
 * páginas y la cáscara, así que un build fallido no deja el `dist` a medias.
 */
export function colocarPrerender(dist, rutas = RUTAS_PRERENDER) {
  const browser = join(dist, 'browser');
  const prerender = join(dist, 'prerender');
  const cascara = join(browser, 'index.csr.html');
  const errores = [];
  if (!existsSync(browser)) {
    throw new Error(`no existe ${browser}`);
  }
  if (!existsSync(cascara)) {
    errores.push('falta browser/index.csr.html (la cáscara del navegador)');
  } else {
    errores.push(...problemasDeCascara(readFileSync(cascara, 'utf8')).map((p) => `index.csr.html: ${p}`));
  }
  const titulos = new Map();
  for (const ruta of rutas) {
    const fichero = join(browser, ficheroDeRuta(ruta));
    if (!existsSync(fichero)) {
      errores.push(`${nombreRuta(ruta)}: falta ${ficheroDeRuta(ruta).replaceAll('\\', '/')}`);
      continue;
    }
    const { titulo, problemas } = problemasDePagina(readFileSync(fichero, 'utf8'), ruta);
    errores.push(...problemas.map((p) => `${nombreRuta(ruta)}: ${p}`));
    const otros = ruta === '' ? [] : readdirSync(join(browser, ruta)).filter((n) => n !== 'index.html');
    if (otros.length > 0) {
      errores.push(`${nombreRuta(ruta)}: browser/${ruta}/ tiene más ficheros (${otros.join(', ')}) y no se puede quitar`);
    }
    if (titulo) {
      if (titulos.has(titulo)) {
        errores.push(`${nombreRuta(ruta)}: mismo <title> que ${titulos.get(titulo)} («${titulo}»)`);
      } else {
        titulos.set(titulo, nombreRuta(ruta));
      }
    }
  }
  if (errores.length > 0) {
    throw new Error(errores.join('\n'));
  }

  rmSync(prerender, { recursive: true, force: true });
  for (const ruta of rutas) {
    const destino = join(prerender, ficheroDeRuta(ruta));
    mkdirSync(dirname(destino), { recursive: true });
    renameSync(join(browser, ficheroDeRuta(ruta)), destino);
    if (ruta !== '') {
      // Sin la carpeta: en los hosts de plantilla `try_files $uri $uri/` daría 403. Si no está vacía, falla aquí.
      rmdirSync(join(browser, ruta));
    }
  }
  renameSync(cascara, join(browser, 'index.html'));

  const sobrantes = indicesEnSubcarpetas(browser);
  if (sobrantes.length > 0) {
    throw new Error(`quedan páginas prerenderizadas no previstas en browser/: ${sobrantes.join(', ')}`);
  }
  const final = problemasDeCascara(readFileSync(join(browser, 'index.html'), 'utf8'));
  if (final.length > 0) {
    throw new Error(final.map((p) => `browser/index.html: ${p}`).join('\n'));
  }
  return { prerender, rutas: rutas.length };
}

function leerArgumentos(argv) {
  const opciones = { dist: DIST_POR_DEFECTO };
  for (let i = 0; i < argv.length; i += 2) {
    const [clave, valor] = [argv[i], argv[i + 1]];
    if (clave !== '--dist' || !valor) {
      throw new Error(`argumento no válido: ${clave ?? ''}`);
    }
    opciones.dist = resolve(valor);
  }
  return opciones;
}

function principal() {
  try {
    const { dist } = leerArgumentos(process.argv.slice(2));
    const { prerender, rutas } = colocarPrerender(dist);
    console.log(`colocar-prerender: ${rutas} páginas comprobadas en ${prerender}; browser/index.html es la cáscara`);
  } catch (error) {
    console.error(`colocar-prerender: el prerender no vale\n${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}

/** Solo al ejecutarlo (`node scripts/…`), no al importarlo desde la prueba. */
function seEjecutaDirectamente() {
  if (!process.argv[1]) {
    return false;
  }
  const normalizar = (ruta) => (process.platform === 'win32' ? ruta.toLowerCase() : ruta);
  return normalizar(resolve(process.argv[1])) === normalizar(fileURLToPath(import.meta.url));
}

if (seEjecutaDirectamente()) {
  principal();
}
