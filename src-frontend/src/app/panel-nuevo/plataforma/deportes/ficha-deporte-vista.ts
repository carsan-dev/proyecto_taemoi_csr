import {
  AplicaGrado,
  FichaDeporte,
  FichaDeporteRequest,
} from '../../../servicios/plataforma/deportes-plataforma.service';
import { plural } from '../../formato/formato-es';

/**
 * Edición de la ficha de un deporte del catálogo (boceto, estados 3-5; d576, d586, d587, d590, d591). Sin Angular: la
 * pantalla guarda dos `EdicionFicha` (la cargada y la de ahora) y de su diferencia salen la barra de cambios, las marcas
 * de cada fila («Nuevo», «Color cambiado», tachado) y la petición, que es la ficha entera (todo o nada).
 */

/** Una fila de grado. `clave`, local y estable (también para los nuevos); `id`, el del molde o null si es nuevo. */
export interface FilaGrado {
  clave: string;
  id: number | null;
  nombre: string;
  color1: string;
  /** Vacío: un solo color. */
  color2: string;
  aplicaA: AplicaGrado;
  requiereExamen: boolean | null;
  /** Meses tal como se escriben (vacío: sin paso siguiente para esa edad). */
  menor: string;
  adulto: string;
  /** Tachado hasta guardar, con «Deshacer» (solo los ya guardados). */
  quitado: boolean;
}

export interface EdicionFicha {
  nombre: string;
  /** null: sin elegir (deporte nuevo). */
  tieneGrados: boolean | null;
  edadAdulto: string;
  permiteCompeticion: boolean | null;
  requiereLicencia: boolean | null;
  grados: FilaGrado[];
}

export const OPCIONES_APLICA: ReadonlyArray<{ valor: AplicaGrado; texto: string }> = [
  { valor: 'MENORES', texto: 'Menores' },
  { valor: 'ADULTOS', texto: 'Adultos' },
  { valor: 'TODOS', texto: 'Ambos' },
  { valor: 'NINGUNO', texto: 'Nadie (no se usa)' },
];

export const MAXIMO_NOMBRE = 100;
export const MAXIMO_MESES = 120;
const COLOR = /^#[0-9A-Fa-f]{6}$/;

let siguienteClave = 0;
function nuevaClave(): string {
  return `n${++siguienteClave}`;
}

/** d591: los meses de menores solo valen en grados de menores o de ambos; los de adultos, en los de adultos o ambos. */
export function admiteMenores(aplicaA: AplicaGrado): boolean {
  return aplicaA === 'TODOS' || aplicaA === 'MENORES';
}

export function admiteAdultos(aplicaA: AplicaGrado): boolean {
  return aplicaA === 'TODOS' || aplicaA === 'ADULTOS';
}

/** Código derivado del nombre, como `CodigoCatalogo.base` de la API: «NEGRO 6º DAN» → `NEGRO_6_DAN`. */
export function codigoDesdeNombre(nombre: string): string {
  const sinTildes = (nombre ?? '').normalize('NFD').replace(/\p{M}+/gu, '');
  const codigo = sinTildes.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return codigo || 'GRADO';
}

function texto(n: number | null | undefined): string {
  return n === null || n === undefined ? '' : String(n);
}

export function edicionDesdeFicha(ficha: FichaDeporte): EdicionFicha {
  const grados = [...(ficha.grados ?? [])].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0) || a.id - b.id);
  return {
    nombre: ficha.nombre ?? '',
    tieneGrados: ficha.tieneGrados,
    edadAdulto: texto(ficha.edadAdulto),
    permiteCompeticion: ficha.permiteCompeticion,
    requiereLicencia: ficha.requiereLicencia,
    grados: grados.map((g) => ({
      clave: `g${g.id}`,
      id: g.id,
      nombre: g.nombre ?? '',
      color1: (g.color1 ?? '').toUpperCase(),
      color2: (g.color2 ?? '').toUpperCase(),
      aplicaA: g.aplicaA ?? 'TODOS',
      requiereExamen: g.requiereExamen,
      menor: texto(g.mesesMinimosMenor),
      adulto: texto(g.mesesMinimosAdulto),
      quitado: false,
    })),
  };
}

/** «Nuevo deporte»: la misma ficha, vacía (boceto, notas). */
export function edicionVacia(): EdicionFicha {
  return { nombre: '', tieneGrados: null, edadAdulto: '', permiteCompeticion: null, requiereLicencia: null, grados: [] };
}

export function copiar(e: EdicionFicha): EdicionFicha {
  return { ...e, grados: e.grados.map((g) => ({ ...g })) };
}

/** Un grado nuevo al final: blanco, de ambos y sin meses. */
export function anadirGrado(e: EdicionFicha): EdicionFicha {
  const fila: FilaGrado = {
    clave: nuevaClave(),
    id: null,
    nombre: '',
    color1: '#FFFFFF',
    color2: '',
    aplicaA: 'TODOS',
    requiereExamen: null,
    menor: '',
    adulto: '',
    quitado: false,
  };
  return { ...e, grados: [...e.grados, fila] };
}

/** Un grado guardado se queda tachado hasta guardar; uno nuevo desaparece. */
export function quitarGrado(e: EdicionFicha, clave: string): EdicionFicha {
  const fila = e.grados.find((g) => g.clave === clave);
  if (!fila) return e;
  if (fila.id === null) {
    return { ...e, grados: e.grados.filter((g) => g.clave !== clave) };
  }
  return { ...e, grados: e.grados.map((g) => (g.clave === clave ? { ...g, quitado: true } : g)) };
}

export function deshacerQuitar(e: EdicionFicha, clave: string): EdicionFicha {
  return { ...e, grados: e.grados.map((g) => (g.clave === clave ? { ...g, quitado: false } : g)) };
}

/** «Subir» (-1) o «Bajar» (1): cambia el sitio con el grado vigente de al lado (los tachados no cuentan). */
export function mover(e: EdicionFicha, clave: string, sentido: -1 | 1): EdicionFicha {
  const grados = [...e.grados];
  const i = grados.findIndex((g) => g.clave === clave);
  if (i < 0 || grados[i].quitado) return e;
  let j = i + sentido;
  while (j >= 0 && j < grados.length && grados[j].quitado) j += sentido;
  if (j < 0 || j >= grados.length) return e;
  [grados[i], grados[j]] = [grados[j], grados[i]];
  return { ...e, grados };
}

/** Cambiar «A quién aplica» vacía los meses que dejan de valer (d591: la API los rechaza). */
export function aplicarAplicaA(fila: FilaGrado, aplicaA: AplicaGrado): void {
  fila.aplicaA = aplicaA;
  if (!admiteMenores(aplicaA)) fila.menor = '';
  if (!admiteAdultos(aplicaA)) fila.adulto = '';
}

function mismoColor(a: string, b: string): boolean {
  return (a ?? '').trim().toUpperCase() === (b ?? '').trim().toUpperCase();
}

function mismosMeses(a: string, b: string): boolean {
  return (a ?? '').trim() === (b ?? '').trim();
}

/** Marcas de una fila frente a lo cargado. */
export function estadoFila(original: EdicionFicha, fila: FilaGrado): { nuevo: boolean; cambiado: boolean; colorCambiado: boolean } {
  if (fila.id === null) return { nuevo: true, cambiado: false, colorCambiado: false };
  const antes = original.grados.find((g) => g.id === fila.id);
  if (!antes) return { nuevo: true, cambiado: false, colorCambiado: false };
  const colorCambiado = !mismoColor(antes.color1, fila.color1) || !mismoColor(antes.color2, fila.color2);
  const cambiado =
    colorCambiado ||
    antes.nombre.trim() !== fila.nombre.trim() ||
    antes.aplicaA !== fila.aplicaA ||
    !mismosMeses(antes.menor, fila.menor) ||
    !mismosMeses(antes.adulto, fila.adulto);
  return { nuevo: false, cambiado, colorCambiado };
}

/** Grados que cambiaron de sitio: los que sobran de la subsecuencia más larga que sigue en orden. */
function cambiosDeOrden(original: EdicionFicha, actual: EdicionFicha): number {
  const posicion = new Map<number, number>();
  original.grados.forEach((g, i) => g.id !== null && posicion.set(g.id, i));
  const secuencia = actual.grados
    .filter((g) => !g.quitado && g.id !== null && posicion.has(g.id))
    .map((g) => posicion.get(g.id as number) as number);
  const finales: number[] = [];
  for (const x of secuencia) {
    let lo = 0;
    let hi = finales.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (finales[m] < x) lo = m + 1;
      else hi = m;
    }
    finales[lo] = x;
  }
  return secuencia.length - finales.length;
}

/**
 * Cambios sin guardar: un campo de «Datos» cambiado, un grado nuevo, uno quitado, uno movido y cada grado con algo
 * distinto (nombre, color, a quién aplica o meses) cuentan uno cada uno (estado 4: «3 cambios sin guardar»).
 */
export function contarCambios(original: EdicionFicha, actual: EdicionFicha): number {
  let n = 0;
  if (original.nombre.trim() !== actual.nombre.trim()) n++;
  if (original.tieneGrados !== actual.tieneGrados) n++;
  if (original.edadAdulto.trim() !== actual.edadAdulto.trim()) n++;
  if (original.permiteCompeticion !== actual.permiteCompeticion) n++;
  if (original.requiereLicencia !== actual.requiereLicencia) n++;
  for (const fila of actual.grados) {
    if (fila.quitado) {
      n++;
      continue;
    }
    const estado = estadoFila(original, fila);
    if (estado.nuevo || estado.cambiado) n++;
  }
  return n + cambiosDeOrden(original, actual);
}

function numeroODefecto(valor: string): number | null {
  const limpio = (valor ?? '').trim();
  return limpio === '' ? null : Number(limpio);
}

/** Error de la ficha para el aviso y el foco: `campo` es el id del control (sin el prefijo de la pantalla). */
export interface ErrorFicha {
  campo: string;
  mensaje: string;
}

function mesesValidos(valor: string): boolean {
  const limpio = (valor ?? '').trim();
  if (limpio === '') return true;
  if (!/^\d+$/.test(limpio)) return false;
  return Number(limpio) <= MAXIMO_MESES;
}

/** Las mismas reglas que la API (`CatalogoDeportesService.validar`), con sus mensajes, antes de enviar. */
export function validarEdicion(e: EdicionFicha): ErrorFicha | null {
  const nombre = e.nombre.trim();
  if (!nombre) return { campo: 'nombre', mensaje: 'El nombre del deporte es obligatorio.' };
  if (nombre.length > MAXIMO_NOMBRE) return { campo: 'nombre', mensaje: 'El nombre del deporte no puede pasar de 100 caracteres.' };
  if (e.tieneGrados === null) return { campo: 'tiene-grados', mensaje: 'Indica si el deporte tiene grados.' };
  const edad = e.edadAdulto.trim();
  if (!/^\d+$/.test(edad) || Number(edad) < 1 || Number(edad) > 99) {
    return { campo: 'edad', mensaje: 'La edad adulta debe estar entre 1 y 99 años.' };
  }
  if (e.permiteCompeticion === null) return { campo: 'competicion', mensaje: 'Indica si el deporte tiene competición.' };
  if (e.requiereLicencia === null) return { campo: 'licencia', mensaje: 'Indica si el deporte requiere licencia federativa.' };
  if (!e.tieneGrados) return null;
  const vigentes = e.grados.filter((g) => !g.quitado);
  if (vigentes.length === 0) return { campo: 'anadir', mensaje: 'Un deporte con grados necesita al menos un grado.' };
  const nombres = new Set<string>();
  for (const g of vigentes) {
    const n = g.nombre.trim();
    if (!n) return { campo: `nombre-${g.clave}`, mensaje: 'Cada grado necesita un nombre.' };
    if (n.length > MAXIMO_NOMBRE) return { campo: `nombre-${g.clave}`, mensaje: 'El nombre de un grado no puede pasar de 100 caracteres.' };
    const clave = n.toLocaleLowerCase('es');
    if (nombres.has(clave)) return { campo: `nombre-${g.clave}`, mensaje: 'Hay dos grados con el mismo nombre.' };
    nombres.add(clave);
    if (!COLOR.test(g.color1.trim())) {
      return { campo: `cinto-${g.clave}`, mensaje: 'Cada grado necesita su color (abajo) en formato #RRGGBB.' };
    }
    if (g.color2.trim() && !COLOR.test(g.color2.trim())) {
      return { campo: `cinto-${g.clave}`, mensaje: 'El color de arriba debe ir en formato #RRGGBB o vacío.' };
    }
    if (!mesesValidos(g.menor)) return { campo: `menor-${g.clave}`, mensaje: 'Los meses deben estar entre 0 y 120, o vacíos.' };
    if (!mesesValidos(g.adulto)) return { campo: `adulto-${g.clave}`, mensaje: 'Los meses deben estar entre 0 y 120, o vacíos.' };
  }
  return null;
}

/** La ficha entera para `POST` o `PUT`: grados vigentes en el orden de la pantalla (los quitados no van). */
export function peticionDesde(e: EdicionFicha): FichaDeporteRequest {
  return {
    nombre: e.nombre.trim(),
    tieneGrados: !!e.tieneGrados,
    edadAdulto: numeroODefecto(e.edadAdulto),
    permiteCompeticion: !!e.permiteCompeticion,
    requiereLicencia: !!e.requiereLicencia,
    grados: e.tieneGrados
      ? e.grados
          .filter((g) => !g.quitado)
          .map((g) => ({
            id: g.id,
            nombre: g.nombre.trim(),
            color1: g.color1.trim().toUpperCase(),
            color2: g.color2.trim() ? g.color2.trim().toUpperCase() : null,
            aplicaA: g.aplicaA,
            requiereExamen: g.requiereExamen,
            mesesMinimosMenor: numeroODefecto(g.menor),
            mesesMinimosAdulto: numeroODefecto(g.adulto),
          }))
      : [],
  };
}

/** «Moiskimdo», «Moiskimdo y Sierra Sur», «A, B y C». */
export function listaConY(nombres: readonly string[]): string {
  if (nombres.length <= 1) return nombres[0] ?? '';
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
}

/** Entradilla de la ficha (estado 3). */
export function textoEntradilla(ficha: Pick<FichaDeporte, 'escuelas'>): string {
  const escuelas = (ficha.escuelas ?? []).map((e) => e.nombre);
  if (escuelas.length === 0) return 'Ninguna escuela lo imparte todavía.';
  if (escuelas.length === 1) {
    return `Lo imparte 1 escuela: ${escuelas[0]}. Un cambio aquí no le llega hasta que la sincronices.`;
  }
  return `Lo imparten ${plural(escuelas.length, 'escuela', 'escuelas')}: ${listaConY(escuelas)}. Un cambio aquí no les llega hasta que sincronices cada una.`;
}

/** Descripción del aviso tras guardar (estado 5). */
export function textoGuardado(ficha: Pick<FichaDeporte, 'escuelas'>): string | null {
  const n = (ficha.escuelas ?? []).length;
  if (n === 0) return null;
  return n === 1
    ? 'La escuela que lo imparte no cambia hasta que la sincronices.'
    : `Las ${n} escuelas que lo imparten no cambian hasta que sincronices.`;
}

/** «N cambios sin guardar.» de la barra. */
export function textoCambios(n: number): string {
  return n === 1 ? '1 cambio sin guardar.' : `${n} cambios sin guardar.`;
}
