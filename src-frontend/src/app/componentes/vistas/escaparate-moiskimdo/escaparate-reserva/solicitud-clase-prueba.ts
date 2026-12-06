import { ClaseEscaparate, QuienEscaparate } from '../escaparate-reserva.service';

/** Mismos topes que el correo de contacto de hoy (`EmailRequest`): nombre 50, correo 160. */
export const MAX_NOMBRE = 50;
export const MAX_CONTACTO = 160;
export const EDAD_MINIMA = 3;
export const EDAD_MAXIMA = 17;

export type TipoContacto = 'telefono' | 'correo';

/**
 * Lo que sale de la home cuando alguien pide su clase de prueba. Es todo lo que se manda: del menor, su nombre y su
 * edad (y solo si es «Para mi hijo o hija»). La clase va como código (`nose` es «Aún no lo sé»). Solo se construye con
 * la casilla de responsabilidad marcada.
 */
export interface SolicitudClasePrueba {
  nombre: string;
  /** Teléfono en 9 cifras sin prefijo ni separadores, o el correo recortado. */
  contacto: string;
  tipoContacto: TipoContacto;
  quien: QuienEscaparate;
  /** Nombre del hijo o hija; `null` si la clase es para quien reserva. */
  participante: string | null;
  edad: number | null;
  clase: ClaseEscaparate;
}

/** Lo escrito en el formulario, tal cual. */
export interface DatosFormulario {
  nombre: string;
  contacto: string;
  /** «Nombre de tu hijo o hija» (solo cuenta con «Para mi hijo o hija»). */
  participante: string;
  edad: number | null;
  quien: QuienEscaparate;
  /** La casilla de asunción de responsabilidad. */
  acepta: boolean;
}

/** En el orden en que se ven los campos (el foco va al primero con error). */
export interface ErroresFormulario {
  nombre: boolean;
  contacto: boolean;
  participante: boolean;
  edad: boolean;
  acepta: boolean;
}

// Separadores que se escriben en un teléfono: espacios, puntos, guiones y paréntesis.
const SEPARADORES_TELEFONO = /[\s.\-()]/g;
// Fijo o móvil español (empieza por 6, 7, 8 o 9) con el prefijo +34 / 0034 opcional.
const TELEFONO_ES = /^(?:\+34|0034)?([6-9]\d{8})$/;
// Una parte local sin espacios ni @, una @ y un dominio con al menos un punto y sin tramos vacíos.
const CORREO = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

/**
 * Lee el campo «Teléfono o correo»: con @ se trata como correo; sin ella, como teléfono español. Devuelve el valor
 * normalizado o `null` si no sirve para avisar a nadie.
 */
export function leerContacto(texto: string | null | undefined): { tipo: TipoContacto; valor: string } | null {
  const limpio = (texto ?? '').trim();
  if (!limpio) {
    return null;
  }
  if (limpio.includes('@')) {
    return limpio.length <= MAX_CONTACTO && CORREO.test(limpio) ? { tipo: 'correo', valor: limpio } : null;
  }
  const telefono = TELEFONO_ES.exec(limpio.replace(SEPARADORES_TELEFONO, ''));
  return telefono ? { tipo: 'telefono', valor: telefono[1] } : null;
}

export function nombreValido(nombre: string | null | undefined): boolean {
  const limpio = (nombre ?? '').trim();
  return limpio.length > 0 && limpio.length <= MAX_NOMBRE;
}

/** La edad no es obligatoria; si se escribe, un entero de 3 a 17. */
export function edadValida(edad: number | null | undefined): boolean {
  if (edad === null || edad === undefined) {
    return true;
  }
  return Number.isInteger(edad) && edad >= EDAD_MINIMA && edad <= EDAD_MAXIMA;
}

/** El nombre y la edad del hijo o hija solo cuentan si la clase es para él o ella; la casilla, siempre. */
export function validarSolicitud(datos: DatosFormulario): ErroresFormulario {
  const paraPeque = datos.quien === 'peque';
  return {
    nombre: !nombreValido(datos.nombre),
    contacto: leerContacto(datos.contacto) === null,
    participante: paraPeque && !nombreValido(datos.participante),
    edad: paraPeque && !edadValida(datos.edad),
    acepta: datos.acepta !== true,
  };
}

/** ¿Hay algún error? */
export function hayErrores(errores: ErroresFormulario): boolean {
  return Object.values(errores).some(Boolean);
}

/** Compone la solicitud a enviar a partir de datos ya validados (con datos no válidos lanza un error). */
export function construirSolicitud(datos: DatosFormulario & { clase: ClaseEscaparate }): SolicitudClasePrueba {
  const contacto = leerContacto(datos.contacto);
  if (hayErrores(validarSolicitud(datos)) || contacto === null) {
    throw new Error('La solicitud de clase de prueba no es válida.');
  }
  const paraPeque = datos.quien === 'peque';
  return {
    nombre: datos.nombre.trim(),
    contacto: contacto.valor,
    tipoContacto: contacto.tipo,
    quien: datos.quien,
    participante: paraPeque ? datos.participante.trim() : null,
    edad: paraPeque ? (datos.edad ?? null) : null,
    clase: datos.clase,
  };
}
