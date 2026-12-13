import { inject } from '@angular/core';
import { Route, Router, Routes, UrlMatchResult, UrlSegment, UrlSegmentGroup } from '@angular/router';
import { roleGuard } from './guards/role.guard';
import { areaClasicaGuard, areaNuevaGuard } from './guards/area-clasica.guard';
import { adminOnlyGuard } from './guards/admin-only.guard';
import { sinLegadoTaemoiGuard } from './guards/sin-legado-taemoi.guard';
import { claseGratisWebGuard } from './guards/clase-gratis-web.guard';
import { plataformaGuard } from './guards/plataforma.guard';
import { profesorGuard } from './guards/profesor.guard';
import { misGruposGuard } from './guards/mis-grupos.guard';
import { entradaGoogleGuard } from './guards/entrada-google.guard';
import { esWebPlantilla } from './guards/web-plantilla.guard';
import { estilosPanelGuard } from './panel-nuevo/estilos-panel.guard';
import { estilosGestionGuard } from './panel-nuevo/estilos-gestion.guard';
import { gestionPanelGuard } from './panel-nuevo/no-encontrada/gestion-panel.guard';
import { salirSinGuardarGuard } from './panel-nuevo/productos-alumno/salir-sin-guardar.guard';
import { SEO_ROUTES } from './core/constants/seo.constants';
import { RouteScrollPolicy } from './servicios/generales/page-scroll.service';
import { catalogoResolver } from './features/catalogo/catalogo.resolver';

/** Las rutas autenticadas esperan al catálogo (tras los guards) para que los componentes lo lean de forma síncrona. */
const CATALOGO_RESOLVE = { catalogo: catalogoResolver };

type RouteRole = 'ROLE_ADMIN' | 'ROLE_MANAGER' | 'ROLE_USER' | 'ROLE_RESPONSABLE_SEDE' | 'ROLE_PROFESOR';
export type PortalContext = 'public' | 'admin' | 'user';
export interface AppRouteData {
  portalContext?: PortalContext;
  scrollPolicy?: RouteScrollPolicy;
}

const ROUTE_ROLE_SETS = {
  management: ['ROLE_ADMIN', 'ROLE_MANAGER'] as const satisfies readonly RouteRole[],
  /** Las pantallas de la decisión 370: gestión y responsable de sede; `roleGuard` exige a este PANEL_SEDE. */
  panelSede: ['ROLE_ADMIN', 'ROLE_MANAGER', 'ROLE_RESPONSABLE_SEDE'] as const satisfies readonly RouteRole[],
  /** «Mi perfil»: las de la 370 y también el profesor (decisión 419). */
  cuenta: ['ROLE_ADMIN', 'ROLE_MANAGER', 'ROLE_RESPONSABLE_SEDE', 'ROLE_PROFESOR'] as const satisfies readonly RouteRole[],
  adminOnly: ['ROLE_ADMIN'] as const satisfies readonly RouteRole[],
  userPortal: ['ROLE_ADMIN', 'ROLE_MANAGER', 'ROLE_USER'] as const satisfies readonly RouteRole[],
  /** Cualquier sesión de escuela (el selector de escuela «Tras entrar»). */
  sesion: ['ROLE_ADMIN', 'ROLE_MANAGER', 'ROLE_RESPONSABLE_SEDE', 'ROLE_PROFESOR', 'ROLE_USER'] as const satisfies readonly RouteRole[],
};

function privateRouteData(
  requiredRoles: readonly RouteRole[],
  portalContext: PortalContext = 'admin',
  scrollPolicy: RouteScrollPolicy = 'standard'
) {
  return {
    seo: SEO_ROUTES.noIndex,
    requiredRoles,
    portalContext,
    scrollPolicy,
  };
}

/**
 * Área nueva de Moiskimdo (fase 3): UNA ruta padre `userpage` con el marco del área (cabecera, navegación, pie y el
 * estado común, `AreaService`) y cada pantalla como hija perezosa. Al cambiar de pestaña solo cambia la hija: el marco y
 * su estado (personas y caché) siguen vivos. Sin `canMatch` (lo decide `areaClasicaGuard` en las rutas de hoy y en
 * `rutaCierreAreaMoiskimdo`, que van antes) y con `sinMarcoGlobal`, para que en la carga directa no asomen la cabecera y el pie globales
 * (`rutaSinMarcoGlobal` también mira las hijas de esta ruta). `areaNuevaGuard` es la defensa en profundidad: si aun así
 * se llegara aquí con el área clásica decidida, vuelve a `/userpage` en lugar de pintar el área.
 */
function rutaAreaMoiskimdo(): Route {
  return {
    path: 'userpage',
    data: { ...privateRouteData(ROUTE_ROLE_SETS.userPortal, 'user'), sinMarcoGlobal: true },
    loadComponent: () =>
      import('./componentes/vistas/area-moiskimdo/marco/area-moiskimdo.component').then(m => m.AreaMoiskimdoComponent),
    canActivate: [roleGuard, areaNuevaGuard],
    // También al cambiar de pestaña: el canActivate del padre solo corre al entrar en el área.
    canActivateChild: [areaNuevaGuard],
    resolve: CATALOGO_RESOLVE,
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./componentes/vistas/area-moiskimdo/inicio/area-inicio.component').then(m => m.AreaInicioComponent) },
      { path: 'clases', loadComponent: () => import('./componentes/vistas/area-moiskimdo/clases/area-clases.component').then(m => m.AreaClasesComponent) },
      { path: 'examen', loadComponent: () => import('./componentes/vistas/area-moiskimdo/examen/area-examen.component').then(m => m.AreaExamenComponent) },
      { path: 'documentos', loadComponent: () => import('./componentes/vistas/area-moiskimdo/documentos/area-documentos.component').then(m => m.AreaDocumentosComponent) },
      { path: 'reto', loadComponent: () => import('./componentes/vistas/area-moiskimdo/reto/area-reto.component').then(m => m.AreaRetoComponent) },
      {
        // Los horarios de hoy son «Clases» en el área nueva: los enlaces viejos llegan ahí con su `alumnoId`.
        path: 'turnos',
        redirectTo: ({ queryParams }) => inject(Router).createUrlTree(['/userpage/clases'], { queryParams }),
      },
    ],
  };
}

/**
 * `userpage/<lo que sea>` (uno o más segmentos, también uno vacío por la barra final): consume la URL entera. También
 * `userpage/(clases)` y parecidas: con la pantalla entre paréntesis el grupo trae solo `userpage` en sus segmentos y la
 * pantalla en un grupo hijo; sin mirar el grupo, esas URL se saltaban el cierre y llegaban al área nueva.
 */
export function casaBajoUserpage(segmentos: UrlSegment[], grupo: UrlSegmentGroup): UrlMatchResult | null {
  return segmentos.length > 0 && segmentos[0].path === 'userpage' && (segmentos.length > 1 || grupo.hasChildren())
    ? { consumed: segmentos }
    : null;
}

/**
 * Cierre del área nueva para el área clásica: con `areaClasicaGuard` en verdadero (web por plantilla, otra escuela,
 * error o espera agotada del catálogo), cualquier URL bajo `/userpage` que no sea `/userpage` ni `/userpage/turnos` (las
 * clásicas, que van antes) vuelve a `/userpage` con su consulta, y nunca sigue hasta el área nueva, que lleva el escudo
 * y la dirección de Moiskimdo y no tiene `canMatch`. Con el guard en falso (Moiskimdo) no casa y sigue el área nueva.
 * Sin `path` (con `matcher`): `resolverPortalContexto`, `rutaSinMarcoGlobal` y `esRutaConocida` no la miran. La
 * redirección cuelga de una hija porque Angular no evalúa `canMatch` en una ruta con `redirectTo`.
 */
function rutaCierreAreaMoiskimdo(): Route {
  return {
    matcher: casaBajoUserpage,
    canMatch: [areaClasicaGuard],
    children: [
      {
        path: '**',
        redirectTo: ({ queryParams, fragment }) =>
          inject(Router).createUrlTree(['/userpage'], { queryParams, fragment: fragment ?? undefined }),
      },
    ],
  };
}

function normalizarRuta(url: string): string {
  return (url || '').split('?')[0].split('#')[0];
}

function coincideRuta(routePath: string, url: string): boolean {
  if (!routePath) {
    return url === '' || url === '/';
  }

  if (routePath === '**') {
    return true;
  }

  const routeSegments = routePath.split('/').filter(Boolean);
  const urlSegments = url.split('/').filter(Boolean);

  if (routeSegments.length !== urlSegments.length) {
    return false;
  }

  return routeSegments.every((segment, index) => segment.startsWith(':') || segment === urlSegments[index]);
}

/**
 * ¿Casa la URL con una ruta de primer nivel que declara sus hijas (`children`, no perezosas) como prefijo, y el resto
 * con alguna de esas hijas? (El área nueva de usuario: `userpage` + `clases`.) Los segmentos `:param` casan con
 * cualquier valor; una hija `''` casa con el resto vacío.
 */
export function casaConHijaDeclarada(route: Route, url: string): boolean {
  if (!route.path || route.path === '**' || !route.children?.length) {
    return false;
  }
  const partes = route.path.split('/').filter(Boolean);
  const segmentos = normalizarRuta(url).split('/').filter(Boolean);
  if (partes.length > segmentos.length || !partes.every((p, i) => p.startsWith(':') || p === segmentos[i])) {
    return false;
  }
  const resto = segmentos.slice(partes.length).join('/');
  return route.children.some((hija) => hija.path !== undefined && hija.path !== '**' && coincideRuta(hija.path, resto));
}

export function resolverPortalContexto(url: string): PortalContext {
  const rutaNormalizada = normalizarRuta(url);
  // En el orden de la tabla: la ruta padre del área va antes que los comodines `**`, que casan con todo.
  const matchingRoute = routes.find(
    (route) => route.path && (coincideRuta(route.path, rutaNormalizada) || casaConHijaDeclarada(route, rutaNormalizada))
  );
  const routeData = matchingRoute?.data as AppRouteData | undefined;
  return routeData?.portalContext ?? 'public';
}

export const routes: Routes = [
  {
    // Web por plantilla (fase4-web-plan.md §3.2): solo casa con la meta de index-plantilla.html, que Moiskimdo no
    // sirve; sin ella todo sigue como hoy. Sus hijas no llevan comodín: el panel, el login y lo demás caen a las de
    // siempre. Perezoso y sin import estático hacia web-plantilla/ (§7).
    path: '',
    canMatch: [esWebPlantilla],
    loadChildren: () => import('./web-plantilla/web-plantilla.routes').then((m) => m.WEB_PLANTILLA_ROUTES),
  },
  {
    path: '',
    // sinMarcoGlobal: la home trae su propia cabecera y su pie; el skeleton no pinta los globales (lo demás, igual).
    data: { seo: SEO_ROUTES.home, sinMarcoGlobal: true },
    // Home nueva de Moiskimdo (rediseño web). Va detrás del grupo de la web por plantilla, que casa antes con su meta:
    // sin ella (Moiskimdo) se llega aquí; con ella manda la plantilla y esta ruta no se ve.
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/escaparate-moiskimdo.component').then(
        (m) => m.EscaparateMoiskimdoComponent
      ),
  },
  { path: 'inicio', redirectTo: '', pathMatch: 'full' },
  {
    path: 'aljarafe',
    // Página de localidad nueva (rediseño web, fase 2): una plantilla para las dos; trae la cabecera y el pie de la
    // home (sinMarcoGlobal).
    data: { seo: SEO_ROUTES.aljarafe, sinMarcoGlobal: true, localidad: 'aljarafe' },
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/localidad/escaparate-localidad.component').then(
        (m) => m.EscaparateLocalidadComponent
      ),
  },
  {
    path: 'sevilla',
    // Página de localidad nueva (rediseño web, fase 2): una plantilla para las dos; trae la cabecera y el pie de la
    // home (sinMarcoGlobal).
    data: { seo: SEO_ROUTES.sevilla, sinMarcoGlobal: true, localidad: 'sevilla' },
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/localidad/escaparate-localidad.component').then(
        (m) => m.EscaparateLocalidadComponent
      ),
  },
  {
    path: 'eltaekwondo',
    redirectTo: '/taekwondo',
    pathMatch: 'full',
  },
  {
    path: 'taekwondo',
    // Página de disciplina nueva (rediseño web, fase 2): una plantilla para las cuatro; trae la cabecera y el pie de
    // la home (sinMarcoGlobal).
    data: { seo: SEO_ROUTES.taekwondo, sinMarcoGlobal: true, disciplina: 'taekwondo' },
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/disciplina/escaparate-disciplina.component').then(
        (m) => m.EscaparateDisciplinaComponent
      ),
  },
  {
    path: 'kickboxing',
    // Página de disciplina nueva (rediseño web, fase 2): una plantilla para las cuatro; trae la cabecera y el pie de
    // la home (sinMarcoGlobal).
    data: { seo: SEO_ROUTES.kickboxing, sinMarcoGlobal: true, disciplina: 'kickboxing' },
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/disciplina/escaparate-disciplina.component').then(
        (m) => m.EscaparateDisciplinaComponent
      ),
  },
  {
    path: 'pilates',
    // Página de disciplina nueva (rediseño web, fase 2): una plantilla para las cuatro; trae la cabecera y el pie de
    // la home (sinMarcoGlobal).
    data: { seo: SEO_ROUTES.pilates, sinMarcoGlobal: true, disciplina: 'pilates' },
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/disciplina/escaparate-disciplina.component').then(
        (m) => m.EscaparateDisciplinaComponent
      ),
  },
  {
    path: 'defensapersonalfemenina',
    redirectTo: '/defensa-personal-femenina',
    pathMatch: 'full',
  },
  {
    path: 'defensa-personal-femenina',
    // Página de disciplina nueva (rediseño web, fase 2): una plantilla para las cuatro; trae la cabecera y el pie de
    // la home (sinMarcoGlobal).
    data: { seo: SEO_ROUTES.defensaPersonal, sinMarcoGlobal: true, disciplina: 'defensa' },
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/disciplina/escaparate-disciplina.component').then(
        (m) => m.EscaparateDisciplinaComponent
      ),
  },
  {
    path: 'acondicionamiento-fisico',
    // Quinta página de disciplina (boceto «fase2-acondicionamiento»): la misma plantilla; trae la cabecera y el pie de
    // la home (sinMarcoGlobal).
    data: { seo: SEO_ROUTES.acondicionamiento, sinMarcoGlobal: true, disciplina: 'acondicionamiento' },
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/disciplina/escaparate-disciplina.component').then(
        (m) => m.EscaparateDisciplinaComponent
      ),
  },
  {
    path: 'horarios',
    // Página interior nueva (rediseño web, fase 2): trae la cabecera y el pie de la home (sinMarcoGlobal).
    data: { seo: SEO_ROUTES.horarios, sinMarcoGlobal: true },
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/horarios/escaparate-horarios.component').then(
        (m) => m.EscaparateHorariosComponent
      ),
  },
  {
    path: 'eventos',
    // Página interior nueva (rediseño web, fase 2): trae la cabecera y el pie de la home (sinMarcoGlobal).
    data: { seo: SEO_ROUTES.eventos, sinMarcoGlobal: true },
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/eventos/escaparate-eventos.component').then(
        (m) => m.EscaparateEventosComponent
      ),
  },
  {
    path: 'eventos/:eventoId',
    // Página interior nueva (rediseño web, fase 2): trae la cabecera y el pie de la home (sinMarcoGlobal).
    data: { sinMarcoGlobal: true },
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/eventos/escaparate-evento.component').then(
        (m) => m.EscaparateEventoComponent
      ),
  },
  {
    path: 'contacto',
    // Página interior nueva (rediseño web, fase 2): trae la cabecera y el pie de la home (sinMarcoGlobal).
    data: { seo: SEO_ROUTES.contacto, sinMarcoGlobal: true },
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/contacto/escaparate-contacto.component').then(
        (m) => m.EscaparateContactoComponent
      ),
  },
  {
    path: 'politica-privacidad',
    // Textos legales nuevos (rediseño web, fase 2): una plantilla para los tres; trae la cabecera y el pie de la home
    // (sinMarcoGlobal). `legal` dice qué texto lleva.
    data: { seo: SEO_ROUTES.privacidad, sinMarcoGlobal: true, legal: 'privacidad' },
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/legal/escaparate-legal.component').then(
        (m) => m.EscaparateLegalComponent
      ),
  },
  {
    path: 'politica-cookies',
    data: { seo: SEO_ROUTES.cookies, sinMarcoGlobal: true, legal: 'cookies' },
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/legal/escaparate-legal.component').then(
        (m) => m.EscaparateLegalComponent
      ),
  },
  {
    path: 'aviso-legal',
    data: { seo: SEO_ROUTES.avisoLegal, sinMarcoGlobal: true, legal: 'aviso' },
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/legal/escaparate-legal.component').then(
        (m) => m.EscaparateLegalComponent
      ),
  },
  {
    path: 'tarifas',
    // Página interior nueva (rediseño web, fase 2): trae la cabecera y el pie de la home (sinMarcoGlobal).
    data: { seo: SEO_ROUTES.tarifas, sinMarcoGlobal: true },
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/tarifas/escaparate-tarifas.component').then(
        (m) => m.EscaparateTarifasComponent
      ),
  },
  {
    path: 'preinscripcion',
    // Página interior nueva (rediseño web, fase 2): trae la cabecera y el pie de la home (sinMarcoGlobal).
    data: { seo: SEO_ROUTES.noIndex, sinMarcoGlobal: true },
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/preinscripcion/escaparate-preinscripcion.component').then(
        (m) => m.EscaparatePreinscripcionComponent
      ),
  },
  {
    path: 'login',
    data: { seo: SEO_ROUTES.noIndex, sinMarcoGlobal: true, sinMarcoGlobalEnPlantilla: true },
    loadComponent: () => import('./componentes/vistas/vista-login/vista-login.component').then(m => m.VistaLoginComponent)
  },
  {
    // Entrada tras Google (decisión 384): sin pantalla; el guard redirige al destino del login con contraseña.
    path: 'login/google',
    data: { seo: SEO_ROUTES.noIndex },
    canActivate: [entradaGoogleGuard],
    children: [],
  },
  {
    // Selector de escuela «Tras entrar» (fase 4): tras el login con contraseña, solo con dos escuelas o más (lo mira el
    // guard de la ruta hija antes de activar la pantalla).
    path: 'elegir-escuela',
    canMatch: [estilosPanelGuard],
    data: { seo: SEO_ROUTES.noIndex, requiredRoles: ROUTE_ROLE_SETS.sesion },
    loadChildren: () => import('./panel-nuevo/selector-escuela/selector-escuela.routes').then(m => m.RUTAS_ELEGIR_ESCUELA),
    canActivate: [roleGuard],
  },
  {
    // Ruta neutra del cambio de escuela (fase 4): se sale aquí, sin cambiar la URL, antes de pedir el cambio. `panelNuevo`
    // mantiene la cabecera del panel debajo de «Entrando en …».
    path: 'cambiando-escuela',
    canMatch: [estilosPanelGuard],
    data: { seo: SEO_ROUTES.noIndex, panelNuevo: true },
    loadChildren: () => import('./panel-nuevo/selector-escuela/selector-escuela.routes').then(m => m.RUTAS_CAMBIANDO_ESCUELA),
  },
  {
    path: 'recuperar-contrasena',
    data: { seo: SEO_ROUTES.noIndex, sinMarcoGlobal: true, sinMarcoGlobalEnPlantilla: true },
    loadComponent: () => import('./componentes/vistas/recuperar-contrasena/recuperar-contrasena.component').then(m => m.RecuperarContrasenaComponent)
  },
  {
    path: 'reset-password',
    data: { seo: SEO_ROUTES.noIndex, sinMarcoGlobal: true, sinMarcoGlobalEnPlantilla: true },
    loadComponent: () => import('./componentes/vistas/reset-password/reset-password.component').then(m => m.ResetPasswordComponent)
  },
  {
    // Enlace del correo de invitación (pieza E8-6): pública, como restablecer la contraseña.
    path: 'crear-contrasena',
    data: { seo: SEO_ROUTES.noIndex, sinMarcoGlobal: true, sinMarcoGlobalEnPlantilla: true },
    loadComponent: () => import('./componentes/vistas/crear-contrasena/crear-contrasena.component').then(m => m.CrearContrasenaComponent)
  },
  {
    path: 'registro-confirmar',
    data: { seo: SEO_ROUTES.noIndex, sinMarcoGlobal: true, sinMarcoGlobalEnPlantilla: true },
    loadComponent: () => import('./componentes/vistas/registro-confirmar/registro-confirmar.component').then(m => m.RegistroConfirmarComponent)
  },
  {
    path: 'adminpage',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.panelSede),
    loadComponent: () => import('./panel-nuevo/inicio/inicio.component').then(m => m.InicioComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // Área clásica de usuario: la web por plantilla, las demás escuelas y «Ver como familia» del panel
    // (`areaClasicaGuard`). Van ANTES que las del área nueva de Moiskimdo, que no llevan `canMatch`.
    path: 'userpage',
    canMatch: [areaClasicaGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.userPortal, 'user'),
    loadComponent: () => import('./componentes/vistas/vista-principal-user/vista-principal-user.component').then(m => m.VistaPrincipalUserComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'userpage/turnos',
    canMatch: [areaClasicaGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.userPortal, 'user'),
    loadComponent: () => import('./componentes/vistas/vista-principal-user/turnos-usuario/turnos-usuario.component').then(m => m.TurnosUsuarioComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  // Con el área clásica, el resto de URL bajo /userpage vuelve a /userpage: nunca llegan al área nueva.
  rutaCierreAreaMoiskimdo(),
  // Área nueva de Moiskimdo (fase 3): el marco del área con sus pantallas como hijas.
  rutaAreaMoiskimdo(),
  {
    path: 'alumnosListar',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.panelSede),
    loadComponent: () => import('./panel-nuevo/alumnos/alumnos.component').then(m => m.AlumnosComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'preinscripciones',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.panelSede),
    loadComponent: () => import('./panel-nuevo/preinscripciones/preinscripciones.component').then(m => m.PreinscripcionesPanelComponent),
    canActivate: [roleGuard],
    canDeactivate: [salirSinGuardarGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // Alumnos › Clases gratis: las aceptaciones de responsabilidad de la clase gratis de la web. Propietario y
    // administradores (gestión), solo en la escuela cuya web la ofrece (hoy Moiskimdo). Solo lectura.
    path: 'clases-gratis',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.management),
    loadComponent: () => import('./panel-nuevo/clases-gratis/clases-gratis.component').then(m => m.ClasesGratisComponent),
    canActivate: [roleGuard, claseGratisWebGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'alumnosEditar/:id',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.panelSede),
    loadComponent: () => import('./panel-nuevo/ficha/ficha-alumno.component').then(m => m.FichaAlumnoComponent),
    canActivate: [roleGuard],
    canDeactivate: [salirSinGuardarGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // Ficha sin alumno (decisión 333): la ficha nueva solo existe con id; sin él, al listado.
    path: 'alumnosEditar',
    redirectTo: '/alumnosListar',
    pathMatch: 'full',
  },
  {
    path: 'alumnos/:id/productos',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.panelSede),
    loadComponent: () => import('./panel-nuevo/productos-alumno/productos-alumno-panel.component').then(m => m.ProductosAlumnoPanelComponent),
    canActivate: [roleGuard],
    canDeactivate: [salirSinGuardarGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // «Mi perfil» (decisiones 322 y 419): nombre, cumpleaños y privacidad de la cuenta; propietario, gestor, responsable
    // y profesor. Sin catálogo: no lo usa, y una sesión solo profesor recibe 403 en todo lo que no sea lo suyo.
    path: 'panel/mi-perfil',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.cuenta),
    loadComponent: () => import('./panel-nuevo/mi-perfil/mi-perfil.component').then(m => m.MiPerfilComponent),
    canActivate: [roleGuard],
    canDeactivate: [salirSinGuardarGuard],
  },
  {
    path: 'alumnosCrear',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.panelSede),
    loadComponent: () => import('./panel-nuevo/alta-alumno/alta-alumno.component').then(m => m.AltaAlumnoComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // «Bajas y eliminaciones» (8b-3l): «Eliminar definitivamente» lo ve solo el propietario (y el servidor solo se lo
    // admite a él).
    path: 'alumnosEliminar',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.management),
    loadComponent: () => import('./panel-nuevo/bajas-alumnos/bajas-alumnos.component').then(m => m.BajasAlumnosComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'gruposListar',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.panelSede),
    loadComponent: () => import('./panel-nuevo/grupos/grupos.component').then(m => m.GruposComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // Pasar lista desde gestión (decisión 324): las mismas rutas de asistencia bajo `/api/grupos/{id}`.
    path: 'gruposListar/:grupoId/lista',
    canMatch: [estilosPanelGuard],
    data: { ...privateRouteData(ROUTE_ROLE_SETS.panelSede), prefijoAsistencia: 'gestion' },
    loadComponent: () => import('./panel-nuevo/asistencia/pasar-lista.component').then(m => m.PasarListaComponent),
    canActivate: [roleGuard],
    canDeactivate: [salirSinGuardarGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'gruposCrear',
    canMatch: [estilosPanelGuard],
    data: { ...privateRouteData(ROUTE_ROLE_SETS.panelSede), crearGrupo: true },
    loadComponent: () => import('./panel-nuevo/grupos/grupos.component').then(m => m.GruposComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'gruposEditar/:id',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.panelSede),
    loadComponent: () => import('./panel-nuevo/grupos/editar-grupo.component').then(m => m.EditarGrupoComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'gestionarAlumnos/:id',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.panelSede),
    loadComponent: () => import('./panel-nuevo/grupos/gestionar-alumnos.component').then(m => m.GestionarAlumnosComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'seleccionarAlumnos/:id',
    canMatch: [estilosPanelGuard],
    data: { ...privateRouteData(ROUTE_ROLE_SETS.panelSede), seleccionarAlumnos: true },
    loadComponent: () => import('./panel-nuevo/grupos/gestionar-alumnos.component').then(m => m.GestionarAlumnosComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'gestionarTurnosAlumno/:alumnoId',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.panelSede),
    loadComponent: () => import('./panel-nuevo/grupos/gestionar-turnos-alumno.component').then(m => m.GestionarTurnosAlumnoComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'turnosCrear',
    canMatch: [estilosPanelGuard],
    data: { ...privateRouteData(ROUTE_ROLE_SETS.panelSede), crearTurno: true },
    loadComponent: () => import('./panel-nuevo/grupos/grupos.component').then(m => m.GruposComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'turnosEditar/:id',
    canMatch: [estilosPanelGuard],
    data: { ...privateRouteData(ROUTE_ROLE_SETS.panelSede), editarTurno: true },
    loadComponent: () => import('./panel-nuevo/grupos/grupos.component').then(m => m.GruposComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'eventosListar',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.management),
    loadComponent: () => import('./panel-nuevo/eventos/eventos.component').then(m => m.EventosPanelComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // Crear evento del panel nuevo (8b-3f), el mismo formulario que editar.
    path: 'eventosCrear',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.management),
    loadComponent: () => import('./panel-nuevo/eventos/evento-formulario.component').then(m => m.EventoFormularioComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // Editar evento del panel nuevo (8b-3f).
    path: 'eventosEditar/:id',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.management),
    loadComponent: () => import('./panel-nuevo/eventos/evento-formulario.component').then(m => m.EventoFormularioComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'productosListar',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.management),
    loadComponent: () => import('./panel-nuevo/productos/productos.component').then(m => m.ProductosComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // Crear producto del panel nuevo (8b-3g), el mismo formulario que editar.
    path: 'productosCrear',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.management),
    loadComponent: () => import('./panel-nuevo/productos/producto-formulario.component').then(m => m.ProductoFormularioComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // Editar producto del panel nuevo (8b-3g).
    path: 'productosEditar/:id',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.management),
    loadComponent: () => import('./panel-nuevo/productos/producto-formulario.component').then(m => m.ProductoFormularioComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'tesoreriaCobros',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.panelSede),
    loadComponent: () => import('./panel-nuevo/tesoreria/tesoreria.component').then(m => m.TesoreriaComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'cajaSede',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.panelSede),
    loadComponent: () => import('./panel-nuevo/caja-sede/caja-sede.component').then(m => m.CajaSedePanelComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'solicitudes',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.panelSede),
    loadComponent: () => import('./panel-nuevo/solicitudes/solicitudes.component').then(m => m.SolicitudesPanelComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'auditoriaSistema',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.adminOnly),
    loadComponent: () => import('./panel-nuevo/escuela/registro/registro.component').then(m => m.RegistroAccionesComponent),
    canActivate: [roleGuard, adminOnlyGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // Festivos (decisión 458): gestión y responsable de sede, como Convocatorias; entrada en Grupos.
    path: 'festivos',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.panelSede),
    loadComponent: () => import('./panel-nuevo/festivos/festivos.component').then(m => m.FestivosComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'convocatoriasListar',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.panelSede),
    loadComponent: () => import('./panel-nuevo/convocatorias/convocatorias.component').then(m => m.ConvocatoriasComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // Sedes de la escuela (E9-3): propietario y gestión; la entrada del menú sale con la capacidad SEDES.
    path: 'sedes',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.management),
    loadComponent: () => import('./panel-nuevo/sedes/sedes.component').then(m => m.SedesPanelComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // Miembros de la escuela (E9-4): propietario y gestión; la entrada del menú sale con la capacidad MIEMBROS.
    path: 'miembros',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.management),
    loadComponent: () => import('./panel-nuevo/miembros/miembros.component').then(m => m.MiembrosPanelComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // Escuela → Material de examen (R2): gestión por disciplina y bloque. El de las familias va dentro de `userpage`.
    path: 'material-examen',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.management),
    loadComponent: () => import('./panel-nuevo/material-examen/material-examen.component').then(m => m.MaterialExamenPanelComponent),
    canActivate: [roleGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'material-examen/:disciplina/:bloque',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.management),
    loadComponent: () => import('./panel-nuevo/material-examen/material-bloque.component').then(m => m.MaterialBloqueComponent),
    canActivate: [roleGuard],
    canDeactivate: [salirSinGuardarGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // Escuela → Datos de la escuela (pieza 394): fiscales, contacto, firmante y día límite; solo el propietario.
    path: 'datos-escuela',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.adminOnly),
    loadComponent: () => import('./panel-nuevo/escuela/datos/datos-escuela.component').then(m => m.DatosEscuelaComponent),
    canActivate: [roleGuard, adminOnlyGuard],
    canDeactivate: [salirSinGuardarGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // Escuela → Tarifas (catálogo común, estados 12-15): precio y activación de cada tarifa; solo el propietario.
    // «/tarifas» es la página pública de la web.
    path: 'tarifas-escuela',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.adminOnly),
    loadComponent: () => import('./panel-nuevo/escuela/tarifas/tarifas-escuela.component').then(m => m.TarifasEscuelaComponent),
    canActivate: [roleGuard, adminOnlyGuard],
    canDeactivate: [salirSinGuardarGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // Escuela → Web → Tema (W7): elegir, previsualizar y publicar el tema de la web; solo el propietario y nunca Moiskimdo.
    path: 'web-tema',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.adminOnly),
    loadComponent: () => import('./panel-nuevo/web/tema/web-tema.component').then(m => m.WebTemaComponent),
    canActivate: [roleGuard, adminOnlyGuard, sinLegadoTaemoiGuard],
    canDeactivate: [salirSinGuardarGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // Escuela → Web → Contenido (W12c; W12d: textos en el sitio, guardar y entrada del menú): vista previa de la web en
    // modo editor, con candados. Mismos guards que Tema: solo el propietario y nunca Moiskimdo.
    path: 'web-contenido',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.adminOnly),
    loadComponent: () => import('./panel-nuevo/web/contenido/web-contenido.component').then(m => m.WebContenidoComponent),
    canActivate: [roleGuard, adminOnlyGuard, sinLegadoTaemoiGuard],
    canDeactivate: [salirSinGuardarGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    path: 'configuracion-sistema',
    canMatch: [estilosPanelGuard],
    data: privateRouteData(ROUTE_ROLE_SETS.adminOnly),
    loadComponent: () => import('./panel-nuevo/escuela/configuracion/configuracion.component').then(m => m.ConfiguracionPanelComponent),
    canActivate: [roleGuard, adminOnlyGuard],
    canDeactivate: [salirSinGuardarGuard],
    resolve: CATALOGO_RESOLVE,
  },
  {
    // Plataforma (todas las escuelas): sin requiredRoles ni catálogo; la sesión puede no tener membresía.
    // Sin portalContext: solo distingue el portal 'user', y así no suma bytes al bundle inicial (al límite).
    path: 'plataformaErrores',
    canMatch: [estilosGestionGuard],
    data: { seo: SEO_ROUTES.noIndex },
    loadComponent: () => import('./componentes/endpoints/plataforma-errores/plataforma-errores.component').then(m => m.PlataformaErroresComponent),
    canActivate: [plataformaGuard],
  },
  {
    // Logo de cada escuela (E7-7b): misma sesión de plataforma y mismo guard que los errores.
    path: 'plataformaLogos',
    canMatch: [estilosPanelGuard],
    data: { seo: SEO_ROUTES.noIndex },
    loadComponent: () => import('./componentes/endpoints/plataforma-logos/plataforma-logos.component').then(m => m.PlataformaLogosComponent),
    canActivate: [plataformaGuard],
  },
  {
    // Alta de escuelas (F4-2): misma sesión de plataforma y mismos guards que «Logo y color».
    path: 'plataformaNuevaEscuela',
    canMatch: [estilosPanelGuard],
    data: { seo: SEO_ROUTES.noIndex },
    loadComponent: () => import('./componentes/endpoints/plataforma-nueva-escuela/plataforma-nueva-escuela.component').then(m => m.PlataformaNuevaEscuelaComponent),
    canActivate: [plataformaGuard],
  },
  {
    // Importar alumnos de una escuela (F4-I3): misma sesión de plataforma y mismos guards que «Nueva escuela».
    path: 'plataformaImportarAlumnos',
    canMatch: [estilosPanelGuard],
    data: { seo: SEO_ROUTES.noIndex },
    loadComponent: () => import('./componentes/endpoints/plataforma-importar-alumnos/plataforma-importar-alumnos.component').then(m => m.PlataformaImportarAlumnosComponent),
    canActivate: [plataformaGuard],
  },
  {
    // Catálogo común de deportes (fase 4, PR-C): misma sesión de plataforma y mismos guards que «Nueva escuela».
    path: 'plataformaDeportes',
    canMatch: [estilosPanelGuard],
    data: { seo: SEO_ROUTES.noIndex },
    loadComponent: () => import('./panel-nuevo/plataforma/deportes/deportes-plataforma.component').then(m => m.DeportesPlataformaComponent),
    canActivate: [plataformaGuard],
  },
  {
    // Ficha de un deporte del catálogo («nuevo»: la ficha vacía); avisa antes de salir con cambios sin guardar.
    path: 'plataformaDeportes/:id',
    canMatch: [estilosPanelGuard],
    data: { seo: SEO_ROUTES.noIndex },
    loadComponent: () => import('./panel-nuevo/plataforma/deportes/ficha-deporte.component').then(m => m.FichaDeporteComponent),
    canActivate: [plataformaGuard],
    canDeactivate: [salirSinGuardarGuard],
  },
  {
    // Deportes que imparte cada escuela y si sus grados están al día con el catálogo (fase 4, PR-C).
    path: 'plataformaEscuelas',
    canMatch: [estilosPanelGuard],
    data: { seo: SEO_ROUTES.noIndex },
    loadComponent: () => import('./panel-nuevo/plataforma/escuelas/escuelas-plataforma.component').then(m => m.EscuelasPlataformaComponent),
    canActivate: [plataformaGuard],
  },
  {
    // Deportes de una escuela: activar, quitar y revisar y aplicar los cambios del catálogo.
    path: 'plataformaEscuelas/:id',
    canMatch: [estilosPanelGuard],
    data: { seo: SEO_ROUTES.noIndex },
    loadComponent: () => import('./panel-nuevo/plataforma/escuelas/escuela-deportes.component').then(m => m.EscuelaDeportesComponent),
    canActivate: [plataformaGuard],
  },
  {
    // Mi caja del panel nuevo (8b-3p): carga diferida y el mismo permiso, sin catálogo.
    path: 'mi-caja',
    canMatch: [estilosPanelGuard],
    data: { seo: SEO_ROUTES.noIndex },
    loadComponent: () => import('./panel-nuevo/mi-caja/mi-caja.component').then(m => m.MiCajaPanelComponent),
    canActivate: [profesorGuard],
  },
  {
    // Mis grupos del panel nuevo: carga diferida y el mismo permiso, sin catálogo.
    path: 'mis-grupos',
    canMatch: [estilosPanelGuard],
    data: { seo: SEO_ROUTES.noIndex },
    loadChildren: () => import('./panel-nuevo/mis-grupos/mis-grupos.routes').then(m => m.MIS_GRUPOS_PANEL_ROUTES),
    canActivate: [misGruposGuard],
  },
  {
    // 404 dentro del panel (8b-M2b): solo con una sesión de gestión o de responsable; el resto cae al 404 público.
    // `panelNuevo` avisa a la cáscara (SkeletonComponent) de que debe pintar la cabecera del panel aunque la URL sea desconocida.
    path: '**',
    canMatch: [gestionPanelGuard],
    canActivate: [estilosPanelGuard],
    data: { seo: SEO_ROUTES.noIndex, panelNuevo: true },
    loadComponent: () => import('./panel-nuevo/no-encontrada/no-encontrada.component').then(m => m.NoEncontradaPanelComponent),
  },
  {
    // 404 de la web por plantilla (fase4-web-plan.md §9 n.º 10): solo con la meta de index-plantilla.html; el panel,
    // el login y lo demás ya casaron antes. Perezoso y sin import estático hacia web-plantilla/ (§7).
    path: '**',
    canMatch: [esWebPlantilla],
    data: { webPlantilla: true },
    loadComponent: () =>
      import('./web-plantilla/temas/linea-comarcal/no-encontrada/no-encontrada.component').then(m => m.NoEncontradaLineaComarcalComponent),
  },
  {
    // Página no encontrada nueva de Moiskimdo (rediseño web, fase 2): trae la cabecera y el pie de la home
    // (sinMarcoGlobal). El title y el noIndex los pone la página.
    path: '**',
    data: { sinMarcoGlobal: true },
    loadComponent: () =>
      import('./componentes/vistas/escaparate-moiskimdo/no-encontrada/escaparate-no-encontrada.component').then(
        (m) => m.EscaparateNoEncontradaComponent
      ),
  }
];
