// Pruebas del script que coloca y comprueba el prerender. Sin dependencias: npm run test:scripts
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { RUTAS_PRERENDER, TEXTO_MINIMO, colocarPrerender, problemasDePagina } from './colocar-prerender.mjs';

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(SCRIPTS, 'colocar-prerender.mjs');
const RAIZ = join(SCRIPTS, '..');

const TEXTO = 'Clases de artes marciales en Umbrete para niños y adultos. '.repeat(20);

/** Como una página prerenderizada por Angular, en pequeño. */
function pagina(ruta, cambios = {}) {
  const url = `https://moiskimdo.es/${ruta}`;
  const {
    titulo = `Página ${ruta || 'inicio'} | Moi's Kim Do`,
    canonical = `<link rel="canonical" href="${url}">`,
    h1 = `<h1>Título de ${ruta || 'inicio'}</h1>`,
    jsonLd = `<script type="application/ld+json">{"@type":"LocalBusiness"}</script>` +
      `<script type="application/ld+json" data-breadcrumb="true">{"itemListElement":[{"item":"https://moiskimdo.es/"}${
        ruta ? `,{"item":"${url}"}` : ''
      }]}</script>`,
    servidor = ' ng-server-context="ssg"',
    texto = TEXTO,
  } = cambios;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${titulo}</title><base href="/">
${canonical}${jsonLd}<link rel="stylesheet" href="styles-A.css"></head>
<body><script>var x = 1;</script><app-root${servidor}><main id="content">${h1}<p>${texto}</p></main></app-root>
<script id="ng-state" type="application/json">{}</script><script src="main-M.js" type="module"></script></body></html>`;
}

const CASCARA = `<!doctype html><html lang="es"><head><title>Moi's Kim Do</title></head>
<body><app-root></app-root><script src="main-M.js" type="module"></script></body></html>`;

/** Un `dist` como el que deja `ng build` con outputMode static. */
function distDeAngular({ sinCascara = false, quitar = [], cambiar = {}, extra = {} } = {}) {
  const dist = mkdtempSync(join(tmpdir(), 'prerender-'));
  const browser = join(dist, 'browser');
  mkdirSync(join(browser, 'assets'), { recursive: true });
  writeFileSync(join(browser, 'main-M.js'), '');
  writeFileSync(join(browser, 'assets', 'logo.svg'), '<svg/>');
  if (!sinCascara) {
    writeFileSync(join(browser, 'index.csr.html'), CASCARA);
  }
  for (const ruta of RUTAS_PRERENDER) {
    if (quitar.includes(ruta)) {
      continue;
    }
    const carpeta = ruta ? join(browser, ruta) : browser;
    mkdirSync(carpeta, { recursive: true });
    writeFileSync(join(carpeta, 'index.html'), cambiar[ruta] ?? pagina(ruta));
  }
  for (const [relativo, contenido] of Object.entries(extra)) {
    mkdirSync(dirname(join(browser, relativo)), { recursive: true });
    writeFileSync(join(browser, relativo), contenido);
  }
  return dist;
}

function ejecutar(dist) {
  return spawnSync(process.execPath, [SCRIPT, '--dist', dist], { encoding: 'utf8' });
}

/** Ejecuta el script y comprueba que falla con el mensaje y sin tocar el dist. */
function fallaSinTocar(dist, mensaje) {
  const antes = readdirSync(join(dist, 'browser')).sort();
  const r = ejecutar(dist);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, mensaje);
  assert.deepEqual(readdirSync(join(dist, 'browser')).sort(), antes);
  assert.equal(existsSync(join(dist, 'prerender')), false);
}

function conDist(opciones, prueba) {
  const dist = distDeAngular(opciones);
  try {
    prueba(dist);
  } finally {
    rmSync(dist, { recursive: true, force: true });
  }
}

test('la lista es la de app.routes.server.ts, en el mismo orden, y son 15', () => {
  const fuente = readFileSync(join(RAIZ, 'src', 'app', 'app.routes.server.ts'), 'utf8');
  const bloque = /RUTAS_PRERENDER = \[([\s\S]*?)\] as const/.exec(fuente)?.[1];
  assert.ok(bloque, 'RUTAS_PRERENDER en app.routes.server.ts');
  assert.deepEqual([...bloque.matchAll(/'([^']*)'/g)].map((m) => m[1]), RUTAS_PRERENDER);
  assert.equal(RUTAS_PRERENDER.length, 15);
});

test('la lista coincide con la regex de prerender de las dos confs de nginx', () => {
  for (const conf of ['nginx-production.conf', 'nginx-production-http-only.conf']) {
    const texto = readFileSync(join(RAIZ, '..', 'nginx', conf), 'utf8');
    const m = /location ~ \^\/\(([^)]*)\)\$ \{\s*root \/usr\/share\/nginx\/prerender;/.exec(texto);
    assert.ok(m, `${conf}: location de las páginas prerenderizadas`);
    assert.deepEqual(m[1].split('|'), RUTAS_PRERENDER.filter(Boolean), conf);
    assert.match(texto, /location = \/ \{\s*root \/usr\/share\/nginx\/prerender;/, `${conf}: location = / al prerender`);
  }
});

test('bien: coloca las 15 en prerender/, deja la cáscara en browser/index.html y sin carpetas por ruta', () => {
  conDist({}, (dist) => {
    const r = ejecutar(dist);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /15 páginas comprobadas/);
    assert.equal(readFileSync(join(dist, 'prerender', 'index.html'), 'utf8'), pagina(''));
    for (const ruta of RUTAS_PRERENDER.filter(Boolean)) {
      assert.equal(readFileSync(join(dist, 'prerender', ruta, 'index.html'), 'utf8'), pagina(ruta));
      assert.equal(existsSync(join(dist, 'browser', ruta)), false, `sin browser/${ruta}/`);
    }
    assert.equal(readFileSync(join(dist, 'browser', 'index.html'), 'utf8'), CASCARA);
    assert.equal(existsSync(join(dist, 'browser', 'index.csr.html')), false);
    assert.deepEqual(readdirSync(join(dist, 'browser')).sort(), ['assets', 'index.html', 'main-M.js']);
  });
});

test('el caso visto en el informe: «Prerendered 15 static routes», exit 0 y ningún HTML escrito → falla', () => {
  conDist({ sinCascara: true, quitar: RUTAS_PRERENDER }, (dist) => {
    const r = ejecutar(dist);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /falta browser\/index\.csr\.html/);
    for (const ruta of RUTAS_PRERENDER.filter(Boolean)) {
      assert.match(r.stderr, new RegExp(`/${ruta}: falta ${ruta}/index\\.html`));
    }
    assert.match(r.stderr, /\/: falta index\.html/);
  });
});

test('falta una página: falla sin tocar nada', () => {
  conDist({ quitar: ['tarifas'] }, (dist) => fallaSinTocar(dist, /\/tarifas: falta tarifas\/index\.html/));
});

test('sin la cáscara (index.csr.html): falla', () => {
  conDist({ sinCascara: true }, (dist) => fallaSinTocar(dist, /falta browser\/index\.csr\.html/));
});

test('canonical de otra ruta (la de la home en todas): falla', () => {
  const cambiar = { taekwondo: pagina('taekwondo', { canonical: '<link rel="canonical" href="https://moiskimdo.es/">' }) };
  conDist({ cambiar }, (dist) => fallaSinTocar(dist, /\/taekwondo: canonical \["https:\/\/moiskimdo\.es\/"\]/));
});

test('sin canonical o con dos: falla', () => {
  conDist({ cambiar: { aljarafe: pagina('aljarafe', { canonical: '' }) } }, (dist) =>
    fallaSinTocar(dist, /\/aljarafe: canonical \[\]/)
  );
  const doble = '<link rel="canonical" href="https://moiskimdo.es/">' + '<link href="https://moiskimdo.es/pilates" rel="canonical">';
  conDist({ cambiar: { pilates: pagina('pilates', { canonical: doble }) } }, (dist) =>
    fallaSinTocar(dist, /\/pilates: canonical/)
  );
});

test('sin <h1>: falla', () => {
  conDist({ cambiar: { horarios: pagina('horarios', { h1: '<h2>Horarios</h2>' }) } }, (dist) =>
    fallaSinTocar(dist, /\/horarios: sin <h1>/)
  );
});

test('sin JSON-LD, o sin la miga de pan de la ruta: falla', () => {
  conDist({ cambiar: { '': pagina('', { jsonLd: '' }) } }, (dist) => fallaSinTocar(dist, /\/: sin JSON-LD/));
  const soloHome = '<script type="application/ld+json" data-breadcrumb="true">{"item":"https://moiskimdo.es/"}</script>';
  conDist({ cambiar: { eventos: pagina('eventos', { jsonLd: soloHome }) } }, (dist) =>
    fallaSinTocar(dist, /\/eventos: sin el JSON-LD de su miga de pan/)
  );
});

test('<title> vacío o repetido: falla', () => {
  conDist({ cambiar: { contacto: pagina('contacto', { titulo: ' ' }) } }, (dist) =>
    fallaSinTocar(dist, /\/contacto: sin <title>/)
  );
  conDist({ cambiar: { sevilla: pagina('sevilla', { titulo: "Página aljarafe | Moi's Kim Do" }) } }, (dist) =>
    fallaSinTocar(dist, /\/sevilla: mismo <title> que \/aljarafe/)
  );
});

test('la cáscara copiada en lugar de la página (app-root vacío, sin ng-server-context): falla', () => {
  conDist({ cambiar: { kickboxing: CASCARA } }, (dist) => {
    fallaSinTocar(dist, /\/kickboxing: no es del servidor/);
    assert.match(ejecutar(dist).stderr, /\/kickboxing: <app-root> vacío/);
  });
});

test('poco texto visible (página a medio pintar): falla', () => {
  conDist({ cambiar: { 'aviso-legal': pagina('aviso-legal', { texto: 'Cargando…' }) } }, (dist) =>
    fallaSinTocar(dist, new RegExp(`/aviso-legal: poco texto visible \\(\\d+ < ${TEXTO_MINIMO}\\)`))
  );
});

test('una página prerenderizada no prevista (ruta nueva sin añadir a la lista): falla', () => {
  conDist({ extra: { 'nueva/index.html': pagina('nueva') } }, (dist) => {
    const r = ejecutar(dist);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /no previstas en browser\/: nueva\/index\.html/);
  });
});

test('una carpeta de ruta con más ficheros: falla antes de mover', () => {
  conDist({ extra: { 'tarifas/otro.txt': 'x' } }, (dist) => fallaSinTocar(dist, /\/tarifas: browser\/tarifas\/ tiene más ficheros/));
});

test('problemasDePagina: el texto de scripts, estilos y del head no cuenta como visible', () => {
  const html = pagina('pilates', { texto: '' }).replace('<script>var x = 1;</script>', `<script>${'x'.repeat(2000)}</script>`);
  assert.ok(problemasDePagina(html, 'pilates').problemas.some((p) => p.startsWith('poco texto visible')));
});

test('sin el dist: sale con 1', () => {
  const r = spawnSync(process.execPath, [SCRIPT, '--dist', join(tmpdir(), 'no-existe-prerender-xyz')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no existe/);
});

test('colocarPrerender devuelve dónde quedó', () => {
  conDist({}, (dist) => {
    assert.deepEqual(colocarPrerender(dist), { prerender: join(dist, 'prerender'), rutas: 15 });
  });
});
