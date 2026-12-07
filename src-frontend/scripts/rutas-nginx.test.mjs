// El map $spa_conocida de nginx (404 de verdad en moiskimdo.es) frente a las rutas de Angular. Sin dependencias:
// npm run test:scripts. Si se añade una ruta a Angular sin añadirla al map de las dos confs, falla: en producción esa
// ruta respondería 404 (Angular la pintaría igual, pero con el código de «no encontrada»).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
const APP = join(SCRIPTS, '..', 'src', 'app');
const NGINX = join(SCRIPTS, '..', '..', 'nginx');
const CONFS = ['nginx-production.conf', 'nginx-production-http-only.conf'];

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
      if (marco && palabra === 'path') {
        const m = /^\s*:\s*'([^']*)'/.exec(resto);
        if (m) {
          marco.path = m[1];
        }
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

/** El map `$uri $spa_conocida` de una conf, con la semántica de nginx: cadenas exactas primero, luego regex en orden. */
function mapaSpa(conf) {
  const texto = readFileSync(join(NGINX, conf), 'utf8');
  const m = /map \$uri \$spa_conocida \{([^}]*)\}/.exec(texto);
  assert.ok(m, `${conf}: map $uri $spa_conocida`);
  let porDefecto = null;
  const exactas = new Map();
  const regex = [];
  for (const linea of m[1].split('\n')) {
    const limpia = linea.trim();
    if (!limpia || limpia.startsWith('#')) {
      continue;
    }
    const e = /^(\S+)\s+(\S+);$/.exec(limpia);
    assert.ok(e, `${conf}: entrada del map ilegible: ${limpia}`);
    const [, clave, valor] = e;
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

test('las dos confs llevan el mismo map', () => {
  const [a, b] = CONFS.map((conf) => mapaSpa(conf).entradas.map((e) => `${e.clave} ${e.valor}`));
  assert.deepEqual(a, b);
});

test('los hosts de la web por plantilla no usan el map', () => {
  const plantilla = readFileSync(join(NGINX, 'escuelas', '_plantilla.conf.ejemplo'), 'utf8');
  assert.doesNotMatch(plantilla, /spa_conocida/);
});
