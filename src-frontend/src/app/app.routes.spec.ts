import { adminOnlyGuard } from './guards/admin-only.guard';
import { areaClasicaGuard } from './guards/area-clasica.guard';
import { AreaMoiskimdoComponent } from './componentes/vistas/area-moiskimdo/marco/area-moiskimdo.component';
import { AreaInicioComponent } from './componentes/vistas/area-moiskimdo/inicio/area-inicio.component';
import { AreaClasesComponent } from './componentes/vistas/area-moiskimdo/clases/area-clases.component';
import { AreaExamenComponent } from './componentes/vistas/area-moiskimdo/examen/area-examen.component';
import { AreaDocumentosComponent } from './componentes/vistas/area-moiskimdo/documentos/area-documentos.component';
import { AreaRetoComponent } from './componentes/vistas/area-moiskimdo/reto/area-reto.component';
import { VistaPrincipalUserComponent } from './componentes/vistas/vista-principal-user/vista-principal-user.component';
import { TurnosUsuarioComponent } from './componentes/vistas/vista-principal-user/turnos-usuario/turnos-usuario.component';
import { sinLegadoTaemoiGuard } from './guards/sin-legado-taemoi.guard';
import { roleGuard } from './guards/role.guard';
import { plataformaGuard } from './guards/plataforma.guard';
import { profesorGuard } from './guards/profesor.guard';
import { misGruposGuard } from './guards/mis-grupos.guard';
import { entradaGoogleGuard } from './guards/entrada-google.guard';
import { esWebPlantilla } from './guards/web-plantilla.guard';
import { estilosPanelGuard } from './panel-nuevo/estilos-panel.guard';
import { estilosGestionGuard } from './panel-nuevo/estilos-gestion.guard';
import { gestionPanelGuard } from './panel-nuevo/no-encontrada/gestion-panel.guard';
import { NoEncontradaPanelComponent } from './panel-nuevo/no-encontrada/no-encontrada.component';
import { salirSinGuardarGuard } from './panel-nuevo/productos-alumno/salir-sin-guardar.guard';
import { MaterialExamenPanelComponent } from './panel-nuevo/material-examen/material-examen.component';
import { MaterialBloqueComponent } from './panel-nuevo/material-examen/material-bloque.component';
import { InicioComponent } from './panel-nuevo/inicio/inicio.component';
import { AlumnosComponent } from './panel-nuevo/alumnos/alumnos.component';
import { FichaAlumnoComponent } from './panel-nuevo/ficha/ficha-alumno.component';
import { MiPerfilComponent } from './panel-nuevo/mi-perfil/mi-perfil.component';
import { ProductosAlumnoPanelComponent } from './panel-nuevo/productos-alumno/productos-alumno-panel.component';
import { PasarListaComponent } from './panel-nuevo/asistencia/pasar-lista.component';
import { GruposComponent } from './panel-nuevo/grupos/grupos.component';
import { EditarGrupoComponent } from './panel-nuevo/grupos/editar-grupo.component';
import { GestionarAlumnosComponent } from './panel-nuevo/grupos/gestionar-alumnos.component';
import { GestionarTurnosAlumnoComponent } from './panel-nuevo/grupos/gestionar-turnos-alumno.component';
import { TesoreriaComponent } from './panel-nuevo/tesoreria/tesoreria.component';
import { ConvocatoriasComponent } from './panel-nuevo/convocatorias/convocatorias.component';
import { FestivosComponent } from './panel-nuevo/festivos/festivos.component';
import { EventosPanelComponent } from './panel-nuevo/eventos/eventos.component';
import { EventoFormularioComponent } from './panel-nuevo/eventos/evento-formulario.component';
import { ProductosComponent } from './panel-nuevo/productos/productos.component';
import { ProductoFormularioComponent } from './panel-nuevo/productos/producto-formulario.component';
import { PreinscripcionesPanelComponent } from './panel-nuevo/preinscripciones/preinscripciones.component';
import { SolicitudesPanelComponent } from './panel-nuevo/solicitudes/solicitudes.component';
import { CajaSedePanelComponent } from './panel-nuevo/caja-sede/caja-sede.component';
import { ConfiguracionPanelComponent } from './panel-nuevo/escuela/configuracion/configuracion.component';
import { RegistroAccionesComponent } from './panel-nuevo/escuela/registro/registro.component';
import { AltaAlumnoComponent } from './panel-nuevo/alta-alumno/alta-alumno.component';
import { BajasAlumnosComponent } from './panel-nuevo/bajas-alumnos/bajas-alumnos.component';
import { MiCajaPanelComponent } from './panel-nuevo/mi-caja/mi-caja.component';
import { EstilosPanelService } from './panel-nuevo/estilos-panel.service';
import { AuthenticationService } from './servicios/authentication/authentication.service';
import { Component, Type } from '@angular/core';
import { TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { NavigationStart, Router, RouterOutlet, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { ESPERA_MAXIMA_AREA_CLASICA_MS, areaNuevaGuard } from './guards/area-clasica.guard';
import { Catalogo } from './features/catalogo/catalogo.models';
import { CatalogoService } from './features/catalogo/catalogo.service';
import { PermisosSesionService } from './servicios/authentication/permisos-sesion.service';
import { resolverPortalContexto, routes } from './app.routes';
import { catalogoResolver } from './features/catalogo/catalogo.resolver';
import { Route, Routes } from '@angular/router';
import { SEO_ROUTES } from './core/constants/seo.constants';

/** Pantalla de gestión rediseñada: su ruta, el componente nuevo, los guards de `canActivate` y la data propia. */
type Rediseno = [ruta: string, componente: Type<unknown>, canActivate: unknown[], extra?: Record<string, unknown>];

const GESTION = [roleGuard];
const PROPIETARIO = [roleGuard, adminOnlyGuard];

/** Las 27 rutas de gestión que tenían dos entradas (la nueva tras el interruptor y la de hoy) hasta 8b-Z. */
const REDISENADAS: Rediseno[] = [
  ['adminpage', InicioComponent, GESTION],
  ['alumnosListar', AlumnosComponent, GESTION],
  ['preinscripciones', PreinscripcionesPanelComponent, GESTION],
  ['alumnosEditar/:id', FichaAlumnoComponent, GESTION],
  ['alumnos/:id/productos', ProductosAlumnoPanelComponent, GESTION],
  ['alumnosCrear', AltaAlumnoComponent, GESTION],
  ['alumnosEliminar', BajasAlumnosComponent, GESTION],
  ['gruposListar', GruposComponent, GESTION],
  ['gruposListar/:grupoId/lista', PasarListaComponent, GESTION, { prefijoAsistencia: 'gestion' }],
  ['gruposCrear', GruposComponent, GESTION, { crearGrupo: true }],
  ['gruposEditar/:id', EditarGrupoComponent, GESTION],
  ['gestionarAlumnos/:id', GestionarAlumnosComponent, GESTION],
  ['seleccionarAlumnos/:id', GestionarAlumnosComponent, GESTION, { seleccionarAlumnos: true }],
  ['gestionarTurnosAlumno/:alumnoId', GestionarTurnosAlumnoComponent, GESTION],
  ['turnosCrear', GruposComponent, GESTION, { crearTurno: true }],
  ['turnosEditar/:id', GruposComponent, GESTION, { editarTurno: true }],
  ['eventosListar', EventosPanelComponent, GESTION],
  ['eventosCrear', EventoFormularioComponent, GESTION],
  ['eventosEditar/:id', EventoFormularioComponent, GESTION],
  ['material-examen', MaterialExamenPanelComponent, GESTION],
  ['material-examen/:disciplina/:bloque', MaterialBloqueComponent, GESTION],
  ['productosListar', ProductosComponent, GESTION],
  ['productosCrear', ProductoFormularioComponent, GESTION],
  ['productosEditar/:id', ProductoFormularioComponent, GESTION],
  ['tesoreriaCobros', TesoreriaComponent, GESTION],
  ['cajaSede', CajaSedePanelComponent, GESTION],
  ['solicitudes', SolicitudesPanelComponent, GESTION],
  ['auditoriaSistema', RegistroAccionesComponent, PROPIETARIO],
  ['convocatoriasListar', ConvocatoriasComponent, GESTION],
  ['festivos', FestivosComponent, GESTION],
  ['configuracion-sistema', ConfiguracionPanelComponent, PROPIETARIO],
];

/** Permisos de una sesión (sin el interruptor del diseño, que desde 8b-Z no cuenta). */
function permisos(roles: string[]) {
  return { roles, esAdminPlataforma: false, sedes: [], variasSedes: false, tieneGrupos: false, capacidades: [] };
}

/** Lo que el responsable de sede no ve (decisión 370): el resto de pantallas de gestión le dejan pasar. */
const SOLO_GESTION = /^(alumnosEliminar|eventos(Listar|Crear|Editar)|productos(Listar|Crear|Editar)|sedes|miembros|material-examen)/;

describe('app routes', () => {
  it('plataformaErrores: carga solo gestión sin convertirla en pantalla nueva', () => {
    const ruta = routes.find((entrada) => entrada.path === 'plataformaErrores')!;
    expect(ruta.canMatch).toEqual([estilosGestionGuard]);
    expect(ruta.canActivate).toEqual([plataformaGuard]);
    expect(ruta.data?.['panelNuevo']).toBeUndefined();
    expect(ruta.canActivate).not.toContain(estilosPanelGuard);
  });

  // F4-3 (decisión 445): Logo y color y Nueva escuela llevan el estilo del panel, así que cargan también panel-nuevo.css.
  for (const camino of [
    'plataformaLogos',
    'plataformaNuevaEscuela',
    'plataformaImportarAlumnos',
    'plataformaDeportes',
    'plataformaDeportes/:id',
    'plataformaEscuelas',
    'plataformaEscuelas/:id',
  ]) {
    it(`${camino}: carga las hojas del panel y conserva el guard de plataforma`, () => {
      const ruta = routes.find((entrada) => entrada.path === camino)!;
      expect(ruta.canMatch).toEqual([estilosPanelGuard]);
      expect(ruta.canActivate).toEqual([plataformaGuard]);
      expect(ruta.data?.['panelNuevo']).toBeUndefined();
    });
  }

  it('plataformaDeportes/:id avisa antes de salir con cambios sin guardar', () => {
    const ruta = routes.find((entrada) => entrada.path === 'plataformaDeportes/:id')!;
    expect(ruta.canDeactivate).toEqual([salirSinGuardarGuard]);
  });

  describe('8b-Z: una sola entrada por pantalla rediseñada, la nueva, sin interruptor', () => {
    for (const [ruta, componente, canActivate, extra] of REDISENADAS) {
      it(`${ruta}: una entrada con la pantalla nueva, la hoja del panel y sus guards`, async () => {
        const entradas = routes.filter((route) => route.path === ruta);
        expect(entradas.length).toBe(1);
        const [entrada] = entradas;
        expect(entrada.canMatch).toEqual([estilosPanelGuard]);
        expect(entrada.canActivate).toEqual(canActivate as any);
        expect(entrada.resolve).toEqual({ catalogo: catalogoResolver });
        expect(entrada.data?.['portalContext']).toBe('admin');
        const gestion = ['ROLE_ADMIN', 'ROLE_MANAGER'];
        expect(entrada.data?.['requiredRoles']).toEqual(
          canActivate === PROPIETARIO
            ? ['ROLE_ADMIN']
            : SOLO_GESTION.test(ruta)
              ? gestion
              : [...gestion, 'ROLE_RESPONSABLE_SEDE']
        );
        for (const [clave, valor] of Object.entries(extra ?? {})) {
          expect(entrada.data?.[clave]).withContext(clave).toBe(valor);
        }
        expect(entrada.component).toBeUndefined();
        expect(await entrada.loadComponent!()).toBe(componente);
      });
    }

    it('panel/mi-perfil: abierta también al profesor y sin catálogo, que le daría 403 (decisión 419)', async () => {
      const entradas = routes.filter((route) => route.path === 'panel/mi-perfil');
      expect(entradas.length).toBe(1);
      const [entrada] = entradas;
      expect(entrada.canMatch).toEqual([estilosPanelGuard]);
      expect(entrada.canActivate).toEqual(GESTION as any);
      expect(entrada.resolve).toBeUndefined();
      expect(entrada.data?.['portalContext']).toBe('admin');
      expect(entrada.data?.['requiredRoles']).toEqual(['ROLE_ADMIN', 'ROLE_MANAGER', 'ROLE_RESPONSABLE_SEDE', 'ROLE_PROFESOR']);
      expect(await entrada.loadComponent!()).toBe(MiPerfilComponent);
    });

    it('material-examen: el bloque avisa al salir con una subida o un orden sin guardar, y la lista no', () => {
      expect(routes.find((r) => r.path === 'material-examen/:disciplina/:bloque')?.canDeactivate).toEqual([salirSinGuardarGuard]);
      expect(routes.find((r) => r.path === 'material-examen')?.canDeactivate).toBeUndefined();
    });

    it('ninguna ruta repite camino salvo los tres comodines (404 del panel, de la plantilla y el público), el grupo de la web por plantilla y el área clásica de usuario', () => {
      const caminos = routes
        .filter((route) => !route.canMatch?.includes(esWebPlantilla) && !route.canMatch?.includes(areaClasicaGuard))
        .map((route) => route.path)
        .filter((path) => path !== '**');
      expect(caminos.length).toBe(new Set(caminos).size);
      expect(routes.filter((route) => route.path === '**').length).toBe(3);
    });

    it('la salida sin guardar sigue en Preinscripciones, Productos y cargos, Mi perfil y la ficha del alumno', () => {
      expect(routes.find((route) => route.path === 'panel/mi-perfil')!.canDeactivate).toEqual([salirSinGuardarGuard]);
      expect(routes.find((route) => route.path === 'preinscripciones')!.canDeactivate).toEqual([salirSinGuardarGuard]);
      expect(routes.find((route) => route.path === 'alumnos/:id/productos')!.canDeactivate).toEqual([salirSinGuardarGuard]);
      expect(routes.find((route) => route.path === 'alumnosEditar/:id')!.canDeactivate).toEqual([salirSinGuardarGuard]);
    });

    it('alumnosEditar sin id (decisión 333): redirige al listado, solo con la ruta exacta', () => {
      const entradas = routes.filter((route) => route.path === 'alumnosEditar');
      expect(entradas.length).toBe(1);
      expect(entradas[0]).toEqual({ path: 'alumnosEditar', redirectTo: '/alumnosListar', pathMatch: 'full' });
    });

    it('alumnosEditar sin id: al navegar acaba en /alumnosListar; con id sigue en la ficha', async () => {
      @Component({ standalone: true, template: '<p class="listado">listado</p>' })
      class Listado {}
      @Component({ standalone: true, template: '<p class="ficha">ficha</p>' })
      class Ficha {}
      const redireccion = routes.find((route) => route.path === 'alumnosEditar')!;
      TestBed.configureTestingModule({
        providers: [
          provideRouter([
            redireccion,
            { path: 'alumnosEditar/:id', component: Ficha },
            { path: 'alumnosListar', component: Listado },
          ]),
        ],
      });
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/alumnosEditar');
      expect(TestBed.inject(Router).url).toBe('/alumnosListar');
      expect((harness.routeNativeElement as HTMLElement).querySelector('.listado')).not.toBeNull();
      await harness.navigateByUrl('/alumnosEditar/7');
      expect(TestBed.inject(Router).url).toBe('/alumnosEditar/7');
      expect((harness.routeNativeElement as HTMLElement).querySelector('.ficha')).not.toBeNull();
    });

    it('la pantalla del panel espera a la hoja panel-nuevo.css antes de abrirse', async () => {
      @Component({ standalone: true, template: '<p class="nueva">nueva</p>' })
      class PantallaNueva {}
      let resolverHoja!: () => void;
      const cargarHoja = jasmine.createSpy('cargar').and.returnValue(new Promise<void>((r) => (resolverHoja = r)));
      const entrada = routes.find((route) => route.path === 'alumnosListar')!;
      TestBed.configureTestingModule({
        providers: [
          provideRouter([{ ...entrada, canActivate: [], resolve: {}, loadComponent: () => Promise.resolve(PantallaNueva) }]),
          { provide: EstilosPanelService, useValue: { cargar: cargarHoja } },
        ],
      });
      const harness = await RouterTestingHarness.create();
      const navegacion = harness.navigateByUrl('/alumnosListar');
      await new Promise((r) => setTimeout(r));
      expect(cargarHoja).toHaveBeenCalledTimes(1);
      expect(TestBed.inject(Router).url).toBe('/');
      resolverHoja();
      await navegacion;
      expect(TestBed.inject(Router).url).toBe('/alumnosListar');
      expect((harness.routeNativeElement as HTMLElement).querySelector('.nueva')).not.toBeNull();
    });
  });

  describe('8b-Z (decisión 332): la sesión solo-profesor va a las pantallas nuevas', () => {
    it('Mi caja: una entrada, la nueva, con su guard de profesor, sin catálogo', async () => {
      const entradas = routes.filter((route) => route.path === 'mi-caja');
      expect(entradas.length).toBe(1);
      const [ruta] = entradas;
      expect(ruta.canMatch).toEqual([estilosPanelGuard]);
      expect(ruta.canActivate).toEqual([profesorGuard]);
      expect(ruta.resolve).toBeUndefined();
      expect(ruta.component).toBeUndefined();
      expect(await ruta.loadComponent!()).toBe(MiCajaPanelComponent);
      expect(routes.indexOf(ruta)).toBeLessThan(routes.findIndex((route) => route.path === '**'));
    });

    it('Mis grupos: una entrada, la nueva, con su guard, hijas diferidas del panel sin catálogo', async () => {
      const entradas = routes.filter((route) => route.path === 'mis-grupos');
      expect(entradas.length).toBe(1);
      const [ruta] = entradas;
      expect(ruta.canMatch).toEqual([estilosPanelGuard]);
      expect(ruta.canActivate).toEqual([misGruposGuard]);
      expect(ruta.resolve).toBeUndefined();
      expect(routes.indexOf(ruta)).toBeLessThan(routes.findIndex((route) => route.path === '**'));
      const hijas = await (ruta.loadChildren as () => Promise<Routes>)();
      expect(hijas.map((hija) => hija.path)).toEqual(['', 'alumnos/:alumnoId', ':grupoId/lista', ':grupoId']);
      expect(hijas.every((hija) => !hija.resolve && typeof hija.loadComponent === 'function')).toBeTrue();
      expect(await hijas[0].loadComponent!()).toBe((await import('./panel-nuevo/mis-grupos/mis-grupos.component')).MisGruposPanelComponent);
      expect(await hijas[1].loadComponent!()).toBe((await import('./panel-nuevo/mis-grupos/ficha-profesor-panel.component')).FichaProfesorPanelComponent);
      expect(await hijas[2].loadComponent!()).toBe((await import('./panel-nuevo/asistencia/pasar-lista.component')).PasarListaComponent);
      expect(hijas[2].data).toEqual({ prefijoAsistencia: 'profesor' });
      expect(hijas[2].canDeactivate).toEqual([salirSinGuardarGuard]);
      expect(await hijas[3].loadComponent!()).toBe((await import('./panel-nuevo/mis-grupos/grupo.component')).GrupoPanelComponent);
    });

    for (const [camino, url] of [['mi-caja', '/mi-caja'], ['mis-grupos', '/mis-grupos']] as const) {
      it(`${url} con una sesión solo-profesor (sin interruptor en sus permisos): abre la pantalla nueva`, async () => {
        @Component({ standalone: true, template: '<p class="nueva">nueva</p>' })
        class PantallaNueva {}
        const ruta = routes.find((route) => route.path === camino)!;
        const carga =
          camino === 'mi-caja'
            ? { loadComponent: jasmine.createSpy('nueva').and.resolveTo(PantallaNueva) }
            : { loadChildren: jasmine.createSpy('nuevas').and.resolveTo([{ path: '', component: PantallaNueva }]) };
        TestBed.configureTestingModule({
          providers: [
            provideRouter([{ ...ruta, canActivate: [], ...carga }]),
            { provide: PermisosSesionService, useValue: { tiene: () => false, obtener: () => of(permisos(['PROFESOR'])) } },
            { provide: EstilosPanelService, useValue: { cargar: () => Promise.resolve() } },
          ],
        });
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl(url);
        expect(TestBed.inject(Router).url).toBe(url);
        expect((harness.routeNativeElement as HTMLElement).querySelector('.nueva')).not.toBeNull();
      });
    }
  });

  it('declara requiredRoles en todas las rutas protegidas por roleGuard', () => {
    const protectedRoutes = routes.filter((route) => route.canActivate?.includes(roleGuard));

    expect(protectedRoutes.length).toBeGreaterThan(0);
    expect(protectedRoutes.every((route) => Array.isArray(route.data?.['requiredRoles']) && route.data?.['requiredRoles'].length > 0)).toBeTrue();
  });

  it('protege auditoría y configuración con guard de admin', () => {
    const todas = routes.filter((route) => route.path === 'auditoriaSistema' || route.path === 'configuracion-sistema');
    expect(todas.length).toBe(2);
    for (const route of todas) {
      expect(route.canActivate).toEqual([roleGuard, adminOnlyGuard]);
      expect(route.data?.['requiredRoles']).toEqual(['ROLE_ADMIN']);
    }
  });

  it('login: perezoso, sin guards, noindex, y resuelve VistaLoginComponent', async () => {
    const ruta = routes.find((route) => route.path === 'login');

    expect(ruta?.component).toBeUndefined();
    expect(ruta?.canActivate).toBeUndefined();
    expect(ruta?.data?.['seo']).toBe(SEO_ROUTES.noIndex);
    const { VistaLoginComponent } = await import('./componentes/vistas/vista-login/vista-login.component');
    expect(await ruta!.loadComponent!()).toBe(VistaLoginComponent);
  });

  it('login/google (decisión 384): solo su guard, sin pantalla, roles ni catálogo, antes de los comodines', () => {
    const indice = routes.findIndex((route) => route.path === 'login/google');
    const ruta = routes[indice];

    expect(ruta?.canActivate).toEqual([entradaGoogleGuard]);
    expect(ruta?.component).toBeUndefined();
    expect(ruta?.loadComponent).toBeUndefined();
    expect(ruta?.data?.['requiredRoles']).toBeUndefined();
    expect(ruta?.resolve?.['catalogo']).toBeUndefined();
    expect(indice).toBeGreaterThanOrEqual(0);
    expect(indice).toBeLessThan(routes.findIndex((route) => route.path === '**'));
  });

  it('protege errores de plataforma con su propio guard, sin roles de escuela ni catálogo', () => {
    const plataformaIndex = routes.findIndex((route) => route.path === 'plataformaErrores');
    const plataformaRoute = routes[plataformaIndex];

    expect(plataformaRoute?.canActivate).toEqual([plataformaGuard]);
    expect(plataformaRoute?.data?.['requiredRoles']).toBeUndefined();
    expect(plataformaRoute?.resolve?.['catalogo']).toBeUndefined();
    expect(plataformaIndex).toBeLessThan(routes.findIndex((route) => route.path === '**'));
    expect(resolverPortalContexto('/plataformaErrores')).not.toBe('user');
  });

  it('protege el logo de la escuela con el guard de plataforma, sin roles de escuela ni catálogo', () => {
    const indice = routes.findIndex((route) => route.path === 'plataformaLogos');
    const ruta = routes[indice];

    expect(ruta?.canActivate).toEqual([plataformaGuard]);
    expect(ruta?.loadComponent).toBeDefined();
    expect(ruta?.data?.['requiredRoles']).toBeUndefined();
    expect(ruta?.resolve?.['catalogo']).toBeUndefined();
    expect(indice).toBeLessThan(routes.findIndex((route) => route.path === '**'));
    expect(resolverPortalContexto('/plataformaLogos')).not.toBe('user');
  });

  it('mantiene el portal user accesible para cuentas duales y usuarios finales', () => {
    const userRoute = routes.find((route) => route.path === 'userpage');

    expect(userRoute?.data?.['requiredRoles']).toEqual(['ROLE_ADMIN', 'ROLE_MANAGER', 'ROLE_USER']);
  });

  it('resuelve el contexto visual del portal a partir de metadata de ruta', () => {
    expect(resolverPortalContexto('/userpage/turnos')).toBe('user');
    expect(resolverPortalContexto('/alumnosEditar/10')).toBe('admin');
    expect(resolverPortalContexto('/contacto')).toBe('public');
  });

  it('toda ruta protegida por roleGuard resuelve el catálogo antes de activarse, salvo Mi perfil y el selector de escuela (abiertas al profesor)', () => {
    const sinCatalogo = ['panel/mi-perfil', 'elegir-escuela'];
    const protectedRoutes = routes.filter(
      (route) => route.canActivate?.includes(roleGuard) && !sinCatalogo.includes(route.path ?? '')
    );

    expect(protectedRoutes.every((route) => route.resolve?.['catalogo'] === catalogoResolver)).toBeTrue();
  });

  it('las rutas públicas no piden el catálogo autenticado', () => {
    const publicRoutes = routes.filter((route) => !route.canActivate?.includes(roleGuard));

    expect(publicRoutes.some((route) => route.resolve?.['catalogo'])).toBeFalse();
  });

  it('404 del panel (8b-M2b): ** con gestionPanelGuard (y la hoja al activarse) va antes del comodín público', async () => {
    const comodines = routes.filter((route) => route.path === '**');
    expect(comodines.length).toBe(3);
    expect(routes[routes.length - 1]).toBe(comodines[2]);
    const [panel, plantilla, publico] = comodines;
    expect(plantilla.canMatch).toEqual([esWebPlantilla]);
    expect(panel.canMatch).toEqual([gestionPanelGuard]);
    expect(panel.canActivate).toEqual([estilosPanelGuard]);
    expect(panel.data?.['panelNuevo']).toBeTrue();
    expect(await panel.loadComponent!()).toBe(NoEncontradaPanelComponent);
    expect(publico.canMatch).toBeUndefined();
    expect(publico.canActivate).toBeUndefined();
    expect(await publico.loadComponent!()).not.toBe(NoEncontradaPanelComponent);
  });

  it('404: una sesión de familia cae al público sin cargar la hoja del panel', async () => {
    @Component({ standalone: true, template: '<p class="publico">404</p>' })
    class Publico {}
    const [panel] = routes.filter((route) => route.path === '**');
    const cargarHoja = jasmine.createSpy('cargar').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ ...panel, loadComponent: () => Promise.resolve(NoEncontradaPanelComponent) }, { path: '**', component: Publico }]),
        { provide: PermisosSesionService, useValue: { tiene: () => false, obtener: () => of(permisos(['FAMILIA'])) } },
        { provide: EstilosPanelService, useValue: { cargar: cargarHoja } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/no-existe');
    expect((harness.routeNativeElement as HTMLElement).querySelector('.publico')).not.toBeNull();
    expect(cargarHoja).not.toHaveBeenCalled();
  });

  // 8b-3k: las dos rutas del propietario conservan roleGuard y adminOnlyGuard (riesgo: perder un guard).
  for (const [ruta, url] of [
    ['configuracion-sistema', '/configuracion-sistema'],
    ['auditoriaSistema', '/auditoriaSistema'],
  ] as const) {
    for (const [rolesSesion, entra] of [[['ROLE_MANAGER'], false], [['ROLE_USER'], false], [['ROLE_ADMIN'], true]] as const) {
      it(`${ruta} (8b-3k): ${rolesSesion.join(', ')} ${entra ? 'entra' : 'no entra (roleGuard y adminOnlyGuard)'}`, async () => {
        @Component({ standalone: true, template: '<p class="nueva">nueva</p>' })
        class PantallaNueva {}
        @Component({ standalone: true, template: '<p class="portada">portada</p>' })
        class Portada {}
        const entrada = routes.find((route) => route.path === ruta)!;
        const cargar = jasmine.createSpy('loadComponent nuevo').and.returnValue(Promise.resolve(PantallaNueva));
        TestBed.configureTestingModule({
          providers: [
            // Los guards de verdad (canMatch y canActivate de la entrada); solo se quita el catálogo.
            provideRouter([{ ...entrada, resolve: {}, loadComponent: cargar }, { path: '', component: Portada }]),
            { provide: PermisosSesionService, useValue: { tiene: () => false, obtener: () => of(permisos([...rolesSesion])) } },
            { provide: EstilosPanelService, useValue: { cargar: () => Promise.resolve() } },
            {
              provide: AuthenticationService,
              useValue: { resolverRolesDisponibles: () => of([...rolesSesion]), capacidadesDeResponsable: () => of([]) },
            },
          ],
        });
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl(url);
        await harness.fixture.whenStable();
        const pagina = harness.routeNativeElement as HTMLElement;
        if (entra) {
          expect(cargar).toHaveBeenCalled();
          expect(pagina.querySelector('.nueva')).not.toBeNull();
          expect(TestBed.inject(Router).url).toBe(url);
        } else {
          expect(cargar).not.toHaveBeenCalled();
          expect(pagina.querySelector('.nueva')).toBeNull();
          expect(TestBed.inject(Router).url).toBe('/');
        }
      });
    }
  }
  // W12c: «Web · Contenido» con los guards de «Web · Tema» (propietario, nunca Moiskimdo) y perezosa.
  it('web-contenido: perezosa, con los mismos guards que web-tema', async () => {
    const tema = routes.find((ruta) => ruta.path === 'web-tema')!;
    const contenido = routes.find((ruta) => ruta.path === 'web-contenido')!;
    expect(contenido.canMatch).toEqual([estilosPanelGuard]);
    expect(contenido.canActivate).toEqual([roleGuard, adminOnlyGuard, sinLegadoTaemoiGuard]);
    expect(contenido.canActivate).toEqual(tema.canActivate as any);
    expect(contenido.canDeactivate).toEqual([salirSinGuardarGuard]);
    expect(contenido.data).toEqual(tema.data);
    expect(contenido.resolve).toEqual({ catalogo: catalogoResolver });
    const componente = await (contenido.loadComponent as () => Promise<unknown>)();
    expect((componente as { name: string }).name).toContain('WebContenidoComponent');
  });
});

/**
 * Área de usuario (fase 3): las rutas de hoy (`/userpage`, `/userpage/turnos`) quedan para el área clásica con
 * `areaClasicaGuard` y van antes; el área nueva de Moiskimdo va detrás, sin `canMatch`: UNA ruta padre con su marco y
 * las pantallas como hijas (el marco y su estado siguen vivos al cambiar de pestaña).
 */
describe('app routes · área de usuario clásica y área nueva de Moiskimdo', () => {
  const PANTALLAS: [string, Type<unknown>][] = [
    ['', AreaInicioComponent],
    ['clases', AreaClasesComponent],
    ['examen', AreaExamenComponent],
    ['documentos', AreaDocumentosComponent],
    ['reto', AreaRetoComponent],
  ];
  const nuevas = () => routes.filter((r) => r.path?.startsWith('userpage') && !r.canMatch);
  const area = () => nuevas()[0];
  const clasica = (path: string) => routes.find((r) => r.path === path && r.canMatch?.includes(areaClasicaGuard))!;

  it('las dos rutas de hoy llevan areaClasicaGuard, su pantalla de siempre y van antes que la nueva', async () => {
    const vieja = clasica('userpage');
    const turnos = clasica('userpage/turnos');
    expect(vieja.canMatch).toEqual([areaClasicaGuard]);
    expect(turnos.canMatch).toEqual([areaClasicaGuard]);
    expect(await vieja.loadComponent!()).toBe(VistaPrincipalUserComponent);
    expect(await turnos.loadComponent!()).toBe(TurnosUsuarioComponent);
    expect(routes.indexOf(vieja)).toBeLessThan(routes.indexOf(area()));
    expect(routes.indexOf(turnos)).toBeLessThan(routes.indexOf(area()));
  });

  it('una sola ruta padre: sin canMatch, sin marco global, portal user, roleGuard y la defensa, catálogo y el marco', async () => {
    expect(nuevas().length).toBe(1);
    const ruta = area();
    expect(ruta.path).toBe('userpage');
    expect(ruta.canMatch).toBeUndefined();
    expect(ruta.data?.['sinMarcoGlobal']).toBeTrue();
    expect(ruta.data?.['portalContext']).toBe('user');
    expect(ruta.data?.['requiredRoles']).toEqual(['ROLE_ADMIN', 'ROLE_MANAGER', 'ROLE_USER']);
    expect(ruta.canActivate).toEqual([roleGuard, areaNuevaGuard]);
    expect(ruta.canActivateChild).toEqual([areaNuevaGuard]);
    expect(ruta.resolve?.['catalogo']).toBe(catalogoResolver);
    expect(await ruta.loadComponent!()).toBe(AreaMoiskimdoComponent);
  });

  it('hijas: las cinco pantallas perezosas (Inicio exacta) y turnos como redirección', async () => {
    const hijas = area().children!;
    expect(hijas.map((h) => h.path)).toEqual([...PANTALLAS.map(([p]) => p), 'turnos']);
    for (const [path, pantalla] of PANTALLAS) {
      const hija = hijas.find((h) => h.path === path)!;
      expect(hija.canMatch).withContext(path).toBeUndefined();
      expect(await hija.loadComponent!()).withContext(path).toBe(pantalla);
    }
    expect(hijas[0].pathMatch).toBe('full');
    expect(hijas.find((h) => h.path === 'turnos')!.redirectTo).toEqual(jasmine.any(Function));
  });

  it('cierre del área: una ruta sin path, con matcher, areaClasicaGuard y una hija que redirige, entre las clásicas y la nueva', () => {
    const cierres = routes.filter((r) => r.matcher && r.canMatch?.includes(areaClasicaGuard));
    expect(cierres.length).toBe(1);
    const cierre = cierres[0];
    expect(cierre.path).toBeUndefined();
    expect(cierre.canMatch).toEqual([areaClasicaGuard]);
    expect(cierre.component).toBeUndefined();
    expect(cierre.loadComponent).toBeUndefined();
    // Angular no evalúa canMatch en una ruta con redirectTo: la redirección cuelga de una hija.
    expect(cierre.redirectTo).toBeUndefined();
    expect(cierre.children?.length).toBe(1);
    expect(cierre.children![0].redirectTo).toEqual(jasmine.any(Function));
    expect(routes.indexOf(cierre)).toBeGreaterThan(routes.indexOf(clasica('userpage/turnos')));
    expect(routes.indexOf(cierre)).toBeLessThan(routes.indexOf(area()));
  });

  it('resolverPortalContexto: todas las URL del área siguen en el portal user; lo que no es hija, no', () => {
    for (const url of ['/userpage', '/userpage?alumnoId=3', '/userpage/clases', '/userpage/examen', '/userpage/documentos', '/userpage/reto', '/userpage/reto#x', '/userpage/turnos']) {
      expect(resolverPortalContexto(url)).withContext(url).toBe('user');
    }
    expect(resolverPortalContexto('/userpage/no-existe')).toBe('public');
    expect(resolverPortalContexto('/userpage/clases/3')).toBe('public');
  });

  describe('al navegar (guards de rol y catálogo fuera; el área clásica según un guard falso)', () => {
    @Component({ standalone: true, imports: [RouterOutlet], template: '<router-outlet />' })
    class Marco {}
    @Component({ standalone: true, template: '<p class="clasica">clásica</p>' })
    class Clasica {}
    @Component({ standalone: true, template: '<p class="nueva">nueva</p>' })
    class Nueva {}
    @Component({ standalone: true, template: '<p>no encontrada</p>' })
    class NoEncontrada {}

    let esClasica: boolean;

    /** Catálogo mínimo: solo la organización (lo único que mira `areaClasicaGuard`). */
    const catalogoDe = (legado: boolean) =>
      ({ organizacion: { id: legado ? 1 : 2, comportamientoLegadoTaemoi: legado } }) as unknown as Catalogo;

    interface OpcionesTabla {
      /** Con el cierre del área (la ruta con matcher); sin él, solo queda la defensa del área nueva. */
      readonly cierre?: boolean;
      /** Con los `canActivate` y `canActivateChild` del área nueva (sin `roleGuard`): la defensa en profundidad. */
      readonly defensa?: boolean;
      /** `areaClasicaGuard` de verdad en lugar del falso (decide el catálogo falso de `cargar`). */
      readonly guardReal?: boolean;
      /** El catálogo falso; por defecto, el que corresponde a `esClasica` (Moiskimdo si es falso). */
      readonly cargar?: () => Observable<Catalogo>;
    }

    /** La tabla real de `userpage` en su orden (también el cierre con matcher), con pantallas falsas y un 404 al final. */
    function configurar(opciones: OpcionesTabla = {}): void {
      const { cierre = true, defensa = false, guardReal = false } = opciones;
      const canMatch = guardReal ? [areaClasicaGuard] : [() => esClasica];
      const tabla: Routes = routes
        .filter((r) => r.path?.startsWith('userpage') || r.canMatch?.includes(areaClasicaGuard))
        .filter((r) => cierre || !r.matcher)
        .map((r): Route => {
          const base = { path: r.path, data: r.data };
          if (r.matcher) {
            return { matcher: r.matcher, canMatch, children: r.children };
          }
          if (r.canMatch?.includes(areaClasicaGuard)) {
            return { ...base, canMatch, component: Clasica };
          }
          const hijas = r.children!.map((h) => (h.redirectTo !== undefined ? { ...h } : { path: h.path, pathMatch: h.pathMatch, component: Nueva }));
          const canActivate = defensa ? r.canActivate?.filter((g) => g !== roleGuard) : undefined;
          const canActivateChild = defensa ? r.canActivateChild : undefined;
          return { ...base, component: Marco, children: hijas, canActivate, canActivateChild };
        });
      TestBed.configureTestingModule({
        providers: [
          provideRouter([...tabla, { path: '**', component: NoEncontrada }]),
          { provide: CatalogoService, useValue: { cargar: opciones.cargar ?? (() => of(catalogoDe(!esClasica))) } },
        ],
      });
    }

    async function montar(opciones: OpcionesTabla = {}): Promise<RouterTestingHarness> {
      configurar(opciones);
      return RouterTestingHarness.create();
    }

    /** URL con un grupo entre paréntesis bajo `/userpage` (la hija primaria va en el grupo, no en los segmentos). */
    const CON_PARENTESIS: [url: string, destino: string][] = [
      ['/userpage/(clases)', '/userpage'],
      ['/userpage/(reto)', '/userpage'],
      ['/userpage/(examen)', '/userpage'],
      ['/userpage/(documentos)', '/userpage'],
      ['/userpage/(primary:clases)', '/userpage'],
      ['/userpage/(clases)?alumnoId=3#x', '/userpage?alumnoId=3#x'],
    ];

    const texto = (harness: RouterTestingHarness) => (harness.routeNativeElement as HTMLElement).textContent?.trim();

    it('Moiskimdo (guard en falso): /userpage y sus pantallas abren el área nueva y /userpage/turnos va a Clases con su alumnoId', async () => {
      esClasica = false;
      const harness = await montar();
      for (const url of ['/userpage', '/userpage/clases', '/userpage/examen', '/userpage/documentos', '/userpage/reto']) {
        await harness.navigateByUrl(url);
        expect(texto(harness)).withContext(url).toBe('nueva');
      }
      await harness.navigateByUrl('/userpage/turnos?alumnoId=3');
      expect(TestBed.inject(Router).url).toBe('/userpage/clases?alumnoId=3');
      expect(texto(harness)).toBe('nueva');
      await harness.navigateByUrl('/userpage/turnos');
      expect(TestBed.inject(Router).url).toBe('/userpage/clases');
    });

    it('otra escuela o web por plantilla (guard en verdadero): /userpage y /userpage/turnos siguen en el área clásica', async () => {
      esClasica = true;
      const harness = await montar();
      await harness.navigateByUrl('/userpage');
      expect(texto(harness)).toBe('clásica');
      await harness.navigateByUrl('/userpage/turnos?alumnoId=3');
      expect(TestBed.inject(Router).url).toBe('/userpage/turnos?alumnoId=3');
      expect(texto(harness)).toBe('clásica');
    });

    it('guard en verdadero: ninguna URL bajo /userpage llega al área nueva; las pantallas nuevas vuelven a /userpage con su consulta', async () => {
      esClasica = true;
      const harness = await montar();
      const router = TestBed.inject(Router);
      const urls = [
        '/userpage',
        '/userpage/',
        '/userpage/turnos',
        '/userpage/clases',
        '/userpage/examen',
        '/userpage/documentos',
        '/userpage/reto',
        '/userpage/no-existe',
        '/userpage/clases/x',
        '/userpage/reto/x/y',
      ];
      for (const url of urls) {
        await harness.navigateByUrl(url);
        expect(texto(harness)).withContext(url).toBe('clásica');
      }
      await harness.navigateByUrl('/userpage/reto?alumnoId=3');
      expect(router.url).toBe('/userpage?alumnoId=3');
      expect(texto(harness)).toBe('clásica');
      await harness.navigateByUrl('/userpage/clases?alumnoId=3#hoy');
      expect(router.url).toBe('/userpage?alumnoId=3#hoy');
    });

    it('guard en verdadero: las URL con la pantalla entre paréntesis tampoco llegan al área nueva', async () => {
      esClasica = true;
      const harness = await montar();
      const router = TestBed.inject(Router);
      for (const [url, destino] of CON_PARENTESIS) {
        await harness.navigateByUrl('/');
        await harness.navigateByUrl(url);
        expect(texto(harness)).withContext(url).toBe('clásica');
        expect(router.url).withContext(url).toBe(destino);
      }
    });

    it('guard en falso (Moiskimdo): las URL entre paréntesis abren su pantalla como hasta ahora', async () => {
      esClasica = false;
      const harness = await montar();
      const router = TestBed.inject(Router);
      for (const [url] of CON_PARENTESIS) {
        await harness.navigateByUrl(url);
        expect(texto(harness)).withContext(url).toBe('nueva');
      }
      expect(router.url).toBe('/userpage/clases?alumnoId=3#x');
    });

    it('defensa del área nueva por sí sola (sin el cierre): con el área clásica, su canActivate lleva a /userpage con consulta y fragmento', async () => {
      esClasica = true;
      const harness = await montar({ cierre: false, defensa: true });
      const router = TestBed.inject(Router);
      for (const [url, destino] of [
        ['/userpage/clases', '/userpage'],
        ['/userpage/reto?alumnoId=3', '/userpage?alumnoId=3'],
        ['/userpage/examen#hoy', '/userpage#hoy'],
        ...CON_PARENTESIS,
      ]) {
        await harness.navigateByUrl('/');
        await harness.navigateByUrl(url);
        expect(texto(harness)).withContext(url).toBe('clásica');
        expect(router.url).withContext(url).toBe(destino);
      }
    });

    it('defensa del área nueva al cambiar de pestaña (sin el cierre): si la decisión pasa a clásica dentro del área, la hija siguiente vuelve a /userpage', async () => {
      esClasica = false;
      const harness = await montar({ cierre: false, defensa: true });
      const router = TestBed.inject(Router);
      await harness.navigateByUrl('/userpage/clases?alumnoId=3');
      expect(texto(harness)).toBe('nueva');

      // Sin salir del marco: el canActivate del padre no vuelve a correr, solo el de las hijas.
      esClasica = true;
      await harness.navigateByUrl('/userpage/reto?alumnoId=3#hoy');
      expect(router.url).toBe('/userpage?alumnoId=3#hoy');
      expect(texto(harness)).toBe('clásica');
    });

    it('defensa del área nueva con Moiskimdo: deja pasar; y con la tabla entera, sin bucles en ningún caso', async () => {
      esClasica = false;
      let harness = await montar({ cierre: false, defensa: true });
      for (const url of ['/userpage', '/userpage/clases', '/userpage/reto?alumnoId=3', '/userpage/(examen)']) {
        await harness.navigateByUrl(url);
        expect(texto(harness)).withContext(url).toBe('nueva');
      }
      expect(TestBed.inject(Router).url).toBe('/userpage/examen');
      for (const clasicaSiNo of [true, false]) {
        TestBed.resetTestingModule();
        esClasica = clasicaSiNo;
        harness = await montar({ defensa: true });
        const router = TestBed.inject(Router);
        let navegaciones = 0;
        router.events.subscribe((e) => (navegaciones += e instanceof NavigationStart ? 1 : 0));
        for (const url of ['/userpage', '/userpage/clases?alumnoId=3', '/userpage/(reto)', '/userpage/turnos']) {
          navegaciones = 0;
          await harness.navigateByUrl(url);
          expect(texto(harness)).withContext(`${clasicaSiNo} ${url}`).toBe(clasicaSiNo ? 'clásica' : 'nueva');
          expect(navegaciones).withContext(`${clasicaSiNo} ${url}`).toBeLessThanOrEqual(1);
        }
      }
    });

    describe('con areaClasicaGuard de verdad (catálogo falso)', () => {
      it('una sola decisión por navegación: un error del catálogo y después el de Moiskimdo no parten /userpage/clases entre la clásica y el cierre', async () => {
        let llamadas = 0;
        const harness = await montar({
          guardReal: true,
          defensa: true,
          cargar: () => (++llamadas === 1 ? throwError(() => new Error('500')) : of(catalogoDe(true))),
        });
        const router = TestBed.inject(Router);
        await harness.navigateByUrl('/userpage/clases?alumnoId=3');
        expect(texto(harness)).toBe('clásica');
        expect(router.url).toBe('/userpage?alumnoId=3');
        // La navegación siguiente vuelve a decidir: el catálogo ya llega y es el de Moiskimdo.
        await harness.navigateByUrl('/userpage/clases');
        expect(texto(harness)).toBe('nueva');
      });

      it('catálogo sin respuesta: /userpage/clases espera una sola vez la espera máxima (no una por cada ruta que lo mira), y otra petición vuelve a decidir', fakeAsync(() => {
        const colgada = new Subject<Catalogo>();
        let fuente: Observable<Catalogo> = colgada;
        configurar({ guardReal: true, defensa: true, cargar: () => fuente });
        const router = TestBed.inject(Router);
        let terminada = false;
        void router.navigateByUrl('/userpage/clases?alumnoId=3').then(() => (terminada = true));
        tick(ESPERA_MAXIMA_AREA_CLASICA_MS - 1);
        expect(terminada).toBeFalse();
        tick(1);
        expect(terminada).toBeTrue();
        expect(router.url).toBe('/userpage?alumnoId=3');
        // Con la misma petición aún colgada, la navegación siguiente no vuelve a esperar.
        terminada = false;
        void router.navigateByUrl('/userpage/reto').then(() => (terminada = true));
        tick(0);
        expect(terminada).toBeTrue();
        expect(router.url).toBe('/userpage');
        // Otra petición (el catálogo se invalidó al cambiar de sesión): se vuelve a decidir, ahora Moiskimdo.
        fuente = of(catalogoDe(true));
        void router.navigateByUrl('/userpage/reto');
        tick(0);
        expect(router.url).toBe('/userpage/reto');
        flush();
      }));
    });

    it('guard en falso: las pantallas abren el área; lo que no es pantalla, el 404 (nunca el área ni la clásica)', async () => {
      esClasica = false;
      const harness = await montar();
      await harness.navigateByUrl('/userpage/reto?alumnoId=3');
      expect(texto(harness)).toBe('nueva');
      expect(TestBed.inject(Router).url).toBe('/userpage/reto?alumnoId=3');
      // La barra final deja un segmento vacío: como en el resto de la web (y antes del área nueva), el 404.
      for (const url of ['/userpage/', '/userpage/no-existe', '/userpage/clases/x']) {
        await harness.navigateByUrl(url);
        expect(texto(harness)).withContext(url).toBe('no encontrada');
      }
    });

    it('el guard se mira en cada navegación: al cambiar de escuela no queda la decisión anterior', async () => {
      esClasica = false;
      const harness = await montar();
      await harness.navigateByUrl('/userpage/reto');
      expect(texto(harness)).toBe('nueva');
      esClasica = true;
      await harness.navigateByUrl('/userpage/clases');
      expect(texto(harness)).toBe('clásica');
      expect(TestBed.inject(Router).url).toBe('/userpage');
      esClasica = false;
      await harness.navigateByUrl('/userpage/examen');
      expect(texto(harness)).toBe('nueva');
    });
  });
});
