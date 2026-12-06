import { TestBed } from '@angular/core/testing';
import { CanActivateFn, Router } from '@angular/router';
import { Observable, firstValueFrom, isObservable, of, throwError } from 'rxjs';

import { CatalogoService } from '../features/catalogo/catalogo.service';
import { Catalogo } from '../features/catalogo/catalogo.models';
import { claseGratisWebGuard } from './clase-gratis-web.guard';

describe('claseGratisWebGuard (Alumnos › Clases gratis)', () => {
  let router: jasmine.SpyObj<Router>;
  let cargar: jasmine.Spy<() => Observable<Catalogo>>;

  const ejecutar: CanActivateFn = (...parametros) => TestBed.runInInjectionContext(() => claseGratisWebGuard(...parametros));

  async function resultado(): Promise<unknown> {
    const r = ejecutar({} as never, {} as never);
    return isObservable(r) ? firstValueFrom(r) : r;
  }

  const catalogo = (legado: boolean) => ({ organizacion: { id: legado ? 1 : 2, comportamientoLegadoTaemoi: legado } }) as unknown as Catalogo;

  beforeEach(() => {
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    cargar = jasmine.createSpy('cargar');
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: CatalogoService, useValue: { cargar } },
      ],
    });
  });

  it('deja pasar a Moiskimdo, cuya web ofrece la clase gratis', async () => {
    cargar.and.returnValue(of(catalogo(true)));
    expect(await resultado()).toBeTrue();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('una escuela de la web por plantilla (sin clase gratis) va a la portada', async () => {
    cargar.and.returnValue(of(catalogo(false)));
    expect(await resultado()).toBeFalse();
    expect(router.navigate).toHaveBeenCalledWith(['/']);
  });

  it('sin catálogo, falla cerrado', async () => {
    cargar.and.returnValue(throwError(() => new Error('500')));
    expect(await resultado()).toBeFalse();
    expect(router.navigate).toHaveBeenCalledWith(['/']);
  });
});
