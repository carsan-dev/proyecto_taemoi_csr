import { of } from 'rxjs';

import { PantallaAcceso } from '../../../testing/pantalla-acceso';
import { RegistroConfirmarComponent } from './registro-confirmar.component';

/**
 * El token del enlace de confirmar el registro sale de la barra al abrir la página: los eventos automáticos de
 * Google Analytics usan la URL del documento y no deben llevarlo.
 */
describe('RegistroConfirmarComponent · token fuera de la barra', () => {
  function montar(token: string | null): { pantalla: PantallaAcceso<RegistroConfirmarComponent>; confirmar: jasmine.Spy } {
    const confirmar = jasmine.createSpy().and.returnValue(of({}));
    const pantalla = new PantallaAcceso(RegistroConfirmarComponent, { confirmarRegistro: confirmar }, token);
    pantalla.raiz.remove();
    return { pantalla, confirmar };
  }

  it('confirma con el token leído y lo quita de la barra y del estado del router', () => {
    const { pantalla, confirmar } = montar('tok-789');
    expect(confirmar).toHaveBeenCalledOnceWith('tok-789');
    expect(pantalla.titulo).toBe('Cuenta confirmada');
    pantalla.esperarTokenFuera('/registro-confirmar');
  });

  it('sin token no llama a la API y limpia la barra igual', () => {
    const { pantalla, confirmar } = montar(null);
    expect(confirmar).not.toHaveBeenCalled();
    expect(pantalla.titulo).toBe('Este enlace ha caducado');
    pantalla.esperarTokenFuera('/registro-confirmar');
  });
});
