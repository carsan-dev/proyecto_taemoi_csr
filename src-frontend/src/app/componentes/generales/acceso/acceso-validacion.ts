import { Injector, afterNextRender } from '@angular/core';

/**
 * Validación y textos comunes de las pantallas de acceso (boceto `fase4-acceso/boceto-acceso.html`). Cada función
 * devuelve el mensaje que va bajo el campo, o '' si el valor vale.
 */

/** Duración del enlace de los correos. No se dice en horas: el valor de producción no está confirmado. */
export const CADUCIDAD_ENLACE = 'Ábrelo cuanto antes: caduca pronto.';
/** La misma idea en «Este enlace ha caducado»: «Los enlaces para… caducan pronto y solo sirven una vez.» */
export const CADUCAN_PRONTO = 'caducan pronto y solo sirven una vez.';

/** Las mismas reglas que el servidor (`RegistroSolicitudRequest`, `PasswordResetUpdateRequest`). */
export const REGLAS_CONTRASENA: readonly { texto: string; cumple: (valor: string) => boolean }[] = [
  { texto: 'Mínimo 8 caracteres', cumple: (v) => v.length >= 8 },
  { texto: 'Al menos 1 mayúscula', cumple: (v) => /[A-Z]/.test(v) },
  { texto: 'Al menos 1 minúscula', cumple: (v) => /[a-z]/.test(v) },
  { texto: 'Al menos 1 número', cumple: (v) => /\d/.test(v) },
];

export const CORREO_MAL_ESCRITO = 'Revisa el correo: tiene que ser como nombre@ejemplo.com.';

export function errorCorreo(valor: string): string {
  const correo = valor.trim();
  if (!correo) {
    return 'Escribe tu correo.';
  }
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) ? '' : CORREO_MAL_ESCRITO;
}

export function errorContrasenaNueva(valor: string): string {
  if (!valor) {
    return 'Escribe una contraseña.';
  }
  return REGLAS_CONTRASENA.every((regla) => regla.cumple(valor)) ? '' : 'A la contraseña le falta algo de la lista.';
}

export function errorRepetida(valor: string, contrasena: string): string {
  if (!valor) {
    return 'Repite la contraseña.';
  }
  return valor === contrasena ? '' : 'Las dos contraseñas no son iguales.';
}

/**
 * Lleva el foco al primer campo con error, cuando el mensaje ya está pintado (así el lector de pantalla lo lee con el
 * campo). `errores`: pares [id del campo, mensaje] en el orden de la pantalla. Devuelve si hay alguno.
 */
export function enfocarPrimerError(
  documento: Document,
  injector: Injector,
  errores: readonly (readonly [string, string])[]
): boolean {
  const primero = errores.find(([, mensaje]) => mensaje);
  if (!primero) {
    return false;
  }
  afterNextRender(() => documento.getElementById(primero[0])?.focus(), { injector });
  return true;
}
