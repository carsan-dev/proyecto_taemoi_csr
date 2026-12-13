import type { TemaEscuelaLogin } from '../../vistas/vista-login/marca-escuela-login.service';

/** Colores de la página de acceso. `tinta` (dentro de la hoja blanca) y `foco` (sobre el color) se ven siempre a 3:1. */
export interface ColoresAcceso {
  marca: string;
  texto: string;
  tinta: string;
  foco: string;
}

const HEX = /^#[0-9a-f]{6}$/i;
const BLANCO = '#ffffff';
const NEGRO = '#121212';
const AMARILLO = '#ffc400';

export const COLORES_NEUTROS: ColoresAcceso = { marca: '#25282d', texto: BLANCO, tinta: '#25282d', foco: AMARILLO };
/** Moiskimdo: el azul de su web. */
export const COLORES_LEGADO: ColoresAcceso = { marca: '#1f5fbf', texto: BLANCO, tinta: '#1f5fbf', foco: AMARILLO };

function luminancia(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a: string, b: string): number {
  const [claro, oscuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (oscuro + 0.05);
}

/** Los del tema de la escuela; sin tema, o con un color que no sea `#RRGGBB`, los neutros. */
export function coloresMarca(tema: TemaEscuelaLogin | null): ColoresAcceso {
  if (!tema || !HEX.test(tema.primario) || !HEX.test(tema.sobrePrimario)) {
    return COLORES_NEUTROS;
  }
  const { primario, sobrePrimario } = tema;
  return {
    marca: primario,
    texto: sobrePrimario,
    tinta: contraste(primario, BLANCO) >= 3 ? primario : NEGRO,
    foco: contraste(AMARILLO, primario) >= 3 ? AMARILLO : sobrePrimario,
  };
}
