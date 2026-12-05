import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { CanMatchFn, Router, UrlTree } from '@angular/router';
import { NEVER, Observable, Subject, firstValueFrom, isObservable, of, throwError } from 'rxjs';

import { Catalogo } from '../features/catalogo/catalogo.models';
import { CatalogoService } from '../features/catalogo/catalogo.service';
import { AuthenticationService } from '../servicios/authentication/authentication.service';
import { ponerMetaWebPlantilla } from '../testing/meta-web-plantilla';
import { ESPERA_MAXIMA_AREA_CLASICA_MS, areaClasicaGuard } from './area-clasica.guard';

describe('areaClasicaGuard (área de usuario: clásica o la nueva de Moiskimdo)', () => {
  let cargar: jasmine.Spy<() => Observable<Catalogo>>;
  let roles: string[];
  let alumnosPropios: jasmine.Spy<() => Observable<{ id: number }[]>>;
  let url: UrlTree | null;
  /** Id de la navegación en curso (`Router.currentNavigation().id`); `null` fuera de una navegación. */
  let idNavegacion: number | null;
  let quitarMeta: (() => void) | null = null;

  const ejecutar: CanMatchFn = (...parametros) => TestBed.runInInjectionContext(() => areaClasicaGuard(...parametros));

  async function resultado(): Promise<unknown> {
    const r = ejecutar({ path: 'userpage' }, []);
    return isObservable(r) ? firstValueFrom(r) : r;
  }

  const catalogo = (legado: boolean) => ({ organizacion: { id: legado ? 1 : 2, comportamientoLegadoTaemoi: legado } }) as unknown as Catalogo;

  beforeEach(() => {
    cargar = jasmine.createSpy('cargar');
    roles = ['ROLE_USER'];
    alumnosPropios = jasmine.createSpy('obtenerTodosLosAlumnos').and.returnValue(of([{ id: 7 }]));
    url = null;
    idNavegacion = null;
    TestBed.configureTestingModule({
      providers: [
        { provide: CatalogoService, useValue: { cargar } },
        {
          provide: AuthenticationService,
          useValue: {
            resolverRolesDisponibles: () => of(roles),
            tieneAccesoAdmin: (r: string[]) => r.includes('ROLE_ADMIN') || r.includes('ROLE_MANAGER'),
            obtenerTodosLosAlumnos: alumnosPropios,
          },
        },
        {
          provide: Router,
          useValue: {
            currentNavigation: () =>
              url || idNavegacion !== null ? { id: idNavegacion ?? undefined, extractedUrl: url, initialUrl: url } : null,
          },
        },
      ],
    });
  });

  afterEach(() => {
    quitarMeta?.();
    quitarMeta = null;
  });

  /** Árbol de URL mínimo con los parámetros de consulta (lo único que mira el guard). */
  function conUrl(consulta: Record<string, string>): void {
    url = { queryParamMap: { get: (k: string) => consulta[k] ?? null } } as unknown as UrlTree;
  }

  it('con la meta de la web por plantilla (Sierra Sur): área clásica, sin pedir el catálogo', async () => {
    quitarMeta = ponerMetaWebPlantilla();
    cargar.and.returnValue(of(catalogo(true)));
    expect(await resultado()).toBeTrue();
    expect(cargar).not.toHaveBeenCalled();
  });

  it('sin meta y con sesión de Moiskimdo (legado): el área nueva', async () => {
    cargar.and.returnValue(of(catalogo(true)));
    expect(await resultado()).toBeFalse();
  });

  it('sin meta y con sesión de otra escuela: área clásica (no ve el escudo ni la dirección de Moiskimdo)', async () => {
    cargar.and.returnValue(of(catalogo(false)));
    expect(await resultado()).toBeTrue();
  });

  it('si el catálogo falla: área clásica (la de siempre)', async () => {
    cargar.and.returnValue(throwError(() => new Error('500')));
    expect(await resultado()).toBeTrue();
  });

  it('si el catálogo no contesta, no se queda colgado: área clásica al pasar la espera máxima', fakeAsync(() => {
    cargar.and.returnValue(NEVER);
    let valor: unknown = 'pendiente';
    const r = ejecutar({ path: 'userpage' }, []);
    (r as Observable<boolean>).subscribe((v) => (valor = v));
    tick(ESPERA_MAXIMA_AREA_CLASICA_MS - 1);
    expect(valor).toBe('pendiente');
    tick(1);
    expect(valor).toBeTrue();
  }));

  it('«Ver como familia» del panel (alumnoId ajeno con gestión) en Moiskimdo: el área nueva (vista previa)', async () => {
    roles = ['ROLE_ADMIN'];
    conUrl({ alumnoId: '99' });
    cargar.and.returnValue(of(catalogo(true)));
    expect(await resultado()).toBeFalse();
    expect(alumnosPropios).not.toHaveBeenCalled();
  });

  it('«Ver como familia» con la meta de la web por plantilla: área clásica', async () => {
    quitarMeta = ponerMetaWebPlantilla();
    roles = ['ROLE_ADMIN'];
    conUrl({ alumnoId: '99' });
    cargar.and.returnValue(of(catalogo(true)));
    expect(await resultado()).toBeTrue();
  });

  it('«Ver como familia» en otra escuela (no legado): área clásica', async () => {
    roles = ['ROLE_MANAGER'];
    conUrl({ alumnoId: '99' });
    cargar.and.returnValue(of(catalogo(false)));
    expect(await resultado()).toBeTrue();
  });

  it('«Ver como familia» con el catálogo en error: área clásica', async () => {
    roles = ['ROLE_ADMIN'];
    conUrl({ alumnoId: '99' });
    cargar.and.returnValue(throwError(() => new Error('500')));
    expect(await resultado()).toBeTrue();
  });

  it('una familia con alumnoId: decide el catálogo', async () => {
    roles = ['ROLE_USER'];
    conUrl({ alumnoId: '99' });
    cargar.and.returnValue(of(catalogo(true)));
    expect(await resultado()).toBeFalse();
    expect(alumnosPropios).not.toHaveBeenCalled();
  });

  describe('decisión compartida (una sola espera por navegación y por petición en curso)', () => {
    /** Evalúa el guard y apunta su valor cuando llegue. */
    function evaluar(): { valor: unknown } {
      const salida: { valor: unknown } = { valor: 'pendiente' };
      const r = ejecutar({ path: 'userpage' }, []);
      if (isObservable(r)) {
        r.subscribe((v) => (salida.valor = v));
      } else {
        salida.valor = r;
      }
      return salida;
    }

    it('con el catálogo colgado, dos evaluaciones sobre la misma petición esperan juntas: una sola espera máxima', fakeAsync(() => {
      cargar.and.returnValue(new Subject<Catalogo>());
      const primera = evaluar();
      tick(ESPERA_MAXIMA_AREA_CLASICA_MS / 2);
      const segunda = evaluar();
      tick(ESPERA_MAXIMA_AREA_CLASICA_MS / 2 - 1);
      expect(primera.valor).toBe('pendiente');
      expect(segunda.valor).toBe('pendiente');
      tick(1);
      expect(primera.valor).toBeTrue();
      expect(segunda.valor).toBeTrue();
      // Mientras siga colgada la misma petición, no se vuelve a esperar.
      expect(evaluar().valor).toBeTrue();
    }));

    it('en una misma navegación, una sola decisión: un error y después el catálogo de Moiskimdo no la cambian', () => {
      idNavegacion = 1;
      let llamadas = 0;
      cargar.and.callFake(() => (++llamadas === 1 ? throwError(() => new Error('500')) : of(catalogo(true))));
      expect(evaluar().valor).toBeTrue();
      expect(evaluar().valor).toBeTrue();
      // La navegación siguiente vuelve a decidir: el catálogo ya llega y es el de Moiskimdo.
      idNavegacion = 2;
      expect(evaluar().valor).toBeFalse();
    });

    it('tras cambiar de escuela o de sesión (otra petición, otra navegación) vuelve a decidir', fakeAsync(() => {
      cargar.and.returnValue(new Subject<Catalogo>());
      idNavegacion = 1;
      const colgada = evaluar();
      tick(ESPERA_MAXIMA_AREA_CLASICA_MS);
      expect(colgada.valor).toBeTrue();
      // El catálogo se invalidó (otra sesión): `cargar` devuelve otra petición, que ya contesta Moiskimdo.
      idNavegacion = 2;
      cargar.and.returnValue(of(catalogo(true)));
      expect(evaluar().valor).toBeFalse();
      // Y otra escuela en la navegación siguiente: el área clásica, sin arrastrar la decisión anterior.
      idNavegacion = 3;
      cargar.and.returnValue(of(catalogo(false)));
      expect(evaluar().valor).toBeTrue();
    }));
  });
});
