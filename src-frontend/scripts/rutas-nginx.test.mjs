// El map $spa_conocida de nginx (404 de verdad en moiskimdo.es) frente a las rutas de Angular. Sin dependencias:
// npm run test:scripts. Si se añade una ruta a Angular sin añadirla al map de las dos confs, falla: en producción esa
// ruta respondería 404 (Angular la pintaría igual, pero con el código de «no encontrada»).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { RUTAS_PRERENDER } from './colocar-prerender.mjs';

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
const APP = join(SCRIPTS, '..', 'src', 'app');
const NGINX = join(SCRIPTS, '..', '..', 'nginx');
const CONFS = ['nginx-production.conf', 'nginx-production-http-only.conf'];

/**
 * Matchers de ruta revisados a mano. `casaBajoUserpage` (app.routes.ts): `/userpage/<lo que sea>`, que el map cubre con
 * `~^/userpage(/.*)?$` y el noindex con `userpage`.
 */
const MATCHERS_CONOCIDOS = ['casaBajoUserpage'];

/** Índice justo después de la cadena que empieza en `i` (comillas simples, dobles o plantilla sin `${}` anidado). */
function finDeCadena(texto, i) {
  const comilla = texto[i];
  for (let j = i + 1; j < texto.length; j++) {
    if (texto[j] === '\\') {
      j++;
    } else if (texto[j] === comilla) {
      return j + 1;
    }
  }
  throw new Error(`cadena sin cerrar en ${i}`);
}

/**
 * Recorre código TS y devuelve un marco por cada objeto literal (`{ … }`), con su `path`, su padre léxico, si lleva
 * `esWebPlantilla` y su `loadChildren`. Con `bloque`, `desde` apunta a un `[` y se para en su cierre.
 */
function marcosDe(texto, desde = 0, bloque = false) {
  const pila = [];
  const marcos = [];
  let profundidad = 0;
  let i = desde;
  while (i < texto.length) {
    const c = texto[i];
    if (c === '/' && texto[i + 1] === '/') {
      const fin = texto.indexOf('\n', i);
      i = fin < 0 ? texto.length : fin;
    } else if (c === '/' && texto[i + 1] === '*') {
      i = texto.indexOf('*/', i) + 2;
    } else if (c === "'" || c === '"' || c === '`') {
      i = finDeCadena(texto, i);
    } else if (c === '{' || c === '[' || c === '(') {
      profundidad++;
      if (c === '{') {
        const marco = { path: null, padre: pila.at(-1) ?? null, plantilla: false, perezoso: null };
        pila.push(marco);
        marcos.push(marco);
      }
      i++;
    } else if (c === '}' || c === ']' || c === ')') {
      profundidad--;
      if (c === '}') {
        pila.pop();
      }
      i++;
      if (bloque && profundidad === 0) {
        break;
      }
    } else if (/[A-Za-z_$]/.test(c) && !/[\w$.]/.test(texto[i - 1] ?? '')) {
      const palabra = /^[A-Za-z_$][\w$]*/.exec(texto.slice(i))[0];
      const resto = texto.slice(i + palabra.length, i + palabra.length + 300);
      const marco = pila.at(-1);
      if (palabra === 'path' && /^\s*:/.test(resto)) {
        // Solo se sabe leer un literal con comilla simple: con comillas dobles, plantilla o variable, la ruta se
        // escaparía del test (y del map de nginx) sin avisar.
        const m = /^\s*:\s*'([^'\\]*)'/.exec(resto);
        assert.ok(m && marco, `path que no es un literal con comilla simple: path${resto.slice(0, 60)}`);
        marco.path = m[1];
      } else if (palabra === 'matcher' && /^\s*:/.test(resto)) {
        // Un matcher decide en código qué URL casan: el test no puede saberlas. Cada uno, revisado a mano.
        const m = /^\s*:\s*([A-Za-z_$][\w$]*)\s*[,}\n]/.exec(resto);
        assert.ok(
          m && MATCHERS_CONOCIDOS.includes(m[1]),
          `matcher sin revisar (añádelo al map de nginx y a MATCHERS_CONOCIDOS): matcher${resto.slice(0, 60)}`
        );
      } else if (marco && palabra === 'esWebPlantilla') {
        marco.plantilla = true;
      } else if (marco && palabra === 'loadChildren') {
        const m = /^\s*:\s*\(\)\s*=>\s*import\(\s*'([^']+)'\s*\)\s*\.then\(\s*\(?\s*(\w+)\s*\)?\s*=>\s*\2\.(\w+)\s*\)/.exec(resto);
        assert.ok(m, `loadChildren con otra forma: ${resto.slice(0, 120)}`);
        marco.perezoso = { modulo: m[1], exportacion: m[3] };
      }
      i += palabra.length;
    } else {
      i++;
    }
  }
  return marcos;
}

/** Une segmentos de ruta de Angular ('' no suma nada). */
const unir = (...partes) => partes.filter(Boolean).join('/');

/**
 * Las rutas completas de una tabla (fichero entero o una exportación `export const X: Routes = [ … ]`), con las hijas
 * declaradas y las perezosas (`loadChildren`) ya prefijadas. Sin `**` ni las de la web por plantilla (`esWebPlantilla`:
 * solo casan con index-plantilla.html, que moiskimdo.es no sirve).
 */
function rutasDe(fichero, exportacion = null, base = '') {
  const texto = readFileSync(fichero, 'utf8');
  let marcos;
  if (exportacion) {
    const m = new RegExp(`export const ${exportacion}\\b[^=]*=\\s*\\[`).exec(texto);
    assert.ok(m, `${exportacion} en ${fichero}`);
    marcos = marcosDe(texto, m.index + m[0].length - 1, true);
  } else {
    marcos = marcosDe(texto);
  }
  const rutas = [];
  for (const marco of marcos) {
    if (marco.path === null || marco.path.includes('**')) {
      continue;
    }
    const cadena = [];
    let plantilla = false;
    for (let m = marco; m; m = m.padre) {
      plantilla ||= m.plantilla;
      if (m.path !== null) {
        cadena.unshift(m.path);
      }
    }
    if (plantilla) {
      continue;
    }
    const ruta = unir(base, ...cadena);
    rutas.push(ruta);
    if (marco.perezoso) {
      const modulo = join(dirname(fichero), `${marco.perezoso.modulo}.ts`);
      rutas.push(...rutasDe(modulo, marco.perezoso.exportacion, ruta));
    }
  }
  return [...new Set(rutas)];
}

const RUTAS_ANGULAR = rutasDe(join(APP, 'app.routes.ts'));

/** URL de ejemplo de una ruta de Angular: cada `:parametro`, un valor real cualquiera. */
const urlDe = (ruta) => `/${ruta.split('/').map((s) => (s.startsWith(':') ? '5' : s)).join('/')}`;

/**
 * Un map de una conf (`map <fuente> <variable> { … }`), con la semántica de nginx: cadenas exactas primero, luego regex
 * en orden. Los valores entre comillas se devuelven sin ellas.
 */
function mapa(conf, cabecera) {
  const texto = readFileSync(join(NGINX, conf), 'utf8');
  const m = new RegExp(`${cabecera.replace(/\$/g, '\\$')} \\{([^}]*)\\}`).exec(texto);
  assert.ok(m, `${conf}: ${cabecera}`);
  let porDefecto = null;
  const exactas = new Map();
  const regex = [];
  for (const linea of m[1].split('\n')) {
    const limpia = linea.trim();
    if (!limpia || limpia.startsWith('#')) {
      continue;
    }
    const e = /^(\S+)\s+("[^"]*"|\S+);$/.exec(limpia);
    assert.ok(e, `${conf}: entrada del map ilegible: ${limpia}`);
    const clave = e[1];
    const valor = e[2].replace(/^"(.*)"$/, '$1');
    if (clave === 'default') {
      porDefecto = valor;
    } else if (clave.startsWith('~*')) {
      regex.push({ clave, re: new RegExp(clave.slice(2), 'i'), valor });
    } else if (clave.startsWith('~')) {
      regex.push({ clave, re: new RegExp(clave.slice(1)), valor });
    } else {
      exactas.set(clave.toLowerCase(), { clave, valor });
    }
  }
  const evaluar = (uri) => {
    const exacta = exactas.get(uri.toLowerCase());
    if (exacta) {
      return exacta;
    }
    return regex.find((r) => r.re.test(uri)) ?? { clave: 'default', valor: porDefecto };
  };
  return { texto, porDefecto, entradas: [...exactas.values(), ...regex], evaluar };
}

const mapaSpa = (conf) => mapa(conf, 'map $uri $spa_conocida');
const HOST_MOISKIMDO = 'moiskimdo.es';
const HOST_PLANTILLA = 'club.example';

/**
 * El map $robots_privado, con la semántica de nginx. Un valor `$variable` (la preinscripción: noindex solo en el
 * server de moiskimdo.es, no en los hosts de escuela) se resuelve con el map de esa variable sobre el host.
 */
function mapaRobots(conf) {
  const privado = mapa(conf, 'map $request_uri $robots_privado');
  const porHost = (variable) => {
    const m = mapa(conf, `map $host ${variable}`);
    return (host) => m.evaluar(host).valor;
  };
  const evaluar = (uri, host = HOST_MOISKIMDO) => {
    const e = privado.evaluar(uri);
    const variable = /^\$(\w+)$/.exec(e.valor);
    return variable ? { ...e, valor: porHost(variable[0])(host) } : e;
  };
  return { ...privado, evaluar };
}

/**
 * Las rutas públicas de moiskimdo.es (sin noindex): las 15 prerenderizadas, la ficha de un evento y las redirecciones
 * de Angular hacia públicas. Todas las demás de Angular son privadas (sesión o enlace con token), incluida
 * `preinscripcion`: Angular ya le pone noindex (SEO_ROUTES.noIndex) y nginx lo repite en la cabecera, porque su HTML
 * sin JavaScript (no está prerenderizada) dice index,follow con el canonical de la home. En los hosts de escuela la
 * preinscripción sí se indexa (está en su sitemap), así que ahí no lleva noindex.
 */
const RUTAS_PUBLICAS = [
  ...RUTAS_PRERENDER,
  'eventos/:eventoId',
  'inicio',
  'eltaekwondo',
  'defensapersonalfemenina',
];

/** Las de la web por plantilla: públicas en los hosts de escuela, que también reciben X-Robots-Tag por el mismo map. */
const RUTAS_PLANTILLA = rutasDe(join(APP, 'web-plantilla', 'web-plantilla.routes.ts'), 'WEB_PLANTILLA_ROUTES');

test('la extracción ve las rutas de primer nivel, las hijas de userpage y las perezosas, sin las de la plantilla', () => {
  for (const ruta of [
    '',
    'taekwondo',
    'eventos/:eventoId',
    'login/google',
    'elegir-escuela',
    'cambiando-escuela',
    'adminpage',
    'alumnosEditar/:id',
    'alumnos/:id/productos',
    'gruposListar/:grupoId/lista',
    'material-examen/:disciplina/:bloque',
    'panel/mi-perfil',
    'userpage',
    'userpage/turnos',
    'userpage/clases',
    'userpage/reto',
    'mis-grupos',
    'mis-grupos/alumnos/:alumnoId',
    'mis-grupos/:grupoId/lista',
    'mis-grupos/:grupoId',
  ]) {
    assert.ok(RUTAS_ANGULAR.includes(ruta), `falta «${ruta}» en ${JSON.stringify(RUTAS_ANGULAR)}`);
  }
  for (const ruta of ['sedes/:slug', 'legales', '**']) {
    assert.ok(!RUTAS_ANGULAR.includes(ruta), `«${ruta}» no es de moiskimdo.es`);
  }
  assert.ok(RUTAS_ANGULAR.length > 70, `solo ${RUTAS_ANGULAR.length} rutas`);
});

for (const conf of CONFS) {
  test(`${conf}: cada ruta de Angular (con hijas y perezosas, con y sin barra final) casa en el map`, () => {
    const { porDefecto, evaluar } = mapaSpa(conf);
    assert.equal(porDefecto, '0');
    const fuera = [];
    for (const ruta of RUTAS_ANGULAR) {
      const urls = ruta ? [urlDe(ruta), `${urlDe(ruta)}/`] : ['/'];
      fuera.push(...urls.filter((url) => evaluar(url).valor !== '1'));
    }
    assert.deepEqual(fuera, [], 'rutas de Angular que nginx respondería con 404');
  });

  test(`${conf}: las rutas inventadas no casan (404)`, () => {
    const { evaluar } = mapaSpa(conf);
    for (const url of [
      '/xyz',
      '/xyz/abc',
      '/adminpage/xyz',
      '/alumnosEditar/5/6',
      '/alumnosEditar5',
      '/eventos/5/6',
      '/mis-grupos/5/lista/x',
      '/userpageX',
      '/Login',
      '/TAEKWONDO',
      '/sedes/umbrete',
      '/legales',
      '/index.php',
      '/wp-admin/',
      '//',
    ]) {
      assert.equal(evaluar(url).valor, '0', `${url} casa con ${evaluar(url).clave}`);
    }
  });

  test(`${conf}: cada entrada del map casa con alguna ruta de Angular (sin restos de rutas quitadas)`, () => {
    const { entradas } = mapaSpa(conf);
    const urls = RUTAS_ANGULAR.map(urlDe);
    const sobran = entradas.filter((e) => !urls.some((url) => (e.re ? e.re.test(url) : e.clave === url)));
    assert.deepEqual(sobran.map((e) => e.clave), []);
  });

  test(`${conf}: el respaldo de la SPA (@csr) da 404 con la cáscara a lo desconocido`, () => {
    const { texto } = mapaSpa(conf);
    const csr = /location @csr \{([^}]*\{[^}]*\}[^}]*)\}/.exec(texto);
    assert.ok(csr, `${conf}: location @csr con su if`);
    assert.match(csr[1], /error_page 404 \/index\.html;/);
    assert.match(csr[1], /if \(\$spa_conocida = 0\) \{\s*return 404;\s*\}/);
    assert.match(csr[1], /try_files \/index\.html =404;/);
    // Ningún try_files manda ya a /index.html a pelo (eso era el 200 para todo): todos pasan por @csr.
    assert.doesNotMatch(texto, /try_files [^;]*\s\/index\.html;/);
    assert.match(texto, /location \/ \{\s*try_files \$uri \$uri\/ @csr;/);
    // La cáscara del 404 sale de location = /index.html: sin `always`, el Cache-Control solo iría en el 200.
    assert.match(
      texto,
      /location = \/index\.html \{[^}]*add_header Cache-Control "no-cache, must-revalidate, max-age=0" always;/
    );
  });
}

test('las rutas públicas existen en Angular (la lista no se queda vieja)', () => {
  assert.deepEqual(RUTAS_PUBLICAS.filter((ruta) => !RUTAS_ANGULAR.includes(ruta)), []);
  for (const ruta of ['sedes/:slug', 'legales', 'eventos/:id']) {
    assert.ok(RUTAS_PLANTILLA.includes(ruta), `falta «${ruta}» de la web por plantilla en ${JSON.stringify(RUTAS_PLANTILLA)}`);
  }
});

for (const conf of CONFS) {
  test(`${conf}: cada ruta privada de Angular lleva X-Robots-Tag noindex (map $robots_privado)`, () => {
    const { evaluar } = mapaRobots(conf);
    const sinNoindex = [];
    for (const ruta of RUTAS_ANGULAR.filter((r) => !RUTAS_PUBLICAS.includes(r))) {
      for (const url of [urlDe(ruta), `${urlDe(ruta)}/`, `${urlDe(ruta)}?x=1`]) {
        if (!/noindex/.test(evaluar(url).valor)) {
          sinNoindex.push(url);
        }
      }
    }
    assert.deepEqual(sinNoindex, [], 'rutas privadas que se podrían indexar');
  });

  test(`${conf}: ni las públicas de moiskimdo.es ni las de la web por plantilla llevan noindex`, () => {
    const { evaluar } = mapaRobots(conf);
    const urls = [...RUTAS_PUBLICAS.map(urlDe), '/eventos/5?x=1', '/llms.txt', '/robots.txt', '/sitemap.xml'];
    assert.deepEqual(
      urls.filter((url) => evaluar(url).valor !== ''),
      [],
      'públicas con noindex'
    );
    const urlsPlantilla = [...RUTAS_PLANTILLA.map(urlDe), '/preinscripcion?x=1', '/preinscripcion/'];
    assert.deepEqual(
      urlsPlantilla.filter((url) => evaluar(url, HOST_PLANTILLA).valor !== ''),
      [],
      'rutas de la web por plantilla con noindex en un host de escuela'
    );
  });

  test(`${conf}: /preinscripcion lleva noindex en moiskimdo.es y no en un host de escuela`, () => {
    const { evaluar } = mapaRobots(conf);
    for (const host of [HOST_MOISKIMDO, `www.${HOST_MOISKIMDO}`]) {
      for (const url of ['/preinscripcion', '/preinscripcion/', '/preinscripcion?x=1', '/Preinscripcion']) {
        assert.match(evaluar(url, host).valor, /noindex/, `${host}${url}`);
      }
    }
    for (const url of ['/preinscripcion', '/preinscripcion/', '/preinscripcion?x=1']) {
      assert.equal(evaluar(url, HOST_PLANTILLA).valor, '', `${HOST_PLANTILLA}${url}`);
    }
    // Parecidas que no son esta ruta: /preinscripciones es otra (privada, del panel, ya con noindex por su propia entrada).
    assert.equal(evaluar('/preinscripcionesX', HOST_MOISKIMDO).valor, '');
    assert.match(evaluar('/preinscripciones', HOST_MOISKIMDO).valor, /noindex/);
  });
}

test('las dos confs llevan el mismo map', () => {
  for (const leer of [mapaSpa, mapaRobots]) {
    const [a, b] = CONFS.map((conf) => leer(conf).entradas.map((e) => `${e.clave} ${e.valor}`));
    assert.deepEqual(a, b);
  }
});

test('los hosts de la web por plantilla no usan el map', () => {
  const plantilla = readFileSync(join(NGINX, 'escuelas', '_plantilla.conf.ejemplo'), 'utf8');
  assert.doesNotMatch(plantilla, /spa_conocida/);
});
