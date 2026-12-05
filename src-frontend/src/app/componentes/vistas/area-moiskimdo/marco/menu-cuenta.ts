/**
 * Textos del cambio de vista (decisión 440, los de la cabecera de hoy). El boceto dice «Cambiar a gestión»: está
 * pendiente de confirmar con el propietario; si se cambia, basta con tocar aquí.
 */
export const TEXTO_CAMBIO_VISTA = {
  panel: 'Cambiar a admin',
  misGrupos: 'Cambiar a profesor',
} as const;

/** Lo que sabe la sesión para el menú (como `layout/header/header.component.ts`). */
export interface SesionMenu {
  /** ROLE_ADMIN o ROLE_MANAGER (`tieneAccesoAdmin`). */
  readonly gestion: boolean;
  /** Capacidad PANEL_SEDE (responsable de sede). */
  readonly panelSede: boolean;
  /** Gestión + familia o capacidad ELEGIR_VISTA (`tieneAccesoDual`). */
  readonly dual: boolean;
  readonly profesor: boolean;
  /** Capacidad MIS_GRUPOS. */
  readonly capacidadMisGrupos: boolean;
}

/** La vista que no es la de familia: el panel para gestión y responsable de sede; si no, «Mis grupos». */
export function destinoPanel(sesion: SesionMenu): string {
  return sesion.gestion || sesion.panelSede ? '/adminpage' : '/mis-grupos';
}

export interface OpcionesMenuCuenta {
  readonly misGrupos: boolean;
  readonly miCaja: boolean;
  readonly cambioVista: { readonly texto: string; readonly destino: string } | null;
}

/**
 * Qué lleva el menú «Cuenta» del área además de «Volver a la web» y «Cerrar sesión», con las mismas condiciones que
 * la cabecera de hoy: «Mi caja» con ROLE_PROFESOR; «Mis grupos» con ROLE_PROFESOR y MIS_GRUPOS, salvo que el cambio de
 * vista ya lleve allí (decisión 442); el cambio de vista con acceso dual, al panel (gestión o responsable de sede) o a
 * «Mis grupos» (profesor + familia, decisión 439).
 */
export function opcionesMenuCuenta(sesion: SesionMenu): OpcionesMenuCuenta {
  const destino = destinoPanel(sesion);
  const cambioAProfesor = sesion.dual && destino === '/mis-grupos';
  return {
    misGrupos: sesion.profesor && sesion.capacidadMisGrupos && !cambioAProfesor,
    miCaja: sesion.profesor,
    cambioVista: sesion.dual
      ? { texto: destino === '/mis-grupos' ? TEXTO_CAMBIO_VISTA.misGrupos : TEXTO_CAMBIO_VISTA.panel, destino }
      : null,
  };
}
