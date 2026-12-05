import { FilaGrupo } from '../escaparate-grupos/horarios-grupos';
import { QuienEscaparate } from '../escaparate-reserva.service';

/** Clave de cada deporte de la web: las cinco filas de la home (`escaparate-grupos` y `escaparate-quien`). */
export type ClaveDeporte = FilaGrupo;

/** Dibujo del icono propio de cada deporte (los dos taekwondo comparten el cinturón). */
export type IconoDeporte = 'cinturon' | 'guante' | 'equilibrio' | 'escudo';

export interface Deporte {
  readonly clave: ClaveDeporte;
  readonly nombre: string;
  /** Para quién es, tal como lo dice la home. */
  readonly edad: string;
  readonly precio: string;
  /** Con qué opción de «¿Quién viene?» aparece. */
  readonly para: readonly QuienEscaparate[];
  readonly icono: IconoDeporte;
  /** Clase CSS de su identidad (`estilos/_deportes.scss`): color de fondo, texto encima y borde de la ficha. */
  readonly clase: string;
  /** Etiqueta de la página de horarios que entiende `disciplinaDeEtiquetaHorario` (preinscripción). */
  readonly etiquetaHorario: 'taekwondo' | 'kickboxing' | 'pilates' | 'defensa';
  /** Página que explica la clase. */
  readonly pagina: string;
}

/**
 * Identidad de cada deporte en la web pública de Moiskimdo: nombre, icono y color van siempre juntos (nunca solo el
 * color). Los colores están en `estilos/_deportes.scss` (clases `d-*`). Orden: el de la home.
 */
export const DEPORTES: readonly Deporte[] = [
  {
    clave: 'tkd-inf',
    nombre: 'Taekwondo infantil',
    edad: '4 a 12 años',
    precio: 'desde 30 €/mes',
    para: ['peque'],
    icono: 'cinturon',
    clase: 'd-tkd-inf',
    etiquetaHorario: 'taekwondo',
    pagina: '/taekwondo',
  },
  {
    clave: 'tkd',
    nombre: 'Taekwondo',
    edad: 'desde 13 años',
    precio: 'desde 32 €/mes',
    para: ['yo', 'peque'],
    icono: 'cinturon',
    clase: 'd-tkd',
    etiquetaHorario: 'taekwondo',
    pagina: '/taekwondo',
  },
  {
    clave: 'kick',
    nombre: 'Kickboxing Light',
    edad: 'desde 12 años',
    precio: '32 €/mes',
    para: ['yo', 'peque'],
    icono: 'guante',
    clase: 'd-kick',
    etiquetaHorario: 'kickboxing',
    pagina: '/kickboxing',
  },
  {
    clave: 'pilates',
    nombre: 'Pilates Balance',
    edad: 'adultos',
    precio: 'desde 30 €/mes',
    para: ['yo'],
    icono: 'equilibrio',
    clase: 'd-pilates',
    etiquetaHorario: 'pilates',
    pagina: '/pilates',
  },
  {
    clave: 'dpf',
    nombre: 'Defensa personal femenina',
    edad: 'adultas',
    precio: '25 €/mes',
    para: ['yo'],
    icono: 'escudo',
    clase: 'd-dpf',
    etiquetaHorario: 'defensa',
    pagina: '/defensa-personal-femenina',
  },
];

const POR_CLAVE = new Map(DEPORTES.map((d) => [d.clave, d]));

export function deporte(clave: ClaveDeporte): Deporte {
  return POR_CLAVE.get(clave)!;
}
