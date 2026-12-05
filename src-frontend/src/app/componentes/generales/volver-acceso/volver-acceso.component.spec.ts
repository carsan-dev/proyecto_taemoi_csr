import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { Router, provideRouter } from '@angular/router';

import { NavegacionPreviaService } from '../../../servicios/generales/navegacion-previa.service';
import { VolverAccesoComponent } from './volver-acceso.component';

describe('VolverAccesoComponent', () => {
  let vuelveAtras: boolean;
  let location: Location;
  let router: Router;

  let componente: VolverAccesoComponent;

  function montar(): HTMLAnchorElement {
    TestBed.configureTestingModule({
      imports: [VolverAccesoComponent],
      providers: [
        provideRouter([]),
        { provide: NavegacionPreviaService, useValue: { vuelveAtras: () => vuelveAtras } },
      ],
    });
    location = TestBed.inject(Location);
    router = TestBed.inject(Router);
    spyOn(location, 'back');
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    const fixture = TestBed.createComponent(VolverAccesoComponent);
    componente = fixture.componentInstance;
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector('a') as HTMLAnchorElement;
  }

  /** Se llama al manejador con un evento simulado: un clic real sobre el enlace podría navegar la página de Karma. */
  function pulsar(init: Partial<MouseEvent> = {}): jasmine.Spy {
    const preventDefault = jasmine.createSpy('preventDefault');
    componente.alPulsar({ button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, preventDefault, ...init } as unknown as MouseEvent);
    return preventDefault;
  }

  it('es un enlace real a / con el texto «Volver» y la flecha de Bootstrap Icons', () => {
    vuelveAtras = false;
    const enlace = montar();
    expect(enlace.getAttribute('href')).toBe('/');
    expect(enlace.textContent?.trim()).toBe('Volver');
    expect(enlace.querySelector('i.bi.bi-arrow-left')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('con una página anterior de la aplicación vuelve atrás en el historial', () => {
    vuelveAtras = true;
    montar();
    expect(pulsar()).toHaveBeenCalled();
    expect(location.back).toHaveBeenCalledTimes(1);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('sin página anterior (o si era privada) va al inicio', () => {
    vuelveAtras = false;
    montar();
    expect(pulsar()).toHaveBeenCalled();
    expect(location.back).not.toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/');
  });

  it('con Ctrl, Cmd, Mayús o botón central (otra pestaña o ventana) deja hacer al navegador', () => {
    vuelveAtras = true;
    montar();
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }]) {
      expect(pulsar(init)).not.toHaveBeenCalled();
    }
    expect(location.back).not.toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });
});
