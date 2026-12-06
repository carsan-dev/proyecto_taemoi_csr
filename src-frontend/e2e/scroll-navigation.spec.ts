import { expect, Page, test } from '@playwright/test';

const apiUrl = process.env['E2E_API_URL'] ?? 'http://localhost:8080/api';
const adminEmail = process.env['E2E_ADMIN_EMAIL'] ?? 'e2e-admin@taemoi.test';
const adminPassword =
  process.env['E2E_ADMIN_PASSWORD'] ?? 'E2e-Scroll-Only-2026!';

async function expectScrollNear(
  page: Page,
  expected: number,
  tolerance = 12,
): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate((target) => Math.abs(window.scrollY - target), expected),
      { timeout: 5_000 },
    )
    .toBeLessThanOrEqual(tolerance);
}

async function expectElementTopNear(
  page: Page,
  selector: string,
  expected: number,
  tolerance = 12,
): Promise<void> {
  await expect
    .poll(
      () =>
        page
          .locator(selector)
          .evaluate(
            (element, target) =>
              Math.abs(element.getBoundingClientRect().top - target),
            expected,
          ),
      { timeout: 5_000 },
    )
    .toBeLessThanOrEqual(tolerance);
}

async function expectAnchorVisibleBelowFixedHeader(
  page: Page,
  selector: string,
): Promise<void> {
  await expect
    .poll(
      async () =>
        page.locator(selector).evaluate((element) => {
          const targetTop = element.getBoundingClientRect().top;
          const headers = Array.from(
            document.querySelectorAll<HTMLElement>(
              [
                '.header-anonimo.fixed-header',
                '.header-user.fixed-header',
                '.admin-top-navbar',
                'header.fixed-header',
                // Cabecera fija (sticky) de la web pública de Moiskimdo.
                'header.cabecera',
                '.navbar.fixed-top',
                '.navbar.sticky-top',
              ].join(','),
            ),
          ).filter((header) => {
            const style = getComputedStyle(header);
            return style.display !== 'none' && style.visibility !== 'hidden';
          });
          const visibleHeaderBottom = headers
            .filter((header) => !header.classList.contains('is-hidden'))
            .reduce(
              (bottom, header) =>
                Math.max(bottom, header.getBoundingClientRect().bottom),
              0,
            );
          const reservedHeaderHeight = headers.reduce(
            (height, header) =>
              Math.max(height, header.getBoundingClientRect().height),
            0,
          );

          // ±1 px de margen por el redondeo subpíxel (en móvil, con DPR
          // fraccionario, un scroll-margin de cabecera + 16 queda en 76,45).
          return (
            targetTop >= Math.max(0, visibleHeaderBottom) - 1 &&
            targetTop <=
              Math.max(visibleHeaderBottom, reservedHeaderHeight) + 16 + 1
          );
        }),
      { timeout: 5_000 },
    )
    .toBe(true);
}

/**
 * Recorre la página de arriba abajo, medio viewport cada vez, hasta que su
 * altura deja de crecer, y la deja en el fondo. La home renderiza contenido
 * diferido al entrar cada bloque en el viewport (un salto directo al fondo se
 * salta los intermedios), y eso la alarga; sin esto se mediría un fondo o una
 * posición de ancla que cambian a mitad de la prueba.
 */
async function scrollToSettledBottom(page: Page): Promise<void> {
  let lastHeight = 0;
  await expect(async () => {
    const height = await page.evaluate(async () => {
      const frame = () =>
        new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const step = Math.max(1, Math.floor(window.innerHeight / 2));
      for (
        let y = 0;
        y < document.documentElement.scrollHeight;
        y += step
      ) {
        window.scrollTo(0, y);
        await frame();
        await frame();
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      window.scrollTo(0, document.documentElement.scrollHeight);
      return document.documentElement.scrollHeight;
    });
    const stable = height === lastHeight;
    lastHeight = height;
    expect(stable).toBe(true);
  }).toPass({ intervals: [500], timeout: 20_000 });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('cookieConsent', 'rejected');
    // La introducción animada de la home («Maki te recibe») tapa la página la
    // primera vez en la sesión; se marca como vista para medir el scroll real.
    window.sessionStorage.setItem('moiskimdo.escaparate.intro-vista', '1');
  });
});

async function loginAsAdmin(page: Page): Promise<void> {
  const response = await page.request.post(`${apiUrl}/auth/signin`, {
    data: { email: adminEmail, contrasena: adminPassword, rememberMe: false },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
}

async function createStudent(
  page: Page,
  suffix: string,
): Promise<{ id: number; nombre: string }> {
  const today = new Date().toISOString().slice(0, 10);
  const nombre = `Scroll${suffix.replace(/[^a-z0-9]/gi, '').slice(-16)}`;
  const student = {
    nombre,
    apellidos: 'Playwright',
    fechaNacimiento: '2000-01-01',
    nif: null,
    direccion: 'Calle E2E 1',
    telefono: 612345678,
    telefono2: null,
    email: `${suffix.replace(/[^a-z0-9]/gi, '').toLowerCase()}@e2e.taemoi.test`,
    autorizacionWeb: true,
    tieneDiscapacidad: false,
    aptoParaExamen: false,
    deportesInicial: [
      {
        deporte: 'TAEKWONDO',
        grado: 'BLANCO',
        fechaGrado: today,
        fechaAlta: today,
        fechaAltaInicial: today,
        tipoTarifa: 'ADULTO',
        cuantiaTarifa: 35,
        competidor: false,
        tieneLicencia: false,
      },
    ],
  };
  const response = await page.request.post(`${apiUrl}/alumnos/crear`, {
    multipart: { nuevo: JSON.stringify(student) },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  const created = await response.json();
  return { id: Number(created.id), nombre };
}

test('una ruta nueva empieza arriba y Atrás restaura el fondo de la página', async ({
  page,
}) => {
  await page.goto('/');
  // La home tiene otros <footer> dentro de sus bloques (reseñas); el pie de la
  // página es footer.pie.
  const footer = page.locator('footer.pie');
  await expect(footer).toBeVisible();
  await scrollToSettledBottom(page);
  const previousY = await page.evaluate(() => window.scrollY);
  expect(previousY).toBeGreaterThan(500);

  await footer.locator('a[href="/contacto"]').click();
  await expect(page).toHaveURL(/\/contacto$/);
  await expectScrollNear(page, 0);

  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expectScrollNear(page, previousY, 120);
});

test('la navegación a anclas descuenta la cabecera fija', async ({ page }) => {
  await page.goto('/');
  // «Pide tu clase gratis» de la portada lleva al panel de reserva (#reserva),
  // el ancla de la home, con la cabecera fija (sticky) por encima.
  await expect(page.locator('#reserva')).toBeAttached();
  // El contenido diferido que hay por encima de #reserva se renderiza a mitad
  // del scroll suave y desplaza el ancla. Se materializa antes de hacer clic
  // para medir el descuento de la cabecera y no la carga diferida.
  await scrollToSettledBottom(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expectScrollNear(page, 0);
  await page
    .locator('app-escaparate-puerta')
    .getByRole('button', { name: 'Pide tu clase gratis' })
    .click();

  await expectAnchorVisibleBelowFixedHeader(page, '#reserva');
});

test('un cambio exclusivo de query params conserva el viewport', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto('/alumnosListar');
  await expect(
    page.getByRole('heading', { name: 'Alumnos', exact: true }),
  ).toBeVisible();
  await expect(page.locator('pn-esqueleto[aria-busy="true"]')).toHaveCount(0);
  await page.evaluate(() => {
    const container = document.querySelector('.alumnos__pagina');
    if (!container) {
      throw new Error('Student page container not found');
    }
    const anchor = document.createElement('div');
    anchor.dataset['scrollAnchor'] = 'e2e-query-context';
    anchor.style.height = '1px';
    const spacer = document.createElement('div');
    spacer.style.height = '1800px';
    spacer.dataset['e2eSpacer'] = 'true';
    container.append(anchor, spacer);
    const anchorTop = window.scrollY + anchor.getBoundingClientRect().top;
    window.scrollTo(0, Math.max(0, anchorTop - 160));
  });
  const contextAnchor = '[data-scroll-anchor="e2e-query-context"]';
  const previousTop = await page
    .locator(contextAnchor)
    .evaluate((element) => element.getBoundingClientRect().top);

  await page
    .getByRole('button', { name: 'Solo aptos', exact: true })
    .evaluate((button: HTMLElement) => button.click());
  await expect(page).toHaveURL(/aptoParaExamen=true/);
  await expectElementTopNear(page, contextAnchor, previousTop);
});

test('guardar un alumno restaura su sección mientras el toast sigue visible', async ({
  page,
}, testInfo) => {
  await loginAsAdmin(page);
  const suffix = `${Date.now()}-${testInfo.project.name}-${testInfo.workerIndex}`;
  const student = await createStudent(page, suffix);

  try {
    await page.goto(`/alumnosEditar/${student.id}`);
    await page.getByRole('tab', { name: 'Datos y contacto', exact: true }).click();
    const section = page.getByRole('region', { name: 'Información personal', exact: true });
    await expect(section).toBeVisible();
    await section.scrollIntoViewIfNeeded();
    await section.getByRole('button', { name: /Editar$/ }).click();
    await section.getByRole('textbox', { name: 'Nombre', exact: true }).fill(`${student.nombre}Editado`);
    const previousTop = await section.evaluate(
      (element) => element.getBoundingClientRect().top,
    );

    const update = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        response.url() === `${apiUrl}/alumnos/${student.id}`,
    );
    await page.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
    expect((await update).ok()).toBeTruthy();

    await expect(page.getByRole('region', { name: 'Avisos', exact: true })).toBeVisible();
    await expectElementTopNear(
      page,
      '#alumno-informacion-personal',
      previousTop,
      16,
    );
    await expect(section).toContainText(`${student.nombre}Editado`);
  } finally {
    await page.request
      .delete(`${apiUrl}/alumnos/${student.id}`, { timeout: 5_000 })
      .catch(() => undefined);
  }
});

test('la confirmación de preinscripción sube al resultado tras el render', async ({
  page,
}) => {
  await page.route('**/api/preinscripciones/public/temporada', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ temporada: '2026-2027' }),
    }),
  );
  await page.route('**/api/preinscripciones/public/grupos/TAEKWONDO*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: 1,
          rangoEdadMin: 0,
          rangoEdadMax: 99,
          turnos: [
            {
              id: 11,
              diaSemana: 'Lunes',
              horaInicio: '18:00',
              horaFin: '19:00',
              completo: false,
            },
          ],
        },
      ]),
    }),
  );
  await page.route(
    '**/api/preinscripciones/public/configuracion/TAEKWONDO',
    (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          deporte: 'TAEKWONDO',
          version: 1,
          contenido: {
            importes: 'Cuota de prueba',
            normas: Array.from({ length: 12 }, (_, i) => `Norma ${i + 1}`),
          },
        }),
      }),
  );
  await page.route('**/api/preinscripciones', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        plazaAsignada: true,
        referencia: 'E2E-SCROLL',
        tokenDocumento: 'token-e2e',
      }),
    });
  });

  await page.goto('/preinscripcion');
  await page.locator('[formcontrolname="nombre"]').fill('Persona');
  await page.locator('[formcontrolname="apellidos"]').fill('E2E');
  await page.locator('[formcontrolname="dni"]').fill('12345678Z');
  await page.locator('[formcontrolname="fechaNacimiento"]').fill('1990-01-01');
  await page.locator('[formcontrolname="direccion"]').fill('Calle E2E 1');
  await page.locator('[formcontrolname="telefono"]').fill('612345678');
  await page
    .locator('[formcontrolname="email"]')
    .fill('preinscripcion@e2e.taemoi.test');
  const disabilityNo = page
    .locator('label.chip')
    .filter({ has: page.locator('input[formcontrolname="tieneDiscapacidad"]') })
    .filter({ hasText: /^No$/ });
  // En las fichas (chips) el radio cubre la etiqueta y recibe el clic.
  await disabilityNo.locator('input').check();
  await expect(disabilityNo.locator('input')).toBeChecked();
  await page.locator('[formcontrolname="deporte"]').selectOption('TAEKWONDO');
  await page.locator('.opcion-turno input[type="checkbox"]').check();

  const rules = page.locator('.normas-contenido');
  await expect(rules).toBeVisible();
  await rules.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
    element.dispatchEvent(new Event('scroll'));
  });
  await page.locator('[formcontrolname="aceptacionNormas"]').check();
  await page.locator('[formcontrolname="firmanteNombre"]').fill('Persona E2E');

  const canvas = page.locator('canvas#p-firma');
  // La firma está al final del formulario: se trae al viewport para que el
  // trazo del ratón caiga sobre ella.
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + 20, box!.y + 30);
  await page.mouse.down();
  await page.mouse.move(box!.x + 120, box!.y + 70, { steps: 5 });
  await page.mouse.up();

  await page.getByRole('button', { name: 'Enviar preinscripción' }).click();
  await expect(
    page.getByRole('heading', { name: 'Plaza asignada' }),
  ).toBeVisible();
  await expectScrollNear(page, 0);
  await expect(page.locator('#h2-resultado')).toBeFocused();
});

test('abrir y cerrar overlays bloquea y restaura el viewport real', async ({
  page,
}) => {
  // La web pública nueva ya no abre un modal desde /horarios: el overlay que
  // bloquea el viewport es el visor a pantalla completa del detalle de un
  // evento («Ampliar el cartel»). El evento se sirve desde aquí.
  await page.route('**/api/eventos/9001', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 9001,
        titulo: 'Evento E2E',
        descripcion: 'Evento para comprobar el bloqueo del scroll.',
        fechaEvento: '2026-12-20',
        fotoEvento: {
          id: 1,
          nombre: 'cartel-e2e.webp',
          url: '/assets/media/logo-moiskimdo-224.webp',
        },
        documentos: [],
        numeroFotos: 0,
      }),
    }),
  );
  await page.goto('/eventos/9001');
  const poster = page.getByRole('button', {
    name: 'Ampliar el cartel: Evento E2E',
  });
  await expect(poster).toBeVisible();
  // Se espera a que acaben las animaciones finitas de entrada del cartel y sus
  // ancestros: si se mide o se hace clic durante ellas, Playwright ve el
  // elemento «not stable» y fuerza un scroll que invalida la referencia.
  await poster.evaluate(async (element) => {
    const finite = document.getAnimations().filter((animation) => {
      const target = (animation.effect as KeyframeEffect | null)?.target;
      return (
        target instanceof Element &&
        target.contains(element) &&
        animation.effect!.getComputedTiming().iterations !== Infinity
      );
    });
    await Promise.all(finite.map((animation) => animation.finished));
  });
  // Se parte de la página desplazada para que la restauración sea observable.
  await page.evaluate(() => window.scrollTo(0, 200));
  await expectScrollNear(page, 200, 1);
  const previousY = await page.evaluate(() => window.scrollY);
  await poster.click();

  const viewer = page.getByRole('dialog', { name: 'Cartel del evento Evento E2E' });
  await expect(viewer).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.body).position))
    .toBe('fixed');
  await viewer.getByRole('button', { name: 'Cerrar el visor' }).click();
  await expect(viewer).toBeHidden();
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.body).position))
    .not.toBe('fixed');
  await expectScrollNear(page, previousY);
});

// La cabecera de la web pública nueva es sticky (no se oculta al bajar) y su
// menú móvil es un desplegable bajo ella, sin bloqueo del scroll: el bloqueo
// contabilizado lo cubre el visor de «abrir y cerrar overlays». Aquí se
// comprueba que abrir y cerrar el menú deja el viewport donde estaba.
test('el menú móvil se abre y se cierra sin mover el scroll', async ({
  page,
}, testInfo) => {
  test.skip(
    !testInfo.project.name.includes('mobile'),
    'Solo aplica al menú móvil',
  );
  await page.goto('/');
  const header = page.locator('header.cabecera');
  await expect(header).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 500));
  await expectScrollNear(page, 500, 1);
  // El mismo botón dice «Menú» cerrado y «Cerrar» abierto.
  const menuButton = header.locator('button.boton-menu');
  const openMenu = header.getByRole('button', { name: 'Menú', exact: true });
  await expect(openMenu).toBeVisible();
  await expect
    .poll(() =>
      openMenu.evaluate((button) => {
        const rect = button.getBoundingClientRect();
        return rect.top >= -1 && rect.bottom <= window.innerHeight + 1;
      }),
    )
    .toBe(true);
  const previousY = await page.evaluate(() => window.scrollY);
  expect(previousY).toBeGreaterThan(100);
  await openMenu.click();
  const panel = page.locator('#menu-movil');
  await expect(panel).toBeVisible();
  await expect(menuButton).toHaveAttribute('aria-expanded', 'true');
  await expectScrollNear(page, previousY);

  await header.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(panel).toBeHidden();
  await expect(menuButton).toHaveAttribute('aria-expanded', 'false');
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.body).position))
    .not.toBe('fixed');
  await expectScrollNear(page, previousY);
});
