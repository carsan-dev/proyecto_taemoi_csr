import { SesionMenu, TEXTO_CAMBIO_VISTA, opcionesMenuCuenta } from './menu-cuenta';

describe('opcionesMenuCuenta (menú «Cuenta» del área, mismas condiciones que la cabecera de hoy)', () => {
  const sesion = (parcial: Partial<SesionMenu>): SesionMenu => ({
    gestion: false,
    panelSede: false,
    dual: false,
    profesor: false,
    capacidadMisGrupos: false,
    ...parcial,
  });

  it('familia: solo lo fijo (ni grupos, ni caja, ni cambio de vista)', () => {
    expect(opcionesMenuCuenta(sesion({}))).toEqual({ misGrupos: false, miCaja: false, cambioVista: null });
  });

  it('adulto que también es profesor (sin acceso dual): «Mis grupos» y «Mi caja»', () => {
    const o = opcionesMenuCuenta(sesion({ profesor: true, capacidadMisGrupos: true }));
    expect(o).toEqual({ misGrupos: true, miCaja: true, cambioVista: null });
  });

  it('profesor sin la capacidad MIS_GRUPOS: solo «Mi caja»', () => {
    expect(opcionesMenuCuenta(sesion({ profesor: true })).misGrupos).toBeFalse();
    expect(opcionesMenuCuenta(sesion({ profesor: true })).miCaja).toBeTrue();
  });

  it('profesor + familia con ELEGIR_VISTA (decisiones 439 y 442): «Cambiar a profesor» a Mis grupos, sin repetir «Mis grupos»', () => {
    const o = opcionesMenuCuenta(sesion({ profesor: true, capacidadMisGrupos: true, dual: true }));
    expect(o.cambioVista).toEqual({ texto: TEXTO_CAMBIO_VISTA.misGrupos, destino: '/mis-grupos' });
    expect(o.cambioVista?.texto).toBe('Cambiar a profesor');
    expect(o.misGrupos).toBeFalse();
    expect(o.miCaja).toBeTrue();
  });

  it('gestión + familia (perfil «dan» del boceto con gestión y profesor): «Cambiar a admin» al panel y sus grupos', () => {
    const o = opcionesMenuCuenta(sesion({ gestion: true, dual: true, profesor: true, capacidadMisGrupos: true }));
    expect(o.cambioVista).toEqual({ texto: 'Cambiar a admin', destino: '/adminpage' });
    expect(o.misGrupos).toBeTrue();
    expect(o.miCaja).toBeTrue();
  });

  it('responsable de sede con ELEGIR_VISTA: al panel', () => {
    const o = opcionesMenuCuenta(sesion({ panelSede: true, dual: true }));
    expect(o.cambioVista).toEqual({ texto: 'Cambiar a admin', destino: '/adminpage' });
  });
});
