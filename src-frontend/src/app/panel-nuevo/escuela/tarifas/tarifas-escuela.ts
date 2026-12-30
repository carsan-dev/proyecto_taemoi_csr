import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { ERROR_HANDLED_LOCALLY } from '../../../core/http-context';
import { mismoPrecio } from '../../conflicto/comparar-edicion';
import type { DatoDePantalla } from '../../conflicto/conflicto-edicion.service';
import { precioCompleto } from '../../productos/productos-vista';

/**
 * Escuela › Tarifas (boceto del catálogo común, estados 12-15; decisión 596). El alta de una escuela crea sus tarifas
 * sin precio y desactivadas (d592): aquí el propietario pone el precio (dos en Padres e hijos) y las activa. Sin precio
 * no se activa; 0,00 € vale. Cambiar el precio no toca la cuota de quien ya la tiene. API: `GET` y `PUT
 * /api/admin/tarifas` (solo el propietario). Aquí, el servicio y la lógica sin Angular.
 */

export interface TarifaEscuela {
  id: number;
  codigo: string;
  nombre: string;
  /** null: sin precio. */
  importe: number | null;
  importePadre: number | null;
  importeHijo: number | null;
  /** Padres e hijos: dos precios, el del padre o la madre y el del hijo o la hija. */
  porRol: boolean;
  activa: boolean;
  alumnos: number;
}

export interface TarifasDeDeporte {
  deporteCodigo: string;
  deporteNombre: string;
  tarifas: TarifaEscuela[];
}

/** Los datos de una tarifa que se editan. */
export interface DatosTarifa {
  importe: number | null;
  importePadre: number | null;
  importeHijo: number | null;
  activa: boolean;
}

/** `antes`: la tarifa como la devolvió la API. Solo se guarda lo que cambió y, si otra persona cambió lo mismo, 409. */
export interface TarifaCambio extends DatosTarifa {
  id: number;
  antes: DatosTarifa;
}

@Injectable({ providedIn: 'root' })
export class TarifasEscuelaService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/admin/tarifas`;

  private opciones() {
    return { withCredentials: true, context: new HttpContext().set(ERROR_HANDLED_LOCALLY, true) };
  }

  tarifas(): Observable<TarifasDeDeporte[]> {
    return this.http.get<TarifasDeDeporte[]>(this.url, this.opciones());
  }

  guardar(cambios: TarifaCambio[]): Observable<TarifasDeDeporte[]> {
    return this.http.put<TarifasDeDeporte[]>(this.url, cambios, this.opciones());
  }
}

// ------------------------------------------------------------------ importes

/** «30,00»: dos decimales y coma; vacío si no hay precio. */
export function importeEnTexto(valor: number | null | undefined): string {
  if (valor === null || valor === undefined) return '';
  return valor.toFixed(2).replace('.', ',');
}

/** Lo escrito: null si está vacío; NaN si no es un importe (no negativo, hasta dos decimales, con coma o punto). */
export function importeDe(texto: string): number | null {
  const limpio = (texto ?? '').trim().replace(/\s*€$/, '');
  if (limpio === '') return null;
  if (!/^\d{1,6}([.,]\d{1,2})?$/.test(limpio)) return NaN;
  return Number(limpio.replace(',', '.'));
}

// ------------------------------------------------------------------ edición

export type CampoPrecio = 'importe' | 'importePadre' | 'importeHijo';

export interface EdicionTarifa {
  importe: string;
  importePadre: string;
  importeHijo: string;
  activa: boolean;
}

export type EdicionTarifas = Record<number, EdicionTarifa>;

export function edicionDeTarifas(lista: TarifasDeDeporte[]): EdicionTarifas {
  const e: EdicionTarifas = {};
  for (const d of lista) {
    for (const t of d.tarifas) {
      e[t.id] = {
        importe: importeEnTexto(t.importe),
        importePadre: importeEnTexto(t.importePadre),
        importeHijo: importeEnTexto(t.importeHijo),
        activa: t.activa,
      };
    }
  }
  return e;
}

export function copiarTarifas(e: EdicionTarifas): EdicionTarifas {
  const copia: EdicionTarifas = {};
  for (const [k, v] of Object.entries(e)) copia[Number(k)] = { ...v };
  return copia;
}

/** Los campos de precio de una tarifa: uno, o los dos de Padres e hijos. */
export function camposPrecio(t: TarifaEscuela): CampoPrecio[] {
  return t.porRol ? ['importePadre', 'importeHijo'] : ['importe'];
}

function mismoImporte(texto: string, guardado: number | null): boolean {
  const n = importeDe(texto);
  if (Number.isNaN(n)) return false;
  return n === guardado;
}

export function precioModificado(t: TarifaEscuela, campo: CampoPrecio, e: EdicionTarifa): boolean {
  return !mismoImporte(e[campo], t[campo]);
}

/** Tiene todos sus precios escritos y válidos: se puede activar. */
export function tienePrecio(t: TarifaEscuela, e: EdicionTarifa): boolean {
  return camposPrecio(t).every((c) => {
    const n = importeDe(e[c]);
    return n !== null && !Number.isNaN(n);
  });
}

/** Cambios de una tarifa: cada precio y la activación, uno por campo. */
export function cambiosTarifa(t: TarifaEscuela, e: EdicionTarifa): number {
  let n = camposPrecio(t).filter((c) => precioModificado(t, c, e)).length;
  if (e.activa !== t.activa) n++;
  return n;
}

export function cambiosDeTarifas(lista: TarifasDeDeporte[], e: EdicionTarifas): number {
  return lista.reduce((n, d) => n + d.tarifas.reduce((m, t) => m + (e[t.id] ? cambiosTarifa(t, e[t.id]) : 0), 0), 0);
}

/** «0 de 7 activas», «1 de 1 activa» (lo elegido ahora). */
export function resumenTarifas(d: TarifasDeDeporte, e: EdicionTarifas): string {
  const activas = d.tarifas.filter((t) => e[t.id]?.activa).length;
  return `${activas} de ${d.tarifas.length} ${d.tarifas.length === 1 ? 'activa' : 'activas'}`;
}

export function textoAlumnos(n: number): string {
  if (!n) return '';
  return n === 1 ? '1 alumno' : `${n} alumnos`;
}

/**
 * El aviso de la fila (estado 14), solo si hay alumnos con esa tarifa: al desactivarla, que la conservan; al cambiar
 * el precio, que siguen con su cuota. Si se desactiva, solo ese.
 */
export function avisoTarifa(t: TarifaEscuela, e: EdicionTarifa): string | null {
  const n = t.alumnos;
  if (!n) return null;
  if (t.activa && !e.activa) {
    return n === 1
      ? 'El alumno que la tiene la conserva; no se podrá elegir para nadie más.'
      : `Los ${n} alumnos que la tienen la conservan; no se podrá elegir para nadie más.`;
  }
  const cambiaPrecio = camposPrecio(t).some((c) => t[c] !== null && precioModificado(t, c, e));
  if (cambiaPrecio) {
    return n === 1
      ? 'El alumno que ya la tiene sigue pagando su cuota actual. El precio nuevo se aplica en las altas y cambios de tarifa a partir de ahora.'
      : `Los ${n} alumnos que ya la tienen siguen pagando su cuota actual. El precio nuevo se aplica en las altas y cambios de tarifa a partir de ahora.`;
  }
  return null;
}

export const SIN_PRECIO_UNO = 'Pon un precio para activarla';
export const SIN_PRECIO_DOS = 'Pon los dos precios para activarla';
export const IMPORTE_NO_VALIDO = 'Escribe el precio en euros, por ejemplo 30,00.';

export function textoSinPrecio(t: TarifaEscuela): string {
  return t.porRol ? SIN_PRECIO_DOS : SIN_PRECIO_UNO;
}

/** Error de una tarifa al guardar: el campo y el texto que va bajo él. */
export interface ErrorTarifa {
  id: number;
  campo: CampoPrecio;
  mensaje: string;
}

export function erroresDeTarifas(lista: TarifasDeDeporte[], e: EdicionTarifas): ErrorTarifa[] {
  const errores: ErrorTarifa[] = [];
  for (const d of lista) {
    for (const t of d.tarifas) {
      const ed = e[t.id];
      if (!ed || !cambiosTarifa(t, ed)) continue;
      const malo = camposPrecio(t).find((c) => Number.isNaN(importeDe(ed[c])));
      if (malo) {
        errores.push({ id: t.id, campo: malo, mensaje: IMPORTE_NO_VALIDO });
      } else if (ed.activa && !tienePrecio(t, ed)) {
        const vacio = camposPrecio(t).find((c) => importeDe(ed[c]) === null)!;
        errores.push({ id: t.id, campo: vacio, mensaje: textoSinPrecio(t) });
      }
    }
  }
  return errores;
}

/** Solo las tarifas cambiadas, con sus valores de ahora y los que se leyeron (`lista`, que no cambia al escribir). */
export function peticionTarifas(lista: TarifasDeDeporte[], e: EdicionTarifas): TarifaCambio[] {
  const cambios: TarifaCambio[] = [];
  for (const d of lista) {
    for (const t of d.tarifas) {
      const ed = e[t.id];
      if (!ed || !cambiosTarifa(t, ed)) continue;
      cambios.push({
        id: t.id,
        importe: t.porRol ? t.importe : importeDe(ed.importe),
        importePadre: t.porRol ? importeDe(ed.importePadre) : t.importePadre,
        importeHijo: t.porRol ? importeDe(ed.importeHijo) : t.importeHijo,
        activa: ed.activa,
        antes: { importe: t.importe, importePadre: t.importePadre, importeHijo: t.importeHijo, activa: t.activa },
      });
    }
  }
  return cambios;
}

// ------------------------------------------------------------------ otra persona cambió lo mismo

/** Los datos de varias tarifas juntos, cada uno con su clave (`claveDato`): la ventana de conflicto los compara todos. */
export type ValoresTarifas = Record<string, number | boolean | null>;

const claveDato = (id: number, campo: keyof DatosTarifa): string => `${id}-${campo}`;

export function valoresDeTarifas(tarifas: readonly (DatosTarifa & { id: number })[]): ValoresTarifas {
  const valores: ValoresTarifas = {};
  for (const t of tarifas) {
    valores[claveDato(t.id, 'importe')] = t.importe ?? null;
    valores[claveDato(t.id, 'importePadre')] = t.importePadre ?? null;
    valores[claveDato(t.id, 'importeHijo')] = t.importeHijo ?? null;
    valores[claveDato(t.id, 'activa')] = t.activa;
  }
  return valores;
}

const TEXTO_ROL: Partial<Record<CampoPrecio, string>> = { importePadre: 'Padre o madre', importeHijo: 'Hijo o hija' };

/** Lo que se edita de las tarifas enviadas, con el nombre de cada una; con su deporte si otro tiene una que se llama igual. */
export function datosDeTarifas(lista: readonly TarifasDeDeporte[], enviadas: readonly { id: number }[]): DatoDePantalla<ValoresTarifas>[] {
  const ids = new Set(enviadas.map((t) => t.id));
  const datos: DatoDePantalla<ValoresTarifas>[] = [];
  for (const d of lista) {
    for (const t of d.tarifas) {
      if (!ids.has(t.id)) continue;
      const repetida = lista.some((otro) => otro !== d && otro.tarifas.some((x) => x.nombre === t.nombre));
      const nombre = repetida ? `${t.nombre} · ${d.deporteNombre}` : t.nombre;
      for (const campo of camposPrecio(t)) {
        const clave = claveDato(t.id, campo);
        const rol = TEXTO_ROL[campo];
        datos.push({
          clave,
          campos: [clave],
          etiqueta: rol ? `${nombre} · ${rol}` : nombre,
          iguales: (a, b) => mismoPrecio(a[clave] as number | null, b[clave] as number | null),
          mostrar: (v) => ({ texto: precioCompleto(v[clave] as number | null) }),
        });
      }
      const activa = claveDato(t.id, 'activa');
      datos.push({ clave: activa, campos: [activa], etiqueta: `${nombre} · Activa`, mostrar: (v) => ({ texto: v[activa] ? 'Sí' : 'No' }) });
    }
  }
  return datos;
}

/** De las tarifas enviadas, solo las que cambian respecto a lo que hay ahora (`antes`), que va completo en cada una. */
export function tarifasPorReenviar(enviadas: readonly TarifaCambio[], valores: ValoresTarifas, antes: ValoresTarifas): TarifaCambio[] {
  const de = (v: ValoresTarifas, id: number): DatosTarifa => ({
    importe: v[claveDato(id, 'importe')] as number | null,
    importePadre: v[claveDato(id, 'importePadre')] as number | null,
    importeHijo: v[claveDato(id, 'importeHijo')] as number | null,
    activa: v[claveDato(id, 'activa')] as boolean,
  });
  return enviadas
    .map(({ id }) => ({ id, ...de(valores, id), antes: de(antes, id) }))
    .filter(
      (t) =>
        !mismoPrecio(t.importe, t.antes.importe) ||
        !mismoPrecio(t.importePadre, t.antes.importePadre) ||
        !mismoPrecio(t.importeHijo, t.antes.importeHijo) ||
        t.activa !== t.antes.activa
    );
}

export function textoCambiosTarifas(n: number): string {
  return n === 1 ? '1 cambio sin guardar' : `${n} cambios sin guardar`;
}
