import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../core/http-context';
import { AplicaGrado } from '../../../servicios/plataforma/deportes-plataforma.service';
import { admiteAdultos, admiteMenores } from '../../plataforma/deportes/ficha-deporte-vista';

/**
 * Escuela › Configuración › Deportes (boceto del catálogo común, estado 11): nombre visible, rayas y meses entre grados
 * de cada deporte que imparte la escuela (`ConfiguracionDeportesController`, `/api/admin/configuracion/deportes`, solo
 * el propietario). Aquí, el servicio y la lógica sin Angular: la edición, los cambios por campo y la petición, que solo
 * lleva los deportes y grados cambiados.
 */

export interface GradoConfiguracion {
  id: number;
  codigo: string;
  nombre: string;
  orden: number | null;
  color1: string | null;
  color2: string | null;
  aplicaA: AplicaGrado;
  mesesMinimosMenor: number | null;
  mesesMinimosAdulto: number | null;
  federacionMenor: number | null;
  federacionAdulto: number | null;
}

export interface DeporteConfiguracion {
  codigo: string;
  /** Nombre en el catálogo; null si la disciplina no está enlazada a él. */
  deporte: string | null;
  nombreVisible: string;
  tieneGrados: boolean;
  rallasActivas: boolean;
  grados: GradoConfiguracion[];
}

export interface DeporteConfiguracionRequest {
  codigo: string;
  nombreVisible: string;
  /** null: no cambia. */
  rallasActivas: boolean | null;
  grados: { id: number; mesesMinimosMenor: number | null; mesesMinimosAdulto: number | null }[];
}

@Injectable({ providedIn: 'root' })
export class ConfiguracionDeportesService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/admin/configuracion/deportes`;

  private opciones() {
    return { withCredentials: true, context: new HttpContext().set(ERROR_HANDLED_LOCALLY, true) };
  }

  configuracion(): Observable<DeporteConfiguracion[]> {
    return this.http.get<DeporteConfiguracion[]>(this.url, this.opciones());
  }

  guardar(cambios: DeporteConfiguracionRequest[]): Observable<DeporteConfiguracion[]> {
    return this.http.put<DeporteConfiguracion[]>(this.url, cambios, this.opciones());
  }
}

// ------------------------------------------------------------------ edición

export const MAXIMO_MESES = 120;

/** Lo escrito en un deporte: textos tal cual, por id de grado. */
export interface EdicionDeporte {
  nombre: string;
  rallas: boolean;
  menor: Record<number, string>;
  adulto: Record<number, string>;
}

export type EdicionDeportes = Record<string, EdicionDeporte>;

function texto(valor: number | null): string {
  return valor === null || valor === undefined ? '' : String(valor);
}

export function edicionDesde(lista: DeporteConfiguracion[]): EdicionDeportes {
  const e: EdicionDeportes = {};
  for (const d of lista) {
    e[d.codigo] = {
      nombre: d.nombreVisible ?? '',
      rallas: d.rallasActivas,
      menor: Object.fromEntries(d.grados.map((g) => [g.id, texto(g.mesesMinimosMenor)])),
      adulto: Object.fromEntries(d.grados.map((g) => [g.id, texto(g.mesesMinimosAdulto)])),
    };
  }
  return e;
}

export function copiarEdicion(e: EdicionDeportes): EdicionDeportes {
  const copia: EdicionDeportes = {};
  for (const [k, v] of Object.entries(e)) {
    copia[k] = { nombre: v.nombre, rallas: v.rallas, menor: { ...v.menor }, adulto: { ...v.adulto } };
  }
  return copia;
}

/** La celda se edita: d591, solo si el grado aplica a esa edad. Si no, «—». */
export function celdaEditable(g: GradoConfiguracion, edad: 'menor' | 'adulto'): boolean {
  return edad === 'menor' ? admiteMenores(g.aplicaA) : admiteAdultos(g.aplicaA);
}

function federacion(g: GradoConfiguracion, edad: 'menor' | 'adulto'): number | null {
  return edad === 'menor' ? g.federacionMenor : g.federacionAdulto;
}

/** El número escrito, o null si está vacío; NaN si no es un entero de 0 a 120. */
export function mesesDe(textoMeses: string): number | null {
  const limpio = (textoMeses ?? '').trim();
  if (limpio === '') return null;
  if (!/^\d+$/.test(limpio)) return NaN;
  const n = Number(limpio);
  return n > MAXIMO_MESES ? NaN : n;
}

/** «Federación: N» bajo la celda: el valor escrito no es el de la federación (y la federación tiene uno). */
export function federacionDistinta(g: GradoConfiguracion, edad: 'menor' | 'adulto', e: EdicionDeporte): number | null {
  const fed = federacion(g, edad);
  if (fed === null || !celdaEditable(g, edad)) return null;
  const actual = mesesDe(e[edad][g.id] ?? '');
  return actual === fed ? null : fed;
}

export function celdaModificada(g: GradoConfiguracion, edad: 'menor' | 'adulto', e: EdicionDeporte): boolean {
  const guardado = edad === 'menor' ? g.mesesMinimosMenor : g.mesesMinimosAdulto;
  return (e[edad][g.id] ?? '').trim() !== texto(guardado);
}

export function nombreModificado(d: DeporteConfiguracion, e: EdicionDeporte): boolean {
  return e.nombre.trim() !== (d.nombreVisible ?? '').trim();
}

/** Cambios de un deporte: nombre, rayas y cada celda de meses, uno por campo. */
export function cambiosDeporte(d: DeporteConfiguracion, e: EdicionDeporte): number {
  let n = nombreModificado(d, e) ? 1 : 0;
  if (d.tieneGrados && e.rallas !== d.rallasActivas) n++;
  for (const g of d.grados) {
    if (celdaEditable(g, 'menor') && celdaModificada(g, 'menor', e)) n++;
    if (celdaEditable(g, 'adulto') && celdaModificada(g, 'adulto', e)) n++;
  }
  return n;
}

export function cambiosTotales(lista: DeporteConfiguracion[], e: EdicionDeportes): number {
  return lista.reduce((n, d) => n + (e[d.codigo] ? cambiosDeporte(d, e[d.codigo]) : 0), 0);
}

/** «Rayas: sí · 2 meses distintos de la federación»; sin grados, nada. */
export function resumenDeporte(d: DeporteConfiguracion, e: EdicionDeporte): string {
  if (!d.tieneGrados) return '';
  let distintos = 0;
  for (const g of d.grados) {
    if (federacionDistinta(g, 'menor', e) !== null) distintos++;
    if (federacionDistinta(g, 'adulto', e) !== null) distintos++;
  }
  const rallas = `Rayas: ${e.rallas ? 'sí' : 'no'}`;
  if (!distintos) return rallas;
  return `${rallas} · ${distintos === 1 ? '1 mes distinto' : `${distintos} meses distintos`} de la federación`;
}

/** «Restablecer los de la federación»: cada celda editable con valor de federación lo recupera. */
export function restablecerFederacion(d: DeporteConfiguracion, e: EdicionDeporte): void {
  for (const g of d.grados) {
    for (const edad of ['menor', 'adulto'] as const) {
      const fed = federacion(g, edad);
      if (fed !== null && celdaEditable(g, edad)) e[edad][g.id] = String(fed);
    }
  }
}

export function hayFederacionDistinta(d: DeporteConfiguracion, e: EdicionDeporte): boolean {
  return d.grados.some((g) => federacionDistinta(g, 'menor', e) !== null || federacionDistinta(g, 'adulto', e) !== null);
}

/** Error de validación: el id del control (sin prefijo) y el mensaje de la API. */
export interface ErrorConfiguracion {
  campo: string;
  mensaje: string;
}

export function validarDeportes(lista: DeporteConfiguracion[], e: EdicionDeportes): ErrorConfiguracion | null {
  for (const d of lista) {
    const ed = e[d.codigo];
    if (!ed || !cambiosDeporte(d, ed)) continue;
    const nombre = ed.nombre.trim();
    if (!nombre) return { campo: `nombre-${d.codigo}`, mensaje: 'Indica el nombre visible de cada deporte.' };
    if (nombre.length > 100) return { campo: `nombre-${d.codigo}`, mensaje: 'El nombre visible admite hasta 100 caracteres.' };
    for (const g of d.grados) {
      for (const edad of ['menor', 'adulto'] as const) {
        if (celdaEditable(g, edad) && Number.isNaN(mesesDe(ed[edad][g.id] ?? ''))) {
          return { campo: `${edad}-${g.id}`, mensaje: `Los meses van de 0 a ${MAXIMO_MESES}.` };
        }
      }
    }
  }
  return null;
}

/**
 * Solo los deportes con algún cambio y, en cada uno, solo los grados con alguna celda cambiada. Una celda que no
 * aplica va con el valor guardado (la API acepta el heredado igual, d591).
 */
export function peticionDeportes(lista: DeporteConfiguracion[], e: EdicionDeportes): DeporteConfiguracionRequest[] {
  const peticion: DeporteConfiguracionRequest[] = [];
  for (const d of lista) {
    const ed = e[d.codigo];
    if (!ed || !cambiosDeporte(d, ed)) continue;
    const grados = d.grados
      .filter(
        (g) => (celdaEditable(g, 'menor') && celdaModificada(g, 'menor', ed)) || (celdaEditable(g, 'adulto') && celdaModificada(g, 'adulto', ed))
      )
      .map((g) => ({
        id: g.id,
        mesesMinimosMenor: celdaEditable(g, 'menor') ? mesesDe(ed.menor[g.id] ?? '') : g.mesesMinimosMenor,
        mesesMinimosAdulto: celdaEditable(g, 'adulto') ? mesesDe(ed.adulto[g.id] ?? '') : g.mesesMinimosAdulto,
      }));
    peticion.push({
      codigo: d.codigo,
      nombreVisible: ed.nombre.trim(),
      rallasActivas: d.tieneGrados && ed.rallas !== d.rallasActivas ? ed.rallas : null,
      grados,
    });
  }
  return peticion;
}

export function textoCambiosConfiguracion(n: number): string {
  return n === 1 ? '1 cambio sin guardar' : `${n} cambios sin guardar`;
}
