import { routes } from './app.routes';
import { SEO_ROUTES } from './core/constants/seo.constants';

/**
 * Pantallas comunes de acceso sin la cabecera ni el pie de Moiskimdo (`data.sinMarcoGlobal`): login, recuperar,
 * restablecer y crear contraseña y confirmar registro. Conservan su `seo`. `login/google` (sin pantalla) y
 * `elegir-escuela` no cambian.
 */
describe('app.routes · pantallas de acceso sin el marco global', () => {
  const ruta = (path: string) => routes.find((r) => r.path === path);

  for (const path of ['login', 'recuperar-contrasena', 'reset-password', 'crear-contrasena', 'registro-confirmar']) {
    it(`${path}: sinMarcoGlobal y sigue sin indexar`, () => {
      expect(ruta(path)?.data).toEqual({ seo: SEO_ROUTES.noIndex, sinMarcoGlobal: true });
    });
  }

  for (const path of ['login/google', 'elegir-escuela', '']) {
    it(`${path || '(inicio)'}: sin sinMarcoGlobal`, () => {
      expect(ruta(path)?.data?.['sinMarcoGlobal']).toBeUndefined();
    });
  }
});
